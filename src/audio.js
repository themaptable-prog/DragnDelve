'use strict';

const SCORES={
  idle:{bpm:68,bass:[38,34,41,36],melody:[62,0,0,65,0,0,60,0,0,57,0,0,0,61,0,0],pads:[[0,7,15],[0,7,12],[0,7,13],[0,7,15]],pace:16,voices:1,tone:'triangle'},
  alert:{bpm:68,bass:[38,34,41,36],melody:[62,0,61,0,65,0,61,0,62,0,67,0,60,0,57,0],pads:[[0,7,13],[0,6,12],[0,7,15],[0,7,13]],pace:8,voices:2,tone:'sine'},
  combat:{bpm:86,bass:[38,34,41,36],melody:[62,62,0,65,67,65,61,0,62,0,69,67,65,61,60,0],pads:[[0,7,15],[0,7,13],[0,7,15],[0,7,10]],pace:4,voices:3,tone:'triangle'},
  victory:{bpm:68,bass:[38,41,36,34],melody:[62,0,69,0,65,0,0,67,65,0,62,0,60,0,57,0],pads:[[0,7,15],[0,7,16],[0,7,16],[0,7,14]],pace:12,voices:1,tone:'sine'},
  boss:{bpm:103,bass:[33,34,37,32],melody:[57,57,60,0,64,63,60,0,57,58,64,0,68,65,63,0],pads:[[0,7,13],[0,6,13],[0,7,15],[0,7,16]],pace:4,voices:4,tone:'triangle'},
  shop:{bpm:78,bass:[43,40,45,38],melody:[67,71,74,0,72,71,67,0,69,72,76,74,71,0,66,0],pads:[[0,7,16],[0,7,15],[0,7,15],[0,7,16]],pace:8,voices:1,tone:'triangle'},
  recover:{bpm:58,bass:[38,41,43,36],melody:[57,62,0,65,0,69,0,65,60,65,0,67,0,62,0,57],pads:[[0,7,15],[0,7,16],[0,7,14],[0,7,16]],pace:16,voices:1,tone:'sine'}
};

class DelveAudio {
  constructor() {
    this.mode='idle';
    this.phase=0;
    this.next=0;
    this.lastPlayed=new Map();
    this.musicVolume=0.42;
    this.soundVolume=0.61;
    this.muted=false;
  }

  async unlock() {
    if (!this.context) {
      const Audio=window.AudioContext||window.webkitAudioContext;
      if (!Audio) return;
      this.context=new Audio();
      this.music=this.context.createGain(); this.sound=this.context.createGain();
      const compressor=this.context.createDynamicsCompressor();
      compressor.threshold.value=-16;
      compressor.ratio.value=3;
      this.music.connect(compressor);this.sound.connect(compressor);compressor.connect(this.context.destination);
      this.noise=this.context.createBuffer(1,this.context.sampleRate*0.65,this.context.sampleRate);
      const data=this.noise.getChannelData(0);
      let v=0;
      for (let i=0;i<data.length;i++) {v=v*0.42+(Math.random()*2-1)*0.58;data[i]=v;}
      this.volume();
      this.timer=setInterval(()=>this.schedule(),80);
    }
    if (this.context.state!=='running') {
      try {await this.context.resume();} catch {}
    }
  }

  volume(music=this.musicVolume,sound=this.soundVolume,muted=this.muted) {
    this.musicVolume=music;
    this.soundVolume=sound;
    this.muted=muted;
    if (!this.context) return;
    this.music.gain.setTargetAtTime(muted?0:music*0.67,this.context.currentTime,0.13);
    this.sound.gain.setTargetAtTime(muted?0:sound*0.55,this.context.currentTime,0.13);
  }

  set(mode) {
    if (!SCORES[mode]||this.mode===mode) return;
    this.mode=mode;
    if (['boss','shop','recover'].includes(mode)) {
      this.phase=0;
    } else if (this.phase%2) {
      this.phase++;
    }
  }

  tone(bus,at,pitch,length,vol,type='sine',attack=0.026,filter=0,sweep=0) {
    const ctx=this.context, osc=ctx.createOscillator(), env=ctx.createGain();
    const hz=440*Math.pow(2,(pitch-69)/12);
    osc.type=type;
    osc.frequency.setValueAtTime(hz,at);
    if (sweep) osc.frequency.exponentialRampToValueAtTime(Math.max(19,hz*sweep),at+length*0.75);
    env.gain.setValueAtTime(0.0001,at);
    env.gain.exponentialRampToValueAtTime(Math.max(0.0002,vol),at+Math.min(attack,length*0.42));
    env.gain.exponentialRampToValueAtTime(0.0001,at+length);
    if (filter) {
      const lp=ctx.createBiquadFilter();lp.type='lowpass';lp.frequency.value=filter;
      osc.connect(lp);lp.connect(env);
    } else osc.connect(env);
    env.connect(bus);
    osc.start(at);osc.stop(at+length+0.02);
  }

  hiss(bus,at,length,volume,freq,mode='lowpass') {
    const ctx=this.context, source=ctx.createBufferSource(),env=ctx.createGain(),filter=ctx.createBiquadFilter();
    source.buffer=this.noise;filter.type=mode;filter.frequency.value=freq;
    env.gain.setValueAtTime(0.0001,at);
    env.gain.exponentialRampToValueAtTime(volume,at+0.012);
    env.gain.exponentialRampToValueAtTime(0.0001,at+length);
    source.connect(filter);filter.connect(env);env.connect(bus);source.start(at);source.stop(at+length+0.005);
  }

  schedule() {
    const ctx=this.context;
    if (!ctx||ctx.state!=='running') return;
    if (this.next<ctx.currentTime) this.next=ctx.currentTime+0.045;
    const music=SCORES[this.mode];
    while (this.next<ctx.currentTime+0.21) {
      const at=this.next, step=this.phase++, tick=step%16, bar=Math.floor(step/16)%4, val=music.melody[tick], root=music.bass[bar];
      const length=(60/music.bpm)/2;
      if (tick===0) {
        const chord=music.pads[bar];
        for (let i=0;i<chord.length;i++) {
          this.tone(this.music,at+0.022*i,root+chord[i],length*13,0.071-i*0.012,i===0?'sine':'triangle',0.26+i*0.18,560);
        }
        if (this.mode==='idle'||this.mode==='alert') this.hiss(this.music,at,0.60,0.018,380);
      }
      if (tick%music.pace===0) this.tone(this.music,at,root-9,length*(music.voices>=3?1.6:5.1),0.09+(music.voices-1)*0.022,'triangle',0.058,340);
      if (val) {
        const quiet=this.mode==='idle'||this.mode==='recover';
        this.tone(this.music,at,val+((this.mode==='shop'||this.mode==='recover')?12:0),length*(quiet?3.4:1.26),quiet?0.048:0.058,music.tone,0.032,1540);
        if (tick%4===0||this.mode==='shop') this.tone(this.music,at+0.032,val+12,length*1.65,0.018,'sine',0.035);
      }
      if (music.voices>=2 && [0,6,8,12].includes(tick)) this.tone(this.music,at,this.mode==='boss'?28:32,0.27,0.18,'sine',0.01,0,0.46);
      if (music.voices>=3&&tick%4===2) this.hiss(this.music,at,0.12,0.065,1290,'highpass');
      if (music.voices>=4&&tick%2===1) this.tone(this.music,at,root+7,0.29,0.06,'sawtooth',0.018,390,0.85);
      this.next+=length;
    }
  }

  event(e,listener) {
    if (!this.context || this.context.state!=='running') return;
    const qty=listener&&Number.isFinite(e.x)?Math.max(0.1,1-distance(listener,e)/700):1;
    if (qty<0.13 && !e.player) return;
    const at=this.context.currentTime+0.012;
    const cooldown={hit:0.067,loot:0.078,bow:0.083,hurt:0.12,heal:0.25,enemy:0.15,unready:0.24,alert:0.32}[e.type]||0.045;
    if (at-(this.lastPlayed.get(e.type)||-10)<cooldown) return;
    this.lastPlayed.set(e.type,at);
    const note=(p,l,v,type='sine',drop=0,offset=0)=>this.tone(this.sound,at+offset,p,l,v*qty,type,0.018,2000,drop);
    const noise=(l,v,f)=>this.hiss(this.sound,at,l,v*qty,f);
    switch (e.type) {
      case 'ultimate': {
        const pitches=[[36,48,55],[57,64,74],[48,55,72],[55,67,79]][e.hero];
        if(e.hero<2) noise(.61,.24,e.hero===0?390:1850);
        pitches.forEach((pitch,index)=>note(pitch,.9+e.stage*.14,.18-index*.032,e.hero===0?'triangle':'sine',.35,index*.105));
        break;
      }
      case 'cast':
        if (e.hero===0||e.hero===3&&e.slot===0) {noise(0.19,0.30,790);note(53,0.19,0.2,'triangle',0.55);}
        else if (e.hero===2) {note(63,0.28,0.14,'triangle',1.48);note(72,0.21,0.075,'sine',0.75);}
        else if (e.slot===1&&e.hero===3) {note(60,0.57,0.15);note(67,0.51,0.09);}
        else {noise(0.13,0.22,1400);note(66,0.13,0.09,'triangle',0.54);}
        break;
      case 'bow': noise(0.09,0.16,1980);note(68,0.11,0.08,'triangle',0.45);break;
      case 'fire': noise(0.42,0.39,475);note(36,0.38,0.23,'sine',0.53);break;
      case 'hit': noise(0.095,0.13,1180);note(46,0.10,0.10,'triangle',0.65);break;
      case 'hurt': note(42,0.28,0.20,'triangle',0.56);noise(0.12,0.21,430);break;
      case 'down': note(48,0.43,0.21,'triangle',0.48);note(40,0.39,0.12,'sine',0.56);break;
      case 'enemy': noise(0.14,0.14,550);note(38,0.28,0.102,'triangle',0.65);break;
      case 'wind': case 'boss': note(32,0.62,0.25,'triangle',0.54);note(41,0.56,0.10,'sawtooth',0.84);break;
      case 'alert': note(46,0.39,0.17,'sine',0.62);break;
      case 'heal': note(72,0.47,0.105);note(79,0.36,0.060,'sine',0,0.08);break;
      case 'loot': note(e.coin?87:76,0.16,0.14,'sine',0,0.00);note(e.coin?94:84,0.12,0.09,'sine',0,0.031);break;
      case 'break': noise(0.36,0.34,940);note(33,0.27,0.18,'triangle',0.53);break;
      case 'prop': if (e.water) {note(75,0.22,0.07,'sine',0.62);noise(0.10,0.10,1340);} else noise(0.095,0.12,500);break;
      case 'key': note(77,0.29,0.18);note(89,0.26,0.11,'triangle',0,0.09);break;
      case 'victory': case 'checkpoint': case 'chest': {
        const pitches=e.type==='victory'?[57,64,69,76]:e.type==='checkpoint'?[62,69,74]:[67,74,79];
        pitches.forEach((p,i)=>note(p,0.86-i*0.08,0.17-i*0.028,'sine',0,0.075*i));
        break;
      }
      case 'switch': case 'shop': note(76,0.16,0.18);note(81,0.15,0.09,'sine',0,0.055);break;
      case 'unready': note(53,0.10,0.075,'triangle',0.82);break;
      default: break;
    }
  }
}
