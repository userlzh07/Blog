// Basic analysis always covers the decoded file; A/B remains an optional selection.
export function analysisRange(kind, duration, start, end) {
  if (!Number.isFinite(duration) || duration < .5 || duration > 600) throw new Error('请先导入 0.5 秒至 10 分钟的音频。')
  if (kind === 'basic' || kind === 'whole') return {start: 0, end: duration, scope: 'full'}
  if (![start, end].every(Number.isFinite) || start < 0 || end > duration + .01 || end - start < .5) throw new Error('请设置有效 A/B 选区：起点 ≥0，终点在文件内，长度至少 0.5 秒。')
  const limit = kind === 'ai' ? 30 : 90
  if (end - start > limit) throw new Error(`${kind === 'ai' ? 'AI 转谱' : '选区基础分析'}每次最多 ${limit} 秒，请缩短 A/B 选区。`)
  return {start, end: Math.min(end, duration), scope: 'selection'}
}
