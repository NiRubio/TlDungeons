import * as Y from 'yjs'
import { DurableObject } from 'cloudflare:workers'
import { AutoRouter, IRequest } from 'itty-router'
import { validateSharedDocument } from '../shared/boardYjs'
import { createRuntimeId } from '../shared/id'

interface BoardSocketAttachment {
	clientId: string
	displayName: string
}

type BoardClientMessage =
	| { type: 'sync'; update: string }
	| { type: 'update'; update: string }

const SNAPSHOT_STORAGE_KEY = 'board-yjs-snapshot'
const MAX_UPDATE_BYTES = 2 * 1024 * 1024
const MAX_SNAPSHOT_BYTES = 16 * 1024 * 1024

function getAttachment(socket: WebSocket): BoardSocketAttachment | null {
	const value = socket.deserializeAttachment() as BoardSocketAttachment | null
	return value?.clientId && value.displayName ? value : null
}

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

function parseClientMessage(message: string): BoardClientMessage {
	const value: unknown = JSON.parse(message)
	if (typeof value !== 'object' || value === null) {
		throw new Error('El mensaje de sincronización no es válido.')
	}
	const record = value as Record<string, unknown>
	if (
		(record.type !== 'sync' && record.type !== 'update') ||
		typeof record.update !== 'string'
	) {
		throw new Error('El mensaje de sincronización no es válido.')
	}
	const update = decodeBytes(record.update)
	if (update.byteLength > MAX_UPDATE_BYTES) {
		throw new Error('La actualización supera el límite permitido.')
	}
	return { type: record.type, update: record.update }
}

export class BoardYjsDurableObject extends DurableObject {
	private document: Y.Doc | null = null

	private readonly router = AutoRouter({ catch: (error: unknown) => this.errorResponse(error) })
		.get('/api/board/:roomId', (request: IRequest) => this.handleConnect(request))

	fetch(request: Request): Response | Promise<Response> {
		return this.router.fetch(request)
	}

	async handleConnect(request: IRequest): Promise<Response> {
		if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
			return new Response('WebSocket upgrade required', { status: 426 })
		}
		const document = await this.getDocument()
		const pair = new WebSocketPair()
		const client = pair[0]
		const server = pair[1]
		const clientId = request.query.clientId
		const displayName = request.query.name
		const attachment: BoardSocketAttachment = {
			clientId:
				typeof clientId === 'string' && clientId.length <= 128
					? clientId
					: createRuntimeId(),
			displayName:
				typeof displayName === 'string' && displayName.trim().length <= 64
					? displayName.trim() || 'Jugador'
					: 'Jugador',
		}
		this.ctx.acceptWebSocket(server)
		server.serializeAttachment(attachment)
		server.send(
			JSON.stringify({
				type: 'sync',
				update: encodeBytes(Y.encodeStateAsUpdate(document)),
			})
		)
		this.broadcastPresence()
		return new Response(null, { status: 101, webSocket: client })
	}

	override async webSocketMessage(socket: WebSocket, message: string | ArrayBuffer) {
		if (typeof message !== 'string') {
			this.sendError(socket, 'El mensaje binario no está admitido.')
			return
		}
		try {
			const clientMessage = parseClientMessage(message)
			const update = decodeBytes(clientMessage.update)
			const currentDocument = await this.getDocument()
			const candidateDocument = new Y.Doc()
			Y.applyUpdate(candidateDocument, Y.encodeStateAsUpdate(currentDocument))
			Y.applyUpdate(candidateDocument, update, socket)
			if (candidateDocument.getMap('board').size || candidateDocument.getMap('rpg').size) {
				validateSharedDocument(candidateDocument)
			}
			await this.persistDocument(candidateDocument)
			this.document = candidateDocument

			if (clientMessage.type === 'sync') {
				this.send(socket, {
					type: 'sync',
					update: encodeBytes(Y.encodeStateAsUpdate(candidateDocument)),
				})
				this.broadcastUpdate(update, socket)
			} else {
				this.broadcastUpdate(update, socket)
			}
		} catch (error) {
			this.sendError(
				socket,
				error instanceof Error ? error.message : 'No se pudo procesar la actualización.'
			)
		}
	}

	override async webSocketClose() {
		this.broadcastPresence()
	}

	override async webSocketError() {
		this.broadcastPresence()
	}

	private async getDocument(): Promise<Y.Doc> {
		if (this.document) return this.document
		const document = new Y.Doc()
		const snapshot = await this.ctx.storage.get<string>(SNAPSHOT_STORAGE_KEY)
		if (snapshot) Y.applyUpdate(document, decodeBytes(snapshot))
		this.document = document
		return document
	}

	private async persistDocument(document: Y.Doc): Promise<void> {
		const update = Y.encodeStateAsUpdate(document)
		if (update.byteLength > MAX_SNAPSHOT_BYTES) {
			throw new Error('El documento supera el límite de almacenamiento de la sala.')
		}
		await this.ctx.storage.put(SNAPSHOT_STORAGE_KEY, encodeBytes(update))
	}

	private broadcastUpdate(update: Uint8Array, sender: WebSocket): void {
		const message = JSON.stringify({ type: 'update', update: encodeBytes(update) })
		for (const socket of this.ctx.getWebSockets()) {
			if (socket !== sender && socket.readyState === WebSocket.OPEN) socket.send(message)
		}
	}

	private broadcastPresence(): void {
		const clients = new Map<string, string>()
		for (const socket of this.ctx.getWebSockets()) {
			if (socket.readyState !== WebSocket.OPEN) continue
			const attachment = getAttachment(socket)
			if (attachment) clients.set(attachment.clientId, attachment.displayName)
		}
		const message = JSON.stringify({
			type: 'presence',
			participants: [...clients.entries()].map(([id, name]) => ({ id, name })),
		})
		for (const socket of this.ctx.getWebSockets()) {
			if (socket.readyState === WebSocket.OPEN) socket.send(message)
		}
	}

	private sendError(socket: WebSocket, message: string): void {
		this.send(socket, { type: 'error', message })
	}

	private send(socket: WebSocket, message: Record<string, unknown>): void {
		if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message))
	}

	private errorResponse(error: unknown): Response {
		console.error('Board Yjs Durable Object request failed:', error)
		return new Response('Board room request failed', { status: 500 })
	}
}
