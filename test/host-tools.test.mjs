import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {HostTools} from '../host-tools.js';
import {HomeStore} from '../core.js';
import {HomeEngine} from '../engine.js';

const defer=()=>Promise.withResolvers();
function fixture(t,names=['read','write','run_code']){
  const data=new Map(),events=[],executions=[],audit=[];
  const store={root:'D:\\HOME',get:(_,k)=>data.get(k),put:(_,k,v)=>data.set(k,structuredClone(v)),event:(...args)=>events.push(args)};
  const state={names,guard:null,handler:null,created:0,resumed:0,disposed:0,turn:0,body:async()=>({content:[{type:'text',text:'actual result'}],value:{secret:'must not leak'}})};
  const agent={session:{append:(type,data)=>{audit.push({type,data});if(type==='turn/start')state.turn=data.turn;}},runMaintenance:fn=>fn(new AbortController().signal)};
  const agentCtx={tools:{presentAs:mode=>assert.equal(mode,'native'),guard:fn=>state.guard=fn},on:(name,fn)=>{assert.equal(name,'approval/request');state.handler=fn;}};
  const handle={agent,dispose:async()=>state.disposed++};
  const setup=async o=>{await o.setup(agentCtx,agent);return handle;};
  const ctx={get:()=>true,agentDefaultModel:{currentSelection:()=>({provider:'fixture',model:'fixture'})},agentPresets:{mount:async()=>({id:'test'})},sessionProjections:{stateOf:()=>({lastTurn:state.turn})},agents:{create:async o=>{state.created++;return setup(o);},resume:async o=>{state.resumed++;return setup(o);},withInitiator:(_a,fn)=>fn()},tools:{schemas:()=>state.names.map(name=>({name,description:name+' fixture',parameters:{type:'object',properties:{},additionalProperties:false}})),get:name=>state.names.includes(name),execute:async exec=>{const denied=state.guard(exec);if(denied)return {isError:true,content:[{type:'text',text:denied}]};executions.push(exec);return state.body(exec);}}};
  const bridge=new HostTools(ctx,store);t.after(()=>bridge.close());
  return {bridge,state,store,ctx,agent,data,events,executions,audit};
}
test('default closed; owner-only discovery and registered names only',async t=>{
  const {bridge,executions}=fixture(t);
  assert.deepEqual(bridge.modelSchemas('owner'),[]);
  assert.deepEqual((await bridge.find()).tools,[]);
  await assert.rejects(bridge.call('read',{}, {sessionId:'a'}),/白名单/);
  await assert.rejects(bridge.save(['run_code']),/未注册/);
  await assert.rejects(bridge.save(['missing']),/未注册/);
  await bridge.save(['read','read']);assert.deepEqual(bridge.allowed(),['read']);
  await assert.rejects(bridge.find('read','guest','a'),/主人/);
  assert.deepEqual(bridge.modelSchemas('guest'),[]);assert.equal(executions.length,0);
});
test('discovery is isolated by session, limited to returned schemas and accumulates searches',async t=>{
  const names=Array.from({length:14},(_,i)=>'tool_'+String(i).padStart(2,'0'));
  const {bridge}=fixture(t,names);await bridge.save(names);
  const result=await bridge.find('','owner','a');assert.equal(result.tools.length,12);assert.equal(result.more,true);
  await assert.rejects(bridge.call('tool_13',{}, {sessionId:'a'}),/先用/);
  await assert.rejects(bridge.call('tool_00',{}, {sessionId:'b'}),/先用/);
  await bridge.find('tool_13','owner','a');assert.equal((await bridge.call('tool_00',{}, {sessionId:'a'})).isError,false);
  assert.equal((await bridge.call('tool_13',{}, {sessionId:'a'})).isError,false);
  bridge.clearDiscovery('a');await assert.rejects(bridge.call('tool_13',{}, {sessionId:'a'}),/先用/);
});
test('pipeline results preserve policy text, errors and balanced audit turns',async t=>{
  const {bridge,state,audit}=fixture(t);await bridge.save(['read']);await bridge.find('','owner','a');
  assert.deepEqual(await bridge.call('read',{}, {sessionId:'a'}),{tool:'read',isError:false,content:'actual result',receiptId:bridge.snapshot().recent[0].id});
  state.body=async()=>({isError:true,content:[{type:'text',text:'denied by host'}],value:'unredacted'});
  const failed=await bridge.call('read',{}, {sessionId:'a'});assert.equal(failed.isError,true);assert.equal(failed.content,'denied by host');assert.equal(failed.value,undefined);
  assert.deepEqual(audit.map(e=>e.type),['turn/start','turn/end','turn/start','turn/end']);assert.equal(audit[2].data.turn,2);
  assert.equal(bridge.snapshot().recent.at(-1).status,'failed');
});
test('revoking a discovered tool or uninstalling it blocks execution',async t=>{
  const {bridge,state,executions}=fixture(t);await bridge.save(['read']);await bridge.find('','owner','a');
  await bridge.save([]);await assert.rejects(bridge.call('read',{}, {sessionId:'a'}),/白名单/);
  await bridge.save(['read']);state.names=[];await assert.rejects(bridge.call('read',{}, {sessionId:'a'}),/卸载/);assert.equal(executions.length,0);
  assert.equal((await bridge.catalog()).tools[0].available,false);await bridge.save([]);assert.deepEqual(bridge.allowed(),[]);
});
test('revocation aborts running calls and denies queued calls before dispatch',async t=>{
  const {bridge,state,executions}=fixture(t);await bridge.save(['read']);await bridge.find('','owner','a');
  const entered=defer();state.body=exec=>new Promise((_,reject)=>{entered.resolve();exec.signal.addEventListener('abort',()=>reject(new Error('aborted')),{once:true});});
  const first=bridge.call('read',{}, {sessionId:'a'});const firstCheck=assert.rejects(first,/aborted/);await entered.promise;
  const second=bridge.call('read',{}, {sessionId:'a'});const secondCheck=assert.rejects(second,/撤销/);
  await bridge.save([]);await Promise.all([firstCheck,secondCheck]);assert.equal(executions.length,1);assert.equal(bridge.active.size,0);
});
test('scoped guard denies nested unlisted tools and changes immediately',async t=>{
  const {bridge,state}=fixture(t);await bridge.save(['read']);assert.equal(state.guard({name:'read'}),undefined);assert.match(state.guard({name:'write'}),/白名单/);
  await bridge.save([]);assert.match(state.guard({name:'read'}),/白名单/);
});
test('approval has exact correlation, visible arguments and one-time decision',async t=>{
  const {bridge,state,agent}=fixture(t);await bridge.save(['read']);await bridge.find('','owner','a');
  const entered=defer();state.body=async exec=>{const answer=state.handler({agent,toolName:'read',callId:exec.callId,reason:'review this read',displayReason:{key:'i18n'},signal:exec.signal},()=>{throw Error('wrong handler');});entered.resolve();return {isError:(await answer)!=='allowed-once',content:[{type:'text',text:'approved read'}]};};
  const call=bridge.call('read',{path:'sample.txt'}, {sessionId:'a'});await entered.promise;
  const p=bridge.snapshot().pending[0];assert.equal(p.reason,'review this read');assert.deepEqual(p.arguments,{path:'sample.txt'});assert.equal(p.resolve,undefined);
  assert.equal(await bridge.ask({toolName:'read',callId:'unrelated'}),'rejected');
  assert.throws(()=>bridge.answer(p.id,'true'),/无效/);bridge.answer(p.id,true);assert.throws(()=>bridge.answer(p.id,true),/不存在/);
  assert.equal((await call).isError,false);assert.equal(bridge.pending.size,0);
});
test('pending approval cancels on caller abort and cannot later grant',async t=>{
  const {bridge,state,agent}=fixture(t);await bridge.save(['read']);await bridge.find('','owner','a');const entered=defer();
  state.body=async exec=>{const result=state.handler({agent,toolName:'read',callId:exec.callId,signal:exec.signal},()=>{});entered.resolve();return {isError:(await result)!=='allowed-once',content:[]};};
  const controller=new AbortController();const result=bridge.call('read',{}, {sessionId:'a',signal:controller.signal});await entered.promise;const id=bridge.snapshot().pending[0].id;
  controller.abort();assert.equal((await result).isError,true);assert.equal(bridge.pending.size,0);assert.throws(()=>bridge.answer(id,true),/不存在/);
});
test('invalid arguments and pre-aborted calls never reach tools',async t=>{
  const {bridge,executions}=fixture(t);await bridge.save(['read']);await bridge.find('','owner','a');
  for(const args of [null,[],1,'{}'])await assert.rejects(bridge.call('read',args,{sessionId:'a'}),/JSON 对象/);
  await assert.rejects(bridge.call('read',{}, {sessionId:'a',signal:AbortSignal.abort()}),/取消/);assert.equal(executions.length,0);
});
test('execution agent is reused and existing session is resumed',async t=>{
  const {bridge,state,data}=fixture(t);data.set('dsh.toolSessionId','saved-session');await Promise.all([bridge.catalog(),bridge.catalog()]);assert.equal(state.resumed,1);assert.equal(state.created,0);
  await bridge.close();assert.equal(state.disposed,1);await assert.rejects(bridge.catalog(),/关闭/);
});
test('HOME awaits async discovery and execution, passes failures to model, clears discovery',async t=>{
  const {bridge,state}=fixture(t);await bridge.save(['read']);state.body=async()=>({isError:true,content:[{type:'text',text:'fixture blocked'}]});
  const root=mkdtempSync(join(tmpdir(),'feiyu-whitelist-'));const store=new HomeStore(root);let step=0;
  const engine=new HomeEngine(store,async req=>{
    assert.ok(req.tools.some(t=>t.name==='dsh_find_tools'));
    if(step++===0)return {blocks:[{type:'tool-call',id:'find',name:'dsh_find_tools',arguments:'{}'}]};
    if(step===2){assert.equal(JSON.parse(req.messages.at(-1).content[0].text).tools[0].name,'read');return {blocks:[{type:'tool-call',id:'call',name:'dsh_call_tool',arguments:JSON.stringify({name:'read',argumentsJson:'{}'})}]};}
    assert.equal(req.messages.at(-1).isError,true);assert.match(req.messages.at(-1).content[0].text,/fixture blocked/);return {blocks:[{type:'text',text:'操作被拒绝，没有执行成功。'}]};
  },()=>({provider:'test',model:'fake'}),bridge);
  try{const {sessionId}=engine.start({text:'临时自检'});await engine.jobs.get(sessionId).promise;assert.equal(step,3);assert.equal(store.session(sessionId).messages.at(-1).text,'操作被拒绝，没有执行成功。');assert.equal(bridge.discovered.has(sessionId),false);assert.throws(()=>engine.execute({name:'dsh_call_tool',arguments:{name:'read',argumentsJson:'bad'}},sessionId),/JSON/);}finally{await engine.close();store.close();rmSync(root,{recursive:true,force:true});}
});
