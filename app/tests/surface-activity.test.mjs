import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import ts from 'typescript'
import { runInNewContext } from './helpers/diagnostic-vm.mjs'

function loadSurfaceActivity(initialContextValue = true) {
  let contextValue = initialContextValue
  const effects = []
  const jsx = (type, props) => ({ type, props })
  const exports = {}
  runInNewContext(
    ts.transpileModule(
      readFileSync(
        new URL('../src/motion/activity/surface-activity.tsx', import.meta.url),
        'utf8'
      ),
      { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }
    ).outputText,
    {
      exports,
      require: (name) => {
        if (name === 'react') {
          return {
            createContext: (def) => ({
              Provider: 'SurfaceActivityContext.Provider',
              _default: def
            }),
            useContext: () => contextValue,
            useState: (init) => [typeof init === 'function' ? init() : init, () => {}],
            useEffect: (fn) => effects.push(fn)
          }
        }
        if (name === 'react/jsx-runtime') return { jsx, jsxs: jsx }
        return {}
      }
    }
  )
  return {
    ...exports,
    setParentActive(v) {
      contextValue = v
    }
  }
}

test('SurfaceActivityProvider intersects parent activity with local active prop', () => {
  const mod = loadSurfaceActivity(true)

  const a = mod.SurfaceActivityProvider({ active: true, children: 'child' })
  assert.equal(a.props.value, true)

  const b = mod.SurfaceActivityProvider({ active: false, children: 'child' })
  assert.equal(b.props.value, false)

  mod.setParentActive(false)
  const c = mod.SurfaceActivityProvider({ active: true, children: 'child' })
  assert.equal(c.props.value, false)
})
