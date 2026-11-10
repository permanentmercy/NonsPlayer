import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { test } from 'node:test'

test('drawer stylesheet exists and is imported in globals.css', () => {
  const drawerCssPath = new URL('../src/styles/drawer.css', import.meta.url)
  assert.ok(existsSync(drawerCssPath), 'drawer.css must exist')

  const globalsCss = readFileSync(new URL('../src/styles/globals.css', import.meta.url), 'utf8')
  assert.match(
    globalsCss,
    /@import\s+['"]\.\/drawer\.css['"];/,
    'globals.css must import drawer.css'
  )
})

test('drawer stylesheet defines YouTube-style background indent on .app-shell', () => {
  const content = readFileSync(new URL('../src/styles/drawer.css', import.meta.url), 'utf8')

  assert.match(content, /\.app-shell/, 'drawer.css must target .app-shell')
  assert.match(content, /--nons-drawer-progress/, 'drawer.css must use --nons-drawer-progress')
  assert.match(
    content,
    /data-drawer-active/,
    'drawer.css must scope active state with [data-drawer-active]'
  )
  assert.match(
    content,
    /data-drawer-dragging/,
    'drawer.css must disable transitions during drag with [data-drawer-dragging]'
  )
  assert.match(
    content,
    /\.settings-sheet[\s\S]*?transition:\s*none\s*!important/,
    'drawer.css must disable transitions on .settings-sheet during drag'
  )
  assert.match(content, /scale\(/, 'drawer.css must scale background content down')
  assert.match(content, /translateX\(/, 'drawer.css must shift background content right')
})
