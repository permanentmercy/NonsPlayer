import { useSyncExternalStore } from 'react'

/**
 * Shared progress value for the YouTube-style settings drawer.
 *
 * The drawer animation is hand-rolled on top of Base UI's `Dialog` (Base UI has a
 * `Drawer`, but that is a bottom sheet, not a side drawer). The whole animation is
 * driven by ONE number — `progress`, 0 = fully closed / off-screen left, 1 = fully
 * open — published as a CSS custom property on `:root`:
 *
 *   --nons-drawer-progress   0..1, read by the transform / opacity rules
 *   [data-drawer-active]     'true' while the drawer is not fully closed
 *   [data-drawer-dragging]   'true' while a finger owns the gesture
 *
 * Writing the value straight into the CSS variable keeps the per-frame work out of
 * React: a drag updates one style property instead of re-rendering a component tree
 * on every pointermove. React only subscribes when a consumer genuinely needs the
 * number (`useDrawerProgress`), and even then the subscription is cheap because the
 * store only notifies when the value actually changes.
 */

/** Subscribers to the progress value (React's `useSyncExternalStore` listeners). */
const listeners = new Set<() => void>()

/** Current drawer progress: 0 = fully closed (off-screen left), 1 = fully open. */
let progress = 0

/** True while a finger owns the gesture; CSS transitions must be disabled. */
let dragging = false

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

/** The root element the CSS contract hangs off. `null` outside a browser. */
function rootElement() {
  if (typeof document === 'undefined') return null
  return document.documentElement ?? null
}

/** Publishes the progress value to the DOM (custom property + data attribute). */
function publishProgress() {
  const root = rootElement()
  if (!root) return
  root.style.setProperty('--nons-drawer-progress', String(progress))
  root.dataset.drawerActive = progress > 0 || dragging ? 'true' : 'false'
}

/** Publishes the drag flag to the DOM (data attribute). */
function publishDragging() {
  const root = rootElement()
  if (!root) return
  root.dataset.drawerDragging = dragging ? 'true' : 'false'
  root.dataset.drawerActive = progress > 0 || dragging ? 'true' : 'false'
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
  setDrawerProgress(0)
  setDrawerDragging(false)
}

// Publish the initial state so the DOM contract is true from the very first frame:
// the custom property exists and both data attributes are present (both 'false').
publishProgress()
publishDragging()
