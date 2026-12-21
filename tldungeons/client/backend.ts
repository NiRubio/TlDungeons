const BACKEND_ORIGIN_STORAGE_KEY = 'tldungeons-backend-origin'

function normalizeOrigin(value: string): string {
	return value.trim().replace(/\/+$/, '')
}

function getDefaultBackendOrigin(): string {
	const configuredOrigin = import.meta.env.VITE_BOARD_SERVER_URL
	if (configuredOrigin) return normalizeOrigin(configuredOrigin)
	if (typeof window === 'undefined') return ''
	if (window.location.protocol === 'file:') return 'http://localhost:8787'
	return window.location.origin
}

export function getBackendOrigin(): string {
	if (typeof window === 'undefined') return getDefaultBackendOrigin()
	const savedOrigin = window.localStorage.getItem(BACKEND_ORIGIN_STORAGE_KEY)
	return savedOrigin ? normalizeOrigin(savedOrigin) : getDefaultBackendOrigin()
}

export function setBackendOrigin(origin: string): void {
	const normalizedOrigin = normalizeOrigin(origin)
	if (!/^https?:\/\/[^\s]+$/i.test(normalizedOrigin)) {
		throw new Error('Introduce una URL HTTP o HTTPS válida.')
	}
	window.localStorage.setItem(BACKEND_ORIGIN_STORAGE_KEY, normalizedOrigin)
}

export function getBackendUrl(path: string): string {
	return `${getBackendOrigin()}${path.startsWith('/') ? path : `/${path}`}`
}

export function getBackendWebSocketUrl(path: string, query: URLSearchParams): string {
	const backendUrl = new URL(getBackendUrl(path))
	backendUrl.protocol = backendUrl.protocol === 'https:' ? 'wss:' : 'ws:'
	backendUrl.search = query.toString()
	return backendUrl.toString()
}
