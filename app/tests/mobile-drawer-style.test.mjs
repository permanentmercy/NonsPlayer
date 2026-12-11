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

test('drawer stylesheet defines YouTube-style background scaling on .app-shell and right-rounded sheet', () => {
  const content = readFileSync(new URL('../src/styles/drawer.css', import.meta.url), 'utf8')

  assert.match(content, /\.app-shell/, 'drawer.css must target .app-shell')
  assert.match(content, /translate3d\(/, 'drawer.css must shift .app-shell right with translate3d')
  assert.match(content, /scale\(/, 'drawer.css must scale .app-shell down')
  assert.match(
    content,
    /border-top-right-radius:\s*20px/,
    'drawer.css must give .settings-sheet top-right rounded corner'
  )
  assert.match(
    content,
    /border-bottom-right-radius:\s*20px/,
    'drawer.css must give .settings-sheet bottom-right rounded corner'
  )
  assert.match(content, /--nons-drawer-progress/, 'drawer.css must register --nons-drawer-progress')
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
    /:root\[data-platform='android'\]\[data-drawer-dragging='true'\]\s*\.app-shell[\s\S]*?transition:\s*none\s*!important/,
    'drawer.css must disable transitions on .app-shell, .settings-sheet, and backdrop during drag'
  )
  assert.match(
    content,
    /@layer\s+base\s*\{[\s\S]*?\.settings-sheet\[hidden\]/,
    'drawer.css must reveal [hidden] inside @layer base so it beats Tailwind Preflight'
  )
  assert.match(
    content,
    /\.settings-sheet\[data-closed\]/,
    'drawer.css must target Base UI [data-closed] attribute instead of data-state'
  )
})
