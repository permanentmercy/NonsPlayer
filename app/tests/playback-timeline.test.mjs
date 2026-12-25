import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { runInNewContext } from './helpers/diagnostic-vm.mjs'
import ts from 'typescript'

function harness(options = { layout: 'edge', showTimeOnHover: true }) {
  const calls = []
  const secondEnabled = []
  const clockEnabled = []
  const values = []
  const exports = {}
  const cssVars = new Map()
  let clockCallback = null
  let clockState = {
    second: 30,
    durationMs: 180_000,
    status: 'playing'
  }
  let cursor = 0
  const jsx = (type, props) => ({ type, props })
  const modules = {
    'react/jsx-runtime': { jsx, jsxs: jsx },
    react: {
      useEffect() {},
      useRef(initial) {
        const slot = cursor++
        if (!(slot in values)) {
          values[slot] = {
            current:
              slot === 0
                ? {
                    style: {
                      setProperty: (key, val) => cssVars.set(key, val)
                    }
                  }
                : initial
          }
        }
        return values[slot]
      },
      useState(initial) {
        const slot = cursor++
        if (!(slot in values)) values[slot] = initial
        return [
          values[slot],
          (next) => {
            values[slot] = next
          }
        ]
      }
    },
    '@tauri-apps/api/core': { isTauri: () => true },
    '@/features/playback/controls/player-slider': { PlayerSlider: 'slider' },
    '@/features/playback/state/use-playback-clock': {
      usePlaybackSecond: (enabled) => {
        secondEnabled.push(enabled)
        return clockState
      },
      usePlaybackClockEffect: (cb, enabled) => {
        clockEnabled.push(enabled)
        clockCallback = enabled ? cb : null
      }
    },
    '@/lib/player': {
      formatTime: (ms) =>
        `${Math.floor(ms / 60_000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`,
      nativeCall: async (command, args) => {
        calls.push({ command, ...args })
      }
    }
  }
  runInNewContext(
    ts.transpileModule(
      readFileSync(
        new URL('../src/features/playback/controls/playback-timeline.tsx', import.meta.url),
        'utf8'
      ),
      {
        compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX }
      }
    ).outputText,
    {
      exports,
      require: (name) => modules[name] ?? {}
    }
  )
  function render() {
    cursor = 0
    const tree = exports.PlaybackTimeline({
      ...options,
      onError: (error) => {
        throw error
      }
    })
    const children = tree.props.children.filter(Boolean)
    return {
      root: tree.props,
      slider: children.find((child) => child.type === 'slider').props,
      tooltip: children.find((child) => child.props.className?.startsWith('timeline-tooltip'))
        ?.props,
      labels: children
        .filter((child) =>
          ['timeline-elapsed', 'timeline-duration'].includes(child.props.className)
        )
        .map((child) => child.props.children)
    }
  }
  return {
    render,
    calls,
    secondEnabled,
    clockEnabled,
    cssVars,
    setClockState(next) {
      clockState = { ...clockState, ...next }
    },
    emitFrame(positionMs) {
      if (!clockCallback) return
      clockCallback({
        positionMs,
        durationMs: clockState.durationMs,
        ratio: clockState.durationMs > 0 ? positionMs / clockState.durationMs : 0,
        status: clockState.status,
        revision: 1,
        now: 0
      })
    }
  }
}

test('retained inactive timelines stop both 1Hz and 60fps clock subscriptions', () => {
  const options = { layout: 'below', active: true }
  const app = harness(options)
  app.render()
  assert.deepEqual(app.secondEnabled, [true])
  assert.deepEqual(app.clockEnabled, [true])

  options.active = false
  app.render()
  assert.deepEqual(app.secondEnabled, [true, false])
  assert.deepEqual(app.clockEnabled, [true, false])
})

test('timeline commits pointer and keyboard seeks and cancels abandoned drags', () => {
  const app = harness()
  app.render().slider.onValueChange(90000)
  app.render().slider.onValueCommitted(90000)
  assert.equal(app.calls[0].positionMs, 90_000)
  assert.equal(app.cssVars.get('--timeline-position'), '50%')

  app.render().slider.thumbProps.onKeyDown({
    key: 'ArrowRight',
    currentTarget: { value: '94000' },
    preventDefault() {}
  })
  assert.equal(app.calls[1].positionMs, 95_000)

  app.render().slider.onValueChange(99000)
  app.render().slider.onPointerCancel()
  assert.equal(app.render().slider.value, 95000)
  assert.equal(app.calls.length, 2)
})

test('centralized clock updates CSS variable at 60fps without React state churn and disables during drag', () => {
  const app = harness()
  const first = app.render()
  assert.equal(first.root['data-clock-driven'], 'true')
  assert.equal(
    first.root.style,
    undefined,
    'root must not overwrite --timeline-position via React style'
  )
  app.emitFrame(45_000)
  assert.equal(app.cssVars.get('--timeline-position'), '25%')

  // Dragging pauses clock-driven CSS updates and gives control to slider state
  app.render().slider.onValueChange(90_000)
  const dragging = app.render()
  assert.equal(dragging.root['data-clock-driven'], undefined)
  assert.equal(dragging.slider.value, 90_000)
  assert.equal(app.clockEnabled.at(-1), false)
})

test('committed seek holds target position against stale native frames until settled', () => {
  const app = harness()
  app.render().slider.onValueChange(90_000)
  app.render().slider.onValueCommitted(90_000)
  app.render()
  // Stale native frame at 30_000ms arrives before seek completes: must not snap back.
  app.emitFrame(30_000)
  assert.equal(app.cssVars.get('--timeline-position'), '50%')
  // Native seek completes around 90_200ms: clock resumes normal tracking.
  app.emitFrame(90_200)
  assert.equal(app.cssVars.get('--timeline-position'), `${(90_200 / 180_000) * 100}%`)
})
