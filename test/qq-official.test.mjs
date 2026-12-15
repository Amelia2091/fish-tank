import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync,writeFileSync,existsSync,readdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,dirname} from 'node:path';
import {HomeStore} from '../core.js';
import {HomeEngine} from '../engine.js';
import {OfficialQQBridge,officialMessage,validateOfficialConfig,splitOfficialReply,officialImageUrl} from '../qq-official.js';
import {OfficialTransport} from '../qq-official-transport.js';
import {spawnSync} from 'node:child_process';
import {QQBridge} from '../qq-bridge.js';
import {Enhancements} from '../enhancements.js';

const config={appId:'8000000002',appSecret:'test'.repeat(4),ownerOpenid:'OWNER_OPENID_123456',enabled:true,sandbox:false,debounceSeconds:0};
const event=(id='m1',text='乌龙茶',openid=config.ownerOpenid)=>({op:0,t:'C2C_MESSAGE_CREATE',s:2,d:{id,author:{user_openid:openid},content:text,timestamp:new Date().toISOString()}});
const tick=()=>new Promise(r=>setImmediate(r));
function fixture(t,{generate,send,fetchImpl,imageCapable=async()=>true,replyWait=async()=>{},gifRenderer}={}){
  const root=mkdtempSync(join(tmpdir(),'fish-official-')),store=new HomeStore(root),sent=[];
  const engine=new HomeEngine(store,generate|| (async()=>({blocks:[{type:'text',text:'你好主人'}]})),()=>({provider:'fixture',model:'fixture'}));
  const transport={stop(){},start(){},api:async(path,body,signal)=>{sent.push({path,body});return send?send(path,body,signal):{id:'receipt-'+sent.length};}};
  const bridge=new OfficialQQBridge(store,engine,{transport,fetchImpl,imageCapable,replyWait,gifRenderer,saveImage:async()=>({id:'saved-image'})});engine.officialQQ=bridge;
  bridge.config={...config};bridge.stopped=false;bridge.state.connected=true;bridge.state.enabled=true;
  t.after(async()=>{await bridge.stop();await engine.close();store.close();assert.ok(resolve(root).startsWith(resolve(tmpdir())));rmSync(root,{recursive:true,force:true});});
  return {root,store,engine,bridge,sent};
}
test('官方凭据校验、密钥留空保留、更换账号不继承主人',()=>{
  assert.equal(validateOfficialConfig({...config,appSecret:''},config).appSecret,config.appSecret);
  assert.equal(validateOfficialConfig({...config,appId:'8000000003',ownerOpenid:undefined}).ownerOpenid,'');
  assert.throws(()=>validateOfficialConfig({...config,appId:'8000000003',appSecret:''},config),/AppSecret/);
  for(const patch of [{appId:'abc'},{appSecret:'***'},{ownerOpenid:'../x'},{enabled:'true'},{sandbox:0},{debounceSeconds:Infinity},{debounceSeconds:-1}])assert.throws(()=>validateOfficialConfig({...config,...patch}));
});
test('只识别官方单聊，拒绝畸形消息、旧消息、机器人及其他事件',()=>{
  assert.equal(officialMessage(event(),config).text,'乌龙茶');
  for(const patch of [{op:2},{t:'GROUP_AT_MESSAGE_CREATE'},{d:{...event().d,id:''}},{d:{...event().d,timestamp:'bad'}},{d:{...event().d,timestamp:new Date(Date.now()-301000).toISOString()}},{d:{...event().d,attachments:{}}},{d:{...event().d,author:{user_openid:config.ownerOpenid,bot:true}}},{d:{...event().d,content:{}}}])assert.equal(officialMessage({...event(),...patch},config),null);
});
test('官方入口共享 HOME、人设、记忆和任务，进入同一个当下会话并保留真实回执',async t=>{
  let req;const f=fixture(t,{generate:async r=>{req=r;return {blocks:[{type:'text',text:'我记得你喜欢乌龙茶'}]};}});
  f.store.saveSettings({name:'肥鱼',persona:'住在同一个鱼缸'});f.store.remember({key:'茶',detail:'主人喜欢乌龙茶'},{manual:true});f.store.task({title:'备用入口验证',status:'pending'},{manual:true});const desktop=f.store.route();
  f.engine.qqBridge={replyPrompt:()=>{throw Error('不可走 OneBot');},modelSchemas:()=>[{name:'qq_reply'}]};
  assert.equal(f.bridge.receive(event()),true);await f.bridge.running;
  const s=f.store.list('sessions').find(x=>x.channel.startsWith('qq:official:'));assert.equal(s.id,desktop.id);assert.equal(s.scope,'owner');
  const prompt=req.messages[0].content[0].text;assert.match(prompt,/主人喜欢乌龙茶/);assert.match(prompt,/备用入口验证/);assert.match(prompt,/住在同一个鱼缸/);assert.match(prompt,/QQ 官方机器人单聊/);assert.match(prompt,new RegExp(f.store.get('kv','identity').id));
  assert.equal(req.tools.some(t=>t.name==='qq_reply'),false);assert.equal(f.sent[0].body.msg_id,'m1');assert.equal(f.sent[0].body.msg_seq,1);assert.equal(f.sent[0].path,'/v2/users/'+config.ownerOpenid+'/messages');assert.equal(f.bridge.ledger()[0].status,'sent');assert.equal(s.messages.at(-1).qqDelivery.bubbles[0].messageIds[0],'receipt-1');assert.equal(s.busy,false);
});
test('非主人拒绝；官方和 OneBot 工具互不串用；不兼容扩展不可调用',async t=>{
  const f=fixture(t);f.engine.qqBridge={modelSchemas:()=>[{name:'qq_reply'}]};f.engine.enhancements={schemas:()=>[{name:'qzone_interact'},{name:'calculate'}],handles:()=>true,execute:()=>{throw Error('不应执行');}};
  assert.equal(f.bridge.receive(event('other','你好','STRANGER_OPENID')),false);assert.equal(f.store.list('sessions').length,0);
  const s=f.store.route(f.bridge.channel());assert.deepEqual(f.engine.extensionSchemas(s).map(t=>t.name),['calculate']);
  for(const name of ['qq_reply','qq_send_message','qq_sticker_save','qzone_interact'])assert.throws(()=>f.engine.execute({name,arguments:{}},s.id));
});
test('一次性口令绑定，未绑定不接受聊天、不自动认第一个人',async t=>{
  const f=fixture(t);f.bridge.config.ownerOpenid='';
  assert.equal(f.bridge.receive(event('first','你好','STRANGER_OPENID')),false);
  const {command}=f.bridge.pair();assert.equal(f.bridge.receive(event('wrong','/绑定 wrong')),false);
  assert.equal(f.bridge.receive(event('bind',command)),true);await f.bridge.running;
  assert.equal(f.bridge.config.ownerOpenid,config.ownerOpenid);assert.equal(JSON.parse(readFileSync(f.bridge.path)).ownerOpenid,config.ownerOpenid);assert.equal(f.bridge.pairing,null);assert.equal(f.store.list('sessions').length,0);assert.equal(f.sent.length,1);
  assert.throws(()=>f.bridge.pair(),/已有主人/);assert.equal(f.bridge.receive(event('bind',command)),false);
  const snapshot=JSON.stringify(f.bridge.snapshot());assert.ok(!snapshot.includes(config.appSecret));assert.ok(!snapshot.includes(command));
});
test('过期绑定、保存后旧口令无效；凭据不在快照或错误回显',async t=>{
  const f=fixture(t);f.bridge.config.ownerOpenid='';const p=f.bridge.pair();f.bridge.pairing.until=Date.now()-1;assert.equal(f.bridge.receive(event('expired',p.command)),false);
  await f.bridge.save({...f.bridge.config,enabled:false});assert.equal(f.bridge.pairing,null);assert.equal(f.bridge.snapshot().config.appSecretSet,true);assert.equal(f.bridge.snapshot().config.appSecret,undefined);assert.equal(f.bridge.safeError(new Error(config.appSecret)),'[已隐藏]');assert.equal(f.bridge.state.phase,'已停用');
});
test('重复推送与重启重放不重复调用模型或发送',async t=>{
  const f=fixture(t);f.bridge.receive(event());assert.equal(f.bridge.receive(event()),false);await f.bridge.running;
  f.bridge.persist(f.bridge.config);await f.bridge.stop();f.bridge.start();assert.equal(f.bridge.receive(event()),false);assert.equal(f.sent.length,1);
});
test('聚批按顺序进模型，用最后一条消息作为被动回复锚点',async t=>{
  const f=fixture(t);f.bridge.config.debounceSeconds=60;f.bridge.receive(event('one','第一条'));f.bridge.receive(event('two','第二条'));assert.equal(f.sent.length,0);f.bridge.flush();await f.bridge.running;
  const s=f.store.list('sessions')[0];assert.equal(s.messages[0].text,'第一条\n第二条');assert.equal(f.sent[0].body.msg_id,'two');assert.equal(f.bridge.ledger().every(x=>x.status==='sent'),true);
});
test('发送超时不重试，记录不确定状态；明确拒绝记录失败',async t=>{
  const f=fixture(t,{send:async()=>{throw Error('connection lost');}});f.bridge.receive(event());await f.bridge.running;assert.equal(f.bridge.ledger()[0].status,'delivery_unknown');assert.equal(f.bridge.state.lastSent,null);assert.equal(f.sent.length,1);assert.equal(f.bridge.receive(event()),false);assert.ok(f.store.list('sessions')[0].messages.at(-1).qqDelivery.uncertain);
  const g=fixture(t,{send:async()=>{throw Object.assign(Error('rejected'),{rejected:true});}});g.bridge.receive(event());await g.bridge.running;assert.equal(g.bridge.ledger()[0].status,'failed');assert.equal(g.store.list('sessions')[0].messages.at(-1).qqDelivery.uncertain,undefined);
});
test('模型失败不发送旧答案，停用时取消模型且不外发',async t=>{
  const f=fixture(t,{generate:async()=>{throw Error('model failed');}});f.bridge.receive(event());await f.bridge.running;assert.equal(f.sent.length,0);assert.equal(f.bridge.ledger()[0].status,'failed');
  let entered;const ready=new Promise(r=>entered=r);const g=fixture(t,{generate:async req=>{entered();await new Promise((_,reject)=>req.signal.addEventListener('abort',()=>reject(Error('aborted')),{once:true}));}});g.bridge.receive(event());await ready;await g.bridge.stop();assert.equal(g.sent.length,0);assert.equal(g.bridge.ledger()[0].status,'interrupted');assert.equal(g.store.list('sessions')[0].busy,false);
});
test('长文本保持 Unicode、最多四条；超限不发送残缺内容',async t=>{
  assert.equal(splitOfficialReply('🐟'.repeat(2000)).join(''),'🐟'.repeat(2000));assert.throws(()=>splitOfficialReply('a'.repeat(7201)),/四条/);
  const f=fixture(t,{generate:async()=>({blocks:[{type:'text',text:'🐟'.repeat(2000)}]})});f.bridge.receive(event());await f.bridge.running;assert.deepEqual(f.sent.map(x=>x.body.msg_seq),[1,2]);assert.equal(f.sent.map(x=>x.body.content).join(''),'🐟'.repeat(2000));
  const g=fixture(t,{generate:async()=>({blocks:[{type:'text',text:'a'.repeat(7201)}]})});g.bridge.receive(event());await g.bridge.running;assert.equal(g.sent.length,0);assert.equal(g.bridge.ledger()[0].status,'failed');
});
test('静态图片实际进入模型；附件说明不作为主人原话证据',async t=>{
  let req;const png=Buffer.from([137,80,78,71,13,10,26,10,1]);const f=fixture(t,{generate:async r=>{req=r;return {blocks:[{type:'text',text:'收到图片'}]};},fetchImpl:async()=>new Response(png)});
  const p=event('image','看图');p.d.attachments=[{url:'https://gchat.qpic.cn/image',content_type:'image/png'}];f.bridge.receive(p);await f.bridge.running;
  assert.equal(req.messages.at(-1).content.some(x=>x.type==='image'),true);assert.match(req.messages[0].content[0].text,/"text":"看图"/);
  const s=f.store.list('sessions')[0],m=s.messages[0];assert.throws(()=>f.engine.execute({name:'memory_save',arguments:{messageId:m.id,quote:'静态图片已实际传入模型'}},s.id));
});
test('非腾讯或过大图片不下载、不伪装识别，附件仍有明确说明',async t=>{
  let fetched=0,req;const f=fixture(t,{fetchImpl:async()=>{fetched++;return new Response('x');},generate:async r=>{req=r;return {blocks:[{type:'text',text:'无法看见该图'}]};}});const p=event('image','');p.d.attachments=[{url:'http://127.0.0.1/private',content_type:'image/png'},{url:'https://qq.com.evil.test/a',content_type:'image/png'},{url:'https://gchat.qpic.cn/a',content_type:'voice'}];f.bridge.receive(p);await f.bridge.running;assert.equal(fetched,0);assert.equal(req.messages.at(-1).content.some(x=>x.type==='image'),false);assert.match(req.messages.at(-1).content[0].text,/图片未识别/);
});

class Socket extends EventTarget{
  static sockets=[];
  constructor(url){super();this.url=url;this.readyState=1;this.sent=[];Socket.sockets.push(this);}
  send(text){this.sent.push(JSON.parse(text));}
  message(p){this.dispatchEvent(new MessageEvent('message',{data:JSON.stringify(p)}));}
  close(){this.readyState=3;this.dispatchEvent(new Event('close'));}
  closed(code){this.readyState=3;this.dispatchEvent(Object.assign(new Event('close'),{code}));}
}
async function transportFixture(t,{fetchImpl}={}){
  const calls=[],states=[],events=[];
  const transport=new OfficialTransport({WebSocketImpl:Socket,onState:p=>states.push(p),onEvent:p=>events.push(p),fetchImpl:fetchImpl||(async(url,options)=>{calls.push({url,options});return Response.json(url.endsWith('getAppAccessToken')?{access_token:'access-token',expires_in:'7200'}:{url:'wss://api.bot.qq.com/websocket'});})});
  t.after(()=>transport.stop());transport.start(config);for(let i=0;i<5;i++)await tick();return {transport,calls,states,events,socket:transport.socket};
}
test('官方协议：token 鉴权、正确 Intent、READY 后才上线、心跳 ACK、会话恢复',async t=>{
  const f=await transportFixture(t);assert.equal(f.states.some(x=>x.connected),false);assert.equal(f.calls[0].url,'https://api.bot.qq.com/app/getAppAccessToken');assert.equal(JSON.parse(f.calls[0].options.body).clientSecret,config.appSecret);assert.equal(f.calls[1].options.headers.Authorization,'QQBot access-token');
  f.socket.message({op:10,d:{heartbeat_interval:45000}});assert.deepEqual(f.socket.sent[0],{op:2,d:{token:'QQBot access-token',intents:1<<25,shard:[0,1]}});f.socket.message({op:0,t:'READY',s:1,d:{session_id:'session'}});assert.equal(f.states.at(-1).connected,true);
  f.socket.message(event());assert.equal(f.events.length,1);f.socket.message({op:1});assert.deepEqual(f.socket.sent.at(-1),{op:1,d:2});f.socket.message({op:11});
  f.socket.closed(1006);clearTimeout(f.transport.retryTimer);await f.transport.connect(f.transport.generation);const other=f.transport.socket;other.message({op:10,d:{heartbeat_interval:45000}});assert.deepEqual(other.sent[0],{op:6,d:{token:'QQBot access-token',session_id:'session',seq:2}});other.message({op:0,t:'RESUMED',s:3,d:''});assert.equal(f.states.at(-1).connected,true);
});
test('官方协议：权限错误停止重连，无效会话重新鉴权，拒绝非官方网关',async t=>{
  const f=await transportFixture(t);f.socket.closed(4014);assert.equal(f.transport.stopped,true);assert.match(f.states.at(-1).lastError,/4014/);
  const g=await transportFixture(t);g.transport.sessionId='old';g.socket.message({op:9});assert.equal(g.transport.sessionId,null);clearTimeout(g.transport.retryTimer);await g.transport.connect(g.transport.generation);g.transport.socket.message({op:10,d:{heartbeat_interval:45000}});assert.equal(g.transport.socket.sent[0].op,2);
  const h=await transportFixture(t,{fetchImpl:async url=>Response.json(url.endsWith('getAppAccessToken')?{access_token:'token',expires_in:7200}:{url:'wss://evil.test/a'})});assert.equal(h.transport.socket,null);assert.equal(h.states.some(x=>x.connected),false);
});
test('停用后过期 token 请求不能恢复连接；401 不自动重试发送',async t=>{
  let release;const gate=new Promise(r=>release=r),calls=[];
  const f=await transportFixture(t,{fetchImpl:async url=>{calls.push(url);await gate;return Response.json({access_token:'late',expires_in:7200});}});f.transport.stop();release();await tick();await tick();assert.equal(calls.length,1);assert.equal(f.transport.socket,null);assert.equal(f.transport.token,'');
  const g=await transportFixture(t);g.transport.fetch=async()=>Response.json({code:11244},{status:401});await assert.rejects(g.transport.api('/v2/users/owner/messages',{content:'x'}),e=>e.rejected&&e.status===401);assert.equal(g.transport.token,'');
});

test('官方 err_code 业务拒绝、202 审核等待及 HTTP200 鉴权错误均正确分类',async t=>{
  const f=await transportFixture(t);f.transport.fetch=async()=>Response.json({err_code:40034005,message:'expired'});await assert.rejects(f.transport.api('/v2/users/owner/messages',{content:'x'}),e=>e.rejected&&e.code===40034005);
  f.transport.fetch=async()=>Response.json({err_code:304024},{status:202});await assert.rejects(f.transport.api('/v2/users/owner/messages',{content:'x'}),e=>e.pending&&!e.rejected);
  const g=fixture(t,{send:async()=>{throw Object.assign(Error('审核中'),{pending:true});}});g.bridge.receive(event());await g.bridge.running;assert.equal(g.bridge.ledger()[0].status,'pending_review');assert.equal(g.bridge.state.lastSent,null);assert.equal(g.sent.length,1);assert.equal(g.bridge.receive(event()),false);
  const h=await transportFixture(t,{fetchImpl:async()=>Response.json({err_code:11243})});assert.equal(h.transport.stopped,true);assert.match(h.states.at(-1).phase,/凭据/);
});
test('4006/49xx 重新 IDENTIFY，4009 保留会话 RESUME',async t=>{
  for(const code of [4006,4007,4900,4913,4009]){
    const f=await transportFixture(t);f.transport.sessionId='prior';f.transport.seq=3;f.socket.closed(code);clearTimeout(f.transport.retryTimer);await f.transport.connect(f.transport.generation);f.transport.socket.message({op:10,d:{heartbeat_interval:45000}});assert.equal(f.transport.socket.sent[0].op,code===4009?6:2);
  }
});
test('缺少心跳 ACK 会断开并退避重连；ACK 正常时保持在线',async t=>{
  t.mock.timers.enable({apis:['setTimeout','setInterval']});
  const f=await transportFixture(t);f.socket.message({op:10,d:{heartbeat_interval:1000}});f.socket.message({op:0,t:'READY',s:1,d:{session_id:'s'}});
  t.mock.timers.tick(800);assert.equal(f.socket.sent.at(-1).op,1);f.socket.message({op:11});t.mock.timers.tick(800);assert.equal(f.transport.socket,f.socket);
  t.mock.timers.tick(800);assert.equal(f.transport.socket,null);assert.equal(f.transport.retry,2000);assert.match(f.states.at(-1).phase,/等待重连/);f.transport.stop();
});
test('超过 4 MB 图片拒绝识别并保留原因',async t=>{
  let req;const f=fixture(t,{fetchImpl:async()=>new Response(Buffer.alloc(4*1024*1024+1)),generate:async r=>{req=r;return {blocks:[{type:'text',text:'图片过大'}]};}});const p=event('big','');p.d.attachments=[{url:'https://gchat.qpic.cn/a',content_type:'image/png'}];f.bridge.receive(p);await f.bridge.running;assert.match(req.messages.at(-1).content[0].text,/超过 4 MB/);assert.equal(req.messages.at(-1).content.some(x=>x.type==='image'),false);
});

test('官方截图三段闲聊发成三个独立气泡，每条有独立序号和回执',async t=>{
  const text='诶？\n\n主人～\n\n我在呢，这个入口也能用啦',gaps=[];
  const f=fixture(t,{generate:async()=>({blocks:[{type:'text',text}]}),replyWait:async ms=>{gaps.push(ms);}});f.bridge.receive(event());await f.bridge.running;
  assert.deepEqual(f.sent.map(x=>x.body.content),['诶？','主人～','我在呢，这个入口也能用啦']);assert.deepEqual(f.sent.map(x=>x.body.msg_seq),[1,2,3]);assert.ok(f.sent.every(x=>x.body.msg_id==='m1'));assert.deepEqual(gaps,[700,700]);
  const bubbles=f.store.list('sessions')[0].messages.at(-1).qqDelivery.bubbles;assert.equal(bubbles.length,3);assert.equal(new Set(bubbles.flatMap(x=>x.messageIds)).size,3);
});
test('官方拆气泡保留代码、列表、链接、长文结构，不按每个换行拆',()=>{
  for(const value of ['第一行\n第二行','```js\nconst x = 1;\n\nconst y = 2;\n```','https://example.com/a_b\n\n链接说明','长'.repeat(300)+'\n\n'+'文'.repeat(300)])assert.deepEqual(splitOfficialReply(value),[value]);
  const list=splitOfficialReply('- 第一项\n\n- 第二项');assert.equal(list.length,1);assert.match(list[0],/第一项[\s\S]*第二项/);
  assert.deepEqual(splitOfficialReply('诶……\n呆呆的……也还行啦\n\n嘿嘿。'),['诶……\n呆呆的……也还行啦','嘿嘿。']);
  assert.deepEqual(splitOfficialReply('晚安'),['晚安']);
});
test('官方分气泡等待时停用，已发送首条保留，剩余气泡不外发',async t=>{
  let waiting;const ready=new Promise(r=>waiting=r);
  const f=fixture(t,{generate:async()=>({blocks:[{type:'text',text:'第一条\n\n第二条\n\n第三条'}]}),replyWait:async(_ms,_v,{signal})=>{waiting();await new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(Error('已停止')),{once:true}));}});
  f.bridge.receive(event());await ready;await f.bridge.stop();assert.equal(f.sent.length,1);assert.equal(f.sent[0].body.content,'第一条');assert.equal(f.bridge.ledger()[0].status,'partial');assert.equal(f.store.list('sessions')[0].messages.at(-1).qqDelivery.bubbles.length,1);
});

test('官方真实 CDN 域名下载图片并进入模型，签名参数保持且诊断不泄露签名',async t=>{
  for(const host of ['multimedia.nt.qq.com.cn','qqbot.ugcimg.cn']){
    let req,url;const f=fixture(t,{fetchImpl:async u=>{url=u.href;return new Response(Buffer.from([137,80,78,71,13,10,26,10,1]));},generate:async r=>{req=r;return {blocks:[{type:'text',text:'看见图片'}]};}});
    const p=event(host,'看这张图');p.d.attachments=[{url:'https://'+host+'/download?appid=1406&fileid=a%2Fb%2Bc&sig=SECRET_SIGNED_QUERY',content_type:'image/png'}];f.bridge.receive(p);await f.bridge.running;
    assert.equal(url,p.d.attachments[0].url);assert.equal(req.messages.at(-1).content.filter(x=>x.type==='image').length,1);
    const receipt=f.bridge.ledger()[0];assert.equal(receipt.imageCount,1);assert.deepEqual(receipt.media,[{type:'image/png',host,status:'provided'}]);assert.equal(JSON.stringify(f.bridge.snapshot()).includes('SECRET_SIGNED_QUERY'),false);
  }
});
test('官方图片地址补全 HTTPS，拒绝相似域名、非标准端口及嵌入凭据',()=>{
  for(const prefix of ['http:','https:',''])assert.equal(officialImageUrl(prefix+'//multimedia.nt.qq.com.cn/download?fileid=a%2Fb').href,'https://multimedia.nt.qq.com.cn/download?fileid=a%2Fb');
  for(const url of ['https://multimedia.nt.qq.com.cn.evil.test/a','https://evil-multimedia.nt.qq.com.cn/a','https://qqbot.ugcimg.cn.evil.test/a','https://127.0.0.1/a','https://multimedia.nt.qq.com.cn:8080/a','https://user:pass@multimedia.nt.qq.com.cn/a'])assert.throws(()=>officialImageUrl(url));
});

test('官方 GIF 处理失败时准确报告并清理临时文件',async t=>{
  let request,temp;
  const f=fixture(t,{
    fetchImpl:async()=>new Response(Buffer.from('GIF89a-fixture')),
    gifRenderer:async({filePath})=>{temp=dirname(filePath);return {frames:[],pages:[]};},
    generate:async r=>{request=r;return {blocks:[{type:'text',text:'没取得画面'}]};}
  });
  const p=event('badgif','');
  p.d.attachments=[{url:'https://multimedia.nt.qq.com.cn/download',content_type:'image/gif'}];
  f.bridge.receive(p);await f.bridge.running;
  assert.equal(f.bridge.ledger()[0].imageCount,0);
  assert.match(request.messages.at(-1).content[0].text,/GIF 未取得完整分镜/);
  assert.equal(existsSync(temp),false);
});

test('官方 QQ 自动分批看完 65 帧，主对话一次回复',async t=>{
  const requests=[];
  const f=fixture(t,{
    fetchImpl:async()=>new Response(Buffer.from('GIF89a-fixture')),
    gifRenderer:async()=>({frames:Array.from({length:65},(_,index)=>({seconds:index/10,duration:0.1})),
      pages:Array.from({length:5},()=>({data:Buffer.from([255,216,255,217])}))}),
    generate:async req=>{requests.push(req);return {blocks:[{type:'text',text:'片段 '+requests.length}]};}
  });
  const p=event('longgif','');
  p.d.attachments=[{url:'https://multimedia.nt.qq.com.cn/download',content_type:'image/gif'}];
  f.bridge.receive(p);await f.bridge.running;
  assert.equal(requests.length,3);
  assert.deepEqual(requests.map(req=>req.messages.at(-1).content.filter(x=>x.type==='image').length),[4,1,0]);
  assert.equal(requests[0].tools,undefined);
  assert.match(requests[0].messages.at(-1).content[0].text,/第 1 至 64 帧/);
  assert.match(requests[1].messages.at(-1).content[0].text,/第 65 至 65 帧/);
  assert.match(requests[2].messages.at(-1).content.at(-1).text,/第 1 至 64 帧：片段 1[\s\S]*第 65 至 65 帧：片段 2/);
  assert.equal(f.bridge.ledger()[0].media[0].frames,65);
});

test('官方入口用真实 FFmpeg 将 17 帧 GIF 自动拼成两张图',async t=>{
  if(spawnSync('ffmpeg',['-version'],{windowsHide:true,timeout:5000}).status!==0){t.skip('此环境未安装 ffmpeg');return;}
  let req,bytes;const saved=[];const f=fixture(t,{fetchImpl:async()=>new Response(bytes),generate:async r=>{req=r;return {blocks:[{type:'text',text:'看到了动图'}]};}});
  const file=join(f.root,'official-moving.gif');const generated=spawnSync('ffmpeg',['-hide_banner','-loglevel','error','-f','lavfi','-i','testsrc=size=64x64:rate=100','-vf','setpts=N*8+mod(N\\,2)*3','-frames:v','17','-fps_mode','passthrough','-loop','0','-final_delay','29','-y',file],{windowsHide:true,timeout:15000});assert.equal(generated.status,0,String(generated.stderr));bytes=readFileSync(file);
  f.bridge.saveImage=async frame=>{saved.push(frame);return {id:'frame-'+saved.length};};const p=event('real-gif','');p.d.attachments=[{url:'https://multimedia.nt.qq.com.cn/download',content_type:'application/octet-stream',filename:'demo.gif'}];f.bridge.receive(p);await f.bridge.running;
  assert.equal(req.messages.at(-1).content.filter(x=>x.type==='image').length,2);assert.equal(saved.length,2);assert.ok(saved.every(x=>x.mediaType==='image/jpeg'&&x.data[0]===255&&x.data[1]===216));assert.ok(new Set(saved.map(x=>x.data.toString('base64'))).size>1);assert.equal(f.bridge.ledger()[0].media[0].frames,17);assert.match(req.messages.at(-1).content.at(-1).text,/110、50.*290/);
});

// Official videos: an unconfigured OneBot bridge supplies Enhancements' media helpers; storyboards are stubbed, ffprobe is real.
async function videoFixture(t,{fetch}={}){
  if(spawnSync('ffmpeg',['-version']).status!==0)return null;
  const requests=[],fetched=[];let file;
  const f=fixture(t,{generate:async r=>{requests.push(r);return {blocks:[{type:'text',text:'看完了'}]};},fetchImpl:async url=>{fetched.push(String(url));return fetch?.(String(url))??new Response(readFileSync(file));}});
  file=join(f.root,'clip.mp4');
  const sample=spawnSync('ffmpeg',['-v','error','-f','lavfi','-i','testsrc2=s=96x64:d=1','-c:v','mpeg4','-y',file],{timeout:9000});assert.equal(sample.status,0,sample.stderr?.toString());
  const onebot=new QQBridge(f.store,f.engine,{saveImage:async()=>({id:'saved-image'}),imageCapable:async()=>true});
  const ext=new Enhancements(f.store,onebot);t.after(()=>ext.close());
  f.engine.enhancements=ext;f.bridge.enhancements=ext;ext.officialQQ=f.bridge;
  const boards=[];
  ext.videoAnalysis.storyboard=async({filePath,count,duration})=>{boards.push(filePath);return {frames:Array.from({length:count},(_,i)=>({cell:i+1,seconds:i*duration/count})),pages:[{data:Buffer.from([255,216,255,217]),width:4,height:4,firstCell:1,lastCell:count}]};};
  return {...f,file,ext,requests,fetched,boards};
}
const videoEvent=(id,text,names)=>{const e=event(id,text);e.d.attachments=names.map(name=>({url:'https://multimedia.nt.qq.com.cn/download?fileid='+name,content_type:'video/mp4',filename:name}));return e;};
const officialSession=store=>store.list('sessions').find(x=>x.channel.startsWith('qq:official:'));

test('官方 QQ 的视频附件和 B 站链接在模型首轮前解析分镜，视频归属当前官方频道',async t=>{
  const f=await videoFixture(t);if(!f)return t.skip('缺少 ffmpeg');
  const share='https://b23.tv/abc123';
  f.ext.bili.openVideo=async args=>{assert.equal(args.video,share);return {metadata:{title:'站内视频',duration:1,subtitles:{text:'测试字幕'}},async *video(){yield {path:f.file};}};};
  assert.equal(f.bridge.receive(videoEvent('v1','看看 '+share,['clip.mp4'])),true);await f.bridge.running;
  assert.deepEqual(f.fetched,['https://multimedia.nt.qq.com.cn/download?fileid=clip.mp4']);
  assert.equal(f.boards.length,2);
  const s=officialSession(f.store),asset=s.messages[0].qq.assets[0];
  assert.equal(asset.account,s.channel);assert.ok(asset.path.startsWith(join(f.root,'.feiyu','qq-official-media')));assert.ok(readFileSync(asset.path).equals(readFileSync(f.file)));
  const content=f.requests[0].messages.filter(m=>m.role==='user').at(-1).content;
  assert.equal(content.filter(p=>p.type==='image').length,2);
  const notes=content.filter(p=>p.type==='text').map(p=>p.text).join('\n');
  assert.match(notes,/"source":"qq-official"/);assert.match(notes,/测试字幕/);
  assert.match(f.requests[0].messages[0].content[0].text,/视频分镜与字幕/);
  assert.equal(f.sent.length,1);assert.equal(f.bridge.ledger().at(-1).status,'sent');
  // Changing the owner closes the old channel's videos; unreferenced files are pruned after two days.
  f.bridge.config={...f.bridge.config,ownerOpenid:'OTHER_OPENID_123456'};
  assert.equal(f.bridge.ownsAsset(asset),false);
  await assert.rejects(f.ext.videoAnalysis.run('analyze',{source:'qq-official',assetId:asset.id},s),/没有可用的 官方 QQ 视频附件/);
  f.bridge.prune();assert.ok(existsSync(asset.path));
  f.store.deleteSession(s.id);f.store.put('kv','qq.official.asset.'+asset.id,{...asset,time:Date.now()-3*86400000});f.bridge.prune();
  assert.equal(existsSync(asset.path),false);assert.equal(f.store.get('kv','qq.official.asset.'+asset.id),undefined);
});

test('官方 QQ 视频超出大小或每批数量时不保留，关闭视频解析后不下载',async t=>{
  const f=await videoFixture(t,{fetch:url=>url.endsWith('big.mp4')?new Response(Buffer.alloc(9*1024*1024)):undefined});if(!f)return t.skip('缺少 ffmpeg');
  f.ext.save({videoSourceMB:8});
  assert.equal(f.bridge.receive(videoEvent('v2','',['big.mp4','a.mp4','b.mp4','c.mp4'])),true);await f.bridge.running;
  assert.deepEqual(f.fetched.map(u=>u.split('=').at(-1)),['big.mp4','a.mp4']);
  assert.equal(f.boards.length,1);
  const text=officialSession(f.store).messages[0].text;
  assert.match(text,/视频未取得：视频超过 8 MB/);assert.equal(text.match(/每批最多解析 2 个视频/g).length,2);
  assert.equal(readdirSync(join(f.root,'.feiyu','qq-official-media')).length,1);
  assert.deepEqual(f.bridge.ledger().at(-1).media.map(m=>m.status),['unavailable','provided','unsupported','unsupported']);
  f.ext.save({videoAnalysis:false});
  assert.equal(f.bridge.receive(videoEvent('v3','这个呢',['d.mp4'])),true);await f.bridge.running;
  assert.equal(f.fetched.length,2);assert.match(officialSession(f.store).messages.at(-2).text,/视频解析未开启/);
});
