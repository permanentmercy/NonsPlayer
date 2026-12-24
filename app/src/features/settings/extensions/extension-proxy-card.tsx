import { useEffect, useState, type FormEvent } from 'react'
import { isTauri } from '@tauri-apps/api/core'
import { Loader2, Network } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { nativeCall, errorText } from '@/lib/player'
import { reportCaughtError } from '@/lib/diagnostics'

export function ExtensionProxyCard() {
  const [proxyUrl, setProxyUrl] = useState('')
  const [savedUrl, setSavedUrl] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [isError, setIsError] = useState(false)

  useEffect(() => {
    if (!isTauri()) return
    let disposed = false
    void nativeCall<string>('extension_proxy_get')
      .then((value) => {
        if (disposed) return
        setProxyUrl(value)
        setSavedUrl(value)
      })
      .catch((cause) => {
        reportCaughtError('app/src/features/settings/extensions/extension-proxy-card.tsx', cause, {
          level: 'warn'
        })
      })
    return () => {
      disposed = true
    }
  }, [])

  async function save(nextValue: string) {
    if (busy || !isTauri()) return
    setBusy(true)
    setMessage('')
    setIsError(false)
    try {
      const saved = await nativeCall<string>('extension_proxy_set', { proxyUrl: nextValue })
      setProxyUrl(saved)
      setSavedUrl(saved)
      setMessage(saved ? '已保存，适配器和插件下载将通过此代理' : '已清除，将使用系统默认网络')
    } catch (cause) {
      reportCaughtError('app/src/features/settings/extensions/extension-proxy-card.tsx', cause)
      setIsError(true)
      setMessage(errorText(cause))
    } finally {
      setBusy(false)
    }
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    void save(proxyUrl)
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="flex flex-col gap-2 rounded-lg border border-border bg-muted/20 p-3"
    >
      <div className="flex items-center gap-2 text-xs font-medium">
        <Network className="size-3.5 text-muted-foreground" aria-hidden="true" />
        <span>下载代理（仅用于适配器与插件索引/下载）</span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Input
          className="min-w-0 flex-1"
          type="text"
          placeholder="留空使用系统默认，例如 http://192.168.1.1:7893"
          value={proxyUrl}
          disabled={busy || !isTauri()}
          onChange={(event) => setProxyUrl(event.target.value)}
        />
        <Button type="submit" size="sm" disabled={busy || !isTauri()}>
          {busy ? <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> : null}
          保存
        </Button>
        {savedUrl ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy || !isTauri()}
            onClick={() => void save('')}
          >
            清除
          </Button>
        ) : null}
      </div>
      {message ? (
        <p
          role={isError ? 'alert' : 'status'}
          className={`text-xs ${isError ? 'text-destructive' : 'text-muted-foreground'}`}
        >
          {message}
        </p>
      ) : null}
    </form>
  )
}
