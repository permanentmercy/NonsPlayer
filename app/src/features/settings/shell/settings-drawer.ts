import { useSyncExternalStore } from 'react'

/**
 * Shared progress value for the YouTube-style settings drawer.
 *
 * The drawer animation is hand-rolled on top of Base UI's `Dialog` (Base UI has a
 * `Drawer`, but that is a bottom sheet, not a side drawer). The whole animation is
 * driven by ONE number — `progress`, 0 = fully closed / off-screen left, 1 = fully
 * open — published as a non-inheriting CSS custom property `--nons-drawer-progress`
 * directly on the three composited targets (`.app-shell`, `.settings-sheet`,
 * `.settings-sheet-backdrop`) instead of `:root`, avoiding whole-tree style
 * invalidation on every drag frame. During active finger drags, matching inline
 * `transform`/`opacity` values are also written directly to guarantee immediate
 * 1:1 visual tracking across Android WebView builds.
 *
 *   --nons-drawer-progress   0..1, written on the 3 composited target elements
 *   [data-drawer-active]     'true' while the drawer is not fully closed (on :root)
 *   [data-drawer-dragging]   'true' while a finger owns the gesture (on :root)
 */

const TARGET_SELECTORS = ['.app-shell', '.settings-sheet', '.settings-sheet-backdrop'] as const

/** Subscribers to the progress value (React's `useSyncExternalStore` listeners). */
const listeners = new Set<() => void>()

/** Current drawer progress: 0 = fully closed (off-screen left), 1 = fully open. */
let progress = 0

/** True while a finger owns the gesture; CSS transitions must be disabled. */
let dragging = false

let lastActiveAttr: string | undefined
let lastDraggingAttr: string | undefined
let lastOpenAttr: string | undefined
let progressFrame: number | null = null
const cachedTargets = new Map<string, HTMLElement>()

function clamp(value: number) {
  if (value < 0) return 0
  if (value > 1) return 1
  return value
}

function emit() {
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function getSnapshot() {
  return progress
}

function getServerSnapshot() {
  return 0
}

/** The root element the DOM state flags hang off. `null` outside a browser. */
function rootElement() {
  if (typeof document === 'undefined') return null
  return document.documentElement ?? null
}

function resolveTarget(selector: string): HTMLElement | null {
  if (typeof document === 'undefined') return null
  const cached = cachedTargets.get(selector)
  if (cached && cached.isConnected) return cached
  const found = document.querySelector<HTMLElement>(selector)
  if (found) cachedTargets.set(selector, found)
  else cachedTargets.delete(selector)
  return found
}

function flushProgressToTargets() {
  const value = String(progress)
  const translateX = `${(progress - 1) * 100}%`
  const shellOffset = `${24 * progress}px`
  const shellScale = 1 - 0.06 * progress
  for (const selector of TARGET_SELECTORS) {
    const target = resolveTarget(selector)
    if (!target) continue
    target.style.setProperty('--nons-drawer-progress', value)
    if (selector === '.app-shell') {
      target.style.transform = dragging
        ? `translate3d(${shellOffset}, 0, 0) scale(${shellScale})`
        : ''
    } else if (selector === '.settings-sheet') {
      target.style.transform = dragging ? `translate3d(${translateX}, 0, 0)` : ''
    } else if (selector === '.settings-sheet-backdrop') {
      target.style.opacity = dragging ? value : ''
    }
  }
}

function cancelScheduledProgress() {
  if (progressFrame !== null && typeof cancelAnimationFrame === 'function') {
    cancelAnimationFrame(progressFrame)
  }
  progressFrame = null
}

function syncActiveFlag() {
  const root = rootElement()
  if (!root) return
  const nextActive = progress > 0 || dragging ? 'true' : 'false'
  if (lastActiveAttr !== nextActive || root.dataset.drawerActive !== nextActive) {
    lastActiveAttr = nextActive
    root.dataset.drawerActive = nextActive
  }
}

function syncOpenFlag() {
  const root = rootElement()
  if (!root) return
  const nextOpen = progress >= 1 && !dragging ? 'true' : 'false'
  if (lastOpenAttr !== nextOpen || root.dataset.drawerOpen !== nextOpen) {
    lastOpenAttr = nextOpen
    root.dataset.drawerOpen = nextOpen
  }
}

/** Publishes the progress value to the composited targets and updates state flags. */
function publishProgress() {
  syncActiveFlag()
  syncOpenFlag()
  if (dragging && typeof requestAnimationFrame === 'function') {
    if (progressFrame === null) {
      progressFrame = requestAnimationFrame(() => {
        progressFrame = null
        flushProgressToTargets()
      })
    }
    return
  }
  cancelScheduledProgress()
  flushProgressToTargets()
}

/** Publishes the drag flag to the DOM (data attribute). */
function publishDragging() {
  const root = rootElement()
  if (!root) return
  const nextDragging = dragging ? 'true' : 'false'
  if (lastDraggingAttr !== nextDragging || root.dataset.drawerDragging !== nextDragging) {
    lastDraggingAttr = nextDragging
    root.dataset.drawerDragging = nextDragging
  }
  syncActiveFlag()
  syncOpenFlag()
  if (!dragging) {
    cancelScheduledProgress()
    flushProgressToTargets()
  }
}

/** Current drawer progress: 0 = fully closed (off-screen left), 1 = fully open. */
export function getDrawerProgress(): number {
  return progress
}

/**
 * Clamps to [0,1], publishes the CSS var + data attributes, notifies subscribers.
 *
 * NaN is ignored (the previous value is kept) so a bad pointer sample can never
 * throw the drawer into a broken state. An unchanged value does not notify, so
 * repeated identical samples never trigger a React re-render.
 */
export function setDrawerProgress(value: number): void {
  if (Number.isNaN(value)) return
  const next = clamp(value)
  const changed = next !== progress
  progress = next
  publishProgress()
  if (changed) emit()
}

/** React subscription to the progress value (useSyncExternalStore). */
export function useDrawerProgress(): number {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
}

/** Marks an in-progress finger drag; CSS transitions must be disabled while true. */
export function setDrawerDragging(next: boolean): void {
  dragging = next
  publishDragging()
}

export function isDrawerDragging(): boolean {
  return dragging
}

/** progress = 0 and dragging = false. */
export function resetDrawer(): void {
  setDrawerDragging(false)
  setDrawerProgress(0)
}

// Publish the initial state so the DOM contract is true from the very first frame:
// both data attributes are present (both 'false').
publishProgress()
publishDragging()
