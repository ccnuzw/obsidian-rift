export const SAMPLE_MS=30_000;
const MIN_MS=3_000, MAX_FRAMES=8192;
const round=n=>Math.round(n*100)/100;
const percentile=(sorted,p)=>round(sorted[Math.max(0,Math.ceil(sorted.length*p)-1)]);

export class FrameSample {
  start(meta) {
    this.recording={meta,first:null,last:null,gaps:[],work:[]};
    this.outcome=null;
  }

  frame(timestamp,workMs) {
    const sample=this.recording;
    if (!sample) return;
    if (sample.first===null) {
      sample.first=sample.last=timestamp;
      return;
    }
    if (timestamp<=sample.last) return;
    sample.gaps.push(timestamp-sample.last);
    sample.work.push(workMs);
    sample.last=timestamp;
    if (timestamp-sample.first>=SAMPLE_MS) this.finish('完成');
    else if (sample.gaps.length>=MAX_FRAMES) this.finish('达到采样上限');
  }

  finish(reason) {
    const sample=this.recording;
    if (!sample) return;
    this.recording=null;
    const elapsed=sample.last-sample.first;
    if (elapsed<MIN_MS||sample.gaps.length<12) {
      this.outcome={reason,tooShort:true};
      return;
    }
    const slow=sample.gaps.filter(n=>n>33.4).length;
    sample.gaps.sort((a,b)=>a-b);
    sample.work.sort((a,b)=>a-b);
    this.outcome={reason,meta:sample.meta,seconds:round(elapsed/1000),frames:sample.gaps.length,
      fps:round(sample.gaps.length*1000/elapsed),gap50:percentile(sample.gaps,.5),gap95:percentile(sample.gaps,.95),
      slowFrames:slow,work95:percentile(sample.work,.95)};
  }
}

export function reportText(sample) {
  const m=sample.meta;
  return [
    '曜石峡谷｜本地对局性能',
    `${m.mode} · ${m.quality} · ${m.motion} · 局内 ${m.start} 起`,
    `战场 ${round(m.width)}×${round(m.height)} CSS px；画布 ${m.pixelWidth}×${m.pixelHeight} px`,
    `${sample.reason}｜${sample.seconds} 秒 · ${sample.frames} 帧 · 平均 ${sample.fps} FPS`,
    `帧间隔：p50 ${sample.gap50} ms；p95 ${sample.gap95} ms；超过 33.4 ms：${sample.slowFrames} 帧`,
    `游戏回调耗时：p95 ${sample.work95} ms（不含 GPU 执行与屏幕呈现）`,
  ].join('\n');
}
