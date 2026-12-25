import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'

const SurfaceActivityContext = createContext<boolean>(true)

function readDocumentVisible(): boolean {
  return typeof document === 'undefined' || document.visibilityState !== 'hidden'
}

/**
 * Root surface activity provider bound to `document.visibilityState`.
 * Mounted once at the application root so backgrounding the app freezes
 * every descendant progress subscription and animation loop automatically.
 */
export function SurfaceActivityRoot({ children }: { children: ReactNode }) {
  const [visible, setVisible] = useState(readDocumentVisible)

  useEffect(() => {
    if (typeof document === 'undefined') return
    const onChange = () => setVisible(document.visibilityState !== 'hidden')
    document.addEventListener('visibilitychange', onChange)
    return () => document.removeEventListener('visibilitychange', onChange)
  }, [])

  return (
    <SurfaceActivityContext.Provider value={visible}>{children}</SurfaceActivityContext.Provider>
  )
}

/**
 * Declares an activity boundary for a surface (tab slot, fullscreen page, floating chrome, etc.).
 * Activity intersects strictly with ancestor boundaries: `parentActive && active`.
 */
export function SurfaceActivityProvider({
  active,
  children
}: {
  active: boolean
  children: ReactNode
}) {
  const parentActive = useContext(SurfaceActivityContext)
  const effective = parentActive && active
  return (
    <SurfaceActivityContext.Provider value={effective}>{children}</SurfaceActivityContext.Provider>
  )
}

/**
 * Returns whether the current React subtree is visible and actively participating in rendering.
 * Defaults to `true` outside any provider for standalone tests and previews.
 */
export function useSurfaceActive(): boolean {
  return useContext(SurfaceActivityContext)
}
