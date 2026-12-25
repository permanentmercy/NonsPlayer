import { Loader2 } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { motion } from 'motion/react'
import { Button } from '@/components/ui/button'
import { Card, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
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
import {
  clearNonsAccountError,
  loadCustomServerUrl,
  signInWithCustomServer,
  startNonsSignIn,
  useNonsAccount
} from './nons-account-store'
import { NonsOAuthProviderIcon, type NonsAccountProvider } from './nons-oauth-provider'

const providers: { id: NonsAccountProvider; label: string }[] = [
  { id: 'google', label: '通过 Google 登录' },
  { id: 'github', label: '通过 Github 登录' },
  { id: 'custom', label: '通过自定义服务器登录' }
]

function CustomServerLoginDialog({
  open,
  onOpenChange
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const [serverUrl, setServerUrl] = useState('')
  const [token, setToken] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!open) return
    setError('')
    let cancelled = false
    void loadCustomServerUrl().then((saved) => {
      if (!cancelled && saved) setServerUrl((current) => current || saved)
    })
    return () => {
      cancelled = true
    }
  }, [open])

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (submitting) return
    const trimmedUrl = serverUrl.trim()
    if (!trimmedUrl) {
      setError('请输入服务器地址')
      return
    }
    setSubmitting(true)
    setError('')
    clearNonsAccountError()
    try {
      await signInWithCustomServer(trimmedUrl, token.trim())
      onOpenChange(false)
    } catch (cause) {
      reportCaughtError('app/src/features/account/nons-login-card.tsx', cause)
      setError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>通过自定义服务器登录</DialogTitle>
          <DialogDescription>
            输入兼容 Nons 同步协议的服务器地址；若服务器启用了令牌认证，请填写访问令牌。
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={(event) => void handleSubmit(event)} className="flex flex-col gap-4">
          <label className="flex flex-col gap-1.5 text-sm">
            <span className="font-medium">服务器地址</span>
            <Input
              type="url"
              placeholder="https://sync.example.com"
              value={serverUrl}
              onChange={(event) => setServerUrl(event.target.value)}
              disabled={submitting}
              autoComplete="url"
              required
            />
          </label>
          <label className="flex flex-col gap-1.5 text-sm">
            <span className="font-medium">访问令牌（可选）</span>
            <Input
              type="password"
              placeholder="未开启令牌认证可留空"
              value={token}
              onChange={(event) => setToken(event.target.value)}
              disabled={submitting}
              autoComplete="off"
            />
          </label>
          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={submitting}
              onClick={() => onOpenChange(false)}
            >
              取消
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
              连接并登录
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function NonsOAuthButtons() {
  const account = useNonsAccount()
  const [pending, setPending] = useState<NonsAccountProvider | null>(null)
  const [error, setError] = useState('')
  const [customOpen, setCustomOpen] = useState(false)

  useEffect(() => {
    if (pending && account.status === 'authenticated') setPending(null)
    if (pending && account.status === 'anonymous' && account.error) setPending(null)
  }, [account.error, account.status, pending])

  async function signIn(provider: NonsAccountProvider) {
    if (provider === 'custom') {
      setError('')
      clearNonsAccountError()
      setCustomOpen(true)
      return
    }
    if (pending) return
    setPending(provider)
    setError('')
    clearNonsAccountError()
    try {
      await startNonsSignIn(provider)
    } catch (cause) {
      reportCaughtError('app/src/features/account/nons-login-card.tsx', cause)
      setError(cause instanceof Error ? cause.message : String(cause))
      setPending(null)
    }
  }

  const message = error || (account.status === 'anonymous' ? account.error : '')
  return (
    <div className="flex w-full flex-col gap-2">
      <div className="flex w-full flex-col gap-2">
        {providers.map((provider) => (
          <Button
            key={provider.id}
            type="button"
            variant="outline"
            className="h-12 w-full justify-center gap-2 rounded-lg shadow-sm"
            disabled={pending !== null}
            onClick={() => void signIn(provider.id)}
          >
            {pending === provider.id ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <NonsOAuthProviderIcon provider={provider.id} className="size-4" />
            )}
            {provider.label}
          </Button>
        ))}
      </div>
      {message ? (
        <p role="alert" className="text-sm text-destructive">
          {message}
        </p>
      ) : null}
      {customOpen ? (
        <CustomServerLoginDialog open={customOpen} onOpenChange={setCustomOpen} />
      ) : null}
    </div>
  )
}

export function NonsLoginCard() {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className="w-full max-w-md"
    >
      <Card className="w-full gap-0 rounded-3xl border border-border bg-card p-0 shadow-2xl ring-0">
        <CardHeader className="p-8 pb-5 sm:p-10 sm:pb-6">
          <CardTitle className="text-[1.75rem] font-bold">登录 Nons</CardTitle>
          <CardDescription className="text-sm">使用第三方账号继续</CardDescription>
        </CardHeader>
        <CardFooter className="flex-col gap-3 bg-transparent px-8 pb-8 pt-2 sm:px-10 sm:pb-10 sm:pt-3">
          <NonsOAuthButtons />
        </CardFooter>
      </Card>
    </motion.div>
  )
}
