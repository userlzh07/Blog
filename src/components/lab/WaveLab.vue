<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
const emit = defineEmits(['save'])
const canvas = ref(null), frequencyA = ref(4), frequencyB = ref(4.7), phase = ref(0), running = ref(!window.matchMedia('(prefers-reduced-motion: reduce)').matches)
const beat = computed(() => Math.abs(frequencyA.value - frequencyB.value).toFixed(2))
let frame, last = 0, time = 0, observer, intersection, visible = true
function draw() {
  const element = canvas.value
  if (!element) return
  const width = Math.max(280, element.clientWidth), height = 320, dpr = Math.min(devicePixelRatio || 1, 2)
  if (element.width !== Math.round(width * dpr) || element.height !== height * dpr) { element.width = Math.round(width * dpr); element.height = height * dpr }
  const ctx = element.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, width, height)
  for (const y of [62, 149, 256]) { ctx.strokeStyle = '#ffffff15'; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(width, y); ctx.stroke() }
  const signal = (f, x, shift = 0) => Math.sin(2 * Math.PI * f * (x * 2 + time) + shift)
  const line = (offset, amplitude, fn, color, thickness) => {
    ctx.beginPath(); ctx.strokeStyle = color; ctx.lineWidth = thickness
    for (let x = 0; x <= width; x++) { const y = offset - amplitude * fn(x / width); x ? ctx.lineTo(x, y) : ctx.moveTo(x, y) }
    ctx.stroke()
  }
  line(62, 27, x => signal(frequencyA.value, x), '#8bafd0', 1.5)
  line(149, 27, x => signal(frequencyB.value, x, phase.value), '#dfbc80', 1.5)
  line(256, 27, x => signal(frequencyA.value, x) + signal(frequencyB.value, x, phase.value), '#a4d0bb', 2.2)
  ctx.font = '11px system-ui'; ctx.fillStyle = '#a2aabb'; ctx.fillText('A', 8, 19); ctx.fillText('B', 8, 107); ctx.fillText('A + B', 8, 202)
}
function tick(now) {
  if (running.value && visible && !document.hidden) { if (last) time += Math.min(.05, (now - last) / 1000); draw() }
  last = now
  if (running.value && visible && !document.hidden) frame = requestAnimationFrame(tick)
}
function sync() { cancelAnimationFrame(frame); last = 0; draw(); if (running.value && visible && !document.hidden) frame = requestAnimationFrame(tick) }
watch([frequencyA, frequencyB, phase, running], sync)
function reset() { time = 0; frequencyA.value = 4; frequencyB.value = 4.7; phase.value = 0; draw() }
onMounted(() => {
  observer = new ResizeObserver(draw); observer.observe(canvas.value)
  intersection = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; sync() }); intersection.observe(canvas.value)
  document.addEventListener('visibilitychange', sync)
  sync()
})
onUnmounted(() => { observer?.disconnect(); intersection?.disconnect(); cancelAnimationFrame(frame); document.removeEventListener('visibilitychange', sync) })
</script>
<template>
  <div class="lab-tool-grid">
    <div class="lab-controls"><p class="lab-overline">03 / TWO RHYTHMS, ONE PATTERN</p><h2>波形与拍频</h2><p class="lab-muted">两条简单的正弦信号，能合成一种慢慢起伏的节奏。</p>
      <label class="lab-field">频率 A <strong>{{ frequencyA.toFixed(1) }} Hz</strong><input v-model.number="frequencyA" type="range" min="1" max="12" step="0.1" /></label>
      <label class="lab-field">频率 B <strong>{{ frequencyB.toFixed(1) }} Hz</strong><input v-model.number="frequencyB" type="range" min="1" max="12" step="0.1" /></label>
      <label class="lab-field">B 的初相位 <strong>{{ (phase / Math.PI).toFixed(2) }} π</strong><input v-model.number="phase" type="range" min="0" :max="Math.PI * 2" step="0.02" /></label>
      <div class="lab-actions"><button class="lab-primary" @click="running = !running">{{ running ? '暂停时间' : '继续播放' }}</button><button class="lab-secondary" @click="reset">恢复初始</button></div>
      <button class="lab-text-button" @click="emit('save', { title: '两条波的慢节奏', kind: '波形实验', body: `fA=${frequencyA} Hz，fB=${frequencyB} Hz，初相位=${phase.toFixed(2)} rad。\n拍频 |fA−fB|=${beat} Hz。\n预测：把两条频率调得更近，会发生什么？` })">收藏这组参数 ＋</button>
    </div>
    <div class="lab-output"><div class="lab-card-top"><span>两秒时间窗 · 向前流动</span><span>LINEAR SUPERPOSITION</span></div><canvas ref="canvas" class="lab-signal-canvas" role="img" aria-label="两条正弦信号及其叠加，蓝色为 A，金色为 B，绿色为合成信号"></canvas>
      <div class="lab-equation">| f<sub>A</sub> − f<sub>B</sub> | = <strong>{{ beat }} Hz</strong></div>
      <p class="lab-muted">{{ Number(beat) === 0 ? '频率相同：改变初相位，观察增强与相消。' : Number(beat) < 2 ? '频率越接近，合成信号的强弱起伏越慢。试试把 B 调到 4.1 Hz。' : '频率相差较大时，简单的“慢包络”就不那么明显了。' }} 图示为时间信号，没有开启声音。</p>
    </div>
  </div>
</template>
