import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const walk=node=>node&&typeof node==='object'?[node,...(node.children||[]).flatMap(walk)]:[];
function fixture({stickers=[],update=async()=>({})}={}){
  let module,render,hook=0,states=[],effects=[],pendingEffects=[],runEffects=false,account='123456:654321',answer=async()=>({note:'开心又害羞',tags:['害羞','开心']});
  const network=[];
  const React={createElement:(type,props,...children)=>({type,props:props||{},children:children.flat(Infinity)}),Fragment:'fragment',useState:initial=>{const i=hook++,current=states;if(!(i in current))current[i]=typeof initial==='function'?initial():initial;return [current[i],value=>{current[i]=typeof value==='function'?value(current[i]):value;}];},useRef:initial=>{const i=hook++;return states[i]||(states[i]={current:initial});},useEffect:(fn,deps)=>{const i=hook++;if(!runEffects)return;const old=effects[i];if(!old||deps.some((d,j)=>d!==old.deps[j]))pendingEffects.push(()=>{old?.cleanup?.();effects[i]={deps,cleanup:fn()};});}};
  vm.runInNewContext(readFileSync(new URL('../client.js',import.meta.url),'utf8'),{window:{__ModuleLoader__:{load:value=>{module=value.factory(()=>React);}}},fetch:async(_url,options)=>{const req=JSON.parse(options.body);network.push(req);try{const result=req.method==='qq.stickers.recognize'?await answer(req):req.method==='qq.stickers.list'?{stickers}:req.method==='qq.stickers.update'?await update(req):{};return {json:async()=>({ok:true,result})};}catch(e){return {json:async()=>({ok:false,error:e.message})};}},FileReader:class{readAsDataURL(){this.result='data:image/png;base64,aW1hZ2U=';this.onload();}},console,Date,JSON,Uint8Array,Blob,URL});
  module.apply({slots:{inject:(_name,fn)=>fn(),register:(meta,fn)=>{if(meta.name==='main')render=fn;}}});
  states=[{jobs:[],settings:{name:'肥鱼'},modelSelection:{},memories:[],home:'fixture',qq:{selfId:'123456',ownerId:'654321',config:{}}},'qq'];
  const component=walk(render().type()).find(n=>typeof n.type==='function'&&n.type.name==='QQStickerLibrary');assert.ok(component);
  states=[];runEffects=true;
  const draw=()=>{hook=0;const view=component.type({act:async fn=>fn(),setNotice:()=>{},account});for(const effect of pendingEffects.splice(0))effect();return view;};
  draw();
  const find=predicate=>walk(draw()).find(predicate);
  const button=label=>find(n=>n.type==='button'&&n.children.includes(label));
  const field=label=>find(n=>n.props['aria-label']===label);
  return {network,button,field,draw,reply:fn=>{answer=fn;},select:(size=10)=>find(n=>n.props.type==='file').props.onChange({target:{files:[{name:'sticker.png',size}]}}),edit:(label,value)=>field(label).props.onChange({target:{value}}),account:value=>{account=value;draw();},unmount:()=>{for(const effect of effects)effect?.cleanup?.();},status:()=>find(n=>n.props.role==='status').children.join('')};
}

test('上传表情预识别填入可编辑字段，仅手动保存才写入表情库',async()=>{
  const f=fixture();assert.equal(f.button('预识别').props.disabled,true);f.select();assert.equal(f.button('预识别').props.disabled,false);
  await f.button('预识别').props.onClick();assert.equal(f.field('表情含义').props.value,'开心又害羞');assert.equal(f.field('表情标签').props.value,'害羞，开心');
  assert.equal(f.network.filter(r=>r.method==='qq.stickers.recognize').length,1);assert.equal(f.network.some(r=>r.method==='qq.stickers.save'),false);assert.match(f.status(),/可继续修改/);
  f.edit('表情含义','适合撒娇');f.edit('表情标签','撒娇，捏捏');await f.button('保存表情').props.onClick();
  const saved=f.network.find(r=>r.method==='qq.stickers.save');assert.equal(saved.args.note,'适合撒娇');assert.deepEqual(saved.args.tags,['撒娇','捏捏']);assert.equal(saved.args.account,'123456:654321');
  assert.match(f.status(),/选图后/);
});

test('识别等待状态阻止重复提交，保留用户中途修改的字段',async()=>{
  const f=fixture(),pending=Promise.withResolvers();f.reply(()=>pending.promise);f.select();const action=f.button('预识别').props.onClick;
  const run=action();await action();assert.equal(f.button('预识别中…').props.disabled,true);assert.equal(f.button('保存表情').props.disabled,true);
  f.edit('表情含义','我自己写的含义');pending.resolve({note:'旧含义',tags:['开心']});await run;
  assert.equal(f.field('表情含义').props.value,'我自己写的含义');assert.equal(f.field('表情标签').props.value,'开心');assert.match(f.status(),/保留你刚编辑/);assert.equal(f.network.filter(r=>r.method==='qq.stickers.recognize').length,1);
});

test('预识别命中已有表情时提示已收藏并保留上传草稿',async()=>{
  const f=fixture();f.select();f.edit('表情含义','手写草稿');
  f.reply(async()=>({id:'st-real',note:'库中含义',tags:['旧标签'],duplicate:true}));
  await f.button('预识别').props.onClick();
  assert.match(f.status(),/已在库中/);
  assert.equal(f.field('表情含义').props.value,'手写草稿');
  assert.equal(f.network.some(r=>r.method==='qq.stickers.save'),false);
});

test('识别失败或超大文件保留草稿，恢复可操作状态',async()=>{
  const f=fixture();f.select();f.edit('表情含义','原含义');f.edit('表情标签','原标签');f.reply(async()=>{throw Error('模型不可用');});
  await f.button('预识别').props.onClick();assert.match(f.status(),/模型不可用/);assert.equal(f.field('表情含义').props.value,'原含义');assert.equal(f.field('表情标签').props.value,'原标签');assert.equal(f.button('预识别').props.disabled,false);
  const count=f.network.length;f.select(4*1024*1024+1);await f.button('预识别').props.onClick();assert.match(f.status(),/4 MB/);assert.equal(f.network.length,count);
});

test('换号或离开页面后到达的旧结果不会覆盖新草稿',async()=>{
  for(const leave of ['account','unmount']){
    const f=fixture(),pending=Promise.withResolvers(),started=Promise.withResolvers();f.reply(()=>{started.resolve();return pending.promise;});f.select();
    const run=f.button('预识别').props.onClick();await started.promise;
    if(leave==='account')f.account('999999:888888');else f.unmount();
    f.edit('表情含义','新草稿');f.edit('表情标签','新标签');pending.resolve({note:'旧账号结果',tags:['旧标签']});await run;
    assert.equal(f.field('表情含义').props.value,'新草稿');assert.equal(f.field('表情标签').props.value,'新标签');
  }
});

test('表情库为可折叠宫格，修改预填定义并单独保存，失败保留草稿',async()=>{
  let fail=true;const f=fixture({stickers:[{id:'st-real',desc:'开心',tags:['笑']}],update:async()=>{if(fail)throw Error('保存失败');return {id:'st-real'};}});await new Promise(r=>setImmediate(r));
  let view=f.draw();assert.equal(view.type,'details');assert.equal(view.props.open,true);assert.ok(walk(view).some(n=>n.props.className==='sticker-grid'));assert.equal(walk(view).filter(n=>n.type==='article').length,1);assert.ok(walk(view).some(n=>typeof n.type==='function'&&n.type.name==='StickerThumbnail'));
  view.props.onToggle({currentTarget:{open:false}});assert.equal(f.draw().props.open,false);view.props.onToggle({currentTarget:{open:true}});
  f.button('修改').props.onClick();assert.equal(f.field('修改表情含义').props.value,'开心');assert.equal(f.field('修改表情标签').props.value,'笑');f.edit('修改表情含义','得意又开心');f.edit('修改表情标签','得意，开心');
  await assert.rejects(f.button('保存定义').props.onClick(),/保存失败/);assert.equal(f.field('修改表情含义').props.value,'得意又开心');fail=false;await f.button('保存定义').props.onClick();
  const req=f.network.find(x=>x.method==='qq.stickers.update');assert.equal(req.args.id,'st-real');assert.equal(req.args.note,'得意又开心');assert.deepEqual(req.args.tags,['得意','开心']);assert.equal(req.args.account,'123456:654321');assert.equal(f.network.some(x=>x.method==='qq.stickers.save'),false);assert.equal(f.field('修改表情含义'),undefined);
});

test('编辑时可替换图片，保留预填定义并重新加载缩略图',async()=>{
  const stickers=[{id:'st-real',desc:'原含义',tags:['原标签'],imageRevision:0}];
  const f=fixture({stickers,update:async()=>{
    stickers[0]={...stickers[0],imageRevision:1};
    return {id:'st-real'};
  }});
  await new Promise(r=>setImmediate(r));
  const thumbnail=()=>walk(f.draw()).find(n=>n.type?.name==='StickerThumbnail');
  assert.equal(thumbnail().props.key,0);

  f.button('修改').props.onClick();
  f.field('替换表情图片').props.onChange({target:{files:[{name:'新版.gif',size:4*1024*1024+1}]}});
  const save=()=>f.button('保存图片与定义').props.onClick();
  await assert.rejects(save(),/4 MB/);
  assert.equal(f.network.some(r=>r.method==='qq.stickers.update'),false);

  f.field('替换表情图片').props.onChange({target:{files:[{name:'新版.gif',size:128}]}});
  await save();
  const request=f.network.find(r=>r.method==='qq.stickers.update');
  assert.deepEqual(request.args,{id:'st-real',note:'原含义',tags:['原标签'],data:'aW1hZ2U=',account:'123456:654321'});
  assert.equal(f.field('替换表情图片'),undefined);
  assert.equal(thumbnail().props.key,1);
});
