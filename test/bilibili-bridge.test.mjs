import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,mkdirSync,mkdtempSync,readFileSync,rmSync,statSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {BilibiliBridge,biliShares,latestBiliShare,wbiQuery} from '../bilibili-bridge.js';
import {FEATURE_DEFAULTS} from '../enhancement-config.js';
import {VideoAnalysis} from '../video-analysis.js';

const bv='BV1LdWd61ESp',secret='test-auth-only',origin='https://www.bilibili.com';
const qr='https://account.bilibili.com/h5/account-h5/auth/scan-web?qrcode_key=qr-only';
const sample={bvid:bv,title:'鱼缸小镇',desc:'介绍',aid:123,owner:{name:'作者'},pages:[{cid:456,part:'正片',duration:94},{cid:789,part:'第二段',duration:30}]};
const video=Buffer.from('1234ftypvideo');
const nav={isLogin:true,mid:42,uname:'鱼鱼专用',wbi_img:{img_url:'https://i0.hdslb.com/bfs/wbi/'+'a'.repeat(32)+'.png',sub_url:'https://i0.hdslb.com/bfs/wbi/'+'b'.repeat(32)+'.png'}};
function fixture(t,options={}){
  const root=mkdtempSync(join(tmpdir(),'bili-test-'));mkdirSync(join(root,'.feiyu'));t.after(()=>rmSync(root,{recursive:true,force:true}));
  const calls=[],downloads=[],frames=[];
  let loginStep=0;
  const fetchImpl=async(url,opt)=>{
    const u=new URL(url);calls.push({u,opt});
    const respond=(data,headers)=>Response.json({code:0,data},{headers});
    switch(u.pathname){
      case '/x/passport-login/web/qrcode/generate':return respond({url:qr,qrcode_key:'qr-only'});
      case '/x/passport-login/web/qrcode/poll':
        assert.equal(u.searchParams.get('qrcode_key'),'qr-only');
        if(loginStep++===0)return respond({code:86090});
        return respond({code:0,url:origin+'/?SESSDATA='+secret});
      case '/x/web-interface/nav':return respond(nav);
      case '/share1':return new Response(null,{status:302,headers:{location:origin+'/video/'+bv+'?p=2'}});
      case '/share2':return new Response(null,{status:302,headers:{location:'https://example.org/video/'+bv}});
      case '/x/web-interface/view':return respond(sample);
      case '/x/player/wbi/v2':return respond({subtitle:{subtitles:[{lan:'zh-CN',subtitle_url:'//i0.hdslb.com/sub.json'}]}});
      case '/x/v2/reply/wbi/main':return respond({replies:[{content:{message:'有趣'},like:12}]});
      case '/x/player/wbi/playurl':return respond({dash:{video:[{id:64,baseUrl:'https://upos.bilivideo.com/low.m4s'},{id:80,baseUrl:'https://upos.bilivideo.com/high.m4s'}]}});
      case '/x/web-interface/wbi/search/type':return respond({numPages:4,result:[sample]});
      case '/x/web-interface/wbi/index/top/feed/rcmd':return respond({item:[sample]});
      case '/x/polymer/web-dynamic/v1/feed/all':return respond({has_more:true,offset:'page_2',items:[{modules:{module_author:{name:'作者'},module_dynamic:{desc:{text:'动态'},major:{archive:sample}}}}]});
      default:throw new Error('Unexpected request '+u.pathname);
    }
  };
  const download=async(url,opts)=>{
    downloads.push({url,opts});
    assert.throws(()=>opts.validateURL(new URL('https://evil.example/track')),/不受支持/);
    if(options.fallback&&url.endsWith('/high.m4s'))throw new Error('too large');
    return {data:url.endsWith('.json')?Buffer.from(JSON.stringify({body:[{content:'站内字幕'}]})):video};
  };
  const media={imageCapable:async()=>true,saveImage:async({data})=>{assert.equal(data.toString(),'jpeg-bytes');return 'saved-frame';}};
  const storyboard=async args=>{frames.push(args);assert.deepEqual(readFileSync(args.filePath),video);return {data:Buffer.from('jpeg-bytes'),frames:[{cell:1,seconds:args.range?args.range.from+1:15}],cuts:3,width:1024,height:648};};
  const analysis=new VideoAnalysis({media,storyboard,settings:()=>FEATURE_DEFAULTS});
  const make=()=>new BilibiliBridge(root,{fetchImpl,download,settings:()=>FEATURE_DEFAULTS,onAccountChange:()=>analysis.clear('bilibili')});
  const b=make();analysis.register('bilibili',b.videoProvider());t.after(()=>{analysis.close();b.close();});
  const run=(mode,args,messages=[])=>analysis.run(mode,args,{scope:'owner',messages});
  const connect=async()=>{
    const q=await b.begin();assert.match(q.image,/^data:image\/gif;base64,/);assert.ok(!JSON.stringify(q).includes('qr-only'));
    assert.deepEqual(await b.poll('wrong-ticket'),{phase:'expired'});
    assert.deepEqual(await b.poll(q.ticket),{phase:'scanned'});
    const result=await b.poll(q.ticket);
    assert.deepEqual(result,{phase:'connected',saved:true,account:{uid:'42',name:'鱼鱼专用'}});
  };
  return {b,make,connect,calls,downloads,frames,run};
}
const card=short=>({qq:{originals:[{segments:[{type:'json',data:{data:JSON.stringify({meta:{detail_1:{qqdocurl:short,url:'https://evil.example/'}}})}}]}]}});

test('扫码后验证账号并持久化；凭证只发送到 B 站 API，解除绑定立即失效',async t=>{
  const f=fixture(t);await assert.rejects(f.b.execute('browse',{}),/扫码/);await f.connect();
  assert.match(readFileSync(f.b.path,'utf8'),/test-auth-only/);
  if(process.platform!=='win32')assert.equal(statSync(f.b.path).mode&0o777,0o600);
  const reopened=f.make();t.after(()=>reopened.close());assert.deepEqual(await reopened.verify(),f.b.status());
  assert.equal(f.calls.filter(x=>x.u.hostname==='passport.bilibili.com').some(x=>x.opt.headers.cookie),false);
  assert.ok(f.calls.filter(x=>x.u.pathname==='/x/web-interface/nav').every(x=>x.opt.headers.cookie==='SESSDATA='+secret));
  assert.deepEqual(reopened.logout(),{saved:false,account:null});assert.equal(existsSync(f.b.path),false);
  await assert.rejects(reopened.execute('search',{query:'小镇'}),/扫码/);
});

test('QQ 卡片解析到分 P，模型收到真实图像；优先 1080p，同时交付字幕和评论',async t=>{
  const f=fixture(t);await f.connect();
  const input=card('https://b23.tv/share1');assert.deepEqual(biliShares(input),['https://b23.tv/share1']);
  const share=latestBiliShare({messages:[{role:'user',...input},{role:'assistant',text:'收到'},{role:'user',text:'看看这个'}]});
  const out=await f.run('analyze',{comments:true,audio:true},[share]);
  assert.equal(out.part,2);assert.equal(out.quality,80);assert.equal(out.subtitles.text,'站内字幕');
  assert.equal(out.comments[0].text,'有趣');assert.deepEqual(out.frames,[15]);
  assert.deepEqual(out._images,[{type:'image',attachment:'saved-frame'}]);
  assert.equal(f.frames[0].duration,30);assert.equal(f.frames[0].count,16);assert.equal(existsSync(f.frames[0].filePath),false);
  const play=f.calls.find(x=>x.u.pathname==='/x/player/wbi/playurl');assert.equal(play.u.searchParams.get('qn'),'80');assert.equal(play.u.searchParams.get('cid'),'789');assert.match(play.u.searchParams.get('w_rid'),/^[0-9a-f]{32}$/);
  assert.ok(!JSON.stringify(out).includes(secret));assert.ok(!JSON.stringify(out).includes('bilivideo.com'));
  assert.equal(f.calls.find(x=>x.u.pathname==='/share1').opt.headers,undefined);
  assert.ok(f.downloads.every(x=>!x.opts.cookie&&x.opts.referer===origin+'/'));
  const before=f.downloads.length,zoom=await f.run('zoom',{video:bv,part:2,from:12,to:17});
  assert.equal(zoom.storyboard.reusedDownload,true);assert.equal(f.downloads.length,before);assert.deepEqual(zoom.frames,[13]);assert.equal(zoom._images.length,1);
  const cachedPath=f.frames.at(-1).filePath;assert.ok(existsSync(cachedPath));
  await assert.rejects(f.run('zoom',{video:bv,from:0,to:35}),/不超过 30/);
  f.b.logout();assert.equal(existsSync(cachedPath),false);
});

test('1080p 超限降到 720p；拒绝短链外跳；推荐、动态和搜索返回真实结果',async t=>{
  const f=fixture(t,{fallback:true});await f.connect();
  assert.equal((await f.run('analyze',{video:bv})).quality,64);
  await assert.rejects(f.run('analyze',{video:'https://b23.tv/share2'}),/短链/);
  assert.equal(f.calls.some(x=>x.u.hostname==='example.org'),false);
  assert.equal((await f.b.execute('search',{query:'小镇'})).nextPage,2);
  assert.equal((await f.b.execute('browse',{})).items[0].bvid,bv);
  const feed=await f.b.execute('browse',{source:'following'});assert.equal(feed.nextOffset,'page_2');assert.equal(feed.items[0].text,'动态');
  await assert.rejects(f.b.execute('browse',{source:'following',offset:'https://example.org/'}),/分页/);
  assert.match(wbiQuery({keyword:'鱼 ~!'},'key',2000),/^keyword=%E9%B1%BC%20~&wts=2&w_rid=[a-f0-9]{32}$/);
});
