import { lazy, StrictMode, Suspense } from 'react'
import ReactDOM from 'react-dom/client'
import { createBrowserRouter, RouterProvider } from 'react-router-dom'
import './index.css'
import { Root } from './pages/Root'

const Room = lazy(() => import('./pages/Room').then(({ Room }) => ({ default: Room })))

const router = createBrowserRouter([
	{
		path: '/',
		element: <Root />,
	},
	{
		path: '/:roomId',
		element: (
			<Suspense fallback={<div role="status">Cargando sala…</div>}>
				<Room />
			</Suspense>
		),
	},
])

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
	<StrictMode>
		<RouterProvider router={router} />
	</StrictMode>
)
