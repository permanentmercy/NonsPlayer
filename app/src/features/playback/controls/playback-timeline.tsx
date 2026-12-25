import { useEffect, useRef, useState, type ReactNode } from 'react'
import { isTauri } from '@tauri-apps/api/core'
import { formatTime, nativeCall } from '@/lib/player'
import {
  usePlaybackClockEffect,
  usePlaybackSecond
} from '@/features/playback/state/use-playback-clock'
import { PlayerSlider } from '@/features/playback/controls/player-slider'

const SEEK_SETTLE_WINDOW_MS = 450

function readNow(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now()
}

export function PlaybackTimeline({
  onError,
  layout = 'below',
  showTimeOnHover = false,
  timeRowContent,
  active = true
}: {
  onError: (error: unknown) => void
  layout?: 'below' | 'inline' | 'edge'
  showTimeOnHover?: boolean
  timeRowContent?: ReactNode
  active?: boolean
}) {
  const clock = usePlaybackSecond(active)
  const rootRef = useRef<HTMLDivElement | null>(null)
  const pendingSeekRef = useRef<{ targetMs: number; expiresAt: number } | null>(null)
  const [drag, setDrag] = useState<number | null>(null)
  const [pendingSeekMs, setPendingSeekMs] = useState<number | null>(null)
  const [hover, setHover] = useState<number | null>(null)
  const [focused, setFocused] = useState(false)
  const durationMs = clock.durationMs
  const position = Math.min(drag ?? pendingSeekMs ?? clock.second * 1000, Math.max(1, durationMs))
  const labelsVisible = layout !== 'edge' && !showTimeOnHover
  const disabled =
    !isTauri() || !durationMs || ['stopped', 'error', 'loading'].includes(clock.status)
  const clockDriven = active && drag === null && !disabled

  const writePositionVar = (pct: number) => {
    const node = rootRef.current
    if (!node) return
    node.style.setProperty('--timeline-position', `${Math.max(0, Math.min(100, pct))}%`)
  }

  // Sync CSS variable when not driven by the 60fps clock (dragging, disabled, or initial paint).
  useEffect(() => {
    if (clockDriven && pendingSeekRef.current === null) return
    writePositionVar((position / Math.max(1, durationMs)) * 100)
  }, [clockDriven, position, durationMs])

  // Drive the filled track and thumb at 60fps via CSS custom property without React re-renders.
  usePlaybackClockEffect((frame) => {
    const pending = pendingSeekRef.current
    if (pending) {
      const settled =
        Math.abs(frame.positionMs - pending.targetMs) <= 1000 || readNow() >= pending.expiresAt
      if (!settled) {
        writePositionVar((pending.targetMs / Math.max(1, frame.durationMs)) * 100)
        return
      }
      pendingSeekRef.current = null
      setPendingSeekMs(null)
    }
    writePositionVar(frame.ratio * 100)
  }, clockDriven)

  function commit(value: number) {
    void nativeCall('player_seek', { positionMs: value }).catch(onError)
    pendingSeekRef.current = {
      targetMs: value,
      expiresAt: readNow() + SEEK_SETTLE_WINDOW_MS
    }
    setPendingSeekMs(value)
    if (durationMs > 0) {
      writePositionVar((value / durationMs) * 100)
    }
    setDrag(null)
  }

  return (
    <div
      ref={rootRef}
      data-clock-driven={clockDriven ? 'true' : undefined}
      className={`playback-timeline playback-timeline-${layout} text-xs tabular-nums text-muted-foreground`}
    >
      {labelsVisible && <span className="timeline-elapsed">{formatTime(position)}</span>}
      <PlayerSlider
        aria-label="播放进度"
        min={0}
        max={Math.max(1, durationMs)}
        step={1}
        value={position}
        aria-valuetext={`${formatTime(position)} / ${formatTime(durationMs)}`}
        disabled={disabled}
        onPointerMove={
          showTimeOnHover
            ? (event) => {
                const rect = event.currentTarget.getBoundingClientRect()
                setHover(
                  Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)) * durationMs
                )
              }
            : undefined
        }
        onPointerLeave={() => setHover(null)}
        onFocus={() => setFocused(true)}
        onValueChange={(value) => setDrag(Number(value))}
        onValueCommitted={(value) => commit(Number(value))}
        onPointerCancel={() => setDrag(null)}
        onBlur={() => {
          setDrag(null)
          setFocused(false)
        }}
        thumbProps={{
          onKeyDown: (event) => {
            const delta =
              event.key === 'ArrowLeft' || event.key === 'ArrowDown'
                ? -1000
                : event.key === 'ArrowRight' || event.key === 'ArrowUp'
                  ? 1000
                  : event.key === 'PageDown'
                    ? -10_000
                    : event.key === 'PageUp'
                      ? 10_000
                      : null
            if (delta === null && event.key !== 'Home' && event.key !== 'End') return
            event.preventDefault()
            const next =
              event.key === 'Home'
                ? 0
                : event.key === 'End'
                  ? durationMs
                  : Math.max(
                      0,
                      Math.min(durationMs, Number(event.currentTarget.value) + (delta ?? 0))
                    )
            commit(next)
          }
        }}
        className="timeline-slider"
      />
      {labelsVisible && (
        <span className="timeline-duration">
          {layout === 'below'
            ? `-${formatTime(Math.max(0, durationMs - position))}`
            : formatTime(durationMs)}
        </span>
      )}
      {layout === 'below' && timeRowContent && (
        <div className="timeline-center">{timeRowContent}</div>
      )}
      {showTimeOnHover && (hover !== null || focused || drag !== null) && (
        <span
          className="timeline-tooltip glass-surface"
          aria-hidden="true"
          style={{
            left: `clamp(80px, ${Math.max(0, Math.min(100, ((drag ?? hover ?? position) / Math.max(1, durationMs)) * 100))}%, calc(100% - 80px))`
          }}
        >
          {formatTime(drag ?? hover ?? position)} / {formatTime(durationMs)}
        </span>
      )}
    </div>
  )
}
