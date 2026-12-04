// QQ official gateway protocol; deliberately independent of OneBot and its login.
const TOKEN_URL='https://api.bot.qq.com/app/getAppAccessToken';
const API='https://api.bot.qq.com';
const SANDBOX='https://sandbox.api.sgroup.qq.com';
const TERMINAL_CLOSE=new Set([4001,4002,4004,4010,4011,4012,4013,4014,4914,4915]);
const TERMINAL_API=new Set([10001,100016,11251,11253,11254,11261,11265,11241,11243,11275]);
export class OfficialTransport {
  constructor({fetchImpl=fetch,WebSocketImpl=WebSocket,clock=Date.now,onEvent=()=>{},onState=()=>{}}={}) {
    Object.assign(this,{fetch:fetchImpl,WebSocket:WebSocketImpl,clock,onEvent,onState});
    this.generation=0;this.stopped=true;this.controllers=new Set();this.token='';this.tokenUntil=0;this.retry=1000;
  }
  state(patch){this.onState(patch);}
  valid(gen){return !this.stopped&&gen===this.generation;}
  async request(url,{body,signal,headers={}}={}){
    const controller=new AbortController();this.controllers.add(controller);
    const timer=setTimeout(()=>controller.abort(),20000);
    try{
      const r=await this.fetch(url,{method:body===undefined?'GET':'POST',redirect:'error',headers:{'content-type':'application/json',...headers},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:signal?AbortSignal.any([signal,controller.signal]):controller.signal});
      const data=await r.json();
      if(!data||typeof data!=='object'||Array.isArray(data))throw new Error('QQ 官方接口响应格式无效');
      const code=[data.err_code,data.code].find(x=>x!==undefined&&Number(x)!==0)??0;
      const pending=[201,202].includes(r.status)||[304023,304024].includes(Number(code));
      if(!r.ok||Number(code)!==0||pending){const e=new Error(pending?'QQ 官方消息已提交，正在等待审核；未确认送达，不会自动重发':'QQ 官方接口拒绝请求（HTTP '+r.status+'，代码 '+String(code||'未知').replace(/[^\w-]/g,'').slice(0,40)+'）');e.rejected=!pending;e.pending=pending;e.status=r.status;e.code=Number(code);throw e;}
      return data;
    }finally{clearTimeout(timer);this.controllers.delete(controller);}
  }
  async accessToken(gen=this.generation){
    if(!this.valid(gen))throw new Error('官方 QQ 连接已停止');
    if(this.token&&this.clock()<this.tokenUntil)return this.token;
    if(this.tokenPromise)return this.tokenPromise;
    const config=this.config;
    const pending=(async()=>{
      const d=await this.request(TOKEN_URL,{body:{appId:config.appId,clientSecret:config.appSecret}});
      if(!this.valid(gen))throw new Error('官方 QQ 连接已变更');
      const ttl=Number(d.expires_in);
      if(typeof d.access_token!=='string'||!d.access_token||!Number.isFinite(ttl)||ttl<=0)throw new Error('官方 QQ 未返回有效访问凭证');
      this.token=d.access_token;this.tokenUntil=this.clock()+Math.max(1,ttl-Math.min(45,ttl/5))*1000;return this.token;
    })();
    this.tokenPromise=pending;
    try{return await pending;}finally{if(this.tokenPromise===pending)this.tokenPromise=null;}
  }
  async api(path,body,signal){
    const gen=this.generation,token=await this.accessToken(gen);signal?.throwIfAborted();
    if(!this.valid(gen))throw new Error('官方 QQ 连接已变更');
    try{return await this.request((this.config.sandbox?SANDBOX:API)+path,{body,signal,headers:{Authorization:'QQBot '+token,'X-Union-Appid':this.config.appId}});}
    catch(e){if(this.valid(gen)&&e.status===401){this.token='';this.tokenUntil=0;}throw e;}
  }
  start(config){this.stop();this.config={...config};this.stopped=false;this.retry=1000;const gen=this.generation;this.connect(gen);}
  async connect(gen){
    if(!this.valid(gen))return;
    this.state({connected:false,phase:'连接官方 QQ 中'});
    try{
      const gateway=await this.api('/gateway');if(!this.valid(gen))return;
      const u=new URL(gateway.url);
      if(u.protocol!=='wss:'||u.username||u.password||u.port&&u.port!=='443'||!['api.bot.qq.com','api.sgroup.qq.com','sandbox.api.sgroup.qq.com'].includes(u.hostname))throw new Error('官方 QQ 返回了无效网关地址');
      const socket=new this.WebSocket(u.href);this.socket=socket;let awaitingAck=false,hello=false;
      const current=()=>this.valid(gen)&&this.socket===socket;
      const send=payload=>{if(current()&&socket.readyState===1)socket.send(JSON.stringify(payload));};
      const fail=()=>{if(current()){this.state({connected:false});this.clearConnection();this.socket=null;try{socket.close();}catch{}this.schedule(gen);}};
      this.readyTimer=setTimeout(()=>{if(current()){this.state({lastError:'官方 QQ 登录握手超时'});fail();}},20000);this.readyTimer.unref?.();
      socket.addEventListener('message',event=>{
        if(!current()||typeof event.data!=='string'||event.data.length>1024*1024)return;
        let p;try{p=JSON.parse(event.data);}catch{return;}
        if(p.op===10){
          if(hello)return;hello=true;const interval=Number(p.d?.heartbeat_interval);
          if(!Number.isFinite(interval)||interval<1000||interval>120000){fail();return;}
          send(this.sessionId?{op:6,d:{token:'QQBot '+this.token,session_id:this.sessionId,seq:this.seq}}:{op:2,d:{token:'QQBot '+this.token,intents:1<<25,shard:[0,1]}});
          this.heartbeat=setInterval(()=>{if(!current())return;if(awaitingAck){this.state({lastError:'官方 QQ 心跳无回应，正在重连'});fail();return;}awaitingAck=true;send({op:1,d:this.seq??null});},interval*.8);this.heartbeat.unref?.();
        }else if(p.op===11)awaitingAck=false;
        else if(p.op===1)send({op:1,d:this.seq??null});
        else if(p.op===7)fail();
        else if(p.op===9){this.sessionId=null;this.seq=null;fail();}
        else if(p.op===0){
          if(Number.isSafeInteger(p.s))this.seq=p.s;
          if(p.t==='READY'||p.t==='RESUMED'){
            if(p.t==='READY'){if(typeof p.d?.session_id!=='string'||!p.d.session_id){fail();return;}this.sessionId=p.d.session_id;}
            clearTimeout(this.readyTimer);this.retry=1000;this.state({connected:true,phase:'官方 QQ 已连接',lastError:''});
          }else if(p.t==='C2C_MESSAGE_CREATE'){
            try{this.onEvent(p);}catch{this.state({lastError:'官方 QQ 入站消息处理失败'});}
          }
        }
      });
      socket.addEventListener('error',()=>{if(current()){this.state({lastError:'官方 QQ 网络连接失败'});fail();}});
      socket.addEventListener('close',event=>{
        if(!current())return;this.clearConnection();this.socket=null;this.state({connected:false});
        if(TERMINAL_CLOSE.has(event.code)){this.stopped=true;this.state({phase:'官方 QQ 需要检查配置',lastError:'网关拒绝连接（'+event.code+'），请检查凭据、机器人状态和单聊事件权限，再保存重连'});return;}
        if([4006,4007].includes(event.code)||event.code>=4900&&event.code<=4913){this.sessionId=null;this.seq=null;}
        this.schedule(gen);
      });
    }catch(e){if(this.valid(gen)){this.state({connected:false,lastError:e.rejected?e.message:'无法连接官方 QQ，请检查网络与凭据'});if([401,403].includes(e.status)||TERMINAL_API.has(e.code)){this.stopped=true;this.state({phase:'官方 QQ 需要检查凭据或权限'});}else this.schedule(gen);}}
  }
  schedule(gen){if(!this.valid(gen))return;clearTimeout(this.retryTimer);this.state({phase:'官方 QQ 等待重连'});this.retryTimer=setTimeout(()=>this.connect(gen),this.retry);this.retryTimer.unref?.();this.retry=Math.min(this.retry*2,60000);}
  clearConnection(){clearTimeout(this.readyTimer);clearInterval(this.heartbeat);}
  stop(){this.stopped=true;this.generation++;clearTimeout(this.retryTimer);this.clearConnection();const socket=this.socket;this.socket=null;try{socket?.close();}catch{}for(const c of this.controllers)c.abort();this.controllers.clear();this.token='';this.tokenUntil=0;this.tokenPromise=null;this.sessionId=null;this.seq=null;}
}
