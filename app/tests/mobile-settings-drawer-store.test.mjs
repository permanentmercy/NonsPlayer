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
 * published as a non-inheriting CSS custom property on the composited targets
 * (`.app-shell`, `.settings-sheet`, `.settings-sheet-backdrop`) rather than `:root`,
 * so per-frame drag updates never invalidate styles across the entire DOM tree or
 * re-render React.
 */

const source = ts.transpileModule(
  readFileSync(
    new URL('../src/features/settings/shell/settings-drawer.ts', import.meta.url),
    'utf8'
  ),
  { compilerOptions: { module: ts.ModuleKind.CommonJS } }
).outputText

function createDom() {
  const dom = new JSDOM(
    '<div class="app-shell"></div><div class="settings-sheet"></div><div class="settings-sheet-backdrop"></div><div id="root"></div>'
  )
  globalThis.window = dom.window
  globalThis.document = dom.window.document
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  return dom
}

/**
 * Loads a FRESH copy of the store so every test starts from progress 0 / dragging
 * false — the module keeps its state in module scope.
 */
function loadStore(dom, extras = {}) {
  const exports = {}
  runInNewContext(source, {
    exports,
    console,
    // The module guards on `typeof document !== 'undefined'`, so the JSDOM document
    // has to be visible inside the VM context for the DOM side effects to run.
    document: dom.window.document,
    require: (name) => (name === 'react' ? React : undefined),
    ...extras
  })
  return exports
}

function rootOf(dom) {
  return dom.window.document.documentElement
}

function targetsOf(dom) {
  return ['.app-shell', '.settings-sheet', '.settings-sheet-backdrop'].map((selector) =>
    dom.window.document.querySelector(selector)
  )
}

test('the store publishes the progress value to target layers and active flag to root', () => {
  const dom = createDom()
  const store = loadStore(dom)
  const root = rootOf(dom)
  const targets = targetsOf(dom)

  // The module publishes its initial state on import, so the DOM contract holds
  // from the very first frame without polluting :root.
  assert.equal(root.style.getPropertyValue('--nons-drawer-progress'), '')
  for (const target of targets) {
    assert.equal(target.style.getPropertyValue('--nons-drawer-progress'), '0')
  }
  assert.equal(root.dataset.drawerActive, 'false')
  assert.equal(root.dataset.drawerDragging, 'false')
  assert.equal(root.dataset.drawerOpen, 'false')

  store.setDrawerProgress(0.5)
  assert.equal(root.style.getPropertyValue('--nons-drawer-progress'), '')
  for (const target of targets) {
    assert.equal(target.style.getPropertyValue('--nons-drawer-progress'), '0.5')
  }
  assert.equal(root.dataset.drawerActive, 'true')
  assert.equal(root.dataset.drawerOpen, 'false')
  assert.equal(store.getDrawerProgress(), 0.5)

  store.setDrawerDragging(true)
  store.setDrawerProgress(1)
  assert.equal(root.dataset.drawerOpen, 'false', 'must not mark open while dragging')
  store.setDrawerDragging(false)
  assert.equal(root.dataset.drawerOpen, 'true', 'marks open once progress=1 and drag ends')
})

test('the progress value is clamped to [0,1]', () => {
  const dom = createDom()
  const store = loadStore(dom)
  const root = rootOf(dom)
  const [shell] = targetsOf(dom)

  store.setDrawerProgress(2)
  assert.equal(shell.style.getPropertyValue('--nons-drawer-progress'), '1')
  assert.equal(store.getDrawerProgress(), 1)
  assert.equal(root.dataset.drawerActive, 'true')

  store.setDrawerProgress(-3)
  assert.equal(shell.style.getPropertyValue('--nons-drawer-progress'), '0')
  assert.equal(store.getDrawerProgress(), 0)
  assert.equal(root.dataset.drawerActive, 'false')
})

test('a NaN progress is ignored and keeps the previous value', () => {
  const dom = createDom()
  const store = loadStore(dom)
  const [shell] = targetsOf(dom)

  store.setDrawerProgress(0.4)
  store.setDrawerProgress(Number.NaN)
  assert.equal(shell.style.getPropertyValue('--nons-drawer-progress'), '0.4')
  assert.equal(store.getDrawerProgress(), 0.4)
})

test('the dragging flag is published as a data attribute and coalesces rAF progress writes', () => {
  const dom = createDom()
  const frames = []
  let nextId = 1
  const store = loadStore(dom, {
    requestAnimationFrame: (fn) => {
      const id = nextId++
      frames.push({ id, fn })
      return id
    },
    cancelAnimationFrame: (id) => {
      const index = frames.findIndex((item) => item.id === id)
      if (index !== -1) frames.splice(index, 1)
    }
  })
  const root = rootOf(dom)
  const [shell, sheet, backdrop] = targetsOf(dom)

  store.setDrawerDragging(true)
  assert.equal(root.dataset.drawerDragging, 'true')
  assert.equal(store.isDrawerDragging(), true)

  store.setDrawerProgress(0.2)
  store.setDrawerProgress(0.6)
  assert.equal(frames.length, 1, 'multiple progress writes within one frame must coalesce')
  assert.equal(sheet.style.getPropertyValue('--nons-drawer-progress'), '0')

  frames.shift().fn(16)
  assert.equal(sheet.style.getPropertyValue('--nons-drawer-progress'), '0.6')
  assert.match(shell.style.transform, /translate3d\(/)
  assert.match(shell.style.transform, /scale\(/)
  assert.equal(sheet.style.transform, 'translate3d(-40%, 0, 0)')
  assert.equal(backdrop.style.opacity, '0.6')

  store.setDrawerProgress(0.8)
  assert.equal(frames.length, 1)
  store.setDrawerDragging(false)
  assert.equal(root.dataset.drawerDragging, 'false')
  assert.equal(store.isDrawerDragging(), false)
  assert.equal(frames.length, 0, 'releasing drag cancels pending frame and flushes synchronously')
  assert.equal(sheet.style.getPropertyValue('--nons-drawer-progress'), '0.8')
  assert.equal(shell.style.transform, '')
  assert.equal(sheet.style.transform, '')
  assert.equal(backdrop.style.opacity, '')
})

test('resetting puts the drawer back to closed and idle', () => {
  const dom = createDom()
  const store = loadStore(dom)
  const root = rootOf(dom)
  const targets = targetsOf(dom)

  store.setDrawerProgress(0.8)
  store.setDrawerDragging(true)
  store.resetDrawer()

  assert.equal(store.getDrawerProgress(), 0)
  assert.equal(store.isDrawerDragging(), false)
  for (const target of targets) {
    assert.equal(target.style.getPropertyValue('--nons-drawer-progress'), '0')
  }
  assert.equal(root.dataset.drawerActive, 'false')
  assert.equal(root.dataset.drawerDragging, 'false')
  assert.equal(root.dataset.drawerOpen, 'false')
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
