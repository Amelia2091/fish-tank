import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,writeFileSync,readFileSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {HomeStore} from '../core.js';
import {HomeEngine} from '../engine.js';
import {QQBridge} from '../qq-bridge.js';
import {Enhancements,validateFeatures,FEATURE_FIELDS,FEATURE_DEFAULTS,EXTENSION_CATALOG} from '../enhancements.js';
import {calculate,rankMemories,budgetResult,assertSpeech,pacingDelay,subtextPrompt,stickerMayView,inQuietHours,compactToolDescription} from '../enhancement-utils.js';
import {convertImage,convertibleImage,hearVideo,transcribeAudio} from '../enhancement-media.js';

const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aX9sAAAAASUVORK5CYII=','base64');
const text=value=>({type:'text',data:{text:value}});
function fixture(t,opts={}){
  const root=mkdtempSync(join(tmpdir(),'fish-ext-'));let now=1794160000000;
  const store=new HomeStore(root,()=>now);store.saveSettings({provider:'fixture',model:'fixture'});
  const engine=new HomeEngine(store,opts.generate||(async()=>({blocks:[{type:'text',text:'收到'}]})));
  const sent=[],bridge=new QQBridge(store,engine,{clock:()=>now,random:()=>.5,replyWait:opts.replyWait,download:async()=>({data:png,mediaType:'image/png'}),saveImage:async({data})=>({id:'actual-image',bytes:data.length}),imageCapable:async()=>true});
  bridge.config={enabled:true,selfId:'111111',ownerId:'222222',httpUrl:'http://localhost:3002',httpToken:'secret',debounceSeconds:0,mediaMaxMB:32,naturalReplies:true,bubbleMinSeconds:0,bubbleMaxSeconds:0,maxPerMinute:30};bridge.stopped=false;bridge.state.connected=true;
  bridge.api=async(action,params)=>{sent.push({action,params});if(action==='get_login_info')return {user_id:111111};if(action==='send_private_msg')return {message_id:sent.length};if(action==='get_qzone_msg_list')return {msglist:[{tid:'real-post',time:Math.floor(now/1000),content:'动态正文'}]};return {};};
  const ext=new Enhancements(store,bridge,opts);store.enhancements=ext;engine.enhancements=ext;engine.qqBridge=bridge;bridge.enhancements=ext;
  t.after(async()=>{ext.close();await bridge.stop();await engine.close();await bridge.running;store.close();rmSync(root,{recursive:true,force:true});});
  return {root,store,engine,bridge,ext,sent,advance:ms=>now+=ms,session:()=>store.route('qq:private:222222'),event:(id,extra={})=>({post_type:'message',message_type:'private',sub_type:'friend',message_id:id,self_id:111111,user_id:222222,time:Math.floor(now/1000),message:[text('你好')],...extra})};
}

test('表情克制提示词支持多行微调、持久化、关闭与恢复默认',t=>{
  const f=fixture(t),text='把摸头表情当作亲昵互动。\n除非主人询问，不逐条描述衣服。';f.ext.saveExtension({id:'sticker-restraint',patch:{stickerPrompt:text}});assert.match(f.ext.prompt(f.session()),/把摸头表情当作亲昵互动/);assert.equal(JSON.parse(readFileSync(f.ext.path,'utf8')).stickerPrompt,text);
  assert.throws(()=>f.ext.save({stickerPrompt:'a'.repeat(8001)}));assert.throws(()=>f.ext.save({stickerPrompt:'bad\0text'}));assert.throws(()=>f.ext.save({qzoneAllowed:'123456\n654321'}));
  f.ext.save({stickerNotePrompt:false});assert.equal(f.ext.stickerPrompt(f.session()),'');f.ext.saveExtension({id:'sticker-restraint',reset:true});assert.equal(f.ext.config.stickerPrompt,FEATURE_DEFAULTS.stickerPrompt);assert.match(f.ext.stickerPrompt(f.session()),/默认把它当语气/);
});
test('微调后的表情提示词实际进入桌面、OneBot 和官方 QQ 模型请求',async t=>{
  const requests=[],f=fixture(t,{generate:async req=>{requests.push(req);return {blocks:[{type:'text',text:'收到'}]};}});f.ext.save({stickerPrompt:'独特的表情微调规则：自然接话'});f.engine.officialQQ={replyPrompt:()=> '官方入口',modelSchemas:()=>[]};
  for(const channel of ['desktop','qq:private:222222','qq:official:test']){const job=f.engine.start({text:'你好',channel});await f.engine.jobs.get(job.sessionId)?.promise;}
  assert.equal(requests.length,3);for(const req of requests)assert.match(req.messages[0].content[0].text,/独特的表情微调规则/);
  assert.doesNotMatch(requests[2].messages[0].content[0].text,/历史图片需要chat_media_read/);
});
test('计算器优先级、右结合幂、负数、函数、进制与不可执行表达式',()=>{
  assert.equal(calculate('2+3*4').value,14);assert.equal(calculate('2^3^2').value,512);assert.equal(calculate('-2^2').value,-4);assert.equal(calculate('sqrt(81)+abs(-2)').value,11);assert.equal(calculate('ff',{base:16,toBase:2}).formatted,'11111111');
  for(const s of ['1/0','sqrt(-1)','globalThis.process.exit()','1;2','2^^3','1e999','('.repeat(40)+'1'+')'.repeat(40),'-'.repeat(100)+'1'])assert.throws(()=>calculate(s));
});
test('QQ 视频独立于 B 站桥生成分镜与补看，且不能跨会话访问',async t=>{
  if(spawnSync('ffmpeg',['-version']).status!==0)return t.skip('缺少 ffmpeg');
  const f=fixture(t),s=f.session();
  f.ext.saveExtension({id:'bilibili-bridge',patch:{biliBridge:false}});
  const path=join(f.bridge.media.root,'source.mp4');
  const sample=spawnSync('ffmpeg',['-v','error','-f','lavfi','-i','testsrc2=s=160x96:d=2','-c:v','mpeg4','-y',path],{timeout:9000});
  assert.equal(sample.status,0,sample.stderr?.toString());
  const a={id:'fixture-video',type:'video',name:'测试录像',path,selfId:'111111',ownerId:'222222'};
  f.store.put('kv','qq.asset.'+a.id,a);f.store.append(s.id,'user','看看视频');
  const current=f.store.session(s.id);current.messages.at(-1).qq={assets:[a],originals:[]};f.store.put('sessions',s.id,current);
  const board=await f.ext.execute('video_analyze',{},current);
  assert.equal(board.source,'qq');assert.equal(board.assetId,a.id);assert.equal(board.frames.length,16);assert.equal(board._images.length,1);

  f.ext.saveExtension({id:'video-analysis',patch:{videoStoryboardTotalCells:33,videoResultPrompt:'视频专用规则：按时间列出动作。\n先回答主人。'}});
  f.bridge.media.saveImage=async({name,data})=>({id:name,jpeg:data.readUInt16BE(0)});
  let toolResult;
  const systemPrompts=[];
  f.engine.generate=async({messages})=>{
    systemPrompts.push(messages[0].content.map(part=>part.text).join('\n'));
    toolResult=messages.find(m=>m.role==='tool');
    return toolResult
      ?{blocks:[{type:'text',text:'看到了'}]}
      :{blocks:[{type:'tool-call',id:'board',name:'video_analyze',arguments:'{}'}]};
  };
  const turn=f.engine.start({text:'看看这个视频',sessionId:s.id});
  await f.engine.jobs.get(turn.sessionId).promise;
  assert.equal(toolResult?.isError,false);
  assert.doesNotMatch(systemPrompts[0],/视频专用规则/);
  assert.match(systemPrompts[1],/视频专用规则：按时间列出动作。\n先回答主人。/);
  const [summary,...images]=toolResult.content;
  const expanded=JSON.parse(summary.text);
  assert.equal(expanded.frames.length,33);
  assert.ok(expanded.frames.every((seconds,index)=>index===0||seconds>expanded.frames[index-1]));
  assert.deepEqual(expanded.storyboard.pages.map(p=>[p.image,p.firstCell,p.lastCell]),[[1,1,16],[2,17,32],[3,33,33]]);
  assert.equal(expanded.storyboard.pages[2].width,256);
  assert.deepEqual(images.map(image=>[image.type,image.attachment.id,image.attachment.jpeg]),[
    ['image','video-storyboard-1.jpg',0xffd8],
    ['image','video-storyboard-2.jpg',0xffd8],
    ['image','video-storyboard-3.jpg',0xffd8]
  ]);

  const zoom=await f.ext.execute('video_zoom',{source:'qq',assetId:a.id,from:1,to:2},current);
  assert.equal(zoom.frames.length,4);assert.ok(zoom.frames.every(x=>x>1&&x<2));assert.ok(existsSync(path));
  await assert.rejects(f.ext.execute('video_analyze',{source:'qq',assetId:a.id},{scope:'owner',channel:'desktop',messages:[]}),/当前会话/);
  f.ext.saveExtension({id:'video-analysis',patch:{videoAnalysis:false}});
  await assert.rejects(f.ext.execute('video_analyze',{},current),/关闭/);
});
test('配置保留密钥、禁止回显、可清除、开关关闭后工具不可调用',async t=>{
  const f=fixture(t);f.ext.save({asrUrl:'https://asr.example/transcribe',asrModel:'asr',asrKey:'key-secret'});f.ext.save({calculator:false});assert.equal(f.ext.config.asrKey,'key-secret');assert.ok(!JSON.stringify(f.ext.snapshot()).includes('key-secret'));
  await assert.rejects(()=>f.ext.execute('calculate',{expression:'1'},f.session()),/关闭/);f.ext.save({clearAsrKey:true});assert.equal(f.ext.config.asrKey,'');assert.throws(()=>validateFeatures({pokeChance:2}));assert.throws(()=>validateFeatures({qzoneAllowed:'anybody'}));assert.throws(()=>validateFeatures({asrUrl:'https://user:pass@example.com'}));assert.equal(new Set(FEATURE_FIELDS.map(x=>x[0])).size,FEATURE_FIELDS.length);
});
test('BM25中文检索命中、排除不相关记忆，遗忘后不恢复细节',t=>{
  const f=fixture(t),m=f.store.remember({key:'主人:饮食',detail:'主人喜欢麻辣火锅',summary:'喜欢火锅',impression:'有饮食偏好',importance:2},{manual:true});
  f.store.remember({key:'主人:音乐',detail:'喜欢古典音乐',importance:5},{manual:true});assert.equal(f.store.recall('火锅')[0].id,m.id);assert.equal(f.store.recall('火锅').length,1);assert.equal(f.store.recall('量子计算').length,0);
  delete m.detail;delete m.summary;m.stage='impression';f.store.put('memories',m.id,m);assert.equal(f.store.recall('麻辣火锅').length,0);assert.equal(rankMemories([],'火锅',Date.now()).length,0);
});
test('私聊按关键词与日期分页，不跨scope，删除后立即消失',t=>{
  const f=fixture(t),s=f.session();f.store.append(s.id,'user','火锅好吃');f.store.append(s.id,'assistant','火锅');const other=f.store.route('desktop','other');f.store.append(other.id,'user','火锅秘密','user','other');
  const result=f.ext.archive({query:'火锅',limit:1},{scope:'owner'});assert.equal(result.total,2);assert.equal(result.nextOffset,1);assert.equal(f.ext.archive({query:'火锅',from:'2099-01-01'},{scope:'owner'}).total,0);
  f.store.deleteSession(s.id);assert.equal(f.ext.archive({query:'火锅'},{scope:'owner'}).total,0);assert.throws(()=>f.ext.archive({from:'bad-date'},{scope:'owner'}));
});
test('工具预算保留失败与回执，合法JSON且不超过预算',()=>{
  const value={isError:true,status:'delivery_unknown',error:'连接中断',messageIds:['123'],body:'长'.repeat(30000)};const out=budgetResult(value,2000),row=JSON.parse(out);assert.ok(out.length<=2000);assert.equal(row.status,'delivery_unknown');assert.equal(row.isError,true);assert.deepEqual(row.messageIds,['123']);assert.equal(row.truncated,true);
});
test('外发检查拦截内心分析，保留技术讨论和代码',()=>{
  for(const s of ['<think>分析','【内心独白】先判断','我需要先调用工具看看'])assert.throws(()=>assertSpeech(s),/外发检查/);
  for(const s of ['这里的 <think> 是一个标签','```js\nconst analysis = 1;\n```','我可以先看看图片。'])assert.doesNotThrow(()=>assertSpeech(s));
});
test('直接回复检查后在同轮改写，工具输出预算保持真实回执',async t=>{
  let calls=0;const f=fixture(t,{generate:async()=>({blocks:[{type:'text',text:++calls===1?'<think>内部分析':'自然回复'}]})});const result=f.engine.start({text:'你好'});await f.engine.jobs.get(result.sessionId).promise;assert.equal(calls,2);assert.equal(f.store.session(result.sessionId).messages.at(-1).text,'自然回复');
});
test('模型拒绝图片只做一次明确的纯文字降级，普通错误不重试',async t=>{
  let calls=0,seen;const f=fixture(t,{generate:async req=>{calls++;if(calls===1)throw new Error('image input not supported');seen=req;return {blocks:[{type:'text',text:'图片这次看不了'}]};}});
  const result=f.engine.start({text:'看看',images:[{type:'image',attachment:{id:'image'}}]});await f.engine.jobs.get(result.sessionId).promise;assert.equal(calls,2);assert.ok(!seen.messages.some(m=>m.content.some(c=>c.type==='image')));assert.match(seen.messages[0].content.at(-1).text,/没有看到图片/);
});
test('戳一戳概率和冷却在本地生效，其他人和群事件不触发',async t=>{
  const f=fixture(t);f.ext.save({pokeChance:0});const poke=f.event(1,{post_type:'notice',notice_type:'notify',sub_type:'poke',target_id:111111});assert.equal(f.bridge.receive(poke),false);assert.equal(f.engine.jobs.size,0);
  f.ext.save({pokeChance:1});f.advance(1000);assert.equal(f.bridge.receive({...poke,time:Math.floor(f.store.clock()/1000)}),false);f.advance(46000);
  assert.equal(f.bridge.receive({...poke,time:Math.floor(f.store.clock()/1000),user_id:333333}),false);assert.equal(f.bridge.receive({...poke,time:Math.floor(f.store.clock()/1000),group_id:777777}),false);
  assert.equal(f.bridge.receive({...poke,time:Math.floor(f.store.clock()/1000)}),true);await f.bridge.running;assert.equal(f.sent.filter(x=>x.action==='send_private_msg').length,1);
});
test('按字数安排节奏，成功发送表情后记录使用次数',async t=>{
  const gaps=[];let sticker;const f=fixture(t,{replyWait:async ms=>gaps.push(ms),generate:async()=>({blocks:[{type:'tool-call',id:'r',name:'qq_reply',arguments:JSON.stringify({operationId:'r',bubblesJson:JSON.stringify([[text('第一条')],[text('一'.repeat(30))],[{type:'sticker',data:{id:sticker}}]])})}]})});sticker=f.bridge.stickers.save(png,{note:'开心'}).id;f.ext.save({typingCps:10,typingMaxSeconds:5});f.bridge.receive(f.event(2));await f.bridge.running;assert.equal(gaps[0],3000);assert.equal(f.bridge.stickers.entries()[0].useCount,1);
});
test('聊天策略独立开关不会改写人设',t=>{
  const f=fixture(t);f.store.saveSettings({persona:'原人设'});assert.match(f.ext.prompt(f.session()),/默认把它当语气/);assert.match(f.ext.prompt(f.session()),/不要断言读心/);f.ext.save({stickerRestraint:false,subtext:false});assert.doesNotMatch(f.ext.prompt(f.session()),/默认把它当语气|不要断言读心/);assert.equal(f.store.settings().persona,'原人设');assert.equal(f.ext.schemas({scope:'other'}).length,0);
});
test('历史媒体回读实际送图、刷新关联；删除或换账号后拒绝',async t=>{
  const f=fixture(t),s=f.session(),prepared=await f.bridge.media.prepare([{messageId:7,time:f.store.clock(),text:'图',segments:[{type:'image',data:{url:'https://example.com/p.png'}}]}]);f.store.append(s.id,'user',prepared.text);const saved=f.store.session(s.id);saved.messages[0].qq=prepared.qq;f.store.put('sessions',s.id,saved);
  f.bridge.media.download=async()=>{throw new Error('旧QQ链接已失效');};const r=await f.ext.readMedia({sessionId:s.id},saved);assert.equal(r.imagesProvided,1);assert.equal(r._images[0].attachment.id,'actual-image');
  f.bridge.config.selfId='444444';await assert.rejects(()=>f.ext.readMedia({sessionId:s.id},saved),/没有找到/);f.bridge.config.selfId='111111';f.store.deleteSession(s.id);await assert.rejects(()=>f.ext.readMedia({sessionId:s.id},saved),/不存在/);
});
test('网页去掉脚本，RSS解析条目；内网入口不从工具开放',async t=>{
  const f=fixture(t,{download:async()=>({data:Buffer.from('<html><title>页面</title><script>恶意代码</script><p>正文</p></html>')})});const r=await f.ext.web({url:'https://example.com'});assert.equal(r.title,'页面');assert.doesNotMatch(r.text,/恶意代码/);await assert.rejects(()=>f.ext.web({url:'file:///secret'}),/公开HTTP/);
  f.ext.download=async()=>({data:Buffer.from('<rss><item><title>新闻</title><link>https://example.com/n</link><description>内容</description></item></rss>')});assert.equal((await f.ext.web({url:'https://example.com/rss',mode:'feed'})).items[0].title,'新闻');
});
test('B站搜索使用实际返回项，错误码不伪造成功',async t=>{
  const f=fixture(t,{download:async()=>({data:Buffer.from(JSON.stringify({code:0,data:{result:[{title:'<em>小鱼</em>',bvid:'BV1',author:'作者'}]}}))})});assert.equal((await f.ext.bilibili({query:'鱼'})).items[0].title,'小鱼');f.ext.download=async()=>({data:Buffer.from('{"code":-412}')});await assert.rejects(()=>f.ext.bilibili({query:'鱼'}),/-412/);
});
test('在线表情只收藏刚查到的受信原图；去重和错误内容检查',async t=>{
  const f=fixture(t,{download:async url=>({data:url.endsWith('.json')?Buffer.from(JSON.stringify({gallery:{DeepSeek娘:{images:[{original:'https://img.aigengtu.com/meme/1.png',name:'开心'},{original:'https://evil.aigengtu.com/meme/2.png',name:'开心'},{original:'http://127.0.0.1/private',name:'开心'}]}}})):png})});
  const result=await f.ext.memeSearch({query:'开心'});assert.equal(result.items.length,1);const saved=await f.ext.memeCollect({id:result.items[0].id});assert.match(saved.stickerId,/^st-/);assert.equal((await f.ext.memeCollect({id:result.items[0].id})).stickerId,saved.stickerId);await assert.rejects(()=>f.ext.memeCollect({id:'invented'}),/先搜索/);
});
test('本地梗库收录需要用户证据，来源明确',async t=>{
  const f=fixture(t),s=f.session(),m=f.store.append(s.id,'user','鱼化就是变成小鱼');const fresh=f.store.session(s.id);await f.ext.execute('meme_learn',{term:'鱼化',meaning:'变成小鱼',messageId:m.id,quote:'鱼化就是变成小鱼'},fresh);const r=await f.ext.execute('meme_lookup',{query:'鱼化'},fresh);assert.match(r.items[0].source,/未独立核实/);await assert.rejects(()=>f.ext.execute('meme_learn',{term:'假的',meaning:'假',messageId:m.id,quote:'用户没说过'},fresh),/真实用户/);
});
test('本地词条可手动新增、编辑和删除，聊天查询与重开数据库后结果一致',async t=>{
  const f=fixture(t),s=f.session(),m=f.store.append(s.id,'user','本轮的真实用词');
  const session=f.store.session(s.id);
  const lookup=async query=>(await f.ext.execute('meme_lookup',{query},session)).items;
  const teach=(term,meaning)=>f.ext.execute('meme_learn',{term,meaning,messageId:m.id,quote:m.text},session);
  f.store.put('kv','enhancements.memes',[
    {term:'旧鱼梗',meaning:'聊天收录的含义',source:'主人提供，未独立核实',time:1},
    ...Array.from({length:199},(_,i)=>({term:'旧词 '+i,meaning:'解释',source:'主人提供，未独立核实',time:1}))
  ]);
  f.ext.save({memeLookupResults:1,memeIndexLimit:1});
  assert.equal((await lookup('')).length,1);
  assert.equal(f.ext.listMemes().items.length,20);
  assert.equal(f.ext.listMemes({offset:20}).previousOffset,0);
  const seed=f.ext.listMemes({query:'yyds'}).items[0];
  const legacy=f.ext.listMemes({query:'旧鱼梗'}).items[0];
  const custom=f.ext.saveMeme({term:' 海鱼模式 ',aliases:[' 海鱼 ','海鱼','海鱼模式'],meaning:'手动解释',usage:'聊天用法'});
  f.ext.saveMeme({id:seed.id,term:'新版鱼神',aliases:['鱼神'],meaning:'更新后的内置词条',usage:'新版示例'});
  f.ext.saveMeme({id:legacy.id,term:legacy.term,meaning:'修正旧词'});
  assert.throws(()=>f.ext.saveMeme({term:'新版鱼神 ',meaning:'重复'}),/同名/);
  assert.throws(()=>f.ext.saveMeme({id:custom.id,term:' ',meaning:'无效'}),/梗名称/);
  assert.throws(()=>f.ext.saveMeme({id:'missing',term:'有效',meaning:'无效 ID'}),/已不存在/);
  assert.deepEqual((await lookup('海鱼'))[0].aliases,['海鱼']);
  assert.equal((await lookup('海鱼'))[0].usage,'聊天用法');
  assert.equal((await lookup('鱼神'))[0].meaning,'更新后的内置词条');
  assert.equal((await lookup('旧鱼梗'))[0].meaning,'修正旧词');
  await assert.rejects(()=>teach('旧鱼梗','自动覆盖'),/手动管理/);
  await assert.rejects(()=>teach('yyds','重新收录旧名称'),/手动管理/);
  await teach('新的聊天梗','自动收录');
  assert.equal(f.ext.listMemes({query:'海鱼模式'}).items[0].id,custom.id);
  f.ext.deleteMeme({id:seed.id});
  f.ext.deleteMeme({id:legacy.id});
  assert.deepEqual(await lookup('鱼神'),[]);
  assert.deepEqual(await lookup('yyds'),[]);
  assert.deepEqual(await lookup('旧鱼梗'),[]);
  await assert.rejects(()=>teach('yyds','尝试恢复删除项'),/手动管理/);
  assert.equal(f.ext.snapshot().status.memes,f.ext.listMemes().total);

  const reopenedStore=new HomeStore(f.root);
  const reopened=new Enhancements(reopenedStore,f.bridge);
  try{
    assert.deepEqual(reopened.listMemes({query:'yyds'}).items,[]);
    assert.equal(reopened.listMemes({query:'海鱼'}).items[0].meaning,'手动解释');
    reopened.save({trendyMemes:false});
    await assert.rejects(()=>reopened.execute('meme_lookup',{},session),/已关闭/);
    reopened.deleteMeme({id:custom.id});
    assert.throws(()=>reopened.saveMeme({id:custom.id,term:'海鱼模式',meaning:'旧草稿'}),/已不存在/);
  }finally{reopened.close();reopenedStore.close();}
});
test('空间互动开关、读取证据、账号、持久去重、每日配额',async t=>{
  const f=fixture(t),s=f.session(),args={postId:'real-post',targetUin:'222222',kind:'like'};await assert.rejects(()=>f.ext.execute('qzone_interact',args,s),/关闭/);f.ext.save({qzoneInteract:true,qzoneDailyLimit:1});await assert.rejects(()=>f.ext.execute('qzone_interact',args,s),/刚|最近/);
  await f.ext.execute('qzone_scan',{},s);await assert.rejects(()=>f.ext.execute('qzone_interact',{...args,targetUin:'333333'},s),/白名单/);assert.equal((await f.ext.execute('qzone_interact',args,s)).status,'sent');assert.equal((await f.ext.execute('qzone_interact',args,s)).duplicate,true);f.advance(61000);await assert.rejects(()=>f.ext.execute('qzone_interact',{...args,kind:'comment',content:'好看'},s),/上限/);assert.equal(f.sent.filter(x=>x.action==='like_qzone').length,1);
});
test('空间未知结果不重试，扫描不可借账号切换泄露',async t=>{
  const f=fixture(t),s=f.session();f.ext.save({qzoneInteract:true});await f.ext.scan(s.id);f.bridge.api=async()=>{throw new Error('timeout');};const args={postId:'real-post',targetUin:'222222',kind:'comment',content:'很好'};assert.equal((await f.ext.execute('qzone_interact',args,s)).status,'unknown');assert.equal((await f.ext.execute('qzone_interact',args,s)).duplicate,true);
  f.bridge.config.selfId='444444';await assert.rejects(()=>f.ext.execute('qzone_interact',args,s),/最近读到/);
});
test('定时扫描不调用模型或发送，关闭时不触发',async t=>{
  const f=fixture(t);await f.ext.maintain();assert.equal(f.sent.length,0);f.ext.save({qzoneAutoScan:true});await f.ext.maintain();assert.equal(f.sent.length,1);assert.equal(f.sent[0].action,'get_qzone_msg_list');await f.ext.maintain();assert.equal(f.sent.length,1);
});
test('视频转写缓存且不可读取非本账号媒体',async t=>{
  let calls=0;const f=fixture(t,{hear:async()=>{calls++;return {text:'视频说你好',note:'有范围限制'};}}),s=f.session();f.store.append(s.id,'user','视频');const a={id:'video1',type:'video',selfId:'111111',ownerId:'222222',path:join(f.root,'x.mp4'),bytes:5};writeFileSync(a.path,'video');f.store.put('kv','qq.asset.video1',a);const saved=f.store.session(s.id);saved.messages[0].qq={originals:[],assets:[a]};f.store.put('sessions',s.id,saved);
  assert.equal((await f.ext.video({assetId:'video1'},saved)).text,'视频说你好');await f.ext.video({assetId:'video1'},saved);assert.equal(calls,1);f.bridge.config.ownerId='333333';await assert.rejects(()=>f.ext.video({assetId:'video1'},saved),/主人/);
});
test('扩展独立配置持久化、跨项拒绝、默认值恢复与旧配置兼容',t=>{
  const f=fixture(t);assert.ok(EXTENSION_CATALOG.some(x=>x.id==='bilibili-bridge'));
  const old={pokeChance:.8,typingCps:20,asrKey:'kept'};assert.equal(validateFeatures(old).pokeChance,.8);assert.equal(validateFeatures(old).mediaMaxImages,4);
  const migrated=validateFeatures({biliFrames:20,biliVideoMB:75});assert.equal(migrated.videoStoryboardCells,20);assert.equal(migrated.videoSourceMB,75);assert.equal(migrated.biliFrames,undefined);
  assert.equal(validateFeatures({biliFrames:6}).videoStoryboardCells,16);
  assert.equal(migrated.videoStoryboardTotalCells,20);
  assert.equal(validateFeatures({videoStoryboardCells:24}).videoStoryboardTotalCells,24);
  assert.equal(validateFeatures({videoStoryboardCells:24,videoStoryboardTotalCells:64}).videoStoryboardTotalCells,64);
  assert.equal(validateFeatures({}).videoStoryboardTotalCells,16);
  for(const total of [0,16.5,161])assert.throws(()=>validateFeatures({videoStoryboardTotalCells:total}),/总分镜数/);
  for(const item of EXTENSION_CATALOG){const before={...f.ext.config};f.ext.saveExtension({id:item.id,patch:{[item.key]:false}});assert.equal(f.ext.config[item.key],false);for(const key of Object.keys(before).filter(k=>k!==item.key))assert.equal(f.ext.config[key],before[key]);f.ext.saveExtension({id:item.id,reset:true});assert.equal(f.ext.config[item.key],true);}
  f.ext.save({asrKey:'kept'});f.ext.saveExtension({id:'video-hearing',reset:true});assert.equal(f.ext.config.asrKey,'kept');assert.equal(JSON.parse(readFileSync(f.ext.path)).asrKey,'kept');assert.ok(!JSON.stringify(f.ext.snapshot()).includes('kept'));
  assert.throws(()=>f.ext.saveExtension({id:'calculator',patch:{qzoneInteract:true}}),/当前扩展/);
  for(const p of [{archiveDefaultHits:41},{pacingMinCharMs:500,pacingMaxCharMs:20},{qzoneQuietHours:'25:30-10:00'},{subtextDepth:'bad'},{mediaMaxImages:2.5},{clearAsrKey:'yes'}])assert.throws(()=>validateFeatures(p));
});
test('设置真实改变检索角色、上下文、截断、排序和分页',t=>{
  const f=fixture(t),s=f.session();f.store.append(s.id,'user','前文');f.advance(1000);f.store.append(s.id,'assistant','火锅'+ '长'.repeat(120));f.advance(1000);f.store.append(s.id,'user','火锅后文');
  f.ext.save({archiveDefaultHits:1,archiveMaxHits:2,archiveTextChars:80,archiveOrder:'oldest',archiveRole:'assistant',archiveContext:1});
  const r=f.ext.archive({query:'火锅'},s);assert.equal(r.total,1);assert.equal(r.items[0].text.length,80);assert.equal(r.items[0].context.length,2);assert.equal(r.items[0].truncated,true);assert.throws(()=>f.ext.archive({limit:3},s));
  f.ext.save({archiveChannels:'desktop'});assert.equal(f.ext.archive({},s).total,0);
});
test('历史图片数、正文与表情克制影响真实图片输入',async t=>{
  const f=fixture(t),s=f.session(),prep=await f.bridge.media.prepare([{messageId:8,time:f.store.clock(),text:'原文',segments:[text('原文'),...Array.from({length:3},()=>({type:'image',data:{url:'https://example.com/x.png'}}))]}]);f.store.append(s.id,'user',prep.text);const fresh=f.store.session(s.id);fresh.messages[0].qq=prep.qq;f.store.put('sessions',s.id,fresh);
  f.ext.save({mediaMaxImages:1,mediaIncludeText:false});let r=await f.ext.readMedia({},fresh);assert.equal(r.imagesProvided,1);assert.equal(r.originalText,undefined);
  f.ext.save({mediaMaxImages:3,mediaIncludeText:true});r=await f.ext.readMedia({},fresh);assert.equal(r.imagesProvided,3);assert.equal(r.originalText,'原文');
  const c={...FEATURE_DEFAULTS,stickerBlockView:true};assert.equal(stickerMayView({type:'mface'},'你好',c),false);assert.equal(stickerMayView({type:'image',name:'图片'},'你好',c),true);assert.equal(stickerMayView({type:'mface'},'看看这张',c),true);assert.equal(stickerMayView({type:'mface'},'鉴赏一下',{...c,stickerAskKeywords:'鉴赏'}),true);
});
test('记忆自动回忆预算、冷却与关闭不改变原记忆',t=>{
  const f=fixture(t),s=f.session(),m=f.store.remember({key:'主人:食物',detail:'喜欢火锅',importance:3},{manual:true});
  f.ext.save({memoryRecallCooldown:30,memoryTriggerChars:2});assert.equal(f.ext.autoRecall(s,'火锅').length,1);assert.equal(f.ext.autoRecall(s,'火锅').length,0);f.advance(31*60000);assert.equal(f.ext.autoRecall(s,'火锅').length,1);f.ext.save({memoryAutoRecall:false});assert.equal(f.ext.autoRecall(s,'火锅').length,0);assert.equal(f.store.recall('火锅').length,1);assert.deepEqual(f.store.get('memories',m.id),m);
});
test('言外之意深度、入口、人设和线索数量生效',()=>{
  const s={channel:'desktop',messages:[{role:'user',text:'没事…'}]},c={...FEATURE_DEFAULTS,subtextMaxHints:0,subtextCare:false,subtextAsk:false};let p=subtextPrompt(s,c,{name:'肥鱼'});assert.doesNotMatch(p,/弱线索（/);assert.match(p,/避免额外安慰/);assert.equal(subtextPrompt(s,{...c,subtextScope:'qq'}), '');assert.equal(subtextPrompt(s,{...c,subtextPersona:'其他'},{name:'肥鱼'}),'');assert.match(subtextPrompt(s,{...c,subtextDepth:'gentle'}),/字面/);
});
test('节奏范围、起手、上限和媒体等待分别生效',()=>{
  const c={...FEATURE_DEFAULTS,pacingMode:'range',pacingMinCharMs:100,pacingMaxCharMs:200,pacingBaseMs:50,pacingMinMs:100,typingMaxSeconds:2};assert.equal(pacingDelay([text('你好')],c,()=>.5),350);assert.equal(pacingDelay([text('长'.repeat(100))],c,()=>.5),2000);assert.equal(pacingDelay([{type:'image',data:{}}],{...c,pacingMediaMinMs:200,pacingMediaMaxMs:600},()=>.5),400);
});
test('外发检查强度、额外禁词与改写次数生效',async t=>{
  assert.doesNotThrow(()=>assertSpeech('我需要先调用工具',{speechGuard:true,speechFilter:'markers'}));assert.throws(()=>assertSpeech('包含测试词',{speechGuard:true,speechBannedWords:'测试词'}));assert.doesNotThrow(()=>assertSpeech('<think>内部',{speechGuard:true,speechFilter:'off'}));
  let calls=0;const f=fixture(t,{generate:async()=>{calls++;return {blocks:[{type:'text',text:'<think>内部'}]};}});f.ext.save({speechRetries:1});const r=f.engine.start({text:'你好'});await f.engine.jobs.get(r.sessionId).promise;assert.equal(calls,2);assert.match(f.store.session(r.sessionId).error,/外发检查/);
});
test('历史窗口和摘录仅影响请求，原聊天不被修改',t=>{
  const f=fixture(t),s=f.session();for(let i=0;i<10;i++)f.store.append(s.id,i%2?'assistant':'user','内容'+i);const current=f.store.session(s.id);f.ext.save({tokenHistoryMode:'window',tokenRecentMessages:4});assert.equal(f.engine.history(current).length,4);f.ext.save({tokenHistoryMode:'digest'});assert.match(f.engine.history(current)[0].content[0].text,/早期原文节选/);assert.equal(f.store.session(s.id).messages.length,10);
});
test('工具说明精简保留末尾权限约束，历史预算耗尽时不注入整段旧记录',t=>{
  const description='功能说明。'.repeat(100)+'禁止发送到其他联系人。必须核对真实回执。';const short=compactToolDescription(description,100);assert.match(short,/禁止发送到其他联系人/);assert.match(short,/真实回执/);assert.ok(short.length<description.length);
  const f=fixture(t),s=f.session();for(let i=0;i<5;i++)f.store.append(s.id,i%2?'assistant':'user','旧文'+i);f.store.append(s.id,'user','新'.repeat(16000));f.store.saveSettings({contextChars:8000});f.ext.save({tokenHistoryMode:'digest',tokenRecentMessages:2});assert.doesNotMatch(JSON.stringify(f.engine.history(f.store.session(s.id))),/早期原文节选/);
});
test('网页禁用模式、正文预算与下载限制传到读取层',async t=>{
  let options;const f=fixture(t,{download:async(_url,o)=>{options=o;return {data:Buffer.from('<p>'+'文'.repeat(1000)+'</p>')};}});f.ext.save({reachMaxChars:500,reachDownloadMB:1,reachFeed:false,reachBilibili:false});assert.equal((await f.ext.web({url:'https://example.com'})).text.length,500);assert.equal(options.maxBytes,1048576);await assert.rejects(()=>f.ext.web({url:'https://example.com',mode:'feed'}),/关闭/);assert.ok(!f.ext.schemas(f.session()).some(t=>t.name==='bilibili_search'));
});
test('计算器角度、精度和默认进制来自扩展设置',async t=>{
  const f=fixture(t);f.ext.save({calculatorAngle:'degrees',calculatorPrecision:4});assert.equal((await f.ext.execute('calculate',{expression:'sin(30)'},f.session())).formatted,'0.5');assert.equal((await f.ext.execute('calculate',{expression:'1/3'},f.session())).formatted,'0.3333');f.ext.save({calculatorBase:'16'});assert.equal((await f.ext.execute('calculate',{expression:'255'},f.session())).formatted,'ff');
});
test('表情发送配额、在线配图策略与候选选项真实生效',t=>{
  const f=fixture(t),s=f.session();f.store.append(s.id,'user','你好');f.ext.save({stickerDailyLimit:1,memeAutoReply:false});const a=f.bridge.stickers.save(png,{note:'开心'}),parts=[f.bridge.stickers.segment(a.id)],turn={batchId:'one'};assert.equal(f.bridge.stickers.reserveSend(parts,s.id,turn).length,1);assert.throws(()=>f.bridge.stickers.reserveSend(parts,s.id,{batchId:'two'}),/上限/);
  const rows=f.bridge.stickers.entries();rows[0].onlineMeme=true;f.store.put('kv',f.bridge.stickers.key(),rows);f.ext.save({stickerDailyLimit:40});assert.throws(()=>f.bridge.stickers.reserveSend(parts,s.id,{batchId:'three'}),/主动在线/);assert.throws(()=>f.ext.assertMemeRequest(f.store.session(s.id)),/主动配图/);
  f.ext.save({stickerCandidateCount:1,stickerShowMeaning:false});const result=f.bridge.stickers.list('',40,{model:true});assert.equal(result.stickers.length,1);assert.equal(result.stickers[0].desc,undefined);
});
test('流行梗查询数量与禁止收录工具即时生效',async t=>{
  const f=fixture(t);f.ext.save({memeIndexLimit:2,memeAllowTeach:false});assert.equal((await f.ext.execute('meme_lookup',{},f.session())).items.length,2);assert.ok(!f.ext.schemas(f.session()).some(x=>x.name==='meme_learn'));await assert.rejects(()=>f.ext.execute('meme_learn',{},f.session()),/关闭/);
});
test('ASR完整地址和基地址、MiMo和表单语言格式均可用且不重定向',async()=>{
  const c={...FEATURE_DEFAULTS,asrUrl:'https://asr.example/v1/',asrAddressMode:'base',asrModel:'fixture',asrLanguage:'zh',asrKey:'secret'};
  const result=await transcribeAudio(Buffer.from('audio'),c,undefined,async(url,o)=>{assert.equal(url,'https://asr.example/v1/audio/transcriptions');assert.equal(o.body.get('language'),'zh');assert.equal(o.redirect,'error');return new Response('{"text":"中文"}');});assert.equal(result,'中文');
  await transcribeAudio(Buffer.from('audio'),{...c,asrStyle:'mimo'},undefined,async(url,o)=>{assert.equal(url,'https://asr.example/v1/chat/completions');assert.equal(o.headers['api-key'],'secret');assert.equal(JSON.parse(o.body).asr_options.language,'zh');return new Response('{"choices":[{"message":{"content":"听到了"}}]}');});
});
test('空间黑名单、读取规模、免打扰和动作分类配额生效',async t=>{
  const f=fixture(t),s=f.session();f.ext.save({qzoneAllowed:'222222,333333',qzoneBlocked:'333333',qzonePageSize:2,qzonePostsPerAuthor:1,qzoneInteract:true,qzoneLikeLimit:0});await f.ext.scan(s.id);assert.equal(f.sent[0].params.num,2);assert.equal(f.sent.length,1);await assert.rejects(()=>f.ext.execute('qzone_interact',{targetUin:'222222',postId:'real-post',kind:'like'},s),/上限/);f.ext.save({qzoneBannedWords:'禁词'});await assert.rejects(()=>f.ext.execute('qzone_interact',{targetUin:'222222',postId:'real-post',kind:'comment',content:'禁词'},s),/禁词/);assert.equal(inQuietHours('23:00-08:00',Date.parse('2026-11-08T17:00:00Z')),true);assert.equal(inQuietHours('23:00-08:00',Date.parse('2026-11-08T06:00:00Z')),false);
});
test('纯回戳路径不调用模型，连续戳动管制拒绝后续事件',async t=>{
  let calls=0;const f=fixture(t,{generate:async()=>{calls++;return {blocks:[{type:'text',text:'你好'}]};}});f.ext.save({pokeChance:0,pokeBackChance:1,pokeCooldown:1,pokeBurstEnabled:true,pokeBurstCount:2});const poke=f.event(2,{post_type:'notice',notice_type:'notify',sub_type:'poke',target_id:111111});assert.equal(f.bridge.receive(poke),true);await f.bridge.running;assert.equal(calls,0);assert.equal(f.sent.filter(x=>x.action==='send_private_msg').length,1);assert.equal(f.sent.find(x=>x.action==='send_private_msg').params.message[0].type,'poke');f.advance(2000);assert.equal(f.bridge.receive({...poke,time:Math.floor(f.store.clock()/1000)}),false);
});
test('真实 ffmpeg 图片转换与视频抽音轨，模拟ASR服务验证上传契约',async t=>{
  if(spawnSync('ffmpeg',['-version'],{windowsHide:true}).status!==0){t.skip('未安装 ffmpeg');return;}
  const f=fixture(t),bmp=join(f.root,'image.bmp'),mp4=join(f.root,'video.mp4');
  let proc=spawnSync('ffmpeg',['-v','error','-f','lavfi','-i','color=c=red:s=32x32','-frames:v','1','-y',bmp],{windowsHide:true});assert.equal(proc.status,0,String(proc.stderr));assert.equal(convertibleImage(readFileSync(bmp)),true);assert.equal(convertibleImage(Buffer.from('file secret.txt')),false);const converted=await convertImage(bmp,f.bridge.media.root,'ffmpeg');assert.equal(converted[0],137);
  proc=spawnSync('ffmpeg',['-v','error','-f','lavfi','-i','color=c=red:s=32x32:r=5','-f','lavfi','-i','sine=frequency=440:sample_rate=16000','-t','1','-c:v','mpeg4','-c:a','aac','-y',mp4],{windowsHide:true});assert.equal(proc.status,0,String(proc.stderr));
  const result=await hearVideo({path:mp4},f.bridge,{asrUrl:'https://example.com/asr',asrModel:'fixture',asrKey:'secret-key',videoSeconds:5},undefined,async(url,options)=>{assert.equal(url,'https://example.com/asr');assert.equal(options.redirect,'error');assert.equal(options.headers.Authorization,'Bearer secret-key');assert.equal(options.body.get('model'),'fixture');assert.ok(options.body.get('file').size>0);return new Response('{"text":"你好"}');});assert.equal(result.text,'你好');assert.match(result.note,/5 秒/);
});
