import './mobile-fullscreen-player.css'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Captions, ChevronDown, Clapperboard, MessageSquareText } from 'lucide-react'
import { ActionButton } from '@/components/music/action-button'
import { Cover } from '@/components/music/cover'
import { Spinner } from '@/components/ui/spinner'
import { TrackArtists } from '@/components/music/music-links'
import { useMobileLyricsPage } from '@/features/lyrics/use-mobile-lyrics-page'
import { useMobilePlayerGestures } from './use-mobile-player-gestures'
import type { Track } from '@/lib/player'
import { CurrentTrackLike } from '../now-playing/current-track-like'
import { QualitySelect } from '../now-playing/music-options'
import { NowPlayingMenu } from '../now-playing/now-playing-menu'
import { PlaybackTimeline } from '../controls/playback-timeline'
import { PlaybackTransport } from '../controls/playback-transport'

export function MobileFullscreenPlayer({
  track,
  present,
  loading,
  onRefresh,
  onClose,
  onError,
  renderLyrics,
  lyricControls,
  background,
  mvActive = false,
  mvOpen = false,
  mvLinked = false,
  mvBusy = false,
  onMvMenuOpen,
  onUnlinkMv,
  onToggleMv,
  onCloseMvPanel,
  mvStage,
  mvPanel,
  mvAlignment,
  showMvLyrics = true,
  onToggleMvLyrics,
  mvLyricCard
}: {
  track?: Track
  present: boolean
  loading: boolean
  onRefresh: () => void
  onClose: () => void
  onError: (cause: unknown) => void
  renderLyrics: (active: boolean) => ReactNode
  lyricControls: ReactNode
  background: ReactNode
  mvActive?: boolean
  mvOpen?: boolean
  mvLinked?: boolean
  mvBusy?: boolean
  onMvMenuOpen?: () => void
  onUnlinkMv?: () => void
  onToggleMv?: () => void
  onCloseMvPanel?: () => void
  mvStage?: ReactNode
  mvPanel?: ReactNode
  mvAlignment?: ReactNode
  showMvLyrics?: boolean
  onToggleMvLyrics?: () => void
  mvLyricCard?: ReactNode
}) {
  const { lyricsPage, showLyricsPage, showOverview } = useMobileLyricsPage(present)
  const [lyricsVisited, setLyricsVisited] = useState(false)
  const player = useRef<HTMLDivElement | null>(null)
  const mvMode = mvActive || mvOpen

  // Swipe down anywhere on the artwork dismisses the player; swiping sideways flips
  // between the cover and the lyrics, matching the two-page layout.
  useMobilePlayerGestures({
    player,
    present,
    lyricsPage,
    onClose,
    showLyricsPage: () => {
      setLyricsVisited(true)
      showLyricsPage()
    },
    showOverview
  })

  useEffect(() => {
    if (!present || typeof window === 'undefined') return
    if (!mvOpen && !mvActive) return
    const onAndroidBack = (event: Event) => {
      if (mvOpen && onCloseMvPanel) {
        event.preventDefault()
        onCloseMvPanel()
      } else if (mvActive && onToggleMv) {
        event.preventDefault()
        onToggleMv()
      }
    }
    window.addEventListener('nons-android-back', onAndroidBack)
    return () => window.removeEventListener('nons-android-back', onAndroidBack)
  }, [present, mvOpen, mvActive, onCloseMvPanel, onToggleMv])

  const mvControls =
    mvActive || onToggleMv ? (
      <>
        {mvActive && mvAlignment}
        {mvActive && (
          <ActionButton
            variant="ghost"
            size="icon"
            className="mobile-mv-button"
            aria-label={showMvLyrics ? '隐藏 MV 歌词卡片' : '显示 MV 歌词卡片'}
            aria-pressed={showMvLyrics}
            title={showMvLyrics ? '隐藏 MV 歌词卡片' : '显示 MV 歌词卡片'}
            onClick={onToggleMvLyrics}
          >
            <MessageSquareText aria-hidden="true" />
          </ActionButton>
        )}
        {onToggleMv && (
          <ActionButton
            variant="ghost"
            size="icon"
            className="mobile-mv-button"
            aria-label={mvBusy ? '正在读取本地 MV' : mvMode ? '返回歌词' : '打开本地 MV'}
            aria-pressed={mvMode}
            title={
              mvBusy ? '正在读取本地 MV…' : mvMode ? '返回歌词' : '打开本地 MV；未关联时进入选择页'
            }
            disabled={!track || mvBusy}
            onClick={onToggleMv}
          >
            {mvBusy ? (
              <Spinner />
            ) : mvMode ? (
              <Captions aria-hidden="true" />
            ) : (
              <Clapperboard aria-hidden="true" />
            )}
          </ActionButton>
        )}
      </>
    ) : null

  const trackActions = (
    <>
      <CurrentTrackLike track={track} onError={onError} />
      <NowPlayingMenu
        track={track}
        loading={loading}
        onRefresh={onRefresh}
        showLike={false}
        mvLinked={mvLinked}
        mvBusy={mvBusy}
        onMvMenuOpen={onMvMenuOpen}
        onUnlinkMv={onUnlinkMv}
      />
    </>
  )
  return (
    <div
      ref={player}
      className="mobile-fullscreen-player"
      data-mobile-view={lyricsPage ? 'lyrics' : 'overview'}
      data-mv-active={mvActive ? 'true' : undefined}
      data-mv-open={mvOpen ? 'true' : undefined}
    >
      {mvActive && mvStage ? mvStage : background}
      <div className="mobile-fullscreen-header-slot">
        {lyricsPage ? (
          <header className="mobile-fullscreen-header">
            <ActionButton variant="ghost" size="icon-lg" aria-label="返回音乐" onClick={onClose}>
              <ChevronDown aria-hidden="true" />
            </ActionButton>
            <Cover
              cover={track?.cover}
              size="small"
              loading="eager"
              className="mobile-header-cover"
            />
            <div className="mobile-header-identity">
              <h1 className="truncate font-semibold">{track?.title ?? '让音乐开始'}</h1>
              <p className="truncate text-sm text-muted-foreground">
                {track?.artist ?? '选择一首喜欢的音乐'}
              </p>
            </div>
            {mvControls}
            {trackActions}
          </header>
        ) : (
          <>
            <ActionButton
              variant="ghost"
              size="icon-lg"
              className="mobile-cover-dismiss"
              aria-label="返回音乐"
              onClick={onClose}
            >
              <ChevronDown aria-hidden="true" />
            </ActionButton>
            {mvControls && <div className="mobile-cover-top-actions">{mvControls}</div>}
          </>
        )}
      </div>
      <div className="mobile-fullscreen-content">
        <div className="mobile-fullscreen-stage">
          <div className="mobile-fullscreen-artwork" aria-hidden="true">
            <Cover
              cover={track?.cover}
              size="original"
              loading="eager"
              className="mobile-fullscreen-cover rounded-xl shadow-2xl"
            />
          </div>

          {lyricsVisited && (
            <div
              className="mobile-fullscreen-lyrics now-playing-lyrics"
              data-active={lyricsPage}
              aria-hidden={!lyricsPage}
              inert={!lyricsPage}
              role="button"
              tabIndex={lyricsPage ? 0 : -1}
              aria-label="返回封面与播放控制"
              onClick={(event) => {
                // Lyrics lines own their own taps (they seek); only the empty area goes back.
                if ((event.target as Element | null)?.closest?.('.lyric-renderer')) return
                showOverview()
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault()
                  showOverview()
                }
              }}
            >
              {renderLyrics(lyricsPage && present)}
            </div>
          )}
          {!lyricsPage && !mvActive && !mvOpen && (
            <button
              type="button"
              className="mobile-fullscreen-open-lyrics"
              aria-label="查看歌词"
              disabled={!track}
              onClick={() => {
                setLyricsVisited(true)
                showLyricsPage()
              }}
            />
          )}
          {mvActive && mvLyricCard && <div className="mobile-mv-lyric-slot">{mvLyricCard}</div>}
          {mvOpen && mvPanel && (
            <div className="mobile-mv-panel-overlay" data-swipe-ignore>
              {mvPanel}
            </div>
          )}
        </div>
        <div className="mobile-fullscreen-bottom">
          <div
            className="mobile-cover-identity"
            data-active={!lyricsPage}
            aria-hidden={lyricsPage}
            inert={lyricsPage}
          >
            <div className="min-w-0 flex-1">
              <h1 className="truncate text-xl font-semibold tracking-tight">
                {track?.title ?? '让音乐开始'}
              </h1>
              <p className="mt-1 truncate text-muted-foreground">
                {track ? <TrackArtists track={track} /> : '选择一首喜欢的音乐'}
              </p>
            </div>
            <div className="mobile-cover-actions">{trackActions}</div>
          </div>
          <div className="mobile-fullscreen-controls now-playing-controls">
            <div className="mobile-timeline-slot">
              {lyricsPage && !mvActive && (
                <div className="mobile-lyric-controls">{lyricControls}</div>
              )}
              <PlaybackTimeline
                active={present}
                layout="below"
                onError={onError}
                timeRowContent={<QualitySelect />}
              />
            </div>
            <PlaybackTransport withModes onError={onError} />
          </div>
        </div>
      </div>
    </div>
  )
}
