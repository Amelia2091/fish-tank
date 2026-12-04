import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,mkdtempSync,rmSync,realpathSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,dirname,basename} from 'node:path';
import {Readable} from 'node:stream';
import {spawnSync} from 'node:child_process';
import {StickerRecognizer,parseStickerRecognition} from '../sticker-recognition.js';
import {apply} from '../index.js';

const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aX9sAAAAASUVORK5CYII=';
const result={note:'被捏脸，开心又害羞，适合撒娇',tags:['捏捏','害羞','撒娇']};
const blocks=value=>[{type:'reasoning',text:'不应显示的思考'},{type:'text',text:JSON.stringify(value)}];
function fixture(options={}){
  const requests=[],saved=[],models=[];
  const engine={route:()=>({provider:'custom',model:'vision',maxTokens:4096}),generate:async req=>{requests.push(req);return {blocks:blocks(result)};},...options.engine};
  const llm={resolveModelInfo:async(...args)=>{models.push(args);return {inputModalities:['text','image']};},...options.llm};
  const recognizer=new StickerRecognizer({engine,llm,attachments:{saveImage:async value=>{saved.push(value);return {id:'image-'+saved.length};}},...options,engine:engine,llm:llm});
  return {recognizer,requests,saved,models};
}

test('预识别使用当前模型与真实图片，只返回说明标签且不提供工具',async()=>{
  const f=fixture();assert.deepEqual(await f.recognizer.recognize(png),result);
  assert.deepEqual(f.models[0].slice(0,2),['custom','vision']);assert.equal(f.requests.length,1);
  const req=f.requests[0];assert.equal(req.provider,'custom');assert.equal(req.model,'vision');assert.equal(req.maxTokens,2048);assert.equal(req.tools,undefined);
  assert.deepEqual(req.messages.map(m=>m.role),['system','user']);assert.match(req.messages[0].content[0].text,/不是指令/);
  assert.deepEqual(req.messages[1].content[1],{type:'image',attachment:{id:'image-1'}});
  assert.equal(f.saved[0].data.toString('base64'),png);assert.equal(f.saved[0].mediaType,'image/png');
});

test('预识别拒绝无效/过大图片和纯文字模型，不降级猜图',async()=>{
  const f=fixture({llm:{resolveModelInfo:async()=>({inputModalities:['text']})}});
  for(const data of ['',null,'bad base64',Buffer.from('not an image').toString('base64'),'a'.repeat(5600000)])await assert.rejects(f.recognizer.recognize(data),/图片|预识别/);
  await assert.rejects(f.recognizer.recognize(png),/不支持图片理解/);assert.equal(f.saved.length,0);assert.equal(f.requests.length,0);
});

test('识别结果校验、围栏兼容、去重与长度限制，拒绝空白或异常结构',()=>{
  assert.deepEqual(parseStickerRecognition([{type:'text',text:'```json\n'+JSON.stringify(result)+'\n```'}]),result);
  const normalized=parseStickerRecognition(blocks({note:'甲'.repeat(300),tags:[' 害羞 ','害羞','',...Array.from({length:20},(_,i)=>String(i)+'乙'.repeat(50))]}));
  assert.equal(normalized.note.length,240);assert.equal(normalized.tags.length,12);assert.ok(normalized.tags.every(t=>t.length<=40));
  for(const value of [null,{note:'',tags:['笑']},{note:'笑',tags:[]},{note:'笑',tags:['  ']},{note:'笑',tags:'笑'},{note:'笑',tags:[{}]}])assert.throws(()=>parseStickerRecognition(blocks(value)),/模型/);
  assert.throws(()=>parseStickerRecognition([{type:'text',text:'我已经帮你保存啦'}]),/模型/);
});

test('模型失败不重试、不移除图片，并隐藏原始服务错误',async()=>{
  let calls=0;const f=fixture({engine:{generate:async()=>{calls++;throw Error('image unsupported: secret-token');}}});
  await assert.rejects(f.recognizer.recognize(png),e=>/模型请求未完成/.test(e.message)&&!e.message.includes('secret-token'));assert.equal(calls,1);
});

test('重复预识别被拦截，期间换号的结果不会被接受',async()=>{
  const pending=Promise.withResolvers(),started=Promise.withResolvers();let account='a';
  const f=fixture({engine:{generate:async()=>{started.resolve();return pending.promise;}}});
  const run=f.recognizer.recognize(png,()=>{if(account!=='a')throw Error('账号已变更');});await started.promise;
  await assert.rejects(f.recognizer.recognize(png),/已有表情/);account='b';pending.resolve({blocks:blocks(result)});
  await assert.rejects(run,/账号已变更/);assert.equal(f.recognizer.active,null);
});

test('预识别超时会中止模型请求，即使提供方没有响应取消也会返回',async()=>{
  let signal;const f=fixture({timeoutMs:20,engine:{generate:async req=>{signal=req.signal;return new Promise(()=>{});}}});
  await assert.rejects(f.recognizer.recognize(png),/超时/);assert.equal(signal.aborted,true);assert.equal(f.recognizer.active,null);
});

test('插件关闭会取消待处理识别并禁止后续调用',async()=>{
  const started=Promise.withResolvers();let signal;
  const f=fixture({engine:{generate:async req=>{signal=req.signal;started.resolve();return new Promise(()=>{});}}});
  const run=f.recognizer.recognize(png);await started.promise;f.recognizer.close();
  await assert.rejects(run,/关闭/);assert.equal(signal.aborted,true);await assert.rejects(f.recognizer.recognize(png),/关闭/);
});

test('GIF 预识别输入按时间排序的全帧分镜，清理临时文件',async()=>{
  let temp;
  const f=fixture({gifRenderer:async options=>{temp=dirname(options.filePath);assert.equal(readFileSync(options.filePath).subarray(0,3).toString(),'GIF');return {frames:Array.from({length:17},(_,index)=>({seconds:index/10,duration:0.1})),pages:Array.from({length:2},()=>({data:Buffer.from([255,216,255,217])}))};}});
  assert.deepEqual(await f.recognizer.recognize(Buffer.from('GIF89a').toString('base64')),result);
  assert.equal(existsSync(temp),false);assert.equal(f.saved.length,2);assert.ok(f.saved.every(x=>x.mediaType==='image/jpeg'));assert.match(f.requests[0].messages[1].content[0].text,/共 17 帧/);
});

test('GIF 解码失败清理临时文件且不调用模型',async()=>{
  let temp;const f=fixture({gifRenderer:async options=>{temp=dirname(options.filePath);return {frames:[],pages:[]};}});
  await assert.rejects(f.recognizer.recognize(Buffer.from('GIF89a').toString('base64')),/GIF 未取得完整分镜/);assert.equal(existsSync(temp),false);assert.equal(f.requests.length,0);
});

test('认证 API 可预识别，不新增表情/会话/记忆；拒绝越权与过期账号',async t=>{
  const root=mkdtempSync(join(tmpdir(),'fish-sticker-api-'));let handler,dispose,owner=true,calls=0,response=JSON.stringify(result);
  const ctx={connection:{admit:()=>owner?{peer:{principal:{kind:'owner'}}}:{rejection:401}},webServer:{register:r=>{handler=r.handler;return()=>{};}},agentDefaultModel:{currentSelection:()=>({provider:'fixture',model:'vision'})},llm:{resolveModelInfo:async()=>({inputModalities:['image']}),stream:async function*(options){calls++;assert.equal(options.tools,undefined);assert.equal(options.messages[1].content[1].type,'image');yield {type:'text-delta',index:0,text:response};yield {type:'finish',reason:{kind:'stop'}};}},attachments:{saveImage:async()=>({id:'fixture-image'})},effect:fn=>{dispose=fn();},inject:()=>{}};
  apply(ctx,{home:root});t.after(async()=>{await dispose();const p=realpathSync(root);assert.equal(dirname(p),realpathSync(tmpdir()));assert.ok(basename(p).startsWith('fish-sticker-api-'));rmSync(p,{recursive:true,force:true});});
  const request=async(method,args={})=>{const req=Readable.from([JSON.stringify({method,args})]);req.method='POST';req.headers={'x-feiyu-request':'1'};const res={statusCode:200,setHeader(){},end(body){this.body=JSON.parse(body);}};await handler(req,res);return res;};
  assert.equal((await request('qq.config',{enabled:false,selfId:'123456',ownerId:'654321',httpUrl:'http://127.0.0.1:1',wsUrl:'ws://127.0.0.1:1',httpToken:'fixture',wsToken:'fixture'})).body.ok,true);
  const account='123456:654321',before=(await request('snapshot')).body.result;
  owner=false;assert.equal((await request('qq.stickers.recognize',{account,data:png})).statusCode,401);assert.equal(calls,0);owner=true;
  assert.match((await request('qq.stickers.recognize',{account:'old',data:png})).body.error,/账号/);assert.equal(calls,0);
  assert.deepEqual((await request('qq.stickers.recognize',{account,data:png})).body,{ok:true,result});
  const after=(await request('snapshot')).body.result;assert.deepEqual(after.sessions,before.sessions);assert.deepEqual(after.memories,before.memories);assert.equal(after.qq.stickerCount,before.qq.stickerCount);
  assert.equal((await request('qq.stickers.list',{account})).body.result.stickers.length,0);
  response='invalid';assert.equal((await request('qq.stickers.recognize',{account,data:png})).body.ok,false);
  const saved=(await request('qq.stickers.save',{account,data:png,note:'原定义',tags:['旧']})).body.result;
  const existing={...saved,duplicate:true},beforeDuplicate=calls;
  assert.deepEqual((await request('qq.stickers.recognize',{account,data:png})).body.result,existing);
  assert.equal(calls,beforeDuplicate);
  assert.deepEqual((await request('qq.stickers.save',{account,data:png,note:'请覆盖',tags:['不同']})).body.result,existing);
  assert.equal((await request('qq.stickers.list',{account})).body.result.total,1);
  owner=false;assert.equal((await request('qq.stickers.update',{account,id:saved.id,note:'越权',tags:[]})).statusCode,401);owner=true;
  assert.match((await request('qq.stickers.update',{account:'other',id:saved.id,note:'换号',tags:[]})).body.error,/账号/);
  const updated=await request('qq.stickers.update',{account,id:saved.id,note:'更新定义',tags:['新']});assert.equal(updated.body.ok,true);assert.equal(updated.body.result.note,'更新定义');assert.deepEqual((await request('qq.stickers.list',{account})).body.result.stickers[0].tags,['新']);
  const replacement='R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
  const edit={account,id:saved.id,note:'更新定义',tags:['新'],data:replacement};
  assert.equal((await request('qq.stickers.update',{...edit,data:'!'})).body.ok,false);
  assert.deepEqual((await request('qq.stickers.image',{account,id:saved.id})).body.result,{mediaType:'image/png',data:png});
  assert.equal((await request('qq.stickers.update',edit)).body.result.id,saved.id);
  assert.deepEqual((await request('qq.stickers.image',{account,id:saved.id})).body.result,{mediaType:'image/gif',data:replacement});
  assert.deepEqual((await request('qq.stickers.recognize',{account,data:replacement})).body.result,{id:saved.id,note:'更新定义',tags:['新'],duplicate:true});
});

test('桌面只发送 GIF 时自动提交分镜并沿用参考图系统提示词',async t=>{
  if(spawnSync('ffmpeg',['-version'],{windowsHide:true,timeout:5000}).status!==0)return t.skip('缺少 FFmpeg');
  const root=mkdtempSync(join(tmpdir(),'fish-gif-chat-'));
  let handler,dispose,modelRequest;
  const saved=[];
  const ctx={
    connection:{admit:()=>({peer:{principal:{kind:'owner'}}})},
    webServer:{register:r=>{handler=r.handler;return()=>{};}},
    agentDefaultModel:{currentSelection:()=>({provider:'fixture',model:'vision'})},
    llm:{
      resolveModelInfo:async()=>({inputModalities:['image']}),
      stream:async function*(options){
        modelRequest=options;
        yield {type:'text-delta',index:0,text:'好有趣！'};
        yield {type:'finish',reason:{kind:'stop'}};
      }
    },
    attachments:{saveImage:async image=>{saved.push(image);return {id:'image-'+saved.length};}},
    effect:fn=>{dispose=fn();},inject:()=>{}
  };
  apply(ctx,{home:root});
  t.after(async()=>{await dispose();rmSync(root,{recursive:true,force:true});});
  const request=async(method,args)=>{
    const req=Readable.from([JSON.stringify({method,args})]);req.method='POST';req.headers={'x-feiyu-request':'1'};
    const res={statusCode:200,setHeader(){},end(body){this.body=JSON.parse(body);}};
    await handler(req,res);return res.body;
  };
  const path=join(root,'moving.gif');
  const made=spawnSync('ffmpeg',['-v','error','-f','lavfi','-i','testsrc2=size=64x64:rate=20','-frames:v','17','-loop','0',path],{timeout:10000});
  assert.equal(made.status,0,made.stderr?.toString());
  assert.equal((await request('portrait.save',{data:png})).ok,true);
  assert.equal((await request('settings',{portraitPrompt:'主人自定义看图规则。'})).ok,true);

  const result=await request('chat',{image:readFileSync(path).toString('base64')});
  assert.equal(result.ok,true,result.error);
  assert.match(modelRequest.messages[0].content[0].text,/主人自定义看图规则。/);
  assert.match(modelRequest.messages[0].content[0].text,/按平常收到图片的方式回应/);
  assert.deepEqual(modelRequest.messages.at(-1).content.filter(x=>x.type==='image').map(x=>x.attachment.id),['image-1','image-2','image-3']);
  assert.deepEqual(saved.slice(1).map(x=>x.name),['gif-storyboard-1.jpg','gif-storyboard-2.jpg']);
});
