import test from 'node:test'
import assert from 'node:assert/strict'
import midiPackage from '@tonejs/midi'
const {Midi}=midiPackage
import {mergeStemNotes} from '../src/lib/music/stemNotes.js'
import {notesMidi} from '../src/lib/music/export.js'
import {validateProject,segmentNotes} from '../src/lib/music/dsp.js'
import {reviewOctaves} from '../src/lib/music/octaveReview.js'
test('pluck attacks split repeated same-pitch notes without resetting song position',()=>{
 const frames=Array.from({length:60},(_,i)=>({time:70+i*.02,midi:43,confidence:.9}))
 assert.equal(segmentNotes(frames,{confidence:.35,hopSeconds:.02}).length,1)
 const notes=segmentNotes(frames,{confidence:.35,minDuration:.08,hopSeconds:.02,onsets:[70,70.4,70.8]})
 assert.equal(notes.length,3);assert.deepEqual(notes.map(n=>n.start),[70,70.4,70.8]);assert.ok(notes.every(n=>n.midi===43&&n.end>n.start))
})
test('separated notes retain song offset, other sources and previous segments',()=>{
 const old=[{id:'bass',stem:'bass',start:70,end:71,midi:43},{stem:'other',start:0,end:1,midi:60},{stem:'other',start:70,end:71,midi:60}]
 const result=mergeStemNotes(old,[{start:70.2,end:72,midi:64},{start:85.9,end:86.2,midi:67}],{stem:'other',offset:70,duration:16})
 assert.equal(result.length,4);assert.equal(result.find(n=>n.id==='bass').midi,43);assert.equal(result.at(-1).end,86)
 assert.equal(old.length,3);assert.throws(()=>mergeStemNotes(old,[],{stem:'drums',offset:70,duration:16}))
})
test('multi-source MIDI round trips with separate tracks, chords, channels and timing',()=>{
 const notes=[{stem:'bass',start:70,end:71,midi:43},{stem:'other',start:70.2,end:71.5,midi:60},{stem:'other',start:70.2,end:71.5,midi:64}]
 const bytes=notesMidi(notes,157,70),mid=new Midi(bytes)
 assert.equal(mid.header.ppq,480);assert.equal(mid.tracks.length,2)
 assert.deepEqual(mid.tracks.map(t=>t.name),['Bass','Other instruments'])
 assert.notEqual(mid.tracks[0].channel,mid.tracks[1].channel)
 assert.equal(mid.tracks[0].notes[0].midi,43);assert.equal(mid.tracks[1].notes.length,2)
 assert.ok(Math.abs(mid.tracks[1].notes[0].time-.2)<.002)
 assert.equal(validateProject({version:1,bpm:157,notes}).notes[0].stem,'bass')
})

test('FL insertion exports no tempo or meter controls while preserving note ticks and channels',()=>{
 for(const stems of [false,true]){
  const notes=[{start:70.2,end:71,midi:31,...(stems?{stem:'bass'}:{})},{start:71,end:72,midi:64,...(stems?{stem:'other'}:{})}]
  const full=new Midi(notesMidi(notes,157,70)),insert=new Midi(notesMidi(notes,157,70,4,{includeTempo:false}))
  assert.equal(insert.header.tempos.length,0);assert.equal(insert.header.timeSignatures.length,0)
  const rows=m=>m.tracks.map(t=>({channel:t.channel,name:t.name,notes:t.notes.map(n=>[n.ticks,n.durationTicks,n.midi,n.velocity])}))
  assert.deepEqual(rows(insert),rows(full))
  insert.header.tempos.push({bpm:157,ticks:0});insert.header.update()
  assert.ok(Math.abs(insert.tracks[0].notes[0].time-.2)<.002)
 }
})

test('octave review marks supported disagreements, preserves real jumps and never changes pitches',()=>{
 const notes=[{id:'a',start:70,end:70.4,midi:31},{id:'b',start:71,end:71.4,midi:43},{id:'c',start:72,end:72.4,midi:31}]
 const frames=notes.flatMap((n,j)=>Array.from({length:20},(_,i)=>({time:n.start+i*.02,midi:j===2?43:n.midi,confidence:.99})))
 const checked=reviewOctaves(notes,frames)
 assert.deepEqual(checked.map(n=>n.midi),[31,43,31]);assert.equal(checked[0].octaveCandidate,undefined)
 assert.equal(checked[1].octaveCandidate,undefined);assert.equal(checked[2].octaveCandidate,43)
 assert.equal(notes[2].octaveCandidate,undefined)
 assert.equal(validateProject({version:1,bpm:157,notes:checked}).notes[2].octaveCandidate,43)
 assert.equal(reviewOctaves(notes,frames.map(f=>({...f,confidence:.01})))[2].octaveCandidate,undefined)
 assert.equal(validateProject({version:1,bpm:157,notes:[{...notes[0],octaveCandidate:127}]}).notes[0].octaveCandidate,undefined)
})
