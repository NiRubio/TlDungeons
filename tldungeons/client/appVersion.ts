export const APP_VERSION = '0.6'

export const GITHUB_REPOSITORY = {
	owner: 'NiRubio',
	name: 'TlDungeons',
} as const

export const GITHUB_RELEASES_URL = `https://github.com/${GITHUB_REPOSITORY.owner}/${GITHUB_REPOSITORY.name}/releases`

export function parseVersion(value: string): number[] | null {
	const normalized = value.trim().replace(/^v/i, '')
	const match = normalized.match(/^(\d+)(?:\.(\d+))?(?:\.(\d+))?$/)
	if (!match) return null
	return [Number(match[1]), Number(match[2] ?? 0), Number(match[3] ?? 0)]
}

export function isNewerVersion(candidate: string, current = APP_VERSION): boolean {
	const next = parseVersion(candidate)
	const installed = parseVersion(current)
	if (!next || !installed) return false
	for (let index = 0; index < next.length; index += 1) {
		if (next[index] !== installed[index]) return next[index] > installed[index]
	}
	return false
}
