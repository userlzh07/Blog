import {noteName} from './dsp.js'

export const escapeXml = value => String(value).replace(/[<>&"']/g,char=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&apos;'}[char]))
function checkNotes(notes){if(notes.length>5000 || notes.some(n=>![n.start,n.end,n.midi].every(Number.isFinite) || n.start<0 || n.end<=n.start || n.midi<0 || n.midi>127 || !Number.isInteger(n.midi) || n.end>86400))throw new Error('请先修正无效音符：起点、终点和 MIDI 音高。')}
export function notesCsv(notes){checkNotes(notes);return '\uFEFFstart_seconds,end_seconds,note,midi,duration_seconds,confidence\r\n'+notes.map(n=>[n.start.toFixed(4),n.end.toFixed(4),noteName(n.midi),n.midi,(n.end-n.start).toFixed(4),(n.confidence||0).toFixed(3)].join(',')).join('\r\n')}
function variableLength(value){const out=[value&127];while((value>>=7)>0)out.unshift((value&127)|128);return out}
function bigEndian(value,bytes){return Array.from({length:bytes},(_,i)=>(value>>((bytes-i-1)*8))&255)}
export function notesMidi(notes,bpm=120,offset=0,beats=4,{includeTempo=true}={}){
  checkNotes(notes)
  if(!Number.isFinite(bpm) || bpm<20 || bpm>400 || ![3,4].includes(beats))throw new Error('BPM 必须在 20–400 之间。')
  if(notes.some(n=>n.stem)){
    const groups=new Map()
    for(const n of notes){const key=n.stem||'unassigned';if(!groups.has(key))groups.set(key,[]);groups.get(key).push({...n,stem:undefined})}
    if(groups.size>15)throw new Error('分轨超过 15 条，请分别导出。')
    const names={keyboard:'Keyboard candidate',guitar:'Guitar candidate',bass:'Bass',vocals:'Vocals',other:'Other instruments',accompaniment:'Accompaniment',remaining:'Remaining mix',unassigned:'Unassigned'},tracks=[]
    let channel=0
    for(const [stem,rows] of groups){
      const source=notesMidi(rows,bpm,offset,beats,{includeTempo}),body=Array.from(source.subarray(22)),name=Array.from(new TextEncoder().encode(names[stem]||stem))
      // Preserve event timing, changing only channel statuses (never delta bytes).
      let at=includeTempo?15:0
      while(at<body.length){while(body[at++]&128){};const status=body[at];if(status===255)break;body[at]=(status&240)|channel;at+=3}
      const named=[0,255,3,...variableLength(name.length),...name,...body]
      tracks.push([77,84,114,107,...bigEndian(named.length,4),...named]);channel++;if(channel===9)channel++
    }
    return new Uint8Array([77,84,104,100,0,0,0,6,0,1,...bigEndian(tracks.length,2),1,224,...tracks.flat()])
  }
  const ppq=480,microseconds=Math.round(60000000/bpm),events=[]
  for(const note of notes){
    const start=Math.max(0,Math.round((note.start-offset)*bpm/60*ppq)),end=Math.max(start+1,Math.round((note.end-offset)*bpm/60*ppq))
    if(end>0x0fffffff)throw new Error('音符时间范围超过 MIDI 限制。')
    events.push({at:start,priority:1,bytes:[0x90,Math.round(note.midi),Math.max(1,Math.min(127,note.velocity||90))]},{at:end,priority:0,bytes:[0x80,Math.round(note.midi),0]})
  }
  events.sort((a,b)=>a.at-b.at||a.priority-b.priority)
  const track=includeTempo?[0,0xff,0x51,3,...bigEndian(microseconds,3),0,0xff,0x58,4,beats,2,24,8]:[]
  let last=0
  for(const event of events){track.push(...variableLength(event.at-last),...event.bytes);last=event.at}
  track.push(0,0xff,0x2f,0)
  return new Uint8Array([77,84,104,100,0,0,0,6,0,0,0,1,...bigEndian(ppq,2),77,84,114,107,...bigEndian(track.length,4),...track])
}
export function quantizeNotes(notes,bpm,division=4,offset=0){
  checkNotes(notes)
  const step=60/bpm/division
  return notes.map(note=>{const start=Math.max(offset,offset+Math.round((note.start-offset)/step)*step),end=Math.max(start+step,offset+Math.round((note.end-offset)/step)*step);return {...note,start,end}})
}
export function musicXml(notes,bpm=120,{offset=0,title='本地转谱草稿',beats=4}={}){
  checkNotes(notes)
  if(!Number.isFinite(bpm)||bpm<20||bpm>400||![3,4].includes(beats))throw new Error('BPM 或拍号无效。')
  const ppq=480,measureTicks=ppq*beats,prepared=quantizeNotes(notes,bpm,4,offset).map(note=>({...note,a:Math.max(0,Math.round((note.start-offset)*bpm/60*ppq)),b:Math.max(1,Math.round((note.end-offset)*bpm/60*ppq))})).sort((a,b)=>a.a-b.a||b.midi-a.midi)
  const voices=[]
  for(const note of prepared){let voice=voices.find(v=>v.at(-1).b<=note.a);if(!voice){voice=[];voices.push(voice)}voice.push(note)}
  if(voices.length>16)throw new Error('重叠声部超过 16 个，请先删去误检音符，或导出 MIDI。')
  const last=prepared.length?Math.max(...prepared.map(n=>n.b)):measureTicks,measures=Math.max(1,Math.ceil(last/measureTicks))
  if(measures>2000)throw new Error('谱面过长，请缩短音符时间范围。')
  let xml=`<?xml version="1.0" encoding="UTF-8"?><score-partwise version="4.0"><work><work-title>${escapeXml(title)}</work-title></work><part-list><score-part id="P1"><part-name>转谱草稿</part-name></score-part></part-list><part id="P1">`
  const rest=(duration,voice)=>`<note><rest/><duration>${duration}</duration><voice>${voice}</voice></note>`
  for(let bar=0;bar<measures;bar++){
    const a=bar*measureTicks,b=a+measureTicks
    xml+=`<measure number="${bar+1}">`
    if(!bar)xml+=`<attributes><divisions>${ppq}</divisions><key><fifths>0</fifths></key><time><beats>${beats}</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes><direction placement="above"><direction-type><words>自动草稿 · 请人工核对</words></direction-type><sound tempo="${bpm}"/></direction>`
    for(let voice=0;voice<Math.max(1,voices.length);voice++){
      if(voice)xml+=`<backup><duration>${measureTicks}</duration></backup>`
      let cursor=a
      for(const note of voices[voice]||[]){
        if(note.b<=a || note.a>=b)continue
        const start=Math.max(a,note.a),end=Math.min(b,note.b)
        if(start>cursor)xml+=rest(start-cursor,voice+1)
        const names=[['C',0],['C',1],['D',0],['D',1],['E',0],['F',0],['F',1],['G',0],['G',1],['A',0],['A',1],['B',0]], [step,alter]=names[Math.round(note.midi)%12],octave=Math.floor(note.midi/12)-1
        xml+=`<note><pitch><step>${step}</step>${alter?'<alter>1</alter>':''}<octave>${octave}</octave></pitch><duration>${end-start}</duration>`
        if(note.a<a)xml+='<tie type="stop"/>'
        if(note.b>b)xml+='<tie type="start"/>'
        xml+=`<voice>${voice+1}</voice>`
        if(note.a<a || note.b>b)xml+=`<notations>${note.a<a?'<tied type="stop"/>':''}${note.b>b?'<tied type="start"/>':''}</notations>`
        xml+='</note>';cursor=end
      }
      if(cursor<b)xml+=rest(b-cursor,voice+1)
    }
    xml+='</measure>'
  }
  return xml+'</part></score-partwise>'
}
export function encodeWav(samples,sampleRate){
  const buffer=new ArrayBuffer(44+samples.length*2),view=new DataView(buffer),text=(at,str)=>[...str].forEach((char,i)=>view.setUint8(at+i,char.charCodeAt(0)))
  text(0,'RIFF');view.setUint32(4,36+samples.length*2,true);text(8,'WAVE');text(12,'fmt ');view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,1,true);view.setUint32(24,sampleRate,true);view.setUint32(28,sampleRate*2,true);view.setUint16(32,2,true);view.setUint16(34,16,true);text(36,'data');view.setUint32(40,samples.length*2,true)
  samples.forEach((value,i)=>view.setInt16(44+2*i,Math.round(Math.max(-1,Math.min(1,value))*32767),true));return buffer
}
export function encodeWavChannels(channels,sampleRate){
  if(!channels.length||channels.length>2||channels.some(c=>c.length!==channels[0].length))throw new Error('音频声道无效。')
  if(channels.length===1)return encodeWav(channels[0],sampleRate)
  const count=channels[0].length,buffer=new ArrayBuffer(44+count*4),view=new DataView(buffer),text=(at,str)=>[...str].forEach((c,i)=>view.setUint8(at+i,c.charCodeAt(0)))
  text(0,'RIFF');view.setUint32(4,36+count*4,true);text(8,'WAVE');text(12,'fmt ');view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,2,true);view.setUint32(24,sampleRate,true);view.setUint32(28,sampleRate*4,true);view.setUint16(32,4,true);view.setUint16(34,16,true);text(36,'data');view.setUint32(40,count*4,true)
  for(let i=0;i<count;i++)for(let ch=0;ch<2;ch++)view.setInt16(44+i*4+ch*2,Math.round(Math.max(-1,Math.min(1,channels[ch][i]))*32767),true)
  return buffer
}
