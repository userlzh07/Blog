import * as tf from '@tensorflow/tfjs'
import {BasicPitch,noteFramesToTime,outputToNotesPoly} from '@spotify/basic-pitch'

// A disposable worker keeps CPU inference cancellable without freezing the editor.
self.onmessage=async event=>{
  const {samples,modelUrl,offset=0,onsetThreshold=.35,frameThreshold=.3}=event.data
  let model
  try {
    await tf.setBackend('cpu');await tf.ready()
    const engine=new BasicPitch(modelUrl)
    model=await engine.model
    const frames=[],onsets=[]
    await engine.evaluateModel(samples,(f,o)=>{frames.push(...f);onsets.push(...o)},p=>self.postMessage({type:'progress',progress:Math.round(Math.max(0,Math.min(1,p))*100),label:'Basic Pitch 多音转谱（本地 CPU）'}))
    const raw=noteFramesToTime(outputToNotesPoly(frames,onsets,onsetThreshold,frameThreshold,8))
    const notes=raw.filter(n=>n.durationSeconds>=.08).map((n,i)=>({id:`ai-${i}`,start:offset+Math.max(0,n.startTimeSeconds),end:offset+Math.max(0,n.startTimeSeconds)+n.durationSeconds,midi:n.pitchMidi,velocity:Math.max(1,Math.min(127,Math.round(n.amplitude*110))),confidence:n.amplitude}))
    self.postMessage({type:'result',notes})
  }catch(error){self.postMessage({type:'error',message:error.message||'本地转谱失败'})}
  finally{model?.dispose()}
}
