import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from './helpers/diagnostic-vm.mjs'
import { test } from 'node:test'
import ts from 'typescript'

function harness() {
  let lyricsPage = false
  let rendered = 0
  let visited = false
  let closed = 0
  const details = []
  const jsx = (type, props) => ({ type, props })
  const modules = {
    react: {
      useState: () => [
        visited,
        (next) => {
          visited = next
        }
      ],
      useRef: (value) => ({ current: value }),
      useEffect() {}
    },
    './use-mobile-player-gestures': { useMobilePlayerGestures() {} },
    'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'fragment' },
    '@tauri-apps/api/core': { isTauri: () => true },
    'lucide-react': {
      Captions: 'captions',
      ChevronDown: 'chevron-down',
      Clapperboard: 'clapperboard',
      MessageSquareText: 'message-square-text'
    },
    '@/components/ui/spinner': { Spinner: 'spinner' },
    '@/components/music/action-button': { ActionButton: 'button' },
    '@/components/music/cover': { Cover: 'cover' },
    '@/components/music/music-links': { TrackArtists: 'artists' },
    '@/components/music/song-actions': {
      useSongActions: () => ({ details: (track) => details.push(track) })
    },
    '@/features/lyrics/use-mobile-lyrics-page': {
      useMobileLyricsPage: () => ({
        lyricsPage,
        showLyricsPage: () => {
          lyricsPage = true
        },
        showOverview: () => {
          lyricsPage = false
        }
      })
    },
    '@/lib/player': { usePlayer: () => ({ repeatMode: 'off', shuffle: false }) },
    '../now-playing/current-track-like': { CurrentTrackLike: 'like' },
    '../now-playing/music-options': { QualitySelect: 'quality' },
    '../now-playing/now-playing-menu': { NowPlayingMenu: 'menu' },
    '../controls/playback-timeline': { PlaybackTimeline: 'timeline' },
    '../controls/playback-transport': { PlaybackTransport: 'transport' }
  }
  const exports = {}
  runInNewContext(
    ts.transpileModule(
      readFileSync(
        new URL('../src/features/playback/mobile/mobile-fullscreen-player.tsx', import.meta.url),
        'utf8'
      ),
      {
        compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX }
      }
    ).outputText,
    { exports, require: (name) => modules[name] ?? {} }
  )
  const track = { key: 'test', title: '测试歌曲', artist: '测试歌手', cover: 'cover.jpg' }
  return {
    details,
    track,
    get closed() {
      return closed
    },
    get rendered() {
      return rendered
    },
    render: (extra = {}) =>
      exports.MobileFullscreenPlayer({
        track,
        present: true,
        loading: false,
        onError() {},
        onQueue() {},
        onRefresh() {},
        onClose() {
          closed++
        },
        renderLyrics() {
          rendered++
          return 'lyrics'
        },
        ...extra
      })
  }
}

function find(node, predicate) {
  if (!node || typeof node !== 'object') return
  if (predicate(node)) return node
  for (const child of [node.props?.children, node.props?.leadingControl].flat()) {
    const found = find(child, predicate)
    if (found) return found
  }
}

test('cover and lyrics switch through the upper area while controls remain and the retained lyrics become hidden', () => {
  const app = harness()
  let tree = app.render()
  assert.equal(app.rendered, 0)
  find(tree, (node) => node.props?.['aria-label'] === '查看歌词').props.onClick()
  tree = app.render()
  assert.equal(tree.props['data-mobile-view'], 'lyrics')
  assert.equal(app.rendered, 1)
  assert.ok(find(tree, (node) => node.type === 'transport'))
  assert.equal(find(tree, (node) => node.type === 'timeline').props.timeRowContent.type, 'quality')
  // Only empty areas go back now; a click that lands on the lyric renderer must not be
  // swallowed, because tapping a lyric line seeks instead.
  const lyricsLayer = find(tree, (node) => node.props?.['aria-label'] === '返回封面与播放控制')
  lyricsLayer.props.onClick({ target: { closest: () => ({}) } })
  // A lyric tap leaves the page unchanged: render again and the view is still lyrics.
  assert.equal(app.render().props['data-mobile-view'], 'lyrics', 'a lyric tap stays on the page')
  find(tree, (node) => node.props?.['aria-label'] === '返回封面与播放控制').props.onClick({
    target: { closest: () => null }
  })
  const overview = app.render()
  assert.equal(
    find(overview, (node) => node.props?.['aria-label'] === '返回封面与播放控制').props[
      'data-active'
    ],
    false
  )
  assert.equal(app.rendered, 3)
})

test('cover retains the shared favorite and menu without dedicated info or queue buttons', () => {
  const app = harness()
  const tree = app.render()
  assert.equal(
    find(tree, (node) => node.props?.['aria-label'] === '查看歌曲信息'),
    undefined
  )
  assert.equal(find(tree, (node) => node.type === 'transport').props.onQueue, undefined)
  assert.ok(find(tree, (node) => node.type === 'like'))
  assert.equal(find(tree, (node) => node.type === 'menu').props.showLike, false)
})

test('full song header appears only for lyrics and cover identity stays above the shared single-row transport', () => {
  const app = harness()
  const cover = app.render()
  assert.equal(
    find(cover, (node) => node.type === 'header'),
    undefined
  )
  assert.ok(find(cover, (node) => node.props?.className === 'mobile-cover-identity'))
  assert.equal(find(cover, (node) => node.type === 'transport').props.withModes, true)
  find(cover, (node) => node.props?.['aria-label'] === '查看歌词').props.onClick()
  assert.ok(find(app.render(), (node) => node.type === 'header'))
})

test('lyrics header down arrow closes the fullscreen player instead of switching back to the cover', () => {
  const app = harness()
  find(app.render(), (node) => node.props?.['aria-label'] === '查看歌词').props.onClick()
  find(app.render(), (node) => node.props?.['aria-label'] === '返回音乐').props.onClick()
  assert.equal(app.closed, 1)
  assert.equal(app.render().props['data-mobile-view'], 'lyrics')
})

test('mobile fullscreen player exposes MV toggle, panel overlay, video stage and unlink action', () => {
  const app = harness()
  let toggled = 0
  let unlinked = 0
  const stageNode = { type: 'mv-stage-node', props: {} }
  const panelNode = { type: 'mv-panel-node', props: {} }
  const lyricCardNode = { type: 'mv-lyric-card-node', props: {} }
  const alignmentNode = { type: 'mv-alignment-node', props: {} }

  const idleTree = app.render({
    onToggleMv: () => {
      toggled++
    },
    mvLinked: true,
    onUnlinkMv: () => {
      unlinked++
    }
  })
  const toggleBtn = find(idleTree, (node) => node.props?.['aria-label'] === '打开本地 MV')
  assert.ok(toggleBtn, 'must render MV toggle button on mobile')
  toggleBtn.props.onClick()
  assert.equal(toggled, 1)
  const menu = find(idleTree, (node) => node.type === 'menu')
  assert.equal(menu.props.mvLinked, true)
  menu.props.onUnlinkMv()
  assert.equal(unlinked, 1)

  const selectTree = app.render({
    onToggleMv: () => {},
    mvOpen: true,
    mvPanel: panelNode
  })
  assert.equal(selectTree.props['data-mv-open'], 'true')
  const overlay = find(selectTree, (node) => node.props?.className === 'mobile-mv-panel-overlay')
  assert.ok(overlay)
  assert.equal(overlay.props['data-swipe-ignore'], true)

  const activeTree = app.render({
    onToggleMv: () => {},
    mvActive: true,
    mvStage: stageNode,
    mvLyricCard: lyricCardNode,
    mvAlignment: alignmentNode,
    showMvLyrics: true,
    onToggleMvLyrics: () => {}
  })
  assert.equal(activeTree.props['data-mv-active'], 'true')
  assert.ok(find(activeTree, (node) => node.type === 'mv-stage-node'))
  assert.ok(find(activeTree, (node) => node.type === 'mv-lyric-card-node'))
  assert.ok(find(activeTree, (node) => node.type === 'mv-alignment-node'))
  assert.ok(find(activeTree, (node) => node.props?.['aria-label'] === '返回歌词'))
})
