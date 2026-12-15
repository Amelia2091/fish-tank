import {randomUUID} from 'node:crypto';
import {readLog,writeLog} from './core.js';
import {mdToPlain} from './vendor/qq-agent/md-to-plain.js';

const CONFIG_KEY='connector.speaker',LOG_KEY='connector.speaker.log';
const CHANNEL='speaker:main';

// 真实音箱只需实现同样的驱动接口：{name, simulated, status(), speak(text,{signal})}。
// speak 返回 {status:'sent'|'simulated'|'failed'|'delivery_unknown', receipt?, error?}。
export class SimulatedSpeakerDriver {
  constructor(store){this.store=store;this.name='模拟音箱';this.simulated=true;}
  status(){return {available:true,detail:'测试用的模拟音箱：内容写入鱼缸「当下 NOW」页，页面开启朗读时由浏览器发声，并没有连接真实音箱。'};}
  async speak(text){
    const row={id:randomUUID(),time:this.store.clock(),text};
    writeLog(this.store,LOG_KEY,[...readLog(this.store,LOG_KEY),row],{limit:30,maxAge:Infinity,now:this.store.clock()});
    return {status:'simulated',receipt:'模拟音箱已收到；这是测试，没有真实音箱发声'};
  }
}

export class SpeakerConnector {
  constructor(store,engine,{driver}={}){this.store=store;this.engine=engine;this.driver=driver||new SimulatedSpeakerDriver(store);this.id='speaker';this.audible=true;this.state={lastError:'',lastHeard:null,lastSpoken:null};this.controller=new AbortController();this.tail=Promise.resolve();this.activeSessionId=null;}
  get label(){return this.driver.name;}
  enabled(){return this.store.get('kv',CONFIG_KEY)?.enabled!==false;}
  save({enabled}={}){if(typeof enabled!=='boolean')throw new Error('音箱开关格式无效');this.store.put('kv',CONFIG_KEY,{enabled});this.store.event('speaker.config',enabled?'音箱连接器已启用':'音箱连接器已停用');return this.snapshot();}
  snapshot(){return {enabled:this.enabled(),label:this.label,simulated:!!this.driver.simulated,...this.state,log:readLog(this.store,LOG_KEY).slice(-10)};}
  channel(){return CHANNEL;}
  owns(channel){return channel.startsWith('speaker:');}
  status(){return this.enabled()?this.driver.status():{available:false,detail:'主人已停用音箱连接器'};}
  async say(text,{signal}={}){
    const spoken=mdToPlain(text).trim()||text;
    const result=await this.driver.speak(spoken,{signal:signal?AbortSignal.any([signal,this.controller.signal]):this.controller.signal});
    if(['sent','simulated'].includes(result.status)){this.state.lastSpoken=this.store.clock();this.state.lastError='';return {...result,bubbles:[{text:spoken}]};}
    this.state.lastError=String(result.error||'音箱没有返回播报回执').slice(0,300);
    return {...result,bubbles:[],...(result.status==='delivery_unknown'?{uncertain:spoken}:{})};
  }
  // 耳朵：音箱听到的话进入同一个「当下」会话，回答再从音箱说出来。
  hear(text,{requestId=randomUUID()}={}){
    const value=typeof text==='string'?text.trim():'';
    if(!value||value.length>2000)throw new Error('音箱听到的内容为空或过长');
    if(!this.status().available)throw new Error(this.label+'暂不可用');
    this.state.lastHeard=this.store.clock();
    const turn=this.tail.then(()=>this.process(value,'speaker:'+requestId));
    this.tail=turn.catch(e=>{this.state.lastError=String(e.message||e).slice(0,300);});
    return {accepted:true};
  }
  async process(text,requestId){
    const alive=()=>!this.controller.signal.aborted;
    const sessionId=await this.engine.whenIdle(()=>{
      const id=this.engine.start({text,channel:CHANNEL,requestId}).sessionId;this.activeSessionId=id;return id;
    },{alive});
    try{
      await this.engine.jobs.get(sessionId)?.promise;if(!alive())return;
      const s=this.store.session(sessionId);if(s.error)throw new Error(s.error);
      const index=s.messages.findIndex(m=>m.requestId===requestId),answer=s.messages.slice(index+1).find(m=>m.role==='assistant');
      if(index<0||!answer)throw new Error('模型没有返回本轮回复');
      if(answer.routed)return;
      let result;try{result=await this.say(answer.text);}catch(e){result={status:'failed',error:e.message};}
      const saved=this.store.session(sessionId),m=saved.messages.find(m=>m.id===answer.id);
      m.delivery={status:result.status,error:result.error||''};this.store.put('sessions',sessionId,saved);
      if(result.error)throw new Error(result.error);
    }finally{this.activeSessionId=null;const s=this.store.get('sessions',sessionId);if(s?.busy)this.store.setBusy(sessionId,false,s.error);}
  }
  replyPrompt(){return '本轮入口是音箱，主人在用耳朵听。用一两句口语回答，不用 Markdown、链接、表情符号或长列表；内容太长时说要点，并可用 channel_say 把完整内容放到桌面或 QQ。';}
  modelSchemas(){return [];}
  cancelReply(){}
  async stop(){this.controller.abort();if(this.activeSessionId)this.engine.jobs.get(this.activeSessionId)?.controller.abort();await this.tail;}
}
