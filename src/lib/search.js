import { loadPostBody, posts } from './posts'

export function plainText(body) {
  const doc = new DOMParser().parseFromString(body, 'text/html')
  doc.querySelectorAll('script, style, .zhihu-math-definitions').forEach((el) => el.remove())
  return (doc.body.textContent || '').replace(/[#>*`\[\]]/g, ' ').replace(/\s+/g, ' ').trim()
}

let index = []
let indexPromise

// 搜索正文体积较大，只有真正打开搜索时才下载并建立索引。
export function prepareSearchIndex() {
  if (!indexPromise) {
    indexPromise = Promise.all(posts.map(async (post) => ({
      ...post,
      text: plainText(await loadPostBody(post.slug)),
      lowerText: '',
      lowerTitle: post.title.toLocaleLowerCase(),
      lowerTags: post.tags.join(' ').toLocaleLowerCase(),
    }))).then((entries) => {
      index = entries.map((entry) => ({ ...entry, lowerText: entry.text.toLocaleLowerCase() }))
      return index
    }).catch((error) => {
      indexPromise = undefined
      throw error
    })
  }
  return indexPromise
}

export function searchPosts(query) {
  const tokens = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean)
  if (!tokens.length) return posts.slice(0, 6).map((post) => ({ ...post, snippet: post.excerpt }))
  return index.flatMap((post) => {
    if (!tokens.every((token) => `${post.lowerTitle} ${post.lowerTags} ${post.lowerText}`.includes(token))) return []
    const positions = tokens.map((token) => post.lowerText.indexOf(token)).filter((position) => position >= 0)
    const at = positions.length ? Math.min(...positions) : 0
    const start = Math.max(0, at - 35)
    const score = tokens.reduce((total, token) => total + (post.lowerTitle.includes(token) ? 10 : 0) + (post.lowerTags.includes(token) ? 4 : 0), 0)
    return [{
      ...post,
      score,
      snippet: (start ? '…' : '') + post.text.slice(start, start + 145) + (post.text.length > start + 145 ? '…' : ''),
    }]
  }).sort((a, b) => b.score - a.score)
}
