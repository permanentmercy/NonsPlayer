import type { PlaybackStatus, Progress } from '@/lib/player'

export interface PlaybackClockFrame {
  positionMs: number
  durationMs: number
  ratio: number
  status: PlaybackStatus
  revision: number
  now: number
}

export type PlaybackClockListener = (frame: PlaybackClockFrame) => void

export interface PlaybackClockDeps {
  getProgress: () => Progress
  subscribeProgress: (listener: () => void) => () => void
  now?: () => number
  requestFrame?: (cb: (now: number) => void) => number
  cancelFrame?: (id: number) => void
  isDocumentHidden?: () => boolean
}

const EXTRAPOLATION_WINDOW_MS = 500

export function computeClockFrame(progress: Progress, now: number): PlaybackClockFrame {
  const advance =
    progress.status === 'playing'
      ? Math.min(EXTRAPOLATION_WINDOW_MS, Math.max(0, now - progress.receivedAt))
      : 0
  const positionMs = Math.round(
    Math.min(progress.durationMs || Number.MAX_SAFE_INTEGER, progress.positionMs + advance)
  )
  const ratio =
    progress.durationMs > 0 ? Math.max(0, Math.min(1, positionMs / progress.durationMs)) : 0
  return {
    positionMs,
    durationMs: progress.durationMs,
    ratio,
    status: progress.status,
    revision: progress.revision,
    now
  }
}

/**
 * Centralized imperative playback clock.
 * Runs at most ONE `requestAnimationFrame` loop across the entire app,
 * only while there is at least one active subscriber AND playback is within
 * the bounded 500ms native extrapolation window.
 */
export function createPlaybackClock(deps: PlaybackClockDeps) {
  const getNow = deps.now ?? (() => performance.now())
  const requestFrame =
    deps.requestFrame ?? ((cb: (now: number) => void) => window.requestAnimationFrame(cb))
  const cancelFrame = deps.cancelFrame ?? ((id: number) => window.cancelAnimationFrame(id))
  const isDocumentHidden =
    deps.isDocumentHidden ??
    (() => typeof document !== 'undefined' && document.visibilityState === 'hidden')

  const listeners = new Set<PlaybackClockListener>()
  let frameId: number | null = null
  let unsubProgress: (() => void) | null = null

  function stopLoop() {
    if (frameId !== null) {
      cancelFrame(frameId)
      frameId = null
    }
  }

  function broadcast(now: number) {
    const progress = deps.getProgress()
    const frame = computeClockFrame(progress, now)
    listeners.forEach((listener) => listener(frame))
    return { progress, frame }
  }

  function tick(now: number) {
    frameId = null
    if (listeners.size === 0 || isDocumentHidden()) return
    const { progress } = broadcast(now)
    if (progress.status === 'playing' && now - progress.receivedAt < EXTRAPOLATION_WINDOW_MS) {
      frameId = requestFrame(tick)
    }
  }

  function scheduleIfPlaying() {
    if (listeners.size === 0 || isDocumentHidden()) {
      stopLoop()
      return
    }
    const progress = deps.getProgress()
    const now = getNow()
    if (
      frameId === null &&
      progress.status === 'playing' &&
      now - progress.receivedAt < EXTRAPOLATION_WINDOW_MS
    ) {
      frameId = requestFrame(tick)
    }
  }

  function onProgressEvent() {
    if (listeners.size === 0 || isDocumentHidden()) {
      stopLoop()
      return
    }
    stopLoop()
    const now = getNow()
    const { progress } = broadcast(now)
    if (progress.status === 'playing' && now - progress.receivedAt < EXTRAPOLATION_WINDOW_MS) {
      frameId = requestFrame(tick)
    }
  }

  function onVisibilityChange() {
    if (isDocumentHidden()) {
      stopLoop()
      return
    }
    onProgressEvent()
  }

  function subscribe(listener: PlaybackClockListener): () => void {
    const wasEmpty = listeners.size === 0
    listeners.add(listener)
    if (wasEmpty) {
      unsubProgress = deps.subscribeProgress(onProgressEvent)
      if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
        document.addEventListener('visibilitychange', onVisibilityChange)
      }
    }
    // Deliver current frame immediately so newly mounted / re-activated surfaces paint in sync.
    if (!isDocumentHidden()) {
      listener(computeClockFrame(deps.getProgress(), getNow()))
      scheduleIfPlaying()
    }
    return () => {
      listeners.delete(listener)
      if (listeners.size === 0) {
        stopLoop()
        unsubProgress?.()
        unsubProgress = null
        if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
          document.removeEventListener('visibilitychange', onVisibilityChange)
        }
      }
    }
  }

  return {
    subscribe,
    getSnapshot: () => computeClockFrame(deps.getProgress(), getNow()),
    get subscriberCount() {
      return listeners.size
    },
    get isRunning() {
      return frameId !== null
    }
  }
}
