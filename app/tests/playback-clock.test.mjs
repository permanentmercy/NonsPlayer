import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import ts from 'typescript'
import { runInNewContext } from './helpers/diagnostic-vm.mjs'

function loadPlaybackClock() {
  const exports = {}
  runInNewContext(
    ts.transpileModule(
      readFileSync(
        new URL('../src/features/playback/state/playback-clock.ts', import.meta.url),
        'utf8'
      ),
      { compilerOptions: { module: ts.ModuleKind.CommonJS } }
    ).outputText,
    { exports }
  )
  return exports
}

test('centralized playback clock shares one rAF across subscribers and stops when unsubscribed', () => {
  const { createPlaybackClock } = loadPlaybackClock()
  let now = 1000
  let progress = {
    revision: 1,
    positionMs: 10_000,
    durationMs: 120_000,
    status: 'playing',
    receivedAt: 1000
  }
  const progressListeners = new Set()
  let frameId = 0
  const frames = new Map()
  let hidden = false

  const clock = createPlaybackClock({
    getProgress: () => progress,
    subscribeProgress: (fn) => {
      progressListeners.add(fn)
      return () => progressListeners.delete(fn)
    },
    now: () => now,
    requestFrame: (cb) => {
      const id = ++frameId
      frames.set(id, cb)
      return id
    },
    cancelFrame: (id) => {
      frames.delete(id)
    },
    isDocumentHidden: () => hidden
  })

  const seenA = []
  const seenB = []
  const unsubA = clock.subscribe((f) => seenA.push(f.positionMs))
  const unsubB = clock.subscribe((f) => seenB.push(f.positionMs))

  assert.equal(clock.subscriberCount, 2)
  assert.equal(progressListeners.size, 1)
  assert.equal(frames.size, 1)
  assert.deepEqual(seenA, [10_000])
  assert.deepEqual(seenB, [10_000])

  // Advance 100ms and run one animation frame
  now = 1100
  const [nextId, nextCb] = [...frames.entries()][0]
  frames.delete(nextId)
  nextCb(now)
  assert.deepEqual(seenA, [10_000, 10_100])
  assert.deepEqual(seenB, [10_000, 10_100])
  assert.equal(frames.size, 1)

  // Unsubscribe A: B still keeps the single loop alive
  unsubA()
  assert.equal(clock.subscriberCount, 1)
  assert.equal(frames.size, 1)

  // Unsubscribe B: loop stops and native progress subscription is released
  unsubB()
  assert.equal(clock.subscriberCount, 0)
  assert.equal(frames.size, 0)
  assert.equal(progressListeners.size, 0)
  assert.equal(clock.isRunning, false)
})

test('playback clock freezes after 500ms extrapolation window and resumes on native progress', () => {
  const { createPlaybackClock } = loadPlaybackClock()
  let now = 2000
  let progress = {
    revision: 1,
    positionMs: 5000,
    durationMs: 60_000,
    status: 'playing',
    receivedAt: 2000
  }
  const progressListeners = new Set()
  let frameId = 0
  const frames = new Map()

  const clock = createPlaybackClock({
    getProgress: () => progress,
    subscribeProgress: (fn) => {
      progressListeners.add(fn)
      return () => progressListeners.delete(fn)
    },
    now: () => now,
    requestFrame: (cb) => {
      const id = ++frameId
      frames.set(id, cb)
      return id
    },
    cancelFrame: (id) => frames.delete(id),
    isDocumentHidden: () => false
  })

  const seen = []
  const unsub = clock.subscribe((f) => seen.push(f.positionMs))
  assert.equal(frames.size, 1)

  // Past 500ms window: frame extrapolates capped at +500ms and stops scheduling further frames
  now = 2600
  const [id, cb] = [...frames.entries()][0]
  frames.delete(id)
  cb(now)
  assert.deepEqual(seen, [5000, 5500])
  assert.equal(frames.size, 0)

  // New native progress arrives: broadcasts immediately and restarts rAF
  progress = { ...progress, positionMs: 5600, receivedAt: 2600 }
  progressListeners.forEach((fn) => fn())
  assert.deepEqual(seen, [5000, 5500, 5600])
  assert.equal(frames.size, 1)

  // Pausing broadcasts once and stops rAF
  progress = { ...progress, status: 'paused', positionMs: 5650, receivedAt: 2650 }
  now = 2650
  progressListeners.forEach((fn) => fn())
  assert.deepEqual(seen, [5000, 5500, 5600, 5650])
  assert.equal(frames.size, 0)

  unsub()
})
