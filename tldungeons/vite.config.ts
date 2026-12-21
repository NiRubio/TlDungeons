import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { cloudflare } from '@cloudflare/vite-plugin'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

function localSpaFallback(): Plugin {
	return {
		name: 'tldungeons-local-spa-fallback',
		apply: 'serve',
		enforce: 'pre',
		configureServer(server) {
			server.middlewares.use(async (request, response, next) => {
				const requestUrl = request.url ?? '/'
				const pathname = new URL(requestUrl, 'http://localhost').pathname
				if (
					request.method !== 'GET' ||
					pathname.startsWith('/api/') ||
					pathname.startsWith('/@') ||
					pathname.startsWith('/node_modules/') ||
					pathname.includes('.')
				) {
					next()
					return
				}
				const source = await readFile(path.resolve('index.html'), 'utf8')
				const html = await server.transformIndexHtml(requestUrl, source)
				response.statusCode = 200
				response.setHeader('Content-Type', 'text/html')
				response.end(html)
			})
		},
	}
}

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
	return {
		base: mode === 'desktop' ? './' : '/',
		plugins: [localSpaFallback(), cloudflare(), react()],
	}
})
