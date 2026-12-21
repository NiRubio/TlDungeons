import { Navigate } from 'react-router-dom'
import { getLocalStorageItem, setLocalStorageItem } from '../localStorage'
import { createRuntimeId } from '../../shared/id'

function createLocalRoomId() {
	const id = createRuntimeId()
	return `test-room-${id}`
}

const myLocalRoomId = getLocalStorageItem('my-local-room-id') ?? createLocalRoomId()
setLocalStorageItem('my-local-room-id', myLocalRoomId)

export function Root() {
	const roomPath = `/board/${myLocalRoomId}`
	return <Navigate to={roomPath} replace />
}
