import { NextResponse, type NextRequest } from 'next/server'
import { SESSION_COOKIE, verifySessionToken } from '@/lib/auth'

const PUBLIC_PATHS = new Set(['/login', '/login/', '/api/auth/login', '/api/auth/logout'])

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl
  const token = request.cookies.get(SESSION_COOKIE)?.value
  const session = await verifySessionToken(token)

  if (PUBLIC_PATHS.has(pathname)) {
    if (pathname.startsWith('/login') && session) return NextResponse.redirect(new URL('/', request.url))
    return NextResponse.next()
  }

  if (session) return NextResponse.next()

  if (pathname.startsWith('/api/')) {
    return NextResponse.json({ error: 'Authentification requise.' }, { status: 401, headers: { 'Cache-Control': 'no-store' } })
  }

  const loginUrl = new URL('/login', request.url)
  if (pathname !== '/' || search) loginUrl.searchParams.set('next', `${pathname}${search}`)
  const response = NextResponse.redirect(loginUrl)
  response.headers.set('Cache-Control', 'no-store')
  return response
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|_vercel|favicon.ico|icon|apple-icon|placeholder|robots.txt|sitemap.xml).*)'],
}
