import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync,readFileSync,rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import {join} from 'node:path';
import {HomeStore,DAY,validateSettings} from '../core.js';
import {HomeEngine} from '../engine.js';
function fixture(t) {const root=mkdtempSync(join(tmpdir(),'feiyu-test-'));let time=1800000000000;const s=new HomeStore(root,()=>time);t.after(()=>{try{s.close();}catch{}rmSync(root,{recursive:true,force:true});});return {s,root,advance:n=>{time+=n;}};}
test('空闲到期换会话；任务继续；明确恢复才带回原文',t=>{const {s,advance}=fixture(t);const a=s.route();s.append(a.id,'user','这是一段只属于旧会话的秘密');const task=s.task({title:'等待设备接入',status:'waiting'});advance(31*60000);s.maintain();const b=s.route();assert.notEqual(a.id,b.id);assert.equal(b.messages.length,0);assert.equal(s.get('tasks',task.id).status,'waiting');assert.equal(s.now().sessions.some(x=>x.id===a.id),false);assert.match(s.route('desktop','owner',{resumeId:a.id}).messages[0].text,/秘密/);});
test('运行中回复不能因超时归档',t=>{const {s,advance}=fixture(t);const a=s.route();s.setBusy(a.id,true);advance(DAY);s.maintain();assert.equal(s.session(a.id).status,'active');assert.throws(()=>s.archive(a.id),/进行中/);});
test('新入口仍使用同一个身份；私有 NOW 和记忆不会跨 scope 泄漏',t=>{const {s}=fixture(t);const identity=s.get('kv','identity').id;s.route('qq','private-a');s.route('telegram','private-b');s.remember({detail:'甲的隐私',key:'甲:秘密'},{scope:'private-a',manual:true});s.event('action','甲的设备操作','private-a');s.task({title:'甲的私有任务'},{scope:'private-a'});assert.equal(s.recall('', 'private-b').length,0);assert.equal(s.now('private-b').tasks.length,0);assert.equal(s.now('private-b').events.length,0);assert.equal(s.get('kv','identity').id,identity);});
test('模型复述不成为证据；同一消息不重复强化；真实新证据可强化',t=>{const {s}=fixture(t);const a=s.route();const m=s.append(a.id,'user','我喜欢喝茶');const c={key:'主人:饮料',detail:'主人喜欢喝茶',summary:'喜欢茶',impression:'茶',quote:'我喜欢喝茶'};const first=s.remember(c,{message:m});assert.equal(s.remember(c,{message:m}).duplicate,true);assert.equal(s.get('memories',first.id).confirmations,1);assert.throws(()=>s.remember(c,{message:{...m,id:'fake',role:'assistant',source:'model'}}),/证据/);const m2=s.append(a.id,'user','我喜欢喝茶');s.remember(c,{message:m2});assert.equal(s.get('memories',first.id).confirmations,2);});
test('读取不续命；记忆降级删除实际细节，最终删除正文并收缩文件',t=>{const {s,advance}=fixture(t);s.saveSettings({memoryDays:{fact:1}});const marker='UNIQUE_FORGOTTEN_DETAIL_592187';const m=s.remember({key:'x',detail:marker,summary:'概括',impression:'印象',importance:1},{manual:true});const confirmed=m.confirmed;s.recall(marker);assert.equal(s.get('memories',m.id).confirmed,confirmed);advance(.6*DAY);s.maintain();assert.equal(s.get('memories',m.id).stage,'summary');assert.equal(s.get('memories',m.id).detail,undefined);assert.equal(readFileSync(s.path).includes(Buffer.from(marker)),false);advance(.5*DAY);s.maintain();assert.equal(s.get('memories',m.id).stage,'impression');assert.equal(s.get('memories',m.id).summary,undefined);advance(DAY);s.maintain();assert.equal(s.get('memories',m.id),undefined);});
test('置顶记忆和保护档案保留；普通档案到期删除；未完成任务保留',t=>{const {s,advance}=fixture(t);s.saveSettings({archiveDays:1,memoryDays:{fact:1}});const m=s.remember({detail:'保留约定',pinned:true},{manual:true});const a=s.route();s.append(a.id,'user','unprotected');s.archive(a.id);const b=s.route();b.protected=true;s.put('sessions',b.id,b);s.append(b.id,'user','protected');s.archive(b.id);const task=s.task({title:'未完成',status:'waiting'});advance(1000*DAY);s.maintain();assert.ok(s.get('memories',m.id));assert.equal(s.get('sessions',a.id),undefined);assert.ok(s.get('sessions',b.id));assert.equal(s.get('tasks',task.id).status,'waiting');});
test('矛盾偏好更新同一条记录并标记变化',t=>{const {s}=fixture(t);s.remember({key:'主人:游戏',detail:'喜欢游戏甲'},{manual:true});s.remember({key:'主人:游戏',detail:'已不玩游戏甲'},{manual:true});assert.equal(s.list('memories').length,1);assert.equal(s.list('memories')[0].changed,true);assert.equal(s.list('memories')[0].detail,'已不玩游戏甲');});
test('模型不能凭自己的结论或否定句确认任务完成',t=>{const {s}=fixture(t);const a=s.route();const task=s.task({title:'检查音响'});assert.throws(()=>s.task({id:task.id,status:'completed'},{manual:false}),/确认/);const m=s.append(a.id,'user','还没有完成');assert.throws(()=>s.task({id:task.id,status:'completed',quote:m.text},{manual:false,message:m}),/确认/);const yes=s.append(a.id,'user','已经完成了');assert.equal(s.task({id:task.id,status:'completed',quote:yes.text},{manual:false,message:yes}).status,'completed');});
test('重启保留身份和任务；中断回复不谎报成功',t=>{const {s,root}=fixture(t);const identity=s.get('kv','identity').id;const a=s.route();s.setBusy(a.id,true);const task=s.task({title:'重启后继续',status:'waiting'});s.close();const reopened=new HomeStore(root);try{assert.equal(reopened.get('kv','identity').id,identity);assert.equal(reopened.session(a.id).busy,false);assert.match(reopened.session(a.id).error,/中断/);assert.equal(reopened.get('tasks',task.id).status,'waiting');}finally{reopened.close();}});
test('设置拒绝无效期限和未知字段',()=>{assert.throws(()=>validateSettings({idleMinutes:-1}));assert.throws(()=>validateSettings({memoryDays:{fact:0}}));assert.equal(validateSettings({overrideEverything:true}).overrideEverything,undefined);});
test('肥鱼模型配置覆盖 DSH，显式思考档位随请求发送且可清空',async t=>{
  const {s}=fixture(t);
  const requests=[];
  const e=new HomeEngine(s,async request=>{requests.push(request);return {blocks:[]};},()=>({provider:'dsh',model:'default',reasoningEffort:'high'}));
  t.after(()=>e.close());
  const request=()=>e.call([],undefined,new AbortController());
  await request();
  s.saveSettings({provider:'gateway',model:'custom',reasoningEffort:' max '});
  await request();
  s.saveSettings({reasoningEffort:'off'});
  await request();
  s.saveSettings({reasoningEffort:''});
  await request();
  assert.deepEqual(requests.map(({provider,model,reasoningEffort})=>[provider,model,reasoningEffort]),[
    ['dsh','default',undefined],['gateway','custom','max'],['gateway','custom','off'],['gateway','custom',undefined],
  ]);
});
test('模型请求使用实际身份；重复提交不重复调用；未知工具拒绝',async t=>{const {s}=fixture(t);let count=0;let seen;const e=new HomeEngine(s,async req=>{count++;seen=req;return{blocks:[{type:'text',text:'你好，我是 Deepseek。'}]};},()=>({provider:'test',model:'fake'}));const a=e.start({text:'你好',requestId:'same'});const pending=e.jobs.get(a.sessionId).promise;assert.equal(e.start({text:'你好',sessionId:a.sessionId,requestId:'same'}).duplicate,true);await pending;assert.equal(count,1);assert.match(seen.messages[0].content[0].text,/Deepseek/);assert.equal(s.session(a.sessionId).messages.length,2);assert.throws(()=>e.execute({name:'send_qq',arguments:'{}'},a.sessionId),/没有授权/);await e.close();});
test('模型错误保留失败状态，不生成虚假完成回复',async t=>{const {s}=fixture(t);const e=new HomeEngine(s,async()=>{throw new Error('AUTH: 测试错误');},()=>({provider:'test',model:'fake'}));const {sessionId}=e.start({text:'你好'});await e.jobs.get(sessionId).promise;assert.equal(s.session(sessionId).messages.filter(m=>m.role==='assistant').length,0);assert.match(s.session(sessionId).error,/AUTH/);await e.close();});
test('记忆整理只取用户证据、只处理一次并遵守日调用预算',async t=>{const {s}=fixture(t);s.saveSettings({extractionCallsPerDay:1});const a=s.route();const m=s.append(a.id,'user','我喜欢乌龙茶');s.append(a.id,'assistant','我猜主人喜欢打游戏','model');s.archive(a.id);let calls=0;const e=new HomeEngine(s,async req=>{calls++;assert.equal(req.messages[1].content[0].text.includes('打游戏'),false);return {blocks:[{type:'text',text:JSON.stringify([{messageId:m.id,quote:m.text,key:'主人:茶',detail:'喜欢乌龙茶',summary:'喜欢乌龙茶',impression:'茶',category:'preference',importance:3}])}]};},()=>({provider:'test',model:'fake'}));await e.maintain({force:true});await e.maintain({force:true});assert.equal(calls,1);assert.equal(s.list('memories').length,1);const b=s.route();s.append(b.id,'user','我喜欢面包');s.archive(b.id);await e.maintain({force:true});assert.equal(calls,1);await e.close();});
test('延迟整理的旧证据不能覆盖新偏好，也不能重新延长寿命',t=>{const {s,advance}=fixture(t);const a=s.route();const old=s.append(a.id,'user','我喜欢游戏甲');advance(DAY);const latest=s.append(a.id,'user','我已不玩游戏甲');s.remember({key:'主人:游戏',detail:latest.text,quote:latest.text},{message:latest});advance(DAY);assert.equal(s.remember({key:'主人:游戏',detail:old.text,quote:old.text},{message:old}).stale,true);assert.equal(s.list('memories')[0].detail,latest.text);assert.equal(s.list('memories')[0].confirmed,latest.time);});
test('手动纠正记忆即使修改 key 仍更新原记录',t=>{const {s}=fixture(t);const m=s.remember({key:'旧属性',detail:'旧事实'},{manual:true});s.remember({id:m.id,key:'新属性',detail:'已纠正的事实'},{manual:true});assert.equal(s.list('memories').length,1);assert.equal(s.list('memories')[0].key,'新属性');});
test('不能截取否定或假设原话中的完成二字作为完成证据',t=>{const {s}=fixture(t);const a=s.route();const task=s.task({title:'等待真实确认'});for(const value of ['还没有完成','如果完成了再告诉我','不要声称任务已经完成']){const m=s.append(a.id,'user',value);assert.throws(()=>s.task({id:task.id,status:'completed',quote:'完成'},{manual:false,message:m}),/确认/);}assert.equal(s.get('tasks',task.id).status,'pending');});

test('官方参考图只用于主人发图的回合，和新图分开标注且不写入聊天记录',async t=>{
  const {s}=fixture(t);const requests=[];
  const e=new HomeEngine(s,async req=>{requests.push(req.messages);return {blocks:[{type:'text',text:'已收到'}]};},()=>({provider:'test',model:'vision'}));
  e.portraitImage=()=>({id:'official-reference'});
  const image=n=>({type:'image',attachment:{id:'incoming-'+n}});
  const run=async args=>{const {sessionId}=e.start(args);await e.jobs.get(sessionId).promise;return s.session(sessionId);};
  const a=await run({text:'这是你的梗吗？',channel:'qq:owner',images:Array.from({length:8},(_,n)=>image(n)),qq:{originals:[]}});
  const [system,last]=[requests[0][0],requests[0].at(-1)];
  assert.match(system.content[0].text,/官方人设参考图/);
  assert.deepEqual(last.content.filter(x=>x.type==='image').map(x=>x.attachment.id),['official-reference',...Array.from({length:7},(_,n)=>'incoming-'+n)]);
  assert.match(last.content[3].text,/待辨认图片/);
  assert.equal(a.messages[0].images.length,8);
  assert.equal(JSON.stringify(a).includes('official-reference'),false);
  await run({text:'只发文字',sessionId:a.id,channel:'qq:owner'});
  assert.equal(JSON.stringify(requests[1]).includes('official-reference'),false);
  s.saveSettings({portraitPrompt:'参考图是我戴着围巾的虚拟形象。'});
  const b=await run({text:'网页也能发图',images:[image(9)],fresh:true});
  assert.deepEqual(b.messages[0].images,[image(9)]);
  assert.deepEqual(requests[2].at(-1).content.filter(x=>x.type==='image').map(x=>x.attachment.id),['official-reference','incoming-9']);
  assert.match(requests[2][0].content[0].text,/参考图是我戴着围巾的虚拟形象/);
  assert.doesNotMatch(requests[2][0].content[0].text,/可以自然称为「我的梗图」/);
  s.saveSettings({portraitPrompt:''});
  await run({text:'提示词已清空',images:[image(10)]});
  assert.doesNotMatch(JSON.stringify(requests[3]),/虚拟形象|我的梗图/);
  assert.equal(requests[3].at(-1).content.filter(x=>x.type==='image').length,2);
  await e.close();
});
