import { describe, expect, it, vi, beforeEach } from 'vitest'
import { decryptToken, encryptToken } from '@/lib/server/crypto'

const mockLoadFromCookie = vi.fn()
const mockExportToCookie = vi.fn(() => 'pb_auth=mock-cookie')
const mockClear = vi.fn(() => {
  mockToken = ''
  mockRecord = null
  mockIsValid = false
})
const mockSave = vi.fn((token: string, record: Record<string, unknown> | null) => {
  mockToken = token
  mockRecord = record
})
const mockAuthRefresh = vi.fn()

let mockIsValid = false
let mockToken = ''
let mockRecord: Record<string, unknown> | null = null

vi.mock('pocketbase', () => {
  return {
    default: class MockPocketBase {
      authStore = {
        loadFromCookie: mockLoadFromCookie,
        exportToCookie: mockExportToCookie,
        clear: mockClear,
        save: mockSave,
        get token() {
          return mockToken
        },
        get isValid() {
          return mockIsValid
        },
        get record() {
          return mockRecord
        }
      }
      collection = vi.fn(() => ({
        authRefresh: mockAuthRefresh
      }))
    }
  }
})

import { handle } from './hooks.server'

function createFakeJwt(expSeconds: number): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url')
  const payload = Buffer.from(JSON.stringify({ id: 'user_123', exp: expSeconds })).toString('base64url')
  return `${header}.${payload}.signature`
}

describe('hooks.server handle', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockIsValid = false
    mockToken = ''
    mockRecord = null
  })

  it('does not emit Set-Cookie on unauthenticated requests without a pb_auth cookie', async () => {
    const event = {
      locals: {} as App.Locals,
      request: new Request('http://localhost/')
    } as Parameters<typeof handle>[0]['event']

    const resolve = vi.fn(async () => new Response('ok'))

    const response = await handle({ event, resolve })

    expect(mockLoadFromCookie).toHaveBeenCalledWith('')
    expect(mockAuthRefresh).not.toHaveBeenCalled()
    expect(event.locals.user).toBeNull()
    expect(mockExportToCookie).not.toHaveBeenCalled()
    expect(response.headers.get('set-cookie')).toBeNull()
  })

  it('clears incoming pb_auth cookie when cookie does not yield a valid session', async () => {
    const event = {
      locals: {} as App.Locals,
      request: new Request('http://localhost/', {
        headers: { cookie: 'pb_auth=initial' }
      })
    } as Parameters<typeof handle>[0]['event']

    const resolve = vi.fn(async () => new Response('ok'))

    const response = await handle({ event, resolve })

    expect(mockLoadFromCookie).toHaveBeenCalledWith('pb_auth=initial')
    expect(mockAuthRefresh).not.toHaveBeenCalled()
    expect(event.locals.user).toBeNull()
    expect(mockExportToCookie).toHaveBeenCalledWith(
      expect.objectContaining({
        httpOnly: true,
        sameSite: 'lax'
      })
    )
    expect(response.headers.get('set-cookie')).toBe('pb_auth=mock-cookie')
  })

  it('skips authRefresh and Set-Cookie when decrypted token is not near expiration', async () => {
    const expSeconds = Math.floor(Date.now() / 1000) + 60 * 60 * 24 // 24 hours left
    const rawJwt = createFakeJwt(expSeconds)
    const encryptedIncoming = encryptToken(rawJwt)

    mockLoadFromCookie.mockImplementationOnce(() => {
      mockToken = encryptedIncoming
      mockRecord = { id: 'user_123', email: 'test@example.com' }
      mockIsValid = true
    })

    const event = {
      locals: {} as App.Locals,
      request: new Request('http://localhost/', {
        headers: { cookie: 'pb_auth=encrypted' }
      })
    } as Parameters<typeof handle>[0]['event']

    const resolve = vi.fn(async () => new Response('ok'))

    const response = await handle({ event, resolve })

    expect(mockSave).toHaveBeenCalledTimes(1)
    expect(mockSave).toHaveBeenCalledWith(rawJwt, {
      id: 'user_123',
      email: 'test@example.com'
    })
    expect(mockAuthRefresh).not.toHaveBeenCalled()
    expect(event.locals.user).toEqual({ id: 'user_123', email: 'test@example.com' })
    expect(mockExportToCookie).not.toHaveBeenCalled()
    expect(response.headers.get('set-cookie')).toBeNull()
  })

  it('refreshes near-expiry token and re-encrypts updated token with JWT expiration', async () => {
    const nearExpSeconds = Math.floor(Date.now() / 1000) + 60 // 1 minute left
    const freshExpSeconds = Math.floor(Date.now() / 1000) + 60 * 60 * 24
    const incomingJwt = createFakeJwt(nearExpSeconds)
    const refreshedJwt = createFakeJwt(freshExpSeconds)
    const encryptedIncoming = encryptToken(incomingJwt)

    mockLoadFromCookie.mockImplementationOnce(() => {
      mockToken = encryptedIncoming
      mockRecord = { id: 'user_123', email: 'test@example.com' }
      mockIsValid = true
    })
    mockAuthRefresh.mockImplementationOnce(async () => {
      mockToken = refreshedJwt
    })

    const event = {
      locals: {} as App.Locals,
      request: new Request('http://localhost/', {
        headers: { cookie: 'pb_auth=encrypted' }
      })
    } as Parameters<typeof handle>[0]['event']

    const resolve = vi.fn(async () => new Response('ok'))

    await handle({ event, resolve })

    expect(mockSave).toHaveBeenNthCalledWith(1, incomingJwt, {
      id: 'user_123',
      email: 'test@example.com'
    })
    expect(mockAuthRefresh).toHaveBeenCalledOnce()
    expect(event.locals.user).toEqual({ id: 'user_123', email: 'test@example.com' })

    const outgoingEncrypted = mockSave.mock.calls[1]?.[0] as string
    expect(outgoingEncrypted.startsWith('enc:v1:')).toBe(true)
    expect(decryptToken(outgoingEncrypted)).toBe(refreshedJwt)
    expect(mockExportToCookie).toHaveBeenCalledWith(
      expect.objectContaining({
        httpOnly: true,
        sameSite: 'lax',
        expires: new Date(freshExpSeconds * 1000)
      })
    )
  })

  it('clears authStore if encrypted cookie token cannot be decrypted', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    mockLoadFromCookie.mockImplementationOnce(() => {
      mockToken = 'enc:v1:000000000000000000000000:00000000000000000000000000000000:deadbeef'
      mockRecord = { id: 'user_123' }
      mockIsValid = true
    })

    const event = {
      locals: {} as App.Locals,
      request: new Request('http://localhost/', {
        headers: { cookie: 'pb_auth=tampered' }
      })
    } as Parameters<typeof handle>[0]['event']

    const resolve = vi.fn(async () => new Response('ok'))

    await handle({ event, resolve })

    expect(mockClear).toHaveBeenCalledOnce()
    expect(mockAuthRefresh).not.toHaveBeenCalled()
    expect(event.locals.user).toBeNull()
    warnSpy.mockRestore()
  })

  it('clears authStore if authRefresh returns 401/403', async () => {
    const nearExpSeconds = Math.floor(Date.now() / 1000) + 60
    const rawJwt = createFakeJwt(nearExpSeconds)
    const encryptedIncoming = encryptToken(rawJwt)

    mockLoadFromCookie.mockImplementationOnce(() => {
      mockToken = encryptedIncoming
      mockRecord = { id: 'user_123' }
      mockIsValid = true
    })
    mockAuthRefresh.mockRejectedValueOnce(Object.assign(new Error('Unauthorized'), { status: 401 }))

    const event = {
      locals: {} as App.Locals,
      request: new Request('http://localhost/', {
        headers: { cookie: 'pb_auth=encrypted' }
      })
    } as Parameters<typeof handle>[0]['event']

    const resolve = vi.fn(async () => new Response('ok'))

    const response = await handle({ event, resolve })

    expect(mockAuthRefresh).toHaveBeenCalledOnce()
    expect(mockClear).toHaveBeenCalledOnce()
    expect(event.locals.user).toBeNull()
    expect(response.headers.get('set-cookie')).toBe('pb_auth=mock-cookie')
  })

  it('preserves authStore on transient authRefresh errors', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const nearExpSeconds = Math.floor(Date.now() / 1000) + 60
    const rawJwt = createFakeJwt(nearExpSeconds)
    const encryptedIncoming = encryptToken(rawJwt)

    mockLoadFromCookie.mockImplementationOnce(() => {
      mockToken = encryptedIncoming
      mockRecord = { id: 'user_123', email: 'test@example.com' }
      mockIsValid = true
    })
    mockAuthRefresh.mockRejectedValueOnce(Object.assign(new Error('Service unavailable'), { status: 503 }))

    const event = {
      locals: {} as App.Locals,
      request: new Request('http://localhost/', {
        headers: { cookie: 'pb_auth=encrypted' }
      })
    } as Parameters<typeof handle>[0]['event']

    const resolve = vi.fn(async () => new Response('ok'))

    await handle({ event, resolve })

    expect(mockAuthRefresh).toHaveBeenCalledOnce()
    expect(mockClear).not.toHaveBeenCalled()
    expect(event.locals.user).toEqual({ id: 'user_123', email: 'test@example.com' })
    warnSpy.mockRestore()
  })

  it('appends auth cookie on login without overwriting existing set-cookie headers', async () => {
    const newJwt = createFakeJwt(Math.floor(Date.now() / 1000) + 3600)
    const event = {
      locals: {} as App.Locals,
      request: new Request('http://localhost/')
    } as Parameters<typeof handle>[0]['event']

    const resolve = vi.fn(async () => {
      mockToken = newJwt
      mockRecord = { id: 'user_123' }
      mockIsValid = true
      const res = new Response('ok')
      res.headers.set('set-cookie', 'session=123; Path=/')
      return res
    })

    const response = await handle({ event, resolve })

    const setCookies = response.headers.getSetCookie()
    expect(setCookies).toEqual(['session=123; Path=/', 'pb_auth=mock-cookie'])
  })
})
