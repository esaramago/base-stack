import { afterEach, describe, expect, it, vi } from 'vitest'
import { assertEncryptionConfig, decryptToken, encryptToken } from './crypto'

describe('crypto token encryption', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('encrypts and decrypts tokens round-trip', () => {
    vi.stubEnv('TOKEN_ENCRYPTION_KEY', 'super-secret-production-key-at-least-32-chars')

    const encrypted = encryptToken('my-jwt-token')
    expect(encrypted.startsWith('enc:v1:')).toBe(true)
    expect(encrypted).not.toContain('my-jwt-token')
    expect(decryptToken(encrypted)).toBe('my-jwt-token')
  })

  it('supports key rotation via OLD_TOKEN_ENCRYPTION_KEY', () => {
    vi.stubEnv('TOKEN_ENCRYPTION_KEY', 'old-secret-key-at-least-32-chars-long')
    const encryptedWithOld = encryptToken('rotated-jwt-token')

    vi.stubEnv('TOKEN_ENCRYPTION_KEY', 'new-secret-key-at-least-32-chars-long')
    vi.stubEnv('OLD_TOKEN_ENCRYPTION_KEY', 'old-secret-key-at-least-32-chars-long')

    expect(decryptToken(encryptedWithOld)).toBe('rotated-jwt-token')
  })

  it('throws in production when TOKEN_ENCRYPTION_KEY is missing, too short, or default', () => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('TOKEN_ENCRYPTION_KEY', '')
    vi.stubEnv('ENCRYPTION_KEY', '')
    vi.stubEnv('POCKETBASE_SECRET', '')

    expect(() => assertEncryptionConfig()).toThrow(/TOKEN_ENCRYPTION_KEY/)

    vi.stubEnv('TOKEN_ENCRYPTION_KEY', 'too-short-secret')
    expect(() => assertEncryptionConfig()).toThrow(/TOKEN_ENCRYPTION_KEY/)

    vi.stubEnv('TOKEN_ENCRYPTION_KEY', 'default-token-encryption-secret-key-32')
    expect(() => assertEncryptionConfig()).toThrow(/TOKEN_ENCRYPTION_KEY/)
  })

  it('rejects unencrypted plaintext tokens', () => {
    expect(decryptToken('header.payload.signature')).toBe('')
  })

  it('rejects tokens encrypted with the default insecure fallback key in production', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.stubEnv('NODE_ENV', 'development')
    vi.stubEnv('TOKEN_ENCRYPTION_KEY', '')
    const devEncrypted = encryptToken('forged-token')

    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('TOKEN_ENCRYPTION_KEY', 'real-production-secret-key-minimum-32-chars')

    expect(decryptToken(devEncrypted)).toBe('')
    warnSpy.mockRestore()
  })
})
