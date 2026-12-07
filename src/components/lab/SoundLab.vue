<script setup>
import { computed, onUnmounted, ref, watch } from 'vue'
import { downloadFile, makeSound, normalizeSignal, parseSignal, seededRandom } from '../../lib/toybox'
const emit = defineEmits(['save'])
const preset = ref('chirp'), mode = ref('pitch'), seconds = ref(3), volume = ref(8), values = ref([]), name = ref(''), csv = ref('time,value\n0,0\n1,2\n2,8\n3,3\n4,-2\n5,-5\n6,1'), column = ref(2)
const error = ref(''), playing = ref(false), progress = ref(0)
let context, source, gain, interval, started
const normalized = computed(() => normalizeSignal(values.value))
const waveform = computed(() => normalized.value.filter((_, i) => i % Math.max(1, Math.floor(normalized.value.length / 900)) === 0).map((v, i, a) => `${i ? 'L' : 'M'}${i / Math.max(1, a.length - 1) * 680},${110 - v * 75}`).join(' '))
function stop() {
  if (source) { source.onended = null; try { source.stop() } catch {} source.disconnect(); source = null }
  gain?.disconnect(); gain = null
  clearInterval(interval); playing.value = false; progress.value = 0
}
function choosePreset() {
  stop(); error.value = ''
  const random = seededRandom('rain')
  values.value = Array.from({ length: 4096 }, (_, i) => {
    const u = i / 4095
    if (preset.value === 'chirp') return Math.sin(2 * Math.PI * (100 * u + 350 * u * u))
    if (preset.value === 'packet') return Math.sin(2 * Math.PI * 440 * u) * Math.exp(-(((u - .4) / .15) ** 2))
    return (random() * 2 - 1) * (.25 + .75 * Math.sin(Math.PI * u) ** 2)
  })
  name.value = { chirp: '扫频信号', packet: '高斯波包', rain: '随机雨声' }[preset.value]
}
choosePreset()
function useCsv() {
  try { const parsed = parseSignal(csv.value, Number(column.value) - 1); stop(); values.value = parsed; name.value = '导入的数字序列'; error.value = ''; mode.value = 'pitch' }
  catch (e) { error.value = e.message }
}
async function fileChanged(event) {
  const file = event.target.files?.[0]
  if (!file) return
  if (file.size > 1024 * 1024) { error.value = '文件最多 1 MB，请先截取一小段数据。'; return }
  try { csv.value = await file.text(); useCsv(); if (!error.value) name.value = file.name }
  catch { error.value = '读取文件失败，请试试粘贴数字。' }
  event.target.value = ''
}
async function play() {
  stop(); error.value = ''
  try {
    const Audio = window.AudioContext || window.webkitAudioContext
    if (!Audio) throw new Error('这个浏览器暂不支持声音合成，可先导出 WAV。')
    if (!context) context = new Audio()
    await context.resume()
    const data = makeSound(values.value, Number(seconds.value), context.sampleRate, mode.value)
    const buffer = context.createBuffer(1, data.length, context.sampleRate); buffer.copyToChannel(data, 0)
    source = context.createBufferSource(); source.buffer = buffer
    gain = context.createGain(); gain.gain.value = volume.value / 100
    source.connect(gain); gain.connect(context.destination)
    source.onended = stop; source.start(); started = context.currentTime; playing.value = true
    interval = setInterval(() => { progress.value = Math.min(100, (context.currentTime - started) / seconds.value * 100) }, 40)
  } catch (e) { stop(); error.value = e.message || '声音播放失败。' }
}
function exportWav() {
  const rate = 22050, data = makeSound(values.value, Number(seconds.value), rate, mode.value)
  const bytes = new ArrayBuffer(44 + data.length * 2), view = new DataView(bytes)
  const text = (at, str) => [...str].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)))
  text(0, 'RIFF'); view.setUint32(4, 36 + data.length * 2, true); text(8, 'WAVE'); text(12, 'fmt ')
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true)
  view.setUint32(24, rate, true); view.setUint32(28, rate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true)
  text(36, 'data'); view.setUint32(40, data.length * 2, true)
  data.forEach((v, i) => view.setInt16(44 + 2 * i, Math.round(Math.max(-1, Math.min(1, v * volume.value / 100)) * 32767), true))
  downloadFile('curiosity-signal.wav', bytes, 'audio/wav')
}
watch([mode, seconds], stop)
watch(volume, v => { if (gain && context) gain.gain.setTargetAtTime(v / 100, context.currentTime, .02) })
function visibility() { if (document.hidden) stop() }
document.addEventListener('visibilitychange', visibility)
onUnmounted(() => { stop(); context?.close(); document.removeEventListener('visibilitychange', visibility) })
</script>
<template>
  <div class="lab-tool-grid">
    <div class="lab-controls">
      <p class="lab-overline">02 / LISTEN TO A PATTERN</p><h2>万物声化</h2><p class="lab-muted">给数字一个声音。听听规律，也听听不规则。</p>
      <label class="lab-field">先听一个样本<select v-model="preset" @change="choosePreset"><option value="chirp">扫频信号</option><option value="packet">高斯波包</option><option value="rain">随机雨声</option></select></label>
      <label class="lab-field">声音映射<select v-model="mode"><option value="pitch">数值 → 音高（140–800 Hz）</option><option value="wave">数值 → 直接波形</option></select></label>
      <div class="lab-inline"><label class="lab-field">时长<select v-model.number="seconds"><option :value="1">1 秒</option><option :value="3">3 秒</option><option :value="6">6 秒</option></select></label><label class="lab-field">音量 {{ volume }}%<input v-model.number="volume" type="range" min="0" max="20" /></label></div>
      <details class="lab-details"><summary>用自己的 CSV / 数字序列</summary>
        <label class="lab-field">粘贴简单 CSV / TSV<textarea v-model="csv" rows="5" spellcheck="false" maxlength="1000000"></textarea></label>
        <div class="lab-inline"><label class="lab-field">取第几列<input v-model.number="column" type="number" min="1" max="50" /></label><button class="lab-secondary" @click="useCsv">载入数字</button></div>
        <label class="lab-file">或选择文件（本地读取，≤1 MB）<input type="file" accept=".csv,.tsv,.txt" @change="fileChanged" /></label>
      </details>
      <p v-if="error" class="lab-error" role="alert">{{ error }}</p>
    </div>
    <div class="lab-output">
      <div class="lab-card-top"><span>{{ name }}</span><span>{{ values.length.toLocaleString() }} POINTS</span></div>
      <svg class="lab-waveform" viewBox="0 0 680 220" role="img" aria-label="归一化后的数据波形"><path d="M0 110H680" stroke="#ffffff18" /><path :d="waveform" stroke="#a4d0bb" fill="none" stroke-width="1.3" /><path v-if="playing" :d="`M${progress / 100 * 680} 15V205`" stroke="#dfbc80" stroke-width="2" /></svg>
      <div class="lab-actions"><button class="lab-primary" @click="playing ? stop() : play()">{{ playing ? '■ 停止' : '▶ 试听这组数字' }}</button><button class="lab-secondary" @click="exportWav">导出 WAV ↓</button></div>
      <p class="lab-muted">音高模式将数值归一化后映射到音高；直接波形模式将采样点铺满所选时长。这里听到的是人为映射的声音，不代表原数据的物理频率。</p>
      <button class="lab-text-button" @click="emit('save', { title: `听见：${name}`, kind: '声化', body: `${values.length} 个采样点；${mode === 'pitch' ? '音高映射' : '直接波形'}；${seconds} 秒。\n我听到了什么规律？哪些细节和图形中的直觉不同？` })">记下这次听感 ＋</button>
    </div>
  </div>
</template>
