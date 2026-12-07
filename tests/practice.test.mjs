import test from 'node:test'
import assert from 'node:assert/strict'
import {practiceSnapshot,validatePractice} from '../src/lib/music/practice.js'
import {encodeWavChannels} from '../src/lib/music/export.js'
test('practice snapshots retain only observations, no raw audio or identity classification',()=>{
 const analysis={frames:[{hz:440}],duration:3,vocal:{medianMidi:69,nearestCents:2,sustain:{madCents:3,vibrato:{rateHz:5,extentCents:30}}},signal:{centroid:1200,highRatio:.2},rawAudio:'private',gender:'unsupported'}
 const snapshot=practiceSnapshot(analysis,'延音',442),clean=validatePractice({version:1,entries:[snapshot]})[0]
 assert.equal(clean.metrics.vibratoHz,5);assert.equal(clean.tuning,442);assert.equal(clean.metrics.medianMidi,69);assert.ok(!('frames' in clean));assert.ok(!('gender' in clean));assert.ok(!('rawAudio' in clean))
})
test('practice import rejects corrupt or excessive entries',()=>{assert.throws(()=>practiceSnapshot(null,'test'));assert.throws(()=>validatePractice({version:2,entries:[]}));assert.throws(()=>validatePractice({version:1,entries:Array(41).fill({})}));assert.throws(()=>validatePractice({version:1,entries:[{title:'test',duration:NaN,tuning:440,metrics:{}}]}))})
test('stereo selection WAV has interleaved channels and exact header lengths',()=>{const bytes=encodeWavChannels([new Float32Array([.5,-.5]),new Float32Array([.25,-.25])],48000),view=new DataView(bytes);assert.equal(bytes.byteLength,52);assert.equal(view.getUint16(22,true),2);assert.equal(view.getUint32(24,true),48000);assert.equal(view.getUint32(40,true),8);assert.equal(view.getInt16(44,true),16384);assert.equal(view.getInt16(46,true),8192);assert.equal(view.getInt16(48,true),-16383);assert.throws(()=>encodeWavChannels([new Float32Array(1),new Float32Array(2)],44100))})
