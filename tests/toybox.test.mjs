import { test } from 'node:test'
import assert from 'node:assert/strict'
import { birthdayProbability, extractPalette, makeSound, normalizeSignal, parseSignal, runProbability, seededRandom, validateCards } from '../src/lib/toybox.js'

test('seeded experiments replay exactly', () => {
  const a = seededRandom('same-seed'), b = seededRandom('same-seed')
  assert.deepEqual(Array.from({length: 100}, a), Array.from({length: 100}, b))
  assert.deepEqual(runProbability('birthday', 23, 1000, 'same'), runProbability('birthday', 23, 1000, 'same'))
})
test('birthday probability matches known boundary cases', () => {
  assert.equal(birthdayProbability(1), 0)
  assert.equal(birthdayProbability(366), 1)
  assert.ok(Math.abs(birthdayProbability(23) - .5072972343) < 1e-9)
})
test('Monte Carlo birthday frequency approaches the analytical probability', () => {
  const result = runProbability('birthday', 23, 10000, 'verification')
  assert.ok(Math.abs(result.measured - result.theory) < .025)
  assert.equal(result.trials, 10000)
  assert.equal(result.history.at(-1), result.measured)
})
test('switching doors wins about two thirds under the stated rules', () => {
  const result = runProbability('doors', 0, 10000, 'verification')
  assert.ok(Math.abs(result.measured - 2 / 3) < .025)
})
test('CSV headers, selected columns, TSV and exponential notation work', () => {
  assert.deepEqual(parseSignal('time,value\n0,1\n1,-2\n2,3e2', 1), [1,-2,300])
  assert.deepEqual(parseSignal('\uFEFF0\t4\r\n1\t5\r\n', 1), [4,5])
})
test('CSV rejects missing values and invalid column numbers', () => {
  assert.throws(() => parseSignal('t,v\n0,1\n1,NaN\n2,3', 1))
  assert.throws(() => parseSignal('0,1\n1,\n2,3', 1))
  assert.throws(() => parseSignal('1\n2', -1))
  assert.throws(() => parseSignal('1'))
})
test('CSV limits sample count to avoid freezing the page', () => {
  assert.throws(() => parseSignal(Array(20002).fill('1').join('\n')))
})
test('constant sequences produce a finite zero-centered signal', () => {
  assert.deepEqual(normalizeSignal([5,5,5]), [0,0,0])
  const wave = makeSound([5,5], 1, 8000, 'wave')
  assert.ok(wave.every(v => v === 0))
})
test('audio has correct duration, finite values and click-preventing fades', () => {
  for (const mode of ['pitch', 'wave']) {
    const data = makeSound([-5, 9, -2, 0], 3, 22050, mode)
    assert.equal(data.length, 66150)
    assert.ok(data.every(v => Number.isFinite(v) && Math.abs(v) <= 1))
    assert.ok(data[0] === 0)
    assert.ok(data.at(-1) === 0)
    assert.ok(data.some(v => Math.abs(v) > .1))
  }
})
test('palette ignores transparent pixels and merges close colors', () => {
  assert.deepEqual(extractPalette(new Uint8ClampedArray([255,0,0,255,254,1,0,255,0,255,0,0,0,0,255,255])), ['#FF0100','#0000FF'])
  assert.deepEqual(extractPalette(new Uint8ClampedArray([255,0,0,0])), [])
})
test('pocket import validates schema and returns only whitelisted properties', () => {
  const data = {version: 1, cards: [{title:'An idea',body:'A question',kind:'Note',note:'Observed',done:true,extra:'ignored'}]}
  const [card] = validateCards(data)
  assert.equal(card.title, 'An idea')
  assert.equal(card.done, true)
  assert.equal(card.extra, undefined)
  assert.ok(card.id)
  assert.throws(() => validateCards({version: 2, cards:[]}))
  assert.throws(() => validateCards({version: 1, cards:[{title:'invalid'}]}))
  assert.throws(() => validateCards({version: 1, cards:Array(201).fill(data.cards[0])}))
})
