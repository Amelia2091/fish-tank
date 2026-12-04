import {execFile} from 'node:child_process';
import {writeFile,unlink} from 'node:fs/promises';
import {join} from 'node:path';
import {promisify} from 'node:util';
import {findFfmpeg} from './vendor/qq-agent/frames.js';

const exec=promisify(execFile);
const input=['-protocol_whitelist','file,pipe','-format_whitelist','mov,matroska,webm,avi,mpeg,mpegts,flv'];
const digits=['111101101101111','010110010010111','111001111100111','111001111001111','101101111001001','111100111001111','111100111101111','111001001001001','111101111101111','111101111001111'];
const round=n=>Math.round(n*1000)/1000;
const clock=t=>{const s=Math.floor(t);return String(Math.floor(s/60)).padStart(2,'0')+':'+String(s%60).padStart(2,'0');};

export function storyboardTimes(duration,count,cuts=[]){
  const end=duration>0&&Number.isFinite(duration)?duration:1;
  const points=[0,...[...new Set(cuts)].filter(t=>Number.isFinite(t)&&t>0.16&&t<end-.16).sort((a,b)=>a-b),end];
  const scenes=[];
  for(let i=0;i<points.length-1;i++){
    const from=points[i],to=points[i+1];
    if(to-from>=.16)scenes.push({from,to,t:(from+to)/2});
  }
  const chosen=scenes.length>1&&scenes.length<=count?scenes.map(x=>x.t):[];
  if(chosen.length){
    while(chosen.length<count){
      const sorted=[0,...chosen.sort((a,b)=>a-b),end];
      let longest=0,pick=0;
      for(let i=1;i<sorted.length;i++)if(sorted[i]-sorted[i-1]>longest){longest=sorted[i]-sorted[i-1];pick=(sorted[i]+sorted[i-1])/2;}
      chosen.push(pick);
    }
    return chosen.sort((a,b)=>a-b).map(round);
  }
  for(let i=0;i<count;i++){
    const left=end*i/count,right=end*(i+1)/count,center=(left+right)/2;
    const candidates=scenes.filter(x=>x.t>=left&&x.t<right);
    // A long scene spanning several bins should not erase short scenes in those bins.
    const best=candidates.sort((a,b)=>Math.abs(a.t-center)-Math.abs(b.t-center))[0];
    chosen.push(best&&points.length>2?best.t:center);
  }
  return chosen.map(round);
}
function label(canvas,w,x,y,text,scale){
  for(const c of text){
    const bits=c===':'?'000010000010000':digits[Number(c)];
    for(let i=0;i<15;i++)if(bits?.[i]==='1')for(let sy=0;sy<scale;sy++)for(let sx=0;sx<scale;sx++){
      const offset=((y+Math.floor(i/3)*scale+sy)*w+x+(i%3)*scale+sx)*3;
      canvas.fill(246,offset,offset+3);
    }
    x+=4*scale;
  }
}
async function ffmpeg(cmd,args,signal,timeout=14000,maxBuffer=4*1024*1024){
  signal?.throwIfAborted();
  return exec(cmd,['-nostdin','-hide_banner',...args],{signal,timeout,maxBuffer,encoding:'buffer',windowsHide:true});
}
async function sceneCuts(cmd,file,duration,signal){
  // For long videos probe more sparsely and keep full timeline coverage.
  const fps=Math.min(8,Math.max(0.05,1800/duration));
  try{
    const {stderr}=await ffmpeg(cmd,['-loglevel','info','-filter_threads','1',...input,'-threads','2','-i',file,'-an','-sn','-vf',
      `fps=${fps},scale=192:192:force_original_aspect_ratio=decrease,select='gt(scene,0.24)',showinfo`,'-f','null','-'],signal,17000,2*1024*1024);
    return [...stderr.toString().matchAll(/\bpts_time:([0-9.]+)/g)].map(m=>Number(m[1]));
  }catch{signal?.throwIfAborted();return [];}
}
async function readFrame(cmd,file,t,w,h,signal){
  try{
    const {stdout}=await ffmpeg(cmd,['-v','error','-filter_threads','1',...input,'-ss',String(t),'-threads','2','-i',file,'-map','0:v:0','-frames:v','1',
      '-vf',`scale=${w}:${h}:force_original_aspect_ratio=decrease:force_divisible_by=2,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2:color=0x10151f,setsar=1,format=rgb24`,
      '-threads','1','-f','rawvideo','pipe:1'],signal,6500);
    if(stdout.length===w*h*3)return stdout;
  }catch{signal?.throwIfAborted();}
}
async function encodePage(cmd,dir,cells,w,h,zoom,signal,formatTime=clock){
  const cols=zoom?Math.min(2,cells.length):Math.ceil(Math.sqrt(cells.length));
  const rows=Math.ceil(cells.length/cols),scale=zoom?3:2,bar=zoom?26:18;
  const width=cols*w,height=rows*(h+bar),canvas=Buffer.alloc(width*height*3,20);
  for(let i=0;i<cells.length;i++){
    const {cell,seconds,pixels}=cells[i],x=i%cols*w,y=Math.floor(i/cols)*(h+bar);
    for(let row=0;row<h;row++)pixels.copy(canvas,((y+row)*width+x)*3,row*w*3,(row+1)*w*3);
    label(canvas,width,x+5,y+h+4,String(cell).padStart(2,'0')+' '+formatTime(seconds),scale);
  }
  const file=join(dir,zoom?'zoom.rgb':'storyboard.rgb');
  await writeFile(file,canvas,{mode:0o600});
  try{
    const {stdout}=await ffmpeg(cmd,['-v','error','-f','rawvideo','-pixel_format','rgb24','-video_size',width+'x'+height,'-i',file,
      '-frames:v','1','-threads','1','-c:v','mjpeg','-q:v','3','-f','image2pipe','pipe:1'],signal);
    if(stdout[0]!==255||stdout[1]!==216)throw new Error('分镜图生成失败');
    return {data:stdout,width,height,firstCell:cells[0].cell,lastCell:cells.at(-1).cell};
  }finally{await unlink(file).catch(()=>{});}
}

export const GIF_CELLS_PER_IMAGE=16;

function flattenGifFrame(rgba){
  const rgb=Buffer.allocUnsafe(rgba.length/4*3);
  for(let source=0,target=0;source<rgba.length;source+=4,target+=3){
    const alpha=rgba[source+3]/255,background=1-alpha;
    rgb[target]=Math.round(rgba[source]*alpha+16*background);
    rgb[target+1]=Math.round(rgba[source+1]*alpha+21*background);
    rgb[target+2]=Math.round(rgba[source+2]*alpha+31*background);
  }
  return rgb;
}

export async function renderGifStoryboard({filePath,tmpDir,ffmpegPath,signal}){
  const cmd=ffmpegPath||await findFfmpeg();
  if(!cmd)throw new Error('缺少 FFmpeg，无法解析 GIF');
  const maxFrames=512,side=160,frameBytes=side*side*4;
  const {stdout,stderr}=await ffmpeg(cmd,[
    '-loglevel','info','-nostats','-xerror','-filter_threads','1','-protocol_whitelist','file,pipe',
    '-f','gif','-ignore_loop','1','-min_delay','0','-max_pixels','16777216','-i',filePath,
    '-map','0:v:0','-frames:v',String(maxFrames+1),'-fps_mode','passthrough','-vf',
    `scale=${side}:${side}:force_original_aspect_ratio=decrease,pad=${side}:${side}:(ow-iw)/2:(oh-ih)/2:color=0x10151f,format=rgba,showinfo`,
    '-threads','1','-f','rawvideo','pipe:1'
  ],signal,30000,(maxFrames+1)*frameBytes);
  const frameCount=stdout.length/frameBytes;
  if(frameCount>maxFrames)throw new Error(`GIF 超过 ${maxFrames} 帧，无法完整解析`);
  const timestamps=[...stderr.toString().matchAll(/\bn:\s*\d+\s+pts:\s*-?\d+\s+pts_time:([\d.e+-]+)(?:\s+duration:\s*\d+\s+duration_time:([\d.e+-]+))?/g)];
  if(!frameCount||!Number.isInteger(frameCount)||timestamps.length!==frameCount)throw new Error('GIF 解码未取得完整帧序列');
  const frames=timestamps.map((match,index)=>({
    cell:index+1,seconds:Number(match[1]),
    duration:match[2]===undefined?undefined:Number(match[2])
  }));
  const pages=[];
  const toMilliseconds=seconds=>String(Math.round(seconds*1000));
  for(let index=0;index<frames.length;index+=GIF_CELLS_PER_IMAGE){
    signal?.throwIfAborted();
    const cells=frames.slice(index,index+GIF_CELLS_PER_IMAGE).map(frame=>({
      ...frame,pixels:flattenGifFrame(stdout.subarray((frame.cell-1)*frameBytes,frame.cell*frameBytes))
    }));
    pages.push(await encodePage(cmd,tmpDir,cells,side,side,false,signal,toMilliseconds));
  }
  return {pages,frames};
}

export async function renderStoryboard({filePath,duration,count=16,cellsPerImage=count,range,portrait=false,ffmpegPath,signal,tmpDir}){
  const cmd=ffmpegPath||await findFfmpeg();
  if(!cmd)throw new Error('缺少 ffmpeg，无法生成分镜图');
  const zoom=!!range;
  const cuts=zoom?[]:await sceneCuts(cmd,filePath,duration,signal);
  const times=zoom?storyboardTimes(range.to-range.from,count).map(t=>round(t+range.from)):storyboardTimes(duration,count,cuts);
  const w=zoom?(portrait?390:540):(portrait?180:256),h=zoom?(portrait?520:304):(portrait?260:144);
  const frames=[],pages=[];
  let cells=[];
  for(const [index,target] of times.entries()){
    signal?.throwIfAborted();
    let seconds=target,pixels=await readFrame(cmd,filePath,seconds,w,h,signal);
    if(!pixels&&index===times.length-1){
      // A seek between the last frame and the video duration can return no frame.
      const previous=frames.at(-1)?.seconds;
      seconds=previous===undefined?(range?.from??0):round((previous+target)/2);
      if(seconds!==target&&seconds>(previous??-1))pixels=await readFrame(cmd,filePath,seconds,w,h,signal);
    }
    if(!pixels)continue;
    const frame={cell:frames.length+1,seconds};
    frames.push(frame);
    cells.push({...frame,pixels});
    if(cells.length===cellsPerImage){
      pages.push(await encodePage(cmd,tmpDir,cells,w,h,zoom,signal));
      cells=[];
    }
  }
  if(cells.length)pages.push(await encodePage(cmd,tmpDir,cells,w,h,zoom,signal));
  return {frames,cuts:cuts.length,...(pages.length>1?{pages}:pages[0])};
}
