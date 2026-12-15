import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,realpathSync,readFileSync,unlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,dirname,basename} from 'node:path';
import {spawnSync} from 'node:child_process';
import {HomeStore} from '../core.js';
import {HomeEngine} from '../engine.js';
import {QQBridge,validateQQConfig,QQ_BRIDGE_PROMPT} from '../qq-bridge.js';
import {Enhancements} from '../enhancements.js';
import {fallbackBubbles} from '../qq-reply.js';
import {extractFrames} from '../vendor/qq-agent/frames.js';

const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aX9sAAAAASUVORK5CYII=','base64');
const gifPage=()=>({data:Buffer.from([255,216,1,255,217])});
const gifRenderer=async()=>({frames:[{seconds:0,duration:0.1}],pages:[gifPage()]});
const text=value=>({type:'text',data:{text:value}});
const config={enabled:true,selfId:'111111',ownerId:'222222',httpUrl:'http://localhost:3002',wsUrl:'ws://localhost:3003',httpToken:'secret',wsToken:'secret',debounceSeconds:0,mediaMaxMB:32,bubbleMinSeconds:0,bubbleMaxSeconds:0};
const reply=bubbles=>({blocks:[{type:'tool-call',id:'reply-call',name:'qq_reply',arguments:JSON.stringify({operationId:'answer',bubblesJson:JSON.stringify(bubbles)})}]});
const tool=(name,args)=>({blocks:[{type:'tool-call',id:'call-'+name,name,arguments:JSON.stringify(args)}]});

test('当前 QQ 会话跨轮查找并收藏，主动收藏无需主人下命令',async t=>{
  for(const request of ['收藏前面那个表情','哈哈这个好可爱']){
    let assetId;
    const f=fixture(t,{generate:(req,n)=>{
      if(n===1)return reply([[text('这个兔兔好可爱')]]);
      if(n===2){assert.ok(req.tools.some(x=>x.name==='qq_sticker_candidates'));return tool('qq_sticker_candidates',{offset:0,limit:40});}
      if(n===3){const rows=JSON.parse(req.messages.at(-1).content[0].text);assert.equal(rows.total,1);assert.equal(rows.images[0].available,true);assetId=rows.images[0].assetId;return tool('qq_sticker_save',{assetId,note:'可爱的兔兔，开心时使用',tags:['可爱']});}
      const saved=JSON.parse(req.messages.at(-1).content[0].text);assert.match(saved.id,/^st-/);assert.equal(saved.duplicate,false);return reply([[text('我把兔兔收藏啦')]]);
    }});
    await f.run([{type:'image',data:{url:'https://fixture.test/rabbit'}}]);
    await f.run([text(request)]);
    assert.equal(f.store.list('sessions').length,1);assert.equal(f.bridge.stickers.entries().length,1);
    assert.equal(f.sends().at(-1).params.message[0].data.text,'我把兔兔收藏啦');
    const s=f.store.list('sessions')[0];f.bridge.activeTurn={sessionId:s.id,gen:f.bridge.generation,ownerId:'222222',selfId:'111111'};
    const duplicate=f.bridge.executeTool('qq_sticker_save',{assetId,note:'兔兔',tags:['新标签']},s.id);
    assert.deepEqual(duplicate,{id:f.bridge.stickers.entries()[0].id,note:'可爱的兔兔，开心时使用',tags:['可爱'],duplicate:true});
    assert.equal(f.bridge.stickers.candidates(s.id).images[0].stickerId,duplicate.id);
    assert.equal(f.bridge.stickers.entries().length,1);
  }
});

test('当前会话收藏拒绝其他会话、其他账号、助手伪造来源及缺失文件',async t=>{
  const f=fixture(t);await f.run([{type:'image',data:{url:'https://fixture.test/rabbit'}}]);
  const s=f.store.list('sessions')[0],asset=s.messages[0].qq.assets[0];
  const activate=id=>{f.bridge.activeTurn={sessionId:id,gen:f.bridge.generation,ownerId:'222222',selfId:'111111'};};activate(s.id);
  assert.throws(()=>f.bridge.executeTool('qq_sticker_save',{assetId:'invented',note:'兔',tags:[]},s.id),/不属于当前 QQ 会话/);
  const other=f.store.route('qq:private:222222','owner',{fresh:true});activate(other.id);
  assert.equal(f.bridge.executeTool('qq_sticker_candidates',{offset:0,limit:40},other.id).total,0);
  assert.throws(()=>f.bridge.executeTool('qq_sticker_save',{assetId:asset.id,note:'兔',tags:[]},other.id),/不属于当前 QQ 会话/);
  f.store.append(other.id,'assistant','伪造附件');let saved=f.store.session(other.id);saved.messages.at(-1).qq={assets:[asset]};f.store.put('sessions',saved.id,saved);
  assert.equal(f.bridge.stickers.candidates(other.id).total,0);
  activate(s.id);const metadata=f.bridge.media.get(asset.id);f.store.put('kv','qq.asset.'+asset.id,{...metadata,selfId:'999999'});
  assert.equal(f.bridge.stickers.candidates(s.id).total,0);assert.throws(()=>f.bridge.stickers.saveSessionAsset(s.id,asset.id,{note:'兔'}),/其他账号/);
  f.store.put('kv','qq.asset.'+asset.id,metadata);unlinkSync(metadata.path);
  const page=f.bridge.stickers.candidates(s.id);assert.equal(page.total,1);assert.equal(page.images[0].available,false);
  assert.throws(()=>f.bridge.stickers.saveSessionAsset(s.id,asset.id,{note:'兔'}),/原图片已清理/);
});

test('会话图片分页覆盖全部历史，保存 GIF 原文件且支持独立表情库持久化',async t=>{
  const gif=Buffer.from('GIF89a-fixture');const f=fixture(t,{media:gif,mediaType:'image/gif',gifRenderer});
  await f.run([{type:'image',data:{url:'https://fixture.test/rabbit.gif'}}]);
  const s=f.store.list('sessions')[0],asset=s.messages[0].qq.assets[0],metadata=f.bridge.media.get(asset.id);
  let saved=f.store.session(s.id);
  for(let i=0;i<42;i++){const a={...metadata,id:'historical-'+i};f.store.put('kv','qq.asset.'+a.id,a);saved.messages[0].qq.assets.push(a);}
  f.store.put('sessions',s.id,saved);
  assert.equal(metadata.viewedAt>0,true);
  const first=f.bridge.stickers.candidates(s.id,{offset:0,limit:40}),second=f.bridge.stickers.candidates(s.id,{offset:first.nextOffset,limit:40});
  assert.equal(first.total,43);assert.equal(first.images.length,40);assert.equal(second.images.length,3);assert.equal(second.nextOffset,null);
  assert.equal(new Set([...first.images,...second.images].map(x=>x.assetId)).size,43);
  assert.throws(()=>f.bridge.stickers.candidates(s.id,{offset:-1}));
  const result=f.bridge.stickers.saveSessionAsset(s.id,asset.id,{note:'捏捏动图',tags:['捏捏']});
  assert.deepEqual(f.bridge.stickers.read(result.id).data,gif);assert.equal(f.bridge.stickers.read(result.id).row.mediaType,'image/gif');
  unlinkSync(metadata.path);assert.deepEqual(f.bridge.stickers.read(result.id).data,gif);
});

test('QQ 提示词编辑持久化且只影响 QQ，保存不中断连接，恢复默认保留自然表达开关',async t=>{
  const f=fixture(t);let stops=0;const originalStop=f.bridge.stop.bind(f.bridge);f.bridge.stop=async()=>{stops++;return originalStop();};
  const info=f.bridge.snapshot().prompt;assert.equal(info.defaultPrompt,QQ_BRIDGE_PROMPT);assert.match(info.effectivePrompt,/QQ 日常交流/);
  const persona=f.store.settings().persona;
  f.bridge.savePrompt('调试：只说晚安');assert.equal(stops,0);assert.equal(f.bridge.state.connected,true);
  assert.equal(JSON.parse(readFileSync(f.bridge.path,'utf8')).systemPrompt,'调试：只说晚安');
  assert.match(f.bridge.replyPrompt({channel:'qq:private:222222'}),/^调试：只说晚安/);
  assert.match(f.bridge.snapshot().prompt.effectivePrompt,/当前收藏能力.*主动收藏/);
  assert.doesNotMatch(f.bridge.replyPrompt({channel:'desktop'}),/调试/);
  const c=validateQQConfig({...config,systemPrompt:'调试：只说晚安'});assert.equal(validateQQConfig(config,c).systemPrompt,c.systemPrompt);
  await f.run();assert.match(f.requests[0].messages[0].content[0].text,/调试：只说晚安/);
  assert.equal(f.store.settings().persona,persona);
  f.bridge.config.naturalReplies=false;assert.equal(f.bridge.savePrompt(null).effectivePrompt,QQ_BRIDGE_PROMPT);
  assert.throws(()=>f.bridge.savePrompt(''));assert.throws(()=>f.bridge.savePrompt('字'.repeat(16001)));
  assert.throws(()=>validateQQConfig({...config,systemPrompt:42}));assert.equal(stops,0);
});

test('截图中的短闲聊空行在直答和回复计划两条路径均发送为独立消息',async t=>{
  for(const expected of [
    ['收不了诶','好像只能收这一轮刚发进来的图 那张是上一轮的'],
    ['诶……\n呆呆的……也还行啦','嘿嘿。'],
  ]){
    const value=expected.join('\n\n');
    for(const planned of [false,true]){
      const f=fixture(t,{generate:()=>planned?reply([[text(value)]]):{blocks:[{type:'text',text:value}]}});
      await f.run();
      assert.deepEqual(f.sends().map(c=>c.params.message[0].data.text),expected);
      const delivery=f.store.list('sessions')[0].messages.at(-1).qqDelivery;
      assert.equal(delivery.plannedCount,2);assert.equal(delivery.bubbles.length,2);
      assert.notEqual(delivery.bubbles[0].messageIds[0],delivery.bubbles[1].messageIds[0]);
    }
  }
});

test('自然拆分保留技术排版、单换行、长文和关闭自然聊天的原始边界',()=>{
  for(const value of ['说明\n\n```js\nfoo()\n```','地址\n\nhttps://example.test','步骤\n\n1. 先做\n2. 后做','标题\n\n- 甲','甲\n乙','长'.repeat(601)+'\n\n末尾']){
    assert.equal(fallbackBubbles(value,{natural:true}).length,1);
  }
  assert.equal(fallbackBubbles('收不了诶\n\n那张是上一轮的',{natural:false}).length,1);
  assert.equal(fallbackBubbles('晚安',{natural:true}).length,1);
});
function fixture(t,options={}){
  const root=mkdtempSync(join(tmpdir(),'fish-natural-')),store=new HomeStore(root),requests=[],calls=[],saved=[];
  let bridge;
  const engine=new HomeEngine(store,async req=>{requests.push(req);return options.generate?options.generate(req,requests.length):{blocks:[{type:'text',text:'收到'}]};},()=>({provider:'fixture',model:'fixture'}));
  bridge=new QQBridge(store,engine,{random:()=>0,replyWait:options.wait,imageCapable:async()=>options.canSee!==false,saveImage:async a=>{saved.push(a);return {id:'image-'+saved.length,mediaType:a.mediaType};},download:async()=>({data:options.media||png,mediaType:options.mediaType||'image/png'}),gifRenderer:options.gifRenderer,fetchImpl:async(url,req)=>{
    const action=new URL(url).pathname.slice(1),params=JSON.parse(req.body);calls.push({action,params});
    const custom=await options.api?.(action,params,bridge,calls);if(custom)return custom;
    return {ok:true,json:async()=>({status:'ok',retcode:0,data:action==='get_login_info'?{user_id:111111}:action==='upload_private_file'?{file_id:'file-'+calls.length}:{message_id:calls.length}})};
  }});
  bridge.config={...config,...options.config};bridge.stopped=false;bridge.state.connected=true;engine.qqBridge=bridge;
  const event=(id=1,message=[text('你好')])=>({post_type:'message',message_type:'private',sub_type:'friend',self_id:111111,user_id:222222,message_id:id,time:Date.now()/1000,message});
  let nextMessageId=0;const run=async(msg)=>{bridge.receive(event(++nextMessageId,msg));while(bridge.running)await bridge.running;};
  t.after(async()=>{await bridge.stop();await engine.close();await bridge.running;store.close();const target=realpathSync(root);assert.equal(dirname(target),realpathSync(tmpdir()));assert.ok(basename(target).startsWith('fish-natural-'));rmSync(target,{recursive:true,force:true});});
  return {root,store,engine,bridge,requests,calls,saved,event,run,sends:()=>calls.filter(c=>c.action==='send_private_msg')};
}

test('有序文字→表情→文字，模型只调用一次，历史是一轮且有逐气泡回执',async t=>{
  let id;const f=fixture(t,{generate:()=>reply([[text('诶？')],[{type:'sticker',data:{id}}],[text('睡吧，晚安')]])});
  id=f.bridge.stickers.save(png,{note:'晚安',tags:['睡觉']}).id;await f.run();
  assert.deepEqual(f.sends().map(c=>c.params.message[0].type),['text','image','text']);
  assert.ok(f.sends()[1].params.message[0].data.file.startsWith('base64://'));
  assert.equal(f.requests.length,1);const messages=f.store.list('sessions')[0].messages;
  assert.equal(messages.length,2);assert.equal(messages[1].qqDelivery.bubbles.length,3);assert.equal(messages[1].qqDelivery.status,'sent');
  assert.doesNotMatch(messages[1].text,/bubblesJson|base64|operationId/);
});
test('纯表情回复不额外生成或发送文字',async t=>{
  let id;const f=fixture(t,{generate:()=>reply([[{type:'sticker',data:{id}}]])});id=f.bridge.stickers.save(png,{note:'捏捏'}).id;await f.run();
  assert.equal(f.sends().length,1);assert.equal(f.sends()[0].params.message[0].type,'image');assert.equal(f.requests.length,1);
});
test('错误表情 ID 在发送任何内容前拒绝，模型可纠正',async t=>{
  const f=fixture(t,{generate:(_req,n)=>n===1?reply([[text('这条也不能先发')],[{type:'sticker',data:{id:'missing'}}]]):reply([[text('晚安')]])});await f.run();
  assert.equal(f.requests.length,2);assert.equal(f.sends().length,1);assert.equal(f.sends()[0].params.message[0].data.text,'晚安');
});
test('第二个气泡回执未知后停止，保留首条和未知说明，不盲目重发',async t=>{
  let sends=0;const f=fixture(t,{generate:()=>reply([[text('一')],[text('二')],[text('三')]]),api:async action=>{if(action==='send_private_msg'&&++sends===2)throw Error('network reset');}});await f.run();
  assert.equal(f.sends().length,2);const m=f.store.list('sessions')[0].messages.at(-1);
  assert.equal(m.qqDelivery.status,'delivery_unknown');assert.equal(m.qqDelivery.bubbles.length,1);assert.match(m.text,/一/);assert.match(m.text,/二/);assert.doesNotMatch(m.text,/三/);
});
test('主人在第一条发送期间插话，保留已发气泡，下一轮处理新消息',async t=>{
  let once=false;const f=fixture(t,{generate:(_req,n)=>n===1?reply([[text('原一')],[text('原二')],[text('原三')]]):reply([[text('收到你的补充')]]),api:async(action,_params,b)=>{if(action==='send_private_msg'&&!once){once=true;b.receive(f.event(2,[text('等等')]))}}});await f.run();
  assert.deepEqual(f.sends().map(c=>c.params.message[0].data.text),['原一','收到你的补充']);
  const s=f.store.list('sessions')[0];assert.equal(s.messages[1].qqDelivery.status,'interrupted');assert.equal(s.messages[1].text,'原一');
  const history=f.requests[1].messages.filter(x=>x.role==='assistant').map(x=>x.content[0].text).join('');assert.doesNotMatch(history,/原二|原三/);
});
test('气泡等待期间收到插话可取消等待，重复事件不会打断',async t=>{
  let waiting=0;const f=fixture(t,{config:{bubbleMinSeconds:0.7,bubbleMaxSeconds:1.8},generate:(_r,n)=>reply(n===1?[[text('第一条')],[text('不会发')]]:[[text('新消息回复')]]),wait:async(ms,_v,{signal})=>{waiting++;assert.ok(ms>=700&&ms<=1800);assert.equal(f.bridge.receive(f.event(1)),false);f.bridge.receive(f.event(2,[text('先停')])) ;signal.throwIfAborted();}});await f.run();
  assert.equal(waiting,1);assert.deepEqual(f.sends().map(c=>c.params.message[0].data.text),['第一条','新消息回复']);
});
test('关闭插话打断后仍按既定顺序发送',async t=>{
  let once=false;const f=fixture(t,{config:{interruptReplies:false},generate:(_r,n)=>reply(n===1?[[text('一')],[text('二')]]:[[text('三')]]),api:async(action,_p,b)=>{if(action==='send_private_msg'&&!once){once=true;b.receive(f.event(2))}}});await f.run();assert.deepEqual(f.sends().map(c=>c.params.message[0].data.text),['一','二','三']);
});
test('切号后余下气泡不能发往新主人',async t=>{
  const f=fixture(t,{generate:()=>reply([[text('一')],[text('二')]]),api:async(action,_p,b)=>{if(action==='send_private_msg')b.config.ownerId='333333';}});await f.run();assert.equal(f.sends().length,1);assert.equal(f.sends()[0].params.user_id,222222);
});
test('所有出站气泡共享限频，超过上限有明确失败记录',async t=>{
  const f=fixture(t,{config:{maxPerMinute:1},generate:()=>reply([[text('一')],[text('二')]])});await f.run();assert.equal(f.sends().length,1);const m=f.store.list('sessions')[0].messages.at(-1);assert.equal(m.qqDelivery.bubbles.length,1);assert.match(m.qqDelivery.error,/每分钟/);assert.equal(m.qqDelivery.status,'partial');
});
test('发送期间保持会话忙碌，手动停止会取消剩余气泡并释放会话',async t=>{
  const f=fixture(t,{config:{bubbleMinSeconds:1,bubbleMaxSeconds:1},generate:()=>reply([[text('已发')],[text('未发')]]),wait:async(_ms,_v,{signal})=>{
    const s=f.store.list('sessions')[0];assert.equal(s.busy,true);
    assert.throws(()=>f.store.archive(s.id),/归档/);assert.throws(()=>f.store.deleteSession(s.id),/回复/);
    assert.throws(()=>f.store.route('desktop','owner',{resumeId:s.id}),/回复/);
    f.engine.cancel(s.id);signal.throwIfAborted();
  }});await f.run();const s=f.store.list('sessions')[0];
  assert.equal(s.busy,false);assert.equal(s.messages.at(-1).qqDelivery.status,'interrupted');
  assert.deepEqual(f.sends().map(c=>c.params.message[0].data.text),['已发']);assert.doesNotThrow(()=>f.store.archive(s.id));
});
test('超长图文或混合转发在发送首条前拒绝，可改为独立气泡',async t=>{
  const f=fixture(t,{generate:(_r,n)=>n===1?reply([[text('不能先发')],[text('长'.repeat(1801)),{type:'face',data:{id:'14'}}]]):n===2?reply([[text('不能先发'),{type:'node',data:{content:[text('转发')]}}]]):reply([[text('已调整')]])});
  await f.run();assert.equal(f.requests.length,3);assert.deepEqual(f.sends().map(c=>c.params.message[0].data.text),['已调整']);
});
test('最长合法回复动作名仍能取得回执',async t=>{
  const f=fixture(t,{generate:()=>({blocks:[{type:'tool-call',id:'long-id',name:'qq_reply',arguments:JSON.stringify({operationId:'x'.repeat(100),bubblesJson:JSON.stringify([[text('晚安')]])})}]})});
  await f.run();assert.equal(f.sends().length,1);assert.equal(f.store.list('sessions')[0].messages.at(-1).qqDelivery.status,'sent');
});
test('表情按内容去重、按账号隔离、重建适配器后仍可搜索',t=>{
  const f=fixture(t),first=f.bridge.stickers.save(png,{note:'晚安',tags:['睡觉']});
  f.bridge.stickers.markUsed(first.id);
  const before=f.bridge.stickers.get(first.id);
  const duplicate=f.bridge.stickers.save(png,{note:'晚安小鱼',tags:['新标签']},{onlineMeme:true});
  assert.deepEqual(duplicate,{...first,duplicate:true});
  assert.deepEqual(f.bridge.stickers.get(first.id),before);
  assert.equal(f.bridge.stickers.list('睡觉').matched,1);assert.equal(f.bridge.stickers.entries().length,1);
  unlinkSync(join(f.bridge.stickers.root,before.localFile));
  assert.deepEqual(f.bridge.stickers.save(png),duplicate);
  const library=new f.bridge.stickers.constructor(f.bridge);assert.equal(library.read(first.id).data.equals(png),true);
  f.bridge.config.ownerId='333333';assert.equal(library.list().total,0);assert.throws(()=>library.get(first.id),/不存在/);f.bridge.config.ownerId='222222';library.remove(first.id);assert.equal(library.list().total,0);
});
test('收到已收藏 GIF 时，文字模型也能从附件上下文看到原表情 ID',async t=>{
  const gif=Buffer.from('GIF89a-known-sticker');
  const f=fixture(t,{canSee:false,media:gif,mediaType:'image/gif',config:{systemPrompt:'自定义 QQ 提示词'}});
  const saved=f.bridge.stickers.save(gif,{note:'挥手小鱼',tags:['挥手']});
  await f.run([{type:'mface',data:{url:'https://fixture.test/renamed.gif'}}]);
  const req=f.requests[0],user=req.messages.find(m=>m.role==='user'),context=user.content.map(block=>block.text||'').join('\n');
  assert.match(context,new RegExp('表情库哈希命中.*'+saved.id+'.*挥手小鱼'));
  assert.equal(user.content.some(block=>block.type==='image'),false);
  assert.match(req.messages[0].content[0].text,/duplicate=true/);
});
test('QQ 风格和专属工具不影响桌面，人设保持原值',async t=>{
  const f=fixture(t);f.store.saveSettings({persona:'固定设定'});const run=f.engine.start({text:'解释接口'});await f.engine.jobs.get(run.sessionId).promise;
  assert.equal(f.requests[0].tools.some(t=>t.name==='qq_reply'),false);assert.doesNotMatch(f.requests[0].messages[0].content[0].text,/QQ 日常交流要/);assert.equal(f.store.settings().persona,'固定设定');
});
test('长技术答案保留代码、URL、Unicode，普通短回复只发一个气泡',()=>{
  const code='```js\nconst url = "https://example.test/a_b";\n'+('鱼🐟'.repeat(2000))+'\n```';assert.equal(fallbackBubbles(code).flat().map(p=>p.data.text).join(''),code);assert.equal(fallbackBubbles('晚安').length,1);
  for(const technical of ['`a * b * c`','https://example.test/a__b__c','🐟'.repeat(1800)+'\n余下']){const bubbles=fallbackBubbles(technical);assert.equal(bubbles.flat().map(p=>p.data.text).join(''),technical);assert.ok(bubbles.every(parts=>Array.from(parts[0].data.text).length<=1800));}
});
test('旧配置默认启用自然聊天，拒绝异常间隔和限频',()=>{
  const c=validateQQConfig(config);assert.equal(c.naturalReplies,true);assert.equal(c.dynamicFrames,true);assert.throws(()=>validateQQConfig({...config,bubbleMinSeconds:2,bubbleMaxSeconds:1}));assert.throws(()=>validateQQConfig({...config,maxPerMinute:0}));
});
test('纯 GIF 文件自动把全帧拼图交给模型；解析失败时保留原件',async t=>{
  const gif=Buffer.from('GIF89a-fixture');
  const f=fixture(t,{media:gif,mediaType:'image/gif',gifRenderer:async({filePath})=>{
    assert.deepEqual(readFileSync(filePath),gif);
    return {frames:Array.from({length:17},(_,index)=>({seconds:index/10,duration:0.1})),
      pages:[{data:Buffer.from([255,216,1,255,217])},{data:Buffer.from([255,216,2,255,217])}]};
  }});
  await f.run([{type:'file',data:{name:'动图.gif',url:'https://fixture.test/gif'}}]);
  assert.equal(f.requests.length,1);
  assert.match(f.requests[0].messages[0].content[0].text,/按平常收到图片的方式回应/);
  assert.deepEqual(f.requests[0].messages.at(-1).content.filter(x=>x.type==='image').map(x=>x.attachment.id),['image-1','image-2']);
  const a=f.store.list('sessions')[0].messages[0].qq.assets[0];
  assert.equal(a.gifFrameCount,17);assert.match(a.vision,/17 帧，共 2 张/);
  assert.deepEqual(readFileSync(a.path),gif);

  const g=fixture(t,{media:gif,mediaType:'image/gif',gifRenderer:async()=>{throw new Error('未找到 ffmpeg');}});
  await g.run([{type:'image',data:{url:'https://fixture.test/gif'}}]);
  assert.equal(g.saved.length,0);
  const failed=g.store.list('sessions')[0].messages[0].qq.assets[0];
  assert.match(failed.vision,/未能完整解析/);
  assert.deepEqual(readFileSync(failed.path),gif);
});
test('OneBot 的 MP4 文件和 B 站分享卡均在模型首轮前拼好 99 格 11 张分镜',async t=>{
  if(spawnSync('ffmpeg',['-version']).status!==0)return t.skip('缺少 ffmpeg');
  const f=fixture(t);
  const file=join(f.root,'input.mp4');
  const sample=spawnSync('ffmpeg',['-v','error','-f','lavfi','-i','testsrc2=s=96x64:d=1','-c:v','mpeg4','-y',file],{timeout:9000});
  assert.equal(sample.status,0,sample.stderr?.toString());
  f.bridge.media.download=async()=>({data:readFileSync(file),mediaType:'application/octet-stream'});
  const ext=new Enhancements(f.store,f.bridge);t.after(()=>ext.close());
  f.engine.enhancements=f.bridge.enhancements=ext;
  ext.save({videoStoryboardTotalCells:99,videoStoryboardCells:9});
  let renderCalls=0;
  ext.videoAnalysis.storyboard=async({filePath,count,cellsPerImage,duration})=>{
    renderCalls++;
    assert.ok(readFileSync(filePath).equals(readFileSync(file)));
    assert.equal(count,99);assert.equal(cellsPerImage,9);
    const frames=Array.from({length:count},(_,i)=>({cell:i+1,seconds:i*duration/count}));
    const pages=Array.from({length:11},(_,i)=>({...gifPage(),firstCell:i*9+1,lastCell:(i+1)*9}));
    return {frames,pages};
  };
  const share='https://b23.tv/share1';
  ext.bili.openVideo=async args=>{
    assert.equal(args.video,share);
    return {metadata:{title:'站内视频',duration:1,subtitles:{text:'测试字幕'}},async *video(){yield {path:file};}};
  };
  const checkRequest=(index,details)=>{
    const content=f.requests[index].messages.filter(message=>message.role==='user').at(-1).content;
    assert.equal(content.filter(part=>part.type==='image').length,11);
    assert.match(content.filter(part=>part.type==='text').map(part=>part.text).join('\n'),details);
  };
  assert.ok(f.bridge.receive({...f.event(900),post_type:'notice',notice_type:'offline_file',file:{id:'movie',name:'片段.mp4',url:'https://fixture.test/movie'}}));
  await f.bridge.running;
  assert.equal(renderCalls,1);
  assert.equal(f.store.list('sessions')[0].messages[0].qq.assets[0].type,'video');
  checkRequest(0,/"source":"qq".*"lastCell":99/);

  const card={type:'json',data:{data:JSON.stringify({meta:{detail_1:{qqdocurl:share}}})}};
  await f.run([card]);
  assert.equal(renderCalls,2);
  checkRequest(1,/测试字幕/);
  await f.run([text('收到')]);
  assert.equal(renderCalls,2);
});

test('QQ GIF 只有模型收到分镜后才可收藏，纯文字降级和未解析的原图均不可收藏',async t=>{
  for(const mode of ['viewed','text-fallback','raw-gif']){
    let f,assetId;
    const seenError='收藏前需要实际看过';
    f=fixture(t,{
      media:Buffer.from('GIF89a-fixture'),
      mediaType:'image/gif',
      gifRenderer,
      config:{dynamicFrames:mode!=='raw-gif'},
      generate:(request,n)=>{
        if(n===1){
          assetId=f.store.list('sessions')[0].messages[0].qq.assets[0].id;
          assert.equal(f.bridge.media.get(assetId).viewedAt,undefined);
          assert.equal(f.bridge.stickers.entries().length,0);
          assert.equal(request.messages.at(-1).content.filter(item=>item.type==='image').length,1);
          assert.equal(f.saved[0].name.startsWith('gif-storyboard'),mode!=='raw-gif');
        }
        if(mode==='text-fallback'&&request.messages.some(message=>message.content.some(part=>part.type==='image')))throw new Error('image unsupported');
        const toolResult=request.messages.at(-1);
        if(toolResult.role!=='tool'){
          return tool('qq_sticker_save',{assetId,note:'挥手，用于打招呼',tags:['挥手']});
        }
        const result=JSON.parse(toolResult.content[0].text);
        if(mode==='viewed')assert.equal(result.duplicate,false);
        else assert.match(result.error,new RegExp(seenError));
        return reply([[text('收到')]]);
      }
    });
    const ext=new Enhancements(f.store,f.bridge);t.after(()=>ext.close());
    f.engine.enhancements=f.bridge.enhancements=ext;
    await f.run([text('收藏这个表情'),{type:'mface',data:{url:'https://fixture.test/gif'}}]);
    assert.ok(f.sends().length);
    assert.equal(f.bridge.stickers.entries().length,mode==='viewed'?1:0);
    assert.equal(f.bridge.media.get(assetId).viewedAt!==undefined,mode==='viewed');
  }
});

test('真实 GIF 抽帧有多张不同画面，预先取消不会启动处理',async t=>{
  const available=spawnSync('ffmpeg',['-version'],{windowsHide:true,timeout:5000});if(available.status!==0){t.skip('此环境未安装 ffmpeg');return;}
  const f=fixture(t),file=join(f.root,'moving.gif');const generated=spawnSync('ffmpeg',['-hide_banner','-loglevel','error','-f','lavfi','-i','testsrc=size=64x64:rate=8','-t','1','-y',file],{windowsHide:true,timeout:15000});assert.equal(generated.status,0,String(generated.stderr));
  const result=await extractFrames({filePath:file,count:4});assert.equal(result.frames.length,4,result.error);assert.ok(new Set(result.frames).size>1);assert.ok(result.times.every((time,i)=>i===0||time>result.times[i-1]));
  const c=new AbortController();c.abort();await assert.rejects(()=>extractFrames({filePath:file,signal:c.signal}),/abort/i);
});
