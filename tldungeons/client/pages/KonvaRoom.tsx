import { useState } from 'react'
import { useParams } from 'react-router-dom'
import { BoardEditor } from '../../Konva/BoardEditor'
import type { BoardApi } from '../boardApi'
import { KonvaRpgPanel } from '../KonvaRpgPanel'
import { useYjsBoard } from '../useYjsBoard'
import type { BoardItem } from '../../shared/boardData'
import { VersionUpdateNotice } from '../VersionUpdateNotice'
import { BackendSettings } from '../BackendSettings'

/** Entry point for the migrated Konva room at `/board/:roomId`. */
export function KonvaRoom() {
	const { roomId = '' } = useParams<{ roomId: string }>()
	return <BoardRoom key={roomId} roomId={roomId} />
}

export function BoardRoom({ roomId }: { roomId: string }) {
	const [boardApi, setBoardApi] = useState<BoardApi | null>(null)
	const [overlayItems, setOverlayItems] = useState<BoardItem[]>([])
	const {
		document,
		campaign,
		synced,
		status,
		participants,
		connectionError,
		updateDocument,
		updateCampaign,
		undo,
		redo,
		canUndo,
		canRedo,
	} = useYjsBoard(roomId)

	return (
		<div className="RoomWrapper KonvaRoom">
			<VersionUpdateNotice />
			<header className="RoomWrapper-header">
				<BackendSettings />
				<span aria-label={`Estado de conexión: ${status}`}>
					{status === 'connected' ? '● Conectado' : '◌ Reconectando'}
				</span>
				<strong>Sala Konva: {roomId}</strong>
				<span aria-live="polite">
					{participants.length} participante{participants.length === 1 ? '' : 's'}
				</span>
			</header>
			{connectionError && <div role="alert">{connectionError}</div>}
			<div className="RoomWrapper-content KonvaRoom-content">
				{synced ? (
					<>
						<BoardEditor
							sharedDocument={document}
							onDocumentChange={updateDocument}
							onBoardApiReady={setBoardApi}
							overlayItems={overlayItems}
							onUndo={undo}
							onRedo={redo}
							canUndo={canUndo}
							canRedo={canRedo}
						/>
						<KonvaRpgPanel
							boardApi={boardApi}
							campaign={campaign}
							connectionStatus={status}
							roomId={roomId}
							updateCampaign={updateCampaign}
								setOverlayItems={setOverlayItems}
						/>
					</>
				) : (
					<div role="status">Conectando a la pizarra…</div>
				)}
			</div>
		</div>
	)
}
