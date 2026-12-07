export const BOARD_DOCUMENT_VERSION = 1 as const

export type BoardIdKind = 'board' | 'workbook' | 'page' | 'item'

export interface BoardWorkbook {
	id: string
	title: string
	order: number
}

export interface BoardPage {
	id: string
	workbookId: string
	title: string
	order: number
}

export interface BoardItemBase {
	id: string
	pageId: string
	/** Optional domain link for a persisted RPG token; derived overlays never use this. */
	rpgEntityId?: string
	x: number
	y: number
	rotation: number
	scaleX: number
	scaleY: number
	zIndex: number
	isLocked: boolean
}

export interface BoardRectangleItem extends BoardItemBase {
	type: 'rectangle'
	width: number
	height: number
	fill: string
	stroke: string
	strokeWidth: number
}

export interface BoardEllipseItem extends BoardItemBase {
	type: 'ellipse'
	width: number
	height: number
	fill: string
	stroke: string
	strokeWidth: number
}

export interface BoardLineItem extends BoardItemBase {
	type: 'line'
	points: number[]
	closed: boolean
	stroke: string
	strokeWidth: number
	fill?: string
}

export interface BoardTextItem extends BoardItemBase {
	type: 'text'
	text: string
	fontSize: number
	fontFamily: string
	fill: string
	align: 'left' | 'center' | 'right'
	width?: number
	rollExpression?: string
}

export interface BoardImageItem extends BoardItemBase {
	type: 'image'
	src: string
	width: number
	height: number
	altText?: string
}

export interface BoardVideoItem extends BoardItemBase {
	type: 'video'
	src: string
	width: number
	height: number
	poster?: string
}

export interface BoardBookmarkItem extends BoardItemBase {
	type: 'bookmark'
	url: string
	title: string
	description: string
	image?: string
	favicon?: string
	width: number
	height: number
}

export type BoardItem =
	| BoardRectangleItem
	| BoardEllipseItem
	| BoardLineItem
	| BoardTextItem
	| BoardImageItem
	| BoardVideoItem
	| BoardBookmarkItem

export interface BoardDocument {
	id: string
	version: typeof BOARD_DOCUMENT_VERSION
	workbooks: BoardWorkbook[]
	pages: BoardPage[]
	items: BoardItem[]
}

export interface BoardViewState {
	activeWorkbookId: string
	activePageId: string
}

export function createBoardId(kind: BoardIdKind): string {
	return `${kind}:${createRuntimeId()}`
}

export function createInitialBoardDocument(
	id = createBoardId('board'),
	workbookId = createBoardId('workbook'),
	pageId = createBoardId('page')
): BoardDocument {
	return {
		id,
		version: BOARD_DOCUMENT_VERSION,
		workbooks: [{ id: workbookId, title: 'Libro 1', order: 0 }],
		pages: [{ id: pageId, workbookId, title: 'Página 1', order: 0 }],
		items: [],
	}
}

export function createInitialBoardViewState(document: BoardDocument): BoardViewState {
	const workbook = [...document.workbooks].sort(compareOrder)[0]
	if (!workbook) throw new Error('El documento debe contener al menos un libro')

	const page = document.pages
		.filter((item) => item.workbookId === workbook.id)
		.sort(compareOrder)[0]
	if (!page) throw new Error(`El libro "${workbook.id}" debe contener al menos una página`)

	return { activeWorkbookId: workbook.id, activePageId: page.id }
}

export function parseBoardDocument(value: unknown): BoardDocument {
	const record = asRecord(value, 'documento')
	assertOnlyKeys(record, ['id', 'version', 'workbooks', 'pages', 'items'], 'documento')

	const id = readString(record.id, 'documento.id')
	if (record.version !== BOARD_DOCUMENT_VERSION) {
		throw new Error(`Versión de documento no compatible: ${String(record.version)}`)
	}
	if (!Array.isArray(record.workbooks) || record.workbooks.length === 0) {
		throw new Error('documento.workbooks debe contener al menos un libro')
	}
	if (!Array.isArray(record.pages) || record.pages.length === 0) {
		throw new Error('documento.pages debe contener al menos una página')
	}
	if (!Array.isArray(record.items)) {
		throw new Error('documento.items debe ser una lista')
	}

	const workbooks = record.workbooks.map((workbook, index) =>
		parseWorkbook(workbook, `documento.workbooks[${index}]`)
	)
	const pages = record.pages.map((page, index) =>
		parsePage(page, `documento.pages[${index}]`)
	)
	const items = record.items.map((item, index) =>
		parseBoardItem(item, `documento.items[${index}]`)
	)

	const ids = new Set<string>()
	addUniqueId(ids, id, 'documento.id')
	for (const workbook of workbooks) addUniqueId(ids, workbook.id, 'id de libro')
	for (const page of pages) addUniqueId(ids, page.id, 'id de página')
	for (const item of items) addUniqueId(ids, item.id, 'id de elemento')

	const workbookIds = new Set(workbooks.map((workbook) => workbook.id))
	for (const page of pages) {
		if (!workbookIds.has(page.workbookId)) {
			throw new Error(`La página "${page.id}" referencia un libro inexistente`)
		}
	}

	const workbookIdsWithPages = new Set(pages.map((page) => page.workbookId))
	for (const workbook of workbooks) {
		if (!workbookIdsWithPages.has(workbook.id)) {
			throw new Error(`El libro "${workbook.id}" debe contener al menos una página`)
		}
	}

	const pageIds = new Set(pages.map((page) => page.id))
	for (const item of items) {
		if (!pageIds.has(item.pageId)) {
			throw new Error(`El elemento "${item.id}" referencia una página inexistente`)
		}
	}

	return { id, version: BOARD_DOCUMENT_VERSION, workbooks, pages, items }
}

function parseWorkbook(value: unknown, path: string): BoardWorkbook {
	const record = asRecord(value, path)
	assertOnlyKeys(record, ['id', 'title', 'order'], path)
	return {
		id: readString(record.id, `${path}.id`),
		title: readString(record.title, `${path}.title`),
		order: readInteger(record.order, `${path}.order`),
	}
}

function parsePage(value: unknown, path: string): BoardPage {
	const record = asRecord(value, path)
	assertOnlyKeys(record, ['id', 'workbookId', 'title', 'order'], path)
	return {
		id: readString(record.id, `${path}.id`),
		workbookId: readString(record.workbookId, `${path}.workbookId`),
		title: readString(record.title, `${path}.title`),
		order: readInteger(record.order, `${path}.order`),
	}
}

export function parseBoardItem(value: unknown, path = 'elemento'): BoardItem {
	const record = asRecord(value, path)
	const type = readString(record.type, `${path}.type`)
	const baseKeys = [
		'id',
		'pageId',
		'rpgEntityId',
		'x',
		'y',
		'rotation',
		'scaleX',
		'scaleY',
		'zIndex',
		'isLocked',
	]
	const typeKeys: Record<string, string[]> = {
		rectangle: ['width', 'height', 'fill', 'stroke', 'strokeWidth'],
		ellipse: ['width', 'height', 'fill', 'stroke', 'strokeWidth'],
		line: ['points', 'closed', 'stroke', 'strokeWidth', 'fill'],
		text: ['text', 'fontSize', 'fontFamily', 'fill', 'align', 'width', 'rollExpression'],
		image: ['src', 'width', 'height', 'altText'],
		video: ['src', 'width', 'height', 'poster'],
		bookmark: ['url', 'title', 'description', 'image', 'favicon', 'width', 'height'],
	}
	const itemKeys = typeKeys[type]
	if (!Array.isArray(itemKeys)) throw new Error(`${path}.type no es compatible: ${type}`)
	assertOnlyKeys(record, ['type', ...baseKeys, ...itemKeys], path)

	const base: BoardItemBase = {
		id: readString(record.id, `${path}.id`),
		pageId: readString(record.pageId, `${path}.pageId`),
		...(record.rpgEntityId === undefined
			? {}
			: { rpgEntityId: readString(record.rpgEntityId, `${path}.rpgEntityId`) }),
		x: readFiniteNumber(record.x, `${path}.x`),
		y: readFiniteNumber(record.y, `${path}.y`),
		rotation: readFiniteNumber(record.rotation, `${path}.rotation`),
		scaleX: readNonZeroNumber(record.scaleX, `${path}.scaleX`),
		scaleY: readNonZeroNumber(record.scaleY, `${path}.scaleY`),
		zIndex: readInteger(record.zIndex, `${path}.zIndex`),
		isLocked: readBoolean(record.isLocked, `${path}.isLocked`),
	}

	switch (type) {
		case 'rectangle':
		case 'ellipse':
			return {
				...base,
				type,
				width: readPositiveNumber(record.width, `${path}.width`),
				height: readPositiveNumber(record.height, `${path}.height`),
				fill: readString(record.fill, `${path}.fill`),
				stroke: readString(record.stroke, `${path}.stroke`),
				strokeWidth: readNonNegativeNumber(record.strokeWidth, `${path}.strokeWidth`),
			}
		case 'line': {
			if (
				!Array.isArray(record.points) ||
				record.points.length < 4 ||
				record.points.length % 2 !== 0
			) {
				throw new Error(`${path}.points debe contener al menos dos pares x/y`)
			}
			return {
				...base,
				type,
				points: record.points.map((point, index) =>
					readFiniteNumber(point, `${path}.points[${index}]`)
				),
				closed: readBoolean(record.closed, `${path}.closed`),
				stroke: readString(record.stroke, `${path}.stroke`),
				strokeWidth: readNonNegativeNumber(record.strokeWidth, `${path}.strokeWidth`),
				...(record.fill === undefined ? {} : { fill: readString(record.fill, `${path}.fill`) }),
			}
		}
		case 'text': {
			const align = readString(record.align, `${path}.align`)
			if (align !== 'left' && align !== 'center' && align !== 'right') {
				throw new Error(`${path}.align debe ser left, center o right`)
			}
			return {
				...base,
				type,
				text: readString(record.text, `${path}.text`, true),
				fontSize: readPositiveNumber(record.fontSize, `${path}.fontSize`),
				fontFamily: readString(record.fontFamily, `${path}.fontFamily`),
				fill: readString(record.fill, `${path}.fill`),
				align,
				...(record.width === undefined
					? {}
					: { width: readPositiveNumber(record.width, `${path}.width`) }),
				...(record.rollExpression === undefined
					? {}
					: { rollExpression: readString(record.rollExpression, `${path}.rollExpression`) }),
			}
		}
		case 'image':
			return {
				...base,
				type,
				src: readMediaUrl(record.src, `${path}.src`),
				width: readPositiveNumber(record.width, `${path}.width`),
				height: readPositiveNumber(record.height, `${path}.height`),
				...(record.altText === undefined
					? {}
					: { altText: readString(record.altText, `${path}.altText`, true) }),
			}
		case 'video':
			return {
				...base,
				type,
				src: readMediaUrl(record.src, `${path}.src`),
				width: readPositiveNumber(record.width, `${path}.width`),
				height: readPositiveNumber(record.height, `${path}.height`),
				...(record.poster === undefined
					? {}
					: { poster: readMediaUrl(record.poster, `${path}.poster`) }),
			}
		case 'bookmark': {
			const url = readString(record.url, `${path}.url`)
			let parsedUrl: URL
			try {
				parsedUrl = new URL(url)
			} catch {
				throw new Error(`${path}.url debe ser una URL válida`)
			}
			if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
				throw new Error(`${path}.url solo admite HTTP o HTTPS`)
			}
			return {
				...base,
				type,
				url,
				title: readString(record.title, `${path}.title`, true),
				description: readString(record.description, `${path}.description`, true),
				...(record.image === undefined
					? {}
					: { image: readString(record.image, `${path}.image`) }),
				...(record.favicon === undefined
					? {}
					: { favicon: readString(record.favicon, `${path}.favicon`) }),
				width: readPositiveNumber(record.width, `${path}.width`),
				height: readPositiveNumber(record.height, `${path}.height`),
			}
		}
		default:
			throw new Error(`${path}.type no es compatible: ${type}`)
	}
}

export function parsePastedBoardItems(value: unknown, pageId: string): BoardItem[] {
	if (!Array.isArray(value)) throw new Error('El portapapeles no contiene una lista de elementos.')
	const ids = new Set<string>()
	return value.map((item, index) => {
		const parsed = parseBoardItem(item, `portapapeles[${index}]`)
		if (ids.has(parsed.id)) throw new Error(`portapapeles[${index}].id duplicado: ${parsed.id}`)
		ids.add(parsed.id)
		return { ...parsed, pageId, x: parsed.x + 24, y: parsed.y + 24 }
	})
}

function asRecord(value: unknown, path: string): Record<string, unknown> {
	if (typeof value !== 'object' || value === null || Array.isArray(value)) {
		throw new Error(`${path} debe ser un objeto`)
	}
	return value as Record<string, unknown>
}

function assertOnlyKeys(record: Record<string, unknown>, allowedKeys: string[], path: string) {
	for (const key of Object.keys(record)) {
		if (!allowedKeys.includes(key)) throw new Error(`${path}.${key} no es un campo compatible`)
	}
}

function readString(value: unknown, path: string, allowEmpty = false): string {
	if (typeof value !== 'string' || (!allowEmpty && value.trim().length === 0)) {
		throw new Error(`${path} debe ser texto${allowEmpty ? '' : ' no vacío'}`)
	}
	return value
}

function readMediaUrl(value: unknown, path: string): string {
	const source = readString(value, path)
	if (source.startsWith('/')) return source
	if (source.startsWith('data:') || source.startsWith('blob:')) return source
	try {
		const url = new URL(source)
		if (url.protocol === 'http:' || url.protocol === 'https:') return source
	} catch {
		// Fall through to the shared validation error below.
	}
	throw new Error(`${path} debe ser una URL de recurso válida`)
}

function readBoolean(value: unknown, path: string): boolean {
	if (typeof value !== 'boolean') throw new Error(`${path} debe ser booleano`)
	return value
}

function readFiniteNumber(value: unknown, path: string): number {
	if (typeof value !== 'number' || !Number.isFinite(value)) {
		throw new Error(`${path} debe ser un número finito`)
	}
	return value
}

function readInteger(value: unknown, path: string): number {
	const number = readFiniteNumber(value, path)
	if (!Number.isInteger(number)) throw new Error(`${path} debe ser un número entero`)
	return number
}

function readPositiveNumber(value: unknown, path: string): number {
	const number = readFiniteNumber(value, path)
	if (number <= 0) throw new Error(`${path} debe ser mayor que cero`)
	return number
}

function readNonZeroNumber(value: unknown, path: string): number {
	const number = readFiniteNumber(value, path)
	if (number === 0) throw new Error(`${path} no puede ser cero`)
	return number
}

function readNonNegativeNumber(value: unknown, path: string): number {
	const number = readFiniteNumber(value, path)
	if (number < 0) throw new Error(`${path} no puede ser negativo`)
	return number
}

function addUniqueId(ids: Set<string>, id: string, path: string) {
	if (ids.has(id)) throw new Error(`${path} duplicado: ${id}`)
	ids.add(id)
}

function compareOrder(a: { order: number; id: string }, b: { order: number; id: string }) {
	return a.order - b.order || a.id.localeCompare(b.id)
}
import { createRuntimeId } from './id'

