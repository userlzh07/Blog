import {resampleMono,yinPitch,hzToMidi,spectrum,spectralFeatures,chromaFromSpectrum,chordCandidates,keyCandidates,estimateTempo,segmentNotes,vocalMetrics,median} from '../lib/music/dsp.js'

self.onmessage=event=>{
  const {samples,sampleRate,offset=0,options={}}=event.data
  try {
    const sr=11025,data=resampleMono(samples,sampleRate,sr),hop=256,frameSize=options.profile==='bass'?2048:1024,fftSize=4096,frames=[],spectra=[],chromaTotal=Array(12).fill(0),chordWindows=[]
    let clipped=0,peak=0,sum=0
    for(const value of samples){if(Math.abs(value)>=.999)clipped++;peak=Math.max(peak,Math.abs(value));sum+=value*value}
    const features=[]
    const chordHop=Math.round(sr*.5)
    for(let at=0;at+frameSize<=data.length;at+=hop){
      const pitch=yinPitch(data.subarray(at,at+frameSize),sr,options)
      frames.push({time:offset+(at+frameSize/2)/sr,hz:pitch.hz,midi:pitch.hz?hzToMidi(pitch.hz,options.tuning||440):null,confidence:pitch.confidence,rms:pitch.rms})
      if(frames.length%80===0)self.postMessage({type:'progress',progress:Math.round(at/data.length*65),label:'单旋律音高轨迹'})
    }
    self.postMessage({type:'progress',progress:68,label:'和声与频谱'})
    for(let at=0;at+fftSize<=data.length;at+=chordHop){
      const mag=spectrum(data.subarray(at,at+fftSize)),chroma=chromaFromSpectrum(mag,sr,fftSize,options.tuning||440),feature=spectralFeatures(mag,sr,fftSize)
      const window={start:offset+at/sr,end:offset+Math.min(data.length,at+chordHop)/sr,chroma,candidates:chordCandidates(chroma)}
      chordWindows.push(window);chroma.forEach((v,i)=>chromaTotal[i]+=v);features.push(feature)
      const bins=Array.from({length:184},(_,i)=>{
        const lo=Math.max(1,Math.floor(27.5*2**(i/24)*fftSize/sr)),hi=Math.min(mag.length-1,Math.ceil(27.5*2**((i+1)/24)*fftSize/sr));let max=0
        for(let k=lo;k<=hi;k++)max=Math.max(max,mag[k]);return Math.max(-90,20*Math.log10(max+1e-8))
      })
      spectra.push({time:offset+at/sr,bins})
    }
    const chords=[]
    for(const window of chordWindows){const best=window.candidates[0];if(!best || best.score<.6)continue;const previous=chords.at(-1);if(previous && previous.label===best.label && window.start-previous.end<.1){previous.end=window.end;previous.scores.push(best.score)}else chords.push({...best,start:window.start,end:window.end,scores:[best.score],alternative:window.candidates[1]?.label})}
    const tempo=estimateTempo(data,sr);tempo.beats=tempo.beats.map(t=>t+offset);delete tempo.onsets
    const notes=segmentNotes(frames,{minDuration:options.minDuration||.1,hopSeconds:hop/sr}),vocal=vocalMetrics(frames,notes,data.length/sr)
    self.postMessage({type:'result',result:{frames,notes,chords:chords.map(c=>({...c,score:median(c.scores),scores:undefined})),tempo,keys:keyCandidates(chromaTotal),chroma:chromaTotal,spectra,spectralMinHz:27.5,vocal,signal:{rmsDb:20*Math.log10(Math.sqrt(sum/samples.length)+1e-12),peakDb:20*Math.log10(peak+1e-12),clippedShare:clipped/samples.length,centroid:median(features.map(f=>f.centroid).filter(Number.isFinite)),flatness:median(features.map(f=>f.flatness).filter(Number.isFinite)),highRatio:median(features.map(f=>f.highRatio).filter(Number.isFinite))},offset,duration:data.length/sr,engine:'YIN + FFT/chroma'}})
  }catch(error){self.postMessage({type:'error',message:error.message||'分析失败'})}
}
