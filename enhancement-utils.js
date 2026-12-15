// Fish Tank adaptations: pure, bounded algorithms; no QQA runtime patches.
export function termsOf(value) {
  const words=String(value||'').normalize('NFKC').toLowerCase().match(/[a-z0-9_]+|[\u3400-\u9fff]+/g)||[];
  return words.flatMap(w=>/^[\u3400-\u9fff]+$/.test(w)?w.length===1?[w]:Array.from(w).slice(0,-1).map((c,i)=>c+w[i+1]):[w]);
}
export function rankMemories(rows,query,now,c={}) {
  const q=[...new Set(termsOf(query))],docs=rows.map(m=>({...m,body:m.detail||m.summary||m.impression||''}));
  const tokens=docs.map(m=>termsOf(m.body+' '+m.key)),avg=tokens.reduce((n,t)=>n+t.length,0)/Math.max(1,docs.length)||1;
  const df=new Map(q.map(t=>[t,tokens.filter(d=>d.includes(t)).length]));
  const ranked=docs.map((m,i)=>{
    let score=0,hits=0;
    for(const t of q){const f=tokens[i].filter(x=>x===t).length;if(!f)continue;hits++;score+=Math.log(1+(docs.length-df.get(t)+.5)/(df.get(t)+.5))*f*2.2/(f+1.2*(.25+.75*tokens[i].length/avg));}
    const importance=Number(m.importance)||1,age=Math.max(0,now-m.confirmed)/86400000;
    return {...m,score:(q.length?score*(c.memoryHitWeight??10):1)+importance*(c.memoryImportanceWeight??.2)+Math.log2((m.confirmations||1)+1)*(c.memoryEvidenceWeight??.2)+(c.memoryRecencyWeight??1)*Math.pow(.5,age/(c.memoryHalfLifeDays??45)),hits};
  }).filter(m=>!q.length||m.hits>0&&m.hits/q.length>=(c.memoryMinRelevance??0));
  const selected=[],strength=c.memoryDiversity??.3,sets=new Map(ranked.map(m=>[m,new Set(termsOf(m.body))])),penalties=new Map();
  while(ranked.length&&selected.length<(c.memoryRankLimit??30)){
    ranked.sort((a,b)=>b.score*(1-strength*(penalties.get(b)||0))-a.score*(1-strength*(penalties.get(a)||0)));
    const chosen=ranked.shift();selected.push(chosen);const other=sets.get(chosen);
    for(const m of ranked){const tokens=sets.get(m),hits=[...tokens].filter(x=>other.has(x)).length,similarity=hits/Math.max(1,tokens.size+other.size-hits);penalties.set(m,Math.max(penalties.get(m)||0,similarity));}
  }
  return selected;
}
export function budgetResult(value,max=12000) {
  const serialized=JSON.stringify(value)??'null';if(serialized.length<=max)return serialized;
  const receipt={};for(const key of ['isError','error','status','receipt','messageIds','fileIds','operationId','id','nextOffset','total','truncated'])if(value?.[key]!==undefined)receipt[key]=value[key];
  const envelope={...receipt,truncated:true,originalChars:serialized.length,notice:'工具结果超出本轮预算，以下为节选；不可将节选视作完整结果。',excerpt:serialized.slice(0,Math.max(0,max-2400))};
  let result=JSON.stringify(envelope);if(result.length>max){envelope.excerpt='';result=JSON.stringify(envelope);if(result.length>max)return JSON.stringify({isError:!!value?.isError,status:String(value?.status||'').slice(0,100),truncated:true,originalChars:serialized.length,error:String(value?.error||'').slice(0,500),notice:'结果过大，请缩小查询范围。'});}
  return result;
}
export function assertSpeech(text,enabled=true) {
  if(!enabled)return;
  const c=typeof enabled==='object'?enabled:{};if(c.speechGuard===false||c.speechFilter==='off')return;
  if(splitWords(c.speechBannedWords).some(w=>String(text).toLowerCase().includes(w.toLowerCase())))throw new Error('外发检查：内容命中额外禁词，尚未发送。');
  // Only structural reasoning markers and first-line internal planning are blocked.
  // Ordinary discussion of a tool, quoted code and technical answers remain valid.
  if(/^\s*<(?:think|analysis|tool_call)(?:\s[^>]*|)>/i.test(text)||/^\s*(?:【(?:内心独白|内部推理|思考过程)】|(?:analysis|assistant to=)\s*:)/i.test(text)||c.speechFilter!=='markers'&&/^\s*(?:我(?:应该|需要|应当)先(?:分析|调用工具|思考)|接下来我将(?:分析用户意图|组织回复))/.test(text))throw new Error('外发检查：这是内部分析，尚未发送。请改为直接对主人说的内容。');
}
export const splitWords=value=>String(value||'').split(/[,，]/).map(x=>x.trim()).filter(Boolean);
// The owner's own words: QQ text segments only. Generated attachment notes and forwarded content are excluded.
export const qqOriginalText=m=>(m?.qq?.originals||[]).flatMap(o=>(o.segments||[]).filter(s=>s.type==='text').map(s=>String(s.data?.text||''))).join('\n');
export const messageOwnerText=m=>m?.qq?qqOriginalText(m):m?.text||'';
export const evidenceMessage=m=>m?.qq?{...m,text:qqOriginalText(m)}:m;
export const ownerText=session=>messageOwnerText(session?.messages?.findLast(x=>x.role==='user'));
// A model-supplied quote counts as evidence only when it appears verbatim in a real user message.
export const quotedBy=(message,quote)=>!!message&&message.role==='user'&&message.source==='user'&&typeof quote==='string'&&!!quote.trim()&&String(message.text??'').includes(quote);
export const isSticker=asset=>asset?.type==='mface'||asset?.type==='sticker'||asset?.mediaType==='image/gif'||/^\[(?!图片\]|image\])[^\]]+\]$/i.test(String(asset?.name||asset?.data?.summary||''));
export function stickerMayView(asset,text,c={}){return !c.stickerRestraint||!c.stickerBlockView||!isSticker(asset)||c.stickerAllowAsked&&(/看[看下]?图|看看|说说|图里|这[张个].*(谁|什么|啥)|表情.*(含义|意思)|收藏|收下|存下/.test(text)||splitWords(c.stickerAskKeywords).some(w=>text.includes(w)));}
export const explicitMemeRequest=text=>/(?:表情|梗图|配图|图片).*(?:来|要|发|给|张)|(?:来|要|发|给|找).*(?:表情|梗图|配图|图片)|再来一张|随机.*图/.test(text);
export const explicitCollect=text=>/收藏|收下|存下|保存.*(?:图|表情)|偷.*表情/.test(text);
export function compactToolDescription(description,max){
  if(description.length<=max)return description;
  // Keep constraints even if they exceed the preferred description budget.
  const sentences=description.match(/[^。！？\n]+[。！？\n]?/g)||[description],required=sentences.filter(x=>/仅|必须|禁止|不可|不能|权限|回执|确认|授权|真实|成功|失败|未|主人/.test(x));
  let result=required.join('');for(const sentence of sentences)if(!required.includes(sentence)&&result.length+sentence.length<=max)result+=sentence;
  return result||description.slice(0,max);
}
export function subtextPrompt(session,c,settings={}){
  if(!c.subtext||c.subtextScope==='qq'&&!session.channel?.startsWith('qq:')||c.subtextScope==='desktop'&&session.channel?.startsWith('qq:'))return '';
  if(c.subtextPersona&&!([settings.name,...String(settings.nicknames||'').split(/[,，、\s]+/)].includes(c.subtextPersona)))return '';
  const text=ownerText(session),hints=[];
  if(/没事|随便|都行|算了|行吧/.test(text))hints.push('存在含糊或退让用语，但可能就是字面意思');
  if(/难受|好累|心累|崩溃|委屈|孤独|想哭|失眠|emo/i.test(text))hints.push('出现低落表达，先回应实际感受');
  if(text.length<12||/…|\.{3}/.test(text))hints.push('短句或停顿需要结合前文，不能单独推断情绪');
  return ['结合上下文理解言外之意，但不要断言读心；推测不作为记忆证据。',({gentle:'以字面含义为主，不主动深挖。',standard:'留意反话、玩笑与潜在需求。',deep:'多考虑前后变化与未说出口的需求，仍保留不确定性。'})[c.subtextDepth||'standard'],c.subtextAsk?'语境不清时可简短确认。':'不为弱线索额外追问，保守回应。',c.subtextCare?'对方低落时可以多陪一句。':'避免额外安慰和情绪跟进。',...hints.slice(0,c.subtextMaxHints??2).map(x=>'弱线索（仅可能）：'+x)].join('\n');
}
export function pacingDelay(parts,c,random=Math.random){
  const text=parts.filter(p=>p.type==='text').map(p=>p.data.text).join('');
  if(!text&&c.pacingMedia)return (c.pacingMediaMinMs??700)+random()*((c.pacingMediaMaxMs??1800)-(c.pacingMediaMinMs??700));
  const per=c.pacingMode==='range'?(c.pacingMinCharMs+random()*(c.pacingMaxCharMs-c.pacingMinCharMs)):1000/c.typingCps;
  return Math.min(c.typingMaxSeconds*1000,Math.max(c.pacingMinMs??0,(c.pacingBaseMs??0)+Array.from(text).length*per));
}
// Quotas, daily limits and quiet hours use the owner's UTC+8 day.
export const LOCAL_OFFSET_MS=8*3600000;
export const localDay=now=>new Date(now+LOCAL_OFFSET_MS).toISOString().slice(0,10);
export function stripCodeFence(text){const value=String(text??'').trim(),fenced=value.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);return fenced?fenced[1]:value;}
// Read a fetch Response body, aborting once it exceeds maxBytes. Returns a Buffer;
// with onChunk, streams each chunk to it instead and returns the byte count.
export async function readBounded(response,maxBytes,tooLarge='响应数据过大',{onChunk}={}){
  const reader=response.body?.getReader();if(!reader)throw new Error('响应没有数据');
  const chunks=[];let size=0;
  try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>maxBytes)throw new Error(tooLarge);if(onChunk)await onChunk(value);else chunks.push(value);}}
  finally{await reader.cancel().catch(()=>{});}
  return onChunk?size:Buffer.concat(chunks);
}
export function inQuietHours(range,now){if(!range)return false;const [start,end]=range.split('-').map(s=>{const [h,m]=s.split(':').map(Number);return h*60+m;}),d=new Date(now+LOCAL_OFFSET_MS),minute=d.getUTCHours()*60+d.getUTCMinutes();return start===end?true:start<end?minute>=start&&minute<end:minute>=start||minute<end;}
export function htmlText(raw) {
  return String(raw).replace(/<(script|style|noscript)\b[^>]*>[\s\S]*?<\/\1>/gi,' ').replace(/<!--[\s\S]*?-->/g,' ').replace(/<(?:br|\/p|\/div|\/li|\/h[1-6])\b[^>]*>/gi,'\n').replace(/<[^>]*>/g,' ').replace(/&(?:nbsp|amp|lt|gt|quot|apos);/g,m=>({'&nbsp;':' ','&amp;':'&','&lt;':'<','&gt;':'>','&quot;':'"','&apos;':"'"})[m]).replace(/&#(x[0-9a-f]+|\d+);/gi,(_,v)=>{const n=v[0].toLowerCase()==='x'?parseInt(v.slice(1),16):Number(v);return n>0&&n<=0x10ffff?String.fromCodePoint(n):'';}).replace(/[ \t]+/g,' ').replace(/\n\s*\n/g,'\n').trim();
}
// Recursive descent instead of eval/Function. Expressions cannot execute code.
export function calculate(expression,{base=10,toBase=10,angle='radians',precision=15}={}) {
  if(typeof expression!=='string'||expression.length>512||!expression.trim())throw new Error('表达式须为 1–512 字符');
  if(![2,8,10,16].includes(base)||![2,8,10,16].includes(toBase))throw new Error('进制仅支持 2、8、10、16');
  if(base!==10){const patterns={2:/^[+-]?[01]+$/,8:/^[+-]?[0-7]+$/,16:/^[+-]?[0-9a-f]+$/i};if(!patterns[base].test(expression))throw new Error('进制数字无效');const result=parseInt(expression,base);if(!Number.isSafeInteger(result))throw new Error('超出安全整数范围');return {value:result,formatted:result.toString(toBase),base:toBase};}
  const src=expression.toLowerCase().replace(/\s+/g,'');let at=0,depth=0;
  const finite=n=>{if(!Number.isFinite(n)||Math.abs(n)>1e100)throw new Error('结果不是有限数或超出范围');return n;};
  function atom(){if(++depth>32)throw new Error('括号嵌套太深');try{if(src[at]==='('){at++;const n=add();if(src[at++]!==')')throw new Error('括号不匹配');return n;}const f=/^(sqrt|abs|sin|cos|tan|log|ln)\(/.exec(src.slice(at));if(f){at+=f[0].length;let n=add();if(src[at++]!==')')throw new Error('括号不匹配');if(angle==='degrees'&&['sin','cos','tan'].includes(f[1]))n*=Math.PI/180;return finite(({sqrt:Math.sqrt,abs:Math.abs,sin:Math.sin,cos:Math.cos,tan:Math.tan,log:Math.log10,ln:Math.log})[f[1]](n));}const c=/^(pi|e)(?![a-z])/.exec(src.slice(at));if(c){at+=c[0].length;return c[1]==='pi'?Math.PI:Math.E;}const m=/^(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?/.exec(src.slice(at));if(!m)throw new Error('不支持的字符或表达式');at+=m[0].length;return finite(Number(m[0]));}finally{depth--;}}
  function unary(){if(src[at]==='+'||src[at]==='-'){const negative=src[at++]==='-';if(++depth>32)throw new Error('表达式嵌套太深');try{return (negative?-1:1)*unary();}finally{depth--;}}return power();}
  function power(){let n=atom();if(src[at]==='^'||src.slice(at,at+2)==='**'){at+=src[at]==='^'?1:2;if(++depth>32)throw new Error('表达式嵌套太深');try{n=finite(n**unary());}finally{depth--;}}return n;}
  function multiply(){let n=unary();while(['*','/','%'].includes(src[at])){const op=src[at++],v=unary();if((op==='/'||op==='%')&&v===0)throw new Error('不能除以零');n=finite(op==='*'?n*v:op==='/'?n/v:n%v);}return n;}
  function add(){let n=multiply();while(src[at]==='+'||src[at]==='-'){const op=src[at++],v=multiply();n=finite(op==='+'?n+v:n-v);}return n;}
  const value=add();if(at!==src.length)throw new Error('表达式存在未识别内容');if(toBase!==10&&!Number.isSafeInteger(value))throw new Error('进制转换需要安全整数');return {value,formatted:toBase===10?String(Number(value.toPrecision(precision))):value.toString(toBase),base:toBase,angle};
}
