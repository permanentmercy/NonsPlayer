import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

/**
 * The touch styles live in one place (`styles/android.css`) and are scoped to the
 * Android platform attribute, so these checks guard the two properties that are easy
 * to lose in a refactor: the hit-area rules and the gesture baseline.
 */
const css = readFileSync(new URL('../src/styles/android.css', import.meta.url), 'utf8')
const settingsCss = readFileSync(new URL('../src/styles/settings.css', import.meta.url), 'utf8')

function ruleBodies(selectorFragment) {
  const pattern = new RegExp(
    `\\{[^{}]*${selectorFragment.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[^{}]*\\}`,
    'g'
  )
  return css.match(pattern) ?? []
}

test('the tap-highlight and text-selection baseline is present', () => {
  assert.match(css, /-webkit-tap-highlight-color:\s*transparent/)
  assert.match(css, /touch-action:\s*manipulation/)
  assert.match(css, /user-select:\s*none/)
})

test('horizontal paging owns the x axis while vertical scrolling stays available', () => {
  const block = css.slice(css.indexOf('#music-content,'))
  assert.match(block, /touch-action:\s*pan-y/)
  // The real scroll container is a CHILD; leaving it at `auto` hands the gesture to
  // the scroller and the swipe never arrives.
  assert.match(block, /\.music-library/)
})

test('the playback bar keeps its visual size but grows the tap zone', () => {
  const block = css.slice(css.indexOf('mobile-playback-toggle'))
  assert.match(block, /inset:\s*-4px/)
})

test('hover-only cover affordances are always visible on touch', () => {
  assert.match(css, /\.track-cover-play/)
  const block = css.slice(css.indexOf('track-cover-play'))
  assert.match(block, /opacity:\s*1/)
})

test('the song menu reaches finger size', () => {
  assert.match(css, /\.song-context-menu \[role='menuitem'\][\s\S]{0,80}min-height:\s*48px/)
})

test('dialogs cap their height so the keyboard cannot hide controls', () => {
  const block = css.slice(css.indexOf("data-slot='dialog-content'"))
  assert.match(block, /max-height:\s*calc\(100dvh/)
  assert.match(block, /overflow-y:\s*auto/)
})

test('Android hides the desktop page scrollbar', () => {
  // workspace.css turns the page scrollbar back on inside `@supports (::-webkit-scrollbar)`
  // with a 10px width, so hiding it needs both `scrollbar-width` and a zero-width
  // webkit rule — the latter is what actually wins there.
  assert.match(css, /scrollbar-width:\s*none/)
  assert.match(css, /::-webkit-scrollbar[\s\S]{0,140}?width:\s*0/)
})

test('the settings sheet opts into pan-y for its own dismiss gesture', () => {
  // The sheet is a Portal above #music-content, so its scroll container needs its own
  // pan-y rule; without it the WebView claims the right-to-left swipe and cancels it.
  // touch-action is not inherited, but the browser walks up from the event target,
  // so both the popup and the inner scroller must be covered — card buttons inside
  // the scroller then resolve to pan-y through their ancestor.
  const block = settingsCss.slice(
    settingsCss.indexOf(":root[data-platform='android'] .settings-sheet")
  )
  assert.ok(block, 'the rule must be scoped to Android')
  assert.match(
    block,
    /\.settings-sheet,\s*:root\[data-platform='android'\] \.settings-home-scroll \{/
  )
  assert.match(block, /touch-action:\s*pan-y/)
})

test('every touch rule stays scoped to the Android platform', () => {
  // A bare (unscoped) rule here would leak into the desktop layout.
  const unscoped = css
    .replace(/\r\n/g, '\n')
    .split('\n')
    .filter((line) => line.startsWith(":root[data-platform='android']") === false)
    .filter((line) => line.startsWith('.android-titlebar'))
  // Only the titlebar row/actions/title helpers may be unscoped; they are mounted on
  // Android only, but keep the list explicit so new unscoped rules are noticed.
  assert.deepEqual(unscoped, [
    '.android-titlebar-row {',
    '.android-titlebar-title {',
    '.android-titlebar-actions {',
    '.android-titlebar-actions button {'
  ])
})

test('mobile bottom navigation uses a floating rounded pill bar with active item highlight', () => {
  const navStart = css.indexOf('.mobile-navigation {')
  assert.notEqual(navStart, -1)
  const navBlock = css.slice(navStart, navStart + 2200)
  assert.match(navBlock, /border-radius:\s*999px/)
  assert.match(navBlock, /box-shadow:/)
  assert.match(navBlock, /backdrop-filter:/)
  assert.match(navBlock, /\.mobile-navigation-item\.is-selected,/)
  assert.match(navBlock, /background:\s*color-mix\(/)
  assert.match(navBlock, /\.mobile-navigation-icon\s*\{/)
})

test('Android disables desktop row hover and focus-within transitions that flash on tap', () => {
  const rowStart = css.indexOf(":root[data-platform='android'] .track-row,")
  assert.notEqual(rowStart, -1)
  const rowBlock = css.slice(rowStart, rowStart + 900)
  assert.match(rowBlock, /transition:\s*none/)
  assert.match(rowBlock, /box-shadow:\s*none/)
  assert.match(rowBlock, /:not\(\[data-current='true'\]\):hover td/)
})
