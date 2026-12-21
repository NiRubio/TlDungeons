import { useState, type FormEvent } from 'react'
import { getBackendOrigin, setBackendOrigin } from './backend'

export function BackendSettings() {
	const [open, setOpen] = useState(false)
	const [origin, setOrigin] = useState(getBackendOrigin())
	const [error, setError] = useState<string | null>(null)

	function save(event: FormEvent<HTMLFormElement>) {
		event.preventDefault()
		try {
			setBackendOrigin(origin)
			window.location.reload()
		} catch (saveError) {
			setError(saveError instanceof Error ? saveError.message : 'No se pudo guardar la URL.')
		}
	}

	return (
		<>
			<button type="button" onClick={() => setOpen((current) => !current)}>
				Servidor
			</button>
			{open && (
				<form className="BackendSettings" onSubmit={save}>
					<label>
						URL del servidor
						<input
							type="url"
							value={origin}
							onChange={(event) => setOrigin(event.target.value)}
							placeholder="https://tu-worker.workers.dev"
							required
						/>
					</label>
					<button type="submit">Guardar y recargar</button>
					{error && <span role="alert">{error}</span>}
				</form>
			)}
		</>
	)
}
