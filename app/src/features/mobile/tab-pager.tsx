import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { MobileTabId } from '@/features/mobile/mobile-tabs'
import {
  ScopedMusicPage,
  useMusicNavigation,
  type MusicView
} from '@/features/workspace/music-navigation'
import {
  requestSettingsSheet,
  dismissSettingsSheet
} from '@/features/settings/shell/settings-sheet-state'
import {
  setDrawerDragging,
  setDrawerProgress,
  isDrawerDragging
} from '@/features/settings/shell/settings-drawer'

/**
 * Native scroll-snap pager for the Android tab roots.
 *
 * Why this exists: the previous implementation wrote `transform` on every
 * `pointermove` from JS and, worse, destroyed and re-mounted the whole page in
 * the middle of the release animation. That is what made swiping feel stiff.
 * Here the browser's compositor owns the gesture — fling physics, rubber-banding
 * and the snap are all native. JS only maps route -> scroll position and back.
 *
 * Tab roots stay mounted (a keep-alive pager), so switching tabs never
 * re-renders or re-fetches a page. Only the current page and its immediate
 * neighbours stay alive; the remaining slots keep their width so the snap
 * geometry never changes.
 */

export interface PagerTab {
  id: MobileTabId
  view: MusicView
}

export interface TabPagerProps {
  /** Only the tabs supported by the current adapter, in bar order. */
  tabs: PagerTab[]
  /** Index into `tabs` for the currently active tab. */
  activeIndex: number
  /** Renders one tab root. Receives its id and frozen root view. */
  renderTab: (id: MobileTabId, view: MusicView) => ReactNode
  /** Whether the pager is currently the visible surface. */
  visible: boolean
}

/** Smallest rightward drag that opens the settings sheet, in CSS pixels. */
const EDGE_TRIGGER_DISTANCE = 32
/** Dominant axis ratio: horizontal travel must at least match vertical travel. */
const EDGE_AXIS_RATIO = 1.0
/** Ignore the first few pixels so a sloppy tap is not an axis decision. */
const EDGE_AXIS_SLOP = 6

export function TabPager({ tabs, activeIndex, renderTab, visible }: TabPagerProps) {
  const scroller = useRef<HTMLDivElement | null>(null)
  const navigation = useMusicNavigation()
  // The navigation context is re-created on every provider render, so the
  // callbacks are kept in refs to avoid re-binding the scroll listeners.
  const navigateRef = useRef(navigation.navigate)
  navigateRef.current = navigation.navigate
  const tabsRef = useRef(tabs)
  tabsRef.current = tabs
  // Suppresses the scroll -> navigate feedback loop while we align by hand.
  const aligning = useRef(false)
  // The offset we are scrolling to. A scroll that lands far away from it was
  // started by the user's finger, not by us.
  const alignTarget = useRef(0)
  const alignTimer = useRef<number | null>(null)
  // The index the pager last committed itself. A route change to that index
  // came from the user's own swipe, so it must not trigger another scroll.
  const committed = useRef(-1)
  // The query is tab-local state: the discover sub-tab ("daily" / "square") and the
  // local library's search keyword. The global history only holds one query, so the
  // pager remembers it per tab and restores it when the user swipes back.
  const [tabQueries, setTabQueries] = useState<ReadonlyMap<MusicView, string>>(() => new Map())
  const tabQueriesRef = useRef(tabQueries)
  tabQueriesRef.current = tabQueries
  const [mountedWindow, setMountedWindow] = useState(() => windowFor(activeIndex, tabs.length))
  const tabKey = tabs.map((tab) => tab.id).join(',')

  // Remember the query of the tab that currently owns the global page.
  const globalView = navigation.page.view
  const globalQuery = navigation.page.query
  useEffect(() => {
    if (!globalQuery) return
    setTabQueries((previous) => {
      if (previous.get(globalView) === globalQuery) return previous
      const next = new Map(previous)
      next.set(globalView, globalQuery)
      return next
    })
  }, [globalView, globalQuery])

  const scrollToIndex = useCallback((index: number, behavior: ScrollBehavior = 'auto') => {
    const node = scroller.current
    if (!node) return
    const width = node.clientWidth
    if (!width) return
    const target = width * index
    // Already there: do not touch the scroll position at all. Setting it would
    // arm the alignment guard and swallow the user's next swipe.
    if (Math.abs(node.scrollLeft - target) <= 1) {
      committed.current = index
      return
    }
    aligning.current = true
    alignTarget.current = target
    node.scrollTo({ left: target, behavior })
    if (alignTimer.current !== null) window.clearTimeout(alignTimer.current)
    // `scrollend` is not available in every Android WebView, so a timer is a
    // reliable fallback to release the guard even when the event never fires.
    alignTimer.current = window.setTimeout(
      () => {
        aligning.current = false
        alignTimer.current = null
      },
      behavior === 'smooth' ? 400 : 80
    )
  }, [])

  // Route -> scroll. `useLayoutEffect` so the pager already sits at the right
  // offset on the first frame it becomes visible (no jump away from slot 0).
  useLayoutEffect(() => {
    if (!visible) return
    setMountedWindow(windowFor(activeIndex, tabs.length))
    // The change came from our own scroll commit: the pager is already there.
    if (committed.current === activeIndex) return
    const node = scroller.current
    const width = node?.clientWidth ?? 0
    if (!width) {
      // The pager was just taken out of `display: none`; the viewport width is
      // not available yet, so retry once the next frame has laid it out.
      const frame = window.requestAnimationFrame(() => {
        if (committed.current === activeIndex) return
        const retry = scroller.current
        if (!retry || !retry.clientWidth) return
        const offset = retry.clientWidth * activeIndex
        scrollToIndex(activeIndex, Math.abs(retry.scrollLeft - offset) > 1 ? 'smooth' : 'auto')
      })
      return () => window.cancelAnimationFrame(frame)
    }
    const target = width * activeIndex
    const behaviour: ScrollBehavior =
      node && Math.abs(node.scrollLeft - target) > 1 ? 'smooth' : 'auto'
    scrollToIndex(activeIndex, behaviour)
  }, [activeIndex, visible, tabs.length, tabKey, scrollToIndex])

  // Scroll -> route. Fires once the snap has settled.
  useEffect(() => {
    const node = scroller.current
    if (!node || !visible) return
    let settleTimer: number | null = null
    const commit = () => {
      if (aligning.current) return
      const width = node.clientWidth
      if (!width) return
      const index = Math.max(
        0,
        Math.min(tabsRef.current.length - 1, Math.round(node.scrollLeft / width))
      )
      setMountedWindow(windowFor(index, tabsRef.current.length))
      const target = tabsRef.current[index]
      if (!target) return
      committed.current = index
      // Restore the query this tab had before, so the discover sub-tab and the
      // local search keyword survive a swipe to another tab and back.
      navigateRef.current(target.view, tabQueriesRef.current.get(target.view) ?? '')
    }
    const onScrollEnd = () => commit()
    const onScroll = () => {
      if (aligning.current) {
        // A finger that took over moves the page away from our target. The
        // alignment guard must yield, otherwise the swipe is swallowed.
        const width = node.clientWidth || 1
        if (Math.abs(node.scrollLeft - alignTarget.current) > width / 2) {
          aligning.current = false
          if (alignTimer.current !== null) {
            window.clearTimeout(alignTimer.current)
            alignTimer.current = null
          }
        } else {
          return
        }
      }
      // Debounced fallback for WebViews without `scrollend`.
      if (settleTimer !== null) window.clearTimeout(settleTimer)
      settleTimer = window.setTimeout(commit, 120)
    }
    node.addEventListener('scroll', onScroll, { passive: true })
    node.addEventListener('scrollend', onScrollEnd)
    return () => {
      node.removeEventListener('scroll', onScroll)
      node.removeEventListener('scrollend', onScrollEnd)
      if (settleTimer !== null) window.clearTimeout(settleTimer)
    }
  }, [visible])

  // Rightward drag past the first page opens the settings sheet.
  //
  // This cannot be detected from `scrollLeft`: Android WebView clamps the
  // offset to the scrollable range, so it never goes negative and the
  // overscroll never reaches a scroll listener. The touch stream is the only
  // place where the finger's direction is still visible.
  useEffect(() => {
    const node = scroller.current
    if (!node || !visible) return
    let startX = 0
    let startY = 0
    let startT = 0
    let startScrollLeft = 0
    let drawerStartX = 0
    let axis: 'x' | 'y' | null = null
    let dragging = false
    let requested = false
    let travel = 0

    const getDrawerWidth = () =>
      Math.min(320, (typeof window !== 'undefined' ? window.innerWidth : 320) * 0.84) || 320

    const onTouchStart = (event: TouchEvent) => {
      const touch = event.touches[0]
      if (!touch) return
      startX = touch.clientX
      startY = touch.clientY
      startT = event.timeStamp || Date.now()
      startScrollLeft = node.scrollLeft
      drawerStartX = touch.clientX
      axis = null
      dragging = false
      requested = false
      travel = 0

      // Release aligning guard on touch down so any finger gesture is immediately recognized
      aligning.current = false
      if (alignTimer.current !== null) {
        window.clearTimeout(alignTimer.current)
        alignTimer.current = null
      }
    }
    const onTouchMove = (event: TouchEvent) => {
      const touch = event.touches[0]
      if (!touch) return
      const dx = touch.clientX - startX
      const dy = touch.clientY - startY
      if (!axis) {
        if (Math.abs(dx) < EDGE_AXIS_SLOP && Math.abs(dy) < EDGE_AXIS_SLOP) return
        axis = Math.abs(dx) >= Math.abs(dy) * EDGE_AXIS_RATIO ? 'x' : 'y'
      }

      if (axis === 'x' && dx > 0) {
        const width = node.clientWidth || 1
        // Allow drawer opening if we are on the first page or animating/coasting into page 0
        if (node.scrollLeft < width * 0.5) {
          if (node.scrollLeft > 0) {
            node.scrollLeft = 0
            committed.current = 0
            if (aligning.current) {
              aligning.current = false
              if (alignTimer.current !== null) {
                window.clearTimeout(alignTimer.current)
                alignTimer.current = null
              }
            }
          }
          if (!dragging) {
            dragging = true
            // If we started already within or near page 0 (<= 48px), preserve the full stroke from startX.
            // Otherwise, anchor from the current touch position where page 0 was reached.
            drawerStartX = startScrollLeft <= 48 ? startX : touch.clientX
            travel = 0
          }
        }
      }

      if (dragging) {
        if (event.cancelable) event.preventDefault()
        node.scrollLeft = 0
        const drawerDx = Math.max(0, touch.clientX - drawerStartX)
        travel = Math.max(travel, drawerDx)
        if (!isDrawerDragging?.()) {
          setDrawerDragging?.(true)
        }
        const drawerWidth = getDrawerWidth()
        const progress = Math.min(1, Math.max(0, drawerDx / drawerWidth))
        setDrawerProgress?.(progress)
        if (travel >= EDGE_TRIGGER_DISTANCE && !requested) {
          requested = true
          requestSettingsSheet()
        }
      }
    }
    const onTouchEnd = (event: TouchEvent) => {
      if (dragging) {
        setDrawerDragging?.(false)
        const touch = event.changedTouches?.[0]
        const endX = touch ? touch.clientX : drawerStartX + travel
        const drawerDx = Math.max(0, endX - drawerStartX)
        const dt = Math.max(1, (event.timeStamp || Date.now()) - startT)
        const velocity = drawerDx / dt
        const drawerWidth = getDrawerWidth()
        const progress = Math.min(1, Math.max(0, drawerDx / drawerWidth))
        const isFling = velocity >= 0.25 && drawerDx >= 16
        const shouldOpen = (requested || isFling) && (progress >= 0.35 || isFling || travel >= 120)
        if (shouldOpen) {
          if (!requested) {
            requested = true
            requestSettingsSheet()
          }
          setDrawerProgress?.(1)
        } else {
          setDrawerProgress?.(0)
          if (requested) {
            dismissSettingsSheet?.()
          }
        }
      }
      dragging = false
      requested = false
      travel = 0
    }
    const onTouchCancel = () => {
      if (dragging) {
        setDrawerDragging?.(false)
        setDrawerProgress?.(0)
        if (requested) {
          dismissSettingsSheet?.()
        }
      }
      dragging = false
      requested = false
      travel = 0
    }
    node.addEventListener('touchstart', onTouchStart, { passive: true })
    node.addEventListener('touchmove', onTouchMove, { passive: false })
    node.addEventListener('touchend', onTouchEnd, { passive: true })
    node.addEventListener('touchcancel', onTouchCancel, { passive: true })
    return () => {
      node.removeEventListener('touchstart', onTouchStart)
      node.removeEventListener('touchmove', onTouchMove)
      node.removeEventListener('touchend', onTouchEnd)
      node.removeEventListener('touchcancel', onTouchCancel)
      if (dragging && requested) {
        setDrawerDragging?.(false)
      }
    }
  }, [visible])

  useEffect(
    () => () => {
      if (alignTimer.current !== null) window.clearTimeout(alignTimer.current)
    },
    []
  )

  return (
    <div
      ref={scroller}
      className="tab-pager"
      data-visible={visible ? 'true' : 'false'}
      role="group"
      aria-label="标签页"
    >
      {tabs.map((tab, index) => (
        <div className="tab-pager-slot" key={tab.id} aria-hidden={index !== activeIndex}>
          {mountedWindow.includes(index) ? (
            <ScopedMusicPage view={tab.view} query={tabQueries.get(tab.view)}>
              {renderTab(tab.id, tab.view)}
            </ScopedMusicPage>
          ) : null}
        </div>
      ))}
    </div>
  )
}

/** Keep the current page and its immediate neighbours alive. */
function windowFor(index: number, count: number) {
  return Array.from({ length: count }, (_, i) => i).filter((i) => Math.abs(i - index) <= 1)
}
