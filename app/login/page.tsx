import type { Metadata } from 'next'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { LoginForm } from '@/components/login-form'
import { SESSION_COOKIE, verifySessionToken } from '@/lib/auth'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Connexion — Cap Conformité',
  description: 'Accès privé au reporting de conformité du Pôle 1.',
  robots: { index: false, follow: false },
}

const safeNextPath = (value: string | string[] | undefined) => {
  const candidate = Array.isArray(value) ? value[0] : value
  if (!candidate || !candidate.startsWith('/') || candidate.startsWith('//') || candidate.includes('\\')) return '/'
  if (candidate.startsWith('/login') || candidate.startsWith('/api/')) return '/'
  try {
    const url = new URL(candidate, 'https://local.invalid')
    if (url.origin !== 'https://local.invalid') return '/'
    return `${url.pathname}${url.search}${url.hash}`
  } catch {
    return '/'
  }
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[]; expired?: string | string[] }>
}) {
  const cookieStore = await cookies()
  const session = await verifySessionToken(cookieStore.get(SESSION_COOKIE)?.value)
  if (session) redirect('/')
  const params = await searchParams
  const expiredValue = Array.isArray(params.expired) ? params.expired[0] : params.expired
  return <LoginForm nextPath={safeNextPath(params.next)} expired={expiredValue === '1'} />
}
