<script setup>
import {computed,ref,shallowRef,watch} from 'vue'
const catalog=shallowRef(null),loading=ref(false),error=ref(''),query=ref(''),kind=ref('preset'),tag=ref(''),plugin=ref(''),page=ref(1),status=ref('')
const names={preset:'音源 / 通道预设',sample:'音频采样',effect:'效果器 / 混音预设',score:'乐谱 / MIDI',impulse:'混响脉冲', 'flex-pack':'FLEX 整包','plugin-entry':'插件数据库入口',envelope:'包络',other:'其他资源'}
const aliases={'木吉他':'吉他 原声','电钢':'电钢琴','温暖':'柔和','暖':'柔和','清音':'干净','合成铺底':'铺底'}
async function load(){loading.value=true;error.value='';try{const url=new URL(import.meta.env.BASE_URL+'data/fl-library.json',window.location.href);const response=await fetch(url,{cache:'no-store'});if(!response.ok)throw new Error('索引尚未生成，请运行独立版目录的 refresh_library.bat。');const data=await response.json();if(data.version!==1||!Array.isArray(data.items))throw new Error('索引格式不正确。');catalog.value=data;status.value='已加载本机文件清单。名称与标签用于筛候选，没有自动试听或测量音色相似度。'}catch(e){error.value=e.message}finally{loading.value=false}}
const plugins=computed(()=>[...new Set((catalog.value?.items||[]).filter(r=>!kind.value||r.kind===kind.value).map(r=>r.plugin))].sort())
const matches=computed(()=>{
  let text=query.value.trim().toLocaleLowerCase();for(const [a,b] of Object.entries(aliases))text=text.replaceAll(a,b)
  const words=text.split(/\s+/).filter(Boolean)
  return (catalog.value?.items||[]).filter(r=>(!kind.value||r.kind===kind.value)&&(!tag.value||r.tags.includes(tag.value))&&(!plugin.value||r.plugin===plugin.value)).map(r=>{
    const full=[r.name,r.path,r.plugin,...r.tags].join(' ').toLocaleLowerCase()
    return {row:r,score:words.every(w=>full.includes(w))?words.reduce((sum,w)=>sum+(r.name.toLocaleLowerCase().includes(w)?4:r.tags.includes(w)?2:1),0):-1}
  }).filter(r=>r.score>=0).sort((a,b)=>b.score-a.score||a.row.path.localeCompare(b.row.path)).map(r=>r.row)
})
const pages=computed(()=>Math.max(1,Math.ceil(matches.value.length/60))),visible=computed(()=>matches.value.slice((page.value-1)*60,page.value*60))
watch([query,kind,tag,plugin],()=>page.value=1)
watch(kind,()=>plugin.value='')
async function copy(row){try{await navigator.clipboard.writeText(catalog.value.root.replaceAll('\\','/')+'/'+row.path);status.value='已复制完整路径：'+row.path}catch(e){error.value='无法复制，请直接选中下方路径文本。'}}
</script>
<template>
  <div class="fl-library">
    <div class="music-actions"><button class="music-primary" :disabled="loading" @click="load">{{ loading?'正在加载音色索引…':catalog?'重新加载音色索引':'加载本机音色索引' }}</button><span v-if="catalog" class="music-muted">{{ catalog.filesScanned.toLocaleString() }} 个已扫描文件 · {{ catalog.indexed.toLocaleString() }} 个资源条目 · {{ catalog.scannedAt.slice(0,10) }}</span></div>
    <p class="music-hint">只读索引 D:/Program Files (x86)/FL/Data/Patches。可用中文类别与英文预设名搜索；标签由名称和目录推断，不是试听结论。FLEX 仅列出整包，未解析包内预设。</p>
    <template v-if="catalog">
      <div class="music-fields"><label class="music-field fl-library-search">找音色 / 预设<input v-model="query" type="search" placeholder="例如：木吉他、钢琴、Rhodes、Strat、柔和" /></label><label class="music-field">资源类型<select v-model="kind"><option value="">全部资源</option><option v-for="(label,key) in names" :key="key" :value="key">{{ label }} · {{ catalog.kinds[key]||0 }}</option></select></label><label class="music-field">乐器 / 质感标签<select v-model="tag"><option value="">全部标签</option><option v-for="(count,name) in catalog.tags" :key="name" :value="name">{{ name }} · {{ count }}</option></select></label><label class="music-field">音源 / 所在目录<select v-model="plugin"><option value="">全部目录</option><option v-for="name in plugins" :key="name" :value="name">{{ name }}</option></select></label></div>
      <p class="music-muted">找到 {{ matches.length.toLocaleString() }} 条 · 第 {{ page }} / {{ pages }} 页。{{ catalog.root }}</p>
      <div class="fl-library-results"><article v-for="row in visible" :key="row.id" class="fl-library-row"><div><strong>{{ row.name }}</strong><span class="music-tag">{{ row.plugin }} · {{ row.extension }}</span><p class="fl-library-path">{{ row.path }}</p><small>{{ names[row.kind]||row.kind }}{{ row.tags.length?' · 名称标签：'+row.tags.join(' / '):'' }}</small></div><button @click="copy(row)">复制完整路径</button></article><p v-if="!visible.length" class="music-muted">没有匹配项。试试减少关键词，或切换资源类型和标签。</p></div>
      <div class="music-pagination"><button :disabled="page<=1" @click="page--">前 60 条</button><span>{{ page }} / {{ pages }}</span><button :disabled="page>=pages" @click="page++">后 60 条</button></div>
      <p class="music-hint">新增或删除音色后，双击独立版目录的 refresh_library.bat 重新扫描，再点“重新加载”。复制路径后在文件管理器或 FL Browser 中定位；索引不会自动加载插件。完整清单保存在独立版 data/fl-library.json，以后问我音色时可以直接检索这个清单。</p>
    </template>
    <p v-if="status" class="music-status" role="status">{{ status }}</p><p v-if="error" class="music-error" role="alert">{{ error }}</p>
  </div>
</template>
<style scoped>
.fl-library-search{flex:1;min-width:220px}.fl-library-search input{width:100%}.fl-library-results{max-height:620px;overflow:auto;border-top:1px solid #34505c}.fl-library-row{display:flex;align-items:center;gap:15px;padding:13px 0;border-bottom:1px solid #34505c}.fl-library-row>div{flex:1;min-width:0}.fl-library-row strong{margin-right:10px}.fl-library-row small{font-size:11px;color:#9ab5c3}.fl-library-path{font:11px/1.6 monospace;overflow-wrap:anywhere;color:#a7e8cc;margin:6px 0!important;user-select:text}.fl-library-row button{flex-shrink:0}
</style>
