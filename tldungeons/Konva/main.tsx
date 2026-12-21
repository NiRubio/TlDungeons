import ReactDOM from 'react-dom/client'
import { BoardEditor } from './BoardEditor'
import { BoardRoom } from '../client/pages/KonvaRoom'

const roomId = new URLSearchParams(window.location.search).get('room')
ReactDOM.createRoot(document.getElementById('root')!).render(
	roomId ? <BoardRoom roomId={roomId} /> : <BoardEditor />
)
