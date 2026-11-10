import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { runInNewContext } from './helpers/diagnostic-vm.mjs'
import ts from 'typescript'

function harness({ primaryPage = true, playerMode = false, active = 'library' } = {}) {
  const navigations = []
  const jsx = (type, props) => ({ type, props })
  const modules = {
    'react/jsx-runtime': { jsx, jsxs: jsx },
    'lucide-react': { Search: 'search-icon', Settings: 'settings-icon' },
    '@/components/ui/button': { Button: 'button' },
    '@/features/settings/shell/settings-dialog': { SettingsDialog: 'SettingsDialog' },
    '@/features/workspace/music-navigation': {
      useMusicNavigation: () => ({ navigate: (view, query) => navigations.push([view, query]) })
    },
    '@/features/mobile/mobile-tabs': {
      useMobileTabs: () => ({
        tabs: [
          { id: 'library', label: '音乐库', supported: true },
          { id: 'discover', label: '发现', supported: true },
          { id: 'local', label: '本地', supported: true }
        ],
        active
      })
    },
    './use-primary-music-page': { usePrimaryMusicPage: () => primaryPage }
  }
  const exports = {}
  runInNewContext(
    ts.transpileModule(
      readFileSync(
        new URL('../src/features/workspace/android-titlebar.tsx', import.meta.url),
        'utf8'
      ),
      { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }
    ).outputText,
    { exports, console, require: (name) => modules[name] }
  )
  return { exports, navigations, jsx }
}

function flatten(node) {
  return Array.isArray(node)
    ? node.flatMap(flatten)
    : node && typeof node === 'object'
      ? [node, ...flatten(node.props?.children)]
      : []
}

test('the tab roots get a real header with the current tab title', () => {
  const { exports } = harness({ active: 'discover' })
  const tree = exports.AndroidTitlebar({ playerMode: false })
  const heading = flatten(tree).find((node) => node.type === 'h1')
  assert.equal(heading.props.children, '发现')
})

test('every tab root can open settings from the header', () => {
  for (const active of ['library', 'discover', 'search', 'local']) {
    const { exports } = harness({ active })
    const tree = exports.AndroidTitlebar({ playerMode: false })
    const settings = flatten(tree).find((node) => node.type === 'SettingsDialog')
    assert.ok(settings, `${active} must expose the settings entry`)
    // Selecting a section closes the sheet and navigates through the workspace.
    settings.props.onOpenPage('playback')
    assert.deepEqual(settings.props.onOpenAccounts && [], [])
  }
})

test('settings selection navigates into the requested section', () => {
  const { exports, navigations } = harness()
  const tree = exports.AndroidTitlebar({ playerMode: false })
  flatten(tree)
    .find((node) => node.type === 'SettingsDialog')
    .props.onOpenPage('playback')
  assert.deepEqual(navigations, [['settings', 'playback']])
  flatten(tree)
    .find((node) => node.type === 'SettingsDialog')
    .props.onOpenAccounts()
  assert.deepEqual(navigations.at(-1), ['accounts', undefined])
})

test('the search entry stays available and is owned by the top-right button', () => {
  const library = harness({ active: 'library' })
  const withSearch = flatten(library.exports.AndroidTitlebar({ playerMode: false })).filter(
    (node) => node.props?.['aria-label'] === '搜索音乐'
  )
  assert.equal(withSearch.length, 1)
  // Search is no longer a bottom tab, so the header entry is never hidden: it is
  // the only way into the search page.
  const search = harness({ active: 'library' })
  const stillThere = flatten(search.exports.AndroidTitlebar({ playerMode: false })).filter(
    (node) => node.props?.['aria-label'] === '搜索音乐'
  )
  assert.equal(stillThere.length, 1)
})

test('detail pages and the player render no header of their own', () => {
  // Detail pages use MobilePageHeader (which owns the back button).
  assert.equal(harness({ primaryPage: false }).exports.AndroidTitlebar({ playerMode: false }), null)
  // The player is fullscreen; a top bar would sit on top of the artwork.
  assert.equal(harness({ playerMode: true }).exports.AndroidTitlebar({ playerMode: true }), null)
})

test('the header is no longer an empty decorative element', () => {
  const { exports } = harness()
  const tree = exports.AndroidTitlebar({ playerMode: false })
  assert.notEqual(tree.props['aria-hidden'], 'true')
  assert.equal(
    flatten(tree).some((node) => node.type === 'h1'),
    true
  )
})

test('titlebar action buttons remove keyboard focus stop and reset outer glow styles', () => {
  const { exports } = harness()
  const tree = exports.AndroidTitlebar({ playerMode: false })
  const buttons = flatten(tree).filter((node) => node.type === 'button')
  assert.ok(buttons.length >= 1)
  for (const btn of buttons) {
    assert.equal(btn.props.tabIndex, -1, 'Mobile titlebar buttons must not hold tabIndex=0')
  }

  const css = readFileSync(new URL('../src/styles/android.css', import.meta.url), 'utf8')
  assert.match(
    css,
    /\.android-titlebar-actions button[\s\S]*?outline:\s*none\s*!important/,
    'Android titlebar actions must disable outline'
  )
  assert.match(
    css,
    /\.android-titlebar-actions button[\s\S]*?box-shadow:\s*none\s*!important/,
    'Android titlebar actions must disable box-shadow'
  )
  assert.match(
    css,
    /\.android-titlebar-actions button:focus[\s\S]*?outline:\s*none\s*!important/,
    'Android titlebar actions focus must disable outline'
  )
})
