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

  it('loads auth state from cookie and sets HttpOnly response cookie when unauthenticated', async () => {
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

  it('decrypts incoming token, refreshes auth, and re-encrypts token with JWT expiration', async () => {
    const expSeconds = 1893456000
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

    await handle({ event, resolve })

    expect(mockSave).toHaveBeenNthCalledWith(1, rawJwt, {
      id: 'user_123',
      email: 'test@example.com'
    })
    expect(mockAuthRefresh).toHaveBeenCalledOnce()
    expect(event.locals.user).toEqual({ id: 'user_123', email: 'test@example.com' })

    const outgoingEncrypted = mockSave.mock.calls[1]?.[0] as string
    expect(outgoingEncrypted.startsWith('enc:v1:')).toBe(true)
    expect(decryptToken(outgoingEncrypted)).toBe(rawJwt)
    expect(mockExportToCookie).toHaveBeenCalledWith(
      expect.objectContaining({
        httpOnly: true,
        sameSite: 'lax',
        expires: new Date(expSeconds * 1000)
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

  it('clears authStore if authRefresh fails', async () => {
    mockIsValid = true
    mockAuthRefresh.mockRejectedValueOnce(new Error('Token expired'))

    const event = {
      locals: {} as App.Locals,
      request: new Request('http://localhost/')
    } as Parameters<typeof handle>[0]['event']

    const resolve = vi.fn(async () => new Response('ok'))

    await handle({ event, resolve })

    expect(mockAuthRefresh).toHaveBeenCalledOnce()
    expect(mockClear).toHaveBeenCalledOnce()
  })

  it('appends auth cookie without overwriting existing set-cookie headers', async () => {
    const event = {
      locals: {} as App.Locals,
      request: new Request('http://localhost/')
    } as Parameters<typeof handle>[0]['event']

    const resolve = vi.fn(async () => {
      const res = new Response('ok')
      res.headers.set('set-cookie', 'session=123; Path=/')
      return res
    })

    const response = await handle({ event, resolve })

    const setCookies = response.headers.getSetCookie()
    expect(setCookies).toEqual(['session=123; Path=/', 'pb_auth=mock-cookie'])
  })
})
