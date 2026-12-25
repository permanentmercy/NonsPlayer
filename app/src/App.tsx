import { AggregateLibraryProvider } from '@/features/aggregate/aggregate-library'
import { MotionPolicyProvider } from '@/motion'
import { WelcomeTitlebar } from '@/features/onboarding/welcome-titlebar'
import { MusicWorkspace } from '@/features/workspace/music-workspace'
import { MusicOptionsProvider } from '@/features/playback/now-playing/music-options'
import { MusicNavigationProvider } from '@/features/workspace/music-navigation'
import { AccountProvider } from '@/features/account/account'
import { lazy, Suspense, useEffect, useState } from 'react'
import { PluginProvider, PluginSlot } from '@/plugins/host'
import { useAndroidWindowLayout } from '@/features/workspace/use-android-window-layout'
import { isAndroid } from '@/lib/platform'
import { UpdateProvider } from '@/features/updates/update-provider'
import { DownloadProvider } from '@/features/downloads/download-provider'
import { WelcomePage } from '@/features/onboarding/welcome-page'
import { hasCompletedWelcome, openWelcomeEvent } from '@/features/onboarding/welcome-state'
import { NonsAccountProvider } from '@/features/account/nons-account-store'
import { NonsSyncProvider } from '@/features/account/nons-sync-store'

// Platform-isolated shell chunks: Android never parses desktop-only chrome or dialogs,
// and Desktop never parses Android-only media lyrics or settings scrims.
const DesktopTitlebar = lazy(() =>
  import('@/features/workspace/titlebar').then((mod) => ({ default: mod.Titlebar }))
)
const CloseBehaviorDialog = lazy(() =>
  import('@/features/settings/general/close-behavior-dialog').then((mod) => ({
    default: mod.CloseBehaviorDialog
  }))
)
const AndroidTitlebar = lazy(() =>
  import('@/features/workspace/android-titlebar').then((mod) => ({
    default: mod.AndroidTitlebar
  }))
)
const AndroidMediaLyrics = lazy(() =>
  import('@/features/lyrics/android-media-lyrics').then((mod) => ({
    default: mod.AndroidMediaLyrics
  }))
)
const GlobalSettingsScrim = lazy(() =>
  import('@/features/settings/shell/global-settings-scrim').then((mod) => ({
    default: mod.GlobalSettingsScrim
  }))
)

function App() {
  const [welcomeOpen, setWelcomeOpen] = useState(() => !hasCompletedWelcome())
  const [playerPhase, setPlayerPhase] = useState<'closed' | 'open' | 'closing'>('closed')
  const nowPlaying = playerPhase === 'open'
  useAndroidWindowLayout(playerPhase !== 'closed')
  const setNowPlaying = (value: boolean) =>
    setPlayerPhase((phase) => (value ? 'open' : phase === 'closed' ? 'closed' : 'closing'))
  useEffect(() => {
    const open = () => {
      setWelcomeOpen(true)
      setPlayerPhase('closed')
    }
    window.addEventListener(openWelcomeEvent, open)
    return () => window.removeEventListener(openWelcomeEvent, open)
  }, [])

  const completeWelcome = () => {
    setWelcomeOpen(false)
    setPlayerPhase('closed')
  }

  return (
    <MotionPolicyProvider>
      <UpdateProvider>
        <Suspense fallback={null}>
          {isAndroid() ? <AndroidMediaLyrics /> : <CloseBehaviorDialog />}
        </Suspense>
        <NonsAccountProvider>
          <NonsSyncProvider>
            <AccountProvider>
              <MusicOptionsProvider>
                <AggregateLibraryProvider>
                  <MusicNavigationProvider>
                    <PluginProvider>
                      <DownloadProvider>
                        <div
                          className={`app-shell relative flex h-dvh flex-col overflow-hidden text-foreground ${welcomeOpen ? 'welcome-app-shell' : 'bg-background'} ${nowPlaying ? 'now-playing' : ''}`}
                        >
                          {welcomeOpen ? (
                            <>
                              <WelcomeTitlebar />
                              <WelcomePage onComplete={completeWelcome} />
                            </>
                          ) : (
                            <>
                              <Suspense
                                fallback={
                                  isAndroid() ? (
                                    <header className="android-titlebar" aria-hidden="true" />
                                  ) : (
                                    <div className="titlebar" aria-hidden="true" />
                                  )
                                }
                              >
                                {isAndroid() ? (
                                  <AndroidTitlebar playerMode={nowPlaying} />
                                ) : (
                                  <DesktopTitlebar
                                    playerMode={nowPlaying}
                                    onBack={() => setNowPlaying(false)}
                                  />
                                )}
                              </Suspense>
                              <MusicWorkspace
                                nowPlaying={nowPlaying}
                                playerVisible={playerPhase !== 'closed'}
                                onNowPlayingChange={setNowPlaying}
                                onPlayerExitComplete={() =>
                                  setPlayerPhase((phase) =>
                                    phase === 'closing' ? 'closed' : phase
                                  )
                                }
                              />
                              <div
                                className="pointer-events-none absolute inset-x-0 top-16 z-50 flex flex-col items-center gap-2"
                                aria-hidden={playerPhase !== 'closed'}
                                style={{
                                  visibility: playerPhase !== 'closed' ? 'hidden' : undefined
                                }}
                              >
                                <PluginSlot name="main.overlay" />
                              </div>
                            </>
                          )}
                        </div>
                        {isAndroid() && !welcomeOpen && (
                          <Suspense fallback={null}>
                            <GlobalSettingsScrim />
                          </Suspense>
                        )}
                      </DownloadProvider>
                    </PluginProvider>
                  </MusicNavigationProvider>
                </AggregateLibraryProvider>
              </MusicOptionsProvider>
            </AccountProvider>
          </NonsSyncProvider>
        </NonsAccountProvider>
      </UpdateProvider>
    </MotionPolicyProvider>
  )
}

export default App
