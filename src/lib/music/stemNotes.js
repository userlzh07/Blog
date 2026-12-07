// Keep separated sources and their original song positions distinct.
export const STEM_NAMES={keyboard:'键盘候选',guitar:'吉他候选',bass:'贝斯',vocals:'人声',other:'其他乐器',accompaniment:'伴奏',remaining:'其余混音'}
export function mergeStemNotes(existing,incoming,{stem,offset,duration,replaceUnassigned=false}){
  if(!STEM_NAMES[stem]||![offset,duration].every(Number.isFinite)||offset<0||duration<=0)throw new Error('无效的分轨或时间范围。')
  const end=offset+duration
  const added=incoming.map((n,i)=>{
    if(![n.start,n.end,n.midi].every(Number.isFinite)||!Number.isInteger(n.midi)||n.midi<0||n.midi>127)throw new Error('分轨含无效音符。')
    return {...n,id:`${stem}-${offset}-${i}`,stem,start:Math.max(offset,n.start),end:Math.min(end,n.end)}
  }).filter(n=>n.end>n.start)
  const kept=existing.filter(n=>!(replaceUnassigned&&!n.stem)&&!(n.stem===stem&&n.start>=offset&&n.start<end))
  const notes=[...kept,...added].sort((a,b)=>a.start-b.start||a.midi-b.midi)
  if(notes.length>5000)throw new Error('累计超过 5000 个音符，请分段另存。')
  return notes
}
