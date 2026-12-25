import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import ts from 'typescript'
import { runInNewContext } from './helpers/diagnostic-vm.mjs'

function loadViewportObserver() {
  const created = []
  class FakeIntersectionObserver {
    constructor(callback, options) {
      this.callback = callback
      this.options = options
      this.observed = new Set()
      this.disconnected = false
      created.push(this)
    }
    observe(el) {
      this.observed.add(el)
    }
    unobserve(el) {
      this.observed.delete(el)
    }
    disconnect() {
      this.disconnected = true
      this.observed.clear()
    }
    trigger(entries) {
      this.callback(entries, this)
    }
  }
  const exports = {}
  runInNewContext(
    ts.transpileModule(
      readFileSync(new URL('../src/lib/viewport-observer.ts', import.meta.url), 'utf8'),
      { compilerOptions: { module: ts.ModuleKind.CommonJS } }
    ).outputText,
    { exports, IntersectionObserver: FakeIntersectionObserver }
  )
  return { ...exports, created }
}

test('observeViewportOnce shares one IntersectionObserver per rootMargin and unobserves after first hit', () => {
  const { observeViewportOnce, resetViewportObservers, created } = loadViewportObserver()
  const elA = { id: 'a' }
  const elB = { id: 'b' }
  const elC = { id: 'c' }
  let hitsA = 0
  let hitsB = 0
  let hitsC = 0

  const stopA = observeViewportOnce(elA, () => hitsA++, '200px')
  const stopB = observeViewportOnce(elB, () => hitsB++, '200px')
  const stopC = observeViewportOnce(elC, () => hitsC++, '400px')

  assert.equal(created.length, 2)
  assert.equal(created[0].observed.size, 2)
  assert.equal(created[1].observed.size, 1)

  // Unmount B before it becomes visible
  stopB()
  assert.equal(created[0].observed.has(elB), false)

  // Trigger A intersecting twice: callback fires only once and unobserving occurs
  created[0].trigger([
    { target: elA, isIntersecting: false },
    { target: elA, isIntersecting: true }
  ])
  assert.equal(hitsA, 1)
  assert.equal(created[0].observed.has(elA), false)

  created[0].trigger([{ target: elA, isIntersecting: true }])
  assert.equal(hitsA, 1)
  assert.equal(hitsB, 0)
  assert.equal(hitsC, 0)

  stopA()
  stopC()
  resetViewportObservers()
  assert.equal(created[0].disconnected, true)
  assert.equal(created[1].disconnected, true)
})
