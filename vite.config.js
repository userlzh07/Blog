import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

function postMetadata() {
  return {
    name: 'post-metadata',
    transform(code, id) {
      const [path, query] = id.split('?')
      if (!path.endsWith('.md') || query !== 'post-metadata') return
      const match = code.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/)
      const meta = {}
      if (match) {
        for (const line of match[1].split(/\r?\n/)) {
          const kv = line.match(/^(\w[\w-]*)\s*:\s*(.*)$/)
          if (!kv) continue
          const [, key, value] = kv
          const array = value.match(/^\[(.*)\]$/)
          meta[key] = array
            ? array[1].split(',').map((item) => item.trim().replace(/^['"]|['"]$/g, '')).filter(Boolean)
            : value.trim().replace(/^['"]|['"]$/g, '')
        }
      }
      return { code: `export default ${JSON.stringify(meta)}`, map: null }
    },
  }
}

export default defineConfig({
  plugins: [postMetadata(), vue()],
  build: {rollupOptions: {input: {blog: 'index.html', studio: 'studio.html'}}},
  base: './', // GitHub Pages 项目页面需要相对路径
  server: { proxy: { '/vocal-api': { target: 'http://127.0.0.1:8767', changeOrigin: true, rewrite: path => path.replace(/^\/vocal-api/, '') } } },
  preview: { proxy: { '/vocal-api': { target: 'http://127.0.0.1:8767', changeOrigin: true, rewrite: path => path.replace(/^\/vocal-api/, '') } } },
})
