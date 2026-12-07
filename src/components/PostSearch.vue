<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { prepareSearchIndex, searchPosts } from '../lib/search'
const router = useRouter()
const dialog = ref(null)
const input = ref(null)
const query = ref('')
const indexVersion = ref(0)
const indexing = ref(false)
const indexError = ref('')
const results = computed(() => {
  indexVersion.value
  return searchPosts(query.value)
})
async function show() {
  if (!dialog.value.open) dialog.value.showModal()
  nextTick(() => input.value?.focus())
  if (indexVersion.value || indexing.value) return
  indexing.value = true
  indexError.value = ''
  try {
    await prepareSearchIndex()
    indexVersion.value++
  } catch (error) {
    indexError.value = '全文索引加载失败，请检查网络后重试。'
    console.error('全文搜索索引加载失败', error)
  } finally {
    indexing.value = false
  }
}
function close() { dialog.value.close() }
function go(slug) { close(); router.push(`/post/${slug}`) }
function shortcut(e) {
  const typing = e.target instanceof HTMLElement && (e.target.isContentEditable || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName))
  if ((e.key.toLowerCase() === 'k' && (e.ctrlKey || e.metaKey)) || (e.key === '/' && !typing)) {
    e.preventDefault(); show()
  }
}
onMounted(() => window.addEventListener('keydown', shortcut))
onUnmounted(() => window.removeEventListener('keydown', shortcut))
</script>

<template>
  <button class="search-trigger" @click="show" aria-label="全文搜索，快捷键 Control K">搜索 <kbd>⌕</kbd></button>
  <Teleport to="body">
    <dialog ref="dialog" class="search-dialog" aria-labelledby="search-title" @click="e => { if (e.target === dialog) close() }">
      <div class="search-head"><h2 id="search-title">寻找一段文字</h2><button @click="close" aria-label="关闭搜索">关闭 · Esc</button></div>
      <label for="post-search" class="search-label">搜索标题、标签和文章全文</label>
      <input id="post-search" ref="input" v-model="query" type="search" placeholder="试试：科研、考试，或正文中的一句话…" autocomplete="off" @keydown.enter.prevent="results[0] && go(results[0].slug)" />
      <p class="search-count" aria-live="polite">{{ indexError || (indexing ? '正在加载全文索引…' : query.trim() ? `找到 ${results.length} 篇文章` : '最近的文章 · Ctrl / ⌘ K 随时唤起') }}</p>
      <div class="search-results">
        <button v-for="result in results" :key="result.slug" class="search-result" @click="go(result.slug)">
          <span class="result-date">{{ result.date }} · {{ result.tags.join(' / ') }}</span>
          <strong>{{ result.title }}</strong><span>{{ result.snippet }}</span>
        </button>
        <p v-if="!results.length" class="search-empty">还没有找到，换个关键词试试。</p>
      </div>
    </dialog>
  </Teleport>
</template>

<style>
.search-trigger { color: #fff; border: 1px solid currentColor; border-radius: 20px; padding: 3px 13px; background: transparent; font: inherit; cursor: pointer; }
.site-nav.scrolled .search-trigger { color: #444064; }
.search-trigger kbd { margin-left: 8px; }
.search-dialog { position: fixed; inset: 9vh 0 auto; margin: 0 auto; width: min(680px, calc(100% - 28px)); max-height: 82vh; padding: 26px; color: #eceaf6; background: #14182b; border: 1px solid #6f6b8b; border-radius: 20px; box-shadow: 0 24px 100px #0009; }
.search-dialog::backdrop { background: #050817bb; backdrop-filter: blur(8px); }
.search-head { display: flex; justify-content: space-between; align-items: center; gap: 16px; margin-bottom: 20px; }
.search-head h2 { font-size: 1.3rem; font-weight: 400; }
.search-head button { color: #cbc8dc; background: none; border: 0; cursor: pointer; }
.search-label { display: block; color: #aca9c3; font-size: .8rem; margin-bottom: 8px; }
.search-dialog input { width: 100%; padding: 13px 15px; font: inherit; color: #fff; background: #22273e; border: 1px solid #64647d; border-radius: 10px; }
.search-count { font-size: .78rem; margin: 14px 0; color: #aaa8c2; }
.search-results { max-height: 52vh; overflow-y: auto; }
.search-result { display: grid; gap: 6px; width: 100%; padding: 17px 8px; background: none; border: 0; border-bottom: 1px solid #ffffff18; color: #bdbdd0; text-align: left; font: inherit; font-size: .85rem; cursor: pointer; }
.search-result strong { color: #f5e5cf; font-size: 1rem; }
.search-result:hover, .search-result:focus-visible { background: #ffffff09; outline: 1px solid #d8bb8f; border-radius: 8px; }
.result-date { color: #9895af; font-size: .7rem; }
.search-empty { padding: 35px 0; text-align: center; color: #bdbdd0; }
@media(max-width: 600px) { .search-trigger { font-size: .8rem; padding: 2px 10px; } .site-nav.scrolled .search-trigger { color: #444064; }
.search-trigger kbd { display: none; } .search-dialog { padding: 19px; } }
</style>
