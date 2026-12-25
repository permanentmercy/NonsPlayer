import { FolderPlus } from 'lucide-react'
import { isTauri } from '@tauri-apps/api/core'
import { ActionButton } from '@/components/music/action-button'
import { useSongActions } from '@/components/music/song-actions'
import type { Track } from '@/lib/player'

export function CurrentTrackCollect({ track }: { track?: Track }) {
  const actions = useSongActions()
  const canCollect = !!track
  const label = track?.source.kind === 'local' ? '添加到本地歌单' : '添加到歌单'
  const disabled = !isTauri() || !canCollect
  const title = !track
    ? '选择一首音乐后添加到歌单'
    : !isTauri()
      ? '仅桌面端支持添加到歌单'
      : label

  return (
    <ActionButton
      variant="ghost"
      size="icon-sm"
      aria-label={label}
      title={title}
      disabled={disabled}
      onClick={() => {
        if (track && canCollect) actions.collect(track)
      }}
    >
      <FolderPlus aria-hidden="true" />
    </ActionButton>
  )
}
