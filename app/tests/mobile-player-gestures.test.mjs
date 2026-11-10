import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { runInNewContext } from './helpers/diagnostic-vm.mjs'
import ts from 'typescript'

function harness({ android = true } = {}) {
  const listeners = new Map()
  const effects = []
  let refs = []
  let cursor = 0
  let clock = 0
  const timers = []
  const calls = []
  const node = {
    style: {},
    dataset: {},
    addEventListener(type, handler) {
      listeners.set(type, handler)
    },
    removeEventListener(type) {
      listeners.delete(type)
    }
  }
  const exports = {}
  runInNewContext(
    ts.transpileModule(
      readFileSync(
        new URL('../src/features/playback/mobile/use-mobile-player-gestures.ts', import.meta.url),
        'utf8'
      ),
      { compilerOptions: { module: ts.ModuleKind.CommonJS } }
    ).outputText,
    {
      exports,
      console,
      performance: { now: () => clock },
      setTimeout: (fn) => {
        timers.push(fn)
        return 0
      },
      window: {
        setTimeout: (fn) => {
          timers.push(fn)
          return 0
        }
      },
      require: (name) =>
        ({
          react: {
            useRef(value) {
              const index = cursor++
              return (refs[index] ??= { current: value })
            },
            useEffect(fn) {
              effects.push(fn)
            }
          },
          '@/lib/platform': { isAndroid: () => android }
        })[name]
    }
  )
  return {
    node,
    calls,
    timers,
    listeners,
    setClock(ms) {
      clock = ms
    },
    mount({ present = true, lyricsPage = false } = {}) {
      cursor = 0
      refs = []
      exports.useMobilePlayerGestures({
        player: { current: node },
        present,
        lyricsPage,
        onClose: () => calls.push('close'),
        showLyricsPage: () => calls.push('lyrics'),
        showOverview: () => calls.push('overview')
      })
      const effect = effects.shift()
      effect?.()
    },
    runTimers() {
      while (timers.length) timers.shift()()
    }
  }
}

function pointer(x, y, target = { closest: () => null }) {
  return {
    pointerId: 1,
    pointerType: 'touch',
    isPrimary: true,
    clientX: x,
    clientY: y,
    target
  }
}

const fire = (app, type, event) => app.listeners.get(type)?.(event)

test('dragging down past 120px dismisses the player', () => {
  const app = harness()
  app.mount()
  fire(app, 'pointerdown', pointer(100, 100))
  app.setClock(20)
  fire(app, 'pointermove', pointer(100, 260))
  app.setClock(400)
  fire(app, 'pointerup', pointer(100, 260))
  app.runTimers()
  assert.deepEqual(app.calls, ['close'])
})

test('a short slow drag snaps back without closing', () => {
  const app = harness()
  app.mount()
  fire(app, 'pointerdown', pointer(100, 100))
  app.setClock(20)
  fire(app, 'pointermove', pointer(100, 160))
  app.setClock(900)
  fire(app, 'pointerup', pointer(100, 160))
  app.runTimers()
  assert.deepEqual(app.calls, [])
  assert.equal(app.node.style.transform, '')
})

test('a fast downward flick closes even below the distance threshold', () => {
  const app = harness()
  app.mount()
  fire(app, 'pointerdown', pointer(100, 100))
  app.setClock(10)
  fire(app, 'pointermove', pointer(100, 160))
  app.setClock(40)
  fire(app, 'pointerup', pointer(100, 160))
  app.runTimers()
  assert.deepEqual(app.calls, ['close'])
})

test('upward travel is clamped and never closes the player', () => {
  const app = harness()
  app.mount()
  fire(app, 'pointerdown', pointer(100, 300))
  app.setClock(10)
  fire(app, 'pointermove', pointer(100, 100))
  assert.equal(app.node.style.transform, 'translate3d(0,0px,0)')
  app.setClock(400)
  fire(app, 'pointerup', pointer(100, 100))
  app.runTimers()
  assert.deepEqual(app.calls, [])
})

test('a sideways swipe opens the lyrics from the cover page', () => {
  const app = harness()
  app.mount({ lyricsPage: false })
  fire(app, 'pointerdown', pointer(200, 300))
  app.setClock(20)
  fire(app, 'pointermove', pointer(120, 300))
  app.setClock(120)
  fire(app, 'pointerup', pointer(120, 300))
  assert.deepEqual(app.calls, ['lyrics'])
})

test('a sideways swipe returns to the cover from the lyrics page', () => {
  const app = harness()
  app.mount({ lyricsPage: true })
  fire(app, 'pointerdown', pointer(120, 300))
  app.setClock(20)
  fire(app, 'pointermove', pointer(220, 300))
  app.setClock(120)
  fire(app, 'pointerup', pointer(220, 300))
  assert.deepEqual(app.calls, ['overview'])
})

test('a short sideways nudge does not flip pages', () => {
  const app = harness()
  app.mount()
  fire(app, 'pointerdown', pointer(200, 300))
  app.setClock(20)
  fire(app, 'pointermove', pointer(180, 300))
  app.setClock(400)
  fire(app, 'pointerup', pointer(180, 300))
  assert.deepEqual(app.calls, [])
})

test('controls, timeline and lyric body opt out of the page gesture', () => {
  const app = harness()
  app.mount()
  const inside = {
    closest: (selector) => (selector.includes('.mobile-fullscreen-controls') ? {} : null)
  }
  fire(app, 'pointerdown', pointer(100, 100, inside))
  app.setClock(20)
  fire(app, 'pointermove', pointer(100, 400))
  app.setClock(400)
  fire(app, 'pointerup', pointer(100, 400))
  app.runTimers()
  assert.deepEqual(app.calls, [])
})

test('pointercancel resets the surface without closing', () => {
  const app = harness()
  app.mount()
  fire(app, 'pointerdown', pointer(100, 100))
  app.setClock(10)
  fire(app, 'pointermove', pointer(100, 260))
  fire(app, 'pointercancel', pointer(100, 260))
  app.runTimers()
  assert.deepEqual(app.calls, [])
  assert.equal(app.node.style.transform, '')
})

test('desktop never attaches listeners', () => {
  const app = harness({ android: false })
  app.mount()
  assert.equal(app.listeners.size, 0)
})

test('mouse pointers are ignored', () => {
  const app = harness()
  app.mount()
  fire(app, 'pointerdown', { ...pointer(100, 100), pointerType: 'mouse' })
  fire(app, 'pointermove', pointer(100, 400))
  fire(app, 'pointerup', pointer(100, 400))
  app.runTimers()
  assert.deepEqual(app.calls, [])
})
