import { createHash, scryptSync, timingSafeEqual } from 'node:crypto'

const MIN_MEMORY = 64 * 1024 * 1024

export function verifyPassword(password: string, storedHash: string | undefined): boolean {
  if (!storedHash) return false
  const parts = storedHash.trim().split(':')
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false
  const N = Number(parts[1])
  const r = Number(parts[2])
  const p = Number(parts[3])
  if (![N, r, p].every(Number.isInteger) || N < 1024 || N > 1_048_576 || r < 1 || r > 32 || p < 1 || p > 16) return false
  let salt: Buffer
  let expected: Buffer
  try {
    salt = Buffer.from(parts[4], 'base64url')
    expected = Buffer.from(parts[5], 'base64url')
  } catch {
    return false
  }
  if (salt.length < 8 || expected.length < 16 || expected.length > 128) return false
  try {
    const derived = scryptSync(password, salt, expected.length, { N, r, p, maxmem: Math.max(MIN_MEMORY, 256 * N * r) })
    return derived.length === expected.length && timingSafeEqual(derived, expected)
  } catch {
    return false
  }
}

export function safeEqualText(left: string, right: string): boolean {
  const leftDigest = createHash('sha256').update(left, 'utf8').digest()
  const rightDigest = createHash('sha256').update(right, 'utf8').digest()
  return timingSafeEqual(leftDigest, rightDigest)
}
