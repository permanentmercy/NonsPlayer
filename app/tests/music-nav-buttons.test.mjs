import { sourceCapabilities } from './helpers/source-capabilities.mjs'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from './helpers/diagnostic-vm.mjs'
import { test } from 'node:test'
import ts from 'typescript'

function harness({ statuses = [], current, page = { view: 'library' }, mobile = false } = {}) {
  const navigated = []
  const jsx = (type, props) => ({ type, props })
  const modules = {
    'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'fragment' },
    'lucide-react': {
      Compass: 'compass',
      HardDrive: 'hard-drive',
      Library: 'library',
      Search: 'search'
    },
    '@/components/ui/button': { Button: 'button' },
    cn: { cn: (...values) => values.filter(Boolean).join(' ') },
    '@/features/music/source-capabilities': sourceCapabilities,
    '@/features/music/resource-providers': {
      useResourceProviders: () => ({ providers: [] })
    },
    '@/features/music/use-music-sources': {
      useMusicSources: () => ({ statuses, preferences: { current } })
    },
    '@/features/mobile/tab-root-slot': { preloadTabRoot: () => {} },
    './music-navigation': {
      useMusicNavigation: () => ({ page, navigate: (view) => navigated.push(view) })
    }
  }
  const exports = {}
  runInNewContext(
    ts.transpileModule(
      readFileSync(
        new URL('../src/features/workspace/music-nav-buttons.tsx', import.meta.url),
        'utf8'
      ),
      { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }
    ).outputText,
    { exports, require: (name) => modules[name] }
  )
  return { buttons: exports.MusicNavButtons({ mobile }), navigated }
}

const source = (capabilities) => ({
  descriptor: { source: 'netease', capabilities },
  enabled: true
})

test('hides pages the active adapter does not support and always keeps library and local available', () => {
  const { buttons } = harness({ statuses: [source(['userLibrary'])], current: 'netease' })
  assert.deepEqual([...buttons.map((button) => button.props.children)], ['音乐库', '媒体库'])
  const withDiscover = harness({
    statuses: [source(['userLibrary', 'recommendations'])],
    current: 'netease'
  })
  assert.deepEqual(
    [...withDiscover.buttons.map((button) => button.props.children)],
    ['音乐库', '发现', '媒体库']
  )
})

test('highlights the navigation entry that owns the current page', () => {
  const selected = (view, capabilities = []) => {
    const { buttons } = harness({
      statuses: [source(capabilities)],
      current: 'netease',
      page: { view }
    })
    return buttons
      .filter((button) => button.props['aria-current'] === 'page')
      .map((button) => button.props.children)
      .join(',')
  }
  assert.equal(selected('library'), '音乐库')
  assert.equal(selected('collection'), '音乐库')
  assert.equal(selected('streaming-playlist'), '音乐库')
  assert.equal(selected('accounts'), '音乐库')
  assert.equal(selected('search', ['recommendations']), '发现')
  assert.equal(selected('local-album'), '媒体库')
  assert.equal(selected('aggregate-playlist'), '音乐库')
  assert.equal(selected('settings'), '')
})

test('navigates to the matching music view', () => {
  const { buttons, navigated } = harness({
    statuses: [source(['userLibrary', 'recommendations'])],
    current: 'netease'
  })
  buttons.forEach((button) => button.props.onClick())
  assert.deepEqual([...navigated], ['library', 'discover', 'local'])
})
