// Pure functions shared by the local experiments and their offline tests.
export function seededRandom(seed = 'curiosity') {
  let state = 2166136261
  for (const char of String(seed)) state = Math.imul(state ^ char.charCodeAt(0), 16777619)
  return () => {
    state += 0x6D2B79F5
    let n = state
    n = Math.imul(n ^ n >>> 15, n | 1)
    n ^= n + Math.imul(n ^ n >>> 7, n | 61)
    return ((n ^ n >>> 14) >>> 0) / 4294967296
  }
}

export const pick = (items, random = Math.random) => items[Math.floor(random() * items.length)]

export function birthdayProbability(people) {
  let distinct = 1
  for (let i = 0; i < people; i++) distinct *= Math.max(0, (365 - i) / 365)
  return 1 - distinct
}

export function runProbability(kind, people, trials, seed) {
  const random = seededRandom(seed)
  let hits = 0
  const history = []
  for (let trial = 1; trial <= trials; trial++) {
    if (kind === 'birthday') {
      const seen = new Set()
      for (let i = 0; i < people; i++) {
        const day = Math.floor(random() * 365)
        if (seen.has(day)) { hits++; break }
        seen.add(day)
      }
    } else {
      // Three doors: switching wins exactly when the original choice was wrong.
      const prize = Math.floor(random() * 3)
      const initial = Math.floor(random() * 3)
      if (prize !== initial) hits++
    }
    if (trial % Math.max(1, Math.floor(trials / 100)) === 0 || trial === trials) history.push(hits / trial)
  }
  return { hits, trials, measured: hits / trials, theory: kind === 'birthday' ? birthdayProbability(people) : 2 / 3, history }
}

export function parseSignal(text, column = 0) {
  if (!Number.isInteger(column) || column < 0) throw new Error('请选择从 1 开始的有效列号。')
  const rows = text.replace(/^\uFEFF/, '').trim().split(/\r?\n/).filter(line => line.trim())
  if (rows.length > 20001) throw new Error('最多读取 20,000 个采样点，请先截取一小段。')
  const values = []
  let headerSkipped = false
  for (const row of rows) {
    const raw = row.trim().split(/[,;\t ]+/)[column]
    const value = raw?.trim() ? Number(raw) : NaN
    if (!Number.isFinite(value)) {
      if (!values.length && !headerSkipped) { headerSkipped = true; continue }
      throw new Error('所选列含空值或非数字；目前支持简单的数字 CSV / TSV 和可选的一行表头。')
    }
    values.push(value)
  }
  if (values.length < 2) throw new Error('至少需要两个数字采样点。')
  if (values.length > 20000) throw new Error('最多读取 20,000 个采样点。')
  return values
}

export function normalizeSignal(values) {
  const min = Math.min(...values), max = Math.max(...values)
  if (min === max) return values.map(() => 0)
  return values.map(v => 2 * (v - min) / (max - min) - 1)
}

export function makeSound(values, seconds, sampleRate, mode) {
  const normalized = normalizeSignal(values)
  const data = new Float32Array(Math.floor(seconds * sampleRate))
  let phase = 0
  for (let i = 0; i < data.length; i++) {
    const at = i / (data.length - 1) * (normalized.length - 1)
    const lo = Math.floor(at), fraction = at - lo
    const value = normalized[lo] * (1 - fraction) + normalized[Math.min(lo + 1, normalized.length - 1)] * fraction
    phase += 2 * Math.PI * (140 + (value + 1) * 330) / sampleRate
    // Short fades prevent clicks. Gain is controlled separately by the user.
    const fade = Math.min(1, i / (sampleRate * .025), (data.length - 1 - i) / (sampleRate * .025))
    data[i] = (mode === 'pitch' ? Math.sin(phase) : value) * fade
  }
  return data
}

export function extractPalette(bytes, count = 5) {
  const buckets = new Map()
  for (let i = 0; i < bytes.length; i += 4) {
    if (bytes[i + 3] < 128) continue
    const rgb = [bytes[i], bytes[i + 1], bytes[i + 2]]
    const key = rgb.map(v => Math.floor(v / 32)).join(',')
    const bucket = buckets.get(key) || { count: 0, sums: [0, 0, 0] }
    bucket.count++
    rgb.forEach((v, k) => bucket.sums[k] += v)
    buckets.set(key, bucket)
  }
  const selected = []
  for (const bucket of [...buckets.values()].sort((a, b) => b.count - a.count)) {
    const rgb = bucket.sums.map(v => Math.round(v / bucket.count))
    if (selected.every(color => Math.hypot(...rgb.map((v, i) => v - color[i])) > 55)) selected.push(rgb)
    if (selected.length === count) break
  }
  return selected.map(rgb => '#' + rgb.map(v => v.toString(16).padStart(2, '0')).join('').toUpperCase())
}

export function validateCards(data) {
  if (!data || data.version !== 1 || !Array.isArray(data.cards) || data.cards.length > 200) throw new Error('不是有效的试验场收藏文件，或卡片超过 200 条。')
  return data.cards.map(card => {
    if (!card || !['title', 'body', 'kind', 'note'].every(k => typeof card[k] === 'string') || card.title.length > 160 || card.body.length > 8000 || card.note.length > 2000) throw new Error('收藏卡片格式不正确，未导入。')
    return { id: crypto.randomUUID(), title: card.title, body: card.body, kind: card.kind.slice(0, 40), note: card.note, created: typeof card.created === 'string' ? card.created.slice(0, 40) : new Date().toISOString(), done: !!card.done }
  })
}

export function downloadFile(name, data, type = 'text/plain;charset=utf-8') {
  const url = URL.createObjectURL(new Blob([data], { type }))
  const link = document.createElement('a')
  link.href = url; link.download = name; link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
