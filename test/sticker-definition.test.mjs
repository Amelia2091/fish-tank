import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync,existsSync,readdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {HomeStore} from '../core.js';
import {QQStickers} from '../qq-stickers.js';
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aX9sAAAAASUVORK5CYII=','base64');
function fixture(t){const root=mkdtempSync(join(tmpdir(),'fish-definition-')),store=new HomeStore(root),bridge={store,config:{selfId:'111111',ownerId:'222222'}},stickers=new QQStickers(bridge);t.after(()=>{store.close();rmSync(root,{recursive:true,force:true});});return {root,store,bridge,stickers};}
test('修改定义保留图片、ID、使用记录，立即可检索且持久化',t=>{
  const f=fixture(t),saved=f.stickers.save(png,{note:'旧说明',tags:['旧标签']});f.stickers.markUsed(saved.id);const before=f.stickers.get(saved.id),bytes=readFileSync(join(f.stickers.root,before.localFile));
  const changed=f.stickers.update(saved.id,{note:' 新说明 ',tags:['开心',' 开心 ','摸头']});assert.equal(changed.note,'新说明');assert.deepEqual(changed.tags,['开心','摸头']);
  const after=f.stickers.get(saved.id);for(const key of ['id','localFile','bytes','mediaType','useCount','lastUsedAt','createdAt','source'])assert.equal(after[key],before[key],key);assert.deepEqual(f.stickers.read(saved.id).data,bytes);assert.equal(f.stickers.list('新说明').stickers[0].id,saved.id);assert.equal(f.stickers.list('旧说明').stickers.length,0);assert.equal(new QQStickers(f.bridge).get(saved.id).desc,'新说明');
});
test('定义更新拒绝空说明、过长字段、无效标签与其他账号素材',t=>{
  const f=fixture(t),saved=f.stickers.save(png,{note:'原说明',tags:[]});
  for(const patch of [{note:'',tags:[]},{note:'a'.repeat(241),tags:[]},{note:'好',tags:'标签'},{note:'好',tags:['']},{note:'好',tags:Array(13).fill('多')},{note:'好',tags:['a'.repeat(41)]}])assert.throws(()=>f.stickers.update(saved.id,patch));
  assert.equal(f.stickers.get(saved.id).desc,'原说明');f.bridge.config.ownerId='333333';assert.throws(()=>f.stickers.update(saved.id,{note:'别的账号',tags:[]}));f.bridge.config.ownerId='222222';assert.equal(f.stickers.get(saved.id).desc,'原说明');
});

const gif=Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7','base64');

test('替换旧收藏的图片会更新缩略图、发送内容和去重索引，并保留使用记录',t=>{
  const {stickers,store,bridge}=fixture(t);
  const {id}=stickers.save(png,{note:'原含义',tags:['旧标签']});
  stickers.markUsed(id);
  const rows=stickers.entries();
  delete rows[0].contentId;
  store.put('kv',stickers.key(),rows);
  const before=stickers.get(id);

  stickers.update(id,{data:gif,note:'原含义',tags:['旧标签']});
  const after=new QQStickers(bridge).read(id);
  assert.deepEqual(after.data,gif);
  assert.equal(after.row.mediaType,'image/gif');
  assert.equal(after.row.bytes,gif.length);
  assert.equal(after.row.createdAt,before.createdAt);
  assert.equal(after.row.useCount,before.useCount);
  assert.equal(after.row.lastUsedAt,before.lastUsedAt);
  assert.equal(existsSync(join(stickers.root,before.localFile)),false);
  assert.equal(stickers.list().stickers[0].imageRevision,1);
  assert.equal(stickers.segment(id).data.file,'base64://'+gif.toString('base64'));
  assert.deepEqual(stickers.save(gif),{id,note:'原含义',tags:['旧标签'],duplicate:true});

  const savedAgain=stickers.save(png,{note:'重新收藏原图'});
  assert.notEqual(savedAgain.id,id);
  assert.equal(stickers.matchContent(png).row.id,savedAgain.id);
  assert.deepEqual(stickers.read(id).data,gif);
});

test('拒绝无效、重复或超额替换，并在数据库写入失败时保留原图和定义',t=>{
  const {stickers,store,bridge}=fixture(t);
  const {id}=stickers.save(gif,{note:'原定义'});
  const existing=stickers.get(id);
  const other=stickers.save(png,{note:'另一个表情'});
  const change=data=>stickers.update(id,{data,note:'新定义',tags:['新']});

  assert.throws(()=>change(Buffer.from('不是图片')),/PNG/);
  assert.throws(()=>change(png),/另一条表情/);
  stickers.remove(other.id);

  bridge.enhancements={config:{stickerImprove:true,stickerItemMB:1,stickerMaxCount:1,stickerMaxMB:60/1024/1024}};
  assert.throws(()=>change(png),/上限/);
  bridge.enhancements.config.stickerMaxMB=1;
  const put=store.put;
  store.put=()=>{throw new Error('写入失败');};
  assert.throws(()=>change(png),/写入失败/);
  store.put=put;
  assert.deepEqual(stickers.get(id),existing);
  assert.deepEqual(stickers.read(id).data,gif);
  assert.deepEqual(readdirSync(stickers.root),[existing.localFile]);

  change(png);
  assert.equal(stickers.entries().length,1);
  assert.equal(stickers.get(id).desc,'新定义');
  assert.deepEqual(stickers.read(id).data,png);
});
