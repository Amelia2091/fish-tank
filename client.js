window.__ModuleLoader__.load({id:'dsh-feiyu-home',factory:(require)=>{
  const React=require('react');const {useState,useEffect,useRef}=React;const h=React.createElement;
  const api=async(method,args={})=>{const r=await fetch('/feiyu-home/api',{method:'POST',headers:{'content-type':'application/json','x-feiyu-request':'1'},body:JSON.stringify({method,args})});const d=await r.json();if(!d.ok)throw new Error(d.error);return d.result;};
  const fmt=n=>n?new Date(n).toLocaleString('zh-CN',{timeZone:'Asia/Singapore',hour12:false}):'—';
  const statuses={pending:'待办',in_progress:'进行中',waiting:'等待',completed:'已完成',cancelled:'已取消'};
  const stages={detail:'鲜活细节',summary:'概括记忆',impression:'模糊印象'};
  const categories={fact:'事实',preference:'偏好',relationship:'关系',experience:'经历',lesson:'经验'};
  const css=`.fy{--bg:#f5f7fb;--card:#fff;--ink:#202a3c;--muted:#6c7a91;--line:#e2e8f0;--accent:#3e64df;background:var(--bg);color:var(--ink);height:100%;overflow:auto;font:14px/1.6 -apple-system,BlinkMacSystemFont,"Segoe UI","Microsoft YaHei",sans-serif}.fy *{box-sizing:border-box}.fy button,.fy input,.fy textarea,.fy select{font:inherit}.fy button{cursor:pointer;border:1px solid var(--line);border-radius:9px;padding:7px 13px;background:var(--card);color:var(--ink)}.fy button:hover{border-color:var(--accent);color:var(--accent)}.fy button:disabled{opacity:.5;cursor:default}.fy .primary{background:var(--accent);color:white;border-color:var(--accent)}.fy .danger{color:#c43f50}.fy input,.fy textarea,.fy select{width:100%;background:var(--card);color:var(--ink);border:1px solid var(--line);border-radius:8px;padding:9px 11px}.fy textarea{resize:vertical;min-height:90px}.fy .head{padding:28px 32px 20px;display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid var(--line)}.fy h1{font-size:26px;font-weight:650;letter-spacing:-.6px;margin:0}.fy h2{font-size:18px;margin:0 0 14px}.fy p{margin:6px 0}.fy .sub{color:var(--muted);font-size:12px}.fy .badge{border:1px solid var(--line);border-radius:20px;padding:3px 10px;color:var(--muted);font-size:12px;display:inline-block}.fy .nav{padding:14px 32px;display:flex;gap:8px;border-bottom:1px solid var(--line);flex-wrap:wrap}.fy .nav button{border-color:transparent;background:transparent}.fy .nav .selected{color:var(--accent);background:color-mix(in srgb,var(--accent) 10%,transparent)}.fy .body{padding:24px 32px;max-width:1400px;margin:auto}.fy .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:16px}.fy .card{padding:20px;background:var(--card);border:1px solid var(--line);border-radius:14px;margin-bottom:16px}.fy .row{display:flex;align-items:center;gap:10px;flex-wrap:wrap}.fy .between{justify-content:space-between}.fy .chat{display:grid;grid-template-columns:220px minmax(0,1fr);gap:20px}.fy .sessions{max-height:65vh;overflow:auto}.fy .session{display:block;text-align:left;width:100%;margin-bottom:8px;padding:12px}.fy .session.active{border-color:var(--accent)}.fy .messages{height:clamp(170px,calc(100vh - 550px),420px);min-height:170px;overflow:auto;padding:10px 4px;display:flex;flex-direction:column;gap:14px}.fy .bubble{white-space:pre-wrap;overflow-wrap:anywhere;padding:13px 16px;border-radius:12px;background:var(--bg);max-width:92%;align-self:flex-start}.fy .bubble.user{background:color-mix(in srgb,var(--accent) 12%,var(--card));align-self:flex-end}.fy .bubble .who{font-size:11px;color:var(--muted);margin-bottom:5px}.fy .composer{border-top:1px solid var(--line);padding-top:16px}.fy .composer textarea{min-height:90px}.fy .empty{color:var(--muted);text-align:center;padding:50px 16px}.fy label{display:block;font-size:13px;color:var(--muted);margin:10px 0 5px}.fy .formgrid{display:grid;grid-template-columns:1fr 1fr;gap:16px}.fy .notice{padding:10px 16px;border-radius:9px;background:#fff0e5;color:#9b4c16;margin:0 0 16px;overflow-wrap:anywhere}.fy .success{background:#e9f6f0;color:#23775a}.fy .metric{font-size:29px;font-weight:650;margin:10px 0}.fy .line{padding:12px 0;border-bottom:1px solid var(--line)}.fy .line:last-child{border:0}.fy .check{display:flex;align-items:center;gap:9px}.fy .check input{width:auto}.fy .memorybody{white-space:pre-wrap;overflow-wrap:anywhere;margin:12px 0}.fy .tiny{font-size:11px;color:var(--muted)}@media(max-width:850px){.fy .chat{grid-template-columns:1fr}.fy .sessions{max-height:160px}.fy .head,.fy .nav{padding-left:18px;padding-right:18px}.fy .body{padding:18px}.fy .formgrid{grid-template-columns:1fr}}@media(prefers-color-scheme:dark){.fy{--bg:#151a24;--card:#1d2532;--ink:#e4ebf7;--muted:#9aaac2;--line:#303c50;--accent:#7797ff}.fy .notice{background:#442e22;color:#ffd3aa}.fy .success{background:#1d3d34;color:#92d6bb}}`;
  const btn=(label,action,cls='',disabled=false)=>h('button',{onClick:action,className:cls,disabled,type:'button'},label);
  const readImage=file=>new Promise((resolve,reject)=>{
    if(!file||file.size>4*1024*1024)return reject(new Error('图片不能超过 4 MB'));
    const reader=new FileReader();reader.onerror=()=>reject(new Error('无法读取图片'));
    reader.onload=()=>resolve(String(reader.result).split(',',2)[1]);reader.readAsDataURL(file);
  });
  function PortraitSettings({portrait,prompt,defaultPrompt,act,setNotice}){
    const [preview,setPreview]=useState(null),[saving,setSaving]=useState(false),[draftPrompt,setDraftPrompt]=useState(prompt);
    useEffect(()=>{setDraftPrompt(prompt);},[prompt]);
    useEffect(()=>{let live=true;if(portrait)api('portrait.get').then(p=>{if(live)setPreview(p);}).catch(()=>{});else setPreview(null);return()=>{live=false;};},[!!portrait]);
    return h('div',{className:'card'},h('h2',null,'人设参考图'),h('p',{className:'sub'},'设定你的官方形象。主人发来图片时，视觉模型会同时看到参考图和新图，用来辨认表情包、梗图与二创。'),preview&&h('img',{src:'data:'+preview.mediaType+';base64,'+preview.data,alt:'官方人设参考图',style:{maxWidth:240,maxHeight:200,display:'block',marginBottom:12}}),
      h('label',null,portrait?'更换参考图':'上传参考图',h('input',{type:'file',accept:'image/png,image/jpeg,image/webp',disabled:saving,onChange:e=>{const file=e.target.files?.[0];e.target.value='';if(file)act(async()=>{setSaving(true);try{await api('portrait.save',{data:await readImage(file)});setPreview(await api('portrait.get'));setNotice('人设参考图已保存。');}finally{setSaving(false);}});}})),
      portrait&&btn('移除参考图',()=>{if(window.confirm('移除当前人设参考图？'))act(async()=>{await api('portrait.delete');setPreview(null);});},'danger',saving),h('p',{className:'tiny'},'支持 PNG、JPEG、WebP，最大 4 MB。选一张清晰、能看出标志特征的图片。'),
      h('label',{htmlFor:'fy-portrait-prompt'},'参考图系统提示词'),h('p',{className:'sub'},'上传参考图后，仅在主人本轮发来模型可见图片时，将以下内容加入系统提示词。它用于告诉肥鱼参考图是自己的虚拟形象；清空后不追加这段说明。'),
      h('textarea',{id:'fy-portrait-prompt',value:draftPrompt,maxLength:12000,rows:7,disabled:saving,onChange:e=>setDraftPrompt(e.target.value)}),
      h('p',{className:'tiny'},'图片按“官方人设参考图”和“下面是主人本轮发来的待辨认图片”分开标注。'),
      h('div',{className:'row'},btn('保存参考图提示词',()=>act(async()=>{setSaving(true);try{await api('settings',{portraitPrompt:draftPrompt});setNotice('参考图系统提示词已保存，下一轮发图时生效。');}finally{setSaving(false);}}),'primary',saving),btn('恢复默认提示词',()=>setDraftPrompt(defaultPrompt),'',saving)),h('p',{className:'tiny'},'修改或恢复默认后，点击“保存参考图提示词”生效。'));
  }
  function Settings({settings,onSave}){
    const [draft,setDraft]=useState(settings);const field=(k,label,type='text')=>h('div',{key:k},h('label',null,label),h('input',{'aria-label':label,type,value:draft[k],onChange:e=>setDraft({...draft,[k]:type==='number'?Number(e.target.value):e.target.value})}));
    return h('div',null,
      h('div',{className:'card'},h('h2',null,'身份与人设'),h('div',{className:'formgrid'},field('name','正式名称'),field('nicknames','昵称'),field('ownerLabel','对你的称呼')),h('label',null,'固定人设 / 行为约定'),h('textarea',{'aria-label':'固定人设',value:draft.persona,placeholder:'这里由你定义性格、背景和固定约定；普通聊天和记忆整理不会修改这里。',style:{minHeight:150},onChange:e=>setDraft({...draft,persona:e.target.value})})),
      h('div',{className:'card'},h('h2',null,'会话与档案'),h('label',{className:'check'},h('input',{type:'checkbox',checked:draft.archiveAutoDelete??true,onChange:e=>setDraft({...draft,archiveAutoDelete:e.target.checked})}),'自动清理未保护的归档会话'),h('div',{className:'formgrid'},field('idleMinutes','会话空闲期限（分钟）','number'),field('archiveDays','归档后自动删除（天）','number'),field('archiveMaxMB','未保护档案容量预算（MB）','number'),field('archiveMaxCount','档案数量预算','number'),field('nowHours','当下事件保留（小时）','number'),field('contextChars','单次短期历史预算（字符）','number')),h('p',{className:'sub'},'空闲到期后归档。开启自动清理时，从归档时间起计天数，到期或超过数量、容量预算后清理；关闭时仅手动删除。受保护档案不自动删除。删除聊天记录不删除已保存的记忆、身份或任务；尚未提炼的内容随会话删除。记忆自身的遗忘规则独立生效。')),
      h('div',{className:'card'},h('h2',null,'记忆与遗忘'),h('div',{className:'formgrid'},field('memoryMaxCount','记忆数量预算','number'),field('recallCount','每次最多召回记忆数','number'),...Object.entries(categories).map(([k,label])=>h('div',{key:k},h('label',null,label+'基准寿命（天）'),h('input',{type:'number',value:draft.memoryDays[k],onChange:e=>setDraft({...draft,memoryDays:{...draft.memoryDays,[k]:Number(e.target.value)}})})))),h('p',{className:'sub'},'实际寿命随重要程度及独立外部证据次数变化。半程删除细节，到基准寿命保留印象，两倍寿命后删除。置顶项不自动遗忘；检索不延长寿命。')),
      h('div',{className:'card'},h('h2',null,'内部自主维护'),...['maintenanceEnabled','extractionEnabled'].map((k,i)=>h('label',{className:'check',key:k},h('input',{type:'checkbox',checked:draft[k],onChange:e=>setDraft({...draft,[k]:e.target.checked})}),i?'会话结束后提炼有价值记忆（会调用模型）':'每分钟检查会话、记忆和档案')),field('extractionCallsPerDay','每日记忆整理模型调用上限','number'),h('p',{className:'sub'},'DSH 运行时生效；关闭期间不会后台活动，重新打开后补做维护。当前不联网探索、不主动对外发言。')),
      h('div',{className:'card'},h('h2',null,'模型'),h('p',{className:'sub'},'提供方 ID 和模型 ID 留空时使用 DSH 对应的默认值；思考程度留空时由接入方决定。'),h('div',{className:'formgrid'},field('provider','提供方 ID'),field('model','模型 ID'),h('div',null,h('label',{htmlFor:'fy-reasoning-effort'},'思考程度'),h('input',{id:'fy-reasoning-effort',list:'fy-reasoning-efforts',placeholder:'接入方默认',value:draft.reasoningEffort??'',onChange:e=>setDraft({...draft,reasoningEffort:e.target.value})}),h('datalist',{id:'fy-reasoning-efforts'},...['off','minimal','low','medium','high','max'].map(value=>h('option',{key:value,value}))),h('p',{className:'tiny'},'请选择当前模型支持的档位，也可直接输入档位 ID。')),field('maxTokens','回复输出上限','number'))),
      btn('保存设置',()=>onSave(draft),'primary'));
  }
  function MemoryEditor({onSave,onClose,item}){
    const [d,setD]=useState(item?{...item,detail:item.detail||item.summary||item.impression}:{detail:'',key:'',category:'fact',importance:3,pinned:false});
    return h('div',{className:'card'},h('h2',null,item?'纠正记忆':'添加一条记忆'),h('label',null,'事实内容'),h('textarea',{'aria-label':'记忆内容',value:d.detail,onChange:e=>setD({...d,detail:e.target.value})}),h('div',{className:'formgrid'},h('div',null,h('label',null,'主体与属性（用于更新同一事实）'),h('input',{value:d.key,placeholder:'例如：主人:饮食偏好',onChange:e=>setD({...d,key:e.target.value})})),h('div',null,h('label',null,'类别'),h('select',{value:d.category,onChange:e=>setD({...d,category:e.target.value})},Object.entries(categories).map(([k,v])=>h('option',{key:k,value:k},v))))),h('label',null,'重要程度（1–5）'),h('input',{type:'number',min:1,max:5,value:d.importance,onChange:e=>setD({...d,importance:Number(e.target.value)})}),h('label',{className:'check'},h('input',{type:'checkbox',checked:d.pinned,onChange:e=>setD({...d,pinned:e.target.checked})}),'置顶保留，不自动遗忘'),h('div',{className:'row'},btn('保存记忆',()=>onSave({...d,summary:d.detail.length<=100?d.detail:'曾记录一项 '+categories[d.category]+'，细节已压缩。',impression:'曾有一项 '+categories[d.category]+' 记忆，具体内容已模糊。'}),'primary'),btn('取消',onClose)));
  }
  function TaskEditor({onSave,onClose,item}){
    const [d,setD]=useState(item||{title:'',note:'',status:'pending'});
    return h('div',{className:'card'},h('h2',null,item?'更新任务':'添加持续任务'),h('label',null,'任务'),h('input',{'aria-label':'任务标题',value:d.title,onChange:e=>setD({...d,title:e.target.value})}),h('label',null,'进展与等待原因'),h('textarea',{'aria-label':'任务进展',value:d.note,onChange:e=>setD({...d,note:e.target.value})}),h('label',null,'状态'),h('select',{value:d.status,onChange:e=>setD({...d,status:e.target.value})},Object.entries(statuses).map(([k,v])=>h('option',{key:k,value:k},v))),h('p',{className:'sub'},'选择“已完成”表示你亲自确认完成。等待外部能力接入的任务应保持“等待”。'),h('div',{className:'row'},btn('保存任务',()=>onSave(d),'primary'),btn('取消',onClose)));
  }
  function DshAccess({snapshot,act,setNotice}){
    const [catalog,setCatalog]=useState(null),[selected,setSelected]=useState([]),[q,setQ]=useState(''),[loadError,setLoadError]=useState(''),[saving,setSaving]=useState(false);
    const load=async()=>{setLoadError('');try{const d=await api('dsh.catalog');setCatalog(d);setSelected(d.allowed||[]);}catch(e){setLoadError(e.message);}};
    useEffect(()=>{load();},[]);
    if(!catalog)return h('div',{className:'card'},h('h2',null,'DSH 插件白名单'),h('p',{className:loadError?'notice':'sub'},loadError||'正在读取当前 DSH 插件能力…'),btn('重试',load,'primary'));
    const rows=catalog.tools.filter(t=>!q||JSON.stringify(t).toLowerCase().includes(q.toLowerCase()));
    const toggle=name=>setSelected(v=>v.includes(name)?v.filter(x=>x!==name):[...v,name]);
    const dirty=JSON.stringify([...selected].sort())!==JSON.stringify([...(snapshot.dsh?.allowed||[])].sort());
    const save=()=>act(async()=>{setSaving(true);try{await api('dsh.allowlist',{names:selected});setNotice('白名单已保存，后续调用立即按新授权执行。');await load();}finally{setSaving(false);}});
    const receiptLabels={running:'执行中',succeeded:'已返回结果',failed:'未成功'};
    return h('div',null,
      h('div',{className:'card'},h('h2',null,'DSH 插件白名单'),h('p',{className:'sub'},'勾选并保存后，肥鱼会在需要时查询参数，再调用工具。桌面与主人 QQ 私聊共用这份授权。'),h('p',{className:'sub'},'这里按工具开放；只有界面或模型配置的插件不会出现。命令执行、文件和子代理工具的实际范围仍取决于 DSH 自身规则。'),
        loadError&&h('p',{className:'notice'},loadError),h('input',{'aria-label':'搜索工具或插件',placeholder:'搜索工具或插件，例如 read、web、pwsh',value:q,onChange:e=>setQ(e.target.value)}),
        h('div',{className:'row',style:{marginTop:12}},btn('保存白名单',save,'primary',saving||!dirty),btn('全不选',()=>setSelected([]),'',saving),btn('选择当前结果',()=>setSelected([...new Set([...selected,...rows.filter(t=>t.available).map(t=>t.name)])]),'',saving),btn('重新读取',load,'',saving),h('span',{className:'sub'},`已保存 ${snapshot.dsh?.allowed?.length||0} 项 · 当前勾选 ${selected.length} 项${dirty?' · 有未保存修改':''}`))),
      h('div',{className:'card'},h('h2',null,'待处理审批'),snapshot.dsh?.pending?.length?snapshot.dsh.pending.map(p=>h('div',{className:'line',key:p.id},h('strong',null,p.name),h('p',null,p.reason),h('p',{className:'tiny'},fmt(p.time)),h('pre',{style:{whiteSpace:'pre-wrap',overflowWrap:'anywhere',maxHeight:240,overflow:'auto',background:'var(--bg)',padding:12}},JSON.stringify(p.arguments,null,2)),h('div',{className:'row'},btn('允许一次',()=>act(async()=>{await api('dsh.approval',{id:p.id,allow:true});setNotice('已允许这一次调用。');}),'primary'),btn('拒绝',()=>act(()=>api('dsh.approval',{id:p.id,allow:false})),'danger')))):h('p',{className:'sub'},'没有等待中的审批。需要确认时会在这里显示操作参数；超时自动取消。')),
      h('div',{className:'card'},h('h2',null,`可用工具（${rows.length}）`),h('div',{style:{maxHeight:'48vh',overflow:'auto'}},!rows.length&&h('p',{className:'sub'},'没有匹配的工具。'),...rows.map(t=>h('div',{className:'line',key:t.name},h('label',{className:'check',style:{margin:0,alignItems:'flex-start'}},h('input',{type:'checkbox','aria-label':t.name,checked:selected.includes(t.name),disabled:saving||(!t.available&&!selected.includes(t.name)),onChange:()=>toggle(t.name)}),h('strong',{style:{color:'var(--ink)'}},t.name),!t.available&&h('span',{className:'badge'},'当前不可用，可取消')),h('details',{style:{marginLeft:23}},h('summary',{className:'sub',style:{cursor:'pointer'}},t.plugins?.length?t.plugins.join('、'):'查看工具说明'),h('p',{className:'sub',style:{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}},t.description||'无描述')))))),
      h('div',{className:'card'},h('h2',null,'最近调用'),(snapshot.dsh?.recent||[]).slice().reverse().map(r=>h('div',{className:'line',key:r.id},h('div',{className:'row'},h('strong',null,r.name),h('span',{className:'badge'},receiptLabels[r.status]||r.status)),h('p',{className:'tiny'},fmt(r.time)),r.error&&h('p',{className:'sub'},r.error))),!snapshot.dsh?.recent?.length&&h('p',{className:'sub'},'还没有外部工具调用。')));
  }
  const mediaLabels={image:'图片',mface:'动画表情',face:'QQ 表情',record:'语音',video:'视频',file:'文件',reply:'引用回复',forward:'合并转发',node:'转发节点',poke:'戳一戳'};
  const channelLabel=c=>!c?'':c==='desktop'?'桌面':c.startsWith('qq:official:')?'官方 QQ':c.startsWith('qq:')?'QQ':c.startsWith('speaker:')?'音箱':c;
  const spokenLines=m=>(m.spoken||[]).map((s,i)=>h('div',{className:'tiny',key:'spoken-'+i},'→ 在'+s.label+'说：'+s.text+(s.error?'（未确认送达：'+s.error+'）':'')));
  const whoLine=(m,settings,fallback)=>{
    const place=channelLabel(m.channel||fallback);
    if(m.role==='user')return settings.ownerLabel+' · 来自'+place;
    if(m.routed)return settings.name+' · 在'+(m.spoken||[]).map(s=>s.label).join('、')+'说';
    return settings.name+(m.proactive?' · 主动找你 · ':' · ')+place;
  };
  function NowPanel({data,act,setNotice,openTab}){
    const [now,setNow]=useState(null),[heard,setHeard]=useState(''),[voice,setVoice]=useState(false),[draft,setDraft]=useState(null);
    const logRef=useRef(null),spokenRef=useRef(null);
    useEffect(()=>{let alive=true;const poll=async()=>{try{const v=await api('now');if(alive)setNow(v);}catch{}};poll();const t=setInterval(poll,1800);return()=>{alive=false;clearInterval(t);};},[]);
    useEffect(()=>{if(logRef.current)logRef.current.scrollTop=logRef.current.scrollHeight;},[now?.id,now?.total]);
    const speaker=data.speaker||{log:[]},pro=data.proactive||{config:{}},config=draft||pro.config,lastRow=speaker.log?.at(-1);
    // 浏览器朗读只念开启之后的新内容，不重放旧记录。
    useEffect(()=>{
      if(!voice){spokenRef.current=null;return;}
      if(spokenRef.current===null){spokenRef.current=lastRow?.time||0;return;}
      for(const row of speaker.log||[])if(row.time>spokenRef.current){const u=new SpeechSynthesisUtterance(row.text);u.lang='zh-CN';window.speechSynthesis.speak(u);}
      spokenRef.current=Math.max(spokenRef.current,lastRow?.time||0);
    },[voice,lastRow?.id]);
    const hear=()=>{const text=heard.trim();if(!text)return;act(async()=>{await api('speaker.hear',{text});setHeard('');});};
    const update=(k,v)=>setDraft({...config,[k]:v});
    const number=(k,label)=>h('div',{key:k},h('label',{htmlFor:'pro-'+k},label),h('input',{id:'pro-'+k,type:'number',value:config[k]??'',onChange:e=>update(k,Number(e.target.value))}));
    const toggle=(k,label)=>h('label',{className:'check',key:k},h('input',{id:'pro-'+k,type:'checkbox',checked:!!config[k],onChange:e=>update(k,e.target.checked)}),label);
    const job=data.jobs.find(j=>j.id===now?.id);
    return h('div',null,
      h('div',{className:'card'},h('h2',null,'耳朵与手脚'),h('p',{className:'sub'},'所有通道都把话送进下面同一个当下会话，肥鱼自己判断从哪里说话。'),
        h('div',{className:'grid'},...(data.connectors||[]).map(c=>h('div',{className:'line',key:c.id},h('div',{className:'row'},h('strong',null,c.label),h('span',{className:'badge'},c.available?'可用':'暂不可用')),h('p',{className:'tiny'},c.detail))))),
      h('div',{className:'card'},h('div',{className:'row between'},h('h2',null,'当下会话'),h('div',{className:'row'},h('span',{className:'badge'},job?(job.phase||'正在回复'):now?.busy?'正在说话':now?'进行中':'安静'),now&&btn('结束这段当下',()=>act(async()=>{await api('archive',{id:now.id});setNow(null);}),'',!!job||now.busy),btn('去桌面聊天',()=>openTab('chat')))),
        h('div',{className:'messages',ref:logRef},!now?.messages?.length&&h('div',{className:'empty'},'现在没有进行中的对话。从任意通道说一句话，就会出现在这里。'),
          ...(now?.messages||[]).map(m=>h('div',{key:m.id,className:'bubble '+m.role},h('div',{className:'who'},whoLine(m,data.settings)+' · '+fmt(m.time)),m.text,m.attachments?h('div',{className:'tiny'},'附件 '+m.attachments+' 个'):null,!m.routed&&spokenLines(m),m.failed&&h('div',{className:'tiny'},m.failed))),
          job?.partial&&h('div',{className:'bubble'},h('div',{className:'who'},data.settings.name+' · 正在回复'),job.partial)),
        now?.error&&h('div',{className:'notice'},now.error)),
      h('div',{className:'grid'},
        h('div',{className:'card'},h('div',{className:'row between'},h('h2',null,speaker.label||'音箱'),h('span',{className:'badge'},speaker.enabled?(speaker.simulated?'模拟测试':'已启用'):'已停用')),
          h('p',{className:'sub'},speaker.simulated?'还没有连接真实音箱。可以在这里模拟对音箱说话，也可以在 QQ 里让她用音箱说一句，内容会出现在下面。':'对音箱说的话会进入当下会话。'),
          h('label',{htmlFor:'speaker-hear'},'模拟对音箱说'),h('div',{className:'row',style:{flexWrap:'nowrap'}},h('input',{id:'speaker-hear',value:heard,placeholder:'例如：今天有什么安排',onChange:e=>setHeard(e.target.value),onKeyDown:e=>{if(e.key==='Enter'&&!e.nativeEvent?.isComposing){e.preventDefault();hear();}}}),btn('说',hear,'primary',!heard.trim()||!speaker.enabled)),
          h('label',{className:'check'},h('input',{id:'speaker-voice',type:'checkbox',checked:voice,onChange:e=>setVoice(e.target.checked)}),'用这个浏览器朗读音箱内容'),
          ...(speaker.log||[]).slice(-5).reverse().map(r=>h('div',{className:'line',key:r.id},r.text,h('div',{className:'tiny'},fmt(r.time)))),!speaker.log?.length&&h('p',{className:'sub'},'音箱还没有说过话。'),
          speaker.lastError&&h('div',{className:'notice'},speaker.lastError),
          btn(speaker.enabled?'停用音箱':'启用音箱',()=>act(()=>api('speaker.config',{enabled:!speaker.enabled})))),
        h('div',{className:'card'},h('h2',null,'主动开口'),h('p',{className:'sub'},'默认关闭。开启后由她自己判断要不要找你，每次考虑会调用一次模型。自主开口只走 QQ 或桌面，不会外放。'),
          toggle('enabled','允许她自主找我聊'),toggle('reminders','允许到点提醒（按你交代的时间和通道，不受免打扰限制）'),
          h('div',{className:'formgrid'},number('perDay','每天最多主动次数'),number('gapMinutes','两次至少间隔（分钟）'),number('considerMinutes','每隔多久考虑一次（分钟）'),h('div',null,h('label',{htmlFor:'pro-quietHours'},'免打扰时段'),h('input',{id:'pro-quietHours',value:config.quietHours??'',placeholder:'23:00-09:00',onChange:e=>update('quietHours',e.target.value)}))),
          h('p',{className:'tiny'},'今天已主动 '+(pro.todayCount||0)+' 次 · 最近考虑：'+fmt(pro.lastConsidered)+(pro.lastResult?' · '+pro.lastResult:'')),
          btn('保存主动设置',()=>act(async()=>{await api('proactive.save',config);setDraft(null);setNotice('主动开口设置已保存。');}),'primary',!draft))),
      h('div',{className:'grid'},h('div',{className:'card'},h('h2',null,'正在发生'),data.now.events.length?data.now.events.map(e=>h('div',{className:'line',key:e.id},e.summary,h('div',{className:'tiny'},fmt(e.time)))):h('p',{className:'sub'},'还没有近期事件。')),h('div',{className:'card'},h('h2',null,'仍需继续'),data.now.tasks.length?data.now.tasks.map(t=>h('div',{className:'line',key:t.id},h('span',{className:'badge'},statuses[t.status]),' ',t.title,h('div',{className:'sub'},t.note),dueLine(t))):h('p',{className:'sub'},'没有未完成任务。'))),
      h('div',{className:'row'},btn('立即整理一次',()=>act(()=>api('maintain')),'',data.maintenanceRunning),h('span',{className:'sub'},'最近维护：'+fmt(data.maintenance?.time)+' · 长期记忆 '+data.memories.length+' 条 · 数据 '+(data.storageBytes/1024).toFixed(0)+' KB')),h('p',{className:'tiny'},'未完成任务跨会话保留。模型整理按每日上限执行；无可整理内容时不调用模型。'));
  }
  const dueLine=t=>t.dueAt?h('div',{className:'tiny'},(t.remindedAt?'已提醒：':'提醒时间：')+fmt(t.dueAt)+(t.remindChannel?' · '+(({qq:'QQ','qq-official':'官方 QQ',desktop:'桌面',speaker:'音箱'})[t.remindChannel]||t.remindChannel):'')):null;
  function QQAttachment({asset}){
    const [url,setUrl]=useState(''),[error,setError]=useState(''),[loading,setLoading]=useState(false);const urlRef=useRef('');
    useEffect(()=>()=>{if(urlRef.current)URL.revokeObjectURL(urlRef.current);},[]);
    const load=async()=>{setLoading(true);setError('');try{const a=await api('qq.asset',{id:asset.id});const bytes=Uint8Array.from(atob(a.data),c=>c.charCodeAt(0));urlRef.current=URL.createObjectURL(new Blob([bytes],{type:a.mediaType||'application/octet-stream'}));setUrl(urlRef.current);}catch(e){setError(e.message);}finally{setLoading(false);}};
    const image=/^image\/(png|jpeg|gif|webp)$/.test(asset.mediaType||'');
    return h('div',{className:'line'},h('div',null,(mediaLabels[asset.type]||asset.type)+' · '+asset.name+(asset.bytes?' · '+(asset.bytes/1024).toFixed(0)+' KB':'')),asset.error&&h('p',{className:'sub'},asset.error),asset.vision&&h('p',{className:'tiny'},asset.vision),asset.transcript&&h('p',null,'语音转写：'+asset.transcript),asset.transcriptError&&h('p',{className:'sub'},'语音未识别：'+asset.transcriptError),asset.path&&!url&&btn(loading?'正在读取…':image?'查看图片':'读取附件',load,'',loading),error&&h('p',{className:'notice'},error),url&&h('div',null,image&&h('img',{src:url,alt:asset.name,style:{display:'block',maxWidth:'100%',maxHeight:300,margin:'8px 0'}}),asset.type==='record'&&h('audio',{src:url,controls:true,style:{maxWidth:'100%'}}),asset.type==='video'&&h('video',{src:url,controls:true,style:{maxWidth:'100%',maxHeight:300}}),h('a',{href:url,download:asset.name||'附件'},'下载附件')));
  }
  function MessageBody({message:m}){
    if(m.qqDelivery)return h('div',null,...(m.qqDelivery.bubbles||[]).map((b,i)=>h('div',{className:'line',key:i},b.text,h('div',{className:'tiny'},'气泡 '+(i+1)+' · 已取得回执'))),m.qqDelivery.status!=='sent'&&h('p',{className:'sub'},m.qqDelivery.error||({'prepared':'回复已准备，等待发送','sending':'正在发送','interrupted':'已停止余下气泡','delivery_unknown':'有消息发送状态未确认'})[m.qqDelivery.status]||'未全部发送'));
    if(!m.qq)return m.text;
    return h('div',null,...m.qq.originals.map((o,i)=>h('div',{key:i,style:{marginBottom:8}},h('div',{className:'tiny'},fmt(o.time)),o.segments.map(s=>s.type==='text'?String(s.data.text||''):'['+(mediaLabels[s.type]||s.type)+']').join(''))),...(m.qq.assets||[]).map(a=>h(QQAttachment,{key:a.id,asset:a})),h('details',null,h('summary',{className:'tiny',style:{cursor:'pointer'}},'查看交给模型的消息内容'),h('div',{className:'sub'},m.text)));
  }
  function QQSettings({config,act,setNotice}){
    const makeDraft=c=>({enabled:!!c.enabled,selfId:c.selfId||'',ownerId:c.ownerId||'',httpUrl:c.httpUrl||'',wsUrl:c.wsUrl||'',httpToken:'',wsToken:'',debounceSeconds:c.debounceSeconds??5,mediaMaxMB:c.mediaMaxMB??32,naturalReplies:c.naturalReplies??true,interruptReplies:c.interruptReplies??true,dynamicFrames:c.dynamicFrames??true,bubbleMinSeconds:c.bubbleMinSeconds??0.7,bubbleMaxSeconds:c.bubbleMaxSeconds??1.8,maxPerMinute:c.maxPerMinute??30,ffmpegPath:c.ffmpegPath||''});
    const [draft,setDraft]=useState(()=>makeDraft(config)),[saving,setSaving]=useState(false),[dirty,setDirty]=useState(false);
    const update=(key,value)=>{setDraft(d=>({...d,[key]:value}));setDirty(true);};
    useEffect(()=>{if(!dirty&&!saving)setDraft(makeDraft(config));},[config.enabled,config.selfId,config.ownerId,config.httpUrl,config.wsUrl,config.debounceSeconds,config.mediaMaxMB,config.naturalReplies,config.interruptReplies,config.dynamicFrames,config.bubbleMinSeconds,config.bubbleMaxSeconds,config.maxPerMinute,config.ffmpegPath,dirty,saving]);
    const field=(key,label,placeholder,type='text')=>h('div',{key},h('label',{htmlFor:'qq-'+key},label),h('input',{id:'qq-'+key,'aria-label':label,type,value:draft[key],placeholder,disabled:saving,autoComplete:'off',spellCheck:false,onChange:e=>update(key,type==='number'?Number(e.target.value):e.target.value)}));
    const save=()=>act(async()=>{setSaving(true);try{await api('qq.config',draft);setDraft(d=>({...d,httpToken:'',wsToken:''}));setDirty(false);setNotice(draft.enabled?'QQ 配置已保存，正在按新地址重新连接；连接结果见上方状态。':'QQ 配置已保存，当前保持停用。');}finally{setSaving(false);}});
    return h('div',{className:'card'},h('h2',null,'QQ 桥连接配置'),h('p',{className:'sub'},'更换 snowluma 容器、NAS 地址或端口后，在这里修改。填写容器的 OneBot HTTP 和正向 WebSocket 地址，令牌使用对应接口的 Access Token（不是 WebUI 登录 token）。'),
      h('div',{className:'formgrid'},field('httpUrl','HTTP 接口地址','http://NAS地址:HTTP端口'),field('wsUrl','WebSocket 事件地址','ws://NAS地址:WS端口'),field('selfId','机器人 QQ 号','容器中登录的 QQ 号'),field('ownerId','主人 QQ 号','唯一允许私聊的主人 QQ 号'),field('httpToken','HTTP Access Token',config.httpTokenSet?'已设置；留空保留原令牌':'首次配置必填','password'),field('wsToken','WebSocket Access Token',config.wsTokenSet?'已设置；留空保留原令牌':'首次配置必填','password')),
      h('div',{className:'formgrid'},field('debounceSeconds','防抖聚批等待（秒，0 为立即处理）','5','number'),field('mediaMaxMB','单附件收发上限（MB，1–100）','32','number')),
      h('p',{className:'sub'},'收到第一条消息后开始倒计时；每次收到文字、图片、语音或其他新消息都会重新计时。连续安静满设定秒数后，将整批消息按顺序一起交给肥鱼。'),
      h('h2',{style:{marginTop:20}},'私聊表达与节奏'),
      ...[['naturalReplies','自然聊天：简短接话，详细问题仍完整回答'],['interruptReplies','我插话时，停下尚未发出的气泡'],['dynamicFrames','自动解析 GIF 和提取视频画面（需要 FFmpeg）']].map(([key,label])=>h('label',{className:'check',key},h('input',{type:'checkbox',checked:draft[key],disabled:saving,onChange:e=>update(key,e.target.checked)}),label)),
      h('div',{className:'formgrid'},field('bubbleMinSeconds','气泡最短间隔（秒）','0.7','number'),field('bubbleMaxSeconds','气泡最长间隔（秒）','1.8','number'),field('maxPerMinute','每分钟发送上限（条）','30','number'),field('ffmpegPath','视频处理程序路径（留空自动查找）','可选：ffmpeg 完整路径')),
      h('p',{className:'sub'},'肥鱼可以只发表情，也可以交替发送文字和图片。间隔作用于连续气泡；中断时保留已经发出的消息。'),
      h('label',{className:'check'},h('input',{type:'checkbox',checked:draft.enabled,disabled:saving,onChange:e=>update('enabled',e.target.checked)}),'启用 QQ 桥'),
      h('p',{className:'sub'},'令牌不会回显。更换主人 QQ 后，新账号将能访问这个 HOME 的主人记忆和已授权工具；群聊及其他联系人仍关闭。保存会停止旧连接和未完成回复，再连接新地址。'),
      h('div',{className:'row'},btn(saving?'正在保存…':'保存并重新连接',save,'primary',saving),btn('还原表单',()=>{setDraft(makeDraft(config));setDirty(false);},'',saving),dirty&&h('span',{className:'sub'},'有未保存修改')));
  }
  function OfficialQQSettings({snapshot,act,setNotice}){
    const info=snapshot||{},config=info.config||{};
    const makeDraft=c=>({appId:c.appId||'',appSecret:'',ownerOpenid:c.ownerOpenid||'',enabled:c.enabled??false,sandbox:c.sandbox??false,debounceSeconds:c.debounceSeconds??5});
    const [draft,setDraft]=useState(()=>makeDraft(config)),[dirty,setDirty]=useState(false),[saving,setSaving]=useState(false),[pairing,setPairing]=useState(null);
    useEffect(()=>{if(!dirty&&!saving)setDraft(makeDraft(config));},[JSON.stringify(config),dirty,saving]);
    const update=(key,value)=>{setDraft({...draft,[key]:value});setDirty(true);};
    const field=(key,label,type='text')=>h('div',{key},h('label',null,label),h('input',{'aria-label':label,type,value:draft[key],disabled:saving,autoComplete:type==='password'?'new-password':'off',placeholder:key==='appSecret'&&config.appSecretSet?'已保存，留空保留':'',onChange:e=>update(key,type==='number'?Number(e.target.value):e.target.value)}));
    const save=()=>act(async()=>{setSaving(true);try{const r=await api('officialQQ.config',draft);setDraft(makeDraft(r.config));setDirty(false);setPairing(null);setNotice('官方 QQ 入口已保存。');}finally{setSaving(false);}});
    return h('div',{className:'card'},h('div',{className:'row between'},h('h2',null,'官方 QQ · 备用入口'),h('span',{className:'badge'},info.phase||'未配置')),
      h('p',{className:'sub'},'独立官方机器人账号，共用此服务器鱼缸的人设、记忆、NOW 和任务。与 OneBot 分别启停；需要你改为联系官方机器人，不会自动转接或搬运旧聊天。'),
      h('p',{className:'sub'},info.capabilities||'主人单聊、文字回复、图片及 GIF 全帧理解。群聊与媒体发送尚未接入。'),
      h('div',{className:'formgrid'},field('appId','官方机器人 AppID'),field('appSecret','官方机器人 AppSecret','password'),field('ownerOpenid','主人 OpenID（可留空后用口令绑定）'),field('debounceSeconds','官方入口聚批等待（秒）','number')),
      h('label',{className:'check'},h('input',{type:'checkbox',checked:draft.sandbox,disabled:saving,onChange:e=>update('sandbox',e.target.checked)}),'使用官方沙箱环境'),
      h('label',{className:'check'},h('input',{type:'checkbox',checked:draft.enabled,disabled:saving,onChange:e=>update('enabled',e.target.checked)}),'启用官方 QQ 备用入口'),
      h('p',{className:'sub'},'在 QQ 开放平台创建机器人并申请单聊权限。AppSecret 不回显；OpenID 不是 QQ 号码。留空时任何人都不能访问鱼缸，只有持有下方口令的人才能绑定为主人。更换主人将授予同一 HOME 的主人记忆和已开放工具。'),
      h('div',{className:'row'},btn(saving?'保存中…':'保存官方入口',save,'primary',saving),btn(info.enabled?'停用官方入口':'启用已保存入口',()=>act(()=>api('officialQQ.enabled',{enabled:!info.enabled})),'',saving||dirty||!config.appId),btn('生成主人绑定口令',()=>act(async()=>{setPairing(await api('officialQQ.pair'));}),'',saving||dirty||!info.connected||info.paired),dirty&&h('span',{className:'tiny'},'有未保存修改')),
      pairing&&h('div',{className:'notice',style:{marginTop:12}},h('p',null,'请从你的 QQ 向官方机器人私聊发送：'),h('code',null,pairing.command),h('p',{className:'tiny'},'有效期至 '+fmt(pairing.until)+'。这是主人绑定凭据，请勿转发；重新保存配置会作废。')),
      h('p',{className:'tiny'},'主人状态：'+(info.paired?'已绑定':'未绑定')+' · 最近收到 '+fmt(info.lastReceived)+' · 最近发送 '+fmt(info.lastSent)),
      info.lastError&&h('div',{className:'notice'},info.lastError),
      h('details',null,h('summary',null,'官方入口最近处理记录'),...(info.recent||[]).slice().reverse().map(r=>h('div',{className:'line',key:r.key},h('span',{className:'badge'},({routed:'已改在别的通道回复',sent:'已取得发送回执',failed:'失败',interrupted:'已中断',partial:'部分发送',delivery_unknown:'发送结果未确认',pending_review:'等待官方审核',buffering:'聚批中',queued:'排队中',processing:'处理中',sending:'发送中'})[r.status]||r.status),' ',fmt(r.time),r.error&&h('p',{className:'sub'},r.error),r.messageIds?.length>0&&h('p',{className:'tiny'},'回执：'+r.messageIds.join('、'))))));
  }
  function QQPromptSettings({qq,act,setNotice}){
    const info=qq.prompt||{},saved=info.customPrompt||info.defaultPrompt||'';
    const [draft,setDraft]=useState(saved),[dirty,setDirty]=useState(false),[saving,setSaving]=useState(false);
    useEffect(()=>{if(!dirty&&!saving)setDraft(saved);},[saved,dirty,saving]);
    const save=reset=>act(async()=>{setSaving(true);try{const p=await api('qq.prompt',{prompt:reset?null:draft});setDraft(p.customPrompt||p.defaultPrompt);setDirty(false);setNotice('QQ 专用系统提示词已'+(reset?'恢复默认':'保存')+'，下一轮模型请求生效。');}finally{setSaving(false);}});
    return h('div',{className:'card'},h('h2',null,'QQ 桥专用系统提示词'),
      h('p',{className:'sub'},'仅影响 QQ 私聊。保存后下一轮生效，无需断开 QQ；已开始的请求不受影响。固定人设仍在 HOME 设置中管理。提示词不能改变工具实际支持的范围。'),
      h('label',null,'QQ 专用提示词（可编辑）'),h('textarea',{'aria-label':'QQ 桥专用系统提示词',value:draft,maxLength:16000,disabled:saving,style:{minHeight:220},onChange:e=>{setDraft(e.target.value);setDirty(true);}}),
      h('div',{className:'row'},btn(saving?'保存中…':'保存提示词',()=>save(false),'primary',saving||!dirty||!draft.trim()||!qq.config?.selfId),btn('恢复默认提示词',()=>save(true),'',saving||!qq.config?.selfId),dirty&&h('span',{className:'sub'},'有未保存修改')),
      h('details',{style:{marginTop:14}},h('summary',null,'查看当前生效的 QQ 提示词'),h('p',{className:'sub'},'以下为已保存的 QQ 专用部分；开启自然聊天时会追加自然表达规则。完整请求还包含 HOME 人设、记忆、工具说明及本轮上下文。'),h('textarea',{'aria-label':'当前生效的 QQ 提示词',readOnly:true,value:info.effectivePrompt||'',style:{minHeight:260}})));
  }
  function StickerThumbnail({id,account,alt,active}){
    const box=useRef(null),[state,setState]=useState({image:null,error:''});
    useEffect(()=>{
      let live=true,observer;setState({image:null,error:''});if(!active)return()=>{live=false;};
      const load=async()=>{observer?.disconnect();try{const image=await api('qq.stickers.image',{id,account});if(live)setState({image,error:''});}catch(e){if(live)setState({image:null,error:e.message});}};
      if(window.IntersectionObserver&&box.current){observer=new window.IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting))load();},{rootMargin:'160px'});observer.observe(box.current);}else load();
      return()=>{live=false;observer?.disconnect();};
    },[id,account,active]);
    return h('div',{className:'sticker-thumb',ref:box},state.image?h('img',{src:'data:'+state.image.mediaType+';base64,'+state.image.data,alt,loading:'lazy',decoding:'async'}):h('span',{className:'sub'},state.error?'预览不可用':active?'正在加载预览…':'表情预览'));
  }
  function QQStickerLibrary({act,setNotice,account}){
    const [rows,setRows]=useState([]),[note,setNote]=useState(''),[tags,setTags]=useState(''),[file,setFile]=useState(null),[busy,setBusy]=useState(false),[query,setQuery]=useState(''),[error,setError]=useState(''),[preview,setPreview]=useState(null);
    const [recognizing,setRecognizing]=useState(false),[recognitionStatus,setRecognitionStatus]=useState('');
    const [expanded,setExpanded]=useState(true),[editing,setEditing]=useState(null);
    const fileInput=useRef(null),editor=useRef(null),guard=useRef({account,live:true,sequence:0,noteRevision:0,tagsRevision:0,pending:false});
    guard.current.account=account;
    const libraryApi=(method,args={})=>api(method,{...args,account});
    const reload=async()=>{const owner=account;try{const r=await libraryApi('qq.stickers.list');if(guard.current.live&&guard.current.account===owner){setRows(r.stickers);setError('');}}catch(e){if(guard.current.live&&guard.current.account===owner)setError(e.message);}};
    useEffect(()=>{guard.current.live=true;guard.current.sequence++;guard.current.pending=false;setRows([]);setPreview(null);setEditing(null);setBusy(false);setFile(null);setNote('');setTags('');setRecognizing(false);setRecognitionStatus('');if(fileInput.current)fileInput.current.value='';reload();return()=>{guard.current.live=false;guard.current.sequence++;guard.current.pending=false;};},[account]);
    useEffect(()=>{editor.current?.scrollIntoView({block:'nearest'});},[editing?.id]);
    const recognize=async()=>{
      if(!file||busy||guard.current.pending)return;
      const g=guard.current,sequence=++g.sequence,noteRevision=g.noteRevision,tagsRevision=g.tagsRevision;
      const current=()=>g.live&&g.account===account&&g.sequence===sequence;
      g.pending=true;setRecognizing(true);setRecognitionStatus('正在识别图片中的含义与适用场景…');
      try{
        const data=await readImage(file);if(!current())return;
        const result=await libraryApi('qq.stickers.recognize',{data});if(!current())return;
        if(result.duplicate){setRecognitionStatus('这张表情已在库中。可在表情列表中修改含义、标签或替换图片。');return;}
        if(g.noteRevision===noteRevision)setNote(result.note);
        if(g.tagsRevision===tagsRevision)setTags(result.tags.join('，'));
        setRecognitionStatus(g.noteRevision!==noteRevision||g.tagsRevision!==tagsRevision?'识别完成，已保留你刚编辑的字段，其余结果已填入。请检查后保存。':'已填入识别结果，可继续修改，再点击“保存表情”。');
      }catch(e){if(current())setRecognitionStatus('预识别失败：'+e.message);}
      finally{if(current()){g.pending=false;setRecognizing(false);}}
    };
    const save=()=>act(async()=>{setBusy(true);try{const result=await libraryApi('qq.stickers.save',{data:await readImage(file),note,tags:tags.split(/[，,、]/).map(s=>s.trim()).filter(Boolean)});setNote('');setTags('');setFile(null);setRecognitionStatus('');if(fileInput.current)fileInput.current.value='';await reload();setNotice(result.duplicate?'这张表情已在库中。':'表情已保存，肥鱼可以按含义查找使用。');}finally{setBusy(false);}});
    const saveEdit=()=>act(async()=>{
      const target=editing;
      if(!target||busy)return;
      const g=guard.current,sequence=g.sequence;
      const current=()=>g.live&&g.account===account&&g.sequence===sequence;
      setBusy(true);
      try{
        const data=target.file?await readImage(target.file):undefined;
        if(!current())return;
        await libraryApi('qq.stickers.update',{
          id:target.id,note:target.note,tags:target.tags.split(/[，,、]/).map(t=>t.trim()).filter(Boolean),data
        });
        if(!current())return;
        setEditing(null);
        if(target.file)setPreview(currentPreview=>currentPreview?.id===target.id?null:currentPreview);
        await reload();
        if(current())setNotice(target.file?'表情图片已替换。':'表情定义已更新，下次查找即可使用。');
      }finally{
        if(current())setBusy(false);
      }
    });
    const previewRow=preview&&rows.find(row=>row.id===preview.id&&row.imageRevision===preview.imageRevision);
    const visible=rows.filter(r=>[r.desc,...r.tags].join(' ').toLowerCase().includes(query.toLowerCase()));
    return h('details',{className:'card sticker-library',open:expanded,onToggle:e=>setExpanded(e.currentTarget.open)},
      h('summary',{'aria-label':'展开或收起表情库'},h('strong',null,'表情库'),h('span',{className:'badge'},rows.length+' 张'),h('span',{className:'sub'},'点击展开 / 收起')),
      h('p',{className:'sub'},'点“修改”可替换图片或编辑含义和标签。表情按当前 QQ 账号分别保存。'),
      h('details',{className:'sticker-upload'},h('summary',null,'添加表情 · 上传与预识别'),
      h('div',{className:'formgrid'},h('div',null,h('label',null,'图片或动图（最大 4 MB）'),h('input',{type:'file',ref:fileInput,accept:'image/png,image/jpeg,image/gif,image/webp',disabled:busy||recognizing,onChange:e=>{guard.current.sequence++;guard.current.pending=false;setRecognizing(false);setRecognitionStatus('');setFile(e.target.files?.[0]||null);}})),h('div',null,h('label',null,'含义或适用场景'),h('input',{'aria-label':'表情含义',value:note,placeholder:'例如：委屈、晚安、得意',maxLength:240,onChange:e=>{guard.current.noteRevision++;setNote(e.target.value);}}))),
      h('label',null,'标签（逗号分隔，可留空）'),h('input',{'aria-label':'表情标签',value:tags,onChange:e=>{guard.current.tagsRevision++;setTags(e.target.value);}}),h('div',{className:'row',style:{marginTop:12}},btn(recognizing?'预识别中…':'预识别',recognize,'',busy||recognizing||!file),btn(busy?'保存中…':'保存表情',save,'primary',busy||recognizing||!file||!note.trim()),btn('刷新表情库',reload,'',busy)),
      h('p',{className:'sub',role:'status','aria-live':'polite'},recognitionStatus||'选图后可用当前模型预识别含义和标签，结果可修改；需要模型支持图片理解。')),
      error&&h('p',{className:'notice'},error),h('input',{'aria-label':'搜索表情',style:{margin:'14px 0'},placeholder:'按含义或标签搜索',value:query,onChange:e=>setQuery(e.target.value)}),
      editing&&h('section',{key:editing.id,ref:editor,className:'sticker-editor',role:'region','aria-label':'修改表情'},h('h3',null,'修改表情'),
        h('label',null,'替换图片（选填，最大 4 MB）',h('input',{'aria-label':'替换表情图片',
          type:'file',accept:'image/png,image/jpeg,image/gif,image/webp',disabled:busy,
          onChange:e=>setEditing({...editing,file:e.target.files?.[0]||null})
        })),
        h('label',null,'含义或适用场景'),h('textarea',{'aria-label':'修改表情含义',maxLength:240,value:editing.note,disabled:busy,onChange:e=>setEditing({...editing,note:e.target.value})}),
        h('label',null,'标签（逗号分隔）'),h('input',{'aria-label':'修改表情标签',value:editing.tags,disabled:busy,onChange:e=>setEditing({...editing,tags:e.target.value})}),
        h('div',{className:'row',style:{marginTop:12}},btn(busy?'保存中…':editing.file?'保存图片与定义':'保存定义',saveEdit,'primary',busy||!editing.note.trim()),btn('取消修改',()=>setEditing(null),'',busy))),
      previewRow&&h('div',{className:'sticker-large-preview'},h('img',{src:'data:'+preview.mediaType+';base64,'+preview.data,alt:previewRow.desc||'表情大图'}),btn('收起大图',()=>setPreview(null))),
      h('div',{className:'sticker-grid','aria-label':'表情宫格'},...visible.map(r=>h('article',{className:'sticker-tile',key:r.id},
        h(StickerThumbnail,{key:r.imageRevision,id:r.id,account,alt:r.desc,active:expanded}),h('strong',{className:'sticker-note',title:r.desc},r.desc),h('p',{className:'tiny sticker-tags',title:r.tags.join('、')},r.tags.join('、')||'暂无标签'),
        h('div',{className:'row'},btn('放大',()=>act(async()=>{const owner=account,image=await libraryApi('qq.stickers.image',{id:r.id});if(guard.current.live&&guard.current.account===owner)setPreview({id:r.id,imageRevision:r.imageRevision,...image});}),'',busy),
          btn('修改',()=>setEditing({id:r.id,note:r.desc,tags:r.tags.join('，')}),'',busy),
          btn('移除',()=>{if(window.confirm('从表情库移除这张图片？聊天档案中的原附件会保留。'))act(async()=>{await libraryApi('qq.stickers.delete',{id:r.id});setPreview(null);if(editing?.id===r.id)setEditing(null);await reload();});},'danger',busy))))),
      !rows.length&&h('p',{className:'sub'},'表情库还是空的。展开“添加表情”放入几张常用图片。'),rows.length>0&&!visible.length&&h('p',{className:'sub'},'没有匹配的表情，试试其他关键词。'));
  }
  const extensionCss=`
    .fy .sticker-library>summary{cursor:pointer;font-size:18px;line-height:1.8}.fy .sticker-library>summary .badge{margin:0 12px}.fy .sticker-library>summary .sub{font-weight:400}.fy .sticker-library[open]>summary{margin-bottom:14px}
    .fy .sticker-upload{border:1px dashed var(--line);padding:12px 16px;border-radius:10px;margin-top:14px}.fy .sticker-upload>summary{cursor:pointer;font-size:13px;color:var(--accent)}
    .fy .sticker-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:14px}.fy .sticker-tile{min-width:0;border:1px solid var(--line);border-radius:12px;overflow:hidden;padding:10px;background:var(--card)}.fy .sticker-thumb{aspect-ratio:1;width:100%;display:grid;place-items:center;border-radius:8px;background:var(--bg);overflow:hidden}.fy .sticker-thumb img{width:100%;height:100%;object-fit:contain}.fy .sticker-note{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;line-height:1.5;min-height:3em;margin-top:10px;font-size:13px;overflow-wrap:anywhere}.fy .sticker-tags{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-height:1.6em}.fy .sticker-tile .row{gap:5px;margin-top:10px}.fy .sticker-tile button{padding:5px 8px;font-size:12px}.fy .sticker-editor{padding:18px;background:var(--bg);border:1px solid var(--accent);border-radius:12px;margin-bottom:18px}.fy .sticker-editor h3{margin:0;font-size:15px}.fy .sticker-large-preview{display:flex;align-items:center;flex-direction:column;gap:12px;margin:16px 0}.fy .sticker-large-preview img{max-width:100%;max-height:420px;object-fit:contain}
    .fy .ext-field.multiline{grid-template-columns:1fr;gap:12px}.fy .ext-field.multiline textarea{min-height:180px;width:100%;line-height:1.7}.fy textarea:focus-visible{outline:2px solid var(--accent);outline-offset:3px}
    @media(max-width:480px){.fy .sticker-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:9px}.fy .sticker-tile{padding:7px}.fy .sticker-tile button{padding:4px 6px}}

    .fy .meme-library h2{margin:0}.fy .meme-search{margin:14px 0}.fy .meme-search input{flex:1;min-width:150px}.fy .meme-editor{padding:14px;margin:12px 0;border:1px solid var(--line);border-radius:10px;background:var(--bg)}.fy .meme-editor h3{margin:0}.fy .meme-text{white-space:pre-wrap}.fy .meme-library .line{overflow-wrap:anywhere}
    .fy .ext-layout{display:grid;grid-template-columns:176px minmax(0,1fr);gap:28px;align-items:start}
    .fy .ext-sidebar{position:sticky;top:16px}.fy .ext-sidebar button{display:flex;width:100%;justify-content:space-between;align-items:center;text-align:left;margin-bottom:5px;border-color:transparent;background:transparent;padding:10px 12px}.fy .ext-sidebar .selected{background:color-mix(in srgb,var(--accent) 12%,transparent);color:var(--accent)}
    .fy .ext-sidebar .sub{padding:10px 12px}.fy .ext-heading{display:flex;justify-content:space-between;align-items:center;gap:14px;margin-bottom:18px}.fy .ext-heading h2{font-size:23px;margin:0}.fy .ext-heading p{margin-top:4px}
    .fy .ext-toolbar{display:flex;justify-content:space-between;gap:14px;align-items:center;margin-bottom:20px;flex-wrap:wrap}.fy .ext-toolbar input{max-width:310px}.fy .ext-tabs{display:flex;gap:6px;flex-wrap:wrap}.fy .ext-tabs .selected{background:var(--accent);border-color:var(--accent);color:white}
    .fy .ext-cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(255px,1fr));gap:14px}.fy .ext-card{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:19px;display:flex;flex-direction:column;gap:12px;min-height:185px;transition:border-color .15s,box-shadow .15s}.fy .ext-card:hover{border-color:color-mix(in srgb,var(--accent) 55%,var(--line));box-shadow:0 4px 18px #00000008}.fy .ext-card.off{background:color-mix(in srgb,var(--card) 75%,var(--bg))}.fy .ext-title{display:flex;align-items:center;gap:11px;min-width:0}.fy .ext-icon{width:34px;height:34px;display:grid;place-items:center;border-radius:10px;background:color-mix(in srgb,var(--accent) 10%,transparent);color:var(--accent);font-size:18px;flex-shrink:0}.fy .ext-name{border:0;background:transparent;padding:0;font-weight:650;font-size:15px;text-align:left}.fy .ext-card p{font-size:13px;color:var(--muted);margin:0;flex:1}.fy .ext-card-foot{display:flex;justify-content:space-between;align-items:center;gap:8px}.fy .ext-state{font-size:12px;color:#258364;display:flex;align-items:center;gap:6px}.fy .ext-state:before{content:'';width:6px;height:6px;background:currentColor;border-radius:50%}.fy .ext-state.off{color:var(--muted)}.fy .ext-state.pending{color:#b17a20}.fy .ext-switch{width:35px;height:21px;padding:2px;border:0;border-radius:20px;background:var(--line);display:inline-flex;align-items:center;flex-shrink:0}.fy .ext-switch:after{content:'';width:17px;height:17px;border-radius:50%;background:#fff;box-shadow:0 1px 3px #0003;transition:transform .15s}.fy .ext-switch.on{background:var(--accent)}.fy .ext-switch.on:after{transform:translateX(14px)}
    .fy .ext-breadcrumb{display:flex;align-items:center;gap:9px;color:var(--muted);font-size:12px;margin-bottom:18px}.fy .ext-breadcrumb button{border:0;background:transparent;padding:0;color:var(--muted)}.fy .ext-detail{max-width:920px}.fy .ext-section{background:var(--card);border:1px solid var(--line);border-radius:13px;margin:0 0 16px;overflow:hidden}.fy .ext-section h3{font-size:14px;margin:0;padding:13px 20px;border-bottom:1px solid var(--line);background:color-mix(in srgb,var(--bg) 40%,var(--card))}.fy .ext-field{display:grid;grid-template-columns:minmax(0,1fr) minmax(160px,240px);gap:22px;align-items:center;padding:15px 20px;border-bottom:1px solid var(--line)}.fy .ext-field:last-child{border:0}.fy .ext-field label{font-size:13px;margin:0;color:var(--ink);font-weight:550}.fy .ext-field p{font-size:12px;color:var(--muted);margin:4px 0 0}.fy .ext-field .ext-switch{justify-self:end}.fy .ext-field input,.fy .ext-field select{padding:8px 10px}.fy .ext-help{font-size:12px;color:var(--muted);line-height:1.8;margin-bottom:18px}.fy .ext-savebar{position:sticky;bottom:0;display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:center;background:var(--card);border:1px solid var(--line);border-radius:12px;padding:13px 18px;box-shadow:0 -4px 20px #00000008;z-index:2}.fy .ext-savebar .sub{margin-right:auto}.fy .ext-actions{margin-top:22px}.fy button:focus-visible,.fy input:focus-visible,.fy select:focus-visible{outline:2px solid var(--accent);outline-offset:3px}
    @media(max-width:1000px){.fy .ext-layout{grid-template-columns:142px minmax(0,1fr);gap:18px}.fy .ext-cards{grid-template-columns:repeat(auto-fill,minmax(230px,1fr))}}
    @media(max-width:700px){.fy .ext-layout{display:block}.fy .ext-sidebar{position:static;display:flex;gap:5px;overflow:auto;margin-bottom:20px;padding-bottom:4px}.fy .ext-sidebar .sub{display:none}.fy .ext-sidebar button{width:auto;white-space:nowrap;gap:8px;margin:0}.fy .ext-heading{align-items:flex-start}.fy .ext-cards{grid-template-columns:1fr}.fy .ext-field{grid-template-columns:minmax(0,1fr) minmax(120px,42%);gap:12px;padding:14px}.fy .ext-toolbar input{max-width:none}.fy .ext-savebar{padding:12px}.fy .ext-savebar .sub{width:100%}}
  `;
  function BilibiliLogin({enabled}){
    const [status,setStatus]=useState(null),[login,setLogin]=useState(null),[phase,setPhase]=useState('waiting'),[busy,setBusy]=useState(false),[error,setError]=useState('');
    useEffect(()=>{let active=true;api('bili.status').then(s=>{if(active)setStatus(s);}).catch(e=>{if(active)setError(e.message);});return()=>{active=false;};},[]);
    useEffect(()=>{
      if(!login||!enabled)return;
      let active=true,timer;
      const check=async()=>{
        try{
          const next=await api('bili.poll',{ticket:login.ticket});if(!active)return;
          setPhase(next.phase);setError('');
          if(next.phase==='connected'){setStatus(next);setLogin(null);}
          else if(next.phase==='expired'){setLogin(null);setError('二维码已过期，请重新生成。');}
          else timer=setTimeout(check,2300);
        }catch(e){if(active){setError(e.message);setLogin(null);}}
      };
      timer=setTimeout(check,1600);return()=>{active=false;clearTimeout(timer);};
    },[login,enabled]);
    const run=async(method,apply)=>{setBusy(true);setError('');try{apply(await api(method));}catch(e){setError(e.message);}finally{setBusy(false);}};
    return h('section',{className:'ext-section'},h('h3',null,'B 站账号'),h('p',null,status?.saved?'已绑定 '+(status.account?.name||'B 站账号')+' · UID '+status.account?.uid:'未绑定账号'),
      h('p',{className:'sub'},'请用 B 站 App 登录你给鱼缸准备的账号，再扫这里的二维码。'),
      error&&h('p',{role:'alert',className:'notice'},error),status?.error&&h('p',{className:'sub'},status.error),
      enabled&&login&&h('div',null,h('img',{src:login.image,alt:'B 站扫码登录二维码',style:{display:'block',maxWidth:'100%',width:240,height:'auto'}}),h('p',{role:'status'},phase==='scanned'?'已扫码，请在 B 站 App 内确认。':'等待扫码…')),
      h('div',{className:'row'},btn(login?'换一张二维码':status?.saved?'换账号':'扫码绑定',()=>run('bili.login',q=>{setPhase('waiting');setLogin(q);}), 'primary',busy||!enabled),
        status?.saved&&btn('检查登录',()=>run('bili.verify',s=>{setStatus(s);setPhase('verified');}),'',busy),
        (status?.saved||login)&&btn('解除绑定',()=>{if(!status?.saved||window.confirm('解除鱼缸与此 B 站账号的绑定？'))run('bili.logout',s=>{setLogin(null);setStatus(s);setPhase('waiting');});},'danger',busy)),
      phase==='verified'&&!login&&h('p',{role:'status',className:'sub'},'B 站登录有效。'));
  }
  function LocalMemeLibrary(){
    const [query,setQuery]=useState(''),[page,setPage]=useState(null),[draft,setDraft]=useState(null);
    const [busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
    const pending=useRef(false);
    const load=async(query='',offset=0)=>setPage({...await api('meme.list',{query,offset}),query});
    const run=async action=>{
      if(pending.current)return;
      pending.current=true;
      setBusy(true);
      setError('');
      setNotice('');
      try{await action();}
      catch(e){setError(e.message);}
      finally{pending.current=false;setBusy(false);}
    };
    useEffect(()=>{run(()=>load());},[]);

    const edit=row=>setDraft({id:row?.id,term:row?.term||'',aliases:(row?.aliases||[]).join('，'),meaning:row?.meaning||'',usage:row?.usage||''});
    const field=(name,label,{required=false,maxLength,multiline=false,placeholder}={})=>h('label',null,label,
      h(multiline?'textarea':'input',{'aria-label':label,value:draft[name],required,maxLength,placeholder,disabled:busy,
        onChange:e=>{const value=e.target.value;setDraft(current=>({...current,[name]:value}));}}));
    const save=e=>{
      e.preventDefault();
      return run(async()=>{
        const {term}=await api('meme.save',{...draft,aliases:draft.aliases.split(/[,，、\n]+/).map(x=>x.trim()).filter(Boolean)});
        setDraft(null);
        setQuery(term);
        setNotice('词条已保存。');
        await load(term);
      });
    };
    const remove=row=>{
      if(!window.confirm('删除词条「'+row.term+'」？'))return;
      return run(async()=>{
        await api('meme.delete',{id:row.id});
        setNotice('词条已删除。');
        await load(page.query,page.offset);
      });
    };

    return h('section',{className:'card meme-library'},
      h('div',{className:'row between'},h('h2',null,'本地梗库'),btn('新增词条',()=>edit(),'primary',busy||!!draft)),
      h('form',{className:'row meme-search',onSubmit:e=>{e.preventDefault();return run(()=>load(query.trim()));}},
        h('input',{'aria-label':'梗库关键词',placeholder:'搜索名称、别名或含义',value:query,disabled:busy,onChange:e=>setQuery(e.target.value)}),
        h('button',{type:'submit',disabled:busy},'搜索'),
        query&&btn('查看全部',()=>{setQuery('');return run(()=>load());},'',busy)),
      error&&h('p',{className:'notice',role:'alert'},error),
      notice&&h('p',{className:'notice success',role:'status'},notice),
      draft&&h('form',{className:'meme-editor',onSubmit:save},
        h('h3',null,draft.id?'编辑词条':'新增词条'),
        h('div',{className:'formgrid'},field('term','梗名称',{required:true,maxLength:80}),field('aliases','别名',{placeholder:'多个别名用逗号分隔'})),
        field('meaning','含义',{required:true,maxLength:600,multiline:true}),
        field('usage','用法',{maxLength:600,multiline:true}),
        h('div',{className:'row'},h('button',{className:'primary',type:'submit',disabled:busy||!draft.term.trim()||!draft.meaning.trim()},'保存词条'),btn('取消',()=>setDraft(null),'',busy))),
      !page&&busy&&h('p',{role:'status',className:'sub'},'正在加载梗库…'),
      page&&h('p',{className:'sub'},page.total?'共 '+page.total+' 条，显示第 '+(page.offset+1)+'–'+(page.offset+page.items.length)+' 条':page.query?'未找到匹配的词条。':'梗库暂无词条。'),
      page&&page.items.map(row=>h('div',{key:row.id,className:'line'},
        h('strong',null,row.term),
        row.aliases?.length>0&&h('p',{className:'sub'},'别名 · '+row.aliases.join('、')),
        h('p',{className:'meme-text'},row.meaning),
        row.usage&&h('p',{className:'meme-text'},'用法 · '+row.usage),
        h('div',{className:'row between'},h('span',{className:'tiny'},row.source),
          h('div',{className:'row'},btn('编辑词条',()=>edit(row),'',busy||!!draft),btn('删除词条',()=>remove(row),'danger',busy||!!draft))))),
      page&&(page.previousOffset!=null||page.nextOffset!=null)&&h('div',{className:'row'},
        btn('上一页',()=>run(()=>load(page.query,page.previousOffset)),'',busy||page.previousOffset==null),
        btn('下一页',()=>run(()=>load(page.query,page.nextOffset)),'',busy||page.nextOffset==null)));
  }
  function EnhancementsPanel({value,act,setNotice,choose,openTab,account}){
    const catalog=value.catalog||[];
    const [selected,setSelected]=useState(''),[category,setCategory]=useState('全部'),[filter,setFilter]=useState('all'),[search,setSearch]=useState(''),[drafts,setDrafts]=useState({}),[saved,setSaved]=useState(value.config),[saving,setSaving]=useState(false),[query,setQuery]=useState(''),[results,setResults]=useState(null),[zone,setZone]=useState(null);
    useEffect(()=>{setSaved(value.config);},[value.config]);
    const extension=catalog.find(x=>x.id===selected),patch=drafts[selected]||{},dirty=Object.keys(patch).length>0,draft={...saved,...patch,asrKey:patch.asrKey||''};
    const icons={'聊天':'◌','表情':'☺','媒体':'▧','记忆':'◈','效率':'↘','工具':'⌘','社交':'◎'};
    const change=(key,val)=>setDrafts(all=>({...all,[selected]:{...all[selected],[key]:val}}));
    const discard=id=>setDrafts(all=>{const next={...all};delete next[id];return next;});
    const submit=(item,changes)=>act(async()=>{setSaving(true);try{const result=await api('extension.save',{id:item.id,patch:changes});setSaved(result.config);if(item.id===selected)discard(item.id);setNotice(item.name+'设置已保存。');}finally{setSaving(false);}});
    const toggle=(item,checked)=>submit(item,{[item.key]:checked});
    const switchButton=(label,checked,onClick)=>h('button',{type:'button',role:'switch','aria-label':label,'aria-checked':checked,className:'ext-switch'+(checked?' on':''),onClick,disabled:saving});
    const state=item=>!saved[item.key]?['off','已关闭']:item.id==='video-hearing'&&!(saved.asrUrl&&saved.asrModel)?['pending','需配置服务']:['','已启用'];
    const enabled=catalog.filter(x=>saved[x.key]).length;
    const sidebar=h('aside',{className:'ext-sidebar','aria-label':'扩展分类'},h('div',{className:'sub'},'扩展功能'),...['全部',...new Set(catalog.map(x=>x.category))].map(cat=>h('button',{key:cat,type:'button',className:category===cat?'selected':'','aria-current':category===cat?'page':undefined,disabled:saving,onClick:()=>{setCategory(cat);setSelected('');}},h('span',null,cat==='全部'?'所有扩展':cat),h('span',{className:'tiny'},cat==='全部'?catalog.length:catalog.filter(x=>x.category===cat).length))));
    const field=f=>{
      const label=h('div',null,h('label',{htmlFor:'ext-'+f.key},f.label),f.help&&h('p',{id:'help-'+f.key},f.help));
      const props={id:'ext-'+f.key,'aria-label':f.label,'aria-describedby':f.help?'help-'+f.key:undefined,disabled:saving};
      const control=f.type==='boolean'?h('button',{...props,type:'button',role:'switch','aria-checked':!!draft[f.key],className:'ext-switch'+(draft[f.key]?' on':''),onClick:()=>change(f.key,!draft[f.key])}):f.options?h('select',{...props,value:draft[f.key],onChange:e=>change(f.key,e.target.value)},...f.options.map(o=>h('option',{key:o.value,value:o.value},o.label))):f.multiline?h('textarea',{...props,value:draft[f.key]??'',maxLength:f.maxLength,onChange:e=>change(f.key,e.target.value)}):h('input',{...props,type:f.secret?'password':f.type==='number'?'number':'text',value:draft[f.key]??'',min:f.min,max:f.max,step:f.step,autoComplete:f.secret?'new-password':undefined,placeholder:f.secret?(saved.asrKeySet?'已设置 · 留空保留':'未设置'):undefined,onChange:e=>change(f.key,f.type==='number'?(e.target.value===''?'':Number(e.target.value)):e.target.value)});
      return h('div',{className:'ext-field'+(f.multiline?' multiline':''),key:f.key},label,control);
    };
    const actions=()=>{
      if(selected==='private-chat-archive')return h('div',{className:'card'},h('h2',null,'查找以前的私聊'),h('p',{className:'sub'},'使用已保存的检索设置。'),h('input',{'aria-label':'私聊关键词',placeholder:'关键词；留空看最近消息',value:query,onChange:e=>setQuery(e.target.value)}),btn('查询',()=>act(async()=>setResults(await api('archive.search',{query}))),'',!saved.privateArchive),results&&h('section',null,h('p',null,'匹配 '+results.total+' 条'),...results.items.map((r,i)=>h('div',{className:'line',key:i},h('div',{className:'tiny'},fmt(r.time)+' · '+(r.role==='user'?'主人':'肥鱼')),h('p',{style:{whiteSpace:'pre-wrap'}},r.text),r.context?.length>0&&h('details',null,h('summary',{className:'sub'},'前后文'),...r.context.map(m=>h('p',{key:m.messageId,className:'sub'},(m.role==='user'?'主人：':'肥鱼：')+m.text))),btn('打开会话',()=>choose(r.sessionId,false)))),results?.nextOffset!=null&&btn('下一页',()=>act(async()=>setResults(await api('archive.search',{query,offset:results.nextOffset}))))));
      if(selected==='qzone-sweeper')return h('div',{className:'card'},h('h2',null,'读取空间'),btn('读取白名单空间',()=>act(async()=>setZone(await api('qzone.scan'))),'',!saved.qzoneEnabled),h('p',{className:'sub'},value.status?.qzone?'上次读取：'+fmt(value.status.qzone.time):'尚未读取'),zone&&h('div',null,...zone.errors.map((e,i)=>h('p',{className:'notice',key:'e'+i},e.targetUin+'：'+e.error)),...zone.posts.map((p,i)=>h('div',{className:'line',key:i},p.targetUin+' · '+fmt(p.time),h('p',null,p.content))),!zone.posts.length&&h('p',{className:'sub'},'没有符合范围的动态。')));
      if(selected==='trendy-memes')return h(LocalMemeLibrary);
      if(selected==='sticker-steal'||selected==='reply-meme')return h(QQStickerLibrary,{act,setNotice,account});
      return null;
    };
    let main;
    if(extension){
      const groups=[...new Set(extension.fields.map(f=>f.section))];
      main=h('section',{className:'ext-detail'},h('div',{className:'ext-breadcrumb'},btn('所有扩展',()=>setSelected('')),h('span',null,'/'),h('span',null,extension.name)),h('div',{className:'ext-heading'},h('div',null,h('h2',null,extension.name),h('p',{className:'sub'},extension.description)),h('span',{className:'badge'},extension.category)),
        extension.notes.length>0&&h('div',{className:'ext-help'},...extension.notes.map((note,i)=>h('p',{key:i},note)),['mem-layered','private-chat-archive'].includes(selected)&&btn('打开全局设置',()=>openTab('settings'))),
        selected==='bilibili-bridge'&&h(BilibiliLogin,{enabled:!!saved.biliBridge}),
        ...groups.map(group=>h('section',{className:'ext-section',key:group},h('h3',null,group),...extension.fields.filter(f=>f.section===group).map(field),group==='服务'&&selected==='video-hearing'&&h('div',{className:'ext-field'},h('div',null,h('label',{htmlFor:'ext-clearAsrKey'},'清除已保存密钥'),h('p',null,'保存此页时删除现有密钥。')),h('input',{id:'ext-clearAsrKey',type:'checkbox',style:{width:18,justifySelf:'end'},checked:!!patch.clearAsrKey,disabled:saving,onChange:e=>change('clearAsrKey',e.target.checked)})))),
        h('div',{className:'ext-savebar'},h('span',{className:'sub',role:'status'},dirty?'有未保存的修改':'设置已同步'),btn('恢复本项默认',()=>setDrafts(all=>({...all,[selected]:Object.fromEntries(extension.fields.filter(f=>!f.secret).map(f=>[f.key,f.default]))})),'',saving),btn('放弃修改',()=>discard(selected),'',saving||!dirty),btn(saving?'保存中…':'保存本项设置',()=>submit(extension,patch),'primary',saving||!dirty)),h('div',{className:'ext-actions'},actions()));
    }else{
      const rows=catalog.filter(x=>(category==='全部'||x.category===category)&&(filter==='all'||(filter==='enabled')===!!saved[x.key])&&(!search||(x.name+' '+x.id+' '+x.description+' '+x.fields.map(f=>f.label).join(' ')).toLowerCase().includes(search.toLowerCase())));
      main=h('section',null,h('div',{className:'ext-heading'},h('div',null,h('h2',null,category==='全部'?'扩展管理':category+'扩展'),h('p',{className:'sub'},'独立调整每一项，让鱼缸更合你的习惯。')),h('span',{className:'badge'},enabled+' / '+catalog.length+' 已启用')),h('div',{className:'ext-toolbar'},h('div',{className:'ext-tabs',role:'group','aria-label':'启用状态'},...[['all','全部 '+catalog.length],['enabled','已启用 '+enabled],['disabled','已关闭 '+(catalog.length-enabled)]].map(([key,label])=>btn(label,()=>setFilter(key),filter===key?'selected':''))),h('input',{type:'search','aria-label':'搜索扩展或设置项',placeholder:'搜索扩展或设置项…',value:search,onChange:e=>setSearch(e.target.value)})),
        h('div',{className:'ext-cards'},...rows.map(item=>{const [className,label]=state(item),open=()=>{setSelected(item.id);setQuery('');setResults(null);};return h('article',{className:'ext-card'+(!saved[item.key]?' off':''),key:item.id},h('div',{className:'row between'},h('div',{className:'ext-title'},h('span',{className:'ext-icon','aria-hidden':true},icons[item.category]||'◈'),h('button',{className:'ext-name',type:'button',onClick:open},item.name)),switchButton(item.name+'开关',!!saved[item.key],()=>toggle(item,!saved[item.key]))),h('p',null,item.description),h('div',{className:'tiny'},item.id),h('div',{className:'ext-card-foot'},h('span',{className:'ext-state '+className},label+(Object.keys(drafts[item.id]||{}).length?' · 有修改':'')),h('button',{type:'button','aria-label':'设置'+item.name,onClick:open},'⚙ 设置')));})),!rows.length&&h('div',{className:'card empty'},'没有匹配的扩展，试试其他关键词或分类。'));
    }
    return h('div',{className:'ext-layout'},sidebar,main);
  }

  function Panel(){
    const [data,setData]=useState(null),[tab,setTab]=useState('chat'),[error,setError]=useState(''),[notice,setNotice]=useState(''),[session,setSession]=useState(null),[selected,setSelected]=useState(null),[draft,setDraft]=useState(''),[sending,setSending]=useState(false),[chatImage,setChatImage]=useState(null),[editor,setEditor]=useState(null),[query,setQuery]=useState('');
    const selectedRef=useRef(null),messagesRef=useRef(null),followRef=useRef(true);selectedRef.current=selected;
    const refresh=async()=>{const d=await api('snapshot');setData(d);if((!selectedRef.current||followRef.current)&&d.currentId&&d.currentId!==selectedRef.current){selectedRef.current=d.currentId;setSelected(d.currentId);}if(selectedRef.current){try{setSession(await api('session',{id:selectedRef.current}));}catch{setSession(null);setSelected(null);}}};
    useEffect(()=>{let alive=true;const poll=async()=>{try{if(alive)await refresh();}catch(e){if(alive)setError(e.message);}};poll();const t=setInterval(poll,1800);return()=>{alive=false;clearInterval(t);};},[]);
    useEffect(()=>{if(messagesRef.current)messagesRef.current.scrollTop=messagesRef.current.scrollHeight;},[session?.messages?.length,data?.jobs?.find(j=>j.id===selected)?.partial]);
    const act=async(fn)=>{setError('');setNotice('');try{const result=await fn();await refresh();return result;}catch(e){setError(e.message);}};
    const choose=async(id,resume)=>{await act(async()=>{if(resume)await api('resume',{id});const s=await api('session',{id});followRef.current=!!resume||id===data?.currentId;selectedRef.current=s.id;setSelected(s.id);setSession(s);setChatImage(null);setTab('chat');});};
    const deleteSession=()=>{if(!session)return;if(!window.confirm('删除这个会话及聊天记录？此操作不可撤销。已保存的记忆、身份和任务保留；尚未提炼为记忆的内容将丢失。'+(session.protected?'此会话已受保护，确认后仍会删除。':'')))return;act(async()=>{await api('session.delete',{id:session.id});followRef.current=true;selectedRef.current=null;setSelected(null);setSession(null);setNotice('会话已删除，已保存的记忆和任务保留。');});};
    const send=async()=>{if((!draft.trim()&&!chatImage)||sending)return;setSending(true);const saved=draft;const picture=chatImage;setDraft('');const r=await act(async()=>{const r=await api('chat',{text:saved,image:picture?await readImage(picture):undefined,sessionId:selected,requestId:crypto.randomUUID?.()||Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('')});followRef.current=true;selectedRef.current=r.sessionId;setSelected(r.sessionId);setSession(await api('session',{id:r.sessionId}));return r;});if(!r)setDraft(saved);else setChatImage(null);setSending(false);};
    if(!data)return h('div',{className:'fy'},h('style',null,css+extensionCss),h('div',{className:'empty'},error||'正在连接鱼缸…',error&&btn('重试',()=>act(refresh))));
    const job=data.jobs.find(j=>j.id===selected),busy=!!job||session?.busy;
    const filtered=data.memories.filter(m=>JSON.stringify([m.detail,m.summary,m.impression,m.key]).toLowerCase().includes(query.toLowerCase()));
    let body;
    if(tab==='settings')body=h(React.Fragment,null,h(PortraitSettings,{portrait:data.portrait,prompt:data.settings.portraitPrompt,defaultPrompt:data.defaultPortraitPrompt,act,setNotice}),h(Settings,{key:'settings',settings:data.settings,onSave:d=>act(async()=>{const {portraitPrompt,...generalSettings}=d;await api('settings',generalSettings);setNotice('设置已保存，后续请求使用新设置。');})}));
    if(tab==='dsh')body=h(DshAccess,{snapshot:data,act,setNotice});
    if(tab==='extensions')body=h(EnhancementsPanel,{value:data.enhancements,act,setNotice,choose,openTab:setTab,account:(data.qq?.selfId||'')+':'+(data.qq?.ownerId||'')});
    if(tab==='chat')body=h('div',{className:'chat'},
      h('aside',null,h('div',{className:'row between',style:{marginBottom:14}},h('strong',null,'会话'),btn('开始新的当下',()=>act(async()=>{const s=await api('new');followRef.current=true;selectedRef.current=s.id;setSelected(s.id);setSession(s);}))),h('div',{className:'sessions'},data.sessions.map(s=>h('button',{key:s.id,className:'session '+(selected===s.id?'active':''),onClick:()=>choose(s.id,false)},h('div',null,s.title),h('div',{className:'tiny'},(s.channels?.length?s.channels:[s.channel]).map(channelLabel).filter((x,i,a)=>x&&a.indexOf(x)===i).join('、')+' · '+(s.status==='archived'?'已归档':'当下'),' · ',s.messageCount,' 条',s.protected?' · 已保护':''))),!data.sessions.length&&h('div',{className:'sub'},'任意通道的第一句话会开始新的当下。'))),
      h('div',{className:'card'},h('div',{className:'row between'},h('h2',{title:session?.title,style:{maxWidth:'75%',whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis'}},session?.title||'和肥鱼聊聊'),h('div',{className:'row'},h('span',{className:'badge'},session?.status==='archived'?'正在查看档案':busy?(job?.phase||'正在回复'):'随时可以开始'),session&&btn('删除会话',deleteSession,'danger',busy||data.maintenanceRunning))),
        h('div',{className:'messages',ref:messagesRef},!(session?.messages.length)&&h('div',{className:'empty'},h('div',{style:{fontSize:34}},'◉'),h('p',null,'你好，我是 '+data.settings.name+'。'),h('p',{className:'sub'},'现在可以聊天、记住重要的事、保留未完成的任务。')),
          session?.messages.map(m=>h('div',{key:m.id,className:'bubble '+m.role},h('div',{className:'who'},whoLine(m,data.settings,session.channel)),h(MessageBody,{message:m}),!m.routed&&spokenLines(m))),job?.partial&&h('div',{className:'bubble'},h('div',{className:'who'},data.settings.name+' · 正在回复'),job.partial)),
        session?.error&&h('div',{className:'notice'},session.error),
        session?.status==='archived'?h('div',{className:'composer'},h('p',{className:'sub'},'这是旧会话档案。恢复后它会成为所有通道共用的当下会话，现在进行中的会话会归档。'),h('div',{className:'row'},data.currentId&&btn('回到当下',()=>choose(data.currentId,false),'primary'),btn('恢复并续聊',()=>choose(session.id,true),'primary'),btn(session.protected?'取消保护':'保护此档案',()=>act(()=>api('protect',{id:session.id,protected:!session.protected}))))):h('div',{className:'composer'},h('textarea',{value:draft,placeholder:'说点什么… Enter 发送，Shift+Enter 换行',onChange:e=>setDraft(e.target.value),onKeyDown:e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();send();}}}),h('div',{className:'row'},h('label',null,'发送图片',h('input',{type:'file',accept:'image/png,image/jpeg,image/webp,image/gif',disabled:busy||sending,onChange:e=>{const f=e.target.files?.[0];e.target.value='';if(f){if(f.size>4*1024*1024)setError('图片不能超过 4 MB');else{setError('');setChatImage(f);}}}})),chatImage&&h('span',null,chatImage.name),chatImage&&btn('移除图片',()=>setChatImage(null),'',sending)),h('div',{className:'row between',style:{marginTop:10}},h('span',{className:'tiny'},'与 QQ、音箱共用当下会话；在这里说，默认在这里回 · '+data.settings.idleMinutes+' 分钟空闲后归档'),h('div',{className:'row'},session&&btn('结束当下',()=>act(()=>api('archive',{id:session.id})),'',busy),busy?btn('停止',()=>act(()=>api('cancel',{id:selected}))):btn('发送',send,'primary',sending||(!draft.trim()&&!chatImage)))))));
    if(tab==='now')body=h(NowPanel,{data,act,setNotice,openTab:setTab});
    if(tab==='memory')body=h('div',null,h('div',{className:'row between',style:{marginBottom:16}},h('h2',null,'留住有价值的过去'),btn('添加记忆',()=>setEditor({kind:'memory'}),'primary')),editor?.kind==='memory'&&h(MemoryEditor,{key:editor.item?.id||'new-memory',item:editor.item,onClose:()=>setEditor(null),onSave:d=>act(async()=>{await api('memory.save',d);setEditor(null);})}),h('input',{placeholder:'搜索当前保存的记忆',value:query,onChange:e=>setQuery(e.target.value),style:{marginBottom:16}}),!filtered.length&&h('div',{className:'card empty'},'还没有匹配的记忆。普通闲聊可以不留下长期记录。'),...filtered.map(m=>h('div',{className:'card',key:m.id},h('div',{className:'row between'},h('div',{className:'row'},h('span',{className:'badge'},categories[m.category]),h('span',{className:'badge'},stages[m.stage]),m.pinned&&h('span',{className:'badge'},'置顶保留')),h('span',{className:'tiny'},'重要程度 '+m.importance+' / 5')),h('div',{className:'memorybody'},m.detail||m.summary||m.impression),h('p',{className:'tiny'},m.source,' · 最近确认 ',fmt(m.confirmed),' · 独立证据 ',m.confirmations,m.changed?' · 已更新旧事实':''),h('div',{className:'row'},btn(m.pinned?'取消置顶':'置顶',()=>act(()=>api('memory.pin',{id:m.id,pinned:!m.pinned}))),btn('纠正',()=>setEditor({kind:'memory',item:m})),btn('删除',()=>{if(window.confirm('删除这条长期记忆？独立保存的聊天档案仍按档案规则保留。'))act(()=>api('memory.delete',{id:m.id}));},'danger')))));

    if(tab==='qq'){const q=data.qq||{},labels={buffering:'等待说完（聚批中）',queued:'整批排队中',processing:'生成回复',sending:'正在发送',sent:'已取得 QQ 回执',failed:'处理失败',partial:'部分已发送',delivery_unknown:'发送结果未确认',interrupted:'已中断',rejected:'未接收',ignored:'戳一戳已跳过',routed:'已改在别的通道回复'};
      body=h('div',null,h(OfficialQQSettings,{snapshot:data.officialQQ,act,setNotice}),h('div',{className:'card'},h('div',{className:'row between'},h('h2',null,'OneBot · QQ 主人私聊'),h('span',{className:'badge'},q.phase||'未配置')),h('p',null,'机器人：'+(q.selfId||'未配置')+' · 主人：'+(q.ownerId||'未配置')),h('p',{className:'sub'},q.policy||'仅主人好友私聊'),h('p',{className:'sub'},'QQ 是大脑的一个连接器，和桌面、音箱共用当下会话、身份、记忆和任务；聚批、气泡和表情只属于 QQ。接收文字、图片、表情、语音、视频、文件、引用、转发及其他消息段；仅主人好友私聊。附件下载或识别失败会保留类型及原因。'),h('p',null,q.bufferCount?'聚批中：'+q.bufferCount+' 条 · 预计 '+fmt(q.flushAt)+' 后交给肥鱼':'等待主人消息 · 聚批间隔 '+(q.config?.debounceSeconds??5)+' 秒'),q.imageModel&&h('p',{className:'sub'},q.imageModel),btn('检查看图能力',()=>act(async()=>{const r=await api('qq.capabilities');setNotice(r.imageModel);})),h('p',null,'最近收到：'+fmt(q.lastReceived)),h('p',null,'最近发送：'+fmt(q.lastSent)),q.lastError&&h('div',{className:'notice'},q.lastError),btn(q.enabled?'停用 QQ 桥':'启用 QQ 桥',()=>act(()=>api('qq.enabled',{enabled:!q.enabled})),q.enabled?'':'primary',!q.selfId)),h(QQSettings,{config:q.config||{},act,setNotice}),h(QQPromptSettings,{qq:q,act,setNotice}),h(QQStickerLibrary,{key:(q.selfId||'')+':'+(q.ownerId||''),act,setNotice,account:(q.selfId||'')+':'+(q.ownerId||'')}),h('div',{className:'card'},h('h2',null,'最近消息处理'),...(q.recent||[]).slice().reverse().map((r,i)=>h('div',{className:'line',key:i},h('span',{className:'badge'},labels[r.status]||r.status),' ',fmt(r.receivedAt),r.types?.length>0&&h('p',{className:'tiny'},'类型：'+r.types.join('、')+' · 本批 '+(r.messageCount||1)+' 条'),r.messageIds?.length>0&&h('p',{className:'tiny'},'QQ 回执：'+r.messageIds.join('、')),r.error&&h('p',{className:'sub'},r.error))),!(q.recent?.length)&&h('p',{className:'sub'},'等待主人发来第一条私聊消息。')),h('div',{className:'card'},h('h2',null,'附件与组合消息发送'),...(q.outgoing||[]).slice().reverse().map(r=>h('div',{className:'line',key:r.id},h('span',{className:'badge'},labels[r.status]||r.status),' ',fmt(r.time),h('p',{className:'tiny'},r.types.map(t=>mediaLabels[t]||t).join('、')),h('p',{className:'tiny'},'回执：'+[...(r.messageIds||[]),...(r.fileIds||[])].join('、')),r.error&&h('p',{className:'sub'},r.error))),!q.outgoing?.length&&h('p',{className:'sub'},'尚无附件或组合消息发送记录。')),h('p',{className:'sub'},'DSH 运行期间自动连接和重连。关闭 DSH 后不再回复；未确认的发送不会自动重试。'));
    }
    if(tab==='tasks')body=h('div',null,h('div',{className:'row between',style:{marginBottom:16}},h('h2',null,'跨会话继续的事情'),btn('添加任务',()=>setEditor({kind:'task'}),'primary')),editor?.kind==='task'&&h(TaskEditor,{key:editor.item?.id||'new-task',item:editor.item,onClose:()=>setEditor(null),onSave:d=>act(async()=>{await api('task.save',d);setEditor(null);})}),!data.tasks.length&&h('div',{className:'card empty'},'没有持续任务。可以在这里添加，也可以在聊天里让肥鱼记下待办。'),...data.tasks.map(t=>h('div',{className:'card',key:t.id},h('div',{className:'row between'},h('strong',null,t.title),h('span',{className:'badge'},statuses[t.status])),h('p',{className:'memorybody'},t.note),dueLine(t),h('p',{className:'tiny'},'最近更新 '+fmt(t.updated),t.evidence?' · 完成依据：'+t.evidence:''),btn('更新状态',()=>setEditor({kind:'task',item:t})))));
    return h('div',{className:'fy'},h('style',null,css+extensionCss),h('header',{className:'head'},h('div',null,h('div',{className:'sub'},'一个 HOME · 同一个我'),h('h1',null,'鱼缸'),h('p',{className:'sub'},'F.I.S.H. T.A.N.K.'),h('p',{className:'sub'},data.settings.name+' / '+data.settings.nicknames)),h('div',{style:{textAlign:'right'}},h('span',{className:'badge'},'核心已连接'),h('p',{className:'tiny'},data.modelSelection.provider+' / '+data.modelSelection.model))),h('nav',{className:'nav'},...Object.entries({chat:'聊天',now:'当下 NOW',memory:'记忆',tasks:'持续任务',qq:'QQ 桥',extensions:'扩展功能',dsh:'DSH 插件',settings:'设置'}).map(([k,label])=>btn(label,()=>{setTab(k);setEditor(null);setError('');setNotice('');},tab===k?'selected':''))),h('main',{className:'body'},error&&h('div',{className:'notice',role:'alert'},error),notice&&h('div',{className:'notice success'},notice),data.dsh?.pending?.length>0&&tab!=='dsh'&&h('div',{className:'notice row'},h('span',null,'肥鱼正在等待工具操作确认（'+data.dsh.pending.length+' 项）'),btn('查看并处理',()=>setTab('dsh'))),data.overMemoryLimit&&h('div',{className:'notice'},'置顶记忆超出数量预算；置顶项目不会被自动删除。'),body,h('div',{className:'tiny',style:{marginTop:24,overflowWrap:'anywhere'}},'HOME · '+data.home)));
  }
  return {inject:['slots','layout'],apply(ctx){
    ctx.slots.inject('sidebar.panellist',()=>ctx.slots.register({name:'sidebar.panellist',id:'feiyu-home',order:6,label:'鱼缸'},()=>h('span',{style:{fontSize:20}},'◉')));
    ctx.slots.inject('main',()=>ctx.slots.register({name:'main',key:'feiyu-home'},()=>h(Panel)));
  }};
}});
