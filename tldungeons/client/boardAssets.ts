import { getUploadSizeLimit } from '../shared/uploadPolicy'
import { createRuntimeId } from '../shared/id'
import { getBackendUrl } from './backend'

export interface BoardBookmarkPreview {
	url: string
	title: string
	description: string
	image?: string
	favicon?: string
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null
}

export async function uploadBoardAsset(file: File): Promise<string> {
	const sizeLimit = getUploadSizeLimit(file.type)
	if (sizeLimit === undefined) throw new Error('Solo se permiten imágenes y vídeos.')
	if (file.size > sizeLimit) {
		throw new Error(
			`El archivo no puede superar los ${Math.floor(sizeLimit / (1024 * 1024))} MB.`
		)
	}

	const uploadId = createRuntimeId()
	const response = await fetch(getBackendUrl(`/api/uploads/${uploadId}`), {
		method: 'POST',
		headers: { 'content-type': file.type },
		body: file,
	})
	if (!response.ok) {
		throw new Error(`No se pudo subir el archivo (${response.status}).`)
	}
	return getBackendUrl(`/api/uploads/${uploadId}`)
}

export async function getBoardBookmarkPreview(url: string): Promise<BoardBookmarkPreview> {
	const parsedUrl = new URL(url)
	if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
		throw new Error('Solo se admiten enlaces HTTP o HTTPS.')
	}

	const response = await fetch(getBackendUrl(`/api/unfurl?url=${encodeURIComponent(parsedUrl.href)}`))
	if (!response.ok) {
		throw new Error(`No se pudo obtener la vista previa del enlace (${response.status}).`)
	}
	const payload: unknown = await response.json()
	const metadata = isRecord(payload) ? payload : {}
	const preview: BoardBookmarkPreview = {
		url: parsedUrl.href,
		title: typeof metadata.title === 'string' ? metadata.title : parsedUrl.hostname,
		description: typeof metadata.description === 'string' ? metadata.description : '',
	}
	if (typeof metadata.image === 'string' && metadata.image) preview.image = metadata.image
	if (typeof metadata.favicon === 'string' && metadata.favicon) {
		preview.favicon = metadata.favicon
	}
	return preview
}
