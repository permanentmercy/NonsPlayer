import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import * as React from 'react'
import { createRoot } from 'react-dom/client'
import * as jsxRuntime from 'react/jsx-runtime'
import { JSDOM } from 'jsdom'
import ts from 'typescript'
import { runInNewContext } from './helpers/diagnostic-vm.mjs'

/**
 * The settings sheet renders in a Base UI `Dialog.Portal` above #music-content, so
 * the workspace's tab-swipe listeners cannot see it. This hook attaches its own
 * recognizer to the sheet popup: a right-to-left swipe closes it, a left-to-right
 * swipe does not.
 *
 * REGRESSION: `Dialog.Portal` mounts its popup in a LATER commit than the parent's
 * `open` flip. A `useRef` read inside an effect with `[ref, enabled]` deps sees
 * `null` and never re-runs, so no listener was ever attached and the sheet could
 * not be dismissed on a real device. These tests therefore mount the hook with
 * REAL React and a callback ref (as the app does), not a `{ current: node }` fake.
 */

const source = ts.transpileModule(
  readFileSync(
    new URL('../src/features/settings/shell/use-settings-sheet-swipe.ts', import.meta.url),
    'utf8'
  ),
  { compilerOptions: { module: ts.ModuleKind.CommonJS } }
).outputText

const swipeSource = ts.transpileModule(
  readFileSync(new URL('../src/features/mobile/swipe.ts', import.meta.url), 'utf8'),
  { compilerOptions: { module: ts.ModuleKind.CommonJS } }
).outputText

const drawerSource = ts.transpileModule(
  readFileSync(
    new URL('../src/features/settings/shell/settings-drawer.ts', import.meta.url),
    'utf8'
  ),
  { compilerOptions: { module: ts.ModuleKind.CommonJS } }
).outputText

function swipeModule() {
  const exports = {}
  runInNewContext(swipeSource, { exports, performance: { now: () => 0 } })
  return exports
}

function drawerModule(win) {
  const exports = {}
  runInNewContext(drawerSource, {
    exports,
    document: win.document,
    window: win,
    require: (name) => (name === 'react' ? React : undefined)
  })
  return exports
}

async function mount({ android = true, enabled = true } = {}) {
  const dom = new JSDOM('<div id="root"></div>')
  globalThis.window = dom.window
  globalThis.document = dom.window.document
  globalThis.IS_REACT_ACT_ENVIRONMENT = true

  const drawer = drawerModule(dom.window)
  drawer.setDrawerProgress(1)

  const exports = {}
  runInNewContext(source, {
    exports,
    console,
    window: dom.window,
    require: (name) =>
      name === 'react'
        ? React
        : name === '@/lib/platform'
          ? { isAndroid: () => android }
          : name === '@/features/mobile/swipe'
            ? swipeModule()
            : name === './settings-drawer' || name === '@/features/settings/shell/settings-drawer'
              ? drawer
              : undefined
  })

  const closed = []
  function Harness() {
    // The callback ref is the crux: only a state-backed callback ref makes the
    // effect re-run when the Portal's node finally arrives.
    const attach = exports.useSettingsSheetSwipe(() => closed.push('close'), enabled)
    return jsxRuntime.jsx('div', { ref: attach, id: 'sheet' })
  }
  const root = createRoot(dom.window.document.getElementById('root'))
  await React.act(async () => root.render(React.createElement(Harness)))
  // Take the node React actually rendered — do not synthesize a second one.
  const node = dom.window.document.getElementById('sheet')
  assert.ok(node, 'the callback ref must deliver a DOM node')

  const button = dom.window.document.createElement('button')
  node.appendChild(button)

  const fire = (type, x, y, extra = {}) => {
    const event = new dom.window.Event(type, { bubbles: true, cancelable: true })
    Object.assign(event, {
      pointerId: 1,
      pointerType: 'touch',
      isPrimary: true,
      clientX: x,
      clientY: y
    })
    Object.defineProperty(event, 'timeStamp', { value: extra.timeStamp ?? 0, configurable: true })
    // A real sheet is full of clickable cards; start the gesture ON one of them to
    // prove the recognizer does not bail out on `closest('button')`.
    ;(extra.fromButton ? button : node).dispatchEvent(event)
  }
  return {
    node,
    closed,
    fire,
    drawer,
    dom,
    cleanup: async () => React.act(async () => root.unmount())
  }
}

test('the recognizer binds to a node delivered through the callback ref', async () => {
  const app = await mount()
  try {
    // Proves the effect ran with a real node (not `null` on the first pass).
    app.fire('pointerdown', 300, 200)
    app.fire('pointermove', 250, 202, { timeStamp: 30 })
    assert.equal(
      app.drawer.isDrawerDragging(),
      true,
      'a locked horizontal drag marks drawer dragging'
    )
    assert.equal(
      app.dom.window.document.documentElement.dataset.drawerDragging,
      'true',
      'dragging flag published to root'
    )
  } finally {
    await app.cleanup()
  }
})

test('a right-to-left swipe closes the sheet', async () => {
  const app = await mount()
  try {
    app.fire('pointerdown', 300, 200)
    app.fire('pointermove', 250, 202, { timeStamp: 30 })
    app.fire('pointerup', 250, 202, { timeStamp: 60 })
    assert.deepEqual(app.closed, ['close'])
    assert.equal(app.drawer.getDrawerProgress(), 0, 'progress snaps to 0 on close')
    assert.equal(app.drawer.isDrawerDragging(), false)
    assert.equal(app.node.style.transform, '', 'no competing inline transform written')
  } finally {
    await app.cleanup()
  }
})

test('a swipe starting on a button card still closes the sheet', async () => {
  const app = await mount()
  try {
    app.fire('pointerdown', 300, 200, { fromButton: true })
    app.fire('pointermove', 250, 202, { timeStamp: 30 })
    app.fire('pointerup', 250, 202, { timeStamp: 60 })
    assert.deepEqual(app.closed, ['close'])
    assert.equal(app.drawer.getDrawerProgress(), 0)
  } finally {
    await app.cleanup()
  }
})

test('a claimed drag suppresses the click that a button would fire on release', async () => {
  const app = await mount()
  try {
    let clicks = 0
    app.node.addEventListener('click', () => (clicks += 1))
    app.fire('pointerdown', 300, 200, { fromButton: true })
    app.fire('pointermove', 250, 202, { timeStamp: 30 })
    const click = new app.node.ownerDocument.defaultView.Event('click', {
      bubbles: true,
      cancelable: true
    })
    app.node.dispatchEvent(click)
    assert.equal(click.defaultPrevented, true, 'the drag must not also activate a settings card')
    assert.equal(clicks, 0)
    app.fire('pointerup', 250, 202, { timeStamp: 60 })
  } finally {
    await app.cleanup()
  }
})

test('a left-to-right swipe does not close the sheet', async () => {
  const app = await mount()
  try {
    app.fire('pointerdown', 100, 200)
    app.fire('pointermove', 250, 202, { timeStamp: 30 })
    app.fire('pointerup', 250, 202, { timeStamp: 60 })
    assert.equal(app.node.style.transform, '', 'it settles back instead of dismissing')
    assert.deepEqual(app.closed, [])
    assert.equal(app.drawer.getDrawerProgress(), 1, 'settles back to 1')
  } finally {
    await app.cleanup()
  }
})

test('a short nudge settles back without closing', async () => {
  const app = await mount()
  try {
    app.fire('pointerdown', 200, 200)
    app.fire('pointermove', 190, 200, { timeStamp: 200 })
    app.fire('pointerup', 190, 200, { timeStamp: 900 })
    assert.equal(app.node.style.transform, '')
    assert.deepEqual(app.closed, [])
    assert.equal(app.drawer.getDrawerProgress(), 1, 'nudge settles back to 1')
    assert.equal(app.drawer.isDrawerDragging(), false)
  } finally {
    await app.cleanup()
  }
})

test('a vertical drag hands the gesture back and never closes', async () => {
  const app = await mount()
  try {
    app.fire('pointerdown', 200, 200)
    app.fire('pointermove', 202, 320, { timeStamp: 30 })
    app.fire('pointermove', 100, 400, { timeStamp: 60 })
    app.fire('pointerup', 100, 400, { timeStamp: 90 })
    assert.ok(!app.node.style.transform, 'a vertical scroll never drags the sheet')
    assert.ok(!app.node.style.transition, `transition was ${app.node.style.transition}`)
    assert.deepEqual(app.closed, [])
    assert.equal(app.drawer.isDrawerDragging(), false)
  } finally {
    await app.cleanup()
  }
})

test('a cancelled gesture never closes', async () => {
  const app = await mount()
  try {
    app.fire('pointerdown', 300, 200)
    app.fire('pointermove', 200, 202, { timeStamp: 30 })
    app.fire('pointercancel', 200, 202, { timeStamp: 60 })
    assert.equal(app.node.style.transform, '')
    assert.deepEqual(app.closed, [])
    assert.equal(app.drawer.getDrawerProgress(), 1, 'cancelled gesture restores progress to 1')
    assert.equal(app.drawer.isDrawerDragging(), false)
  } finally {
    await app.cleanup()
  }
})

test('desktop and disabled states attach nothing', async () => {
  for (const options of [{ android: false }, { enabled: false }]) {
    const app = await mount(options)
    try {
      app.fire('pointerdown', 300, 200)
      app.fire('pointermove', 250, 202, { timeStamp: 30 })
      app.fire('pointerup', 250, 202, { timeStamp: 60 })
      assert.deepEqual(app.closed, [])
      assert.equal(app.drawer.isDrawerDragging(), false)
    } finally {
      await app.cleanup()
    }
  }
})
