import { describe, expect, it } from 'vitest'
import {
	createInitialBoardDocument,
	createInitialBoardViewState,
	parseBoardDocument,
	parsePastedBoardItems,
	type BoardItem,
} from '../shared/boardData'

const itemBase = {
	id: 'item-1',
	pageId: 'page-1',
	x: 10,
	y: 20,
	rotation: 0,
	scaleX: 1,
	scaleY: 1,
	zIndex: 0,
	isLocked: false,
}

const validTextItem: BoardItem = {
	...itemBase,
	type: 'text',
	text: 'Iniciativa',
	fontSize: 16,
	fontFamily: 'sans-serif',
	fill: '#000000',
	align: 'left',
}

describe('parseBoardDocument', () => {
	it('creates and reads a navigable initial board', () => {
		const document = createInitialBoardDocument('board-1', 'book-1', 'page-1')
		expect(parseBoardDocument(document)).toEqual(document)
		expect(createInitialBoardViewState(document)).toEqual({
			activeWorkbookId: 'book-1',
			activePageId: 'page-1',
		})
	})

	it('parses all supported serializable item types', () => {
		const items: BoardItem[] = [
			{ ...itemBase, id: 'rect', type: 'rectangle', width: 120, height: 80, fill: '#fff', stroke: '#000', strokeWidth: 1 },
			{ ...itemBase, id: 'ellipse', type: 'ellipse', width: 100, height: 100, fill: '#fff', stroke: '#000', strokeWidth: 1 },
			{ ...itemBase, id: 'line', type: 'line', points: [0, 0, 40, 40], closed: false, stroke: '#000', strokeWidth: 2 },
			validTextItem,
			{ ...itemBase, id: 'image', type: 'image', src: '/api/uploads/image', width: 200, height: 120 },
			{ ...itemBase, id: 'video', type: 'video', src: 'https://example.test/video', width: 320, height: 180 },
			{ ...itemBase, id: 'bookmark', type: 'bookmark', url: 'https://example.test', title: 'Link', description: 'Details', width: 320, height: 160 },
		]
		const document = { ...createInitialBoardDocument('board-1', 'book-1', 'page-1'), items }
		expect(parseBoardDocument(document).items).toEqual(items)
	})

	it('rejects broken references, duplicate IDs, versions, and geometry', () => {
		const document = createInitialBoardDocument('board-1', 'book-1', 'page-1')
		expect(() => parseBoardDocument({ ...document, version: 2 })).toThrow(/no compatible/)
		expect(() => parseBoardDocument({ ...document, pages: [{ id: 'page-2', workbookId: 'missing', title: 'Page', order: 0 }] })).toThrow(/inexistente/)
		expect(() => parseBoardDocument({ ...document, items: [{ ...validTextItem, id: 'page-1' }] })).toThrow(/duplicado/)
		expect(() => parseBoardDocument({ ...document, items: [{ ...itemBase, type: 'line', points: [0, 0, 10], closed: false, stroke: '#000', strokeWidth: 1 }] })).toThrow(/pares x\/y/)
		expect(() => parseBoardDocument({ ...document, items: [{ ...itemBase, type: 'bookmark', url: 'javascript:alert(1)', title: '', description: '', width: 1, height: 1 }] })).toThrow(/HTTP o HTTPS/)
	})

	it('validates pasted items, duplicate IDs, locked items, and media URLs', () => {
		const locked = { ...validTextItem, id: 'locked', isLocked: true }
		expect(parsePastedBoardItems([locked], 'page-2')).toEqual([{ ...locked, pageId: 'page-2', x: 34, y: 44 }])
		expect(() => parsePastedBoardItems([locked, locked], 'page-2')).toThrow(/id duplicado/)
		expect(() => parsePastedBoardItems([{ ...validTextItem, x: '10' }], 'page-2')).toThrow(/x debe ser un/)
		expect(() => parsePastedBoardItems([{ ...itemBase, type: 'image', src: 'javascript:alert(1)', width: 100, height: 100 }], 'page-2')).toThrow(/URL de recurso/)
	})
})
