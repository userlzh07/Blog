import {resampleMono,spectrum} from './dsp.js'

// Times are supplied by the caller in seconds, so this recorder is also testable without hardware.
export class MidiTake {
  constructor(){this.active=new Map();this.pedal=new Set();this.notes=[];this.held=new Set()}
  message(data,time){
    if(!data||data.length<2||!Number.isFinite(time)||time<0)return
    const type=data[0]&240,ch=data[0]&15,pitch=data[1],velocity=data[2]||0,key=ch+':'+pitch
    if(type===144&&velocity>0){this.finish(key,time);this.active.set(key,{start:time,midi:pitch,velocity,channel:ch});this.held.add(key)}
    else if(type===128||type===144){this.held.delete(key);if(!this.pedal.has(ch))this.finish(key,time)}
    else if(type===176&&pitch===64){if(velocity>=64)this.pedal.add(ch);else{this.pedal.delete(ch);for(const [k,n] of this.active)if(n.channel===ch&&!this.held.has(k))this.finish(k,time)}}
    else if(type===176&&[120,123].includes(pitch)){for(const [k,n] of this.active)if(n.channel===ch){this.finish(k,time);this.held.delete(k)}this.pedal.delete(ch)}
  }
  finish(key,time){const n=this.active.get(key);if(n&&time>n.start)this.notes.push({...n,id:'key-'+this.notes.length,end:time,confidence:1});this.active.delete(key)}
  stop(time){for(const key of this.active.keys())this.finish(key,time);this.pedal.clear();this.held.clear();return this.notes.map(n=>({...n}))}
}

export {audioFingerprint,timbreDistance} from './timbreFeatures.js'
export function monoBuffer(buffer,start=0,end=buffer.duration){
  const a=Math.max(0,Math.floor(start*buffer.sampleRate)),b=Math.min(buffer.length,Math.ceil(end*buffer.sampleRate)),out=new Float32Array(Math.max(0,b-a))
  for(let ch=0;ch<buffer.numberOfChannels;ch++){const data=buffer.getChannelData(ch);for(let i=a;i<b;i++)out[i-a]+=data[i]/buffer.numberOfChannels}
  return out
}

const encoder=new TextEncoder()
function crc32(bytes){let crc=-1;for(const byte of bytes){crc^=byte;for(let i=0;i<8;i++)crc=crc>>>1^(crc&1?0xedb88320:0)}return(crc^-1)>>>0}
export function zipStore(files){
  const chunks=[],central=[];let offset=0
  const header=(size)=>{const bytes=new Uint8Array(size);return [bytes,new DataView(bytes.buffer)]}
  for(const file of files){
    const name=encoder.encode(file.name),data=typeof file.data==='string'?encoder.encode(file.data):new Uint8Array(file.data),crc=crc32(data)
    const [local,v]=header(30);v.setUint32(0,0x04034b50,true);v.setUint16(4,20,true);v.setUint16(6,0x800,true);v.setUint32(14,crc,true);v.setUint32(18,data.length,true);v.setUint32(22,data.length,true);v.setUint16(26,name.length,true)
    const [entry,c]=header(46);c.setUint32(0,0x02014b50,true);c.setUint16(4,20,true);c.setUint16(6,20,true);c.setUint16(8,0x800,true);c.setUint32(16,crc,true);c.setUint32(20,data.length,true);c.setUint32(24,data.length,true);c.setUint16(28,name.length,true);c.setUint32(42,offset,true)
    chunks.push(local,name,data);central.push(entry,name);offset+=30+name.length+data.length
  }
  const size=central.reduce((s,c)=>s+c.length,0),[end,v]=header(22);v.setUint32(0,0x06054b50,true);v.setUint16(8,files.length,true);v.setUint16(10,files.length,true);v.setUint32(12,size,true);v.setUint32(16,offset,true)
  return new Blob([...chunks,...central,end],{type:'application/zip'})
}

export function timbreDemo(){
  const sampleRate=22050,seconds=3
  const make=(bright,level=.18)=>Float32Array.from({length:sampleRate*seconds},(_,i)=>{
    const t=i/sampleRate,local=t%1,envelope=Math.min(1,local/.008)*Math.exp(-local*3)
    return level*envelope*(Math.sin(2*Math.PI*220*t)+bright*.6*Math.sin(2*Math.PI*660*t)+bright*.3*Math.sin(2*Math.PI*1100*t))
  })
  return {sampleRate,reference:make(.15),candidates:[{name:'合成演示 · 相同音色较小音量',samples:make(.15,.05)},{name:'合成演示 · 更多高频泛音',samples:make(1)}]}
}
