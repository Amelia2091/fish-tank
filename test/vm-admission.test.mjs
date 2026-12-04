import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,realpathSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,dirname,basename} from 'node:path';
import {Readable} from 'node:stream';
import {apply,inject} from '../index.js';

test('保留虚拟机 DSH 网页主人认证，拒绝未登录和跨站请求，允许已登录的局域网主人',async t=>{
  const root=mkdtempSync(join(tmpdir(),'fish-vm-auth-'));let handler,dispose,admission={rejection:401},admitted=0;
  const ctx={
    connection:{admit:req=>{admitted++;assert.equal(req.headers.origin,'http://192.0.2.4:3080');return admission;}},
    webServer:{register:route=>{handler=route.handler;return()=>{};},getOrigin:()=> 'http://192.0.2.4:3080'},
    agentDefaultModel:{currentSelection:()=>({provider:'fixture',model:'fixture'})},
    llm:{stream:()=>{throw Error('认证检查不可调用模型');}},attachments:{},
    effect:fn=>{dispose=fn();},inject:()=>{},
  };
  apply(ctx,{home:root});
  t.after(async()=>{await dispose();const p=realpathSync(root);assert.equal(dirname(p),realpathSync(tmpdir()));assert.ok(basename(p).startsWith('fish-vm-auth-'));rmSync(p,{recursive:true,force:true});});
  const request=async(method,args={},headers={})=>{
    const req=Readable.from([JSON.stringify({method,args})]);req.method='POST';req.headers={'x-feiyu-request':'1',origin:'http://192.0.2.4:3080',...headers};req.socket={remoteAddress:'192.0.2.12'};
    const res={statusCode:200,setHeader(){},end(body){this.result=JSON.parse(body);}};
    await handler(req,res);return res;
  };
  assert.ok(inject.includes('connection'));
  let r=await request('settings',{name:'不应生效'});assert.equal(r.statusCode,401);assert.equal(r.result.ok,false);
  admission={peer:{principal:{kind:'guest'}}};r=await request('snapshot');assert.equal(r.statusCode,403);
  r=await request('bili.login');assert.equal(r.statusCode,403);
  r=await request('bili.logout');assert.equal(r.statusCode,403);
  r=await request('meme.list');assert.equal(r.statusCode,403);
  r=await request('meme.save',{term:'临时鱼梗',meaning:'测试'});assert.equal(r.statusCode,403);
  r=await request('meme.delete',{id:'builtin:yyds'});assert.equal(r.statusCode,403);
  admission={rejection:403,peer:{principal:{kind:'owner'}}};r=await request('snapshot');assert.equal(r.statusCode,403);
  admission={peer:{principal:{kind:'owner'}}};r=await request('snapshot');assert.equal(r.result.ok,true);assert.notEqual(r.result.result.settings.name,'不应生效');assert.equal(r.result.result.qq.config.naturalReplies,true);assert.equal(r.result.result.qq.config.interruptReplies,true);
  r=await request('bili.status');assert.deepEqual(r.result.result,{saved:false,account:null});
  r=await request('meme.list',{query:'yyds'});
  const builtin=r.result.result.items[0];
  r=await request('meme.save',{id:builtin.id,term:builtin.term,meaning:'面板改写'});
  assert.equal(r.result.result.id,builtin.id);
  r=await request('meme.list',{query:'yyds'});
  assert.equal(r.result.result.items[0].meaning,'面板改写');
  r=await request('meme.delete',{id:builtin.id});
  assert.equal(r.result.result.deleted,true);
  r=await request('meme.list',{query:'yyds'});
  assert.deepEqual(r.result.result.items,[]);
  const before=admitted;r=await request('snapshot',{}, {'x-feiyu-request':''});assert.equal(r.result.ok,false);assert.equal(admitted,before);
});
