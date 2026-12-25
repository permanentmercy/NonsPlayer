import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import ts from 'typescript'
import { runInNewContext } from './helpers/diagnostic-vm.mjs'

function loadMobileSongSheet() {
  let hookCalls = 0
  let openState = false
  const jsx = (type, props) => ({ type, props })
  const modules = {
    'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'fragment' },
    react: {
      useState: (init) => [openState, (next) => (openState = next)]
    },
    '@base-ui/react/dialog': {
      Dialog: {
        Root: 'Dialog.Root',
        Trigger: 'Dialog.Trigger',
        Portal: 'Dialog.Portal',
        Backdrop: 'Dialog.Backdrop',
        Popup: 'Dialog.Popup'
      }
    },
    '@tauri-apps/api/core': { isTauri: () => true },
    'lucide-react': new Proxy({}, { get: () => 'icon' }),
    '@/features/account/account': {
      useAccount: () => {
        hookCalls++
        return {
          profile: undefined,
          favoriteStatus: () => 'unknown',
          likesRefreshing: false,
          likesStale: false,
          likesError: undefined,
          reloadLikes: () => {},
          pendingLikes: new Set(),
          toggleLike: () => Promise.resolve(),
          canToggleLike: true
        }
      }
    },
    '@/features/downloads/download-provider': {
      useDownloads: () => {
        hookCalls++
        return { start: () => Promise.resolve() }
      }
    },
    '@/features/local/use-local-preferences': {
      useLocalPreferences: () => {
        hookCalls++
        return { options: { artistSeparators: ['/'] } }
      }
    },
    '@/features/music/references': {
      favoriteId: () => undefined,
      favoriteNotificationMeta: () => ({}),
      onlineReference: () => null
    },
    '@/features/workspace/music-navigation': {
      useMusicNavigation: () => {
        hookCalls++
        return { navigate: () => {} }
      }
    },
    '@/lib/player': { nativeCall: () => Promise.resolve() },
    './action-button': { ActionButton: 'ActionButton' },
    './cover': { Cover: 'Cover' },
    './music-links': { TrackArtists: 'TrackArtists' },
    './song-actions': {
      songCopyName: (t) => t.title,
      useSongActions: () => {
        hookCalls++
        return {
          songLink: () => '',
          collectAggregate: () => {},
          details: () => {},
          confirmDeleteLocal: () => {},
          run: () => {},
          copy: () => {}
        }
      }
    },
    './track-identity': { TrackSourceLabel: 'TrackSourceLabel' },
    './track-title': { TrackTitle: 'TrackTitle', trackDisplayTitle: (t) => t.title }
  }
  const exports = {}
  runInNewContext(
    ts.transpileModule(
      readFileSync(
        new URL('../src/components/music/mobile-song-sheet.tsx', import.meta.url),
        'utf8'
      ),
      { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }
    ).outputText,
    { exports, require: (name) => modules[name] ?? {} }
  )
  return {
    ...exports,
    get hookCalls() {
      return hookCalls
    },
    setOpen(v) {
      openState = v
    }
  }
}

const sampleTrack = {
  key: 'song:1',
  title: 'Test Track',
  artist: 'Artist',
  album: 'Album',
  durationMs: 180_000,
  cover: '',
  source: { kind: 'local', path: '/music/a.flac', neteaseId: null }
}

test('MobileSongMenuSheetHost mounts nothing and invokes zero hooks when closed', () => {
  const mod = loadMobileSongSheet()
  const closed = mod.MobileSongMenuSheetHost({ request: null, onClose: () => {} })
  assert.equal(closed, null)
  assert.equal(mod.hookCalls, 0)

  const opened = mod.MobileSongMenuSheetHost({
    request: { track: sampleTrack },
    onClose: () => {}
  })
  assert.equal(opened.type, 'Dialog.Root')
  assert.equal(opened.props.open, true)
})

test('MobileSongMenuSheet defers heavy hook subscriptions until opened', () => {
  const mod = loadMobileSongSheet()
  const closedTree = mod.MobileSongMenuSheet({ track: sampleTrack })
  assert.equal(closedTree.type, 'Dialog.Root')
  assert.equal(mod.hookCalls, 0)
  // Second child is falsy when closed
  assert.equal(Boolean(closedTree.props.children[1]), false)

  mod.setOpen(true)
  const openTree = mod.MobileSongMenuSheet({ track: sampleTrack })
  assert.equal(typeof openTree.props.children[1].type, 'function')
})
