import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {EXTENSION_CATALOG,FEATURE_FIELDS,FEATURE_DEFAULTS} from '../enhancements.js';

test('实际面板模块加载、扩展导航、设置表单提交与密钥留空',async()=>{
  let module,render,hook=0,activeStates=[],network=[];
  const React={createElement:(type,props,...children)=>({type,props:props||{},children:children.flat(Infinity)}),useState:initial=>{const index=hook++;if(!(index in activeStates))activeStates[index]=typeof initial==='function'?initial():initial;const states=activeStates;return [states[index],value=>{states[index]=typeof value==='function'?value(states[index]):value;}];},useEffect:()=>{},useRef:value=>({current:value}),Fragment:'fragment'};
  const snapshot={jobs:[],settings:{name:'肥鱼',nicknames:'小鱼'},modelSelection:{},memories:[],home:'fixture',dsh:{},enhancements:{catalog:EXTENSION_CATALOG,fields:FEATURE_FIELDS,config:{...FEATURE_DEFAULTS,asrKeySet:true},status:{asrReady:false,qzone:null}}};
  vm.runInNewContext(readFileSync(new URL('../client.js',import.meta.url),'utf8'),{window:{__ModuleLoader__:{load:value=>{module=value.factory(()=>React);}}},fetch:async(url,options)=>{const req=JSON.parse(options.body);network.push(req);Object.assign(snapshot.enhancements.config,req.args.patch);return {json:async()=>({ok:true,result:snapshot.enhancements})};},console,Date,JSON,Uint8Array,Blob,URL});
  module.apply({slots:{inject:(_name,fn)=>fn(),register:(meta,fn)=>{if(meta.name==='main')render=fn;}}});
  const panel=render().type;activeStates=[snapshot,'extensions'];hook=0;const tree=panel();
  const walk=node=>node&&typeof node==='object'?[node,...(node.children||[]).flatMap(walk)]:[];
  assert.ok(walk(tree).some(n=>n.type==='button'&&n.children.includes('扩展功能')));
  const nowData={...snapshot,now:{tasks:[],events:[]},connectors:[{id:'qq',label:'QQ',available:false,detail:'未连接'}],speaker:{enabled:true,simulated:true,label:'模拟音箱',log:[]},proactive:{config:{enabled:false,perDay:3}}};
  activeStates=[nowData,'now'];hook=0;const nowNode=walk(panel()).find(n=>n.type?.name==='NowPanel');assert.ok(nowNode);
  activeStates=[{id:'s',messages:[{id:'m',role:'assistant',channel:'qq:private:1',text:'说啦',spoken:[{label:'模拟音箱',text:'听得到吗'}]}]}];hook=0;
  const nowText=JSON.stringify(nowNode.type(nowNode.props));assert.match(nowText,/肥鱼 · QQ/);assert.match(nowText,/在模拟音箱说：听得到吗/);assert.match(nowText,/暂不可用/);
  const component=walk(tree).find(n=>typeof n.type==='function'&&n.type.name==='EnhancementsPanel');assert.ok(component);
  const states=[];const rerender=()=>{activeStates=states;hook=0;return component.type({...component.props,act:async fn=>fn(),setNotice:()=>{}});};
  let view=rerender();assert.equal(walk(view).filter(n=>n.type==='article').length,EXTENSION_CATALOG.length);
  const open=name=>{view=rerender();walk(view).find(n=>n.props['aria-label']==='设置'+name).props.onClick();view=rerender();};
  const back=()=>{walk(view).find(n=>n.type==='button'&&n.children.includes('所有扩展')).props.onClick();view=rerender();};
  for(const item of EXTENSION_CATALOG){open(item.name);for(const f of item.fields)assert.ok(walk(view).some(n=>n.props.id==='ext-'+f.key),f.key);back();}
  open('B 站桥');assert.ok(walk(view).some(n=>n.type?.name==='BilibiliLogin'));back();
  open('戳一戳回应');walk(view).find(n=>n.props.id==='ext-pokeChance').props.onChange({target:{value:'0.8'}});view=rerender();back();open('戳一戳回应');assert.equal(walk(view).find(n=>n.props.id==='ext-pokeChance').props.value,.8);
  await walk(view).find(n=>n.type==='button'&&n.children.includes('保存本项设置')).props.onClick();assert.equal(network[0].method,'extension.save');assert.equal(network[0].args.id,'probability-reply');assert.deepEqual(network[0].args.patch,{pokeChance:.8});
  view=rerender();back();open('听见视频');assert.equal(walk(view).find(n=>n.props.id==='ext-asrKey').props.type,'password');assert.equal(walk(view).find(n=>n.props.id==='ext-asrKey').props.value,'');
  walk(view).find(n=>n.type==='button'&&n.children.includes('恢复本项默认')).props.onClick();view=rerender();await walk(view).find(n=>n.type==='button'&&n.children.includes('保存本项设置')).props.onClick();assert.equal(network[1].args.id,'video-hearing');assert.equal(network[1].args.patch.clearAsrKey,undefined);assert.equal(network[1].args.patch.asrKey,undefined);
  view=rerender();back();walk(view).find(n=>n.props['aria-label']==='搜索扩展或设置项').props.onChange({target:{value:'音轨大小'}});view=rerender();assert.equal(walk(view).filter(n=>n.type==='article').length,1);
});


test('本地梗库面板可分页、搜索、新增、编辑和确认删除',async()=>{
  let module,render,hook=0,states=[],effects=null,confirm=false,rejectSave=false;
  const requests=[];
  const rows=new Map(Array.from({length:22},(_,i)=>['builtin:'+i,{
    id:'builtin:'+i,term:'词条 '+i,aliases:['原别名 '+i],meaning:'原含义',usage:'原用法',source:'分享包本地底稿',builtin:true
  }]));
  const React={
    createElement:(type,props,...children)=>({type,props:props||{},children:children.flat(Infinity)}),
    useState:initial=>{
      const i=hook++,current=states;
      if(!(i in current))current[i]=initial;
      return [current[i],value=>{current[i]=typeof value==='function'?value(current[i]):value;}];
    },
    useEffect:fn=>effects?.push(fn),
    useRef:value=>{const i=hook++;return states[i]??={current:value};}
  };
  const fetch=async(_url,options)=>{
    const request=JSON.parse(options.body),{method,args}=request;
    requests.push(request);
    let result;
    switch(method){
      case 'meme.list':{
        const {query,offset}=args;
        const matches=[...rows.values()].filter(row=>[row.term,...row.aliases].some(value=>value.includes(query)));
        result={total:matches.length,offset,previousOffset:offset?0:null,nextOffset:offset+20<matches.length?offset+20:null,items:matches.slice(offset,offset+20)};
        break;
      }
      case 'meme.save':{
        if(rejectSave)return {json:async()=>({ok:false,error:'已存在同名词条'})};
        const id=args.id||'manual:new';
        rows.set(id,{...rows.get(id),...args,id});
        result={saved:true,id,term:args.term};
        break;
      }
      case 'meme.delete':rows.delete(args.id);result={deleted:true};break;
      default:assert.fail(method);
    }
    return {json:async()=>({ok:true,result})};
  };
  vm.runInNewContext(readFileSync(new URL('../client.js',import.meta.url),'utf8'),{
    window:{confirm:()=>confirm,__ModuleLoader__:{load:value=>{module=value.factory(()=>React);}}},fetch
  });
  module.apply({slots:{inject:(_name,fn)=>fn(),register:(meta,fn)=>{if(meta.name==='main')render=fn;}}});
  const walk=node=>node&&typeof node==='object'?[node,...(node.children||[]).flatMap(walk)]:[];
  const value={catalog:EXTENSION_CATALOG,config:{...FEATURE_DEFAULTS,trendyMemes:false}};
  states=[{jobs:[],settings:{},modelSelection:{},memories:[],home:'fixture',enhancements:value},'extensions'];
  const panel=walk(render().type()).find(n=>n.type?.name==='EnhancementsPanel');
  states=[];hook=0;
  walk(panel.type(panel.props)).find(n=>n.props['aria-label']==='设置网络流行梗').props.onClick();
  hook=0;
  const library=walk(panel.type(panel.props)).find(n=>n.type?.name==='LocalMemeLibrary');
  assert.ok(library);

  states=[];hook=0;effects=[];
  library.type();
  for(const effect of effects)effect();
  effects=null;
  await new Promise(resolve=>setImmediate(resolve));
  const draw=()=>{hook=0;return walk(library.type());};
  const button=label=>draw().find(n=>n.type==='button'&&n.children.includes(label));
  const field=label=>draw().find(n=>n.props['aria-label']===label);
  const change=(label,value)=>field(label).props.onChange({target:{value}});
  const submit=className=>draw().find(n=>n.type==='form'&&n.props.className.includes(className)).props.onSubmit({preventDefault(){}});

  assert.equal(draw().filter(n=>n.props.className==='line').length,20);
  await button('下一页').props.onClick();
  assert.equal(draw().filter(n=>n.props.className==='line').length,2);
  change('梗库关键词','原别名 21');
  await submit('meme-search');
  button('编辑词条').props.onClick();
  assert.equal(field('梗名称').props.value,'词条 21');
  assert.equal(field('用法').props.value,'原用法');
  change('梗名称','新鱼梗');
  change('别名','新别名，另一个');
  change('含义','新释义');
  rejectSave=true;
  await submit('meme-editor');
  assert.equal(field('含义').props.value,'新释义');
  assert.ok(draw().some(n=>n.props.role==='alert'&&n.children.includes('已存在同名词条')));
  rejectSave=false;
  await submit('meme-editor');
  assert.deepEqual(requests.findLast(r=>r.method==='meme.save').args,{
    id:'builtin:21',term:'新鱼梗',aliases:['新别名','另一个'],meaning:'新释义',usage:'原用法'
  });

  await button('删除词条').props.onClick();
  assert.ok(!requests.some(r=>r.method==='meme.delete'));
  confirm=true;
  await button('删除词条').props.onClick();
  assert.equal(requests.find(r=>r.method==='meme.delete').args.id,'builtin:21');
  assert.ok(draw().some(n=>n.children.includes('未找到匹配的词条。')));
  button('新增词条').props.onClick();
  assert.equal(button('保存词条').props.disabled,true);
  change('梗名称','自建词条');
  change('含义','我的解释');
  await submit('meme-editor');
  assert.ok(draw().some(n=>n.type==='strong'&&n.children.includes('自建词条')));
});
