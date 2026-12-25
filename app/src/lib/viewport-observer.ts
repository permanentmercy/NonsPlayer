type VisibleCallback = () => void

interface ObserverBucket {
  observer: IntersectionObserver
  callbacks: WeakMap<Element, VisibleCallback>
}

const buckets = new Map<string, ObserverBucket>()

function getBucket(rootMargin: string): ObserverBucket {
  const existing = buckets.get(rootMargin)
  if (existing) return existing
  const callbacks = new WeakMap<Element, VisibleCallback>()
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue
        const target = entry.target
        const callback = callbacks.get(target)
        callbacks.delete(target)
        observer.unobserve(target)
        callback?.()
      }
    },
    { rootMargin }
  )
  const bucket = { observer, callbacks }
  buckets.set(rootMargin, bucket)
  return bucket
}

/**
 * Observes `element` with a shared, per-`rootMargin` `IntersectionObserver` singleton.
 * Fires `onVisible` at most once when the element enters the expanded viewport,
 * then automatically unobserves it.
 */
export function observeViewportOnce(
  element: Element,
  onVisible: VisibleCallback,
  rootMargin = '200px'
): () => void {
  if (typeof IntersectionObserver !== 'function') {
    onVisible()
    return () => {}
  }
  const bucket = getBucket(rootMargin)
  bucket.callbacks.set(element, onVisible)
  bucket.observer.observe(element)
  return () => {
    if (bucket.callbacks.get(element) === onVisible) {
      bucket.callbacks.delete(element)
    }
    bucket.observer.unobserve(element)
  }
}

/** Test-only helper to clear cached observer singletons between isolated test runs. */
export function resetViewportObservers() {
  buckets.forEach((bucket) => bucket.observer.disconnect())
  buckets.clear()
}
