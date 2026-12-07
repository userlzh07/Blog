<script setup>
import { onUnmounted, ref } from 'vue'
import { downloadFile, extractPalette } from '../../lib/toybox'
const emit = defineEmits(['save'])
const colors = ref(['#202D50', '#636B91', '#BE94A9', '#E0AF9F', '#F1D1AE']), title = ref('今天的天空'), preview = ref(''), error = ref(''), busy = ref(false)
let image = null, request = 0
function demo() { request++; busy.value = false; if (preview.value) URL.revokeObjectURL(preview.value); preview.value = ''; image = null; colors.value = ['#202D50', '#636B91', '#BE94A9', '#E0AF9F', '#F1D1AE']; error.value = '' }
async function loadFile(file) {
  if (!file) return
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) { error.value = '请选择 JPG、PNG 或 WebP 图片。'; return }
  if (file.size > 15 * 1024 * 1024) { error.value = '图片最多 15 MB，请换一张较小的照片。'; return }
  const id = ++request, url = URL.createObjectURL(file)
  busy.value = true; error.value = ''
  try {
    const candidate = new Image(); candidate.src = url; await candidate.decode()
    if (id !== request) { URL.revokeObjectURL(url); return }
    const canvas = document.createElement('canvas'); canvas.width = 160; canvas.height = 160
    const ctx = canvas.getContext('2d'); ctx.drawImage(candidate, 0, 0, 160, 160)
    const palette = extractPalette(ctx.getImageData(0, 0, 160, 160).data)
    if (!palette.length) throw new Error('这张图似乎完全透明，试试其他照片。')
    if (preview.value) URL.revokeObjectURL(preview.value)
    preview.value = url; image = candidate; colors.value = palette
  } catch (e) { URL.revokeObjectURL(url); if (id === request) error.value = e.message || '没有成功读取图片。' }
  finally { if (id === request) busy.value = false }
}
function changed(event) { loadFile(event.target.files?.[0]); event.target.value = '' }
function exportCard() {
  const canvas = document.createElement('canvas'); canvas.width = 1000; canvas.height = 760
  const ctx = canvas.getContext('2d'); ctx.fillStyle = '#F4F0E8'; ctx.fillRect(0, 0, 1000, 760)
  if (image) {
    const scale = Math.max(920 / image.naturalWidth, 420 / image.naturalHeight)
    ctx.save(); ctx.beginPath(); ctx.rect(40, 40, 920, 420); ctx.clip()
    ctx.drawImage(image, 500 - image.naturalWidth * scale / 2, 250 - image.naturalHeight * scale / 2, image.naturalWidth * scale, image.naturalHeight * scale); ctx.restore()
  } else {
    const gradient = ctx.createLinearGradient(0, 40, 0, 460)
    colors.value.forEach((c, i) => gradient.addColorStop(i / (colors.value.length - 1), c)); ctx.fillStyle = gradient; ctx.fillRect(40, 40, 920, 420)
  }
  ctx.fillStyle = '#273042'; ctx.font = '28px "Microsoft YaHei", sans-serif'; ctx.fillText(title.value || '今天的天空', 40, 518, 920)
  ctx.fillStyle = '#7b7f85'; ctx.font = '13px system-ui'; ctx.fillText('SKY NOTES / A SMALL COLLECTION OF LIGHT', 40, 548)
  colors.value.forEach((c, i) => {
    const w = 920 / colors.value.length; ctx.fillStyle = c; ctx.fillRect(40 + i * w, 580, w, 100)
    ctx.fillStyle = '#434853'; ctx.font = '13px monospace'; ctx.fillText(c, 48 + i * w, 706)
  })
  canvas.toBlob(blob => { if (blob) downloadFile('sky-notes.png', blob, 'image/png') })
}
onUnmounted(() => { request++; if (preview.value) URL.revokeObjectURL(preview.value) })
</script>
<template>
  <div class="lab-tool-grid">
    <div class="lab-controls"><p class="lab-overline">05 / KEEP A LITTLE LIGHT</p><h2>晚霞收藏器</h2><p class="lab-muted">一张照片，几种颜色。给日常的光留一张小卡片。</p>
      <label class="lab-field">给这片天空起个名字<input v-model="title" maxlength="40" placeholder="今天的天空" /></label>
      <label class="lab-drop" @dragover.prevent @drop.prevent="loadFile($event.dataTransfer.files[0])"><span>＋</span><strong>{{ busy ? '正在寻找颜色…' : '选择照片，或拖到这里' }}</strong><small>JPG / PNG / WebP · ≤15 MB · 只在浏览器内处理</small><input type="file" accept="image/jpeg,image/png,image/webp" @change="changed" /></label>
      <p v-if="error" class="lab-error" role="alert">{{ error }}</p>
      <button class="lab-text-button" @click="demo">先用示例晚霞体验</button>
      <p class="lab-hint">按像素频次提取代表色，忽略透明区域。收藏保留色值和文字；照片原图不写入收藏文件。</p>
    </div>
    <div class="lab-output lab-palette-output">
      <div class="lab-photo" :style="{ background: `linear-gradient(180deg, ${colors.join(',')})` }"><img v-if="preview" :src="preview" :alt="title || '本地照片'" /><span v-else>the sky, collected.</span></div>
      <h3>{{ title || '今天的天空' }}</h3><div class="lab-swatches"><div v-for="color in colors" :key="color"><i :style="{ background: color }"></i><code>{{ color }}</code></div></div>
      <div class="lab-actions"><button class="lab-primary" :disabled="busy" @click="exportCard">导出色卡 PNG ↓</button><button class="lab-secondary" :disabled="busy" @click="emit('save', { title: title || '今天的天空', body: `天空色卡：${colors.join(' / ')}\n那天的光让我想起了什么？`, kind: '色卡' })">收藏色值 ＋</button></div>
    </div>
  </div>
</template>
