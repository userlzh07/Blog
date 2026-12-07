<script setup>
import {computed,onMounted,ref,shallowRef} from 'vue'
import {compareTimbres,timbreHints} from '../../lib/music/timbreFeatures.js'
import {allSounds,saveSound,removeSound,validFingerprint} from '../../lib/music/renderedBank.js'
import {encodeWav} from '../../lib/music/export.js'
import {downloadFile} from '../../lib/toybox.js'
const props=defineProps({reference:Object,candidates:Array,instrument:String})
const emit=defineEmits(['preview','candidate'])
const local=shallowRef([]),factory=shallowRef(null),error=ref(''),status=ref(''),busy=ref(false),category=ref('auto'),source=ref('all')
const tags={bass:['贝斯'],guitar:['吉他'],piano:['钢琴','电钢琴','键盘'],synth:['铺底','主音']}
const results=computed(()=>{
 if(!props.reference)return[]
 const rows=[...(source.value==='factory'?[]:local.value.map(r=>({...r,origin:'local'}))),...(source.value==='local'?[]:(factory.value?.items||[]).map(r=>({...r,origin:'factory'})))]
 const wanted=category.value==='auto'?tags[props.instrument]||[]:category.value?[category.value]:[]
 const selected=wanted.length?rows.filter(r=>!r.tags?.length||r.tags.some(t=>wanted.includes(t))):rows
 return selected.map(row=>({...row,comparison:compareTimbres(props.reference.fingerprint,row.fingerprint)})).sort((a,b)=>a.comparison.distance-b.comparison.distance).slice(0,8)
})
onMounted(async()=>{try{local.value=(await allSounds()).filter(r=>validFingerprint(r.fingerprint))}catch(e){error.value=e.message}})
async function loadFactory(){error.value='';busy.value=true;try{const response=await fetch(new URL(import.meta.env.BASE_URL+'data/timbre-sound-bank.json',window.location.href),{cache:'no-store'});if(!response.ok)throw new Error('真实声音库还未生成，请运行独立版目录 build_sound_bank.bat。');const data=await response.json();if(data.version!==2||!Array.isArray(data.items)||data.items.length>10000||data.items.some(r=>!/^[a-f0-9]{16}$/.test(r.id)||!validFingerprint(r.fingerprint)))throw new Error('声音库版本或特征格式不正确。');factory.value=data;status.value=`已载入 ${data.items.length} 个实际解码、分析过的声音；不是预设名检索。解码跳过 ${data.skippedDecode} 个，特征分析跳过 ${data.failedFeatures} 个。每个取开头最多 ${data.analyzedLimitSeconds} 秒。`}catch(e){error.value=e.message}finally{busy.value=false}}
async function saveCandidates(){error.value='';busy.value=true;try{for(const c of props.candidates||[]){if(!validFingerprint(c.fingerprint))continue;const existing=local.value.find(r=>r.name===c.name),id=existing?.id||crypto.randomUUID();if(!existing&&local.value.length>=80)throw new Error('我的声音库最多 80 条，请先移除不需要的记录。');const row={id,name:c.name,fingerprint:JSON.parse(JSON.stringify(c.fingerprint)),createdAt:new Date().toISOString(),audio:new Blob([encodeWav(c.samples,c.sampleRate)],{type:'audio/wav'}),tags:tags[props.instrument]||[],sampleRate:c.sampleRate};await saveSound(row);local.value=[...local.value.filter(r=>r.id!==id),row]}status.value='候选声音和特征已保存到此浏览器，刷新后可以再次匹配和试听。'}catch(e){error.value=e.message}finally{busy.value=false}}
async function materialize(row,action){error.value='';busy.value=true;let context
 try{let blob=row.audio;if(!blob){if(!/^[a-f0-9]{16}$/.test(row.id))throw new Error('声音 ID 无效。');const response=await fetch(new URL(import.meta.env.BASE_URL+'data/timbre-audio/'+row.id+'.wav',window.location.href));if(!response.ok)throw new Error('试听片段缺失，请重新生成声音库。');blob=await response.blob()}context=new(window.AudioContext||window.webkitAudioContext)();const decoded=await context.decodeAudioData(await blob.arrayBuffer()),samples=decoded.getChannelData(0).slice();emit(action,{id:row.id,name:row.name,samples,sampleRate:decoded.sampleRate,fingerprint:row.fingerprint,sourcePath:row.path||null})}catch(e){error.value=e.message}finally{await context?.close().catch(()=>{});busy.value=false}}
async function erase(row){try{await removeSound(row.id);local.value=local.value.filter(r=>r.id!==row.id);status.value='本地库记录已移除，原始 WAV 文件保持原样。'}catch(e){error.value=e.message}}
async function copyLocation(row){try{await navigator.clipboard.writeText((factory.value?.sourceRoot||'D:/Program Files (x86)/FL/Data/Patches').replaceAll('\\','/')+'/'+row.path);status.value='已复制原采样路径，可在 FL Browser / 文件管理器中定位。'}catch(e){error.value='无法复制，请选取上方路径文本。'}}
function exportLocal(){downloadFile('my-sound-bank-features.json',JSON.stringify({version:2,items:local.value.map(({audio,...row})=>row)},null,2),'application/json');status.value='已导出名称和特征，不含 WAV。原始渲染音频请保留备份。'}
</script>
<template>
<section class="studio-box sound-bank"><h3>让程序从真实声音里找候选</h3><p class="music-muted">① 分析参考片段 → ② 加载真实声音库 → ③ 试听排名。优先截取目标乐器的一个音；缺少可靠稳定基频时使用频谱比较；复杂混音不保证能分辨目标乐器。</p><div class="music-actions"><button class="music-primary" :disabled="busy" @click="loadFactory">{{ busy?'处理中…':factory?'刷新本机真实声音库':'加载本机真实声音库并匹配' }}</button><button :disabled="busy||!candidates?.length" @click="saveCandidates">保存当前候选到我的声音库</button><button :disabled="!local.length" @click="exportLocal">导出我的声音特征</button><span class="music-muted">我的库 {{ local.length }}/80 · 本机采样 {{ factory?.items.length||0 }}</span></div>
<div class="music-fields"><label class="music-field">声音库来源<select v-model="source"><option value="all">全部真实声音</option><option value="factory">本机采样</option><option value="local">我的声音库 / 已渲染预设</option></select></label><label class="music-field">匹配类别<select v-model="category"><option value="auto">按上方目标乐器筛选</option><option value="">不限类别</option><option v-for="label in ['吉他','钢琴','贝斯','键盘','弦乐','鼓','铺底','主音']" :key="label" :value="label">{{ label }}</option></select></label></div>
<p v-if="!reference" class="music-hint">先点“分析当前 A/B 参考音色”，或载入合成演示，排名就会出现。</p><p v-else-if="!results.length" class="music-hint">尚无该类别候选。加载声音库，或把匹配类别切到“不限类别”。</p>
<div class="sound-bank-results"><article v-for="(row,i) in results" :key="row.origin+row.id" class="sound-match"><strong>{{ i+1 }}. {{ row.name }}</strong><span>差异 {{ row.comparison.distance.toFixed(3) }} · {{ row.comparison.mode==='harmonic'?'单音泛音比较':'频谱比较' }}</span><p v-if="row.path" class="sound-path">{{ row.path }}</p><p class="music-hint">{{ timbreHints(reference.fingerprint,row.fingerprint) }}</p><div class="music-actions"><button :disabled="busy" @click="materialize(row,'preview')">试听这个候选</button><button :disabled="busy" @click="materialize(row,'candidate')">加入 A/B 候选</button><button v-if="row.path" @click="copyLocation(row)">复制原采样路径</button><button v-if="row.origin==='local'" :disabled="busy" @click="erase(row)">移除本地记录</button></div></article></div>
<details v-if="local.length"><summary>查看已保存的 {{ local.length }} 个声音</summary><p v-for="row in local" :key="row.id" class="music-hint">{{ row.name }} · {{ row.createdAt.slice(0,10) }}</p></details><p class="music-hint">库内每个本机采样都有真实声音与特征，但不代表已渲染全部 FL 预设。我的声音库保存于当前浏览器；清理浏览器数据会移除它，原 WAV 请保留。差异值是启发式排序，不是相似概率。</p><p v-if="status" class="music-status" role="status">{{ status }}</p><p v-if="error" class="music-error" role="alert">{{ error }}</p>
</section>
</template>
<style scoped>
.sound-bank{margin:22px 0}.sound-bank-results{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:12px;margin-top:12px}.sound-match{border:1px solid #34505c;border-radius:9px;padding:14px;overflow:hidden}.sound-match>span{display:block;color:#c5d8ac;font-size:12px;margin:6px 0}.sound-path{font:10px/1.6 monospace;color:#9eb8c6;overflow-wrap:anywhere}
</style>
