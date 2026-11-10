import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const baseCss = readFileSync(new URL('../src/styles/base.css', import.meta.url), 'utf8')
const workspaceCss = readFileSync(new URL('../src/styles/workspace.css', import.meta.url), 'utf8')
const queueCss = readFileSync(new URL('../src/styles/queue.css', import.meta.url), 'utf8')
const welcomeCss = readFileSync(new URL('../src/styles/welcome.css', import.meta.url), 'utf8')
const privacyCss = readFileSync(
  new URL('../src/features/onboarding/privacy-policy.css', import.meta.url),
  'utf8'
)

test('base.css hides scrollbars globally for desktop root and all elements', () => {
  assert.match(baseCss, /scrollbar-width:\s*none/)
  assert.match(baseCss, /\*::-webkit-scrollbar[\s\S]*?display:\s*none/)
  assert.match(baseCss, /overflow:\s*hidden/)
})

test('workspace.css hides scrollbars across #music-content and music-library', () => {
  assert.match(workspaceCss, /#music-content[\s\S]*?scrollbar-width:\s*none/)
  assert.match(workspaceCss, /#music-content[\s\S]*?::-webkit-scrollbar[\s\S]*?display:\s*none/)
  // Ensure the old 10px scrollbar rule is eliminated
  assert.doesNotMatch(workspaceCss, /width:\s*10px/)
  assert.doesNotMatch(workspaceCss, /scrollbar-width:\s*thin/)
})

test('queue and onboarding dialogs hide scrollbars cleanly', () => {
  assert.match(queueCss, /\.queue-card-scroll[\s\S]*?scrollbar-width:\s*none/)
  assert.match(welcomeCss, /\.welcome-step-content[\s\S]*?scrollbar-width:\s*none/)
  assert.match(privacyCss, /\.welcome-privacy-document[\s\S]*?scrollbar-width:\s*none/)
})
