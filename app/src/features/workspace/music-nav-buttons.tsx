import { Button } from '@/components/ui/button'
import { Compass, HardDrive, Library, Search } from 'lucide-react'
import { cn } from 'cn'
import { useResourceProviders } from '@/features/music/resource-providers'
import { supportsMusicPage } from '@/features/music/source-capabilities'
import { useMusicSources } from '@/features/music/use-music-sources'
import { preloadTabRoot } from '@/features/mobile/tab-root-slot'
import { useMusicNavigation, type MusicView } from './music-navigation'

const mobileIcons = {
  library: Library,
  discover: Compass,
  search: Search,
  local: HardDrive
} as const

const desktopPages = [
  ['library', '音乐库'],
  ['discover', '发现'],
  ['local', '媒体库']
] as const

const mobilePages = [
  ['library', '音乐库'],
  ['discover', '发现'],
  ['search', '搜索'],
  ['local', '媒体库']
] as const

function isSelected(view: MusicView, current: MusicView, mobile = false) {
  return (
    current === view ||
    (view === 'library' &&
      (current === 'aggregate-playlist' ||
        current === 'collection' ||
        current === 'streaming-playlist' ||
        current === 'accounts')) ||
    (!mobile && view === 'discover' && current === 'search') ||
    (view === 'search' && current === 'search') ||
    (view === 'local' && current.startsWith('local-'))
  )
}

export function MusicNavButtons({ mobile = false }: { mobile?: boolean } = {}) {
  const sources = useMusicSources()
  const { providers } = useResourceProviders()
  const current = sources.statuses.find(
    (item) => item.descriptor.source === sources.preferences?.current && item.enabled
  )
  const hasSearch =
    sources.statuses.some(
      (item) => item.enabled && item.descriptor.capabilities.includes('search')
    ) ||
    providers.some(
      (provider) => provider.enabled && provider.descriptor.searchPlatforms.length > 0
    )
  const { page, navigate } = useMusicNavigation()
  const pages = mobile ? mobilePages : desktopPages
  return pages
    .filter(([view]) => {
      if (view === 'library' || view === 'local') return true
      if (view === 'search') return hasSearch
      return supportsMusicPage(current?.descriptor, 'discover')
    })
    .map(([view, label]) => {
      const selected = isSelected(view, page.view, mobile)
      const Icon = mobileIcons[view]
      return (
        <Button
          key={view}
          variant="ghost"
          className={cn(
            'cursor-pointer',
            mobile && 'mobile-navigation-item',
            mobile && selected && 'is-selected',
            !mobile && selected && 'text-[var(--music-accent)] hover:text-[var(--music-accent)]'
          )}
          aria-current={selected ? 'page' : undefined}
          onPointerDown={() => {
            if (mobile) preloadTabRoot(view)
          }}
          onClick={() => navigate(view)}
        >
          {mobile ? (
            <>
              <Icon className="mobile-navigation-icon" aria-hidden="true" />
              <span className="mobile-navigation-label">{label}</span>
            </>
          ) : (
            label
          )}
        </Button>
      )
    })
}
