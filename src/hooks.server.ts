import PocketBase from 'pocketbase'
import type { Handle, ServerInit } from '@sveltejs/kit'
import { assertEncryptionConfig, decryptToken, encryptToken } from '@/lib/server/crypto'

const POCKETBASE_URL =
	process.env.POCKETBASE_INTERNAL_URL ||
	process.env.POCKETBASE_URL ||
	process.env.VITE_POCKETBASE_URL ||
	'http://127.0.0.1:8090'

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

export const init: ServerInit = () => {
	assertEncryptionConfig()
}

export const handle: Handle = async ({ event, resolve }) => {
	event.locals.pb = new PocketBase(POCKETBASE_URL)

	// Load auth state from request cookie and decrypt token if present
	event.locals.pb.authStore.loadFromCookie(event.request.headers.get('cookie') || '')
	if (event.locals.pb.authStore.token) {
		const decryptedToken = decryptToken(event.locals.pb.authStore.token)
		if (decryptedToken) {
			event.locals.pb.authStore.save(decryptedToken, event.locals.pb.authStore.record)
		} else {
			event.locals.pb.authStore.clear()
		}
	}

	try {
		// Refresh token if valid
		if (event.locals.pb.authStore.isValid) {
			await event.locals.pb.collection('users').authRefresh()
		}
	} catch {
		// Clear auth state on error
		event.locals.pb.authStore.clear()
	}

	event.locals.user = event.locals.pb.authStore.record

	const response = await resolve(event)

	// Encrypt token at rest in the cookie while preserving JWT expiration
	let expires: Date | undefined
	if (event.locals.pb.authStore.token) {
		expires = getJwtExpiration(event.locals.pb.authStore.token)
		const encryptedToken = encryptToken(event.locals.pb.authStore.token)
		event.locals.pb.authStore.save(encryptedToken, event.locals.pb.authStore.record)
	}

	// Append auth cookie without overwriting existing Set-Cookie headers
	response.headers.append(
		'set-cookie',
		event.locals.pb.authStore.exportToCookie({
			httpOnly: true,
			sameSite: 'lax',
			secure: process.env.NODE_ENV === 'production',
			...(expires ? { expires } : {})
		})
	)

	return response
}
