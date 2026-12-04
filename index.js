import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import {readFileSync} from 'node:fs';
import { HomeStore, DEFAULT_PORTRAIT_PROMPT } from './core.js';
import { HomeEngine } from './engine.js';
import { QQBridge } from './qq-bridge.js';
import {OfficialQQBridge} from './qq-official.js';
import { sniffImage } from './qq-media.js';
import { HostTools } from './host-tools.js';
import {Enhancements} from './enhancements.js';
import {StickerRecognizer} from './sticker-recognition.js';
import {prepareGifImages} from './image-input.js';

function stickerImage(data){
  if(typeof data!=='string'||data.length>5600000||!/^[A-Za-z0-9+/]+={0,2}$/.test(data))throw new Error('图片数据无效或过大');
  return Buffer.from(data,'base64');
}

export const name='feiyu-home';
export const inject=['connection','webServer','llm','agentDefaultModel','tools','agents','agentPresets','sessionProjections','attachments'];
export function apply(ctx,config={}) {
  const root=resolve(config.home||fileURLToPath(new URL('../../',import.meta.url)));
  const store=new HomeStore(root);
  const hostTools=new HostTools(ctx,store);
  const engine=new HomeEngine(store,async(options,onText)=>{
    const blocks=new Map();let finish,replay;
    for await(const chunk of ctx.llm.stream(options)) {
      if(chunk.type==='block-start')blocks.set(chunk.index,{type:chunk.blockType,text:'',arguments:''});
      if(chunk.type==='text-delta'||chunk.type==='reasoning-delta') {const b=blocks.get(chunk.index)||{type:chunk.type==='text-delta'?'text':'reasoning',text:''};b.text+=chunk.text;blocks.set(chunk.index,b);if(chunk.type==='text-delta')onText?.(chunk.text);}
      if(chunk.type==='tool-call-delta'){const b=blocks.get(chunk.index)||{type:'tool-call',arguments:''};b.id=chunk.id;if(chunk.name)b.name=chunk.name;b.arguments+=chunk.argumentsDelta;blocks.set(chunk.index,b);}
      if(chunk.type==='block-end')blocks.set(chunk.index,chunk.block);
      if(chunk.type==='finish'){finish=chunk.reason;replay=chunk.replayState;}
    }
    if(!finish)throw new Error('模型连接中断，未收到完成回执');
    if(finish.kind==='error'||finish.kind==='aborted')throw new Error(`${finish.failure?.code||finish.kind}: ${finish.failure?.message||'模型请求未完成'}`);
    if(finish.kind==='max-tokens')throw new Error('回复达到输出上限，请缩短问题或调高设置中的输出上限');
    return {blocks:[...blocks.values()],replay};
  },()=>ctx.agentDefaultModel.currentSelection(),hostTools);
  const portraitKey='persona.portrait';
  const imageMax=4*1024*1024;
  const portrait=()=>store.get('kv',portraitKey);
  const portraitMeta=()=>{const p=portrait();return p?{mediaType:p.mediaType,bytes:p.bytes}:null;};
  async function uploadImage(encoded,reference=false,parseGif=false) {
    if(typeof encoded!=='string'||!encoded.length||encoded.length>Math.ceil(imageMax/3)*4||!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded))throw new Error('请选择不超过 4 MB 的图片');
    const data=Buffer.from(encoded,'base64'),mediaType=sniffImage(data);
    const ext={'image/png':'png','image/jpeg':'jpg','image/webp':'webp','image/gif':'gif'}[mediaType];
    if(!ext||data.length>imageMax||(reference&&ext==='gif'))throw new Error(reference?'人设图支持 4 MB 以内的 PNG、JPEG、WebP':'聊天图片支持 4 MB 以内的 PNG、JPEG、WebP、GIF');
    if(parseGif&&mediaType==='image/gif')return {gif:await prepareGifImages(data,{saveImage:image=>ctx.attachments.saveImage(image),ffmpegPath:qq.config?.ffmpegPath})};
    const attachment=await ctx.attachments.saveImage({data,mediaType,name:(reference?'persona-reference.':'chat-image.')+ext});
    return {attachment,mediaType,bytes:data.length};
  }
  engine.portraitImage=()=>portrait()?.attachment;
  const qq=new QQBridge(store,engine,{
    saveImage:input=>ctx.attachments.saveImage(input),
    imageCapable:async signal=>{const route=engine.route();const info=await ctx.llm.resolveModelInfo(route.provider,route.model,signal);const capable=info.inputModalities?.includes('image')===true;qq.state.imageModel=capable?'当前模型支持图片理解':'当前模型仅接受文字；图片会保存，但无法看懂，请在 HOME 设置中选择视觉模型';return capable;},
  });engine.qqBridge=qq;
  const stickerRecognizer=new StickerRecognizer({engine,llm:ctx.llm,attachments:ctx.attachments,findExisting:data=>qq.stickers.matchContent(data).row,ffmpegPath:()=>qq.config?.ffmpegPath||null});
  const enhancements=new Enhancements(store,qq);engine.enhancements=enhancements;qq.enhancements=enhancements;store.enhancements=enhancements;
  qq.start().catch(e=>console.error('[feiyu-qq]',qq.safeError(e)));
  const officialQQ=new OfficialQQBridge(store,engine,{saveImage:input=>ctx.attachments.saveImage(input),imageCapable:async signal=>{const route=engine.route();const info=await ctx.llm.resolveModelInfo(route.provider,route.model,signal);return info.inputModalities?.includes('image')===true;}});
  engine.officialQQ=officialQQ;officialQQ.start();
  async function dispatch(method,args={}) {
    if(method.startsWith('qq.stickers.')&&args.account!==`${qq.config?.selfId||''}:${qq.config?.ownerId||''}`)throw new Error('QQ 账号已变更，请刷新表情库后重试');
    switch(method) {
      case 'snapshot':return {...engine.snapshot(),qq:qq.snapshot(),officialQQ:officialQQ.snapshot(),dsh:hostTools.snapshot(),portrait:portraitMeta(),defaultPortraitPrompt:DEFAULT_PORTRAIT_PROMPT,enhancements:enhancements.snapshot()};
      case 'officialQQ.config':return officialQQ.save(args);
      case 'officialQQ.enabled':return officialQQ.setEnabled(args.enabled);
      case 'officialQQ.pair':return officialQQ.pair();
      case 'extension.save':return enhancements.saveExtension(args);
      case 'bili.status':return enhancements.bili.status();
      case 'bili.verify':return enhancements.bili.verify();
      case 'bili.login':if(!enhancements.config.biliBridge)throw new Error('请先启用 B 站桥');return enhancements.bili.begin();
      case 'bili.poll':if(!enhancements.config.biliBridge)throw new Error('请先启用 B 站桥');return enhancements.bili.poll(args.ticket);
      case 'bili.logout':return enhancements.bili.logout();
      case 'enhancements.save':return enhancements.save(args);
      case 'archive.search':if(!enhancements.config.privateArchive)throw new Error('私聊检索已关闭');return enhancements.archive(args,{scope:'owner'});
      case 'meme.list':return enhancements.listMemes(args);
      case 'meme.save':return enhancements.saveMeme(args);
      case 'meme.delete':return enhancements.deleteMeme(args);
      case 'qzone.scan':if(!enhancements.config.qzoneEnabled)throw new Error('空间读取已关闭');return enhancements.scan(null,enhancements.controller.signal);
      case 'dsh.catalog':return await hostTools.catalog();
      case 'dsh.allowlist':return await hostTools.save(args.names);
      case 'dsh.approval':return hostTools.answer(args.id,args.allow);
      case 'qq.enabled':return qq.setEnabled(args.enabled);
      case 'qq.prompt':return qq.savePrompt(args.prompt);
      case 'qq.config':return qq.saveConfig(args);
      case 'qq.capabilities':await qq.media.imageCapable();return {imageModel:qq.state.imageModel};
      case 'qq.stickers.list':return qq.stickers.list(args.query,500);
      case 'qq.stickers.recognize':return stickerRecognizer.recognize(args.data,()=>{if(args.account!==`${qq.config?.selfId||''}:${qq.config?.ownerId||''}`)throw new Error('QQ 账号已变更，请刷新表情库后重试');});
      case 'qq.stickers.save':return qq.stickers.save(stickerImage(args.data),args);
      case 'qq.stickers.delete':return qq.stickers.remove(args.id);
      case 'qq.stickers.update':return qq.stickers.update(args.id,{note:args.note,tags:args.tags,data:args.data===undefined?undefined:stickerImage(args.data)});
      case 'qq.stickers.image':{const {row,data}=qq.stickers.read(args.id);return {data:data.toString('base64'),mediaType:row.mediaType};}
      case 'qq.asset':{const a=qq.media.get(args.id);if(!a.path)throw new Error('附件未下载成功：'+(a.error||''));return {name:a.name,mediaType:a.mediaType,data:readFileSync(a.path).toString('base64')};}
      case 'session':return store.session(args.id);
      case 'portrait.get':{const p=portrait();return p?{...portraitMeta(),data:p.data}:null;}
      case 'portrait.save':{const p=await uploadImage(args.data,true);store.put('kv',portraitKey,{...p,data:args.data});return portraitMeta();}
      case 'portrait.delete':store.remove('kv',portraitKey);return null;
      case 'chat':{
        let images,gifInputs;
        if(args.image){
          if(!await qq.media.imageCapable())throw new Error('当前模型不支持看图，请在设置中选择视觉模型');
          const {attachment,gif}=await uploadImage(args.image,false,true);
          if(gif)gifInputs=[gif];
          else images=[{type:'image',attachment}];
        }
        return engine.start({text:args.text?.trim()||(args.image?'[发送了一张图片]':''),images,gifInputs,sessionId:args.sessionId,resume:args.resume,fresh:args.fresh,requestId:args.requestId});
      }
      case 'cancel':return engine.cancel(args.id);
      case 'new':store.maintain();return store.route('desktop','owner',{fresh:true});
      case 'resume':return store.route('desktop','owner',{resumeId:args.id});
      case 'session.delete':if(engine.maintenanceRunning||engine.jobs.has(args.id))throw new Error('会话正在处理或整理记忆，请稍后再删除');return store.deleteSession(args.id);
      case 'archive':return store.archive(args.id);
      case 'protect':{const s=store.session(args.id);s.protected=!!args.protected;return store.put('sessions',s.id,s);}
      case 'settings':return store.saveSettings(args);
      case 'memory.save':return store.remember(args,{manual:true});
      case 'memory.pin':{const m=store.get('memories',args.id);if(!m||m.scope!=='owner')throw new Error('记忆不存在');m.pinned=!!args.pinned;return store.put('memories',m.id,m);}
      case 'memory.delete':store.deleteMemory(args.id);return {deleted:true};
      case 'task.save':return store.task(args);
      case 'maintain':await engine.maintain({force:true});return engine.snapshot();
      default:throw new Error('未知操作');
    }
  }
  const unregister=ctx.webServer.register({kind:'exact',path:'/feiyu-home/api',handler:async(req,res)=>{
    res.setHeader('content-type','application/json; charset=utf-8');res.setHeader('cache-control','no-store');
    try {
      if(req.method!=='POST'||req.headers['x-feiyu-request']!=='1')throw new Error('只接受鱼缸 面板请求');
      // Use the DSH Web profile's trusted authority, origin and signed-session checks.
      const admission=ctx.connection.admit(req);
      if(admission.rejection || admission.peer?.principal?.kind!=='owner'){
        res.statusCode=admission.rejection||403;
        res.end(JSON.stringify({ok:false,error:'请先登录 DSH 网页'}));return;
      }
      let body='';for await(const chunk of req){body+=chunk;if(Buffer.byteLength(body)>6*1024*1024)throw new Error('请求过大');}
      const {method,args}=JSON.parse(body||'{}');
      const result=await dispatch(method,args);res.end(JSON.stringify({ok:true,result}));
    }catch(e){res.end(JSON.stringify({ok:false,error:e.message}));}
  }});
  let extensionWork=Promise.resolve();
  const interval=setInterval(()=>{engine.maintain().catch(e=>console.error('[feiyu-home]',e.message));if(!enhancements.scanBusy)extensionWork=enhancements.maintain().catch(e=>console.error('[feiyu-extension]',enhancements.safeError(e)));},60000);
  interval.unref?.();
  ctx.effect(()=>async()=>{clearInterval(interval);unregister();stickerRecognizer.close();enhancements.close();await Promise.all([qq.stop(),officialQQ.stop()]);await Promise.all([engine.close(),hostTools.close(),extensionWork]);await qq.running;store.close();});
  ctx.inject(['workspaceRegistry'],child=>{child.workspaceRegistry.create(root,'鱼缸').catch(e=>console.error('[feiyu-home] workspace:',e.message));});
  console.log('[feiyu-home] ready:',root);
}
