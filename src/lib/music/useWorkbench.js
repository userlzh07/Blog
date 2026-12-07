import {computed,onUnmounted,ref,shallowRef,watch} from 'vue'
import {downloadFile} from '../toybox'
import {resampleMono,noteName,midiToHz,tapBpm,validateProject,mergeNoteFragments,hzToMidi,segmentNotes,vocalMetrics} from './dsp.js'
import {encodeWav,encodeWavChannels,notesCsv,notesMidi,musicXml,quantizeNotes} from './export.js'
import {timelineWindow,windowContaining} from './timeline.js'
import {reviewOctaves} from './octaveReview.js'
import {demoAudio} from './demo.js'
import {analysisRange} from './analysisScope.js'
import {mergeStemNotes,STEM_NAMES} from './stemNotes.js'

export function useWorkbench(audio){
  const buffer=shallowRef(null),fileName=ref('还没有导入音频'),audioUrl=ref(''),error=ref(''),status=ref('可先加载一个演示，或导入自己的歌曲 / 清唱。'),busy=ref(false),progress=ref(0),analysis=shallowRef(null),notes=ref([]),chords=ref([]),engine=ref('尚未分析'),history=ref([])
  const start=ref(0),end=ref(16),bpm=ref(120),meter=ref(4),channel=ref('mix'),tuning=ref(440),minHz=ref(65),maxHz=ref(1200),gateDb=ref(-50),rate=ref(1),volume=ref(12),loop=ref(false),now=ref(0),playing=ref(false),mode=ref('piano'),minDuration=ref(.1),onsetThreshold=ref(.35),profile=ref('general'),viewFull=ref(true),viewStart=ref(0),viewSpan=ref(30),followPlayback=ref(true),jumpTime=ref(0)
  const waveform=shallowRef([]),duration=computed(()=>buffer.value?.duration||0),hasAudio=computed(()=>!!buffer.value),noteFilter=ref('all'),selectedId=ref(''),targetMidi=ref(69),referenceEnabled=ref(false)
  let worker,serial=0,frame,lastUi=0,tapTimes=[],toneContext,toneSinkId='',metroTimer,metroNext=0,metroBeat=0,oscillators=new Set()
  const metronome=ref(false),tapCount=ref(0),lastSaved=ref('')
  const validSelection=computed(()=>hasAudio.value && Number.isFinite(start.value) && Number.isFinite(end.value) && start.value>=0 && end.value<=duration.value+.01 && end.value-start.value>=.5)
  const visibleNotes=computed(()=>notes.value.filter(note=>noteFilter.value==='all'||noteFilter.value.startsWith('stem:')&&note.stem===noteFilter.value.slice(5)||noteFilter.value==='confident'&&note.confidence>=.85||noteFilter.value==='melody'&&note.midi>=60||noteFilter.value==='octave'&&Number.isFinite(note.octaveCandidate)))
  const selectedNote=computed(()=>notes.value.find(n=>n.id===selectedId.value))
  const signature=(scope='selection')=>JSON.stringify([scope==='full'?0:start.value,scope==='full'?duration.value:end.value,channel.value,tuning.value,minHz.value,maxHz.value,gateDb.value,minDuration.value,profile.value])
  const stale=computed(()=>!!analysis.value && analysis.value.signature!==signature(analysis.value.scope))
  const visualStart=computed(()=>analysis.value?.offset??(notes.value.length?Math.min(...notes.value.map(n=>n.start)):start.value))
  const visualEnd=computed(()=>analysis.value?analysis.value.offset+analysis.value.duration:notes.value.length?Math.max(...notes.value.map(n=>n.end)):Math.max(start.value+1,end.value))
  const timelineTotal=computed(()=>Math.max(duration.value,notes.value.length?Math.max(...notes.value.map(n=>n.end)):0,1))
  const timelineRange=computed(()=>timelineWindow(timelineTotal.value,viewStart.value,viewSpan.value,viewFull.value))
  function zoomTimeline(span){viewFull.value=false;viewSpan.value=span;viewStart.value=windowContaining(now.value,timelineTotal.value,span).start}
  function moveTimeline(direction){viewFull.value=false;viewStart.value=timelineWindow(timelineTotal.value,timelineRange.value.start+direction*viewSpan.value,viewSpan.value).start}
  function fitAnalysis(){viewFull.value=false;viewStart.value=visualStart.value;viewSpan.value=Math.max(.5,visualEnd.value-visualStart.value)}
  function jumpTo(){if(!Number.isFinite(jumpTime.value))return;seek(jumpTime.value);viewFull.value=false;viewStart.value=windowContaining(jumpTime.value,timelineTotal.value,viewSpan.value).start}
  function selectAt(time=now.value){if(!hasAudio.value)return;start.value=Math.max(0,Math.min(time,duration.value-.5));end.value=Math.min(duration.value,start.value+30);viewFull.value=false;viewStart.value=start.value;viewSpan.value=end.value-start.value}
  function setProfile(value){profile.value=value;minHz.value=value==='bass'?28:65;maxHz.value=value==='bass'?350:1200;minDuration.value=value==='bass'?.08:.1;gateDb.value=-50;if(value==='bass')noteFilter.value='all'}
  function syncTime(){if(audio.value)now.value=audio.value.currentTime}
  const currentFrame=computed(()=>{
    const rows=analysis.value?.frames;if(!rows?.length)return null
    let lo=0,hi=rows.length-1;while(lo<hi){const mid=(lo+hi)>>1;if(rows[mid].time<now.value)lo=mid+1;else hi=mid}return rows[lo]
  })
  const referenceStats=computed(()=>{
    const rows=analysis.value?.frames.filter(f=>f.midi!==null&&f.confidence>=(analysis.value?.pitchThreshold??.78))||[]
    if(!referenceEnabled.value||!rows.length)return null
    const cents=rows.map(f=>(f.midi-targetMidi.value)*100),mean=cents.reduce((a,b)=>a+b,0)/cents.length
    return {mean,within25:cents.filter(c=>Math.abs(c)<=25).length/cents.length,within50:cents.filter(c=>Math.abs(c)<=50).length/cents.length}
  })
  function remember(){history.value.push(notes.value.map(n=>({...n})));if(history.value.length>15)history.value.shift()}
  function undo(){if(history.value.length){notes.value=history.value.pop();status.value='已撤销上一次音符修改。'}}
  function cancel(silent=false){serial++;worker?.terminate();worker=null;busy.value=false;progress.value=0;if(!silent)status.value='已取消分析；上次结果保留。'}
  function stop(){audio.value?.pause();playing.value=false;cancelAnimationFrame(frame)}
  function updateClock(){
    if(!audio.value)return
    const time=audio.value.currentTime
    if(loop.value&&validSelection.value&&(time>=end.value||time<start.value-.1))audio.value.currentTime=start.value
    if(performance.now()-lastUi>40){now.value=audio.value.currentTime;lastUi=performance.now()}
    if(!audio.value.paused)frame=requestAnimationFrame(updateClock)
  }
  function playerStarted(){audio.value.volume=volume.value/100;audio.value.playbackRate=rate.value;audio.value.preservesPitch=true;playing.value=true;cancelAnimationFrame(frame);frame=requestAnimationFrame(updateClock)}
  function playerPaused(){playing.value=false;now.value=audio.value?.currentTime||0;cancelAnimationFrame(frame)}
  async function play(){
    if(!audio.value||!hasAudio.value)return
    error.value=''
    try{audio.value.volume=volume.value/100;audio.value.playbackRate=rate.value;audio.value.preservesPitch=true;if(validSelection.value&&(audio.value.currentTime<start.value||audio.value.currentTime>=end.value))audio.value.currentTime=start.value;await audio.value.play()}catch(e){error.value='无法播放：'+e.message}
  }
  function seek(time){if(!Number.isFinite(time))return;const target=Math.max(0,Math.min(timelineTotal.value,time));if(audio.value&&hasAudio.value)audio.value.currentTime=Math.min(duration.value,target);now.value=target;if(!viewFull.value&&(target<timelineRange.value.start||target>=timelineRange.value.end))viewStart.value=windowContaining(target,timelineTotal.value,viewSpan.value).start}
  function monoRange(a=start.value,b=end.value){
    if(!buffer.value)throw new Error('先导入音频。')
    const source=buffer.value,sr=source.sampleRate,lo=Math.max(0,Math.floor(a*sr)),hi=Math.min(source.length,Math.ceil(b*sr)),out=new Float32Array(Math.max(0,hi-lo)),left=source.getChannelData(0),right=source.getChannelData(Math.min(1,source.numberOfChannels-1))
    for(let i=lo;i<hi;i++)out[i-lo]=channel.value==='left'?left[i]:channel.value==='right'?right[i]:channel.value==='side'?(source.numberOfChannels>1?(left[i]-right[i])/2:0):(left[i]+right[i])/2
    return out
  }
  function buildWaveform(source){
    const data=source.getChannelData(0),step=Math.max(1,Math.ceil(data.length/1200)),out=[]
    for(let at=0;at<data.length;at+=step){let low=1,high=-1;for(let i=at;i<Math.min(data.length,at+step);i++){low=Math.min(low,data[i]);high=Math.max(high,data[i])}out.push([low,high])}waveform.value=out
  }
  async function loadFile(file,keepNotes=false){
    if(!file)return
    if(file.size>80*1024*1024){error.value='音频最多 80 MB；建议先截取想扒的片段。';return}
    cancel(true);stop();const id=serial,previousStart=start.value,previousEnd=end.value;busy.value=true;error.value='';status.value='正在本机解码音频…'
    let ctx
    try{
      ctx=new (window.AudioContext||window.webkitAudioContext)()
      const decoded=await ctx.decodeAudioData(await file.arrayBuffer())
      if(id!==serial)return
      if(decoded.duration>600)throw new Error('单文件最多 10 分钟，请先截取片段。')
      if(decoded.duration<.5)throw new Error('片段太短，至少需要半秒。')
      if(audioUrl.value)URL.revokeObjectURL(audioUrl.value)
      buffer.value=decoded;audioUrl.value=URL.createObjectURL(file);fileName.value=file.name;start.value=0;end.value=Math.min(30,decoded.duration);now.value=0;viewFull.value=true;viewStart.value=0
      if(keepNotes){start.value=Math.max(0,Math.min(previousStart,decoded.duration-.5));end.value=Math.min(decoded.duration,Math.max(start.value+.5,previousEnd))}
      analysis.value=null;if(!keepNotes){notes.value=[];chords.value=[];history.value=[];engine.value='尚未分析'}buildWaveform(decoded);status.value=keepNotes?'音频已关联，原有音符与和弦已保留。':'音频已就绪。基础分析默认处理全曲；A/B 仅用于片段分析、AI 转谱与循环试听。'
    }catch(e){if(id===serial)error.value='解码失败：'+e.message+' 可尝试 WAV / MP3。'}
    finally{await ctx?.close().catch(()=>{});if(id===serial)busy.value=false}
  }
  async function demo(kind){const data=demoAudio(kind);await loadFile(new File([encodeWav(data.samples,data.sampleRate)],data.name+'.wav',{type:'audio/wav'}));end.value=Math.min(data.duration,30)}
  function run(kind='basic',source=null){
    error.value=''
    let range
    try{range=source?{scope:'selection',start:source.offset,end:source.offset+source.duration}:analysisRange(kind,duration.value,start.value,end.value)}catch(e){error.value=e.message;return}
    const full=range.scope==='full',scopeLabel=full?'全曲':'A/B 选区',rangeLabel=`${scopeLabel} ${range.start.toFixed(1)}–${range.end.toFixed(1)} 秒`
    if(![minHz.value,maxHz.value,tuning.value,gateDb.value,onsetThreshold.value].every(Number.isFinite)||gateDb.value < -80||gateDb.value > -10||onsetThreshold.value<.1||onsetThreshold.value>.9||minHz.value<28||maxHz.value>2000||minHz.value>=maxHz.value||tuning.value<400||tuning.value>480){error.value='请检查频率范围与 A4 标准音设置。';return}
    cancel(true);stop();busy.value=true;status.value=kind==='ai'?'正在启动本地 Basic Pitch…':`正在分析${rangeLabel}…`;progress.value=0
    const id=serial,offset=range.start,endAt=range.end,sig=signature(range.scope),analysisTuning=tuning.value,samples=source?.samples??monoRange(range.start,range.end),rateSource=source?.sampleRate??buffer.value.sampleRate
    worker=kind==='ai'?new Worker(new URL('../../workers/transcribe.worker.js',import.meta.url),{type:'module'}):new Worker(new URL('../../workers/music.worker.js',import.meta.url),{type:'module'})
    worker.onmessage=event=>{
      if(id!==serial)return
      const data=event.data
      if(data.type==='progress'){progress.value=data.progress;status.value=kind==='ai'?data.label:`${rangeLabel} · ${data.label}`;return}
      if(data.type==='error'){error.value=data.message;busy.value=false;worker?.terminate();worker=null;return}
      if(data.type==='result'){
        remember()
        if(kind==='ai'){
          const detected=data.notes.map(n=>({...n,end:Math.min(endAt,n.end)})).filter(n=>n.end>n.start&&n.start<endAt).slice(0,5000)
          if(source){
            try{notes.value=mergeStemNotes(notes.value,detected,{stem:source.stem,offset,duration:source.duration,replaceUnassigned:engine.value==='YIN 单旋律草稿'})}catch(e){error.value=e.message;busy.value=false;worker?.terminate();worker=null;return}
            analysis.value={tempo:{bpm:null,candidates:[],beats:[]},keys:[],spectra:[],signal:{},vocal:{},...(analysis.value||{}),frames:[],offset,duration:source.duration,scope:'selection',signature:sig,engine:'Basic Pitch 分轨多音草稿'}
            engine.value='Basic Pitch 分轨多音草稿';status.value=`${STEM_NAMES[source.stem]}多音识别：${detected.length} 个音符，保留原曲 ${offset.toFixed(1)}–${endAt.toFixed(1)} 秒位置。仍可能有漏音、串音和碎音；“其他乐器”不等于已拆出吉他、钢琴。`
          }else{notes.value=detected;analysis.value=null;engine.value='Basic Pitch 多音草稿';status.value=`AI 转谱完成：${notes.value.length} 个音符。请试听和修正；模型不区分人声与乐器。`}
        }
        else{analysis.value={...data.result,scope:range.scope,signature:sig,tuning:analysisTuning};notes.value=data.result.notes;chords.value=data.result.chords.map(c=>({...c}));if(data.result.tempo.bpm)bpm.value=Math.round(data.result.tempo.bpm*10)/10;engine.value='YIN 单旋律草稿';status.value=`${rangeLabel}分析完成：${notes.value.length} 个音符，${chords.value.length} 段和弦候选。`}
        if(full)viewFull.value=true;else fitAnalysis();busy.value=false;progress.value=100;worker?.terminate();worker=null
      }
    }
    worker.onerror=event=>{if(id===serial){error.value='分析线程出错：'+event.message;busy.value=false;worker?.terminate();worker=null}}
    if(kind==='ai'){
      const resampled=resampleMono(samples,rateSource,22050),modelUrl=new URL(import.meta.env.BASE_URL+'models/basic-pitch/model.json',window.location.href).href
      worker.postMessage({samples:resampled,modelUrl,offset,onsetThreshold:onsetThreshold.value},[resampled.buffer])
    }else worker.postMessage({samples,sampleRate:rateSource,offset,options:{minHz:minHz.value,maxHz:maxHz.value,gateDb:gateDb.value,tuning:tuning.value,minDuration:minDuration.value,profile:profile.value}},[samples.buffer])
  }
  async function transcribeStem(source){
    error.value=''
    if(source.sourceKey!==audioUrl.value||source.signature!==signature()){error.value='原曲、选区或设置已改变。请重新分轨后识别，避免把旧分轨放到错误位置。';return}
    let ctx
    const current=serial
    try{
      if(!STEM_NAMES[source.stem]||source.duration>30.05)throw new Error('该分轨不适合旋律 / 多音转谱。')
      ctx=new (window.AudioContext||window.webkitAudioContext)()
      const decoded=await ctx.decodeAudioData(await source.blob.arrayBuffer())
      if(current!==serial||source.sourceKey!==audioUrl.value||source.signature!==signature())throw new Error('解码期间原曲或设置已改变，已取消。')
      const samples=new Float32Array(decoded.length)
      for(let c=0;c<decoded.numberOfChannels;c++){const values=decoded.getChannelData(c);for(let i=0;i<samples.length;i++)samples[i]+=values[i]/decoded.numberOfChannels}
      run('ai',{...source,samples,sampleRate:decoded.sampleRate})
    }catch(e){error.value=e.message}finally{await ctx?.close().catch(()=>{})}
  }
  function prepareGpuAudio(maximum=60,scope='selection'){
    const full=scope==='full',aTime=full?0:start.value,bTime=full?duration.value:end.value
    if(!hasAudio.value||!full&&!validSelection.value)throw new Error('先导入音频，并设置有效的 A/B 选区。')
    if(bTime-aTime>maximum)throw new Error(`本次处理最多 ${maximum} 秒，请缩短音频或 A/B 选区。`)
    if(![minHz.value,maxHz.value,gateDb.value,tuning.value].every(Number.isFinite)||minHz.value<28||maxHz.value>2000||minHz.value>=maxHz.value||gateDb.value < -80||gateDb.value > -10||tuning.value<400||tuning.value>480)throw new Error('请检查音域、噪声门与标准音设置。')
    const source=buffer.value,sr=source.sampleRate,a=Math.floor(aTime*sr),b=Math.min(source.length,Math.ceil(bTime*sr)),stereo=Array.from({length:Math.min(2,source.numberOfChannels)},(_,i)=>source.getChannelData(i).slice(a,b))
    const wav=encodeWavChannels(stereo,sr)
    if(wav.byteLength>(full?96:24)*1024*1024)throw new Error('解码后的 WAV 超过本机引擎上限，请缩短音频。')
    return {title:fileName.value,wav,scope,offset:aTime,duration:bTime-aTime,minHz:minHz.value,maxHz:maxHz.value,gateDb:gateDb.value,channel:channel.value,profile:profile.value,sourceKey:audioUrl.value,signature:signature(scope)}
  }
  function applyExternalPitch(data){
    const scope=data.scope==='full'?'full':'selection'
    if(data.sourceKey!==audioUrl.value||data.signature!==signature(scope)){error.value='原音频、选区或分析设置已改变，未覆盖音符。请对当前片段重新运行 CREPE。';return}
    const frames=data.frames.map(f=>({...f,midi:f.hz?hzToMidi(f.hz,tuning.value):null})),threshold=data.frameThreshold??.35
    remember();const sourceNotes=Array.isArray(data.notes)?validateProject({version:1,bpm:bpm.value,notes:data.notes}).notes:segmentNotes(frames,{confidence:threshold,minDuration:minDuration.value,hopSeconds:data.hopSeconds||.02,onsets:data.onsets||[]});const detected=reviewOctaves(sourceNotes,data.octaveFrames||[])
    const previous=analysis.value?.signature===signature(scope)?analysis.value:{}
    analysis.value={tempo:{bpm:null,candidates:[],beats:[]},keys:[],spectra:[],signal:{},chords:[],...previous,scope,frames,notes:detected,vocal:vocalMetrics(frames,detected,data.duration,threshold),offset:data.offset,duration:data.duration,pitchThreshold:threshold,tuning:tuning.value,signature:signature(scope),engine:data.engine}
    notes.value=['bass','bassfull'].includes(data.kind)?mergeStemNotes(notes.value,detected,{stem:'bass',offset:data.offset,duration:data.duration,replaceUnassigned:engine.value==='YIN 单旋律草稿'}):detected;fitAnalysis();engine.value=data.engine+' 单旋律草稿';error.value='';status.value=`已应用 ${data.engine}：本次 ${detected.length} 个音符${data.onsets?.length?'，包含拨弦起音拆分':''}。${detected.filter(n=>Number.isFinite(n.octaveCandidate)).length} 处八度分歧已标记，未自动移调。请对照对应分轨试听校对。`
  }
  function applyScoreResult(data){
    const scope='full'
    if(data.sourceKey!==audioUrl.value||data.signature!==signature(scope)){error.value='原音频已改变，未覆盖音符。请重新对当前音频运行全曲转谱。';return}
    if(!Array.isArray(data.notes)||!data.notes.length){error.value='转谱结果为空，未应用。';return}
    const map={acoustic_guitar:'guitar',electric_guitar:'guitar',acoustic_piano:'keyboard',piano:'keyboard',electric_bass:'bass',bass:'bass'},groups={}
    for(const n of data.notes){const stem=map[n.instrument];if(!stem)continue;(groups[stem]=groups[stem]||[]).push({start:n.start,end:n.end,midi:n.pitch,velocity:90,confidence:.9})}
    remember()
    try{for(const [stem,list] of Object.entries(groups))notes.value=mergeStemNotes(notes.value,list,{stem,offset:data.offset,duration:data.duration})}
    catch(e){error.value=e.message;return}
    analysis.value={tempo:{bpm:null,candidates:[],beats:[]},keys:[],spectra:[],signal:{},vocal:{},chords:[],frames:[],notes:[],offset:data.offset,duration:data.duration,scope,pitchThreshold:.9,tuning:tuning.value,signature:signature(scope),engine:data.engine}
    engine.value=data.engine+' 全曲草稿';viewFull.value=true;error.value=''
    status.value=`已应用 ${data.engine}（原曲 ${data.offset.toFixed(1)}–${(data.offset+data.duration).toFixed(1)} 秒）：${Object.entries(groups).map(([s,l])=>`${STEM_NAMES[s]} ${l.length} 音`).join('、')}。乐器标签为模型估计，吉他与钢琴请对照试听核实；鼓标签未写入。可左上角筛选按乐器查看，导出 MIDI / MusicXML 已含全部已应用音符。`
  }
  function editNote(note,field,value){const numeric=Number(value),next=field==='midi'?Math.round(numeric):numeric;if(value===''||!Number.isFinite(next)||field==='midi'&&(next<0||next>127)||field==='start'&&(next<0||next>=note.end)||field==='end'&&(next<=note.start||next>86400)){error.value='音符修改未应用：请检查数值、时间先后与音高范围。';return}remember();note[field]=next;if(field==='midi')delete note.octaveCandidate;error.value=''}
  function removeNote(id){remember();notes.value=notes.value.filter(n=>n.id!==id)}
  function merge(){remember();const before=notes.value.length;notes.value=mergeNoteFragments(notes.value);status.value=`已合并 ${before-notes.value.length} 个同音碎片（间隙 ≤120 ms）。可能合并同音重唱，请试听，可撤销。`}
  function transpose(steps){const ids=new Set(visibleNotes.value.map(n=>n.id));if(visibleNotes.value.some(n=>n.midi+steps<0||n.midi+steps>127)){error.value='移调后超出 MIDI 范围，未修改任何音符。';return}remember();notes.value=notes.value.map(n=>ids.has(n.id)?{...n,midi:n.midi+steps}:n);status.value=`已将当前筛选的 ${ids.size} 个音符移调 ${steps} 半音，可撤销。`}
  function quantize(){if(!Number.isFinite(bpm.value)||bpm.value<20||bpm.value>400){error.value='先设置 20–400 范围内的 BPM。';return};remember();notes.value=quantizeNotes(notes.value,bpm.value,4,visualStart.value);status.value='已按当前 BPM 吸附到十六分音符网格，可撤销。'}
  function addNote(){remember();const at=Math.max(visualStart.value,Math.min(now.value,visualEnd.value-.1));const note={id:crypto.randomUUID(),start:at,end:Math.min(visualEnd.value,at+.4),midi:targetMidi.value,velocity:90,confidence:1};if(note.end>note.start){notes.value.push(note);notes.value.sort((a,b)=>a.start-b.start);selectedId.value=note.id}}
  function exportData(kind){
    error.value=''
    try{
      if(kind==='project'){downloadFile('music-project.json',JSON.stringify({version:1,title:fileName.value,bpm:bpm.value,meter:meter.value,tuning:tuning.value,notes:notes.value,chords:chords.value,engine:engine.value,selection:{start:start.value,end:end.value},report:analysis.value?{vocal:analysis.value.vocal,signal:analysis.value.signal,keys:analysis.value.keys}:null},null,2),'application/json')}
      else if(kind==='chords'){if(!chords.value.length)throw new Error('没有和弦候选可导出。');downloadFile('chords.csv','\uFEFFstart_seconds,end_seconds,chord,similarity\r\n'+chords.value.map(c=>[c.start,c.end,'\"'+c.label.replace(/[\"]/g,'\"\"').replace(/^([=+@-])/,'’$1')+'\"',c.score].join(',')).join('\r\n'),'text/csv;charset=utf-8')}
      else if(kind==='report'){if(!analysis.value)throw new Error('先运行基础分析。');downloadFile('music-analysis.json',JSON.stringify({version:1,title:fileName.value,...analysis.value,editedNotes:notes.value},null,2),'application/json')}
      else if(kind==='wav'){if(!validSelection.value||end.value-start.value>90)throw new Error('导出选区需为 0.5–90 秒。');downloadFile('selection.wav',encodeWav(monoRange(),buffer.value.sampleRate),'audio/wav')}
      else{const selected=visibleNotes.value;if(!selected.length)throw new Error('当前筛选下没有音符。');if(kind==='midi'||kind==='midi-tempo')downloadFile(kind==='midi'?'transcription-notes-only.mid':'transcription-with-tempo.mid',notesMidi(selected,bpm.value,visualStart.value,meter.value,{includeTempo:kind==='midi-tempo'}),'audio/midi');if(kind==='xml')downloadFile('transcription.musicxml',musicXml(selected,bpm.value,{offset:visualStart.value,title:fileName.value,beats:meter.value}),'application/vnd.recordare.musicxml+xml');if(kind==='csv')downloadFile('transcription.csv',notesCsv(selected),'text/csv;charset=utf-8')}
      lastSaved.value='已导出 '+kind.toUpperCase()
    }catch(e){error.value=e.message}
  }
  async function importProject(event){
    const file=event.target.files?.[0];event.target.value='';if(!file)return
    try{
      if(file.size>10*1024*1024)throw new Error('工程最多 10 MB。')
      const project=validateProject(JSON.parse(await file.text()))
      cancel(true);stop();remember();notes.value=project.notes;bpm.value=project.bpm;meter.value=project.meter;tuning.value=project.tuning;fileName.value=project.title;engine.value='导入的音符工程';analysis.value=null;chords.value=project.chords
      if(audioUrl.value)URL.revokeObjectURL(audioUrl.value);audioUrl.value='';buffer.value=null;waveform.value=[]
      start.value=notes.value.length?Math.min(...notes.value.map(n=>n.start)):0;end.value=notes.value.length?Math.max(...notes.value.map(n=>n.end)):4
      error.value='';status.value='音符工程已导入。工程不含原音频，试听需要重新导入对应文件；可使用「关联音频」保留音符。'
    }catch(e){error.value='导入失败：'+e.message}
  }
  function tap(){const at=performance.now();if(tapTimes.length&&at-tapTimes.at(-1)>2500)tapTimes=[];tapTimes.push(at);tapTimes=tapTimes.slice(-9);tapCount.value=tapTimes.length;const value=tapBpm(tapTimes);if(value&&value>=20&&value<=400)bpm.value=Math.round(value*10)/10}
  async function setOutput(id){
    if(!audio.value?.setSinkId)throw new Error('当前内嵌浏览器不支持输出选择，请在 Windows 将默认输出设为 Livejack。')
    await audio.value.setSinkId(id)
    if(toneContext){if(!toneContext.setSinkId)throw new Error('播放器输出已改变，但参考音只能使用系统默认输出。');await toneContext.setSinkId(id)}
    toneSinkId=id
  }
  async function prepareTone(){
    if(!toneContext||toneContext.state==='closed')toneContext=new (window.AudioContext||window.webkitAudioContext)()
    if(toneSinkId&&toneContext.setSinkId)await toneContext.setSinkId(toneSinkId)
    let timeout
    try{await Promise.race([toneContext.resume(),new Promise((_,reject)=>{timeout=setTimeout(()=>reject(new Error('音频设备未就绪：请确认 FL 使用 FL Studio ASIO，系统输出为 Livejack。')),2500)})])}finally{clearTimeout(timeout)}
    if(toneContext.state!=='running')throw new Error('音频输出尚未启动，请检查 FL 驱动与系统输出。')
  }
  async function soundNote(midi){
    try{
      await prepareTone()
      const oscillator=toneContext.createOscillator(),gain=toneContext.createGain(),at=toneContext.currentTime
      oscillator.frequency.value=midiToHz(midi,tuning.value);gain.gain.setValueAtTime(0,at);gain.gain.linearRampToValueAtTime(volume.value/100*.4,at+.015);gain.gain.exponentialRampToValueAtTime(.0001,at+.8);oscillator.connect(gain);gain.connect(toneContext.destination);oscillators.add(oscillator);oscillator.onended=()=>{oscillators.delete(oscillator);gain.disconnect();oscillator.disconnect()};oscillator.start(at);oscillator.stop(at+.85)
    }catch(e){error.value='参考音无法播放：'+e.message}
  }
  function stopMetronome(){clearInterval(metroTimer);metronome.value=false;for(const osc of oscillators){try{osc.stop()}catch{}}oscillators.clear()}
  async function toggleMetronome(){
    if(metronome.value){stopMetronome();return}
    if(!Number.isFinite(bpm.value)||bpm.value<20||bpm.value>400){error.value='节拍器 BPM 范围为 20–400。';return}
    try{
      await prepareTone();metroNext=toneContext.currentTime+.05;metroBeat=0;metronome.value=true
      metroTimer=setInterval(()=>{while(metroNext<toneContext.currentTime+.1){const osc=toneContext.createOscillator(),gain=toneContext.createGain();osc.frequency.value=metroBeat%meter.value===0?1300:850;gain.gain.setValueAtTime(volume.value/100*.45,metroNext);gain.gain.exponentialRampToValueAtTime(.0001,metroNext+.04);osc.connect(gain);gain.connect(toneContext.destination);oscillators.add(osc);osc.onended=()=>{oscillators.delete(osc);osc.disconnect();gain.disconnect()};osc.start(metroNext);osc.stop(metroNext+.05);metroNext+=60/bpm.value;metroBeat++}},25)
    }catch(e){error.value='节拍器启动失败：'+e.message;stopMetronome()}
  }
  watch([rate,volume],()=>{if(audio.value){audio.value.playbackRate=rate.value;audio.value.preservesPitch=true;audio.value.volume=volume.value/100}})
  watch([bpm,meter],()=>{if(!Number.isFinite(bpm.value)||bpm.value<20||bpm.value>400||![3,4].includes(meter.value))stopMetronome()})
  watch(now,time=>{if(!viewFull.value&&followPlayback.value&&(time<timelineRange.value.start||time>=timelineRange.value.end)){viewStart.value=windowContaining(time,timelineTotal.value,viewSpan.value).start}})
  watch([start,end],()=>{if(playing.value&&!validSelection.value)stop()})
  function visibility(){if(document.hidden){stop();stopMetronome()}}
  document.addEventListener('visibilitychange',visibility)
  onUnmounted(()=>{cancel(true);stop();stopMetronome();toneContext?.close();if(audioUrl.value)URL.revokeObjectURL(audioUrl.value);document.removeEventListener('visibilitychange',visibility)})
  return {transcribeStem,setOutput,profile,setProfile,viewFull,viewStart,viewSpan,followPlayback,jumpTime,timelineTotal,timelineRange,zoomTimeline,moveTimeline,fitAnalysis,jumpTo,selectAt,syncTime,buffer,fileName,audioUrl,error,status,busy,progress,analysis,notes,chords,engine,history,start,end,bpm,meter,channel,tuning,minHz,maxHz,gateDb,rate,volume,loop,now,playing,mode,minDuration,onsetThreshold,waveform,duration,hasAudio,validSelection,visibleNotes,noteFilter,selectedId,selectedNote,targetMidi,referenceEnabled,referenceStats,stale,visualStart,visualEnd,currentFrame,metronome,tapCount,lastSaved,prepareGpuAudio,applyExternalPitch,applyScoreResult,remember,undo,cancel,stop,playerStarted,playerPaused,play,seek,loadFile,demo,run,editNote,removeNote,merge,transpose,quantize,addNote,exportData,importProject,tap,soundNote,toggleMetronome}
}
