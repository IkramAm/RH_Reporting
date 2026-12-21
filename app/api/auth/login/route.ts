import { NextResponse, type NextRequest } from 'next/server'
import { createSessionToken, SESSION_COOKIE } from '@/lib/auth'
import { safeEqualText, verifyPassword } from '@/lib/auth-password'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const MAX_ATTEMPTS = 8
const WINDOW_MS = 15 * 60 * 1000
const attempts = new Map<string, { count: number; resetAt: number }>()

const clientKey = (request: NextRequest) => {
  const forwarded = request.headers.get('x-forwarded-for')
  if (forwarded) return forwarded.split(',')[0].trim() || 'unknown'
  return request.headers.get('x-real-ip') || 'unknown'
}

const json = (body: unknown, status: number, extraHeaders?: Record<string, string>) =>
  NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store', ...extraHeaders } })

export async function POST(request: NextRequest) {
  const key = clientKey(request)
  const now = Date.now()
  const current = attempts.get(key)
  if (current && current.resetAt > now && current.count >= MAX_ATTEMPTS) {
    const retryAfter = Math.max(1, Math.ceil((current.resetAt - now) / 1000))
    return json({ error: 'Trop de tentatives. Réessayez dans quelques minutes.' }, 429, { 'Retry-After': String(retryAfter) })
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return json({ error: 'Requête invalide.' }, 400)
  }
  const payload = (body && typeof body === 'object' ? body : {}) as { username?: unknown; password?: unknown }
  const username = typeof payload.username === 'string' ? payload.username.trim() : ''
  const password = typeof payload.password === 'string' ? payload.password : ''
  if (!username || !password || username.length > 200 || password.length > 1024) {
    return json({ error: 'Identifiant ou mot de passe incorrect.' }, 401)
  }

  const expectedUsername = (process.env.AUTH_USERNAME || '').trim()
  const storedHash = process.env.AUTH_PASSWORD_HASH
  if (!expectedUsername || !storedHash || !process.env.AUTH_SESSION_SECRET) {
    return json({ error: 'Service d’authentification indisponible.' }, 503)
  }

  const usernameOk = safeEqualText(username, expectedUsername)
  const passwordOk = verifyPassword(password, storedHash)
  if (!usernameOk || !passwordOk) {
    const next = current && current.resetAt > now
      ? { count: current.count + 1, resetAt: current.resetAt }
      : { count: 1, resetAt: now + WINDOW_MS }
    attempts.set(key, next)
    if (attempts.size > 5000) {
      for (const [entryKey, entry] of attempts) if (entry.resetAt <= now) attempts.delete(entryKey)
    }
    await new Promise(resolve => setTimeout(resolve, 450))
    return json({ error: 'Identifiant ou mot de passe incorrect.' }, 401)
  }

  const session = await createSessionToken(expectedUsername)
  if (!session) return json({ error: 'Service d’authentification indisponible.' }, 503)
  attempts.delete(key)
  const response = json({ ok: true, expiresAt: session.expiresAt }, 200)
  response.cookies.set({
    name: SESSION_COOKIE,
    value: session.token,
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/',
    maxAge: session.ttlSeconds,
  })
  return response
}
