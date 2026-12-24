import { ActivityCalendar, type Activity } from 'react-activity-calendar'
import { Loader2, Pencil, Play, RefreshCw, Search, Unlink, Upload, UserRound } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { ActionButton } from '@/components/music/action-button'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { reportCaughtError } from '@/lib/diagnostics'
import { AggregateCover } from '@/features/aggregate/aggregate-cover'
import {
  useAggregateLibrary,
  aggregateCollection,
  playAggregate,
  type AggregatePlaylist
} from '@/features/aggregate/aggregate-library'
import { formatListeningDuration } from '@/features/library/music-library/listening-statistics'
import { useTheme } from '@/features/settings/appearance/use-theme'
import { useMusicNavigation } from '@/features/workspace/music-navigation'
import {
  bindNonsProvider,
  clearNonsAccountError,
  setNonsDisplayProvider,
  unbindCustomServer,
  updateCustomServerProfile,
  useNonsAccount
} from './nons-account-store'
import {
  refreshNonsSync,
  resetNonsSync,
  useNonsAccountSync,
  type ListeningDay
} from './nons-sync-store'
import {
  NonsOAuthProviderIcon,
  nonsProviderLabel,
  type NonsAccountProvider
} from './nons-oauth-provider'

const providers: { id: NonsAccountProvider; label: string }[] = [
  { id: 'google', label: 'Google' },
  { id: 'github', label: 'Github' }
]

const calendarLabels = {
  months: ['1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月', '9月', '10月', '11月', '12月'],
  weekdays: ['日', '一', '二', '三', '四', '五', '六'],
  legend: { less: '少', more: '多' }
}

const calendarTheme = {
  light: [
    'oklch(0.94 0 0)',
    'oklch(0.9 0.04 264)',
    'oklch(0.82 0.08 264)',
    'oklch(0.7 0.13 264)',
    'oklch(0.56 0.2 264)'
  ],
  dark: [
    'oklch(0.26 0 0)',
    'oklch(0.32 0.06 264)',
    'oklch(0.42 0.1 264)',
    'oklch(0.56 0.14 264)',
    'oklch(0.72 0.16 264)'
  ]
}

function dayKey(date: Date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function activityLevel(plays: number) {
  if (plays <= 0) return 0
  if (plays <= 2) return 1
  if (plays <= 5) return 2
  if (plays <= 10) return 3
  return 4
}

function buildCalendar(days: ListeningDay[]) {
  const byDay = new Map(days.map((item) => [item.day, item]))
  const end = new Date()
  end.setHours(12, 0, 0, 0)
  const start = new Date(end)
  start.setDate(end.getDate() - 364)
  const activities: Activity[] = []
  for (let index = 0; index < 365; index++) {
    const date = new Date(start)
    date.setDate(start.getDate() + index)
    const key = dayKey(date)
    const plays = byDay.get(key)?.plays ?? 0
    activities.push({ date: key, count: plays, level: activityLevel(plays) })
  }
  return activities
}

function useCalendarColorScheme() {
  const [theme] = useTheme()
  const [systemDark, setSystemDark] = useState(false)
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const update = () => setSystemDark(media.matches)
    update()
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])
  return theme === 'dark' || (theme === 'system' && systemDark) ? 'dark' : 'light'
}

function SyncedPlaylistCard({
  playlist,
  onOpen,
  onPlay
}: {
  playlist: AggregatePlaylist
  onOpen: () => void
  onPlay: () => void
}) {
  return (
    <article className="library-cover-card">
      <div className="library-cover-art">
        <button
          className="library-cover-open"
          onClick={onOpen}
          aria-label={`打开 ${playlist.name}`}
        >
          <AggregateCover playlist={playlist} />
        </button>
        <ActionButton
          size="icon-lg"
          className="library-cover-play"
          aria-label={`播放 ${playlist.name}`}
          title="播放整个聚合歌单"
          onClick={onPlay}
        >
          <Play aria-hidden="true" />
        </ActionButton>
      </div>
      <button className="library-cover-title playlist-title" onClick={onOpen} title={playlist.name}>
        {playlist.name}
      </button>
      <p className="library-cover-subtitle">聚合歌单 · {playlist.trackCount} 首</p>
    </article>
  )
}

export function NonsAccountSettings() {
  const account = useNonsAccount()
  const sync = useNonsAccountSync()
  const { playlists } = useAggregateLibrary()
  const { navigate } = useMusicNavigation()
  const colorScheme = useCalendarColorScheme()
  const [pendingBind, setPendingBind] = useState<NonsAccountProvider | null>(null)
  const [pendingDisplay, setPendingDisplay] = useState<NonsAccountProvider | null>(null)
  const [pendingLogout, setPendingLogout] = useState(false)
  const [confirmLogoutOpen, setConfirmLogoutOpen] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  const [profileName, setProfileName] = useState('')
  const [profileAvatar, setProfileAvatar] = useState('')
  const [pendingProfile, setPendingProfile] = useState(false)
  const [profileError, setProfileError] = useState('')
  const avatarInputRef = useRef<HTMLInputElement | null>(null)
  const [localError, setLocalError] = useState('')
  const [playlistQuery, setPlaylistQuery] = useState('')
  const user = account.status === 'authenticated' ? account.user : null

  useEffect(() => {
    if (pendingBind && user?.providers.includes(pendingBind)) setPendingBind(null)
    if (pendingDisplay && user?.provider === pendingDisplay) setPendingDisplay(null)
    if (account.status === 'authenticated' && account.error) {
      setPendingBind(null)
      setPendingDisplay(null)
    }
  }, [account, pendingBind, pendingDisplay, user])

  const aggregatePlaylists = useMemo(
    () => playlists.filter((playlist) => playlist.playlistType === 'aggregate'),
    [playlists]
  )
  const visiblePlaylists = useMemo(() => {
    const query = playlistQuery.trim().toLocaleLowerCase()
    if (!query) return aggregatePlaylists
    return aggregatePlaylists.filter((playlist) =>
      playlist.name.toLocaleLowerCase().includes(query)
    )
  }, [aggregatePlaylists, playlistQuery])
  const listeningDays = sync.data?.listeningDays ?? []
  const calendar = useMemo(() => buildCalendar(listeningDays), [listeningDays])
  const secondsByDay = useMemo(
    () => new Map(listeningDays.map((item) => [item.day, item.seconds])),
    [listeningDays]
  )
  const calendarTotals = useMemo(
    () =>
      calendar.reduce(
        (total, activity) => ({
          plays: total.plays + activity.count,
          seconds: total.seconds + (secondsByDay.get(activity.date) ?? 0)
        }),
        { plays: 0, seconds: 0 }
      ),
    [calendar, secondsByDay]
  )

  if (!user) return null
  const busy =
    pendingBind !== null || pendingDisplay !== null || pendingLogout || pendingProfile
  const isCustom = user.provider === 'custom'
  const boundCount = user.providers.length

  function openProfileEditor() {
    if (!user) return
    setProfileName(user.displayName)
    setProfileAvatar(user.avatar ?? '')
    setProfileError('')
    setProfileOpen(true)
  }

  async function handleAvatarPick(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (!file.type.startsWith('image/')) {
      setProfileError('请选择图片文件')
      return
    }
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result ?? ''))
        reader.onerror = () => reject(new Error('读取图片失败'))
        reader.readAsDataURL(file)
      })
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image()
        el.onload = () => resolve(el)
        el.onerror = () => reject(new Error('无法解析该图片'))
        el.src = dataUrl
      })
      const maxSize = 256
      const scale = Math.min(1, maxSize / Math.max(img.width, img.height))
      const width = Math.max(1, Math.round(img.width * scale))
      const height = Math.max(1, Math.round(img.height * scale))
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('无法压缩头像图片')
      ctx.drawImage(img, 0, 0, width, height)
      const webp = canvas.toDataURL('image/webp', 0.85)
      setProfileAvatar(webp.length <= 250 * 1024 ? webp : canvas.toDataURL('image/jpeg', 0.78))
      setProfileError('')
    } catch (cause) {
      reportCaughtError('app/src/features/account/nons-account-settings.tsx', cause)
      setProfileError(cause instanceof Error ? cause.message : String(cause))
    }
  }

  async function saveProfile(event: FormEvent) {
    event.preventDefault()
    if (pendingProfile) return
    const nextName = profileName.trim()
    if (!nextName) {
      setProfileError('昵称不能为空')
      return
    }
    setPendingProfile(true)
    setProfileError('')
    try {
      await updateCustomServerProfile(nextName, profileAvatar.trim() || null)
      setProfileOpen(false)
    } catch (cause) {
      reportCaughtError('app/src/features/account/nons-account-settings.tsx', cause)
      setProfileError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setPendingProfile(false)
    }
  }

  async function unbind() {
    if (busy) return
    setPendingLogout(true)
    setLocalError('')
    clearNonsAccountError()
    try {
      await unbindCustomServer()
      resetNonsSync()
      setConfirmLogoutOpen(false)
    } catch (cause) {
      reportCaughtError('app/src/features/account/nons-account-settings.tsx', cause)
      setLocalError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setPendingLogout(false)
    }
  }

  async function bind(provider: NonsAccountProvider) {
    if (busy) return
    setPendingBind(provider)
    setLocalError('')
    clearNonsAccountError()
    try {
      await bindNonsProvider(provider)
    } catch (cause) {
      reportCaughtError('app/src/features/account/nons-account-settings.tsx', cause)
      setLocalError(cause instanceof Error ? cause.message : String(cause))
      setPendingBind(null)
    }
  }

  async function display(provider: NonsAccountProvider) {
    if (busy) return
    setPendingDisplay(provider)
    setLocalError('')
    clearNonsAccountError()
    try {
      await setNonsDisplayProvider(provider)
    } catch (cause) {
      reportCaughtError('app/src/features/account/nons-account-settings.tsx', cause)
      setLocalError(cause instanceof Error ? cause.message : String(cause))
      setPendingDisplay(null)
    }
  }

  const message = localError || account.error || sync.error
  return (
    <>
      <section
        className="flex flex-col gap-5 rounded-lg bg-muted/40 p-6"
        aria-label="当前 Nons 账号"
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <div className="flex min-w-0 flex-1 items-center gap-4">
            <span className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-full bg-muted">
              {user.avatar ? (
                <img src={user.avatar} alt="" className="size-full object-cover" />
              ) : (
                <UserRound className="size-7 text-muted-foreground" aria-hidden="true" />
              )}
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="truncate text-xl font-bold">{user.displayName}</h2>
              <p className="mt-1 text-xs text-muted-foreground">
                {isCustom
                  ? '当前通过自定义服务器同步'
                  : `当前显示 ${nonsProviderLabel(user.provider)} 资料`}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {isCustom ? (
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={openProfileEditor}
              >
                <Pencil className="size-3.5" aria-hidden="true" />
                编辑资料
              </Button>
            ) : null}
            <Button
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => setConfirmLogoutOpen(true)}
            >
              <Unlink className="size-3.5" aria-hidden="true" />
              解绑
            </Button>
          </div>
        </div>
        {!isCustom ? (
          <div className="grid gap-3 sm:grid-cols-2">
          {providers.map((provider) => {
            const bound = user.providers.includes(provider.id)
            const displayed = user.provider === provider.id
            const canBind = !bound && boundCount === 1
            return (
              <div
                key={provider.id}
                className="flex items-center gap-3 rounded-xl border border-border px-4 py-3"
              >
                <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted">
                  <NonsOAuthProviderIcon provider={provider.id} className="size-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2 text-sm font-semibold">
                    {provider.label}
                  </span>
                  {!bound && (
                    <span className="mt-1 block text-xs text-muted-foreground">
                      {canBind ? '可绑定到当前 Nons 账号' : '请先绑定另一个平台'}
                    </span>
                  )}
                </span>
                {bound && (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={busy || displayed}
                    onClick={() => void display(provider.id)}
                  >
                    {pendingDisplay === provider.id && (
                      <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                    )}
                    {displayed ? '使用中' : '设为显示'}
                  </Button>
                )}
                {canBind && (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={busy}
                    onClick={() => void bind(provider.id)}
                  >
                    {pendingBind === provider.id && (
                      <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                    )}
                    绑定
                  </Button>
                )}
              </div>
            )
          })}
        </div>
        ) : null}
        {message ? (
          <p role="alert" className="text-sm text-destructive">
            {message}
          </p>
        ) : null}
        {profileOpen ? (
          <Dialog open={profileOpen} onOpenChange={setProfileOpen}>
            <DialogContent className="sm:max-w-md">
              <DialogHeader>
                <DialogTitle>编辑自定义服务器资料</DialogTitle>
                <DialogDescription>
                  保存后将同步到你的服务器，其他设备登录或刷新后会自动更新。
                </DialogDescription>
              </DialogHeader>
              <form onSubmit={(event) => void saveProfile(event)} className="flex flex-col gap-4">
                <div className="flex items-center gap-4">
                  <span className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-full bg-muted">
                    {profileAvatar.trim() ? (
                      <img
                        src={profileAvatar.trim()}
                        alt=""
                        className="size-full object-cover"
                      />
                    ) : (
                      <UserRound className="size-7 text-muted-foreground" aria-hidden="true" />
                    )}
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      ref={avatarInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif"
                      className="hidden"
                      onChange={(event) => void handleAvatarPick(event)}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={pendingProfile}
                      onClick={() => avatarInputRef.current?.click()}
                    >
                      <Upload className="size-3.5" aria-hidden="true" />
                      选择图片
                    </Button>
                    {profileAvatar.trim() ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={pendingProfile}
                        onClick={() => setProfileAvatar('')}
                      >
                        清除头像
                      </Button>
                    ) : null}
                  </div>
                </div>
                <label className="flex flex-col gap-1.5 text-sm">
                  <span className="font-medium">昵称</span>
                  <Input
                    value={profileName}
                    maxLength={80}
                    onChange={(event) => setProfileName(event.target.value)}
                    disabled={pendingProfile}
                    required
                  />
                </label>
                <label className="flex flex-col gap-1.5 text-sm">
                  <span className="font-medium">头像链接（可选，或使用上方本地图片）</span>
                  <Input
                    type="text"
                    placeholder="https://example.com/avatar.png"
                    value={profileAvatar.startsWith('data:') ? '' : profileAvatar}
                    onChange={(event) => setProfileAvatar(event.target.value)}
                    disabled={pendingProfile}
                  />
                </label>
                {profileError ? (
                  <p role="alert" className="text-sm text-destructive">
                    {profileError}
                  </p>
                ) : null}
                <DialogFooter>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={pendingProfile}
                    onClick={() => setProfileOpen(false)}
                  >
                    取消
                  </Button>
                  <Button type="submit" disabled={pendingProfile}>
                    {pendingProfile ? (
                      <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                    ) : null}
                    保存
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        ) : null}
        {confirmLogoutOpen ? (
          <Dialog open={confirmLogoutOpen} onOpenChange={setConfirmLogoutOpen}>
            <DialogContent className="sm:max-w-sm">
              <DialogHeader>
                <DialogTitle>{isCustom ? '解绑自定义服务器？' : '解绑 Nons 账号？'}</DialogTitle>
                <DialogDescription>
                  {isCustom
                    ? '解绑后将立即关闭同步、清除已保存的服务器地址与令牌，并删除本地已同步的聚合歌单数据（不影响纯本地歌单）。'
                    : '解绑后将立即关闭同步、清除本地登录凭证，并删除本地已同步的聚合歌单数据（不影响纯本地歌单及云端账号数据）。'}
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button
                  variant="outline"
                  disabled={pendingLogout}
                  onClick={() => setConfirmLogoutOpen(false)}
                >
                  取消
                </Button>
                <Button
                  variant="destructive"
                  disabled={pendingLogout}
                  onClick={() => void unbind()}
                >
                  {pendingLogout ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  ) : null}
                  确认解绑
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        ) : null}
      </section>

      <section className="flex flex-col gap-5" aria-label="同步信息">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-xl font-bold">同步信息</h2>
          <p className="mr-auto text-sm text-muted-foreground">
            {sync.status === 'syncing'
              ? '正在同步聚合歌单与听歌记录…'
              : sync.syncedAt
                ? `上次同步：${new Date(sync.syncedAt).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}`
                : '登录后自动同步聚合歌单与听歌记录'}
          </p>
          <Button
            variant="outline"
            size="sm"
            disabled={sync.status === 'syncing'}
            onClick={() => void refreshNonsSync()}
          >
            <RefreshCw
              className={sync.status === 'syncing' ? 'animate-spin' : undefined}
              aria-hidden="true"
            />
            立即同步
          </Button>
        </div>

        <section className="rounded-lg bg-muted/40 p-6" aria-label="已同步的聚合歌单">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold">已同步的聚合歌单</h3>
              <p className="mt-1 text-xs text-muted-foreground">
                共 {aggregatePlaylists.length} 个，自动保持最新
              </p>
            </div>
            <div className="relative w-full sm:w-64">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                aria-label="搜索聚合歌单"
                placeholder="搜索聚合歌单"
                value={playlistQuery}
                onChange={(event) => setPlaylistQuery(event.target.value)}
                className="pl-9"
              />
            </div>
          </div>
          {visiblePlaylists.length ? (
            <div className="nons-account-playlists mt-5">
              {visiblePlaylists.map((playlist) => (
                <SyncedPlaylistCard
                  key={playlist.id}
                  playlist={playlist}
                  onOpen={() => navigate('aggregate-playlist', '', aggregateCollection(playlist))}
                  onPlay={() =>
                    void playAggregate(playlist.id).catch((cause) =>
                      reportCaughtError('app/src/features/account/nons-account-settings.tsx', cause)
                    )
                  }
                />
              ))}
            </div>
          ) : (
            <p className="mt-5 text-sm text-muted-foreground">
              {playlistQuery.trim() ? '没有匹配的聚合歌单' : '暂无已同步的聚合歌单'}
            </p>
          )}
        </section>

        <section className="rounded-lg bg-muted/40 p-6" aria-label="听歌记录">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold">听歌记录</h3>
              <p className="mt-1 text-xs text-muted-foreground">过去一年的每日播放记录</p>
            </div>
            <p className="text-xs text-muted-foreground">
              {`过去一年共 ${calendarTotals.plays} 次播放，累计 ${formatListeningDuration(calendarTotals.seconds)}`}
            </p>
          </div>
          <div className="mt-5 overflow-x-auto pb-1">
            <ActivityCalendar
              data={calendar}
              colorScheme={colorScheme}
              labels={calendarLabels}
              theme={calendarTheme}
              weekStart={1}
              showWeekdayLabels={['mon', 'wed', 'fri']}
              showTotalCount={false}
              blockSize={12}
              blockMargin={4}
              blockRadius={3}
              fontSize={12}
              tooltips={{
                activity: {
                  text: (activity) =>
                    `${activity.date} · ${activity.count} 次播放 · ${formatListeningDuration(
                      secondsByDay.get(activity.date) ?? 0
                    )}`
                },
                colorLegend: { text: (level) => `活跃等级 ${level}` }
              }}
            />
          </div>
        </section>
      </section>
    </>
  )
}
