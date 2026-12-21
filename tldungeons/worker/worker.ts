import { handleUnfurlRequest } from 'cloudflare-workers-unfurl'
import { AutoRouter, error, IRequest } from 'itty-router'
import { handleAssetDownload, handleAssetUpload } from './assetUploads'

// make sure our sync durable object is made available to cloudflare
export { BoardYjsDurableObject } from './BoardYjsDurableObject'

// we use itty-router (https://itty.dev/) to handle routing. in this example we turn on CORS because
// we're hosting the worker separately to the client. you should restrict this to your own domain.
const router = AutoRouter<IRequest, [env: Env, ctx: ExecutionContext]>({
	catch: (e) => {
		console.error(e)
		return error(e)
	},
})
	.get('/api/board/:roomId', (request, env) => {
		const id = env.BOARD_YJS_DURABLE_OBJECT.idFromName(request.params.roomId)
		const room = env.BOARD_YJS_DURABLE_OBJECT.get(id)
		return room.fetch(request.url, { headers: request.headers, body: request.body })
	})

	// assets can be uploaded to the bucket under /uploads:
	.post('/api/uploads/:uploadId', handleAssetUpload)

	// they can be retrieved from the bucket too:
	.get('/api/uploads/:uploadId', handleAssetDownload)

	// bookmarks need to extract metadata from pasted URLs:
	.get('/api/unfurl', handleUnfurlRequest)
	// Let Cloudflare/Vite serve the SPA shell for client-side routes such as
	// /board/:roomId and static files such as the favicon.
	.all('*', (request, env) => {
		const assets = (env as Env & { ASSETS?: Fetcher }).ASSETS
		return assets
			? assets.fetch(request)
			: new Response('Not found', { status: 404 })
	})

export default {
	async fetch(request: Request, env: Env, ctx: ExecutionContext) {
		if (request.method === 'OPTIONS') {
			return new Response(null, {
				status: 204,
				headers: {
					'access-control-allow-origin': '*',
					'access-control-allow-methods': 'GET, POST, OPTIONS',
					'access-control-allow-headers': 'content-type',
				},
			})
		}
		const response = await router.fetch(request, env, ctx)
		if (response.status === 101) return response
		const headers = new Headers(response.headers)
		headers.set('access-control-allow-origin', '*')
		headers.set('access-control-allow-methods', 'GET, POST, OPTIONS')
		headers.set('access-control-allow-headers', 'content-type')
		return new Response(response.body, {
			status: response.status,
			statusText: response.statusText,
			headers,
		})
	},
}
