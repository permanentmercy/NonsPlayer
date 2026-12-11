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
 * Integration regression with the REAL Base UI Dialog.Portal.
 *
 * `Dialog.Portal` mounts its popup in a later commit than the parent's `open` flip.
 * The old implementation read a `useRef` inside an effect whose deps were
 * `[popup, enabled]`; that effect saw `null`, never re-ran, and bound no listeners,
 * so a right-to-left swipe could not dismiss the sheet on a real device.
 *
 * This test mounts the actual hook through SheetContent's callback ref on a real
 * `Dialog.Popup` and fires a genuine leftward pointer sequence.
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

function setupGlobals(dom) {
  globalThis.window = dom.window
  globalThis.document = dom.window.document
  globalThis.Element = dom.window.Element
  globalThis.HTMLElement = dom.window.HTMLElement
  globalThis.Node = dom.window.Node
  globalThis.getComputedStyle = dom.window.getComputedStyle
  globalThis.requestAnimationFrame = (cb) => setTimeout(() => cb(Date.now()), 0)
  globalThis.cancelAnimationFrame = clearTimeout
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
}

test('a leftward swipe dismisses a sheet mounted through the real Dialog.Portal', async () => {
  const dom = new JSDOM('<div id="root"></div>', { pretendToBeVisual: true })
  setupGlobals(dom)
  const { Dialog } = await import('@base-ui/react/dialog')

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
          ? { isAndroid: () => true }
          : name === '@/features/mobile/swipe'
            ? swipeModule()
            : name === './settings-drawer' || name === '@/features/settings/shell/settings-drawer'
              ? drawer
              : undefined
  })

  const closed = []

  // Mirrors SheetContent: a forwardRef that passes the ref to Dialog.Popup inside
  // Dialog.Portal. Here the hook's callback ref IS that forwarded ref.
  function SheetContent({ open }) {
    const attach = exports.useSettingsSheetSwipe(() => closed.push('close'), open)
    return jsxRuntime.jsx(Dialog.Root, {
      open,
      children: jsxRuntime.jsx(Dialog.Portal, {
        children: jsxRuntime.jsx(Dialog.Popup, {
          ref: attach,
          id: 'settings-sheet',
          className: 'settings-sheet'
        })
      })
    })
  }

  const root = createRoot(dom.window.document.getElementById('root'))
  await React.act(async () => root.render(React.createElement(SheetContent, { open: false })))
  await React.act(async () => root.render(React.createElement(SheetContent, { open: true })))

  const sheet = dom.window.document.getElementById('settings-sheet')
  assert.ok(sheet, 'the portal must have mounted the popup')

  const fire = (type, x, y, t) => {
    const event = new dom.window.Event(type, { bubbles: true, cancelable: true })
    Object.assign(event, {
      pointerId: 1,
      pointerType: 'touch',
      isPrimary: true,
      clientX: x,
      clientY: y
    })
    Object.defineProperty(event, 'timeStamp', { value: t, configurable: true })
    sheet.dispatchEvent(event)
  }

  fire('pointerdown', 300, 200, 0)
  fire('pointermove', 250, 202, 30)
  assert.equal(
    dom.window.document.documentElement.dataset.drawerDragging,
    'true',
    'the recognizer must have bound and claimed the drag'
  )
  fire('pointerup', 250, 202, 60)
  assert.deepEqual(closed, ['close'], 'the right-to-left swipe must dismiss the sheet')
  assert.equal(
    dom.window.document.documentElement.dataset.drawerDragging,
    'false',
    'dragging flag reset on release'
  )
  assert.equal(drawer.getDrawerProgress(), 0, 'progress reset to 0')
  assert.equal(
    sheet.style.getPropertyValue('--nons-drawer-progress'),
    '0',
    'progress reset to 0 on sheet element'
  )
  assert.equal(
    dom.window.document.documentElement.style.getPropertyValue('--nons-drawer-progress'),
    '',
    'must not write progress onto :root'
  )

  await React.act(async () => root.unmount())
})
