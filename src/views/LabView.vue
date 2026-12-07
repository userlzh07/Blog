<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import InspirationLab from '../components/lab/InspirationLab.vue'
import SoundLab from '../components/lab/SoundLab.vue'
import WaveLab from '../components/lab/WaveLab.vue'
import ProbabilityLab from '../components/lab/ProbabilityLab.vue'
import PaletteLab from '../components/lab/PaletteLab.vue'
import WanderLab from '../components/lab/WanderLab.vue'
import { downloadFile, pick, validateCards } from '../lib/toybox'
import '../lab.css'

const tools = [
  { id: 'inspiration', number: '01', title: '灵感漫游机', subtitle: '让不同兴趣撞个满怀', tag: '跨领域 · 抽一个想法', component: InspirationLab, art: 'orbit' },
  { id: 'sound', number: '02', title: '万物声化', subtitle: '用耳朵看看一组数字', tag: '数据 × 音乐', component: SoundLab, art: 'signal' },
  { id: 'waves', number: '03', title: '波形与拍频', subtitle: '两种节奏，一个新图案', tag: '物理 · 可交互模拟', component: WaveLab, art: 'waves' },
  { id: 'probability', number: '04', title: '反直觉实验室', subtitle: '先猜，再让随机回答', tag: '概率 · 预测与验证', component: ProbabilityLab, art: 'dots' },
  { id: 'palette', number: '05', title: '晚霞收藏器', subtitle: '把一小片光装进口袋', tag: '摄影 × 色彩', component: PaletteLab, art: 'palette' },
  { id: 'wander', number: '06', title: '城市漫游骰子', subtitle: '熟悉的小路，新的眼睛', tag: '散步 · 观察任务', component: WanderLab, art: 'path' },
]
const route = useRoute(), router = useRouter()
const active = computed(() => tools.find(tool => tool.id === route.query.tool) || tools[0])
const cards = ref([]), toast = ref(''), persistenceError = ref(''), noteTitle = ref(''), noteBody = ref(''), lastRemoved = ref(null), filter = ref('全部')
let toastTimer, unreadable = false, rawStored = null
const key = 'curiosity-lab.cards.v1'
try {
  rawStored = localStorage.getItem(key)
  if (rawStored) cards.value = validateCards(JSON.parse(rawStored))
} catch { unreadable = true; persistenceError.value = '暂时无法读取本机收藏。原记录不会被覆盖；本次新卡片仅暂存在页面中，请导出备份。' }
const visibleCards = computed(() => filter.value === '全部' ? cards.value : cards.value.filter(card => filter.value === '已尝试' ? card.done : !card.done))
function notify(text) { clearTimeout(toastTimer); toast.value = text; toastTimer = setTimeout(() => { toast.value = '' }, 3500) }
function persist() {
  if (unreadable) return false
  try { localStorage.setItem(key, JSON.stringify({ version: 1, cards: cards.value })); persistenceError.value = ''; return true }
  catch { persistenceError.value = '本机存储空间不足或不可用。本次改动仍在页面中，请先导出收藏。'; return false }
}
function save(data) {
  if (cards.value.some(card => card.title === data.title && card.body === data.body && card.kind === data.kind)) { notify('这张卡片已经在口袋里了。'); return false }
  if (cards.value.length >= 200) { notify('口袋已装满 200 张，请先导出整理。'); return false }
  cards.value.unshift({ id: crypto.randomUUID(), title: data.title.slice(0, 160), body: data.body.slice(0, 8000), kind: data.kind, note: '', created: new Date().toISOString(), done: false })
  notify(persist() ? '已放进口袋收藏，向下翻就能找到。' : '卡片已暂存，请导出备份。')
  return true
}
function scrollPocket() { document.getElementById("pocket")?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" }) }
async function select(tool, scroll = false) {
  await router.replace({ path: '/lab', query: { tool: tool.id } })
  if (scroll) document.getElementById('experiment')?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })
}
function remove(card) { lastRemoved.value = { card, index: cards.value.indexOf(card) }; cards.value = cards.value.filter(c => c.id !== card.id); persist(); notify('已移出，可在收藏区撤销最近一次。') }
function undo() { if (!lastRemoved.value) return; if (cards.value.length >= 200) { notify('口袋已满，请先整理一张，再撤销。'); return }; cards.value.splice(lastRemoved.value.index, 0, lastRemoved.value.card); lastRemoved.value = null; persist() }
function exportCards() { downloadFile('curiosity-pocket.json', JSON.stringify({ version: 1, cards: cards.value }, null, 2), 'application/json') }
async function importCards(event) {
  const file = event.target.files?.[0]; event.target.value = ''
  if (!file) return
  try {
    if (file.size > 16 * 1024 * 1024) throw new Error('收藏文件不能超过 16 MB。')
    const incoming = validateCards(JSON.parse(await file.text()))
    const fresh = incoming.filter(card => !cards.value.some(old => old.title === card.title && old.body === card.body && old.note === card.note))
    if (cards.value.length + fresh.length > 200) throw new Error('合并后超过 200 张，未导入，也没有改动现有收藏。')
    cards.value = [...fresh, ...cards.value]; const ok = persist(); notify(`合并了 ${fresh.length} 张卡片${ok ? '。' : '，请导出备份。'}`)
  } catch (e) { notify(e instanceof SyntaxError ? '不是有效的 JSON 收藏文件，未导入。' : e.message) }
}
function addNote() { if (!noteTitle.value.trim() || !noteBody.value.trim()) { notify('先写一个标题和一个问题吧。'); return }; if (save({ title: noteTitle.value.trim(), body: noteBody.value.trim(), kind: '我的猜想' })) { noteTitle.value = ''; noteBody.value = '' } }
onMounted(() => document.body.classList.add('curiosity-lab-active'))
onUnmounted(() => { document.body.classList.remove('curiosity-lab-active'); clearTimeout(toastTimer) })
</script>
<template>
  <main class="curiosity-lab">
    <div class="lab-grain" aria-hidden="true"></div>
    <header class="lab-hero lab-container">
      <div class="lab-hero-copy"><p class="lab-overline">A PLAYGROUND FOR A WANDERING MIND</p><h1>好奇心<span>试验场</span><i>✳</i></h1><p>把今天的奇怪念头，<br class="lab-mobile-break" />变成一个能动手玩的小实验。</p>
        <div class="lab-actions"><button class="lab-primary" @click="select(pick(tools), true)">不知道玩什么？抽一个 ↗</button><a class="lab-text-button" href="#pocket" @click.prevent="scrollPocket">我的口袋收藏 {{ cards.length }} ↓</a></div>
      </div>
      <div class="lab-hero-art" aria-hidden="true"><div class="lab-planet"></div><div class="lab-ring ring-one"></div><div class="lab-ring ring-two"></div><span class="lab-star">✧</span><span class="lab-art-caption">FOLLOW THE SMALL<br />INTERESTING THINGS.</span><span class="lab-coordinate">23.5° / endless possibilities</span></div>
    </header>
    <section class="lab-container lab-directory" aria-label="选择一个小实验">
      <div class="lab-section-line"><span>SIX WAYS TO GET A LITTLE LOST</span><span>本地运行 / 无需账号</span></div>
      <div class="lab-tool-tabs"><button v-for="tool in tools" :key="tool.id" :class="['lab-tool-tab', { selected: active.id === tool.id }]" :aria-pressed="active.id === tool.id" @click="select(tool)"><span class="lab-tab-number">{{ tool.number }}</span><strong>{{ tool.title }}</strong><span>{{ tool.subtitle }}</span><small>{{ tool.tag }}</small><i>↗</i></button></div>
    </section>
    <section id="experiment" class="lab-container lab-experiment" aria-label="当前小实验"><component :is="active.component" :key="active.id" @save="save" /></section>
    <section id="pocket" class="lab-container lab-pocket" aria-labelledby="pocket-title">
      <div class="lab-pocket-heading"><div><p class="lab-overline">THE THINGS WORTH KEEPING</p><h2 id="pocket-title">口袋收藏<span>{{ cards.length.toString().padStart(2, '0') }}</span></h2><p class="lab-muted">收藏问题、参数与瞬间。写一句自己的发现，比打卡更有意思。</p></div><div class="lab-actions"><button class="lab-secondary" @click="exportCards">导出 JSON ↓</button><label class="lab-secondary lab-import">导入收藏<input type="file" accept=".json,application/json" @change="importCards" /></label></div></div>
      <p v-if="persistenceError" class="lab-error" role="alert">{{ persistenceError }} <button v-if="rawStored" class="lab-text-button" @click="downloadFile('pocket-recovery.txt', rawStored)">导出原记录</button></p>
      <details class="lab-details lab-new-note"><summary>＋ 留一个自己的猜想</summary><div class="lab-inline"><label class="lab-field">一句话问题<input v-model="noteTitle" maxlength="160" placeholder="如果……会不会……？" /></label><button class="lab-secondary" @click="addNote">收进我的口袋</button></div><label class="lab-field">预测、做法，或者一个尚未想通的地方<textarea v-model="noteBody" rows="3" maxlength="8000" placeholder="先写预测，再找例子，给反例也留一个位置。"></textarea></label></details>
      <div class="lab-pocket-bar"><div class="lab-chips"><button v-for="item in ['全部', '还想试', '已尝试']" :key="item" :aria-pressed="filter === item" @click="filter = item">{{ item }}</button></div><button v-if="lastRemoved" class="lab-text-button" @click="undo">撤销上次移出 ↶</button></div>
      <div v-if="visibleCards.length" class="lab-saved-grid"><article v-for="card in visibleCards" :key="card.id" class="lab-saved-card"><div class="lab-card-top"><span>{{ card.kind }}</span><button class="lab-text-button" @click="remove(card)" :aria-label="`移出收藏：${card.title}`">移出 ×</button></div><h3>{{ card.title }}</h3><p class="lab-preline">{{ card.body }}</p><label class="lab-field">我的发现<textarea v-model="card.note" maxlength="2000" rows="3" placeholder="后来我发现……" @input="persist"></textarea></label><label class="lab-done"><input v-model="card.done" type="checkbox" @change="persist" />我已经试过了</label></article></div>
      <div v-else class="lab-pocket-empty"><span>＋</span><p>{{ cards.length ? '这一格还空着，慢慢来。' : '现在还是轻轻的一个口袋。\n试一个实验，留下第一张卡片。' }}</p></div>
      <p class="lab-storage-note">收藏仅保存在当前浏览器。清除浏览器数据或换设备前，请导出备份。图片原图与数字序列不写入收藏。</p>
    </section>
    <footer class="lab-container lab-footer"><span>没有进度条的人生，也可以有很多小发现。</span><span>LOCAL LAB / 2026</span></footer>
    <div v-if="toast" class="lab-toast" role="status">{{ toast }}</div>
  </main>
</template>
