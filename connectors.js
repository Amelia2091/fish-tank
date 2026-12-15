import {assertSpeech,messageOwnerText} from './enhancement-utils.js';
import {fallbackBubbles,summarizeBubble} from './qq-reply.js';

// 鱼缸是大脑，连接器是耳朵和手脚：它们只负责把输入送进同一个「当下」会话，再把话说出去。
// 一个连接器需要提供：
//   id / label            稳定 ID 与给主人看的名称
//   audible               true 表示会外放，只有主人点名时才能从别处调用
//   channel()             写进会话与消息的通道名
//   owns(channel)         某个通道名是否属于本连接器
//   status()              {available, detail}，detail 说明当前状态或不可用原因
//   say(text,{sessionId,signal})  返回 {status, bubbles:[{text,messageIds?}], uncertain?, error?, receipt?}
// 通道特有的聚批、气泡、表情等留在各自的桥里，不进入大脑。
const DELIVERED=new Set(['sent','shown','simulated']);
const SPEAKER_NAMES='音箱|音响|喇叭|小爱|外放';
const NAMED=new RegExp(SPEAKER_NAMES,'g');
// 「别用音箱」是拒绝；「能不能 / 要不要 / 用不用 / 为什么不用音箱」不是。
const REFUSED=new RegExp('(?:(?<!能|要|用|为什么|怎么|干嘛)(?:不要|不用|不能)|不许|不准|(?<![特分区])别|禁止|停止|关掉|关闭)[^，,。！？!?；;\\s]{0,6}(?:'+SPEAKER_NAMES+')|(?:'+SPEAKER_NAMES+')[^，,。！？!?；;\\s]{0,4}(?:(?:别|不要)(?![太忘])|闭嘴|安静)');
const MENTION_WINDOW=10*60000,MAX_PER_TURN=4;

export function channelLabel(channel=''){
  if(channel.startsWith('qq:official:'))return '官方 QQ';
  if(channel.startsWith('qq:'))return 'QQ';
  if(channel.startsWith('speaker:'))return '音箱';
  return channel==='desktop'?'桌面':channel;
}
export const isDelivered=result=>DELIVERED.has(result?.status);
export const deliveredText=result=>[...(result?.bubbles||[]).map(b=>b.text),...(result?.uncertain?['[以下内容发送状态未确认：'+result.uncertain+']']:[])].join('\n\n');
// 主人最近几句原话里，最后一次提到音箱时是否同意外放。只看主人亲自说的文字，不看转发和附件说明。
export function ownerNamedSpeaker(session,now=Date.now()){
  const recent=(session?.messages||[]).filter(m=>m.role==='user'&&m.source==='user').slice(-3).reverse();
  for(const m of recent){
    if(now-m.time>MENTION_WINDOW)return false;
    const text=messageOwnerText(m);
    if(text.match(NAMED))return !REFUSED.test(text);
  }
  return false;
}

export class Connectors {
  constructor(store,engine){this.store=store;this.engine=engine;this.items=new Map();}
  register(connector){if(this.items.has(connector.id))throw new Error('连接器 ID 重复：'+connector.id);this.items.set(connector.id,connector);return connector;}
  get(id){const c=this.items.get(id);if(!c)throw new Error('没有这个通道：'+id);return c;}
  list(){return [...this.items.values()];}
  byChannel(channel){return this.list().find(c=>c.owns(channel));}
  status(c){try{return c.status();}catch(e){return {available:false,detail:String(e.message||e).slice(0,200)};}}
  snapshot(){return this.list().map(c=>({id:c.id,label:c.label,audible:!!c.audible,...this.status(c)}));}
  others(session){const origin=this.byChannel(session.channel);return this.list().filter(c=>c!==origin);}
  schemas(session){
    const ids=session.scope==='owner'?this.others(session).filter(c=>this.status(c).available).map(c=>c.id):[];
    if(!ids.length)return [];
    return [{name:'channel_say',description:'在另一个通道对主人说话，例如主人在 QQ 里要求你用音箱说一句。真实执行，以返回的回执为准；失败时必须如实告诉主人。当前来源通道不用此工具，直接回复即可。only=true 表示本轮只在该通道说，成功后结束本轮，不再到来源通道重复回复。',
      parameters:{type:'object',properties:{channel:{type:'string',enum:ids,description:'目标通道 ID'},text:{type:'string',description:'直接对主人说的话；音箱请用口语，不带 Markdown'},only:{type:'boolean',description:'本轮是否只在这里说'}},required:['channel','text'],additionalProperties:false}}];
  }
  describe(session){
    const origin=this.byChannel(session.channel);
    const rows=this.others(session).map(c=>{const s=this.status(c);return `- ${c.id}（${c.label}${c.audible?'，会外放':''}）：${s.available?'可用':'暂不可用'}。${s.detail||''}`;});
    return `你是鱼缸里的大脑，只有一个「当下」会话。桌面、QQ、音箱都是你的耳朵和手脚，聊天记录连在一起，换通道不换人。\n本轮消息来自：${origin?.label||channelLabel(session.channel)}。直接回复会送回这里。`+
      (rows.length?`\n你的其他通道（实时状态，以此为准）：\n${rows.join('\n')}\n从哪里说话由你判断，平时在来源通道回复即可。主人让你去别的通道说话，或换个地方更合适时，先用 channel_say，拿到回执后再决定是否在来源通道简短说一声。不要因为消息来自某个通道，就说自己没有或看不到其他通道；通道不可用时照实说明原因。会外放的通道只有主人点名时才能使用。`:'');
  }
  async deliver(connector,text,{sessionId=null,signal}={}){
    const value=typeof text==='string'?text.trim():'';
    if(!value||value.length>4000)throw new Error('要说的内容为空或超过 4000 字');
    assertSpeech(value,this.engine?.enhancements?.config||false);
    const state=this.status(connector);if(!state.available)throw new Error(connector.label+'暂不可用：'+(state.detail||'未连接'));
    signal?.throwIfAborted();
    const result=await connector.say(value,{sessionId,signal});
    this.store.event(isDelivered(result)?'channel.said':'channel.failed',isDelivered(result)?'通过'+connector.label+'对主人说了一句话':connector.label+'发言未完成','owner',sessionId||undefined);
    return result;
  }
  // `job` is the running turn: it keeps what was said so history and panels show the truth.
  async say(args,session,job){
    if(session.scope!=='owner')throw new Error('仅主人会话可以跨通道说话');
    const connector=this.get(String(args.channel||'')),text=String(args.text??'').trim();
    if(connector===this.byChannel(session.channel))throw new Error('这就是本轮来源通道，请直接回复');
    if(connector.audible&&!ownerNamedSpeaker(session,this.store.clock()))throw new Error(connector.label+'会外放，需要主人明确要求用音箱说；请改在当前通道回复');
    const prior=job.spoken.find(s=>s.connector===connector.id&&s.input===text);
    if(prior)return {...prior.reply,duplicate:true};
    if(job.spoken.length>=MAX_PER_TURN)throw new Error('本轮跨通道发言已达上限');
    const result=await this.deliver(connector,text,{sessionId:session.id,signal:job.controller.signal});
    const ok=isDelivered(result),said=deliveredText(result);
    const reply={channel:connector.id,label:connector.label,status:result.status,...(ok?{}:{isError:true,error:result.error||'没有取得送达回执'}),receipt:result.receipt||(ok?'已取得送达回执':'未全部送达，不要重试同一内容')};
    if(ok||said)job.spoken.push({connector:connector.id,channel:connector.channel(),label:connector.label,input:text,text:said,status:result.status,error:result.error||'',time:this.store.clock(),reply});
    if(ok&&args.only===true)job.routed=true;
    return reply;
  }
}

// 桌面页直接显示当下会话，所以在桌面「说话」就是写进会话；无法得知主人是否正在看。
export class DesktopConnector {
  constructor(){this.id='desktop';this.label='桌面';}
  channel(){return 'desktop';}
  owns(channel){return channel==='desktop';}
  status(){return {available:true,detail:'内容会显示在鱼缸页面，适合长文字；主人不一定正在看。'};}
  async say(text){return {status:'shown',bubbles:[{text}],receipt:'已显示在鱼缸页面，无法确认主人是否看到'};}
}
// 两套 QQ 桥各自保持独立，这里只把它们包装成统一的通道接口。
export class QQConnector {
  constructor(bridge){this.bridge=bridge;this.id='qq';this.label='QQ';}
  channel(){return 'qq:private:'+this.bridge.config?.ownerId;}
  owns(channel){return channel.startsWith('qq:private:');}
  status(){const s=this.bridge.state,available=!this.bridge.stopped&&!!s.connected;return {available,detail:available?'OneBot 主人私聊，可随时发消息。':'OneBot '+(s.phase||'未连接')+(s.lastError?'，'+s.lastError:'')};}
  async say(text,{sessionId,signal}){
    const r=await this.bridge.say(fallbackBubbles(text,{natural:this.bridge.config.naturalReplies!==false}),sessionId,signal);
    return {...r,bubbles:r.bubbles.map(b=>({text:b.text??summarizeBubble(b),messageIds:b.messageIds}))};
  }
}
export class OfficialQQConnector {
  constructor(bridge){this.bridge=bridge;this.id='qq-official';this.label='官方 QQ';}
  channel(){return this.bridge.channel();}
  owns(channel){return channel.startsWith('qq:official:');}
  status(){return this.bridge.sayStatus();}
  say(text,{signal}){return this.bridge.say(text,signal);}
}
