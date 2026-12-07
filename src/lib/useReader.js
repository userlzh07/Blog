import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'

export function useReader(articleBody, html) {
  const headings = ref([])
  const active = ref('')
  const progress = ref(0)
  const focus = ref(false)
  const minutes = computed(() => {
    const text = new DOMParser().parseFromString(html.value, 'text/html').body.textContent || ''
    return Math.max(1, Math.ceil(text.replace(/\s/g, '').length / 450))
  })
  let frame = 0
  let resizeObserver
  function update() {
    frame = 0
    const root = articleBody.value
    if (!root) return
    const box = root.getBoundingClientRect()
    const range = box.height - Math.max(0, window.innerHeight - 100)
    progress.value = range <= 0 ? 100 : Math.round(Math.min(1, Math.max(0, (100 - box.top) / range)) * 100)
    let current = headings.value[0]?.id || ''
    for (const item of headings.value) {
      if ((document.getElementById(item.id)?.getBoundingClientRect().top ?? Infinity) <= 145) current = item.id
    }
    active.value = current
  }
  function schedule() { if (!frame) frame = requestAnimationFrame(update) }
  async function prepare() {
    await nextTick()
    headings.value = Array.from(articleBody.value?.querySelectorAll('h1,h2,h3,h4') || []).map((node, i) => {
      node.id = `reader-section-${i}`
      return { id: node.id, text: node.textContent.trim(), level: Number(node.tagName.slice(1)) }
    }).filter(h => h.text)
    schedule()
  }
  function jump(id) {
    document.getElementById(id)?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'start' })
  }
  function key(e) { if (e.key === 'Escape') focus.value = false }
  watch(focus, async value => {
    const nodes = headings.value.map(h => document.getElementById(h.id)).filter(Boolean)
    const anchor = nodes.filter(n => n.getBoundingClientRect().top <= 150).at(-1) || nodes[0]
    const before = anchor?.getBoundingClientRect().top
    document.body.classList.toggle('reader-focused', value)
    await nextTick()
    if (anchor?.isConnected) window.scrollBy({ top: anchor.getBoundingClientRect().top - before, behavior: 'instant' })
    schedule()
  })
  watch(html, prepare)
  onMounted(() => {
    prepare()
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    window.addEventListener('keydown', key)
    resizeObserver = new ResizeObserver(schedule)
    if (articleBody.value) resizeObserver.observe(articleBody.value)
  })
  onUnmounted(() => {
    window.removeEventListener('scroll', schedule)
    window.removeEventListener('resize', schedule)
    window.removeEventListener('keydown', key)
    resizeObserver?.disconnect()
    cancelAnimationFrame(frame)
    document.body.classList.remove('reader-focused')
  })
  return { headings, active, progress, focus, minutes, jump }
}
