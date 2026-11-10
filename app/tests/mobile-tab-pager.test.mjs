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
 * Mounts the REAL `TabPager` into a real DOM.
 *
 * The pager replaced a JS gesture recognizer that wrote `transform` on every
 * pointermove and re-mounted the page mid-animation. These tests therefore
 * assert the native-scroll contract: the route drives the scroll position, a
 * settled scroll drives the route, only neighbouring tabs stay mounted, and a
 * rightward drag past the first page opens the settings sheet.
 */

const TABS = [
  { id: 'library', view: 'library' },
  { id: 'discover', view: 'discover' },
  { id: 'local', view: 'local' }
]

const drawerSource = ts.transpileModule(
  readFileSync(
    new URL('../src/features/settings/shell/settings-drawer.ts', import.meta.url),
    'utf8'
  ),
  { compilerOptions: { module: ts.ModuleKind.CommonJS } }
).outputText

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

function loadPager(win, state = {}) {
  const exports = {}
  const settingsRequests = []
  const navigations = []
  const page = state.page ?? { entryKey: 0, view: 'library', query: '' }
  const drawer = drawerModule(win)
  const modules = {
    react: React,
    'react/jsx-runtime': jsxRuntime,
    '@/features/mobile/mobile-tabs': {
      mobileTabOrder: TABS.map((tab) => ({ ...tab, label: tab.id }))
    },
    '@/features/workspace/music-navigation': {
      useMusicNavigation: () => ({
        page,
        canBack: false,
        canForward: false,
        navigate: (view, query) => {
          navigations.push([view, query])
          page.view = view
          page.query = query ?? ''
        },
        back: () => false,
        forward: () => {}
      }),
      // The real component re-provides the navigation context; here the pager's
      // children only need the scoped `page`, which the tests assert on directly.
      ScopedMusicPage: ({ view, query, children }) =>
        React.createElement(
          'div',
          { 'data-scoped-view': view, 'data-scoped-query': query ?? '' },
          children
        )
    },
    '@/features/settings/shell/settings-sheet-state': {
      requestSettingsSheet: () => settingsRequests.push(Date.now()),
      dismissSettingsSheet: () => {}
    },
    '@/features/settings/shell/settings-drawer': drawer
  }
  runInNewContext(
    ts.transpileModule(
      readFileSync(new URL('../src/features/mobile/tab-pager.tsx', import.meta.url), 'utf8'),
      {
        compilerOptions: {
          module: ts.ModuleKind.CommonJS,
          jsx: ts.JsxEmit.ReactJSX
        }
      }
    ).outputText,
    {
      exports,
      console,
      window: win,
      require: (name) => modules[name]
    }
  )
  return { exports, settingsRequests, navigations }
}

async function mountPager({ activeIndex = 0, visible = true, page } = {}) {
  const dom = new JSDOM('<div id="root"></div>', { pretendToBeVisual: true })
  globalThis.window = dom.window
  globalThis.document = dom.window.document
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  // JSDOM has no layout engine, so the pager's viewport width has to be faked
  // BEFORE the first layout effect runs.
  Object.defineProperty(dom.window.HTMLElement.prototype, 'clientWidth', {
    configurable: true,
    get() {
      return this.classList?.contains('tab-pager') ? 320 : 0
    }
  })
  // JSDOM does not implement scrolling; record the requested offsets instead.
  const scrolls = []
  dom.window.Element.prototype.scrollTo = function scrollTo(options) {
    scrolls.push(options)
    this.scrollLeft = options?.left ?? 0
  }
  const { exports, settingsRequests, navigations } = loadPager(dom.window, { page })

  let pager
  function Probe() {
    pager = exports.TabPager({
      tabs: TABS,
      activeIndex,
      visible,
      renderTab: (id, view) => React.createElement('span', { 'data-tab': id }, view)
    })
    return React.createElement(pager.type, pager.props)
  }

  const root = createRoot(dom.window.document.getElementById('root'))
  await React.act(async () => root.render(React.createElement(Probe)))

  const scroller = dom.window.document.querySelector('.tab-pager')
  const view = dom.window
  const fire = (type, x, y) => {
    // JSDOM has no Touch constructor, so the touch point is a plain object.
    const touch = { identifier: 1, target: scroller, clientX: x, clientY: y }
    const event = new view.Event(type, { bubbles: true, cancelable: true })
    Object.defineProperty(event, 'touches', {
      value: type === 'touchend' ? [] : [touch]
    })
    Object.defineProperty(event, 'changedTouches', {
      value: [touch]
    })
    scroller.dispatchEvent(event)
  }
  return {
    scroller,
    scrolls,
    settingsRequests,
    navigations,
    dom,
    fire,
    settle: async () => {
      await React.act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 200))
      })
    },
    cleanup: async () => {
      await React.act(async () => root.unmount())
    }
  }
}

test('the route drives the scroll position of the pager', async () => {
  const { scrolls, cleanup } = await mountPager({ activeIndex: 1 })
  try {
    assert.equal(scrolls.length, 1)
    assert.equal(scrolls[0].left, 320)
  } finally {
    await cleanup()
  }
})

test('a settled scroll navigates to the tab that is now on screen', async () => {
  const { scroller, navigations, settle, cleanup } = await mountPager({ activeIndex: 0 })
  try {
    scroller.scrollLeft = 640
    scroller.dispatchEvent(new scroller.ownerDocument.defaultView.Event('scroll'))
    await settle()
    assert.deepEqual(navigations.at(-1), ['local', ''])
  } finally {
    await cleanup()
  }
})

test('only the current tab and its neighbours stay mounted', async () => {
  const { scroller, dom, settle, cleanup } = await mountPager({ activeIndex: 1 })
  try {
    const mounted = () =>
      [...dom.window.document.querySelectorAll('[data-tab]')].map((node) =>
        node.getAttribute('data-tab')
      )
    // The middle tab's +/-1 window covers all three pages.
    assert.deepEqual(mounted(), ['library', 'discover', 'local'])
    // Moving to the last tab drops the distant first page.
    scroller.scrollLeft = 640
    scroller.dispatchEvent(new scroller.ownerDocument.defaultView.Event('scroll'))
    await settle()
    assert.deepEqual(mounted(), ['discover', 'local'])
  } finally {
    await cleanup()
  }
})

test('each mounted slot is scoped to its own tab view', async () => {
  const { dom, cleanup } = await mountPager({ activeIndex: 0 })
  try {
    const scoped = [...dom.window.document.querySelectorAll('[data-scoped-view]')].map((node) =>
      node.getAttribute('data-scoped-view')
    )
    assert.deepEqual(scoped, ['library', 'discover'])
  } finally {
    await cleanup()
  }
})

test('a tab keeps its own query when the user swipes away and back', async () => {
  // The discover tab sits on its "daily" sub-tab, which is carried by the query.
  const { scroller, dom, navigations, settle, cleanup } = await mountPager({
    activeIndex: 1,
    page: { entryKey: 0, view: 'discover', query: 'daily' }
  })
  try {
    // Swipe to the first tab: the discover query must not leak into it.
    scroller.scrollLeft = 0
    scroller.dispatchEvent(new scroller.ownerDocument.defaultView.Event('scroll'))
    await settle()
    assert.deepEqual(navigations.at(-1), ['library', ''])
    // Swipe back: the discover sub-tab is restored.
    scroller.scrollLeft = 320
    scroller.dispatchEvent(new scroller.ownerDocument.defaultView.Event('scroll'))
    await settle()
    assert.deepEqual(navigations.at(-1), ['discover', 'daily'])
    // The discover slot shows its own query, the library slot its own (empty) one.
    const scoped = [...dom.window.document.querySelectorAll('[data-scoped-query]')].map((node) =>
      node.getAttribute('data-scoped-query')
    )
    assert.deepEqual(scoped, ['', 'daily', ''])
  } finally {
    await cleanup()
  }
})

test('a rightward drag past the first page opens the settings sheet and tracks progress', async () => {
  const { fire, settingsRequests, dom, cleanup } = await mountPager({ activeIndex: 0 })
  try {
    fire('touchstart', 40, 200)
    fire('touchmove', 90, 204)
    assert.equal(settingsRequests.length, 1)
    assert.equal(
      dom.window.document.documentElement.dataset.drawerDragging,
      'true',
      'dragging flag must be true during drag'
    )
    assert.ok(
      Number(dom.window.document.documentElement.style.getPropertyValue('--nons-drawer-progress')) >
        0,
      'progress must be greater than 0'
    )
    fire('touchend', 90, 204)
    assert.equal(
      dom.window.document.documentElement.dataset.drawerDragging,
      'false',
      'dragging flag must be false after release'
    )
  } finally {
    await cleanup()
  }
})

test('a short rightward nudge on the first page opens nothing', async () => {
  const { fire, settingsRequests, cleanup } = await mountPager({ activeIndex: 0 })
  try {
    fire('touchstart', 40, 200)
    fire('touchmove', 50, 201)
    fire('touchend', 50, 201)
    assert.equal(settingsRequests.length, 0)
  } finally {
    await cleanup()
  }
})

test('a rightward drag on a later tab never opens the settings sheet', async () => {
  const { fire, settingsRequests, cleanup } = await mountPager({ activeIndex: 1 })
  try {
    fire('touchstart', 40, 200)
    fire('touchmove', 140, 202)
    fire('touchend', 140, 202)
    assert.equal(settingsRequests.length, 0)
  } finally {
    await cleanup()
  }
})

test('a vertical drag never opens the settings sheet', async () => {
  const { fire, settingsRequests, cleanup } = await mountPager({ activeIndex: 0 })
  try {
    fire('touchstart', 40, 200)
    fire('touchmove', 44, 300)
    fire('touchend', 44, 300)
    assert.equal(settingsRequests.length, 0)
  } finally {
    await cleanup()
  }
})

test('a rightward drag while scrolling into the first page opens the settings sheet without requiring a second swipe', async () => {
  const { fire, scroller, settingsRequests, dom, cleanup } = await mountPager({ activeIndex: 0 })
  try {
    // Simulates user swiping to page 0 while the scroll animation is still coasting into 0
    scroller.scrollLeft = 30
    fire('touchstart', 40, 200)
    fire('touchmove', 90, 204)
    assert.equal(scroller.scrollLeft, 0, 'scrollLeft must be settled to 0 immediately')
    assert.equal(settingsRequests.length, 1, 'settings sheet must be requested on first swipe')
    assert.equal(
      dom.window.document.documentElement.dataset.drawerDragging,
      'true',
      'dragging flag must be true during drag'
    )
    fire('touchend', 90, 204)
  } finally {
    await cleanup()
  }
})

test('dragging drawer right and then pushing back left without releasing keeps scrollLeft at 0 and decreases progress', async () => {
  const { fire, scroller, dom, cleanup } = await mountPager({ activeIndex: 0 })
  try {
    fire('touchstart', 40, 200)
    fire('touchmove', 140, 200) // pull out drawer
    assert.equal(scroller.scrollLeft, 0)
    const midProgress = Number(
      dom.window.document.documentElement.style.getPropertyValue('--nons-drawer-progress')
    )
    assert.ok(midProgress > 0.2)

    // Push back left without releasing finger
    fire('touchmove', 50, 200)
    assert.equal(scroller.scrollLeft, 0, 'scrollLeft must stay 0 and not scroll towards next tab')
    const backProgress = Number(
      dom.window.document.documentElement.style.getPropertyValue('--nons-drawer-progress')
    )
    assert.ok(backProgress < midProgress, 'progress must decrease when pushed back')
    assert.equal(dom.window.document.documentElement.dataset.drawerDragging, 'true')

    fire('touchend', 40, 200)
    assert.equal(dom.window.document.documentElement.dataset.drawerDragging, 'false')
  } finally {
    await cleanup()
  }
})
