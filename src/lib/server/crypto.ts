import crypto from 'node:crypto'
import { building } from '$app/environment'

const DEFAULT_INSECURE_SECRET = 'default-token-encryption-secret-key-32'
const MIN_SECRET_LENGTH = 32
const ALGORITHM = 'aes-256-gcm'
const IV_LENGTH = 12
const AUTH_TAG_LENGTH = 16

function getConfiguredSecret(): string | undefined {
  return (
    process.env.TOKEN_ENCRYPTION_KEY?.trim() ||
    process.env.ENCRYPTION_KEY?.trim() ||
    process.env.POCKETBASE_SECRET?.trim() ||
    undefined
  )
}

function deriveKey(secret: string): Buffer {
  return crypto.createHash('sha256').update(secret).digest()
}

export function assertEncryptionConfig(): void {
  if (building) return

  const secret = getConfiguredSecret()

  if (process.env.NODE_ENV === 'production') {
    if (!secret || secret.length < MIN_SECRET_LENGTH || secret === DEFAULT_INSECURE_SECRET) {
      throw new Error(
        `TOKEN_ENCRYPTION_KEY environment variable is required in production, must be at least ${MIN_SECRET_LENGTH} characters, and cannot use the default fallback key.`
      )
    }
  }
}

function getEncryptionKey(): Buffer {
  assertEncryptionConfig()
  const secret = getConfiguredSecret()
  return deriveKey(secret || DEFAULT_INSECURE_SECRET)
}

function getCandidateKeys(): Buffer[] {
  const keys: Buffer[] = []
  const seen = new Set<string>()

  const addSecret = (secret?: string | null) => {
    const normalized = secret?.trim()
    if (!normalized) return
    if (process.env.NODE_ENV === 'production' && normalized === DEFAULT_INSECURE_SECRET) return
    const key = deriveKey(normalized)
    const hex = key.toString('hex')
    if (!seen.has(hex)) {
      seen.add(hex)
      keys.push(key)
    }
  }

  // 1. Current primary key
  try {
    const primary = getEncryptionKey()
    const hex = primary.toString('hex')
    seen.add(hex)
    keys.push(primary)
  } catch {
    // Primary key not configured; evaluate remaining valid candidates
  }

  // 2. Configured and rotated keys
  addSecret(process.env.TOKEN_ENCRYPTION_KEY)
  addSecret(process.env.ENCRYPTION_KEY)
  addSecret(process.env.OLD_TOKEN_ENCRYPTION_KEY)
  addSecret(process.env.PREVIOUS_TOKEN_ENCRYPTION_KEY)
  addSecret(process.env.POCKETBASE_SECRET)

  // 3. Development fallback key (never accepted in production)
  if (process.env.NODE_ENV !== 'production') {
    addSecret(DEFAULT_INSECURE_SECRET)
  }

  return keys
}

export function encryptToken(token: string): string {
  if (!token) return ''
  if (token.startsWith('enc:v1:')) return token
  const key = getEncryptionKey()
  const iv = crypto.randomBytes(IV_LENGTH)
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv)
  const encrypted = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()
  return `enc:v1:${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`
}

export function decryptToken(value: string | null | undefined): string {
  if (!value || !value.startsWith('enc:v1:')) {
    return ''
  }

  try {
    const parts = value.split(':')
    if (parts.length !== 5) return ''
    const [, , ivHex, tagHex, encryptedHex] = parts
    const iv = Buffer.from(ivHex, 'hex')
    const tag = Buffer.from(tagHex, 'hex')
    if (iv.length !== IV_LENGTH || tag.length !== AUTH_TAG_LENGTH) return ''
    const encrypted = Buffer.from(encryptedHex, 'hex')

    const candidateKeys = getCandidateKeys()
    for (const key of candidateKeys) {
      try {
        const decipher = crypto.createDecipheriv(ALGORITHM, key, iv)
        decipher.setAuthTag(tag)
        const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()])
        return decrypted.toString('utf8')
      } catch {
        // Try next candidate key
      }
    }

    console.warn('Failed to decrypt authentication token: no matching encryption key found.')
    return ''
  } catch (err) {
    console.warn('Failed to decrypt authentication token:', err)
    return ''
  }
}
