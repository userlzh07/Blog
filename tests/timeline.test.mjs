import test from 'node:test'
import assert from 'node:assert/strict'
import {timelineWindow,windowContaining} from '../src/lib/music/timeline.js'
import {yinPitch,midiToHz} from '../src/lib/music/dsp.js'
test('full-song timeline is independent of the first 30-second analysis',()=>{assert.deepEqual(timelineWindow(230.1,0,30,true),{start:0,end:230.1});assert.deepEqual(timelineWindow(230.1,60,30),{start:60,end:90});assert.equal(windowContaining(125,230.1,30).start,120);assert.equal(windowContaining(229,230.1,30).end,230.1)})
test('timeline keeps valid bounds at the end and with invalid inputs',()=>{assert.deepEqual(timelineWindow(8,99,30),{start:0,end:8});const invalid=timelineWindow(NaN,Infinity,NaN);assert.ok(Number.isFinite(invalid.end));assert.equal(timelineWindow(230,-20,10).start,0)})
test('bass YIN window captures low B and low E below the old 65 Hz gate',()=>{for(const midi of [23,28,33,38]){const hz=midiToHz(midi),sr=11025,frame=Float32Array.from({length:2048},(_,i)=>.25*Math.sin(2*Math.PI*hz*i/sr)+.15*Math.sin(4*Math.PI*hz*i/sr));const pitch=yinPitch(frame,sr,{minHz:28,maxHz:350});assert.ok(pitch.hz);assert.ok(Math.abs(1200*Math.log2(pitch.hz/hz))<10,`${midi} -> ${pitch.hz}`)}})
test('worker analysis extends beyond 30 seconds and retains bass spectral coverage',async()=>{const messages=[];globalThis.self={postMessage:m=>messages.push(m)};await import('../src/workers/music.worker.js');const sr=11025,samples=Float32Array.from({length:sr*42},(_,i)=>.2*Math.sin(2*Math.PI*82.4069*i/sr));self.onmessage({data:{samples,sampleRate:sr,options:{minHz:28,maxHz:350,profile:'bass'}}});const result=messages.find(m=>m.type==='result')?.result;assert.ok(result);assert.ok(result.frames.at(-1).time>41);assert.ok(result.notes.some(n=>n.end>40));assert.equal(result.spectralMinHz,27.5);delete globalThis.self})

// Guard the button's actual analysis range, independently of the timeline viewport.
import {analysisRange} from '../src/lib/music/analysisScope.js'
test('default basic analysis covers the whole song regardless of A/B',()=>{
  assert.deepEqual(analysisRange('basic',230.14,30,50),{start:0,end:230.14,scope:'full'})
  assert.deepEqual(analysisRange('basic',600,0,30),{start:0,end:600,scope:'full'})
  assert.equal(analysisRange('basic',230.14,NaN,NaN).end,230.14)
})
test('optional selection and AI analysis retain their explicit bounds and limits',()=>{
  assert.deepEqual(analysisRange('selection',230.14,30,50),{start:30,end:50,scope:'selection'})
  assert.throws(()=>analysisRange('selection',230.14,0,100),/90 秒/)
  assert.throws(()=>analysisRange('ai',230.14,0,31),/30 秒/)
  assert.throws(()=>analysisRange('selection',230.14,NaN,50),/有效 A\/B/)
})
