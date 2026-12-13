import PocketBase from 'pocketbase'
import type { Handle, ServerInit } from '@sveltejs/kit/hooks'
import { assertEncryptionConfig, decryptToken, encryptToken } from '#/lib/server/crypto'

const POCKETBASE_URL = process.env.POCKETBASE_URL || 'http://127.0.0.1:8090'

const AUTH_REFRESH_WINDOW_MS = 15 * 60 * 1000

function getJwtExpiration(token: string): Date | undefined {
	try {
		const parts = token.split('.')
		if (parts.length !== 3) return undefined
		const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'))
		if (typeof payload?.exp === 'number') {
			return new Date(payload.exp * 1000)
		}
	} catch {
		// Ignore malformed JWT payloads
	}
	return undefined
}

function shouldRefreshToken(token: string): boolean {
	const expires = getJwtExpiration(token)
	if (!expires) return true
	return expires.getTime() - Date.now() <= AUTH_REFRESH_WINDOW_MS
}

function isAuthRejectionError(err: unknown): boolean {
	if (typeof err !== 'object' || err === null) return false
	const status = (err as { status?: unknown }).status
	return status === 401 || status === 403 || status === 404
}

export const init: ServerInit = () => {
	assertEncryptionConfig()
}

export const handle: Handle = async ({ event, resolve }) => {
	event.locals.pb = new PocketBase(POCKETBASE_URL)

	// Load auth state from request cookie and decrypt token if present
	const cookieHeader = event.request.headers.get('cookie') || ''
	const hadAuthCookie = /(?:^|;\s*)pb_auth=/.test(cookieHeader)
	event.locals.pb.authStore.loadFromCookie(cookieHeader)

	let initialDecryptedToken = ''
	if (event.locals.pb.authStore.token) {
		const decryptedToken = decryptToken(event.locals.pb.authStore.token)
		if (decryptedToken) {
			initialDecryptedToken = decryptedToken
			event.locals.pb.authStore.save(decryptedToken, event.locals.pb.authStore.record)
		} else {
			event.locals.pb.authStore.clear()
		}
	}

	// Only refresh near JWT expiration to avoid unnecessary round-trips and concurrent cookie races
	if (event.locals.pb.authStore.isValid && shouldRefreshToken(event.locals.pb.authStore.token)) {
		try {
			await event.locals.pb.collection('users').authRefresh()
		} catch (err) {
			if (isAuthRejectionError(err)) {
				event.locals.pb.authStore.clear()
			} else {
				console.warn('Transient PocketBase authRefresh error; preserving existing session:', err)
			}
		}
	}

	event.locals.user = event.locals.pb.authStore.record

	const response = await resolve(event)

	// Only emit Set-Cookie when auth state changed or an incoming auth cookie was cleared
	const currentToken = event.locals.pb.authStore.token
	const tokenChanged = currentToken !== initialDecryptedToken
	const shouldClearCookie = hadAuthCookie && !currentToken

	if (currentToken && tokenChanged) {
		const expires = getJwtExpiration(currentToken)
		const encryptedToken = encryptToken(currentToken)
		event.locals.pb.authStore.save(encryptedToken, event.locals.pb.authStore.record)

		response.headers.append(
			'set-cookie',
			event.locals.pb.authStore.exportToCookie({
				httpOnly: true,
				sameSite: 'lax',
				secure: process.env.NODE_ENV === 'production',
				...(expires ? { expires } : {})
			})
		)
	} else if (shouldClearCookie) {
		response.headers.append(
			'set-cookie',
			event.locals.pb.authStore.exportToCookie({
				httpOnly: true,
				sameSite: 'lax',
				secure: process.env.NODE_ENV === 'production'
			})
		)
	}

	return response
}
