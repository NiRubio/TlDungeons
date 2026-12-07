/** Creates an identifier in browsers, local Vite, tests, and Workers. */
export function createRuntimeId(): string {
	const randomUuid = globalThis.crypto?.randomUUID
	if (typeof randomUuid === 'function') return randomUuid.call(globalThis.crypto)
	return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random()
		.toString(36)
		.slice(2)}`
}
