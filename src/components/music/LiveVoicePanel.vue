<script setup>
import {computed,onUnmounted,ref} from 'vue'
import {yinPitch,resampleMono,hzToMidi,noteName,midiToHz} from '../../lib/music/dsp.js'
const props=defineProps({tuning:Number,targetMidi:Number})
const emit=defineEmits(['recorded','target'])
const devices=ref([]),deviceId=ref(''),levelDb=ref(-100)
const enabled=ref(false),pending=ref(false),recording=ref(false),hz=ref(null),confidence=ref(0),error=ref(''),elapsed=ref(0),follow=ref(true)
let stream,context,microphone,analyser,frame,last=0,recorder,parts=[],recordAt=0,limitTimer,serial=0,recordGeneration=0
const midi=computed(()=>hz.value?hzToMidi(hz.value,props.tuning):null),target=computed(()=>follow.value&&midi.value!==null?Math.round(midi.value):props.targetMidi),cents=computed(()=>midi.value===null?null:(midi.value-target.value)*100)
async function refreshDevices(){
  error.value=''
  let probe
  try{
    if(!navigator.mediaDevices?.getUserMedia)throw new Error('浏览器不支持音频输入。')
    probe=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false}})
    devices.value=(await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==='audioinput').map(d=>({id:d.deviceId,name:d.label||'未命名输入'}))
    if(!deviceId.value)deviceId.value=devices.value.find(d=>/donner|livejack/i.test(d.name))?.id||''
  }catch(e){error.value='未能列出输入：'+e.message}finally{probe?.getTracks().forEach(t=>t.stop())}
}
async function enable(){
  pending.value=true;error.value='';const id=++serial
  try{
    if(!navigator.mediaDevices?.getUserMedia)throw new Error('浏览器暂不支持麦克风，可直接导入录音。')
    const incoming=await navigator.mediaDevices.getUserMedia({audio:{...(deviceId.value?{deviceId:{exact:deviceId.value}}:{}),echoCancellation:false,noiseSuppression:false,autoGainControl:false}})
    if(id!==serial){incoming.getTracks().forEach(track=>track.stop());return}
    stream=incoming;context=new (window.AudioContext||window.webkitAudioContext)();await context.resume()
    if(id!==serial)return
    microphone=context.createMediaStreamSource(stream);analyser=context.createAnalyser();analyser.fftSize=8192;microphone.connect(analyser);enabled.value=true
    const data=new Float32Array(8192)
    const tick=now=>{
      if(!enabled.value)return
      if(now-last>90){analyser.getFloatTimeDomainData(data);let power=0;for(const sample of data)power+=sample*sample;levelDb.value=20*Math.log10(Math.max(1e-5,Math.sqrt(power/data.length)));const mono=resampleMono(data,context.sampleRate,11025),pitch=yinPitch(mono.subarray(Math.max(0,mono.length-1024)),11025,{minHz:65,maxHz:1200,gateDb:-50});hz.value=pitch.hz;confidence.value=pitch.confidence;last=now;if(recording.value)elapsed.value=(performance.now()-recordAt)/1000}
      frame=requestAnimationFrame(tick)
    };frame=requestAnimationFrame(tick)
  }catch(e){if(id===serial){error.value='麦克风未开启：'+e.message;stop()}}
  finally{if(id===serial)pending.value=false}
}
function stopRecord(){if(recorder?.state==='recording')recorder.stop();recording.value=false;clearTimeout(limitTimer)}
function stop(){serial++;pending.value=false;stopRecord();enabled.value=false;cancelAnimationFrame(frame);microphone?.disconnect();stream?.getTracks().forEach(track=>track.stop());context?.close().catch(()=>{});hz.value=null;levelDb.value=-100}
function record(){
  error.value=''
  try{
    if(!window.MediaRecorder)throw new Error('这个浏览器不支持录音，请用系统录音软件后导入。')
    const type=['audio/webm;codecs=opus','audio/webm','audio/mp4'].find(t=>MediaRecorder.isTypeSupported(t)),id=++recordGeneration
    recorder=new MediaRecorder(stream,type?{mimeType:type}:undefined);parts=[]
    recorder.ondataavailable=e=>{if(e.data.size)parts.push(e.data)}
    recorder.onstop=()=>{
      if(id!==recordGeneration)return
      const mime=recorder.mimeType||'audio/webm',blob=new Blob(parts,{type:mime}),extension=mime.includes('mp4')?'m4a':'webm'
      if(blob.size)emit('recorded',new File([blob],`我的清唱-${new Date().toISOString().replace(/[:.]/g,'-')}.${extension}`,{type:mime}))
      parts=[];recording.value=false;clearTimeout(limitTimer)
    }
    recorder.start();recording.value=true;recordAt=performance.now();elapsed.value=0;limitTimer=setTimeout(stopRecord,120000)
  }catch(e){error.value=e.message}
}
function visibility(){if(document.hidden)stop()}
document.addEventListener('visibilitychange',visibility)
onUnmounted(()=>{recordGeneration++;stop();document.removeEventListener('visibilitychange',visibility)})
</script>
<template>
  <section class="music-live-panel">
    <div class="music-section-heading"><div><p class="music-eyebrow">LIVE / LOCAL MICROPHONE</p><h2>声卡 / 麦克风输入 · 调音与录音</h2></div><span class="music-tag">{{ enabled ? '麦克风使用中' : '麦克风未开启' }}</span></div>
    <p class="music-muted">需要时再开启麦克风。声音不外放、不上传；关闭或离开页面会停止采集。录音最长两分钟，停止后进入扒谱工作区的音频中。</p>
    <div class="music-fields"><label class="music-field">录音输入设备<select v-model="deviceId" :disabled="enabled||pending"><option value="">系统默认输入</option><option v-for="device in devices" :key="device.id" :value="device.id">{{ device.name }}</option></select></label><button :disabled="enabled||pending" @click="refreshDevices">授权列出声卡输入</button></div><p class="music-hint">你的声卡是 Donner Livejack Lite。授权列出设备后优先选择名称含 Donner / Livejack 的输入，再开启采集。此处使用浏览器系统音频，不直接使用 ASIO；低延迟演奏与硬件直通监听请在 FL / 声卡中完成。这里不把输入声音送回扬声器。</p>
    <p class="music-hint">耳机插在 Donner 耳机输出口时，只负责播放，耳机线上的麦克风不会从这个口录入。暂时没有独立话筒时，可在输入设备里选电脑的“麦克风阵列 (Realtek)”。</p>
    <div v-if="enabled" class="music-callout" role="status">输入电平 {{levelDb.toFixed(0)}} dBFS · {{levelDb>-50?'已收到声音；音高还需稳定单音':'信号很低，请检查输入设备、话筒连接和增益'}}<progress :value="Math.max(0,levelDb+80)" max="80" aria-label="麦克风输入电平"></progress></div>
    <div class="music-live-grid"><div class="music-tuner"><span class="music-tuner-note">{{ midi===null?'—':noteName(midi) }}</span><span>{{ hz?hz.toFixed(1)+' Hz':'等待声音' }}</span><div class="music-meter"><i :style="{left: `${50+Math.max(-50,Math.min(50,cents||0))} %`.replace(' %','%')} "></i><b></b></div><p>{{ cents===null?'音高检测适合单人单音':`${cents>0?'+':''}${cents.toFixed(1)} 音分 · 相对 ${noteName(target)}` }}</p><small v-if="hz">周期性匹配 {{ (confidence*100).toFixed(0) }}%</small></div>
      <div class="music-mic-controls"><div class="music-actions"><button v-if="!enabled" class="music-primary" :disabled="pending" @click="enable">{{ pending?'等待麦克风权限…':'开启麦克风测音' }}</button><button v-else class="music-secondary" @click="stop">关闭麦克风</button><button v-if="enabled" class="music-primary" @click="recording?stopRecord():record()">{{ recording?`■ 停止录音 ${elapsed.toFixed(0)}s`:'● 开始清唱录音' }}</button></div><label class="music-check"><input v-model="follow" type="checkbox" />自动跟随最近音符</label><label v-if="!follow" class="music-field">固定目标音<select :value="targetMidi" @change="emit('target',Number($event.target.value))"><option v-for="m in 49" :key="m" :value="m+35">{{ noteName(m+35) }} · {{ midiToHz(m+35,tuning).toFixed(1) }} Hz</option></select></label><p class="music-hint">延音练习时可关闭自动跟随，固定一个目标音看偏差。这里显示音高与周期性，不把它解释成声种或唱功总分。</p></div></div>
    <p v-if="error" class="music-error" role="alert">{{ error }}</p>
  </section>
</template>
