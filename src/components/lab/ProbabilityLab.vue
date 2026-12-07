<script setup>
import { computed, ref, watch } from 'vue'
import { runProbability, birthdayProbability } from '../../lib/toybox'
const emit = defineEmits(['save'])
const kind = ref('birthday'), people = ref(23), trials = ref(1000), guess = ref(30), seed = ref('curiosity-01'), result = ref(null)
const title = computed(() => kind.value === 'birthday' ? '同一天生日，有多巧？' : '三扇门，要不要换？')
watch([kind, people, trials, seed], () => { result.value = null })
const theory = computed(() => kind.value === 'birthday' ? birthdayProbability(people.value) : 2 / 3)
const path = computed(() => result.value?.history.map((v, i, arr) => `${i ? 'L' : 'M'}${20 + i / Math.max(1, arr.length - 1) * 620},${190 - v * 160}`).join(' ') || '')
function run() { result.value = { ...runProbability(kind.value, Number(people.value), Number(trials.value), seed.value), guess: Number(guess.value) } }
function save() { emit('save', { title: title.value, kind: '概率实验', body: `参数：${kind.value === 'birthday' ? people.value + ' 人' : '每次都换门'}，${result.value.trials} 次，种子 ${seed.value}\n我的预测 ${result.value.guess}%\n模拟 ${(result.value.measured * 100).toFixed(1)}%，理论 ${(result.value.theory * 100).toFixed(1)}%` }) }
</script>
<template>
  <div class="lab-tool-grid">
    <div class="lab-controls">
      <p class="lab-overline">04 / BET ON YOUR INTUITION</p><h2>反直觉实验室</h2><p class="lab-muted">先押一个猜测，再让随机实验回答你。</p>
      <label class="lab-field">选一个问题<select v-model="kind"><option value="birthday">生日相撞</option><option value="doors">三门问题</option></select></label>
      <p class="lab-description">{{ kind === 'birthday' ? '随机来一群人，其中至少两个人生日相同的概率是多少？假设生日独立、均匀分布在 365 天。' : '三扇门后有一份奖品。你先选一扇，知情主持人必定打开另一扇空门，并且总是给你换门机会。每次都换，胜率是多少？' }}</p>
      <label v-if="kind === 'birthday'" class="lab-field">人数 <strong>{{ people }}</strong><input v-model.number="people" type="range" min="2" max="80" /></label>
      <label class="lab-field">你的预测 <strong>{{ guess }}%</strong><input v-model.number="guess" type="range" min="0" max="100" /></label>
      <div class="lab-inline"><label class="lab-field">模拟次数<select v-model.number="trials"><option :value="100">100</option><option :value="1000">1,000</option><option :value="10000">10,000</option></select></label><label class="lab-field">随机种子<input v-model="seed" maxlength="60" /></label></div>
      <button class="lab-primary" @click="run">运行这次实验 ↗</button>
    </div>
    <div class="lab-output">
      <p class="lab-overline">{{ title }}</p>
      <template v-if="result">
        <div class="lab-big-number">{{ (result.measured * 100).toFixed(1) }}<small>%</small></div>
        <p>模拟频率 · 理论值 {{ (theory * 100).toFixed(1) }}%</p>
        <svg class="lab-chart" viewBox="0 0 660 220" role="img" aria-label="模拟频率随实验次数增加的变化，虚线为理论值">
          <path d="M20 30V190H640" stroke="#555f72" fill="none" /><path :d="`M20 ${190 - theory * 160} H640`" stroke="#dfbc80" stroke-dasharray="5 5" /><path :d="path" fill="none" stroke="#a4d0bb" stroke-width="2" /><text x="20" y="212">实验开始</text><text x="550" y="212">{{ trials }} 次</text>
        </svg>
        <p class="lab-muted">你预测了 {{ result.guess }}%。这次模拟偏离理论 {{ (Math.abs(result.measured - result.theory) * 100).toFixed(1) }} 个百分点。增加次数通常会让估计更稳定，不保证每次都更近。</p>
        <p class="lab-hint">{{ kind === 'birthday' ? '关键不是“有没有人和我同一天”，而是所有人的两两组合。n 个人有 n(n−1)/2 对。' : '第一次就选中的概率是 1/3；第一次没选中的概率是 2/3。主持人的固定规则让“换门”保留了后者的优势。' }}</p>
        <button class="lab-secondary" @click="save">收藏预测与结果 ＋</button>
      </template>
      <div v-else class="lab-empty-art"><span>?</span><p>先猜，再看结果。<br />相同参数与种子可以复现实验。</p></div>
    </div>
  </div>
</template>
