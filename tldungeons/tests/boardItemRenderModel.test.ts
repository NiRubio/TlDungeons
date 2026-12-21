import { describe, expect, it } from 'vitest'
import { getBoardPageRenderItems } from '../client/boardItemRenderModel'
import { createInitialBoardDocument } from '../shared/boardData'

describe('getBoardPageRenderItems', () => {
	it('filters to one page and returns render descriptors in stable layer order', () => {
		const document = createInitialBoardDocument('board-1', 'book-1', 'page-1')
		document.pages.push({
			id: 'page-2',
			workbookId: 'book-1',
			title: 'Página 2',
			order: 1,
		})
		document.items.push(
			{
				id: 'text-z',
				pageId: 'page-1',
				type: 'text',
				x: 10,
				y: 20,
				rotation: 0,
				scaleX: 1,
				scaleY: 1,
				zIndex: 2,
				isLocked: true,
				text: '+5',
				fontSize: 16,
				fontFamily: 'sans-serif',
				fill: '#000000',
				align: 'left',
				rollExpression: '1d20+5',
			},
			{
				id: 'rect-a',
				pageId: 'page-1',
				type: 'rectangle',
				x: 0,
				y: 0,
				rotation: 0,
				scaleX: 1,
				scaleY: 1,
				zIndex: 1,
				isLocked: false,
				width: 100,
				height: 80,
				fill: '#f97316',
				stroke: '#000000',
				strokeWidth: 1,
			},
			{
				id: 'other-page',
				pageId: 'page-2',
				type: 'image',
				x: 0,
				y: 0,
				rotation: 0,
				scaleX: 1,
				scaleY: 1,
				zIndex: 0,
				isLocked: false,
				src: '/api/uploads/image-1',
				width: 200,
				height: 120,
			},
			{
				id: 'bookmark-b',
				pageId: 'page-1',
				type: 'bookmark',
				x: 30,
				y: 40,
				rotation: 0,
				scaleX: 1,
				scaleY: 1,
				zIndex: 3,
				isLocked: false,
				url: 'https://example.test/encounter',
				title: 'Encounter',
				description: 'A link',
				width: 320,
				height: 160,
			}
		)

		expect(getBoardPageRenderItems(document, 'page-1')).toEqual([
			{
				id: 'rect-a',
				kind: 'Rect',
				x: 0,
				y: 0,
				rotation: 0,
				scaleX: 1,
				scaleY: 1,
				draggable: true,
				width: 100,
				height: 80,
				fill: '#f97316',
				stroke: '#000000',
				strokeWidth: 1,
			},
			{
				id: 'text-z',
				kind: 'Text',
				x: 10,
				y: 20,
				rotation: 0,
				scaleX: 1,
				scaleY: 1,
				draggable: false,
				text: '+5',
				fontSize: 16,
				fontFamily: 'sans-serif',
				fill: '#000000',
				align: 'left',
				rollExpression: '1d20+5',
			},
			{
				id: 'bookmark-b',
				kind: 'Bookmark',
				x: 30,
				y: 40,
				rotation: 0,
				scaleX: 1,
				scaleY: 1,
				draggable: true,
				url: 'https://example.test/encounter',
				title: 'Encounter',
				description: 'A link',
				width: 320,
				height: 160,
			},
		])
	})

	it('fails explicitly when asked for a page outside the document', () => {
		const document = createInitialBoardDocument('board-1', 'book-1', 'page-1')

		expect(() => getBoardPageRenderItems(document, 'missing-page')).toThrow(
			'No existe la página "missing-page" en el documento'
		)
	})
})
