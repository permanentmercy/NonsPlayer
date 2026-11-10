import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import * as React from 'react'
import { createRoot } from 'react-dom/client'
import { JSDOM } from 'jsdom'
import ts from 'typescript'
import { runInNewContext } from './helpers/diagnostic-vm.mjs'

/**
 * The YouTube-style drawer animation is driven by ONE shared progress value that is
 * published as a CSS custom property on `:root` — so the per-frame drag updates
 * never re-render React.
 *
 * This store is the contract between the pointer handler and the CSS, so these
 * probes pin the exact DOM side effects: the custom property, the two data
 * attributes, the clamping, and the "only notify when the value changed" rule
 * (an unchanged value must not wake React).
 */

const source = ts.transpileModule(
  readFileSync(
    new URL('../src/features/settings/shell/settings-drawer.ts', import.meta.url),
    'utf8'
  ),
  { compilerOptions: { module: ts.ModuleKind.CommonJS } }
).outputText

function createDom() {
  const dom = new JSDOM('<div id="root"></div>')
  globalThis.window = dom.window
  globalThis.document = dom.window.document
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  return dom
}

/**
 * Loads a FRESH copy of the store so every test starts from progress 0 / dragging
 * false — the module keeps its state in module scope.
 */
function loadStore(dom) {
  const exports = {}
  runInNewContext(source, {
    exports,
    console,
    // The module guards on `typeof document !== 'undefined'`, so the JSDOM document
    // has to be visible inside the VM context for the DOM side effects to run.
    document: dom.window.document,
    require: (name) => (name === 'react' ? React : undefined)
  })
  return exports
}

function rootOf(dom) {
  return dom.window.document.documentElement
}

test('the store publishes the progress value and the active flag', () => {
  const dom = createDom()
  const store = loadStore(dom)
  const root = rootOf(dom)

  // The module publishes its initial state on import, so the DOM contract holds
  // from the very first frame.
  assert.equal(root.style.getPropertyValue('--nons-drawer-progress'), '0')
  assert.equal(root.dataset.drawerActive, 'false')
  assert.equal(root.dataset.drawerDragging, 'false')

  store.setDrawerProgress(0.5)
  assert.equal(root.style.getPropertyValue('--nons-drawer-progress'), '0.5')
  assert.equal(root.dataset.drawerActive, 'true')
  assert.equal(store.getDrawerProgress(), 0.5)
})

test('the progress value is clamped to [0,1]', () => {
  const dom = createDom()
  const store = loadStore(dom)
  const root = rootOf(dom)

  store.setDrawerProgress(2)
  assert.equal(root.style.getPropertyValue('--nons-drawer-progress'), '1')
  assert.equal(store.getDrawerProgress(), 1)
  assert.equal(root.dataset.drawerActive, 'true')

  store.setDrawerProgress(-3)
  assert.equal(root.style.getPropertyValue('--nons-drawer-progress'), '0')
  assert.equal(store.getDrawerProgress(), 0)
  assert.equal(root.dataset.drawerActive, 'false')
})

test('a NaN progress is ignored and keeps the previous value', () => {
  const dom = createDom()
  const store = loadStore(dom)
  const root = rootOf(dom)

  store.setDrawerProgress(0.4)
  store.setDrawerProgress(Number.NaN)
  assert.equal(root.style.getPropertyValue('--nons-drawer-progress'), '0.4')
  assert.equal(store.getDrawerProgress(), 0.4)
})

test('the dragging flag is published as a data attribute', () => {
  const dom = createDom()
  const store = loadStore(dom)
  const root = rootOf(dom)

  store.setDrawerDragging(true)
  assert.equal(root.dataset.drawerDragging, 'true')
  assert.equal(store.isDrawerDragging(), true)

  store.setDrawerDragging(false)
  assert.equal(root.dataset.drawerDragging, 'false')
  assert.equal(store.isDrawerDragging(), false)
})

test('resetting puts the drawer back to closed and idle', () => {
  const dom = createDom()
  const store = loadStore(dom)
  const root = rootOf(dom)

  store.setDrawerProgress(0.8)
  store.setDrawerDragging(true)
  store.resetDrawer()

  assert.equal(store.getDrawerProgress(), 0)
  assert.equal(store.isDrawerDragging(), false)
  assert.equal(root.style.getPropertyValue('--nons-drawer-progress'), '0')
  assert.equal(root.dataset.drawerActive, 'false')
  assert.equal(root.dataset.drawerDragging, 'false')
})

test('the React subscription returns the current value and re-renders on change', async () => {
  const dom = createDom()
  const store = loadStore(dom)

  const renders = []
  function Probe() {
    renders.push(store.useDrawerProgress())
    return null
  }

  const root = createRoot(dom.window.document.getElementById('root'))
  try {
    await React.act(async () => root.render(React.createElement(Probe)))
    assert.deepEqual(renders, [0], 'the drawer starts closed')

    await React.act(async () => store.setDrawerProgress(0.25))
    assert.deepEqual(renders, [0, 0.25], 'a new value must re-render the subscriber')

    await React.act(async () => store.setDrawerProgress(0.25))
    assert.deepEqual(
      renders,
      [0, 0.25],
      'an unchanged value must not notify, so React does not re-render'
    )

    await React.act(async () => store.setDrawerProgress(1))
    assert.deepEqual(renders, [0, 0.25, 1])
  } finally {
    await React.act(async () => root.unmount())
  }
})
