import { useCallback, useEffect, useRef, useState } from 'react'
import * as Y from 'yjs'
import type { BoardDocument } from '../shared/boardData'
import {
	createRoomInitialDocument,
	readBoardDocument,
	readRpgCampaign,
	writeBoardDocument,
	writeRpgCampaign,
} from '../shared/boardYjs'
import { createInitialRpgCampaign, type RpgCampaignRecord } from '../shared/rpgData'

export type BoardConnectionStatus = 'connecting' | 'connected' | 'reconnecting'

interface BoardParticipant {
	id: string
	name: string
}

interface BoardSocketMessage {
	type?: unknown
	update?: unknown
	message?: unknown
	participants?: unknown
}

const REMOTE_ORIGIN = Symbol('remote-board-update')
const LOCAL_ORIGIN = Symbol('local-board-update')

function encodeBytes(bytes: Uint8Array): string {
	let binary = ''
	const chunkSize = 0x8000
	for (let offset = 0; offset < bytes.length; offset += chunkSize) {
		binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize))
	}
	return btoa(binary)
}

function decodeBytes(value: string): Uint8Array {
	const binary = atob(value)
	return Uint8Array.from(binary, (character) => character.charCodeAt(0))
}

function migrateLegacyEnemyOverlays(ydoc: Y.Doc): void {
	const board = readBoardDocument(ydoc)
	const campaign = readRpgCampaign(ydoc)
	if (!campaign) return

	const tokenIds = new Map<string, string>()
	const enemies = campaign.enemies.map((enemy) => {
		if (enemy.canvasShapeId) tokenIds.set(enemy.canvasShapeId, enemy.id)
		const rest = { ...enemy }
		for (const key of [
			'canvasShapeId',
			'canvasImageShapeId',
			'canvasGroupId',
			'canvasNameShapeId',
			'canvasAcImageShapeId',
			'canvasAcValueShapeId',
			'canvasHpTextShapeId',
			'canvasHpBarBackgroundShapeId',
			'canvasHpBarFillShapeId',
		] as const) delete rest[key]
		return {
			...rest,
			effects: enemy.effects?.map((condition) => {
				const cleanCondition = { ...condition }
				delete cleanCondition.canvasShapeId
				return cleanCondition
			}),
		}
	})
	const items = board.items
		.filter((item) => item.zIndex !== Number.MAX_SAFE_INTEGER)
		.map((item) => {
			const enemyId = tokenIds.get(item.id)
			return enemyId ? { ...item, rpgEntityId: enemyId } : item
		})
	const changed =
		JSON.stringify(enemies) !== JSON.stringify(campaign.enemies) ||
		JSON.stringify(items) !== JSON.stringify(board.items)
	if (!changed) return
	writeBoardDocument(ydoc, { ...board, items }, board)
	writeRpgCampaign(ydoc, { ...campaign, enemies }, campaign)
}

/**
 * Synchronizes the Konva BoardDocument and RPG campaign for one room.
 *
 * The first server sync is authoritative: only an empty room is seeded with
 * deterministic board data and a new campaign. This prevents a provisional
 * client document from overwriting data that already exists in the room.
 */
export function useYjsBoard(roomId: string, displayName = 'Jugador') {
	const [initialDocument] = useState(() => createRoomInitialDocument(roomId))
	const [document, setDocument] = useState(initialDocument)
	const [campaign, setCampaignState] = useState<RpgCampaignRecord | null>(null)
	const [status, setStatus] = useState<BoardConnectionStatus>('connecting')
	const [participants, setParticipants] = useState<BoardParticipant[]>([])
	const [connectionError, setConnectionError] = useState<string | null>(null)
	const [synced, setSynced] = useState(false)
	const [undoState, setUndoState] = useState({ canUndo: false, canRedo: false })
	const documentRef = useRef(document)
	const campaignRef = useRef(campaign)
	const ydocRef = useRef<Y.Doc | null>(null)
	const undoManagerRef = useRef<Y.UndoManager | null>(null)
	const clientId = useRef(crypto.randomUUID())
	const syncedRef = useRef(false)
	useEffect(() => {
		const ydoc = new Y.Doc()
		const undoManager = new Y.UndoManager(
			[
				ydoc.getMap('board'),
				ydoc.getMap('workbooks'),
				ydoc.getMap('pages'),
				ydoc.getMap('items'),
			],
			{ trackedOrigins: new Set([LOCAL_ORIGIN]) }
		)
		const updateUndoState = () =>
			setUndoState({ canUndo: undoManager.canUndo(), canRedo: undoManager.canRedo() })
		undoManager.on('stack-item-added', updateUndoState)
		undoManager.on('stack-item-popped', updateUndoState)
		undoManagerRef.current = undoManager
		let hasReceivedInitialSync = false
		syncedRef.current = false
		ydocRef.current = ydoc

		let socket: WebSocket | null = null
		let reconnectTimer: number | undefined
		let reconnectDelay = 500
		let disposed = false
		let hasConnected = false

		const send = (payload: Record<string, unknown>) => {
			if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(payload))
		}

		const handleDocumentUpdate = (update: Uint8Array, origin: unknown) => {
			try {
				const nextDocument = readBoardDocument(ydoc)
				if (JSON.stringify(documentRef.current) !== JSON.stringify(nextDocument)) {
					documentRef.current = nextDocument
					setDocument(nextDocument)
				}
				const nextCampaign = readRpgCampaign(ydoc)
				if (JSON.stringify(campaignRef.current) !== JSON.stringify(nextCampaign)) {
					campaignRef.current = nextCampaign
					setCampaignState(nextCampaign)
				}
			} catch (error) {
				const message =
					error instanceof Error ? error.message : 'El documento compartido no es válido.'
				setConnectionError(message)
				console.error('Failed to read the shared board document:', error)
			}
			if (origin !== REMOTE_ORIGIN) {
				send({ type: 'update', update: encodeBytes(update) })
			}
		}
		ydoc.on('update', handleDocumentUpdate)

		const handleMessage = (event: MessageEvent<string>) => {
			try {
				if (typeof event.data !== 'string') {
					throw new Error('El servidor envió un mensaje no compatible.')
				}
				const payload = JSON.parse(event.data) as BoardSocketMessage
				if (payload.type === 'sync' || payload.type === 'update') {
					if (typeof payload.update !== 'string') {
						throw new Error('La actualización recibida no es válida.')
					}
					Y.applyUpdate(ydoc, decodeBytes(payload.update), REMOTE_ORIGIN)

					if (payload.type === 'sync' && !hasReceivedInitialSync) {
						hasReceivedInitialSync = true
						ydoc.transact(() => {
							if (ydoc.getMap('workbooks').size === 0) {
								writeBoardDocument(ydoc, initialDocument)
							}
							if (ydoc.getMap('rpg').size === 0) {
								writeRpgCampaign(ydoc, createInitialRpgCampaign(), null)
							}
						})
						migrateLegacyEnemyOverlays(ydoc)
						syncedRef.current = true
						setSynced(true)
					}
					setConnectionError(null)
					return
				}
				if (payload.type === 'presence') {
					if (!Array.isArray(payload.participants)) {
						throw new Error('La lista de participantes recibida no es válida.')
					}
					setParticipants(
						payload.participants.filter(
							(value): value is BoardParticipant =>
								typeof value === 'object' &&
								value !== null &&
								'id' in value &&
								'name' in value &&
								typeof value.id === 'string' &&
								typeof value.name === 'string'
						)
					)
					return
				}
				if (payload.type === 'error') {
					setConnectionError(
						typeof payload.message === 'string'
							? payload.message
							: 'El servidor rechazó una actualización.'
					)
					return
				}
				throw new Error('El servidor envió un mensaje desconocido.')
			} catch (error) {
				const message =
					error instanceof Error ? error.message : 'No se pudo procesar la sincronización.'
				setConnectionError(message)
				console.error('Failed to apply a shared board update:', error)
			}
		}

		const connect = () => {
			if (disposed) return
			setStatus(hasConnected ? 'reconnecting' : 'connecting')
			const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
			const query = new URLSearchParams({
				clientId: clientId.current,
				name: displayName,
			})
			socket = new WebSocket(
				`${protocol}//${window.location.host}/api/board/${encodeURIComponent(roomId)}?${query}`
			)
			socket.onopen = () => {
				hasConnected = true
				reconnectDelay = 500
				setStatus('connected')
				setConnectionError(null)
				send({ type: 'sync', update: encodeBytes(Y.encodeStateAsUpdate(ydoc)) })
			}
			socket.onmessage = handleMessage
			socket.onerror = () => {
				setConnectionError('Se perdió la conexión con la sala; se reintentará.')
			}
			socket.onclose = () => {
				if (disposed) return
				setStatus('reconnecting')
				reconnectTimer = window.setTimeout(connect, reconnectDelay)
				reconnectDelay = Math.min(reconnectDelay * 2, 10_000)
			}
		}
		connect()

		return () => {
			disposed = true
			if (reconnectTimer !== undefined) window.clearTimeout(reconnectTimer)
			socket?.close()
			ydoc.off('update', handleDocumentUpdate)
			ydoc.destroy()
			undoManager.off('stack-item-added', updateUndoState)
			undoManager.off('stack-item-popped', updateUndoState)
			undoManager.destroy()
			undoManagerRef.current = null
			ydocRef.current = null
		}
	}, [displayName, initialDocument, roomId])

	const updateDocument = useCallback((next: BoardDocument) => {
		const ydoc = ydocRef.current
		if (!ydoc || !syncedRef.current) throw new Error('La pizarra todavía no está sincronizada.')
		const previous = documentRef.current
		writeBoardDocument(ydoc, next, previous, LOCAL_ORIGIN)
	}, [])

	const updateCampaign = useCallback((next: RpgCampaignRecord) => {
		const ydoc = ydocRef.current
		if (!ydoc || !syncedRef.current) throw new Error('La pizarra todavía no está sincronizada.')
		writeRpgCampaign(ydoc, next, campaignRef.current, LOCAL_ORIGIN)
	}, [])

	const undo = useCallback(() => undoManagerRef.current?.undo(), [])
	const redo = useCallback(() => undoManagerRef.current?.redo(), [])

	return {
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
	canUndo: undoState.canUndo,
	canRedo: undoState.canRedo,
}
}
