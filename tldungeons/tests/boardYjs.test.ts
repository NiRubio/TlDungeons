import * as Y from 'yjs'
import { describe, expect, it } from 'vitest'
import {
	createRoomInitialDocument,
	readBoardDocument,
	readRpgCampaign,
	validateSharedDocument,
	writeBoardDocument,
	writeRpgCampaign,
} from '../shared/boardYjs'
import { createInitialRpgCampaign } from '../shared/rpgData'
import type { BoardDocument, BoardRectangleItem } from '../shared/boardData'

function rectangle(id: string, pageId = 'page:room%3Atest:default'): BoardRectangleItem {
	return {
		id,
		pageId,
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

		expect(readBoardDocument(first).items.map((item) => item.id).sort()).toEqual(['item-a', 'item-b'])
		expect(readBoardDocument(second)).toEqual(readBoardDocument(first))
		first.destroy()
		second.destroy()
	})

	it('rejects a shared document with an invalid RPG campaign', () => {
		const doc = new Y.Doc()
		writeBoardDocument(doc, createRoomInitialDocument('room:test'))
		writeRpgCampaign(doc, createInitialRpgCampaign(), null)
		expect(validateSharedDocument(doc).campaign).toEqual(createInitialRpgCampaign())
		doc.getMap('rpg').set('enemies', [{ id: 'broken', hp: 'not-a-number' }])
		expect(() => validateSharedDocument(doc)).toThrow(/RPG recibidos/)
		expect(() => readRpgCampaign(doc)).toThrow(/RPG recibidos/)
		doc.destroy()
	})

	it('undoes only local changes while preserving remote changes', () => {
		const initial = createRoomInitialDocument('room:undo')
		const first = new Y.Doc()
		const second = new Y.Doc()
		writeBoardDocument(first, initial)
		writeBoardDocument(second, initial)
		Y.applyUpdate(second, Y.encodeStateAsUpdate(first))
		const localOrigin = {}
		const remoteOrigin = {}
		const undoManager = new Y.UndoManager(
			[first.getMap('board'), first.getMap('workbooks'), first.getMap('pages'), first.getMap('items')],
			{ trackedOrigins: new Set([localOrigin]) }
		)
		const pageId = readBoardDocument(first).pages[0].id
		writeBoardDocument(first, withItem(readBoardDocument(first), rectangle('local', pageId)), readBoardDocument(first), localOrigin)
		Y.applyUpdate(second, Y.encodeStateAsUpdate(first))
		writeBoardDocument(second, withItem(readBoardDocument(second), rectangle('remote', pageId)), readBoardDocument(second), remoteOrigin)
		Y.applyUpdate(first, Y.encodeStateAsUpdate(second), remoteOrigin)

		undoManager.undo()
		expect(readBoardDocument(first).items.map((item) => item.id).sort()).toEqual(['remote'])
		undoManager.destroy()
		first.destroy()
		second.destroy()
	})
})
