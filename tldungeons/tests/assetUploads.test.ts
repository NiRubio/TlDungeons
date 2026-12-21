import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
	handleAssetUpload,
	MAX_IMAGE_UPLOAD_BYTES,
	MAX_VIDEO_UPLOAD_BYTES,
	getUploadSizeLimit,
} from '../worker/assetUploads'

class TestFixedLengthStream extends TransformStream<Uint8Array, Uint8Array> {
	constructor(expectedLength: number) {
		let actualLength = 0
		super({
			transform(chunk, controller) {
				actualLength += chunk.byteLength
				if (actualLength > expectedLength) throw new Error('Stream length exceeded')
				controller.enqueue(chunk)
			},
			flush() {
				if (actualLength !== expectedLength) throw new Error('Stream length mismatch')
			},
		})
	}
}

function createRequest(body: BodyInit, contentType = 'image/png') {
	const headers = new Headers({ 'content-type': contentType })
	if (typeof body === 'string') {
		headers.set('content-length', String(new TextEncoder().encode(body).byteLength))
	}
	const request = new Request('https://example.test/api/uploads/test', {
		method: 'POST',
		headers,
		body,
	})
	return Object.assign(request, { params: { uploadId: 'test-upload' } })
}

function createBucket() {
	return {
		head: vi.fn(async () => null),
		put: vi.fn(async (_key: string, body: ReadableStream<Uint8Array>) => {
			await new Response(body).arrayBuffer()
		}),
	}
}

beforeEach(() => {
	vi.stubGlobal('FixedLengthStream', TestFixedLengthStream)
})

afterEach(() => {
	vi.restoreAllMocks()
	vi.unstubAllGlobals()
})

describe('asset uploads', () => {
	it('preserves the known body length required by R2', async () => {
		const bucket = createBucket()

		const result = await handleAssetUpload(
			createRequest('abc') as never,
			{ TLDUNGEONS_BUCKET: bucket } as never
		)

		expect(result).toEqual({ ok: true })
		expect(bucket.put).toHaveBeenCalledOnce()
	})

	it('uses distinct image and video size limits', () => {
		expect(getUploadSizeLimit('image/png')).toBe(MAX_IMAGE_UPLOAD_BYTES)
		expect(getUploadSizeLimit('video/webm; codecs=vp9')).toBe(MAX_VIDEO_UPLOAD_BYTES)
		expect(getUploadSizeLimit('text/plain')).toBeUndefined()
	})

	it('stores a valid upload', async () => {
		const bucket = createBucket()

		const result = await handleAssetUpload(
			createRequest('abc') as never,
			{ TLDUNGEONS_BUCKET: bucket } as never
		)

		expect(result).toEqual({ ok: true })
		expect(bucket.put).toHaveBeenCalledOnce()
	})

	it('rejects an oversized image based on the streamed body size', async () => {
		const bucket = createBucket()
		const request = createRequest('x'.repeat(MAX_IMAGE_UPLOAD_BYTES + 1))
		request.headers.set('content-length', String(MAX_IMAGE_UPLOAD_BYTES))

		const response = await handleAssetUpload(
			request as never,
			{ TLDUNGEONS_BUCKET: bucket } as never
		)

		expect(response).toHaveProperty('status', 413)
	})

	it('rejects uploads without a declared body length', async () => {
		const bucket = createBucket()
		const request = createRequest('abc')
		request.headers.delete('content-length')

		const response = await handleAssetUpload(
			request as never,
			{ TLDUNGEONS_BUCKET: bucket } as never
		)

		expect(response).toHaveProperty('status', 411)
		expect(bucket.put).not.toHaveBeenCalled()
	})

	it('rejects a body whose size differs from Content-Length', async () => {
		const bucket = createBucket()
		const request = createRequest('abc')
		request.headers.set('content-length', '4')

		const response = await handleAssetUpload(
			request as never,
			{ TLDUNGEONS_BUCKET: bucket } as never
		)

		expect(response).toHaveProperty('status', 400)
	})

	it('rejects a video exceeding its declared size limit before storage', async () => {
		const bucket = createBucket()
		const request = createRequest('x', 'video/webm')
		request.headers.set('content-length', String(MAX_VIDEO_UPLOAD_BYTES + 1))

		const response = await handleAssetUpload(
			request as never,
			{ TLDUNGEONS_BUCKET: bucket } as never
		)

		expect(response).toHaveProperty('status', 413)
		expect(bucket.put).not.toHaveBeenCalled()
	})

	it('rejects unsupported content types without writing to storage', async () => {
		const bucket = createBucket()

		const response = await handleAssetUpload(
			createRequest('x', 'text/plain') as never,
			{ TLDUNGEONS_BUCKET: bucket } as never
		)

		expect(response).toHaveProperty('status', 400)
		expect(bucket.put).not.toHaveBeenCalled()
	})
})
