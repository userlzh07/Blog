// Local DSP helpers. YIN follows de Cheveigné & Kawahara (2002).
// All confidence fields are signal/template scores, not calibrated probabilities.
export const NOTE_NAMES = ['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B']
export const midiToHz = (midi, tuning = 440) => tuning * 2 ** ((midi - 69) / 12)
export const hzToMidi = (hz, tuning = 440) => hz > 0 ? 69 + 12 * Math.log2(hz / tuning) : null
export const noteName = midi => Number.isFinite(midi) ? `${NOTE_NAMES[((Math.round(midi) % 12) + 12) % 12]}${Math.floor(Math.round(midi) / 12) - 1}` : '—'
export const median = values => quantile(values, .5)
export function quantile(values, p) {
  if (!values.length) return null
  const sorted = [...values].sort((a,b) => a-b), at = (sorted.length-1)*p, lo = Math.floor(at)
  return sorted[lo] + (sorted[Math.min(lo+1,sorted.length-1)]-sorted[lo])*(at-lo)
}
export function resampleMono(input, fromRate, toRate = 11025) {
  if (!input.length) return new Float32Array()
  const ratio = fromRate / toRate, n = Math.floor(input.length / ratio), output = new Float32Array(n)
  for (let i=0;i<n;i++) {
    if (ratio >= 1) { // box anti-alias filter; sufficient for the analysis band, not mastering.
      const a = Math.floor(i*ratio), b = Math.max(a+1, Math.floor((i+1)*ratio))
      let total = 0; for(let k=a;k<b && k<input.length;k++) total += input[k]
      output[i] = total / (b-a)
    } else {
      const at=i*ratio, lo=Math.floor(at), t=at-lo
      output[i] = input[lo]*(1-t)+input[Math.min(input.length-1,lo+1)]*t
    }
  }
  return output
}
export function yinPitch(frame, sampleRate, {minHz=65,maxHz=1200,threshold=.13,gateDb=-50}={}) {
  const half = Math.floor(frame.length/2), maxLag=Math.min(half-1,Math.ceil(sampleRate/minHz)), minLag=Math.max(2,Math.floor(sampleRate/maxHz))
  let mean=0, energy=0
  for(const value of frame) { mean+=value; energy+=value*value }
  mean/=frame.length
  const rms=Math.sqrt(energy/frame.length)
  if (!Number.isFinite(rms) || rms < 10**(gateDb/20) || maxLag<=minLag) return {hz:null,confidence:0,rms}
  const difference=new Float64Array(maxLag+1), cmnd=new Float64Array(maxLag+1)
  cmnd[0]=1
  let cumulative=0, selected=-1, best=1
  for(let lag=1;lag<=maxLag;lag++) {
    let sum=0
    for(let i=0;i<half;i++) { const delta=(frame[i]-mean)-(frame[i+lag]-mean); sum+=delta*delta }
    difference[lag]=sum; cumulative+=sum
    cmnd[lag]=cumulative>1e-15?sum*lag/cumulative:1
  }
  for(let lag=minLag;lag<maxLag;lag++) {
    if(cmnd[lag]<best) {best=cmnd[lag];selected=lag}
    if(cmnd[lag]<threshold) { while(lag+1<=maxLag && cmnd[lag+1]<cmnd[lag]) lag++; selected=lag;break }
  }
  if(selected<0 || cmnd[selected]>.3) return {hz:null,confidence:0,rms}
  let lag=selected
  if(selected>1 && selected<maxLag) {
    const a=cmnd[selected-1], b=cmnd[selected], c=cmnd[selected+1], denominator=a-2*b+c
    if(Math.abs(denominator)>1e-12) lag+=Math.max(-.5,Math.min(.5,.5*(a-c)/denominator))
  }
  const hz=sampleRate/lag
  return {hz:hz>=minHz && hz<=maxHz?hz:null,confidence:Math.max(0,1-cmnd[selected]),rms}
}
export function spectrum(frame) {
  const n=frame.length
  if(n<2 || (n&(n-1))) throw new Error('FFT length must be a power of two')
  const real=new Float64Array(n), imaginary=new Float64Array(n)
  for(let i=0;i<n;i++) real[i]=frame[i]*(.5-.5*Math.cos(2*Math.PI*i/(n-1)))
  for(let i=1,j=0;i<n;i++) {
    let bit=n>>1
    for(;j&bit;bit>>=1) j^=bit
    j^=bit
    if(i<j) [real[i],real[j]]=[real[j],real[i]]
  }
  for(let size=2;size<=n;size<<=1) {
    const angle=-2*Math.PI/size, wr=Math.cos(angle), wi=Math.sin(angle)
    for(let start=0;start<n;start+=size) {
      let ur=1,ui=0
      for(let j=0;j<size/2;j++) {
        const a=start+j,b=a+size/2,tr=ur*real[b]-ui*imaginary[b],ti=ur*imaginary[b]+ui*real[b]
        real[b]=real[a]-tr;imaginary[b]=imaginary[a]-ti;real[a]+=tr;imaginary[a]+=ti
        const next=ur*wr-ui*wi;ui=ur*wi+ui*wr;ur=next
      }
    }
  }
  return Float32Array.from({length:n/2},(_,i)=>2*Math.hypot(real[i],imaginary[i])/n)
}
export function spectralFeatures(magnitudes, sampleRate, fftSize) {
  let sum=0, weighted=0, logs=0, bands=0, high=0
  for(let i=1;i<magnitudes.length;i++) {
    const f=i*sampleRate/fftSize,p=magnitudes[i]**2
    if(f<70 || f>5000) continue
    sum+=p; weighted+=p*f; logs+=Math.log(p+1e-15); bands++
    if(f>=2000) high+=p
  }
  return {centroid:sum>1e-12?weighted/sum:null,flatness:sum>1e-12?Math.exp(logs/Math.max(1,bands))/(sum/bands):null,highRatio:sum>1e-12?high/sum:null}
}
export function chromaFromSpectrum(magnitudes,sampleRate,fftSize,tuning=440) {
  const chroma=new Float64Array(12)
  for(let bin=2;bin<magnitudes.length-1;bin++) {
    const f=bin*sampleRate/fftSize, m=magnitudes[bin]
    if(f<65 || f>4000 || m<.0001 || m<magnitudes[bin-1] || m<magnitudes[bin+1]) continue
    const a=Math.log(magnitudes[bin-1]+1e-12),b=Math.log(m+1e-12),c=Math.log(magnitudes[bin+1]+1e-12)
    const correction=Math.abs(a-2*b+c)>1e-9?.5*(a-c)/(a-2*b+c):0
    const midi=hzToMidi((bin+Math.max(-.5,Math.min(.5,correction)))*sampleRate/fftSize,tuning)
    const note=Math.round(midi),weight=Math.max(.1,1-Math.abs(midi-note)*1.5)
    chroma[(note%12+12)%12]+=m**.7*weight/Math.sqrt(1+f/1500)
  }
  return Array.from(chroma)
}
const CHORDS=[['',[0,4,7]],['m',[0,3,7]],['7',[0,4,7,10]],['maj7',[0,4,7,11]],['m7',[0,3,7,10]],['sus2',[0,2,7]],['sus4',[0,5,7]],['dim',[0,3,6]],['aug',[0,4,8]]]
export function chordCandidates(chroma) {
  const norm=Math.hypot(...chroma)
  if(norm<.003) return []
  const result=[]
  for(let root=0;root<12;root++) for(const [suffix,intervals] of CHORDS) {
    const dot=intervals.reduce((total,interval)=>total+chroma[(root+interval)%12],0)
    result.push({label:NOTE_NAMES[root]+suffix,root,score:dot/(norm*Math.sqrt(intervals.length))})
  }
  return result.sort((a,b)=>b.score-a.score).slice(0,3)
}
const KEY_PROFILES={major:[6.35,2.23,3.48,2.33,4.38,4.09,2.52,5.19,2.39,3.66,2.29,2.88],minor:[6.33,2.68,3.52,5.38,2.6,3.53,2.54,4.75,3.98,2.69,3.34,3.17]}
export function keyCandidates(chroma) {
  if(Math.hypot(...chroma)<.003)return []
  const strongest=Math.max(...chroma)
  if(chroma.filter(v=>v>=strongest*.08).length<4)return []
  const center=chroma.reduce((a,b)=>a+b,0)/12,x=chroma.map(v=>v-center),out=[]
  for(let root=0;root<12;root++) for(const [mode,profile] of Object.entries(KEY_PROFILES)) {
    const mean=profile.reduce((a,b)=>a+b,0)/12,y=chroma.map((_,i)=>profile[(i-root+12)%12]-mean)
    const score=x.reduce((s,v,i)=>s+v*y[i],0)/(Math.hypot(...x)*Math.hypot(...y)||1)
    out.push({root,mode,label:`${NOTE_NAMES[root]} ${mode==='major'?'大调':'小调'}`,score})
  }
  return out.sort((a,b)=>b.score-a.score).slice(0,3)
}
export function estimateTempo(samples,sampleRate,{minBpm=50,maxBpm=210}={}) {
  const hop=128,window=256,envelope=[]
  let previous=0
  for(let at=0;at+window<=samples.length;at+=hop) {
    let energy=0,transient=0;for(let i=0;i<window;i++){energy+=samples[at+i]**2;const previousSample=at+i>0?samples[at+i-1]:0;const beforePrevious=at+i>1?samples[at+i-2]:0;transient+=(samples[at+i]-2*previousSample+beforePrevious)**2}
    const value=Math.log1p(300*(.02*Math.sqrt(energy/window)+Math.sqrt(transient/window)));envelope.push(Math.max(0,value-previous));previous=value
  }
  const max=Math.max(0,...envelope),peakCount=envelope.filter((v,i)=>v>max*.2 && v>(envelope[i-1]||0) && v>=(envelope[i+1]||0)).length
  if(max<.01 || peakCount<4 || samples.length/sampleRate<3) return {bpm:null,candidates:[],beats:[],onsets:envelope}
  const mean=envelope.reduce((a,b)=>a+b,0)/envelope.length,x=envelope.map(v=>v-mean),fps=sampleRate/hop
  const minLag=Math.floor(fps*60/maxBpm),maxLag=Math.min(Math.ceil(fps*60/minBpm),Math.floor(x.length/3)),scores=[]
  for(let lag=minLag;lag<=maxLag;lag++) {
    let dot=0,a=0,b=0
    for(let i=lag;i<x.length;i++){dot+=x[i]*x[i-lag];a+=x[i]**2;b+=x[i-lag]**2}
    scores[lag]=dot/Math.sqrt(a*b||1)
  }
  const candidates=[]
  for(let lag=minLag+1;lag<maxLag;lag++) if(scores[lag]>0.08 && scores[lag]>=scores[lag-1] && scores[lag]>=scores[lag+1]) {
    const a=scores[lag-1],b=scores[lag],c=scores[lag+1],delta=Math.abs(a-2*b+c)>1e-9?.5*(a-c)/(a-2*b+c):0
    const bpm=60*fps/(lag+Math.max(-.5,Math.min(.5,delta)))
    candidates.push({bpm,score:b,rank:b*Math.exp(-.18*Math.log2(bpm/120)**2)})
  }
  // A regular onset train supplies independent evidence against half-time aliases.
  const peakTimes=[]
  for(let i=1;i<envelope.length-1;i++)if(envelope[i]>max*.25&&envelope[i]>envelope[i-1]&&envelope[i]>=envelope[i+1]&&(!peakTimes.length||i-peakTimes.at(-1)>fps*.12))peakTimes.push(i)
  const gaps=peakTimes.slice(1).map((v,i)=>(v-peakTimes[i])/fps),gap=median(gaps)
  if(gaps.length>=4&&gap>0&&gaps.filter(v=>Math.abs(v-gap)<gap*.12).length/gaps.length>.8){const onsetBpm=60/gap;for(const c of candidates)if(Math.abs(c.bpm-onsetBpm)<onsetBpm*.06)c.rank*=1.85}
  candidates.sort((a,b)=>b.rank-a.rank)
  const chosen=candidates[0]
  if(!chosen)return {bpm:null,candidates:[],beats:[],onsets:envelope}
  const period=fps*60/chosen.bpm
  let bestPhase=0,bestScore=-Infinity
  for(let phase=0;phase<period;phase+=.5){let score=0;for(let at=phase;at<envelope.length;at+=period)score+=envelope[Math.round(at)]||0;if(score>bestScore){bestScore=score;bestPhase=phase}}
  const beats=[];for(let at=bestPhase;at<envelope.length;at+=period)beats.push(at/fps)
  return {bpm:chosen.bpm,candidates:candidates.slice(0,5),beats,onsets:envelope}
}
export function segmentNotes(frames,{confidence=.78,minDuration=.1,hopSeconds=.0232,onsets=[]}={}) {
  const notes=[],attacks=onsets.filter(Number.isFinite).sort((a,b)=>a-b);let current=null,attackIndex=0,lastAttack=-Infinity
  function finish(){if(current && current.end-current.start>=minDuration){const midi=median(current.values);notes.push({id:`note-${notes.length}`,start:current.start,end:current.end,midi:Math.round(midi),detectedMidi:midi,confidence:median(current.confidences),velocity:90})}current=null}
  for(let i=0;i<frames.length;i++) {
    const frame=frames[i]
    let newAttack=false
    while(attackIndex<attacks.length&&attacks[attackIndex]<=frame.time){lastAttack=attacks[attackIndex++];newAttack=true}
    if(newAttack&&current&&lastAttack-current.start>=minDuration&&frame.time-lastAttack<=hopSeconds*1.5){current.end=Math.min(current.end,lastAttack);finish()}
    if(frame.midi===null || frame.confidence<confidence){if(current && frame.time-current.end>hopSeconds*2.1)finish();continue}
    const nearby=frames.slice(Math.max(0,i-1),i+2).filter(f=>f.midi!==null && f.confidence>=confidence).map(f=>f.midi)
    const midi=Math.round(median(nearby)), center=current?Math.round(median(current.values.slice(-7))):null
    if(current && (midi!==center || frame.time-current.end>hopSeconds*2.1))finish()
    if(!current)current={start:Math.max(0,frame.time-lastAttack<=.12?lastAttack:frame.time-hopSeconds/2),end:frame.time+hopSeconds/2,values:[],confidences:[]}
    current.end=frame.time+hopSeconds/2;current.values.push(frame.midi);current.confidences.push(frame.confidence)
  }
  finish();return notes
}
export function vibratoMetrics(frames) {
  if(frames.length<40)return null
  const dt=median(frames.slice(1).map((f,i)=>f.time-frames[i].time)),values=frames.map(f=>f.midi*100), n=values.length
  if(!dt || frames.some(f=>!Number.isFinite(f.midi)))return null
  const mean=values.reduce((a,b)=>a+b,0)/n,mid=(n-1)/2
  const slope=values.reduce((s,v,i)=>s+(i-mid)*(v-mean),0)/(n*(n*n-1)/12)
  const x=values.map((v,i)=>v-mean-slope*(i-mid)),extent=(quantile(x,.95)-quantile(x,.05))/2
  if(extent<10 || extent>150)return null
  const minLag=Math.max(2,Math.floor(1/(dt*9))),maxLag=Math.min(Math.ceil(1/(dt*3)),Math.floor(n/3)),scores=[]
  for(let lag=minLag;lag<=maxLag;lag++){let dot=0,a=0,b=0;for(let i=lag;i<n;i++){dot+=x[i]*x[i-lag];a+=x[i]**2;b+=x[i-lag]**2}scores[lag]=dot/Math.sqrt(a*b||1)}
  let best=-1
  for(let lag=minLag+1;lag<maxLag;lag++)if(scores[lag]>.5 && scores[lag]>=scores[lag-1] && scores[lag]>=scores[lag+1] && (best<0 || scores[lag]>scores[best]))best=lag
  if(best<0)return null
  const a=scores[best-1],b=scores[best],c=scores[best+1],delta=Math.abs(a-2*b+c)>1e-9?.5*(a-c)/(a-2*b+c):0
  return {rateHz:1/(dt*(best+Math.max(-.5,Math.min(.5,delta)))),extentCents:extent,periodicity:b,duration:frames.at(-1).time-frames[0].time}
}
export function vocalMetrics(frames,notes,duration,threshold=.78) {
  const voiced=frames.filter(f=>f.midi!==null && f.confidence>=threshold),pitches=voiced.map(f=>f.midi), nearest=pitches.map(m=>(m-Math.round(m))*100)
  const db=frames.filter(f=>f.rms>1e-4).map(f=>20*Math.log10(f.rms)),ordered=[...notes].sort((a,b)=>(b.end-b.start)-(a.end-a.start))
  const sustain=ordered.find(note=>note.end-note.start>=1.5),sustainFrames=sustain?voiced.filter(f=>f.time>=sustain.start && f.time<=sustain.end):[]
  const center=median(sustainFrames.map(f=>f.midi)),mad=sustainFrames.length?median(sustainFrames.map(f=>Math.abs(f.midi-center)*100)):null
  return {voicedShare:frames.length?voiced.length/frames.length:0,lowMidi:quantile(pitches,.05),highMidi:quantile(pitches,.95),medianMidi:median(pitches),nearestCents:median(nearest.map(Math.abs)),dynamicDb:db.length?quantile(db,.95)-quantile(db,.1):null,sustain:sustain?{start:sustain.start,end:sustain.end,midi:center,madCents:mad,vibrato:vibratoMetrics(sustainFrames)}:null,duration}
}
export function tapBpm(times) {
  if(times.length<3)return null
  const intervals=times.slice(1).map((t,i)=>t-times[i]).filter(d=>d>=150 && d<=2500)
  return intervals.length>=2?60000/median(intervals):null
}
export function mergeNoteFragments(notes,maxGap=.12){
  const result=[]
  for(const note of [...notes].sort((a,b)=>a.start-b.start)){
    const previous=result.at(-1),gap=previous?note.start-previous.end:Infinity
    if(previous&&previous.stem===note.stem&&previous.midi===note.midi&&gap>=0&&gap<=maxGap){previous.end=note.end;previous.confidence=Math.min(previous.confidence??0,note.confidence??0)}
    else result.push({...note})
  }
  return result
}
export function validateProject(data) {
  if(!data || data.version!==1 || !Array.isArray(data.notes) || data.notes.length>5000 || !Number.isFinite(data.bpm) || data.bpm<20 || data.bpm>400)throw new Error('不是有效的音乐工程，未导入。')
  const notes=data.notes.map((n,i)=>{
    if(!n || ![n.start,n.end,n.midi].every(Number.isFinite) || n.start<0 || n.end<=n.start || n.end>86400 || n.midi<0 || n.midi>127)throw new Error('音符数据不合法，未导入。')
    return {octaveCandidate:Number.isInteger(n.octaveCandidate)&&n.octaveCandidate>=0&&n.octaveCandidate<=127&&Math.abs(n.octaveCandidate-Math.round(n.midi))===12?n.octaveCandidate:undefined,octaveSupport:Number.isFinite(n.octaveSupport)?Math.max(0,Math.min(1,n.octaveSupport)):undefined,octaveCoverage:Number.isFinite(n.octaveCoverage)?Math.max(0,Math.min(1,n.octaveCoverage)):undefined,stem:['bass','vocals','other','accompaniment','remaining','keyboard','guitar'].includes(n.stem)?n.stem:undefined,id:`import-${i}`,start:n.start,end:n.end,midi:Math.round(n.midi),velocity:Number.isFinite(n.velocity)?Math.max(1,Math.min(127,Math.round(n.velocity))):90,confidence:Number.isFinite(n.confidence)?Math.max(0,Math.min(1,n.confidence)):0}
  })
  const chords=Array.isArray(data.chords)?data.chords.slice(0,1000).filter(c=>c&&typeof c.label==='string'&&[c.start,c.end].every(Number.isFinite)&&c.start>=0&&c.end>c.start&&c.end<=86400).map(c=>({label:c.label.slice(0,40),manual:!!c.manual,start:c.start,end:c.end,score:Number.isFinite(c.score)?Math.max(0,Math.min(1,c.score)):0})):[]
  return {notes,chords,meter:[3,4].includes(data.meter)?data.meter:4,tuning:Number.isFinite(data.tuning)&&data.tuning>=400&&data.tuning<=480?data.tuning:440,bpm:data.bpm,title:typeof data.title==='string'?data.title.slice(0,160):'导入的工程'}
}
