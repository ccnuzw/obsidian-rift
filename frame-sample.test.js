import test from 'node:test';
import assert from 'node:assert/strict';
import { FrameSample,reportText,SAMPLE_MS } from './frame-sample.js';

const meta={mode:'人机对战',quality:'流畅优先',motion:'简化动效',start:'01:05',width:821,height:341,pixelWidth:821,pixelHeight:341};

test('reports frame intervals and callback work separately after a full sample',()=>{
  const sample=new FrameSample();
  sample.start(meta);
  sample.frame(10,999);
  for (let i=1;i<=SAMPLE_MS/25;i++) sample.frame(10+i*25,i%4===0?9:2);
  assert.equal(sample.recording,null);
  const result=sample.outcome;
  assert.equal(result.seconds,30);
  assert.equal(result.fps,40);
  assert.equal(result.gap95,25);
  assert.equal(result.work95,9);
  assert.equal(result.slowFrames,0);
  assert.match(reportText(result),/画布 821×341 px/);
});

test('a pause produces a partial sample, including long frames, with no later data mixed in',()=>{
  const sample=new FrameSample();
  sample.start(meta);
  let now=0;
  for (let i=0;i<=120;i++) {
    sample.frame(now,2);
    now+=i%10===0?50:25;
  }
  sample.finish('对战已暂停');
  sample.frame(now+4000,100);
  assert.equal(sample.outcome.seconds,3.3);
  assert.equal(sample.outcome.reason,'对战已暂停');
  assert.equal(sample.outcome.slowFrames,12);
  assert.equal(sample.outcome.gap95,50);
  assert.equal(sample.outcome.work95,2);
});

test('discard an interrupted short sample and reset cleanly for the next attempt',()=>{
  const sample=new FrameSample();
  sample.start(meta);
  sample.frame(200,1);
  sample.frame(220,2);
  sample.finish('战场尺寸已变化');
  assert.deepEqual(sample.outcome,{reason:'战场尺寸已变化',tooShort:true});
  sample.start(meta);
  assert.equal(sample.outcome,null);
  for (let i=0;i<=120;i++) sample.frame(1200+i*25,3);
  sample.finish('手动结束');
  assert.equal(sample.outcome.seconds,3);
  assert.equal(sample.outcome.work95,3);
});
