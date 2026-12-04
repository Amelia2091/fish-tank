import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,writeFileSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import http from 'node:http';
import {HomeStore} from '../core.js';
import {HomeEngine} from '../engine.js';
import {QQBridge,acceptMessage,validateQQConfig} from '../qq-bridge.js';
import {normalizeSegments,downloadMedia} from '../qq-media.js';

const config={enabled:true,selfId:'8000000001',ownerId:'800000001',httpUrl:'http://localhost:3002',wsUrl:'ws://localhost:3003',httpToken:'test-secret',wsToken:'test-secret',debounceSeconds:5,mediaMaxMB:32};
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aX9sAAAAASUVORK5CYII=','base64');
const text=s=>({type:'text',data:{text:s}});
const picture={type:'image',data:{url:'https://media.example.test/pic',file:'image-key'}};
function fixture(t,opts={}){
  let now=Date.now(),timerId=0;const timers=new Map(),calls=[],requests=[],saved=[];
  const root=mkdtempSync(join(tmpdir(),'qq-media-test-'));const store=new HomeStore(root);
  const engine=new HomeEngine(store,async req=>{requests.push(req);return opts.generate?opts.generate(req):{blocks:[{type:'text',text:'收到'}]};},()=>({provider:'test',model:'vision'}));
  const bridge=new QQBridge(store,engine,{clock:()=>now,setTimer:(fn,delay)=>{const id=++timerId;timers.set(id,{fn,time:now+delay});return id;},clearTimer:id=>timers.delete(id),imageCapable:async()=>opts.canSee!==false,saveImage:async a=>{saved.push(a);return {id:'image-'+saved.length,mediaType:a.mediaType};},download:async()=>({data:png,mediaType:'image/png'}),fetchImpl:async(url,o)=>{
    const action=new URL(url).pathname.slice(1),params=JSON.parse(o.body);calls.push({action,params});
    if(opts.api)return opts.api(action,params,o);
    return {ok:true,json:async()=>({status:'ok',retcode:0,data:action==='get_login_info'?{user_id:8000000001}:action==='upload_private_file'?{file_id:'file-receipt'}:{message_id:calls.length}})};
  }});
  engine.qqBridge=bridge;bridge.config={...config,...opts.config};bridge.stopped=false;bridge.state.connected=true;
  const event=(id,segments=[text('消息')])=>({post_type:'message',message_type:'private',sub_type:'friend',self_id:8000000001,user_id:800000001,time:now/1000,message_id:id,message:segments});
  const message=(segments,id=1)=>acceptMessage(event(id,segments),bridge.config,now);
  const tick=ms=>{now+=ms;for(const [id,timer] of [...timers])if(timer.time<=now){timers.delete(id);timer.fn();}};
  const turn=()=>{const session=store.route('qq:private:'+config.ownerId);bridge.activeTurn={gen:bridge.generation,batchId:'test-batch',selfId:config.selfId,ownerId:config.ownerId,sessionId:session.id,operations:new Map(),sent:0};return session;};
  t.after(async()=>{await bridge.stop();await engine.close();await bridge.running;store.close();rmSync(root,{recursive:true,force:true});});
  return {root,store,engine,bridge,calls,requests,saved,event,message,tick,timers,turn};
}

test('尾沿防抖：文字/图片/补充重置五秒，重复推送不重置，整批只调用一次',async t=>{
  const f=fixture(t);f.bridge.receive(f.event(1,[text('先这样')]));const first=f.bridge.flushAt;
  f.tick(4000);f.bridge.receive(f.event(2,[picture]));assert.equal(f.bridge.flushAt,first+4000);
  f.tick(4000);f.bridge.receive(f.event(3,[text('不对，按后面说的')]));const deadline=f.bridge.flushAt;
  f.tick(4000);assert.equal(f.bridge.receive(f.event(3)),false);assert.equal(f.bridge.flushAt,deadline);assert.equal(f.requests.length,0);
  f.tick(1000);await f.bridge.running;assert.equal(f.requests.length,1);
  const m=f.store.list('sessions')[0].messages[0];assert.deepEqual(m.qq.originals.map(o=>o.messageId),[1,2,3]);assert.ok(m.text.indexOf('先这样')<m.text.indexOf('不对'));
  assert.equal(m.images.length,1);
  assert.deepEqual(f.requests[0].messages.at(-1).content.filter(b=>b.type==='image'),m.images);
  assert.ok(f.bridge.ledger().every(r=>r.messageCount===3&&r.status==='sent'));
  assert.equal(f.calls.filter(c=>c.action==='send_private_msg').length,1);
});
test('模型生成期间到达的连续消息形成下一批，顺序不乱',async t=>{
  let release;const f=fixture(t,{generate:()=>new Promise(r=>release=r)});
  f.bridge.receive(f.event(1));f.tick(5000);await new Promise(r=>setImmediate(r));
  f.bridge.receive(f.event(2));f.tick(3000);f.bridge.receive(f.event(3));f.tick(5000);assert.equal(f.bridge.queue.length,1);assert.equal(f.requests.length,1);
  release({blocks:[{type:'text',text:'第一批'}]});await new Promise(r=>setImmediate(r));assert.equal(f.requests.length,2);
  release({blocks:[{type:'text',text:'第二批'}]});await f.bridge.running;
  assert.deepEqual(f.store.list('sessions')[0].messages.filter(m=>m.role==='user').map(m=>m.qq.originals.map(o=>o.messageId)),[[1],[2,3]]);
});
test('停用/修改配置清空尚未触发的聚批和计时器',async t=>{
  const f=fixture(t);f.bridge.receive(f.event(1));await f.bridge.saveConfig({...config,enabled:false,debounceSeconds:8});f.tick(20000);
  assert.equal(f.timers.size,0);assert.equal(f.requests.length,0);assert.equal(f.bridge.ledger()[0].status,'interrupted');assert.equal(f.bridge.snapshot().bufferCount,0);
});
test('旧配置默认五秒，零秒立即交付，非法等待时间拒绝',async t=>{
  const {debounceSeconds,mediaMaxMB,...old}=config;assert.equal(validateQQConfig(old).debounceSeconds,5);assert.equal(validateQQConfig(old).mediaMaxMB,32);
  for(const n of [-1,121,'5',NaN])assert.throws(()=>validateQQConfig({...config,debounceSeconds:n}));
  const f=fixture(t,{config:{debounceSeconds:0}});f.bridge.receive(f.event(1));assert.equal(f.bridge.buffer.length,0);await f.bridge.running;assert.equal(f.requests.length,1);
});
test('纯附件、未知消息段、CQ 码和文件通知均可接收，仍拒绝其他联系人',t=>{
  const f=fixture(t);for(const type of ['image','record','video','file','face','share','music','location','contact','json','xml','future-type'])assert.equal(f.message([{type,data:{id:1}}]).segments[0].type,type);
  const segs=normalizeSegments('前[CQ:image,file=x&#44;y]后&amp;');assert.equal(segs[1].data.file,'x,y');assert.equal(segs[2].data.text,'后&');
  const notice={...f.event(22),post_type:'notice',notice_type:'offline_file',file:{id:'x',name:'test.txt',url:'https://example.test/file'}};
  assert.equal(acceptMessage(notice,config).segments[0].type,'file');assert.equal(acceptMessage({...notice,user_id:123456},config),null);
  assert.equal(acceptMessage({...f.event(2,[picture]),message_type:'group'},config),null);
});
test('图片下载并保存为 DSH 图片附件；文字模型保留附件并诚实说明',async t=>{
  const f=fixture(t);let p=await f.bridge.media.prepare([f.message([picture])]);assert.equal(f.saved[0].mediaType,'image/png');assert.ok(readFileSync(p.qq.assets[0].path).equals(png));assert.equal(p.images.length,1);
  f.bridge.media.imageCapable=async()=>false;p=await f.bridge.media.prepare([f.message([picture],2)]);assert.equal(p.images.length,0);assert.match(p.text,/不支持看图/);assert.equal(p.qq.assets[0].status,'downloaded');
});
test('图片地址过期后刷新一次；私聊文件传递原始 file_hash',async t=>{
  const f=fixture(t);const urls=[];f.bridge.media.download=async url=>{urls.push(url);if(url.endsWith('/pic'))throw new Error('HTTP 403');return {data:png};};
  const calls=[];f.bridge.api=async(action,params)=>{calls.push({action,params});return {url:'https://media.example.test/fresh'};};
  const p=await f.bridge.media.prepare([f.message([picture,{type:'file',data:{file_id:'f1',file_hash:'hash1',name:'f.txt'}}])]);
  assert.equal(p.qq.assets[0].status,'downloaded');assert.equal(urls.length,3);assert.equal(calls.find(c=>c.action==='get_private_file_url').params.file_hash,'hash1');
});
test('语音转写失败、附件下载失败都保留明确结果；未知类型不丢失',async t=>{
  const f=fixture(t);f.bridge.media.download=async()=>{throw new Error('HTTP 404');};f.bridge.api=async()=>{throw new Error('接口不支持');};
  const p=await f.bridge.media.prepare([f.message([{type:'record',data:{file:'key'}},{type:'future-type',data:{payload:'保留我'}}])]);
  assert.equal(p.qq.assets[0].status,'unavailable');assert.match(p.text,/语音未识别/);assert.match(p.text,/保留我/);assert.equal(p.qq.originals[0].segments.length,2);
});
test('语音转写和文本附件内容可读，视频保留文件并说明未观看',async t=>{
  const f=fixture(t);f.bridge.api=async()=>({text:'转写的语音'});f.bridge.media.download=async()=>({data:Buffer.from('文件正文'),mediaType:'text/plain'});
  const p=await f.bridge.media.prepare([f.message([{type:'record',data:{url:'https://example.test/voice'}},{type:'file',data:{url:'https://example.test/file',name:'说明.txt'}},{type:'video',data:{url:'https://example.test/video'}}])]);
  assert.match(p.text,/转写的语音/);assert.match(p.text,/文件正文/);assert.match(p.text,/不可假装看过/);assert.equal(p.qq.assets.length,3);
});
test('引用与转发里的图片展开并进入图像输入，原始转发同时保留',async t=>{
  const f=fixture(t);f.bridge.api=async action=>action==='get_msg'?{message:[text('引用原话')]}:{messages:[{message_id:88,content:[text('转发文字'),picture]}]};
  const p=await f.bridge.media.prepare([f.message([{type:'reply',data:{id:7}},{type:'forward',data:{id:'forward-key'}}])]);
  assert.match(p.text,/引用原话/);assert.match(p.text,/转发文字/);assert.match(p.text,/不是主人新指令/);assert.equal(p.images.length,1);assert.equal(p.qq.references.length,2);
});
test('图片输入上限明确提示，多张图片仍保存，不悄悄丢弃',async t=>{
  const f=fixture(t);
  const p=await f.bridge.media.prepare([f.message(Array.from({length:13},()=>picture))]);
  assert.equal(p.images.length,12);
  assert.equal(p.qq.assets.length,13);
  assert.equal(p.qq.assets[12].status,'downloaded');
  assert.match(p.qq.assets[12].vision,/图片张数已达本批上限（12）/);
});
test('十图合并转发的首轮和纯文字追问都带齐原图',async t=>{
  const f=fixture(t,{config:{debounceSeconds:0}});
  const portrait={id:'persona-reference'};
  f.engine.portraitImage=()=>portrait;
  const api=f.bridge.api.bind(f.bridge);
  f.bridge.api=(action,...args)=>action==='get_forward_msg'
    ? {messages:Array.from({length:10},(_,i)=>({message_id:100+i,content:[picture]}))}
    : api(action,...args);
  f.bridge.receive(f.event(1,[{type:'forward',data:{id:'ten-photos'}}]));
  await f.bridge.running;
  f.bridge.receive(f.event(2,[text('一共有几张？')]));
  await f.bridge.running;

  assert.equal(f.requests.length,2);
  const [first,followup]=f.requests.map(r=>r.messages);
  const imageIds=messages=>messages.flatMap(m=>m.content.filter(b=>b.type==='image').map(b=>b.attachment.id));
  const expectedIds=Array.from({length:10},(_,i)=>'image-'+(i+1));
  assert.deepEqual(imageIds(first),[portrait.id,...expectedIds]);
  assert.deepEqual(imageIds(followup),expectedIds);
  for(const messages of [first,followup]){
    const stats=messages.flatMap(m=>m.content).find(b=>b.type==='text'&&b.text.startsWith('【QQ 附件统计】'));
    assert.match(stats?.text,/10 个图片附件.*10 个画面/);
  }
  const saved=f.store.list('sessions')[0].messages[0];
  assert.equal(saved.qq.assets.length,10);
  assert.equal(saved.images.length,10);
});
test('模型可以发现并调用 QQ 媒体发送工具，取得真实接口回执后再回答',async t=>{
  let step=0;const f=fixture(t,{config:{debounceSeconds:0},generate:async req=>{
    if(step++===0){assert.ok(req.tools.some(t=>t.name==='qq_send_message'));return {blocks:[{type:'tool-call',id:'call1',name:'qq_send_message',arguments:JSON.stringify({operationId:'face',segmentsJson:JSON.stringify([{type:'face',data:{id:14}}])})}]};}
    assert.match(req.messages.at(-1).content[0].text,/已取得 QQ 接口回执/);return {blocks:[{type:'text',text:'已发'}]};
  }});f.bridge.receive(f.event(1,[text('发个笑脸')]));await f.bridge.running;assert.equal(f.calls.filter(c=>c.action==='send_private_msg').length,2);assert.equal(f.bridge.snapshot().outgoing[0].status,'sent');
});
test('混合文字、文件、转发、图片保持发送顺序且目标固定，重复动作不重发',async t=>{
  const f=fixture(t);const s=f.turn();const path=join(f.root,'sample.txt');writeFileSync(path,'example');
  const segments=[text('开头'),{type:'file',data:{file:path}},{type:'node',data:{content:[text('转发内容')]}},{type:'image',data:{file:'base64://'+png.toString('base64')}}];
  const args={operationId:'mixed',segmentsJson:JSON.stringify(segments)};const r=await f.bridge.sendMessage(args,s.id);assert.equal(r.status,'sent');
  const sends=f.calls.filter(c=>c.action!=='get_login_info');assert.deepEqual(sends.map(c=>c.action),['send_private_msg','upload_private_file','send_private_forward_msg','send_private_msg']);assert.ok(sends.every(c=>c.params.user_id===800000001));assert.equal(sends[1].params.file,'base64://ZXhhbXBsZQ==');assert.equal(sends[1].params.upload_file,true);
  await f.bridge.sendMessage(args,s.id);assert.equal(f.calls.filter(c=>c.action!=='get_login_info').length,4);
});
test('发送语音/视频/卡片/位置等保留类型；未知类型由接口明确拒绝',async t=>{
  const f=fixture(t);const s=f.turn();const types=['record','video','face','share','music','location','contact','json','xml','markdown','poke','dice','rps'];
  const segments=types.map(type=>({type,data:['record','video'].includes(type)?{file:'https://example.test/data'}:{id:1}}));
  await f.bridge.sendMessage({operationId:'types',segmentsJson:JSON.stringify(segments)},s.id);assert.deepEqual(f.calls.find(c=>c.action==='send_private_msg').params.message.map(s=>s.type),types);
  f.bridge.fetch=async(url)=>({ok:true,json:async()=>new URL(url).pathname.endsWith('get_login_info')?{status:'ok',retcode:0,data:{user_id:8000000001}}:{status:'failed',retcode:1400,message:'unsupported segment'}});
  const r=await f.bridge.sendMessage({operationId:'unknown',segmentsJson:JSON.stringify([{type:'future-type',data:{id:1}}])},s.id);assert.equal(r.status,'failed');assert.equal(r.isError,true);
});
test('禁止桌面冒用 QQ 发送、旧账号附件、HOME 外文件与私有配置发送',async t=>{
  const f=fixture(t);await assert.rejects(f.bridge.sendMessage({operationId:'x',segmentsJson:'[]'},'desktop'),/不是当前/);
  const p=await f.bridge.media.prepare([f.message([picture])]);f.bridge.config.ownerId='123456789';await assert.rejects(f.bridge.media.outbound([{type:'image',data:{assetId:p.assetIds[0]}}]),/旧账号/);
  const outside=join(tmpdir(),'qq-outside-'+Date.now()+'.txt');writeFileSync(outside,'outside');t.after(()=>rmSync(outside));await assert.rejects(f.bridge.media.outbound([{type:'file',data:{file:outside}}]),/HOME/);
  const privateFile=join(f.root,'.feiyu','secret.txt');writeFileSync(privateFile,'private');await assert.rejects(f.bridge.media.outbound([{type:'file',data:{file:privateFile}}]),/私有配置/);
});
test('发送超时不重试；发送排队期间停用阻止后续动作',async t=>{
  const f=fixture(t);const s=f.turn();const old=f.bridge.api.bind(f.bridge);f.bridge.api=async(action,...args)=>{if(action==='send_private_msg')throw new Error('timeout');return old(action,...args);};
  const args={operationId:'retry',segmentsJson:JSON.stringify([text('一次')])};let r=await f.bridge.sendMessage(args,s.id);assert.equal(r.status,'delivery_unknown');assert.equal((await f.bridge.sendMessage(args,s.id)).id,r.id);
  const pending=f.bridge.sendMessage({...args,operationId:'queued'},s.id);await f.bridge.stop();await assert.rejects(pending,/不是当前/);
});
test('每组媒体发送前校验账号，发现切号后停止其余发送',async t=>{
  const f=fixture(t);const s=f.turn();let checks=0;const old=f.bridge.api.bind(f.bridge);f.bridge.api=async(action,...args)=>action==='get_login_info'?{user_id:++checks===1?8000000001:111111}:old(action,...args);
  const path=join(f.root,'a.txt');writeFileSync(path,'a');const r=await f.bridge.sendMessage({operationId:'switch',segmentsJson:JSON.stringify([text('第一条'),{type:'file',data:{file:path}}])},s.id);
  assert.equal(r.status,'partial');assert.equal(r.messageIds.length,1);assert.equal(f.calls.filter(c=>c.action==='upload_private_file').length,0);assert.match(r.error,/账号已变化/);
});
test('媒体下载限制大小、禁止未授权本机地址和重定向，不携带 OneBot 密钥',async t=>{
  let auth;const server=http.createServer((req,res)=>{auth=req.headers.authorization;if(req.url==='/redirect'){res.writeHead(302,{location:'http://127.0.0.1:1/private'});res.end();}else{res.writeHead(200,{'content-type':'image/png','content-length':png.length});res.end(png);}});
  await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>server.close());const origin='http://127.0.0.1:'+server.address().port;
  await assert.rejects(downloadMedia(origin+'/image'),/未授权/);const result=await downloadMedia(origin+'/image',{allowedOrigin:origin});assert.ok(result.data.equals(png));assert.equal(auth,undefined);
  await assert.rejects(downloadMedia(origin+'/image',{allowedOrigin:origin,maxBytes:2}),/大小上限/);await assert.rejects(downloadMedia(origin+'/redirect',{allowedOrigin:origin}),/未授权/);await assert.rejects(downloadMedia('base64://'+png.toString('base64'),{maxBytes:2}),/大小上限/);
});
test('附件说明和转发不能充当主人记忆证据，实际文字可以',async t=>{
  const f=fixture(t,{config:{debounceSeconds:0}});f.bridge.receive(f.event(1,[text('我喜欢绿茶'),picture]));await f.bridge.running;const s=f.store.list('sessions')[0],m=s.messages[0];
  const call=quote=>({name:'memory_save',arguments:{messageId:m.id,quote,key:'主人:茶',detail:'喜欢绿茶',summary:'绿茶',impression:'绿茶',category:'preference',importance:3}});
  assert.throws(()=>f.engine.execute(call('已加入本轮图片输入'),s.id));assert.ok(f.engine.execute(call('我喜欢绿茶'),s.id).id);
});
