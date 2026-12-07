// A second detector is evidence for review, not permission to force a register.
export function reviewOctaves(notes,frames){
 const sorted=frames.filter(f=>Number.isFinite(f.time)).slice().sort((a,b)=>a.time-b.time)
 function lower(time){let a=0,b=sorted.length;while(a<b){const m=(a+b)>>1;if(sorted[m].time<time)a=m+1;else b=m}return a}
 return notes.map(note=>{
  const result={...note};delete result.octaveCandidate;delete result.octaveSupport;delete result.octaveCoverage
  const rows=sorted.slice(lower(note.start+.04),lower(note.end-.02)),valid=rows.filter(f=>Number.isFinite(f.midi)&&f.confidence>=.15)
  if(valid.length<3||valid.length<rows.length*.6)return result
  const pitches=valid.map(f=>f.midi).sort((a,b)=>a-b),candidate=Math.round(pitches[Math.floor(pitches.length/2)])
  const support=valid.filter(f=>Math.abs(f.midi-candidate)<.45).length/valid.length
  if(candidate>=0&&candidate<=127&&Math.abs(candidate-note.midi)===12&&support>=.75){
   result.octaveCandidate=candidate;result.octaveSupport=support;result.octaveCoverage=valid.length/rows.length
  }
  return result
 })
}
