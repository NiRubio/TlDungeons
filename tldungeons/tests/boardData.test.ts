import { describe, expect, it } from 'vitest'
import {
	createInitialBoardViewState,
	createInitialBoardDocument,
	parseBoardDocument,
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
	it('creates a workbook with an independently navigable first page', () => {
		const document = createInitialBoardDocument('board-1', 'book-1', 'page-1')

		expect(document.workbooks).toEqual([{ id: 'book-1', title: 'Libro 1', order: 0 }])
		expect(document.pages).toEqual([
			{ id: 'page-1', workbookId: 'book-1', title: 'Página 1', order: 0 },
		])
		expect(parseBoardDocument(document)).toEqual(document)
		expect(createInitialBoardViewState(document)).toEqual({
			activeWorkbookId: 'book-1',
			activePageId: 'page-1',
		})
		expect(document).not.toHaveProperty('activePageId')
	})

	it('parses each supported serializable canvas item type', () => {
		const items: BoardItem[] = [
			{
				...itemBase,
				id: 'rect-1',
				type: 'rectangle',
				width: 120,
				height: 80,
				fill: '#f97316',
				stroke: '#000000',
				strokeWidth: 1,
			},
			{
				...itemBase,
				id: 'ellipse-1',
				type: 'ellipse',
				width: 100,
				height: 100,
				fill: '#ffffff',
				stroke: '#000000',
				strokeWidth: 1,
			},
			{
				...itemBase,
				id: 'line-1',
				type: 'line',
				points: [0, 0, 40, 40],
				closed: false,
				stroke: '#000000',
				strokeWidth: 2,
			},
			{
				...itemBase,
				id: 'text-1',
				type: 'text',
				text: '+5',
				fontSize: 16,
				fontFamily: 'sans-serif',
				fill: '#000000',
				align: 'left',
				rollExpression: '1d20+5',
			},
			{
				...itemBase,
				id: 'image-1',
				type: 'image',
				src: '/api/uploads/image-1',
				width: 200,
				height: 120,
				altText: 'Mapa',
			},
			{
				...itemBase,
				id: 'video-1',
				type: 'video',
				src: '/api/uploads/video-1',
				width: 320,
				height: 180,
				poster: '/api/uploads/video-poster',
			},
			{
				...itemBase,
				id: 'bookmark-1',
				type: 'bookmark',
				url: 'https://example.test/encounter',
				title: 'Encuentro',
				description: 'Referencia de la aventura',
				width: 320,
				height: 160,
			},
		]

		const document = {
			...createInitialBoardDocument('board-1', 'book-1', 'page-1'),
			items,
		}

		expect(parseBoardDocument(document).items).toEqual(items)
	})

	it('rejects broken workbook, page, and item references', () => {
		const document = createInitialBoardDocument('board-1', 'book-1', 'page-1')

		expect(() =>
			parseBoardDocument({
				...document,
				pages: [{ id: 'page-2', workbookId: 'missing-book', title: 'Página', order: 0 }],
			})
		).toThrow(/libro inexistente/)

		expect(() =>
			parseBoardDocument({
				...document,
				items: [{ ...validTextItem, pageId: 'missing-page' }],
			})
		).toThrow(/página inexistente/)
	})

	it('rejects unsupported versions, duplicate IDs, and invalid geometry', () => {
		const document = createInitialBoardDocument('board-1', 'book-1', 'page-1')

		expect(() => parseBoardDocument({ ...document, version: 2 })).toThrow(/no compatible/)
		expect(() =>
			parseBoardDocument({
				...document,
				items: [{ ...itemBase, type: 'toString' }],
			})
		).toThrow(/type no es compatible/)
		expect(() =>
			parseBoardDocument({
				...document,
				items: [
					{
						...itemBase,
						id: 'page-1',
						type: 'rectangle',
						width: 100,
						height: 80,
						fill: '#ffffff',
						stroke: '#000000',
						strokeWidth: 1,
					},
				],
			})
		).toThrow(/id de elemento duplicado/)
		expect(() =>
			parseBoardDocument({
				...document,
				items: [
					{
						...itemBase,
						type: 'line',
						points: [0, 0, 10],
						closed: false,
						stroke: '#000000',
						strokeWidth: 1,
					},
				],
			})
		).toThrow(/pares x\/y/)
		expect(() =>
			parseBoardDocument({
				...document,
				items: [
					{
						...itemBase,
						type: 'bookmark',
						url: 'javascript:alert(1)',
						title: '',
						description: '',
						width: 320,
						height: 160,
					},
				],
			})
		).toThrow(/solo admite HTTP o HTTPS/)
	})
})
