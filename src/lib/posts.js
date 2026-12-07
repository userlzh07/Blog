// Markdown 文章加载器：首屏只打包元数据，正文在进入文章或搜索时按需加载。
// 在 src/posts/ 下新建 .md 文件即可发布文章，格式见文件头注释。

const metadataFiles = import.meta.glob('../posts/*.md', {
  eager: true,
  query: '?post-metadata',
  import: 'default',
})
const bodyFiles = import.meta.glob('../posts/*.md', {
  query: '?raw',
  import: 'default',
})

export const posts = Object.entries(metadataFiles)
  .map(([path, meta]) => ({
    slug: path.match(/\/([^/]+)\.md$/)[1],
    title: meta.title || path.match(/\/([^/]+)\.md$/)[1],
    date: meta.date || '',
    tags: Array.isArray(meta.tags) ? meta.tags : meta.tags ? [meta.tags] : [],
    excerpt: meta.excerpt || '',
    draft: meta.draft === 'true' || meta.draft === true,
  }))
  .filter((post) => !post.draft)
  .sort((a, b) => (a.date < b.date ? 1 : -1))

const bodyCache = new Map()

function stripFrontMatter(raw) {
  return raw.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '')
}

export function getPost(slug) {
  return posts.find((post) => post.slug === slug)
}

export async function loadPostBody(slug) {
  if (bodyCache.has(slug)) return bodyCache.get(slug)
  const loader = bodyFiles[`../posts/${slug}.md`]
  if (!loader || !getPost(slug)) return ''
  const promise = loader().then((raw) => {
    const body = stripFrontMatter(raw)
    bodyCache.set(slug, body)
    return body
  }).catch((error) => {
    bodyCache.delete(slug)
    throw error
  })
  bodyCache.set(slug, promise)
  return promise
}

export function getAllTags() {
  return [...new Set(posts.flatMap((post) => post.tags))]
}
