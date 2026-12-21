import { useEffect, useState } from 'react'
import {
	APP_VERSION,
	GITHUB_RELEASES_URL,
	GITHUB_REPOSITORY,
	isNewerVersion,
} from './appVersion'

interface LatestReleaseResponse {
	tag_name?: unknown
	html_url?: unknown
}

interface AvailableUpdate {
	version: string
	url: string
}

export function VersionUpdateNotice() {
	const [update, setUpdate] = useState<AvailableUpdate | null>(null)

	useEffect(() => {
		const controller = new AbortController()
		const checkForUpdate = async () => {
			try {
				const response = await fetch(
					`https://api.github.com/repos/${GITHUB_REPOSITORY.owner}/${GITHUB_REPOSITORY.name}/releases/latest`,
					{
						headers: {
							Accept: 'application/vnd.github+json',
							'X-GitHub-Api-Version': '2022-11-28',
						},
						signal: controller.signal,
					}
				)
				if (!response.ok) return
				const release = (await response.json()) as LatestReleaseResponse
				if (typeof release.tag_name !== 'string' || !isNewerVersion(release.tag_name)) return
				setUpdate({
					version: release.tag_name.replace(/^v/i, ''),
					url: typeof release.html_url === 'string' ? release.html_url : GITHUB_RELEASES_URL,
				})
			} catch (error) {
				if (!(error instanceof DOMException && error.name === 'AbortError')) {
					console.warn('No se pudo comprobar si hay una actualización disponible.', error)
				}
			}
		}

		void checkForUpdate()
		return () => controller.abort()
	}, [])

	if (!update) return null
	return (
		<div className="VersionUpdateNotice" role="status">
			<span>
				Hay una nueva versión disponible: <strong>{update.version}</strong> (actual {APP_VERSION}).
			</span>
			<a href={update.url} target="_blank" rel="noreferrer">
				Ver release
			</a>
		</div>
	)
}
