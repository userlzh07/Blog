import {resampleMono,spectrum,yinPitch,median} from './dsp.js'
const SR=22050,HOP=110,N=2048
const clamp=v=>Math.max(0,Math.min(1,v))
const avg=a=>a.length?a.reduce((s,v)=>s+v,0)/a.length:0
const cosine=(a,b)=>{const x=Math.hypot(...a),y=Math.hypot(...b);if(x<1e-15||y<1e-15)return x<1e-15&&y<1e-15?0:1;return clamp(1-a.reduce((s,v,i)=>s+v*(b[i]||0),0)/(x*y))}
function frameAt(data,time,size=N){const out=new Float32Array(size),start=Math.round(time*SR-size/2);for(let i=0;i<size;i++)if(start+i>=0&&start+i<data.length)out[i]=data[start+i];return out}
function spectral(data,times,f0=null){
 const bands=new Array(24).fill(0),harmonics=new Array(12).fill(0);let total=0,weighted=0,logs=0,bins=0,harmonicEnergy=0,frames=0
 for(const t of times){
  const size=f0?8192:N,m=spectrum(frameAt(data,t,size)),power=Array.from(m,x=>x*x),maximum=Math.max(...power),floor=Math.max(1e-30,maximum*1e-10),used=new Set();let frameEnergy=0
  for(let k=1;k<m.length;k++){const hz=k*SR/size;if(hz<40||hz>10000)continue;const e=power[k];frameEnergy+=e;total+=e;weighted+=hz*e;logs+=Math.log(Math.max(floor,e));bins++;bands[Math.min(23,Math.floor(Math.log(hz/40)/Math.log(250)*24))]+=e}
  if(f0)for(let h=1;h<=12;h++){const target=h*f0;if(target>10000)break;const center=Math.round(target*size/SR),radius=Math.max(1,Math.round(f0*.025*size/SR));for(let k=Math.max(1,center-radius);k<=Math.min(m.length-1,center+radius);k++)if(!used.has(k)){used.add(k);harmonics[h-1]+=power[k];harmonicEnergy+=power[k]}}
  if(frameEnergy>0)frames++
 }
 const norm=a=>{const sum=a.reduce((s,v)=>s+v,0);return a.map(v=>Math.sqrt(v/Math.max(1e-30,sum)))}
 return {bands:norm(bands),harmonics:norm(harmonics),centroid:weighted/Math.max(1e-30,total),flatness:clamp(Math.exp(logs/Math.max(1,bins))/(total/Math.max(1,bins)||1)),harmonicShare:f0?clamp(harmonicEnergy/Math.max(1e-30,total)):null,frames}
}
function points(a,b,n){if(b<=a)return[a];return Array.from({length:n},(_,i)=>a+(b-a)*(i+.5)/n)}
export function audioFingerprint(samples,sourceRate){
 if(!samples?.length||!Number.isFinite(sourceRate)||sourceRate<8000)throw new Error('音频样本无效。')
 const data=resampleMono(samples,sourceRate,SR),duration=data.length/SR
 if(duration<.1)throw new Error('至少需要 0.1 秒有效音频。')
 let energy=0,peak=0;for(const v of data){energy+=v*v;peak=Math.max(peak,Math.abs(v))}const rms=Math.sqrt(energy/data.length)
 if(rms<1e-5)throw new Error('音频接近静音，无法比较音色。')
 const raw=[];for(let at=0;at<data.length;at+=HOP){let sum=0;const length=Math.min(HOP,data.length-at);for(let k=0;k<length;k++)sum+=data[at+k]**2;raw.push(Math.sqrt(sum/length))}
 const env=raw.map((_,i)=>avg(raw.slice(Math.max(0,i-1),Math.min(raw.length,i+2)))),maxEnv=Math.max(...env),first=env.findIndex(v=>v>maxEnv*.03);let last=env.length-1;while(last>first&&env[last]<maxEnv*.03)last--
 const rises=env.map((v,i)=>i?Math.max(0,v-env[i-1]):v),maxRise=Math.max(...rises),onsets=[Math.max(0,first)]
 let localPeak=env[Math.max(0,first)],valley=false
 for(let i=Math.max(1,first+1);i<=last-1;i++){localPeak=Math.max(localPeak,env[i]);if(env[i]<localPeak*.45)valley=true;if(valley&&rises[i]>maxRise*.3&&rises[i]>=rises[i-1]&&rises[i]>rises[i+1]&&i-onsets.at(-1)>24){onsets.push(i);localPeak=env[i];valley=false}}
 // The first distinct event is a repeatable observation; it is not an inferred MIDI gate.
 const eventStart=onsets[0],eventEnd=Math.min(last+1,onsets[1]??env.length),eventEnv=env.slice(eventStart,eventEnd),eventPeak=Math.max(...eventEnv),peakIndex=eventStart+eventEnv.indexOf(eventPeak)
 const at10=env.findIndex((v,i)=>i>=eventStart&&i<=peakIndex&&v>=eventPeak*.1),at90=env.findIndex((v,i)=>i>=eventStart&&i<=peakIndex&&v>=eventPeak*.9)
 const crossing=level=>{for(let i=peakIndex+1;i<eventEnd;i++)if(env[i]<=eventPeak*level)return i;return null}
 const d50=crossing(.5),d80=crossing(.8),d20=crossing(.2),start=eventStart*HOP/SR,end=Math.min(duration,eventEnd*HOP/SR),peakTime=peakIndex*HOP/SR
 const bodyStart=Math.min(end,Math.max(peakTime+.04,start+(end-start)*.25)),bodyEnd=Math.max(bodyStart,Math.min(end,Math.max(peakTime+.08,start+(end-start)*.72)))
 const down=resampleMono(data,SR,11025),pitches=[]
 for(const t of points(bodyStart,bodyEnd,3)){const lo=Math.max(0,Math.round(t*11025)-1024),frame=new Float32Array(2048);frame.set(down.subarray(lo,Math.min(down.length,lo+2048)));const pitch=yinPitch(frame,11025,{minHz:28,maxHz:2000,gateDb:-75});if(pitch.hz&&pitch.confidence>.85)pitches.push(pitch.hz)}
 const f0=pitches.length?median(pitches):null,pitchSpread=f0?Math.max(...pitches.map(f=>Math.abs(1200*Math.log2(f/f0)))):null,pitchReliable=pitches.length>=2&&pitchSpread<80
 const phaseTimes={attack:points(start,Math.min(end,Math.max(start+.02,peakTime+.025)),2),body:points(bodyStart,bodyEnd,3),tail:points(Math.max(bodyEnd,end-Math.max(.04,(end-start)*.2)),end,2)}
 const stages=Object.fromEntries(Object.entries(phaseTimes).map(([key,times])=>[key,spectral(data,times,pitchReliable?f0:null)])),whole=spectral(data,points(first*HOP/SR,Math.min(duration,(last+1)*HOP/SR),Math.min(36,Math.max(2,Math.round(duration*8)))))
 const envelope=Array.from({length:32},(_,i)=>{const index=Math.min(eventEnd-1,eventStart+Math.floor(i*(eventEnd-eventStart-1)/31));return env[index]/Math.max(1e-15,eventPeak)})
 const quality=[]
 if(onsets.length>1)quality.push(`检测到 ${onsets.length} 个起音，包络取第一个事件；建议截取单个音。`)
 if(!pitchReliable)quality.push('没有稳定单基频：不输出泛音匹配结论，可能为和弦、噪声或复杂混音。')
 if(d20===null)quality.push('片段内未观察到完整尾部衰减。')
 if(peakTime-start<.015)quality.push('起音靠近片段边界，起音时长可能被截断。')
 return {version:2,...whole,rms,peak,crest:20*Math.log10(peak/rms),duration,attacks:onsets.length/duration,stages,envelope,parameters:{attackMs:Math.max(0,(at90-at10)*HOP/SR*1000),decay50Ms:d50===null?null:(d50-peakIndex)*HOP/SR*1000,tail80to20Ms:d80===null||d20===null?null:(d20-d80)*HOP/SR*1000,bodyLevel:avg(env.slice(Math.round(bodyStart*SR/HOP),Math.max(Math.round(bodyStart*SR/HOP)+1,Math.round(bodyEnd*SR/HOP))))/Math.max(1e-15,eventPeak),f0Hz:pitchReliable?f0:null,pitchSpreadCents:pitchSpread,pitchReliable,onsetCount:onsets.length,eventStart:start,eventEnd:end,nonHarmonicResidual:stages.body.harmonicShare===null?null:1-stages.body.harmonicShare},quality}
}
export function compareTimbres(a,b,{mode='auto'}={}){
 if(a.version!==2||b.version!==2){const overall=.8*cosine(a.bands,b.bands)+.15*clamp(Math.abs(Math.log2(a.centroid/b.centroid))/3)+.05*clamp(Math.abs(a.crest-b.crest)/15);return {distance:overall,mode:'legacy',parts:[]}}
 const harmonic=mode!=='spectrum'&&a.parameters.pitchReliable&&b.parameters.pitchReliable&&a.stages.body.harmonicShare>.2&&b.stages.body.harmonicShare>.2
 const stage=avg(['attack','body','tail'].map(key=>cosine(harmonic?a.stages[key].harmonics:a.stages[key].bands,harmonic?b.stages[key].harmonics:b.stages[key].bands)))
 const whole=cosine(harmonic?a.stages.body.harmonics:a.bands,harmonic?b.stages.body.harmonics:b.bands),envelope=avg(a.envelope.map((v,i)=>Math.abs(v-b.envelope[i]))),flatness=avg(['attack','body','tail'].map(key=>Math.abs(Math.sqrt(a.stages[key].flatness)-Math.sqrt(b.stages[key].flatness)))),crest=clamp(Math.abs(a.crest-b.crest)/15)
 const parts=[{name:harmonic?'分阶段泛音分布':'分阶段频谱',distance:stage,weight:.4},{name:harmonic?'延音泛音轮廓':'整体频谱',distance:whole,weight:.25},{name:'归一化包络',distance:envelope,weight:.2},{name:'噪声感线索（平坦度）',distance:flatness,weight:.1},{name:'峰均比',distance:crest,weight:.05}]
 return {distance:clamp(parts.reduce((s,p)=>s+p.distance*p.weight,0)),mode:harmonic?'harmonic':'spectrum',parts,pitchDifferenceSemitones:harmonic?12*Math.log2(b.parameters.f0Hz/a.parameters.f0Hz):null}
}
export const timbreDistance=(a,b)=>compareTimbres(a,b).distance
export function timbreHints(a,b){
 const hints=[],pa=a.parameters,pb=b.parameters
 if(b.centroid>a.centroid*1.2)hints.push('候选频谱偏亮：先降低高频 EQ 或滤波截止，再试听。')
 else if(b.centroid<a.centroid*.8)hints.push('候选频谱偏暗：先提高滤波截止或减少高频衰减。')
 if(pa&&pb){if(pb.attackMs>pa.attackMs+30)hints.push('候选起音较慢：缩短 Attack 或增强拨弦/敲击瞬态。');else if(pb.attackMs+30<pa.attackMs)hints.push('候选起音较硬：稍加 Attack，或减弱瞬态。');if(pa.tail80to20Ms!==null&&pb.tail80to20Ms!==null&&pb.tail80to20Ms>pa.tail80to20Ms*1.5+50)hints.push('候选尾部衰减更长：先减少混响/释放时间，再比较。');if(pa.pitchReliable&&pb.pitchReliable&&Math.abs(12*Math.log2(pb.f0Hz/pa.f0Hz))>3)hints.push('两段音区不同，当前优先按谐波比例比较；仍建议用相同音高和力度确认。')}
 return hints.length?hints.join(' '):'这些声学特征接近，继续对照奏法、动态与空间效果。'
}
