import * as Y from 'yjs'
import { describe, expect, it } from 'vitest'
import {
	createRoomInitialDocument,
	readBoardDocument,
	writeBoardDocument,
} from '../shared/boardYjs'
import type { BoardDocument, BoardRectangleItem } from '../shared/boardData'

function rectangle(id: string): BoardRectangleItem {
	return {
		id,
		pageId: 'page:room%3Atest:default',
		type: 'rectangle',
		x: 10,
		y: 20,
		rotation: 0,
		scaleX: 1,
		scaleY: 1,
		zIndex: 0,
		isLocked: false,
		width: 80,
		height: 60,
		fill: '#f97316',
		stroke: '#000000',
		strokeWidth: 1,
	}
}

function withItem(document: BoardDocument, item: BoardRectangleItem): BoardDocument {
	return { ...document, items: [...document.items, item] }
}

describe('shared board Yjs document', () => {
	it('merges concurrent edits to distinct items without replacing the whole board', () => {
		const initial = createRoomInitialDocument('room:test')
		const first = new Y.Doc()
		const second = new Y.Doc()
		writeBoardDocument(first, initial)
		writeBoardDocument(second, initial)
		Y.applyUpdate(second, Y.encodeStateAsUpdate(first))

		const firstBase = readBoardDocument(first)
		const secondBase = readBoardDocument(second)
		writeBoardDocument(first, withItem(firstBase, rectangle('item-a')), firstBase)
		writeBoardDocument(second, withItem(secondBase, rectangle('item-b')), secondBase)
		Y.applyUpdate(first, Y.encodeStateAsUpdate(second))
		Y.applyUpdate(second, Y.encodeStateAsUpdate(first))

		expect(readBoardDocument(first).items.map((item) => item.id).sort()).toEqual([
			'item-a',
			'item-b',
		])
		expect(readBoardDocument(second)).toEqual(readBoardDocument(first))
		first.destroy()
		second.destroy()
	})
})
