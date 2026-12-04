import {spawn} from 'node:child_process';
import {mkdtempSync,readFileSync,statSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {findFfmpeg} from './vendor/qq-agent/frames.js';
export function convertibleImage(data){return data.subarray(0,2).toString()==='BM'||['49492a00','4d4d002a'].includes(data.subarray(0,4).toString('hex'))||data.subarray(4,8).toString()==='ftyp'&&/avif|avis|heic|heix|mif1/.test(data.subarray(8,32).toString());}
export async function runMedia(command,args,signal,timeout=60000) {
  signal?.throwIfAborted();
  return new Promise((resolve,reject)=>{
    let error='',done=false;
    const child=spawn(command,args,{windowsHide:true,stdio:['ignore','ignore','pipe'],signal});
    const timer=setTimeout(()=>{child.kill();finish(new Error('媒体处理超时'));},timeout);
    function finish(e){if(done)return;done=true;clearTimeout(timer);e?reject(e):resolve();}
    child.stderr.on('data',d=>{error=(error+d.toString()).slice(-2000);});
    child.on('error',e=>finish(e));child.on('close',code=>finish(code===0?null:new Error('媒体处理失败（'+code+'）：'+error.slice(-400))));
  });
}
export async function convertImage(filePath,directory,ffmpegPath,signal,config={}) {
  const dir=mkdtempSync(join(directory,'convert-'));
  try {const command=ffmpegPath||await findFfmpeg();if(!command)throw new Error('缺少 ffmpeg，无法转换图片');const out=join(dir,'image.png'),edge=config.imageMaxEdge??1536;await runMedia(command,['-nostdin','-v','error','-protocol_whitelist','file,pipe','-i',filePath,'-frames:v','1','-vf',`scale=${edge}:${edge}:force_original_aspect_ratio=decrease`,'-y',out],signal,(config.imageConvertTimeout??20)*1000);if(statSync(out).size>8*1024*1024)throw new Error('转换图片超过 8 MB');return readFileSync(out);}finally{rmSync(dir,{recursive:true,force:true});}
}
export async function transcribeAudio(bytes,config,signal,fetchImpl=fetch){
  const u=new URL(config.asrUrl),host=u.hostname.toLowerCase();
  const style=config.asrStyle==='mimo'||(!config.asrStyle||config.asrStyle==='auto')&&(host==='api.xiaomimimo.com'||host==='xiaomimimo.com')?'mimo':'openai';
  const url=config.asrAddressMode==='base'?config.asrUrl.replace(/\/+$/,'')+(style==='mimo'?'/chat/completions':'/audio/transcriptions'):config.asrUrl;
  let body,headers;
  if(style==='mimo'){
    headers={'Content-Type':'application/json',...(config.asrKey?{'api-key':config.asrKey}:{})};body=JSON.stringify({model:config.asrModel,messages:[{role:'user',content:[{type:'input_audio',input_audio:{data:'data:audio/mp3;base64,'+bytes.toString('base64'),format:'mp3'}}]}],asr_options:{language:config.asrLanguage||'auto'},stream:false});
  }else{
    body=new FormData();body.append('file',new Blob([bytes],{type:'audio/mpeg'}),'audio.mp3');body.append('model',config.asrModel);if(config.asrLanguage&&config.asrLanguage!=='auto')body.append('language',config.asrLanguage);headers=config.asrKey?{Authorization:'Bearer '+config.asrKey}:{};
  }
  const response=await fetchImpl(url,{method:'POST',redirect:'error',headers,body,signal});
  if(!response.ok)throw new Error('视频转写接口 HTTP '+response.status);
  const reader=response.body.getReader();let size=0,chunks=[];try{for(;;){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>256000)throw new Error('转写结果过大');chunks.push(value);}}finally{await reader.cancel().catch(()=>{});}
  const data=JSON.parse(Buffer.concat(chunks).toString('utf8')),text=style==='mimo'?data.choices?.[0]?.message?.content:data.text;
  if(typeof text!=='string'||!text.trim()||data.error)throw new Error('未得到有效转写文本');return text.slice(0,16000);
}
export async function hearVideo(asset,bridge,config,signal,fetchImpl=fetch) {
  if(!config.asrUrl||!config.asrModel)throw new Error('请在扩展功能中配置视频转写地址和模型');
  if(statSync(asset.path).size>(config.videoMaxMB??60)*1024*1024)throw new Error('视频超过转写大小上限');
  const timeout=AbortSignal.timeout((config.asrTimeout??120)*1000);signal=signal?AbortSignal.any([signal,timeout]):timeout;
  const header=readFileSync(asset.path).subarray(0,32);
  if(!(header.subarray(4,8).toString()==='ftyp'||header.subarray(0,4).toString('hex')==='1a45dfa3'||header.subarray(0,4).toString()==='RIFF'||header.subarray(0,3).toString()==='FLV'))throw new Error('暂不支持该视频容器');
  const dir=mkdtempSync(join(bridge.media.root,'audio-'));
  try {
    const command=config.videoFfmpegPath||bridge.config.ffmpegPath||await findFfmpeg();if(!command)throw new Error('缺少 ffmpeg，无法提取音轨');
    const out=join(dir,'audio.mp3');
    await runMedia(command,['-nostdin','-v','error','-protocol_whitelist','file,pipe','-i',asset.path,'-t',String(config.videoSeconds),'-vn','-ac','1','-ar','16000','-b:a','48k','-y',out],signal,(config.asrTimeout??120)*1000);
    if(statSync(out).size>(config.audioMaxMB??20)*1024*1024)throw new Error('音轨超过大小上限');
    return {text:await transcribeAudio(readFileSync(out),config,signal,fetchImpl),note:`只转写前 ${config.videoSeconds} 秒以内的音轨，可能有误；不代表完整观看。`};
  }finally{rmSync(dir,{recursive:true,force:true});}
}
