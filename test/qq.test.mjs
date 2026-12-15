import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,writeFileSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {HomeStore} from '../core.js';
import {HomeEngine} from '../engine.js';
import {QQBridge,acceptMessage,validateQQConfig} from '../qq-bridge.js';

const config={enabled:true,debounceSeconds:0,mediaMaxMB:32,selfId:'8000000001',ownerId:'800000001',httpUrl:'http://localhost:3002',wsUrl:'ws://localhost:3003',httpToken:'test-secret',wsToken:'test-secret'};
const event=(id=1,text='你好')=>({post_type:'message',message_type:'private',sub_type:'friend',self_id:8000000001,user_id:800000001,sender:{user_id:800000001},time:Date.now()/1000,message_id:id,message:[{type:'text',data:{text}}]});
function fixture(t,{generate,failSend=false}={}){
  const root=mkdtempSync(join(tmpdir(),'feiyu-qq-'));const store=new HomeStore(root);const calls=[];
  const engine=new HomeEngine(store,generate||(async()=>({blocks:[{type:'text',text:'你好主人'}]})),()=>({provider:'test',model:'fake'}));
  const bridge=new QQBridge(store,engine,{fetchImpl:async(url,options)=>{
    const action=new URL(url).pathname.slice(1);calls.push({action,params:JSON.parse(options.body)});
    if(action==='send_private_msg'&&failSend)throw new Error('connection lost');
    return {ok:true,json:async()=>({status:'ok',retcode:0,data:action==='get_login_info'?{user_id:8000000001}:{message_id:calls.length}})};
  }});
  bridge.config={...config};bridge.stopped=false;bridge.state.connected=true;
  t.after(async()=>{await bridge.stop();await engine.close();await bridge.running;store.close();rmSync(root,{recursive:true,force:true});});
  return {root,store,engine,bridge,calls};
}
test('只接受当前机器人和主人的好友私聊，拒绝群聊、冒名、自己、旧消息及空消息',()=>{
  assert.equal(acceptMessage(event(),config).text,'你好');
  for(const change of [{self_id:12345},{user_id:12345},{sender:{user_id:12345}},{user_id:8000000001},{message_type:'group'},{sub_type:'group'},{post_type:'message_sent'},{time:Date.now()/1000-301},{message_id:null},{message:[]}])assert.equal(acceptMessage({...event(),...change},config),null);
});
test('QQ 进入与桌面共用的当下会话，共享主人记忆和身份；文本回复取得回执',async t=>{
  let prompt;const f=fixture(t,{generate:async req=>{prompt=req.messages[0].content[0].text;return {blocks:[{type:'text',text:'测试 [CQ:at,qq=all]'}]};}});
  const desktop=f.store.route();f.store.remember({key:'茶',detail:'主人喜欢乌龙茶'},{manual:true});
  assert.equal(f.bridge.receive(event(1,'乌龙茶')),true);await f.bridge.running;
  const qq=f.store.list('sessions').find(s=>s.channel==='qq:private:800000001');assert.ok(qq);assert.equal(qq.id,desktop.id);assert.deepEqual(qq.messages.map(m=>m.channel),['qq:private:800000001','qq:private:800000001']);assert.equal(qq.scope,'owner');
  assert.match(prompt,/主人喜欢乌龙茶/);assert.match(prompt,/本轮入口是主人 QQ 私聊/);assert.match(prompt,new RegExp(f.store.get('kv','identity').id));
  const send=f.calls.find(c=>c.action==='send_private_msg');assert.equal(send.params.user_id,800000001);assert.deepEqual(send.params.message,[{type:'text',data:{text:'测试 [CQ:at,qq=all]'}}]);assert.equal(f.bridge.ledger()[0].status,'sent');
});
test('重复事件和重连后重放不重复生成或发送；快速多条消息按序回复',async t=>{
  const f=fixture(t);assert.equal(f.bridge.receive(event(1,'第一条')),true);assert.equal(f.bridge.receive(event(1,'第一条')),false);assert.equal(f.bridge.receive(event(2,'第二条')),true);await f.bridge.running;
  assert.equal(f.calls.filter(c=>c.action==='send_private_msg').length,2);assert.equal(f.store.list('sessions').length,1);assert.deepEqual(f.store.list('sessions')[0].messages.filter(m=>m.role==='user').map(m=>m.text),['第一条','第二条']);
  const other=new QQBridge(f.store,f.engine);other.config=config;other.stopped=false;other.state.connected=true;assert.equal(other.receive(event(1)),false);await other.stop();
});
test('空闲过期后 QQ 消息开始新的当下会话',async t=>{
  const f=fixture(t);f.bridge.receive(event(1));await f.bridge.running;const first=f.store.list('sessions')[0];first.lastActivity-=31*60000;f.store.put('sessions',first.id,first);
  f.bridge.receive(event(2));await f.bridge.running;assert.equal(f.store.list('sessions').length,2);assert.ok(f.store.list('sessions').every(s=>s.channel==='qq:private:800000001'));
});
test('模型失败不会把旧回复发到 QQ',async t=>{
  const f=fixture(t,{generate:async()=>{throw new Error('model failed');}});f.bridge.receive(event());await f.bridge.running;
  assert.equal(f.calls.filter(c=>c.action==='send_private_msg').length,0);assert.equal(f.bridge.ledger()[0].status,'failed');
});
test('发送超时记录结果不确定，不自动重试或伪报成功',async t=>{
  const f=fixture(t,{failSend:true});f.bridge.receive(event());await f.bridge.running;assert.equal(f.bridge.ledger()[0].status,'delivery_unknown');assert.equal(f.bridge.state.lastSent,null);assert.equal(f.bridge.receive(event()),false);assert.equal(f.calls.filter(c=>c.action==='send_private_msg').length,1);
});
test('长回复逐段发送，完整保留 Unicode 字符及回执',async t=>{
  const answer='🐟'.repeat(2000);const f=fixture(t,{generate:async()=>({blocks:[{type:'text',text:answer}]})});f.bridge.receive(event());await f.bridge.running;
  const sends=f.calls.filter(c=>c.action==='send_private_msg');assert.equal(sends.length,2);assert.equal(sends.map(c=>c.params.message[0].data.text).join(''),answer);assert.equal(f.bridge.ledger()[0].messageIds.length,2);
});
test('发送前再次检查实际账号，避免切号后发送',async t=>{
  const f=fixture(t);f.bridge.api=async()=>({user_id:123456});f.bridge.receive(event());await f.bridge.running;assert.equal(f.bridge.ledger()[0].status,'failed');assert.match(f.bridge.ledger()[0].error,/账号已变化/);
});
test('停止期间生成的回复不会继续发送；密钥不出现在状态错误里',async t=>{
  let release;const f=fixture(t,{generate:()=>new Promise(r=>release=r)});f.bridge.receive(event());await new Promise(r=>setImmediate(r));await f.bridge.stop();release({blocks:[{type:'text',text:'不应发送'}]});await f.bridge.running;assert.equal(f.calls.length,0);assert.equal(f.bridge.ledger()[0].status,'failed');assert.equal(f.bridge.safeError(new Error('token test-secret')),'token [已隐藏]');assert.ok(!JSON.stringify(f.bridge.snapshot()).includes('test-secret'));
});
test('QQ 配置可修改地址端口账号；空令牌保留原值且不回显',async t=>{
  const f=fixture(t);const next={...f.bridge.settings(),enabled:false,httpUrl:'http://192.0.2.8:4100/onebot',wsUrl:'ws://192.0.2.8:4101/events',selfId:'123456789',ownerId:'987654321',httpToken:'',wsToken:'new-ws-secret'};
  const result=await f.bridge.saveConfig(next);const saved=JSON.parse(readFileSync(f.bridge.path,'utf8'));
  assert.equal(saved.httpUrl,next.httpUrl);assert.equal(saved.wsUrl,next.wsUrl);assert.equal(saved.httpToken,config.httpToken);assert.equal(saved.wsToken,'new-ws-secret');
  assert.equal(saved.ownerId,next.ownerId);assert.equal(result.phase,'已停用');assert.ok(!JSON.stringify(result).includes('secret'));assert.equal(result.config.httpTokenSet,true);
  const reloaded=new QQBridge(f.store,f.engine);await reloaded.start();assert.equal(reloaded.settings().ownerId,next.ownerId);assert.equal(reloaded.config.wsToken,'new-ws-secret');await reloaded.stop();
});
test('错误配置在停止旧连接之前拒绝，URL 不携带令牌',async t=>{
  const f=fixture(t);for(const patch of [{httpUrl:'not a url'},{wsUrl:'http://example.test'},{httpUrl:'http://x/?access_token=secret'},{wsUrl:'ws://u:p@x/'},{ownerId:config.selfId},{enabled:'yes'},{httpToken:'bad\nheader'}]){
    await assert.rejects(f.bridge.saveConfig({...config,...patch}));assert.equal(f.bridge.stopped,false);assert.equal(f.bridge.config.httpUrl,config.httpUrl);
  }
  assert.throws(()=>validateQQConfig({...config,httpToken:''}),/不能为空/);
  assert.equal(validateQQConfig({...config,unrelated:'drop'}).unrelated,undefined);
});
test('更换连接会清空旧队列并取消旧回复，保存后再连接新目标',async t=>{
  let release;const f=fixture(t,{generate:()=>new Promise(r=>release=r)});f.bridge.receive(event(700));f.bridge.receive(event(701));await new Promise(r=>setImmediate(r));let connected;
  f.bridge.connect=gen=>{connected={gen,config:{...f.bridge.config},running:f.bridge.running};};
  const saving=f.bridge.saveConfig({...config,httpUrl:'http://192.0.2.9:5001',wsUrl:'ws://192.0.2.9:5002',ownerId:'123456789'});
  assert.equal(f.bridge.stopped,true);assert.equal(f.bridge.queue.length,0);assert.equal(f.engine.jobs.values().next().value.controller.signal.aborted,true);
  await assert.rejects(f.bridge.saveConfig(config),/正在保存/);release({blocks:[{type:'text',text:'旧回复'}]});await saving;
  assert.equal(f.calls.length,0);assert.equal(connected.config.ownerId,'123456789');assert.equal(connected.running,null);assert.equal(f.bridge.ledger().find(r=>r.id.endsWith(':701')).status,'interrupted');
  assert.equal(acceptMessage(event(702),f.bridge.config),null);
});
test('首次通过表单保存配置，启用与停用复用已保存连接信息',async t=>{
  const f=fixture(t);await f.bridge.stop();f.bridge.config=null;let connects=0;f.bridge.connect=()=>connects++;
  await f.bridge.saveConfig({...config,enabled:false});assert.equal(connects,0);
  await f.bridge.setEnabled(true);assert.equal(connects,1);assert.equal(f.bridge.config.httpToken,config.httpToken);
  await f.bridge.setEnabled(false);assert.equal(f.bridge.settings().enabled,false);assert.equal(f.bridge.state.phase,'已停用');
});
test('HTTP 自定义前缀路径和端口在请求时保留',async t=>{
  const f=fixture(t);f.bridge.config.httpUrl='http://192.0.2.10:4800/onebot';let target;
  f.bridge.fetch=async url=>{target=String(url);return{ok:true,json:async()=>({status:'ok',retcode:0,data:{}})};};
  await f.bridge.api('get_status');assert.equal(target,'http://192.0.2.10:4800/onebot/get_status');
});
