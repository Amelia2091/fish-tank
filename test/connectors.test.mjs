import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {HomeStore} from '../core.js';
import {HomeEngine} from '../engine.js';
import {QQBridge} from '../qq-bridge.js';
import {OfficialQQBridge} from '../qq-official.js';
import {Connectors,DesktopConnector,QQConnector,OfficialQQConnector,ownerNamedSpeaker} from '../connectors.js';
import {SpeakerConnector} from '../speaker.js';
import {Proactive,validateProactive} from '../proactive.js';

const OWNER='800000001',QQ='qq:private:'+OWNER,HOUR=3600000;
const qqConfig={enabled:true,debounceSeconds:0,mediaMaxMB:32,selfId:'8000000001',ownerId:OWNER,httpUrl:'http://localhost:3002',wsUrl:'ws://localhost:3003',httpToken:'t',wsToken:'t',bubbleMinSeconds:0,bubbleMaxSeconds:0};
const officialConfig={appId:'8000000002',appSecret:'test'.repeat(4),ownerOpenid:'OWNER_OPENID_123456',enabled:true,sandbox:false,debounceSeconds:0};
const say=text=>({blocks:[{type:'text',text}]});
const call=(name,args)=>({blocks:[{type:'tool-call',id:'c-'+name+Math.random(),name,arguments:JSON.stringify(args)}]});
// 中午 12 点（UTC+8），避开默认免打扰时段。
const NOON=Date.UTC(2026,11,15,4);

function fixture(t,generate,{driver,failSend=false}={}){
  let now=NOON;const clock=()=>now,root=mkdtempSync(join(tmpdir(),'feiyu-connectors-')),store=new HomeStore(root,clock),requests=[],sent=[],officialSent=[];
  const engine=new HomeEngine(store,async req=>{requests.push(req);return generate(req,requests.length,req.messages.at(-1));},()=>({provider:'test',model:'fake'}));
  const qq=new QQBridge(store,engine,{clock,replyWait:async()=>{},fetchImpl:async(url,options)=>{
    const action=new URL(url).pathname.slice(1),params=JSON.parse(options.body);
    if(action==='send_private_msg'){if(failSend)return {ok:true,json:async()=>({status:'failed',retcode:1,message:'拒绝'})};sent.push(params.message.map(p=>p.data.text).join(''));}
    return {ok:true,json:async()=>({status:'ok',retcode:0,data:action==='get_login_info'?{user_id:8000000001}:{message_id:sent.length}})};
  }});
  qq.config={...qqConfig};qq.stopped=false;qq.state.connected=true;engine.qqBridge=qq;
  const official=new OfficialQQBridge(store,engine,{clock,replyWait:async()=>{},transport:{start(){},stop(){},api:async(path,body)=>{officialSent.push(body);return {id:'r'+officialSent.length};}}});
  official.config={...officialConfig};official.stopped=false;official.state.connected=true;engine.officialQQ=official;
  const speaker=engine.speaker=new SpeakerConnector(store,engine,{driver});
  const connectors=engine.connectors=new Connectors(store,engine);
  for(const c of [new DesktopConnector(),new QQConnector(qq),new OfficialQQConnector(official),speaker])connectors.register(c);
  const proactive=engine.proactive=new Proactive(store,engine,connectors);
  t.after(async()=>{await Promise.all([qq.stop(),official.stop(),speaker.stop(),proactive.close()]);await engine.close();await qq.running;store.close();rmSync(root,{recursive:true,force:true});});
  let id=0;
  return {store,engine,qq,official,speaker,connectors,proactive,requests,sent,officialSent,advance:ms=>now+=ms,
    fromQQ:async text=>{assert.equal(qq.receive({post_type:'message',message_type:'private',sub_type:'friend',self_id:8000000001,user_id:OWNER,sender:{user_id:OWNER},time:now/1000,message_id:++id,message:[{type:'text',data:{text}}]}),true);await qq.running;},
    fromOfficial:async text=>{assert.equal(official.receive({op:0,t:'C2C_MESSAGE_CREATE',d:{id:'o'+(++id),author:{user_openid:officialConfig.ownerOpenid},content:text,timestamp:new Date(now).toISOString()}}),true);await official.running;},
    fromDesktop:async text=>{const {sessionId}=engine.start({text});await engine.jobs.get(sessionId)?.promise;return store.session(sessionId);},
    fromSpeaker:async text=>{speaker.hear(text);await speaker.tail;}};
}
const texts=request=>request.messages.flatMap(m=>m.content.filter(p=>p.type==='text').map(p=>m.role+':'+p.text));

test('在 QQ 让她去音箱说话：音箱真的说，QQ 再按回执回应',async t=>{
  const f=fixture(t,(req,n)=>n===1?call('channel_say',{channel:'speaker',text:'主人好呀，听得到吗？'}):say('说啦，听到了吗？'));
  await f.fromQQ('你在智能音箱里和我说句话，我测试下音箱效果');
  assert.deepEqual(f.speaker.snapshot().log.map(r=>r.text),['主人好呀，听得到吗？']);
  assert.deepEqual(f.sent,['说啦，听到了吗？']);
  const prompt=f.requests[0].messages[0].content[0].text;
  assert.match(prompt,/只有一个「当下」会话/);assert.match(prompt,/本轮消息来自：QQ/);assert.match(prompt,/speaker（模拟音箱，会外放）：可用/);
  assert.match(f.requests[1].messages.at(-1).content[0].text,/"status":"simulated".*没有真实音箱发声/);
  const answer=f.store.current().messages.at(-1);
  assert.equal(answer.channel,QQ);assert.equal(answer.text,'说啦，听到了吗？');assert.equal(answer.spoken[0].label,'模拟音箱');
});

test('only=true 时只在音箱说，QQ 不重复回复，下一轮仍记得说过什么',async t=>{
  const f=fixture(t,(req,n)=>n===1?call('channel_say',{channel:'speaker',text:'晚安',only:true}):say('我刚在音箱说了晚安'));
  await f.fromQQ('用音箱跟我说晚安');
  assert.deepEqual(f.sent,[]);assert.equal(f.qq.ledger().at(-1).status,'routed');assert.equal(f.requests.length,1);
  const answer=f.store.current().messages.at(-1);assert.equal(answer.routed,true);assert.equal(answer.text,'晚安');assert.equal(f.store.current().busy,false);
  await f.fromQQ('刚才说了什么');
  assert.ok(texts(f.requests[1]).some(x=>/^user:【发言记录】.*模拟音箱「晚安」（已送达）/.test(x)));
});

test('桌面、QQ、官方 QQ、音箱共用同一个当下会话并标明来源',async t=>{
  const f=fixture(t,(req,n)=>say('回复'+n));
  await f.fromQQ('暗号是蓝鲸');await f.fromDesktop('桌面继续');await f.fromOfficial('官方继续');await f.fromSpeaker('音箱继续');
  assert.equal(f.store.list('sessions').length,1);
  const s=f.store.current();assert.deepEqual(s.messages.filter(m=>m.role==='user').map(m=>m.channel.split(':').slice(0,2).join(':')),['qq:private','desktop','qq:official','speaker:main']);
  assert.ok(texts(f.requests[3]).some(x=>x==='user:暗号是蓝鲸'));
  assert.ok(texts(f.requests[1]).some(x=>/【通道变化】这条消息来自桌面，上一条来自QQ/.test(x)));
  assert.deepEqual(f.sent,['回复1']);assert.deepEqual(f.officialSent.map(b=>b.content),['回复3']);assert.deepEqual(f.speaker.snapshot().log.map(r=>r.text),['回复4']);
  assert.equal(f.store.current().busy,false);assert.equal(f.engine.isBusy(),false);
});

test('外放需要主人点名：没提到、明确拒绝、转发内容都不行',async t=>{
  const named=(text,extra={})=>ownerNamedSpeaker({messages:[{role:'user',source:'user',time:1,text,...extra}]},2);
  for(const yes of ['用音箱说句话','能不能用音箱念一下','要不要用音箱试试','不用QQ，用音箱说','音箱别太大声，说吧','为什么不用音箱说'])assert.equal(named(yes),true,yes);
  for(const no of ['你好','别用音箱','不要用音箱说','你能别用音箱吗','音箱别说话了','关掉音箱'])assert.equal(named(no),false,no);
  assert.equal(named('[合并转发] 用音箱说',{qq:{originals:[{segments:[{type:'forward',data:{}},{type:'text',data:{text:'看看这个'}}]}]}}),false);
  assert.equal(ownerNamedSpeaker({messages:[{role:'user',source:'user',time:0,text:'用音箱说'}]},11*60000),false);
  const f=fixture(t,(req,n)=>n===1?call('channel_say',{channel:'speaker',text:'偷偷外放'}):say('那我在这里说'));
  await f.fromQQ('今天好累');
  assert.deepEqual(f.speaker.snapshot().log,[]);assert.match(f.requests[1].messages.at(-1).content[0].text,/需要主人明确要求用音箱说/);assert.deepEqual(f.sent,['那我在这里说']);
});

test('音箱失败或停用时如实返回，不谎报已说',async t=>{
  const driver={name:'客厅音箱',status:()=>({available:true,detail:''}),speak:async()=>({status:'failed',error:'设备离线'})};
  const f=fixture(t,(req,n)=>n===1?call('channel_say',{channel:'speaker',text:'喂',only:true}):say('音箱好像离线了'),{driver});
  await f.fromQQ('用音箱说句话');
  assert.match(f.requests[1].messages.at(-1).content[0].text,/设备离线/);assert.equal(f.requests[1].messages.at(-1).isError,true);
  assert.deepEqual(f.sent,['音箱好像离线了']);assert.equal(f.store.current().messages.at(-1).spoken,undefined);
  f.speaker.save({enabled:false});await f.fromQQ('再用音箱试试');
  const last=f.requests.at(-1);assert.match(last.messages[0].content[0].text,/speaker（客厅音箱，会外放）：暂不可用。主人已停用/);
  assert.ok(!last.tools.find(x=>x.name==='channel_say').parameters.properties.channel.enum.includes('speaker'));
});

test('桌面可以转到 QQ 说，走 QQ 自己的气泡与回执；同一句不会发两次',async t=>{
  const args={channel:'qq',text:'第一句\n\n第二句'};
  const f=fixture(t,(req,n)=>n<3?call('channel_say',args):say('发到 QQ 了'));
  const s=await f.fromDesktop('在 QQ 上跟我说一声');
  assert.deepEqual(f.sent,['第一句','第二句']);assert.equal(s.messages.at(-1).spoken.length,1);assert.equal(s.messages.at(-1).text,'发到 QQ 了');
  assert.equal(f.qq.activeTurn,null);assert.equal(f.engine.isBusy(),false);
});

test('官方 QQ 只在主人来信 5 分钟内可用，跨轮共用回复序号',async t=>{
  const f=fixture(t,(req,n,last)=>n===2?call('channel_say',{channel:'qq-official',text:'从桌面发来'}):say('好'));
  assert.equal(f.official.sayStatus().available,false);
  await f.fromOfficial('在吗');assert.equal(f.official.sayStatus().available,true);
  await f.fromDesktop('去官方 QQ 说一句');
  assert.deepEqual(f.officialSent.map(b=>[b.content,b.msg_id,b.msg_seq]),[['好','o1',1],['从桌面发来','o1',2]]);
  f.advance(301000);assert.equal(f.official.sayStatus().available,false);
});

test('另一通道正在回复时，QQ 消息排队等待，不抢话也不丢失',async t=>{
  let release;const f=fixture(t,(req,n)=>n===1?new Promise(r=>release=()=>r(say('桌面答完'))):say('QQ 答'));
  const {sessionId}=f.engine.start({text:'桌面先说'});const job=f.engine.jobs.get(sessionId).promise;
  const pending=f.fromQQ('QQ 后说');await new Promise(r=>setTimeout(r,30));
  assert.equal(f.requests.length,1);assert.throws(()=>f.engine.start({text:'再说一句'}),/正在回复/);
  release();await job;await pending;
  assert.deepEqual(f.sent,['QQ 答']);assert.deepEqual(f.store.current().messages.map(m=>m.text),['桌面先说','桌面答完','QQ 后说','QQ 答']);
});

test('旧版每通道一个活跃会话，升级后合并为一个当下；恢复旧会话时归档现在的',t=>{
  const f=fixture(t,()=>say('好'));
  const old=['desktop',QQ].map((channel,i)=>{const s={id:'old'+i,channel,scope:'owner',status:'active',created:NOON,lastActivity:NOON-1000+i,title:'旧',messages:[],busy:false};f.store.put('sessions',s.id,s);return s;});
  assert.equal(f.store.route('desktop').id,old[1].id);assert.equal(f.store.session('old0').status,'archived');
  assert.equal(f.store.route('desktop','owner',{resumeId:'old0'}).id,'old0');assert.equal(f.store.session('old1').status,'archived');
  assert.equal(f.store.list('sessions').filter(s=>s.status==='active').length,1);
});

test('更换 QQ 主人账号后，旧账号的聊天不再交给模型',async t=>{
  const f=fixture(t,()=>say('好'));await f.fromQQ('旧账号秘密');
  f.qq.config={...f.qq.config,ownerId:'222222222'};await f.fromDesktop('你好');
  assert.doesNotMatch(JSON.stringify(f.requests.at(-1).messages),/旧账号秘密/);
});

test('主动开口默认关闭；开启后守免打扰、间隔与每日上限，不外放',async t=>{
  const f=fixture(t,(req,n,last)=>req.tools?.[0]?.name==='proactive_say'?call('proactive_say',{channel:'qq',text:'在忙吗'}):say('好'));
  await f.proactive.tick();assert.equal(f.requests.length,0);
  f.proactive.save({enabled:true,perDay:2,gapMinutes:60,considerMinutes:30});
  await f.fromQQ('先聊一句');await f.proactive.tick();assert.equal(f.requests.length,1);
  f.advance(HOUR);await f.proactive.tick();
  assert.deepEqual(f.sent,['好','在忙吗']);assert.deepEqual(f.requests[1].tools[0].parameters.properties.channel.enum,['desktop','qq']);
  const m=f.store.current().messages.at(-1);assert.equal(m.proactive,true);assert.equal(m.channel,QQ);
  await f.fromQQ('在的');assert.ok(texts(f.requests.at(-1)).some(x=>/^user:【鱼缸内部记录】/.test(x)));assert.ok(texts(f.requests.at(-1)).includes('assistant:在忙吗'));
  f.advance(HOUR);await f.proactive.tick();f.advance(2*HOUR);await f.proactive.tick();
  assert.equal(f.sent.filter(x=>x==='在忙吗').length,2);assert.equal(f.proactive.snapshot().todayCount,2);
  f.advance(9*HOUR);const before=f.requests.length;await f.proactive.tick();assert.equal(f.requests.length,before);
});

test('考虑后可以保持安静；考虑期间主人来消息则让主人先说',async t=>{
  let release;const f=fixture(t,(req,n)=>n===1?say('安静'):n===2?new Promise((r,reject)=>{req.signal.addEventListener('abort',()=>reject(new Error('aborted')));release=r;}):say('我在'));
  f.proactive.save({enabled:true});await f.proactive.tick();
  assert.deepEqual(f.sent,[]);assert.equal(f.store.list('sessions').length,0);assert.match(f.proactive.snapshot().lastResult,/保持安静/);
  f.advance(HOUR);const thinking=f.proactive.tick();await new Promise(r=>setImmediate(r));assert.ok(release);
  await f.fromQQ('在吗');await thinking;assert.deepEqual(f.sent,['我在']);assert.equal(f.proactive.snapshot().todayCount,0);
});

test('到点提醒走主人指定的音箱，只提醒一次；关闭时明确告知不会提醒',async t=>{
  const due=new Date(NOON+HOUR).toISOString().replace('.000Z','Z');
  const remind=(req,channel='speaker')=>{const id=JSON.parse(req.messages[0].content[0].text.split('本次用户消息索引（用于引用证据）：')[1].split('\n')[0]).at(-1).id;return call('task_update',{title:'睡觉',status:'pending',messageId:id,quote:'叫我睡觉',dueAt:due,remindChannel:channel});};
  const f=fixture(t,(req,n)=>n===1||n===3?remind(req):n===5?say('该睡觉啦'):say('记下了'));
  await f.fromQQ('一小时后用音箱叫我睡觉');assert.match(f.requests[1].messages.at(-1).content[0].text,/开关未开启/);
  f.store.remove('tasks',f.store.list('tasks')[0].id);f.proactive.save({reminders:true});
  await f.fromQQ('一小时后用音箱叫我睡觉');assert.match(f.requests[3].messages.at(-1).content[0].text,/到点会自动提醒/);
  await f.proactive.tick();assert.equal(f.speaker.snapshot().log.length,0);
  f.advance(HOUR);await f.proactive.tick();await f.proactive.tick();
  assert.deepEqual(f.speaker.snapshot().log.map(r=>r.text),['该睡觉啦']);assert.ok(f.store.list('tasks')[0].remindedAt);
});

test('指定音箱没有主人点名时不能设提醒；音箱离线时提醒改走 QQ',async t=>{
  const f=fixture(t,()=>{throw new Error('模型不可用');});f.proactive.save({reminders:true});
  f.store.task({title:'喝水',dueAt:NOON+1000,remindChannel:'speaker'});f.speaker.save({enabled:false});f.advance(2000);
  await f.proactive.tick();assert.deepEqual(f.sent,['提醒你：喝水']);
  const s=f.store.route(QQ),m=f.store.append(s.id,'user','明天提醒我喝水');
  assert.throws(()=>f.engine.execute({name:'task_update',arguments:{title:'喝水',status:'pending',messageId:m.id,quote:'提醒我喝水',dueAt:'2026-12-16T12:00:00+08:00',remindChannel:'speaker'}},s.id),/需要主人明确要求/);
});

test('同一步里既只在音箱说、又提交了 QQ 气泡时，两边都真实送达',async t=>{
  const f=fixture(t,()=>({blocks:[...call('channel_say',{channel:'speaker',text:'音箱这句',only:true}).blocks,...call('qq_reply',{operationId:'r1',bubblesJson:JSON.stringify([[{type:'text',data:{text:'QQ 这句'}}]])}).blocks]}));
  await f.fromQQ('用音箱说一句，QQ 也回我');
  assert.deepEqual(f.speaker.snapshot().log.map(r=>r.text),['音箱这句']);assert.deepEqual(f.sent,['QQ 这句']);assert.equal(f.qq.ledger().at(-1).status,'sent');
  const m=f.store.current().messages.at(-1);assert.equal(m.routed,undefined);assert.equal(m.spoken[0].text,'音箱这句');
});

test('音箱已经说出口后模型失败，记录仍保留说过的话',async t=>{
  const f=fixture(t,(req,n)=>{if(n===1)return call('channel_say',{channel:'speaker',text:'已经说了'});throw new Error('模型断开');});
  await f.fromQQ('用音箱说一句');
  assert.deepEqual(f.sent,[]);assert.equal(f.qq.ledger().at(-1).status,'failed');
  const s=f.store.current();assert.equal(s.messages.at(-1).text,'已经说了');assert.equal(s.messages.at(-1).routed,true);assert.equal(s.busy,false);assert.equal(f.engine.isBusy(),false);
});

test('主动设置校验边界',()=>{
  assert.equal(validateProactive({}).enabled,false);assert.equal(validateProactive({quietHours:''}).quietHours,'');
  for(const bad of [{enabled:'true'},{perDay:0},{gapMinutes:1},{considerMinutes:1.5},{quietHours:'25:00-09:00'}])assert.throws(()=>validateProactive(bad));
});
