import { afterEach, describe, expect, it, vi } from 'vitest'
import { getBoardBookmarkPreview, uploadBoardAsset } from '../client/boardAssets'

afterEach(() => {
	vi.unstubAllGlobals()
	vi.restoreAllMocks()
})

describe('uploadBoardAsset', () => {
	it('rejects unsupported files before making a request', async () => {
		const fetchMock = vi.fn()
		vi.stubGlobal('fetch', fetchMock)

		await expect(uploadBoardAsset(new File(['text'], 'notes.txt', { type: 'text/plain' }))).rejects
			.toThrow('Solo se permiten imágenes y vídeos.')
		expect(fetchMock).not.toHaveBeenCalled()
	})

	it('returns the upload endpoint for a stored image', async () => {
		vi.stubGlobal('crypto', { randomUUID: () => 'asset-id' })
		vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 201 })))

		await expect(
			uploadBoardAsset(new File(['image'], 'map.png', { type: 'image/png' }))
		).resolves.toBe('/api/uploads/asset-id')
		expect(fetch).toHaveBeenCalledWith(
			'/api/uploads/asset-id',
			expect.objectContaining({ method: 'POST', headers: { 'content-type': 'image/png' } })
		)
	})
})

describe('getBoardBookmarkPreview', () => {
	it('returns validated URL metadata from the unfurl endpoint', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn().mockResolvedValue(
				new Response(JSON.stringify({ title: 'Encounter', description: 'Details' }), {
					status: 200,
				})
			)
		)

		await expect(getBoardBookmarkPreview('https://example.test/encounter')).resolves.toEqual({
			url: 'https://example.test/encounter',
			title: 'Encounter',
			description: 'Details',
		})
		expect(fetch).toHaveBeenCalledWith(
			'/api/unfurl?url=https%3A%2F%2Fexample.test%2Fencounter'
		)
	})

	it('rejects non-HTTP links and surfaces unfurl failures', async () => {
		await expect(getBoardBookmarkPreview('javascript:alert(1)')).rejects.toThrow(
			'Solo se admiten enlaces HTTP o HTTPS.'
		)
		vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 503 })))
		await expect(getBoardBookmarkPreview('https://example.test')).rejects.toThrow(
			'No se pudo obtener la vista previa del enlace (503).'
		)
	})
})
