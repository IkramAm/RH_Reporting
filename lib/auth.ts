export const SESSION_COOKIE = 'cap_conformite_session'

const DEFAULT_TTL_HOURS = 8

export type SessionPayload = {
  sub: string
  iat: number
  exp: number
}

const encoder = new TextEncoder()
const decoder = new TextDecoder()

const bytesToBase64Url = (bytes: Uint8Array) => {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

const base64UrlToBytes = (value: string) => {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/')
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4)
  const binary = atob(padded)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
  return bytes
}

const sessionSecret = () => {
  const secret = process.env.AUTH_SESSION_SECRET
  return secret && secret.length >= 24 ? secret : ''
}

export function sessionTtlSeconds() {
  const hours = Number.parseFloat(process.env.AUTH_SESSION_TTL_HOURS || '')
  if (Number.isFinite(hours) && hours > 0) return Math.max(1, Math.round(hours * 3600))
  return DEFAULT_TTL_HOURS * 3600
}

const sign = async (value: string, secret: string) => {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(value))
  return bytesToBase64Url(new Uint8Array(signature))
}

const constantTimeEqual = (left: string, right: string) => {
  if (left.length !== right.length) return false
  let difference = 0
  for (let index = 0; index < left.length; index += 1) difference |= left.charCodeAt(index) ^ right.charCodeAt(index)
  return difference === 0
}

export async function createSessionToken(username: string) {
  const secret = sessionSecret()
  if (!secret) return null
  const ttlSeconds = sessionTtlSeconds()
  const now = Math.floor(Date.now() / 1000)
  const payload: SessionPayload = { sub: username, iat: now, exp: now + ttlSeconds }
  const encoded = bytesToBase64Url(encoder.encode(JSON.stringify(payload)))
  const signature = await sign(encoded, secret)
  return { token: `${encoded}.${signature}`, expiresAt: payload.exp * 1000, ttlSeconds }
}

export async function verifySessionToken(token: string | undefined | null): Promise<SessionPayload | null> {
  const secret = sessionSecret()
  const expectedUsername = process.env.AUTH_USERNAME
  if (!secret || !expectedUsername || !token) return null
  const parts = token.split('.')
  if (parts.length !== 2) return null
  const [encoded, signature] = parts
  if (!encoded || !signature) return null
  const expectedSignature = await sign(encoded, secret)
  if (!constantTimeEqual(signature, expectedSignature)) return null
  try {
    const payload = JSON.parse(decoder.decode(base64UrlToBytes(encoded))) as Partial<SessionPayload>
    const now = Math.floor(Date.now() / 1000)
    if (typeof payload.sub !== 'string' || payload.sub !== expectedUsername) return null
    if (typeof payload.iat !== 'number' || typeof payload.exp !== 'number') return null
    if (!Number.isFinite(payload.exp) || payload.exp <= now) return null
    if (payload.iat > now + 60) return null
    return { sub: payload.sub, iat: payload.iat, exp: payload.exp }
  } catch {
    return null
  }
}
