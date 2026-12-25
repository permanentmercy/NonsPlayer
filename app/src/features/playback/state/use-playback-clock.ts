import { useEffect, useRef, useState } from 'react'
import { getProgress, subscribeProgress } from '@/lib/player'
import { useSurfaceActive } from '@/motion'
import {
  createPlaybackClock,
  type PlaybackClockFrame,
  type PlaybackClockListener
} from './playback-clock'

const playbackClock = createPlaybackClock({
  getProgress,
  subscribeProgress
})

export type { PlaybackClockFrame, PlaybackClockListener }

export const subscribePlaybackClock = playbackClock.subscribe

/**
 * Subscribe to the centralized 60fps playback clock without triggering React re-renders.
 * Automatically pauses when the enclosing SurfaceActivityProvider is inactive.
 */
export function usePlaybackClockEffect(onFrame: PlaybackClockListener, enabled = true) {
  const surfaceActive = useSurfaceActive()
  const active = enabled && surfaceActive
  const callbackRef = useRef(onFrame)
  callbackRef.current = onFrame
  useEffect(() => {
    if (!active) return
    return playbackClock.subscribe((frame) => callbackRef.current(frame))
  }, [active])
}

/**
 * Low-frequency (1Hz) React playback clock for elapsed/remaining time labels.
 * Re-renders only when the whole second, duration, or playback status changes.
 */
export function usePlaybackSecond(enabled = true) {
  const surfaceActive = useSurfaceActive()
  const active = enabled && surfaceActive
  const readCurrent = () => {
    const frame = playbackClock.getSnapshot()
    return {
      second: Math.floor(Math.max(0, frame.positionMs) / 1000),
      durationMs: frame.durationMs,
      status: frame.status
    }
  }
  const [state, setState] = useState(readCurrent)
  const wasActiveRef = useRef(active)
  const justActivated = active && !wasActiveRef.current
  wasActiveRef.current = active
  const current = justActivated ? readCurrent() : state
  useEffect(() => {
    if (!active) return
    return playbackClock.subscribe((frame) => {
      const second = Math.floor(Math.max(0, frame.positionMs) / 1000)
      setState((previous) =>
        previous.second === second &&
        previous.durationMs === frame.durationMs &&
        previous.status === frame.status
          ? previous
          : { second, durationMs: frame.durationMs, status: frame.status }
      )
    })
  }, [active])
  return current
}
