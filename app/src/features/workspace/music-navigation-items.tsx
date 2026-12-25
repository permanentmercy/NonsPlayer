import { Button } from '@/components/ui/button'
import { Puzzle } from 'lucide-react'
import { cn } from 'cn'
import { usePlugins } from '@/plugins/host'
import { pluginPath } from '@/plugins/types'
import { MusicNavButtons } from './music-nav-buttons'
import { useMusicNavigation } from './music-navigation'

export function MusicNavigationItems({ mobile = false }: { mobile?: boolean }) {
  const { plugins } = usePlugins()
  const { page, navigate } = useMusicNavigation()
  return (
    <>
      <MusicNavButtons mobile={mobile} />
      {plugins
        .filter((plugin) => plugin.loaded)
        .flatMap((plugin) =>
          plugin.manifest.contributes.navigation
            .filter((item) => item.category !== 'tool')
            .map((item) => {
              const target = plugin.manifest.contributes.pages.find(
                (entry) => entry.id === item.page
              )
              if (!target) return null
              const path = pluginPath(plugin.manifest.id, target.path)
              const selected =
                page.view === 'plugin' &&
                (page.query === path || page.query.startsWith(`${path.replace(/\/$/, '')}/`))
              return (
                <Button
                  key={`${plugin.manifest.id}:${item.id}`}
                  variant="ghost"
                  className={cn(
                    'cursor-pointer',
                    mobile && 'mobile-navigation-item',
                    selected && 'is-selected'
                  )}
                  aria-current={selected ? 'page' : undefined}
                  onClick={() => navigate('plugin', path)}
                >
                  {mobile ? (
                    <>
                      <Puzzle className="mobile-navigation-icon" aria-hidden="true" />
                      <span className="mobile-navigation-label">{item.label}</span>
                    </>
                  ) : (
                    <span className="mobile-navigation-label">{item.label}</span>
                  )}
                </Button>
              )
            })
        )}
    </>
  )
}
