<script setup>
import { ref } from 'vue'
import { pick } from '../../lib/toybox'
const emit = defineEmits(['save'])
const domains = ['物理', '音乐', '摄影', '电影', '文学', '数学', '城市', '自然', '历史', '编程']
const selected = ref(['物理', '音乐', '摄影', '文学', '城市', '自然'])
const duration = ref(15)
const result = ref(null)
const lenses = {
  物理: ['叠加', '对称', '尺度', '随机', '时间'], 音乐: ['节奏', '重复', '留白', '和声', '起伏'],
  摄影: ['光影', '构图', '颜色', '瞬间', '细节'], 电影: ['镜头', '转场', '悬念', '视角', '氛围'],
  文学: ['隐喻', '叙述', '意象', '视角', '节奏'], 数学: ['模式', '结构', '边界', '概率', '无限'],
  城市: ['路径', '角落', '边界', '记忆', '人造与自然'], 自然: ['生长', '季节', '纹理', '声音', '变化'],
  历史: ['因果', '日常', '变迁', '证据', '偶然'], 编程: ['规则', '生成', '交互', '反馈', '自动化'],
}
const outputs = { 物理: '一个有明确预测的小实验', 音乐: '一段节奏或一份三首歌的构想', 摄影: '三张照片的拍摄计划或速写', 电影: '三个镜头的分镜', 文学: '一段不超过 200 字的文字', 数学: '一个图形或一个可检验的猜想', 城市: '一条微型观察路线', 自然: '一页自然观察记录', 历史: '一张带疑问的时间线', 编程: '一个十行伪代码的小工具' }
function generate() {
  const pool = selected.value.length >= 2 ? selected.value : domains
  const a = pick(pool), b = pick(pool.filter(x => x !== a)), lens = pick(lenses[a])
  result.value = { title: `${a} × ${b}`, lens, body: `借用「${a}」里的「${lens}」，重新看待「${b}」。在 ${duration.value} 分钟内，做出${outputs[b]}。\n\n先写一个直觉 → 找一个具体例子 → 留下一个反例或仍未解决的问题。`, duration: duration.value }
}
generate()
function toggle(domain) { selected.value = selected.value.includes(domain) ? selected.value.filter(x => x !== domain) : [...selected.value, domain] }
</script>
<template>
  <div class="lab-tool-grid">
    <div class="lab-controls">
      <p class="lab-overline">01 / CONNECT THE DOTS</p><h2>灵感漫游机</h2>
      <p class="lab-muted">把两个熟悉的领域放在一起，看看会长出什么。没有标准答案。</p>
      <fieldset><legend>今天想带上哪些兴趣</legend><div class="lab-chips"><button v-for="domain in domains" :key="domain" :aria-pressed="selected.includes(domain)" @click="toggle(domain)">{{ domain }}</button></div></fieldset>
      <p v-if="selected.length < 2" class="lab-hint">至少选两项会更贴合你；现在从全部兴趣中抽取。</p>
      <label class="lab-field">留给好奇心的时间 <select v-model="duration"><option :value="5">5 分钟</option><option :value="15">15 分钟</option><option :value="30">30 分钟</option></select></label>
      <button class="lab-primary" @click="generate">再碰撞一次 ↗</button>
    </div>
    <div class="lab-prompt-card" aria-live="polite">
      <div class="lab-card-top"><span>YOUR SMALL EXPERIMENT</span><span>{{ result.duration }} MIN</span></div>
      <div class="lab-orbit" aria-hidden="true"><i></i><i></i><b>✦</b></div>
      <h3>{{ result.title }}</h3><p class="lab-lens">从「{{ result.lens }}」开始</p>
      <p class="lab-preline">{{ result.body }}</p>
      <button class="lab-secondary" @click="emit('save', { title: result.title, body: result.body, kind: '灵感' })">放进口袋收藏 ＋</button>
    </div>
  </div>
</template>
