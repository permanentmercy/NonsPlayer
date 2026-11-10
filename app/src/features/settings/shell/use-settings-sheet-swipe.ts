import { useEffect, useRef, useState } from 'react'
import { isAndroid } from '@/lib/platform'
import { lockAxis, defaultSwipeThresholds, resolveSwipe } from '@/features/mobile/swipe'
import { setDrawerDragging, setDrawerProgress } from './settings-drawer'

/**
 * Swipe-to-dismiss for the Android settings sheet.
 *
 * The sheet renders in a Base UI `Dialog.Portal` above `#music-content`, so the
 * workspace's tab-swipe listeners never receive these pointer events — the sheet
 * needs its own recognizer. Only a right-to-left gesture (finger moving left,
 * raw offset < 0) closes it; a left-to-right gesture is ignored.
 *
 * YouTube-style drawer integration:
 * - Direct inline `node.style.transform` and `node.style.transition` writes are
 *   eliminated. Motion is driven purely through `--nons-drawer-progress` and
 *   `data-drawer-*` attributes on `:root`.
 * - During an active drag, `setDrawerDragging(true)` disables transitions and
 *   `setDrawerProgress(value)` tracks the finger 1:1.
 * - On release, `setDrawerDragging(false)` restores CSS transitions, and the drawer
 *   snaps to 0 (close) or 1 (open) based on progress ratio or fling velocity.
 *
 * IMPORTANT: `Dialog.Portal` mounts its popup in a LATER commit than the parent's
 * `open` flip. A plain `useRef` read inside an effect with `[ref, enabled]` deps
 * sees `null` and never re-runs, so no listener is ever attached. The node must
 * arrive through a callback ref held in state — the same pitfall as
 * `useSwipeGesture`.
 */
export function useSettingsSheetSwipe(onClose: () => void, enabled: boolean) {
  const [node, setNode] = useState<HTMLElement | null>(null)
  const close = useRef(onClose)
  close.current = onClose

  useEffect(() => {
    if (!node || !enabled || !isAndroid()) return

    let pointerId: number | null = null
    let startX = 0
    let startY = 0
    let startT = 0
    let axis: 'x' | 'y' | null = null
    let claimed = false

    const suppressClick = (event: Event) => {
      event.preventDefault()
      event.stopPropagation()
    }

    const getSheetWidth = () =>
      node.getBoundingClientRect().width ||
      node.clientWidth ||
      (typeof window !== 'undefined' ? Math.min(320, window.innerWidth * 0.84) : 320) ||
      320

    const down = (event: PointerEvent) => {
      if (event.pointerType === 'mouse' || event.isPrimary === false) return
      // Do NOT skip descendants like buttons/links here. Nearly the whole sheet is
      // made of clickable cards, so an early `closest('button')` bail-out leaves
      // almost no area where a user can actually start the dismiss gesture. A tap
      // stays a tap; only a locked horizontal drag is claimed, below.
      pointerId = event.pointerId
      startX = event.clientX
      startY = event.clientY
      startT = event.timeStamp
      axis = null
      claimed = false
    }

    const move = (event: PointerEvent) => {
      if (pointerId !== event.pointerId) return
      if (!axis) {
        const locked = lockAxis(
          event.clientX - startX,
          event.clientY - startY,
          defaultSwipeThresholds
        )
        if (!locked) return
        if (locked === 'y') {
          // Vertical intent: hand the gesture back to the scroller
          pointerId = null
          return
        }
        axis = 'x'
        claimed = true
        // From here on this is a drag, not a tap. Block the click a button would
        // otherwise fire on release.
        node.addEventListener('click', suppressClick, true)
        setDrawerDragging(true)
      }
      if (axis !== 'x') return
      const width = getSheetWidth()
      const raw = Math.min(0, event.clientX - startX)
      const currentProgress = Math.max(0, Math.min(1, 1 + raw / width))
      setDrawerProgress(currentProgress)
    }

    const finish = (event: PointerEvent, cancelled: boolean) => {
      if (pointerId !== event.pointerId) return
      pointerId = null
      const dt = Math.max(1, event.timeStamp - startT)
      const dx = event.clientX - startX
      const dy = event.clientY - startY
      const effectiveAxis = axis ?? (Math.abs(dx) >= Math.abs(dy) && Math.abs(dx) >= 6 ? 'x' : null)
      const width = getSheetWidth()
      const progress = Math.max(0, Math.min(1, 1 + dx / width))
      const result = resolveSwipe({
        start: { x: startX, y: startY, t: 0 },
        end: { x: event.clientX, y: event.clientY, t: dt },
        axis: effectiveAxis === 'x' ? 'x' : 'y',
        atEdge: false
      })
      const isFling = (Math.abs(dx) / dt >= 0.25 || result.trigger) && dx < 0
      const shouldClose =
        !cancelled && effectiveAxis === 'x' && dx < 0 && (progress <= 0.5 || isFling)
      if (claimed || effectiveAxis === 'x') {
        setDrawerDragging(false)
        if (shouldClose) {
          setDrawerProgress(0)
        } else {
          setDrawerProgress(1)
        }
        // Let the click suppression live through the click that follows this
        // pointerup, then remove it (the effect cleanup covers unmount too).
        window.setTimeout(() => node.removeEventListener('click', suppressClick, true), 0)
      }
      if (shouldClose) close.current()
    }

    const up = (event: PointerEvent) => finish(event, false)
    const cancel = (event: PointerEvent) => finish(event, true)
    node.addEventListener('pointerdown', down, { passive: true })
    node.addEventListener('pointermove', move, { passive: true })
    node.addEventListener('pointerup', up, { passive: true })
    node.addEventListener('pointercancel', cancel, { passive: true })
    return () => {
      node.removeEventListener('pointerdown', down)
      node.removeEventListener('pointermove', move)
      node.removeEventListener('pointerup', up)
      node.removeEventListener('pointercancel', cancel)
      node.removeEventListener('click', suppressClick, true)
      if (claimed) {
        setDrawerDragging(false)
      }
    }
  }, [node, enabled])

  return setNode
}
