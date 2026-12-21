import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { ReportingDashboard } from '@/components/reporting-dashboard'
import { SESSION_COOKIE, verifySessionToken } from '@/lib/auth'

export const dynamic = 'force-dynamic'

export default async function Page() {
  const cookieStore = await cookies()
  const session = await verifySessionToken(cookieStore.get(SESSION_COOKIE)?.value)
  if (!session) redirect('/login')
  return <ReportingDashboard sessionExpiresAt={session.exp * 1000} />
}
