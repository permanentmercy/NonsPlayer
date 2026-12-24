import type { SourceDescriptor } from './types'

export interface MinimalAdapterStatus {
  enabled: boolean
  descriptor: SourceDescriptor
}

export interface MinimalResourceProviderStatus {
  enabled: boolean
  descriptor: { searchPlatforms: readonly string[] }
}

export function hasPersonalPages(descriptor: SourceDescriptor) {
  return (
    descriptor.capabilities.includes('userLibrary') ||
    descriptor.capabilities.includes('recommendations')
  )
}

export function supportsMusicPage(
  descriptor: SourceDescriptor | undefined,
  page: 'library' | 'discover'
) {
  return !!descriptor?.capabilities.includes(page === 'library' ? 'userLibrary' : 'recommendations')
}

export function resolveActiveSource<T extends MinimalAdapterStatus>(
  statuses: readonly T[],
  preferred?: string | null,
  page?: 'library' | 'discover'
): T | undefined {
  const preferredStatus = preferred
    ? statuses.find((item) => item.descriptor.source === preferred && item.enabled)
    : undefined
  if (preferredStatus && (!page || supportsMusicPage(preferredStatus.descriptor, page))) {
    return preferredStatus
  }
  if (page) {
    const pageMatch = statuses.find(
      (item) => item.enabled && supportsMusicPage(item.descriptor, page)
    )
    if (pageMatch) return pageMatch
  }
  return preferredStatus ?? statuses.find((item) => item.enabled)
}

export function hasSearchCapability(
  statuses: readonly MinimalAdapterStatus[],
  providers: readonly MinimalResourceProviderStatus[] = []
) {
  return (
    statuses.some((item) => item.enabled && item.descriptor.capabilities.includes('search')) ||
    providers.some(
      (provider) => provider.enabled && provider.descriptor.searchPlatforms.length > 0
    )
  )
}

export function resolveSearchSource(
  statuses: readonly MinimalAdapterStatus[],
  preferred?: string | null,
  providers: readonly MinimalResourceProviderStatus[] = []
): string | undefined {
  const preferredMatch = preferred
    ? statuses.find(
        (item) =>
          item.descriptor.source === preferred &&
          item.enabled &&
          item.descriptor.capabilities.includes('search')
      )
    : undefined
  if (preferredMatch) return preferredMatch.descriptor.source
  const adapterMatch = statuses.find(
    (item) => item.enabled && item.descriptor.capabilities.includes('search')
  )
  if (adapterMatch) return adapterMatch.descriptor.source
  const providerPlatform = providers
    .filter((provider) => provider.enabled)
    .flatMap((provider) => provider.descriptor.searchPlatforms)
    .find((platform) => typeof platform === 'string' && platform.length > 0)
  return providerPlatform
}
