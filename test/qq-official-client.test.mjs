import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

test('官方入口面板：与 OneBot 同页、凭据不回填、独立保存与绑定按钮',async()=>{
  let module,render,hook=0,states=[],network=[];
  const React={createElement:(type,props,...children)=>({type,props:props||{},children:children.flat(Infinity)}),useState:initial=>{const index=hook++;if(!(index in states))states[index]=typeof initial==='function'?initial():initial;const current=states;return [current[index],value=>current[index]=typeof value==='function'?value(current[index]):value];},useEffect:()=>{},useRef:value=>({current:value}),Fragment:'fragment'};
  const snapshot={jobs:[],sessions:[],settings:{name:'肥鱼',nicknames:'小鱼'},modelSelection:{},memories:[],home:'fixture',dsh:{},officialQQ:{connected:true,enabled:true,paired:false,config:{appId:'8000000002',appSecretSet:true,enabled:true,sandbox:false,ownerOpenid:'',debounceSeconds:5}}};
  vm.runInNewContext(readFileSync(new URL('../client.js',import.meta.url),'utf8'),{window:{__ModuleLoader__:{load:value=>module=value.factory(()=>React)}},fetch:async(url,options)=>{const req=JSON.parse(options.body);network.push(req);return {json:async()=>({ok:true,result:req.method==='officialQQ.pair'?{command:'/绑定 only-for-test',until:Date.now()+1000}:{config:{...snapshot.officialQQ.config,...req.args,appSecret:undefined}}})};},console,Date,JSON,Uint8Array,Blob,URL});
  module.apply({slots:{inject:(_name,fn)=>fn(),register:(meta,fn)=>{if(meta.name==='main')render=fn;}}});
  states=[snapshot,'qq'];hook=0;const panel=render().type,tree=panel();const walk=node=>node&&typeof node==='object'?[node,...(node.children||[]).flatMap(walk)]:[];
  assert.ok(walk(tree).some(n=>n.children.includes('OneBot · QQ 主人私聊')));const component=walk(tree).find(n=>typeof n.type==='function'&&n.type.name==='OfficialQQSettings');assert.ok(component);
  const local=[];const rerender=()=>{states=local;hook=0;return component.type({...component.props,act:async fn=>fn(),setNotice:()=>{}});};
  let view=rerender();assert.equal(walk(view).find(n=>n.props['aria-label']==='官方机器人 AppSecret').props.value,'');assert.equal(walk(view).find(n=>n.props['aria-label']==='官方机器人 AppSecret').props.type,'password');
  await walk(view).find(n=>n.type==='button'&&n.children.includes('生成主人绑定口令')).props.onClick();view=rerender();assert.ok(walk(view).some(n=>n.children.includes('/绑定 only-for-test')));assert.equal(network[0].method,'officialQQ.pair');
  walk(view).find(n=>n.props['aria-label']==='官方入口聚批等待（秒）').props.onChange({target:{value:'8'}});view=rerender();await walk(view).find(n=>n.type==='button'&&n.children.includes('保存官方入口')).props.onClick();assert.equal(network[1].method,'officialQQ.config');assert.equal(network[1].args.debounceSeconds,8);assert.equal(network[1].args.appSecret,'');
});
