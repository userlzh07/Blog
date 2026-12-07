import {midiToHz} from './dsp.js'
export function demoAudio(kind='melody',sampleRate=22050){
  const duration=kind==='vibrato'?8:16,samples=new Float32Array(duration*sampleRate)
  const melody=[60,62,64,67,69,67,64,62,60,64,67,72,71,69,67,60],chords=[[48,52,55],[45,48,52],[53,57,60],[43,47,50]]
  let phase=0
  for(let i=0;i<samples.length;i++){
    const t=i/sampleRate
    if(kind==='vibrato'){
      const cents=30*Math.sin(2*Math.PI*5*t),hz=440*2**(cents/1200);phase+=2*Math.PI*hz/sampleRate
      samples[i]=.25*Math.sin(phase)*Math.min(1,t/.05,(duration-t)/.05)
    }else if(kind==='chords'){
      const chord=chords[Math.min(3,Math.floor(t/4))],local=t%4,fade=Math.min(1,local/.03,(4-local)/.04)
      samples[i]=fade*chord.reduce((sum,m)=>sum+.1*Math.sin(2*Math.PI*midiToHz(m)*t),0)
    }else{
      const midi=melody[Math.min(15,Math.floor(t))],local=t%1,fade=Math.max(0,Math.min(1,local/.02,(.85-local)/.06))
      samples[i]=.23*Math.sin(2*Math.PI*midiToHz(midi)*t)*fade
      // Fixed 120 BPM click track; original melody contains quiet gaps.
      const beat=t%.5;if(beat<.025)samples[i]+=.28*Math.exp(-beat*160)*Math.sin(2*Math.PI*1700*beat)
    }
  }
  return {samples,sampleRate,duration,name:{melody:'演示：C 大调旋律 + 120 BPM',chords:'演示：C–Am–F–G 和弦',vibrato:'演示：A4 · 5 Hz / ±30 音分颤音'}[kind]}
}
