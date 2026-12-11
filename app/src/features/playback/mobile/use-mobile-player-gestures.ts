import { useEffect, useRef, type RefObject } from 'react'
import { isAndroid } from '@/lib/platform'

/** Downward travel that dismisses the player, or a fast flick past the velocity gate. */
const dismissDistance = 120
const dismissVelocity = 0.5
/** Sideways travel that flips between the cover and the lyrics. */
const flipDistance = 56

interface GestureOptions {
  player: RefObject<HTMLDivElement | null>
  present: boolean
  lyricsPage: boolean
  onClose: () => void
  showLyricsPage: () => void
  showOverview: () => void
}

interface GestureState {
  pointerId: number
  x: number
  y: number
  t: number
  axis: 'x' | 'y' | null
}

/** Surfaces that own their own gestures and must never be hijacked by the page. */
const ownGestureSelector = [
  '[data-swipe-ignore]',
  'input',
  'textarea',
  'button',
  'a',
  '[role="slider"]',
  '[role="button"]',
  '.mobile-fullscreen-controls',
  '.mobile-timeline-slot',
  '.mobile-lyric-controls',
  '.now-playing-lyrics'
].join(', ')

function now() {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now()
}

/**
 * Touch gestures for the fullscreen player:
 *
 * - drag down past 120px (or flick faster than 0.5px/ms) closes it, following the finger;
 * - drag sideways past 56px flips cover 鈬?lyrics.
 *
 * The controls, timeline, lyric body and buttons opt out entirely, so scrubbing and
 * lyric scrolling keep working.
 */
export function useMobilePlayerGestures({
  player,
  present,
  lyricsPage,
  onClose,
  showLyricsPage,
  showOverview
}: GestureOptions) {
  // Read through a ref so the listeners bind once instead of on every render.
  const stateRef = useRef({ present, lyricsPage, onClose, showLyricsPage, showOverview })
  stateRef.current = { present, lyricsPage, onClose, showLyricsPage, showOverview }

  useEffect(() => {
    const node = player.current
    if (!node || !isAndroid()) return
    const element = node
    let active: GestureState | null = null
    let y = 0
    let frame: number | null = null
    let pendingTransform = ''
    let pendingOpacity: string | null = null

    const cancelFrame = () => {
      if (frame !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(frame)
      }
      frame = null
    }

    const flushStyle = () => {
      frame = null
      element.style.transform = pendingTransform
      if (pendingOpacity !== null) element.style.opacity = pendingOpacity
    }

    const reset = () => {
      cancelFrame()
      element.style.transition =
        'transform 220ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease'
      element.style.transform = ''
      element.style.opacity = ''
      delete element.dataset.dragging
    }

    function down(event: PointerEvent) {
      if (event.pointerType === 'mouse' || event.isPrimary === false) return
      if (!stateRef.current.present) return
      if ((event.target as Element | null)?.closest?.(ownGestureSelector)) return
      active = {
        pointerId: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        t: now(),
        axis: null
      }
    }

    function move(event: PointerEvent) {
      if (!active || active.pointerId !== event.pointerId) return
      const dx = event.clientX - active.x
      const dy = event.clientY - active.y
      if (!active.axis) {
        if (Math.abs(dx) + Math.abs(dy) < 10) return
        active.axis = Math.abs(dx) > Math.abs(dy) * 1.2 ? 'x' : 'y'
        element.style.transition = 'none'
        element.dataset.dragging = active.axis
      }
      if (active.axis === 'y') {
        // Only downward travel moves the sheet; upward is clamped so it cannot fly off.
        y = Math.max(0, dy)
        pendingTransform = `translate3d(0,${y}px,0)`
        pendingOpacity = String(Math.max(0.4, 1 - y / 900))
      } else {
        const offset = Math.max(-120, Math.min(120, dx))
        pendingTransform = `translate3d(${offset * 0.35}px,0,0)`
        pendingOpacity = null
      }
      if (typeof requestAnimationFrame === 'function') {
        if (frame === null) frame = requestAnimationFrame(flushStyle)
      } else {
        flushStyle()
      }
    }

    function up(event: PointerEvent) {
      if (!active || active.pointerId !== event.pointerId) return
      const state = active
      active = null
      const dx = event.clientX - state.x
      const dy = event.clientY - state.y
      const elapsed = Math.max(1, now() - state.t)
      if (state.axis === 'y') {
        const velocity = Math.max(0, dy) / elapsed
        if (y >= dismissDistance || velocity >= dismissVelocity) {
          cancelFrame()
          element.style.transition = 'transform 180ms ease-in, opacity 180ms ease-in'
          element.style.transform = 'translate3d(0,100%,0)'
          element.style.opacity = '0'
          // Let the closing animation read before React unmounts the surface.
          window.setTimeout(() => {
            stateRef.current.onClose()
            if (typeof window.requestAnimationFrame === 'function') {
              window.requestAnimationFrame(() => reset())
            } else {
              reset()
            }
          }, 170)
          y = 0
          return
        }
      } else if (state.axis === 'x') {
        if (Math.abs(dx) >= flipDistance) {
          if (dx < 0 && !stateRef.current.lyricsPage) stateRef.current.showLyricsPage()
          else if (dx > 0 && stateRef.current.lyricsPage) stateRef.current.showOverview()
        }
      }
      y = 0
      reset()
    }

    function cancel(event: PointerEvent) {
      if (!active || active.pointerId !== event.pointerId) return
      active = null
      y = 0
      reset()
    }

    element.addEventListener('pointerdown', down, { passive: true })
    element.addEventListener('pointermove', move, { passive: true })
    element.addEventListener('pointerup', up, { passive: true })
    element.addEventListener('pointercancel', cancel, { passive: true })
    return () => {
      element.removeEventListener('pointerdown', down)
      element.removeEventListener('pointermove', move)
      element.removeEventListener('pointerup', up)
      element.removeEventListener('pointercancel', cancel)
      reset()
    }
  }, [player])
}
