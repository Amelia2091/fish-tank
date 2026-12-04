import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,readdirSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {renderStoryboard,storyboardTimes} from '../video-storyboard.js';

test('保留短镜头，并填补长镜头的时间间隔',()=>{
  const times=storyboardTimes(90,16,[20,20.5,61]);
  assert.equal(times.length,16);assert.ok(times.includes(20.25));assert.ok(times.at(-1)>80);
  assert.deepEqual(times,[...new Set(times)].sort((a,b)=>a-b));
});

test('用真实 FFmpeg 将不同镜头和时间码合成一张 JPEG，并能补看指定区间',async t=>{
  if(spawnSync('ffmpeg',['-version']).status!==0)return t.skip('缺少 ffmpeg');
  const dir=mkdtempSync(join(tmpdir(),'bili-board-test-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const file=join(dir,'test.mp4');
  const generated=spawnSync('ffmpeg',['-v','error','-f','lavfi','-i','color=red:s=160x96:d=2','-f','lavfi','-i','color=blue:s=160x96:d=0.6','-f','lavfi','-i','color=green:s=160x96:d=2','-filter_complex','[0:v][1:v][2:v]concat=n=3:v=1:a=0','-c:v','mpeg4','-y',file],{timeout:9000});
  assert.equal(generated.status,0,generated.stderr?.toString());
  const base={filePath:file,tmpDir:dir,duration:4.6};
  const overview=await renderStoryboard({...base,count:9});
  assert.equal(overview.frames.length,9);assert.ok(overview.cuts>=2);assert.ok(overview.frames.some(x=>x.seconds>2&&x.seconds<2.6));
  assert.equal(overview.data.readUInt16BE(0),0xffd8);
  const zoom=await renderStoryboard({...base,count:4,range:{from:2,to:2.6}});
  assert.equal(zoom.frames.length,4);assert.ok(zoom.width/2>overview.width/3);assert.ok(zoom.frames.every(f=>f.seconds>2&&f.seconds<2.6));
  assert.deepEqual(readdirSync(dir),['test.mp4']);
});
