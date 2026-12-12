const MAX_VOICES=28,ROUTINE_VOICES=16,MAX_DISTANCE=680;
const PRIORITY_CUES=new Set(['guardian','guardianWarn','tremor','towerLock','towerShot','kill','death','win','lose']);

const CUES={
  start:{tones:[[220,330,.18,0],[330,495,.22,.07]],air:[.11,.18]},
  melee:{tones:[[178,72,.09,0]],noise:[1100,260,.075,0],metal:[620,.085,.015]},
  bow:{tones:[[520,190,.085,0]],noise:[2600,700,.06,0],air:[.055,.08]},
  bolt:{tones:[[760,310,.13,0]],noise:[4200,1200,.075,0],air:[.08,.1]},
  impact:{tones:[[138,66,.11,0],[360,185,.07,.018]],noise:[900,120,.095,0],metal:[510,.11,.012]},
  heavy:{tones:[[156,54,.21,0],[445,168,.12,.017]],noise:[1250,110,.13,0],metal:[690,.15,.01]},
  block:{tones:[[410,245,.11,0]],noise:[1700,420,.07,0],metal:[760,.15,0]},
  skill:{tones:[[330,690,.17,0],[610,980,.12,.035]],air:[.12,.17]},
  rain:{tones:[[345,144,.105,0]],noise:[2800,400,.125,0],metal:[690,.085,.018]},
  ultimate:{tones:[[116,58,.31,0],[390,840,.29,.045]],noise:[720,90,.22,0],metal:[330,.32,.025],air:[.18,.28]},
  buy:{tones:[[520,680,.105,0],[690,910,.12,.055]],metal:[980,.08,.02]},
  heal:{tones:[[390,560,.2,0],[570,810,.19,.07]],air:[.14,.22]},
  level:{tones:[[430,545,.16,0],[545,660,.18,.055],[660,880,.2,.11]],air:[.12,.2]},
  kill:{tones:[[184,300,.16,0],[420,620,.18,.055]],noise:[1300,240,.09,0],metal:[690,.17,.03]},
  death:{tones:[[245,110,.22,0],[205,82,.3,.06]],noise:[540,75,.18,0]},
  rejoin:{tones:[[330,440,.13,0],[495,660,.22,.065]],metal:[920,.12,.08]},
  guardian:{tones:[[120,58,.34,0],[240,510,.36,.07]],noise:[650,70,.24,0],metal:[280,.3,.035]},
  guardianWarn:{tones:[[188,345,.29,0],[278,560,.37,.24]],metal:[560,.32,.36]},
  tremor:{tones:[[82,42,.36,0],[168,61,.24,.02]],noise:[290,45,.31,0]},
  tower:{tones:[[154,48,.31,0],[258,105,.24,.05]],noise:[520,65,.18,0],metal:[225,.28,.02]},
  towerLock:{tones:[[320,410,.16,0],[470,620,.18,.15]],metal:[730,.11,0]},
  towerShot:{tones:[[215,85,.16,0]],noise:[1550,200,.14,0],metal:[465,.12,0]},
  win:{tones:[[390,520,.23,0],[490,655,.25,.08],[655,785,.31,.16]],air:[.18,.3],metal:[1040,.18,.13]},
  lose:{tones:[[325,255,.25,0],[238,140,.34,.085]],noise:[430,80,.2,.03]},
  select:{tones:[[470,650,.09,0]],air:[.045,.08]},
  recall:{tones:[[350,520,.17,0],[520,780,.22,.055]],air:[.18,.25],metal:[880,.13,.08]},
  equip:{tones:[[610,760,.08,0]],noise:[2200,580,.05,0],metal:[920,.11,.018]},
  ping:{tones:[[820,1180,.09,0],[1180,940,.08,.055]],air:[.05,.08]},
};

// Public API: enable(on) is the user-gesture gate; play(name,cue?,listener?) is safe before/after it.
// mix({effects,ambience,active}) updates independent 0..1 buses; omitted fields retain their values.
// Defaults: effects .7, ambience .35, active false. Repeated enable/mix calls are idempotent and bounded.
export class BattleAudio {
  constructor(){
    this.effects=.7;
    this.ambience=.35;
    this.active=false;
    this.enabled=false;
    this.voices=0;
    this.noise=null;
  }

  async enable(on){
    this.enabled=!!on;
    if(!on){
      this._applyMix();
      return;
    }
    if(typeof AudioContext==='undefined') return;
    if(!this.context) this._createContext();
    try{
      if(this.context.state==='suspended') await this.context.resume();
    }catch{
      return;
    }
    this._ensureAmbience();
    this._applyMix();
  }

  mix({effects,ambience,active}={}){
    if(Number.isFinite(effects)) this.effects=Math.max(0,Math.min(1,effects));
    if(Number.isFinite(ambience)) this.ambience=Math.max(0,Math.min(1,ambience));
    if(typeof active==='boolean') this.active=active;
    this._applyMix();
  }

  play(name,cue,listener){
    const c=this.context,spec=CUES[name];
    if(!c||c.state!=='running'||!this.enabled||!spec||this.effects<=0) return;
    const priority=PRIORITY_CUES.has(name),limit=priority?MAX_VOICES:ROUTINE_VOICES;
    if(this.voices>=limit) return;

    const dx=cue&&listener&&Number.isFinite(cue.x)&&Number.isFinite(listener.x)?cue.x-listener.x:0;
    const dy=cue&&listener&&Number.isFinite(cue.y)&&Number.isFinite(listener.y)?cue.y-listener.y:0;
    const distance=Math.hypot(dx,dy);
    if(distance>MAX_DISTANCE) return;

    const spatial=1/(1+(distance/235)**2),at=c.currentTime;
    const pan=c.createStereoPanner(),gain=c.createGain();
    pan.pan.setValueAtTime(Math.max(-.92,Math.min(.92,dx/430)),at);
    gain.gain.setValueAtTime((priority?1.05:.9)*spatial,at);
    gain.connect(pan).connect(this.fxBus);

    let parts=0;
    const done=(node,env,filter)=>{
      parts++;
      this.voices++;
      node.onended=()=>{
        node.disconnect();env.disconnect();filter?.disconnect();
        this.voices=Math.max(0,this.voices-1);
        if(--parts===0){gain.disconnect();pan.disconnect();}
      };
    };

    for(const [from,to,duration,delay] of spec.tones||[]){
      if(this.voices>=limit) break;
      const osc=c.createOscillator(),env=c.createGain(),t=at+delay;
      osc.type=from<200?'triangle':'sine';
      osc.frequency.setValueAtTime(from,t);
      osc.frequency.exponentialRampToValueAtTime(Math.max(20,to),t+duration);
      env.gain.setValueAtTime(.0001,t);
      env.gain.exponentialRampToValueAtTime(.11,t+.008);
      env.gain.exponentialRampToValueAtTime(.0001,t+duration);
      osc.connect(env).connect(gain);
      done(osc,env);
      osc.start(t);
      osc.stop(t+duration+.012);
    }

    if(spec.noise&&this.voices<limit){
      const [high,low,duration,delay]=spec.noise,t=at+delay;
      const src=c.createBufferSource(),filter=c.createBiquadFilter(),env=c.createGain();
      src.buffer=this.noise;
      filter.type='bandpass';
      filter.Q.value=.7;
      filter.frequency.setValueAtTime(high,t);
      filter.frequency.exponentialRampToValueAtTime(Math.max(40,low),t+duration);
      env.gain.setValueAtTime(.0001,t);
      env.gain.exponentialRampToValueAtTime(.13,t+.004);
      env.gain.exponentialRampToValueAtTime(.0001,t+duration);
      src.connect(filter).connect(env).connect(gain);
      done(src,env,filter);
      src.start(t);
      src.stop(t+duration+.01);
    }

    if(spec.metal&&this.voices<limit){
      const [freq,duration,delay]=spec.metal,t=at+delay;
      const osc=c.createOscillator(),filter=c.createBiquadFilter(),env=c.createGain();
      osc.type='triangle';
      osc.frequency.setValueAtTime(freq,t);
      osc.frequency.exponentialRampToValueAtTime(freq*.72,t+duration);
      filter.type='bandpass';
      filter.frequency.value=freq*1.7;
      filter.Q.value=5;
      env.gain.setValueAtTime(.0001,t);
      env.gain.exponentialRampToValueAtTime(.07,t+.003);
      env.gain.exponentialRampToValueAtTime(.0001,t+duration);
      osc.connect(filter).connect(env).connect(gain);
      done(osc,env,filter);
      osc.start(t);
      osc.stop(t+duration+.01);
    }

    if(spec.air&&this.voices<limit){
      const [delay,duration]=spec.air,t=at+delay;
      const src=c.createBufferSource(),filter=c.createBiquadFilter(),env=c.createGain();
      src.buffer=this.noise;
      filter.type='highpass';
      filter.frequency.value=2800;
      env.gain.setValueAtTime(.0001,t);
      env.gain.exponentialRampToValueAtTime(.035,t+.015);
      env.gain.exponentialRampToValueAtTime(.0001,t+duration);
      src.connect(filter).connect(env).connect(gain);
      done(src,env,filter);
      src.start(t);
      src.stop(t+duration+.01);
    }

    if(parts===0){gain.disconnect();pan.disconnect();}
  }

  _createContext(){
    const c=this.context=new AudioContext();
    this.master=c.createGain();
    this.fxBus=c.createGain();
    this.ambBus=c.createGain();
    this.fxBus.connect(this.master);
    this.ambBus.connect(this.master);
    const limiter=c.createDynamicsCompressor();
    limiter.threshold.value=-13;limiter.knee.value=8;limiter.ratio.value=8;limiter.attack.value=.003;limiter.release.value=.19;
    this.master.connect(limiter).connect(c.destination);
    this.master.gain.value=0;
    this.fxBus.gain.value=this.effects;
    this.ambBus.gain.value=0;

    const length=Math.max(1,Math.floor(c.sampleRate*2));
    const buffer=c.createBuffer(1,length,c.sampleRate),data=buffer.getChannelData(0);
    let brown=0;
    for(let i=0;i<length;i++){
      const white=Math.random()*2-1;
      brown=(brown+.018*white)/1.018;
      data[i]=Math.max(-1,Math.min(1,brown*3.1+white*.16));
    }
    this.noise=buffer;
  }

  _ensureAmbience(){
    if(this.wind||!this.context) return;
    const c=this.context;

    this.wind=c.createBufferSource();
    this.wind.buffer=this.noise;
    this.wind.loop=true;
    const windFilter=c.createBiquadFilter(),windGain=c.createGain();
    windFilter.type='bandpass';
    windFilter.frequency.value=620;
    windFilter.Q.value=.45;
    windGain.gain.value=.12;
    this.wind.connect(windFilter).connect(windGain).connect(this.ambBus);

    this.river=c.createBufferSource();
    this.river.buffer=this.noise;
    this.river.loop=true;
    const riverFilter=c.createBiquadFilter(),riverGain=c.createGain();
    riverFilter.type='highpass';
    riverFilter.frequency.value=900;
    riverGain.gain.value=.055;
    this.river.connect(riverFilter).connect(riverGain).connect(this.ambBus);

    this.airTone=c.createOscillator();
    const airGain=c.createGain();
    this.airTone.type='sine';
    this.airTone.frequency.value=118;
    airGain.gain.value=.012;
    this.airTone.connect(airGain).connect(this.ambBus);

    const now=c.currentTime;
    this.wind.start(now);
    this.river.start(now+.23);
    this.airTone.start(now);
  }

  _applyMix(){
    const c=this.context;
    if(!c) return;
    const now=c.currentTime,fade=.22;
    const masterTarget=this.enabled?1:0;
    const ambienceTarget=this.enabled&&this.active?this.ambience:0;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setTargetAtTime(masterTarget,now,fade/3);
    this.fxBus.gain.cancelScheduledValues(now);
    this.fxBus.gain.setTargetAtTime(this.effects,now,.045);
    this.ambBus.gain.cancelScheduledValues(now);
    this.ambBus.gain.setTargetAtTime(ambienceTarget,now,fade);
  }
}
