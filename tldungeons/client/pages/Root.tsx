import { Navigate } from 'react-router-dom'
import { getLocalStorageItem, setLocalStorageItem } from '../localStorage'

function createLocalRoomId() {
	const id =
		globalThis.crypto?.randomUUID?.() ??
		`${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
	return `test-room-${id}`
}

const myLocalRoomId = getLocalStorageItem('my-local-room-id') ?? createLocalRoomId()
setLocalStorageItem('my-local-room-id', myLocalRoomId)

export function Root() {
	const roomPath = import.meta.env.MODE === 'konva' ? `/board/${myLocalRoomId}` : `/${myLocalRoomId}`
	return <Navigate to={roomPath} replace />
}
