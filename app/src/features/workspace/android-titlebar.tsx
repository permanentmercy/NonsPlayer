import { Search, Settings } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { SettingsDialog } from '@/features/settings/shell/settings-dialog'
import { useMusicNavigation } from '@/features/workspace/music-navigation'
import { usePrimaryMusicPage } from './use-primary-music-page'
import { useMobileTabs } from '@/features/mobile/mobile-tabs'

/**
 * The persistent top bar for the four tab roots.
 *
 * It replaces an earlier empty header that only reserved safe-area height, which left
 * every page except the music library with no way to open settings on a phone.
 * Detail pages keep using `MobilePageHeader`, which owns the back button.
 */
export function AndroidTitlebar({ playerMode = false }: { playerMode?: boolean }) {
  const primaryPage = usePrimaryMusicPage()
  const { navigate } = useMusicNavigation()
  const { tabs, active } = useMobileTabs()
  if (playerMode || !primaryPage) return null
  const title = tabs.find((tab) => tab.id === active)?.label ?? '音乐'
  return (
    <header className="android-titlebar">
      <div className="android-titlebar-row">
        <h1 className="android-titlebar-title">{title}</h1>
        <div className="android-titlebar-actions">
          <Button
            variant="ghost"
            size="icon-lg"
            tabIndex={-1}
            aria-label="搜索音乐"
            onClick={(event) => {
              event.currentTarget.blur()
              navigate('search')
            }}
          >
            <Search aria-hidden="true" />
          </Button>
          <SettingsDialog
            onOpenPage={(section = '') => navigate('settings', section)}
            onOpenAccounts={() => navigate('accounts')}
            trigger={
              <Button
                variant="ghost"
                size="icon-lg"
                tabIndex={-1}
                aria-label="打开设置"
                title="设置"
                onClick={(event) => event.currentTarget.blur()}
              >
                <Settings aria-hidden="true" />
              </Button>
            }
          />
        </div>
      </div>
    </header>
  )
}
