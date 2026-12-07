<script setup>
import {computed,onUnmounted,ref,watch} from 'vue'
import {downloadFile} from '../../lib/toybox.js'
const props=defineProps({prepareAudio:Function,busy:Boolean,hasAudio:Boolean,volume:Number,minimal:Boolean})
const emit=defineEmits(['load-audio','pitch-result','transcribe-stem','profile','score-result'])
const previewAudio=ref(null),previewUrl=ref(''),previewName=ref('')
const lineDecode=ref(true),octaveCheck=ref(false)
const semitones=ref(0),recent=ref([]),recentId=ref(''),connected=ref(false),engineAvailable=ref(false),scoreReady=ref(false),scoreModel=ref('large'),connecting=ref(false),error=ref(''),message=ref(''),files=ref([]),selected=ref(''),group=ref('input'),quality=ref('full'),mode=ref('vocals'),job=ref(null),running=ref(false),loading=ref(false),requestContext=ref(null)
let timer,controller,disposed=false,pollGeneration=0,cancelRequested=false
const candidates=computed(()=>files.value.filter(f=>f.group===group.value))
const labels={vocals:'人声',accompaniment:'伴奏（原混音减人声）',drums:'鼓',bass:'贝斯',other:'其他乐器',shifted:'升降调选区',remaining:'其余混音（原音减贝斯）',preview:'合成试听预览'}
async function api(path,options={}){
  const response=await fetch('/vocal-api'+path,{...options,headers:{'X-Vocal-Local':'1',...options.headers}})
  if(!response.ok){let data;try{data=await response.json()}catch{}throw new Error(data?.error||`本机服务暂不可用（${response.status}）`)}return response
}
async function refreshRecent(){try{recent.value=(await(await api('/jobs')).json()).jobs.filter(j=>j.state==='done'&&['separate','shift','bass','bassfull','score'].includes(j.kind))}catch{}}
async function restore(){error.value='';try{const data=await(await api('/jobs/'+recentId.value)).json();if(data.state!=='done')throw new Error('任务尚未完成。');job.value=data;requestContext.value=null;message.value='已恢复已完成的音频结果。'}catch(e){error.value=e.message}}
async function connect(){
  connecting.value=true;error.value=''
  try{const health=await(await api('/health')).json();if(health.service!=='vocal-local-v1')throw new Error('本机服务类型不匹配。');engineAvailable.value=!!health.available;scoreReady.value=!!health.scoreReady;const data=await(await api('/library')).json();files.value=data.files;await refreshRecent();connected.value=true;message.value=engineAvailable.value?`已连接。找到 ${data.files.length} 个可读取的 Vocal 音频，文件保持原样。`:'F: 盘 / Vocal 引擎未连接：可以恢复、试听和下载 E: 盘的已有结果，'+(scoreReady.value?'MuScriptor 全曲转谱仍可用。':'')+'重新连接硬盘后点“连接 / 刷新”，再运行新分析。'}
  catch(e){connected.value=false;error.value=e.message+' 请双击实验版的「启动扒谱声乐工作台.bat」启动本机引擎。'}finally{connecting.value=false}
}
async function loadLibrary(){
  const file=files.value.find(f=>f.id===selected.value);if(!file)return
  loading.value=true;error.value=''
  try{const blob=await(await api('/library/'+file.id+'/audio')).blob();if(!disposed){emit('load-audio',new File([blob],file.name,{type:'audio/wav'}));message.value='已读入副本。可以在上方选择 A/B，再分轨或检测音高。'}}catch(e){error.value=e.message}finally{loading.value=false}
}
async function poll(id,generation){
  try{
    const data=await(await api('/jobs/'+id,{signal:controller.signal})).json()
    if(disposed||generation!==pollGeneration)return
    job.value=data
    if(data.state==='running'){timer=setTimeout(()=>poll(id,generation),1000);return}
    running.value=false
    if(data.state==='error')error.value=data.error
    else if(data.state==='done'){refreshRecent();message.value=data.result.kind==='separate'?'分轨完成。下载 WAV，或载入主区后继续分析。':data.result.kind==='shift'?'选区升降调完成。可下载或载入主区。':data.result.kind==='score'?'MuScriptor 全曲转谱完成。试听合成预览，满意后应用音符到时间轴。':['bass','bassfull'].includes(data.result.kind)?'贝斯分轨与贝斯线解码完成，可试听贝斯并应用音符。':'CREPE 检测完成。点击下方按钮应用到当前片段。'}
    else message.value='任务已取消。'
  }catch(e){if(e.name!=='AbortError'&&!disposed){running.value=false;error.value=e.message+' 服务重连后可以重新提交。'}}
}
async function run(kind){
  error.value=''
  try{
    if(kind==='score'?!scoreReady.value:!engineAvailable.value)throw new Error(kind==='score'?'MuScriptor 引擎不可用：需要 E:\\Python311 与 F:\\vocal\\models 权重，请用启动器重启本机引擎。':'新 GPU 分析需要重新连接 F: 盘；已有结果仍可恢复。')
    const maximum=['bassfull','score'].includes(kind)?300:['separate','bass'].includes(kind)?30:60,source=props.prepareAudio(maximum,['bassfull','score'].includes(kind)?'full':'selection')
    if(source.duration>maximum)throw new Error(`${['separate','bass'].includes(kind)?'分轨':kind==='score'?'MuScriptor 转谱':kind==='shift'?'升降调':'CREPE'}每次最多 ${maximum} 秒，请缩短 A/B 选区。`)
    const query=new URLSearchParams({kind,lineDecode:lineDecode.value?1:0,octaveCheck:octaveCheck.value?1:0,semitones:kind==='shift'?semitones.value:0,title:source.title,mode:mode.value,quality:quality.value,model:scoreModel.value,offset:source.offset,minHz:source.minHz,maxHz:source.maxHz,gateDb:source.gateDb,channel:source.channel,profile:source.profile})
    requestContext.value={sourceKey:source.sourceKey,signature:source.signature,scope:source.scope}
    cancelRequested=false;running.value=true;job.value=null;message.value='准备本机推理环境，首次载入可能需要数十秒…';controller=new AbortController()
    const data=await(await api('/jobs?'+query,{method:'POST',body:source.wav,headers:{'Content-Type':'audio/wav'}})).json()
    job.value={id:data.id,state:'running',stage:'启动本机推理…',progress:0};if(disposed||cancelRequested){await api('/jobs/'+data.id+'/cancel',{method:'POST'});running.value=false;job.value={...job.value,state:'cancelled'};return}poll(data.id,++pollGeneration)
  }catch(e){running.value=false;if(e.name!=='AbortError')error.value=e.message}
}
async function cancel(){
  cancelRequested=true;clearTimeout(timer);pollGeneration++;controller?.abort()
  try{if(job.value?.id)await api('/jobs/'+job.value.id+'/cancel',{method:'POST'})}catch(e){error.value=e.message}
  running.value=false;message.value='已请求终止本机任务。';if(job.value)job.value={...job.value,state:'cancelled'}
}
function runBass(full=false){emit('profile','bass');run(full?'bassfull':'bass')}
async function preview(file){loading.value=true;error.value='';try{const blob=await(await api(`/jobs/${job.value.id}/file/${file.name}`)).blob();previewAudio.value?.pause();if(previewUrl.value)URL.revokeObjectURL(previewUrl.value);previewUrl.value=URL.createObjectURL(blob);previewName.value=labels[file.stem]||file.stem}catch(e){error.value=e.message}finally{loading.value=false}}
function previewStarted(){previewAudio.value.volume=Math.max(0,Math.min(1,(props.volume??12)/100))}
function visibility(){if(document.hidden)previewAudio.value?.pause()}
document.addEventListener('visibilitychange',visibility)
watch(()=>props.volume,()=>{if(previewAudio.value)previewAudio.value.volume=Math.max(0,Math.min(1,(props.volume??12)/100))})
async function output(file,load){
  loading.value=true;error.value=''
  try{const blob=await(await api(`/jobs/${job.value.id}/file/${file.name}`)).blob(),name=`${labels[file.stem]||file.stem}-${job.value.id.slice(0,6)}.wav`;if(load){if(file.stem==='bass')emit('profile','bass');emit('load-audio',new File([blob],name,{type:'audio/wav'}))}else downloadFile(name,await blob.arrayBuffer(),'audio/wav')}
  catch(e){error.value=e.message}finally{loading.value=false}
}
function applyPitch(){emit('pitch-result',{...job.value.result,...requestContext.value})}
function applyScore(){if(!requestContext.value){error.value='恢复的历史结果无法确认对应原音频，请重新转谱。';return}emit('score-result',{...job.value.result,...requestContext.value});message.value='已发送全曲音符到主工作区，按吉他 / 键盘 / 贝斯分组写入原曲时间轴。'}
async function transcribeStem(file){
  loading.value=true;error.value=''
  try{
    if(!requestContext.value)throw new Error('恢复的历史分轨无法确认对应原音频，请重新分轨。')
    const blob=await(await api(`/jobs/${job.value.id}/file/${file.name}`)).blob()
    emit('transcribe-stem',{blob,stem:file.stem,offset:job.value.result.offset||0,duration:job.value.result.duration,...requestContext.value})
    message.value='正在主工作区识别此分轨，原曲保持不变，音符保留原曲时间位置。'
  }catch(e){error.value=e.message}finally{loading.value=false}
}
onUnmounted(()=>{document.removeEventListener('visibilitychange',visibility);previewAudio.value?.pause();if(previewUrl.value)URL.revokeObjectURL(previewUrl.value);disposed=true;cancelRequested=true;clearTimeout(timer);controller?.abort();if(running.value&&job.value?.id)api('/jobs/'+job.value.id+'/cancel',{method:'POST'}).catch(()=>{})})
</script>
<template>
  <section class="music-card music-gpu-panel"><div v-if="!props.minimal" class="music-section-heading"><div><p class="music-eyebrow">LOCAL ENGINE / VOCAL BRIDGE</p><h2>先选乐器，再分轨扒谱</h2></div><span class="music-tag">{{ connected?'本机引擎已连接':'可选增强引擎' }}</span></div>
    <p class="music-muted">复用 F 盘现有 Demucs / CREPE 模型与运行环境。只读原文件；选区与结果保存在独立实验版，本机 CPU / GPU 处理，不上传云端。</p>
    <div class="music-actions"><button :disabled="connecting||running" @click="connect">{{ connecting?'连接中…':connected?'刷新 Vocal 音频库':'连接本机 Vocal 引擎' }}</button><span class="music-hint">需要通过实验版启动器开启服务。</span></div>
    <template v-if="connected"><div v-if="recent.length" class="music-fields"><label class="music-field music-library-select">分轨 / 升降调 · 刷新后可恢复<select v-model="recentId"><option value="">选择之前的结果</option><option v-for="item in recent" :key="item.id" :value="item.id">{{ item.title }} · {{ item.duration.toFixed(1) }}s · {{ item.id.slice(0,6) }}</option></select></label><button :disabled="!recentId||running||loading" @click="restore">恢复音频结果</button></div><details class="music-details"><summary>打开 F:/vocal 的已有录音、歌曲或分轨</summary><div class="music-fields"><label class="music-field">来源<select v-model="group" @change="selected=''"><option value="input">原始音频 input</option><option value="output">已有分轨 output</option><option value="recordings">录音 recordings</option></select></label><label class="music-field music-library-select">音频<select v-model="selected"><option value="">选择一个文件</option><option v-for="f in candidates" :key="f.id" :value="f.id">{{ f.name }} · {{ f.duration.toFixed(1) }}s</option></select></label><button :disabled="!selected||loading||running||busy" @click="loadLibrary">读入主工作区</button></div><p class="music-hint">目前列出 ≤80 MB 的 PCM WAV。可以直接读取已有 vocals / accompaniment / bass 轨；其他格式仍可用上方导入音频。</p></details>
      <div v-if="!props.minimal" class="music-actions" style="margin-top:18px"><button class="music-primary" :disabled="!engineAvailable||!hasAudio||running||busy||loading" @click="runBass(false)">贝斯 A/B · 分轨 + 拨弦起音 · ≤30s</button><button class="music-primary" :disabled="!engineAvailable||!hasAudio||running||busy||loading" @click="runBass(true)">全曲贝斯 · ≤5分钟</button><label class="music-check"><input v-model="lineDecode" :disabled="running" type="checkbox">贝斯线连贯修正 · 保留真实停顿</label><label class="music-check"><input v-model="octaveCheck" :disabled="running" type="checkbox">pYIN 八度交叉复核（较慢）</label><span class="music-hint">只标记分歧，可逐音试听决定。自动使用 28–350 Hz；适合五弦低 B 与四弦低 E。</span></div><div class="music-fields"><label class="music-field">分轨方式<select v-model="mode"><option value="bass">只拆贝斯 + 其余混音 · 单模型</option><option value="vocals">人声 + 伴奏 · 单模型</option><option value="stems">鼓 / 贝斯 / 其他 / 人声 · 四模型</option></select></label><button class="music-primary" :disabled="!engineAvailable||!hasAudio||running||busy||loading" @click="run('separate')">分离当前 A/B 选区 · ≤30s</button><template v-if="!props.minimal"><label class="music-field">CREPE 模型<select v-model="quality"><option value="full">Full · 更强</option><option value="tiny">Tiny · 更快</option></select></label><button class="music-ai" :disabled="!engineAvailable||!hasAudio||running||busy||loading" @click="run('crepe')">CREPE 单旋律音高 · ≤60s</button></template><label class="music-field">MuScriptor 档位<select v-model="scoreModel"><option value="large">Large · 更强</option><option value="medium">Medium · 更快</option></select></label><button class="music-ai" :disabled="!scoreReady||!hasAudio||running||busy||loading" title="多乐器全曲转谱：吉他 / 钢琴 / 贝斯一次出谱" @click="run('score')">MuScriptor 全曲多乐器转谱 · ≤5分钟</button><button v-if="running" @click="cancel">取消本机任务</button></div>
      <p class="music-hint">MuScriptor 独立运行（E:\\Python311 + GPU），不依赖 F 盘 Vocal 环境；输出吉他 / 钢琴 / 贝斯分组音符与合成试听预览，乐器标签为模型估计，建议对照原音核实。</p>
      <p class="music-hint">分轨保留立体声；CREPE 按上方声道、音域与噪声门设置分析，适合单人清唱或分离后的人声。伴奏是「原音减人声」；鼓、贝斯和其他轨为模型估计，可能有串音。分离后载入的是选区音频，新时间轴从 0 开始。</p>
      <div class="music-fields"><label class="music-field">选区整体升降调 / 半音<input v-model.number="semitones" type="number" min="-12" max="12" step="1"></label><button :disabled="!engineAvailable||!hasAudio||running||busy||loading||!Number.isInteger(semitones)||semitones===0||Math.abs(semitones)>12" @click="run('shift')">保持时长升降调 · ≤60s</button><span class="music-hint">适合分离后的伴奏试调；会改变音色，不保持共振峰。</span></div>
    </template>
    <p v-if="message" class="music-status" role="status">{{ message }}</p><p v-if="error" class="music-error" role="alert">{{ error }}</p>
    <div v-if="running" class="music-callout"><span>{{ job?.stage || message }}</span><progress :value="job?.progress||0" max="100"></progress><small>分阶段进度，不代表剩余时间。首次载入和四模型分轨会更久。</small></div>
    <div v-if="previewUrl" class="music-callout"><p>分轨试听：{{ previewName }}（跟随上方音量设置）</p><audio ref="previewAudio" :src="previewUrl" :volume="(volume??12)/100" controls preload="metadata" @play="previewStarted"></audio></div>
    <div v-if="job?.state==='done'" class="music-gpu-results"><p class="music-eyebrow">{{ job.result.device?.toUpperCase() }} / {{ job.result.kind==='separate'?'STEMS':job.result.kind==='score'?'SCORE · '+job.result.notes.length+' NOTES':['bass','bassfull'].includes(job.result.kind)?'BASS + PITCH + ONSETS':job.result.kind==='shift'?'KEY SHIFT · '+job.result.semitones+' 半音':'CREPE PITCH' }} · {{ job.result.duration.toFixed(2) }} s</p><p class="music-hint">来源：{{ job.title || '已保存选区' }} · 原选区 {{ (job.result.offset||0).toFixed(2) }}–{{ ((job.result.offset||0)+job.result.duration).toFixed(2) }}s</p><div v-for="file in job.result.files||[]" :key="file.name" class="music-stem-row"><strong>{{ labels[file.stem]||file.stem }}</strong><button :disabled="loading" @click="preview(file)">试听此分轨</button><button v-if="!props.minimal&&['other','bass','vocals','accompaniment','remaining'].includes(file.stem)" :disabled="loading||busy||running||!requestContext||job.result.duration>30.05" @click="transcribeStem(file)">多音转谱 → 原曲位置</button><button :disabled="loading||busy" @click="output(file,true)">载入主区继续扒谱</button><button :disabled="loading" @click="output(file,false)">下载 WAV</button></div><button v-if="!props.minimal&&['crepe','bass','bassfull'].includes(job.result.kind)" class="music-primary" :disabled="busy||!requestContext" @click="applyPitch">应用检测音符到原曲时间轴</button><button v-if="job.result.kind==='score'" class="music-primary" :disabled="busy||!requestContext" @click="applyScore">应用全曲音符到时间轴（吉他/钢琴/贝斯分组）</button><p class="music-hint">结果文件保留在实验版 vocal_engine/runs。分离不能恢复录音中不存在的信息；建议对照原音核实。</p></div>
  </section>
</template>
