import { lazy, StrictMode, Suspense } from 'react'
import ReactDOM from 'react-dom/client'
import { createBrowserRouter, RouterProvider } from 'react-router-dom'
import './index.css'
import { Root } from './pages/Root'

const KonvaRoom = lazy(() =>
	import('./pages/KonvaRoom').then(({ KonvaRoom }) => ({ default: KonvaRoom }))
)

const router = createBrowserRouter([
	{
		path: '/',
		element: <Root />,
	},
	{
		path: '/board/:roomId',
		element: (
			<Suspense fallback={<div role="status">Conectando a la pizarra…</div>}>
				<KonvaRoom />
			</Suspense>
		),
	},
])

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
	<StrictMode>
		<RouterProvider router={router} />
	</StrictMode>
)
