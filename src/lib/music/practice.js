const fields=['lowMidi','highMidi','medianMidi','nearestCents','dynamicDb','voicedShare','centroid','highRatio','flatness','sustainMad','vibratoHz','vibratoCents']
export function practiceSnapshot(analysis,title,tuning=440){
  if(!analysis?.frames?.length)throw new Error('先运行基础分析或 CREPE，再保存练习记录。')
  const vocal=analysis.vocal||{},signal=analysis.signal||{}
  return {id:crypto.randomUUID(),title:String(title||'未命名练习').slice(0,100),created:new Date().toISOString(),engine:String(analysis.engine||'未知引擎').slice(0,80),tuning:analysis.tuning??tuning,duration:analysis.duration,
    metrics:{lowMidi:vocal.lowMidi,highMidi:vocal.highMidi,medianMidi:vocal.medianMidi,nearestCents:vocal.nearestCents,dynamicDb:vocal.dynamicDb,voicedShare:vocal.voicedShare,centroid:signal.centroid,highRatio:signal.highRatio,flatness:signal.flatness,sustainMad:vocal.sustain?.madCents,vibratoHz:vocal.sustain?.vibrato?.rateHz,vibratoCents:vocal.sustain?.vibrato?.extentCents}}
}
export function validatePractice(data){
  if(data?.version!==1||!Array.isArray(data.entries)||data.entries.length>40)throw new Error('练习记录格式无效，或超过 40 条。')
  return data.entries.map((entry,i)=>{
    if(!entry||typeof entry.title!=='string'||entry.title.length>100||!entry.metrics||typeof entry.metrics!=='object'||!Number.isFinite(entry.duration)||entry.duration<0||entry.duration>600||!Number.isFinite(entry.tuning)||entry.tuning<400||entry.tuning>480)throw new Error('练习记录中的数值无效。')
    const metrics={};for(const key of fields){const value=entry.metrics[key];metrics[key]=Number.isFinite(value)?value:null}
    return {id:typeof entry.id==='string'?entry.id.slice(0,80):`practice-${i}`,title:entry.title,created:typeof entry.created==='string'?entry.created.slice(0,40):'',duration:entry.duration,tuning:entry.tuning,engine:typeof entry.engine==='string'?entry.engine.slice(0,80):'未知引擎',metrics}
  })
}
