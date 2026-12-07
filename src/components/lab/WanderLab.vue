<script setup>
import { ref } from 'vue'
import { pick } from '../../lib/toybox'
const emit = defineEmits(['save'])
const theme = ref('光与颜色'), minutes = ref(15), result = ref(null)
const prompts = {
  '光与颜色': ['找三种不同的蓝色，给它们起名字', '观察同一个物体在阴影与阳光下的差别', '寻找一个自然形成的渐变', '把眼前的景色简化为五种颜色'],
  '声音地图': ['停下来，数一数有多少层声音', '找一种重复出现的节奏', '用三句话描述最远和最近的声音', '给一个环境声音想象配器'],
  '城市细节': ['找一扇你平时不会注意的窗', '观察一处人造结构与植物的交界', '找一种重复的建筑纹理', '给一条熟悉的小路起一个新名字'],
  '自然观察': ['选一片叶子，画出它最有趣的一条线', '观察风经过不同物体时留下的痕迹', '找一个你无法立刻解释的自然细节', '用三种尺度观察同一棵树'],
  '故事取景': ['把一个普通角落想象成电影的开场', '找一个可以用作故事结尾的画面', '写一段没有人物的场景描写', '拍摄或速写一个你愿意回看的细节'],
}
function generate() {
  const task = pick(prompts[theme.value])
  result.value = { title: `${minutes.value} 分钟 · ${theme.value}`, body: `出门前：带上一个问题——${pick(['今天有什么被我忽略了？', '如果换一种尺度看，会有什么不同？', '同一个地方，什么正在改变？'])}\n\n途中：${task}。\n\n回来后：留下一张照片、一幅速写，或三句话。最后写下一个想再次观察的问题。` }
}
generate()
</script>
<template>
  <div class="lab-tool-grid">
    <div class="lab-controls"><p class="lab-overline">06 / TAKE YOUR CURIOSITY OUTSIDE</p><h2>城市漫游骰子</h2><p class="lab-muted">不需要去很远。让一条熟悉的路，变成一次新的观察。</p>
      <label class="lab-field">今天带着哪副眼睛<select v-model="theme"><option v-for="(_, key) in prompts" :key="key">{{ key }}</option></select></label>
      <label class="lab-field">散步时间<select v-model.number="minutes"><option :value="5">5 分钟</option><option :value="15">15 分钟</option><option :value="30">30 分钟</option></select></label>
      <button class="lab-primary" @click="generate">掷一次漫游骰子 ↗</button>
      <p class="lab-hint">这是一张观察任务卡，不提供导航，也不读取位置。走到哪里，由你决定。</p>
    </div>
    <div class="lab-prompt-card lab-wander-card" aria-live="polite"><div class="lab-card-top"><span>A TINY FIELD TRIP</span><span>✳</span></div><div class="lab-path-art" aria-hidden="true">· ─ ·<br />╰ ─ ─ ·<br />　 · ─ ╯</div><h3>{{ result.title }}</h3><p class="lab-preline">{{ result.body }}</p><button class="lab-secondary" @click="emit('save', { ...result, kind: '漫游' })">带上这张任务卡 ＋</button></div>
  </div>
</template>
