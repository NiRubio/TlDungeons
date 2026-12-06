import type { BoardDocument, BoardItem } from '../shared/boardData'

export interface BoardApi {
	getDocument(): BoardDocument
	getActivePageId(): string
	getSelectedItem(): BoardItem | undefined
	getItem(itemId: string): BoardItem | undefined
	getViewportCenter(): { x: number; y: number }
	addItem(item: BoardItem): void
	addItems(items: BoardItem[]): void
	updateItem(itemId: string, update: (item: BoardItem) => BoardItem): void
	deleteItem(itemId: string): void
	selectItem(itemId: string | null): void
	subscribe(listener: () => void): () => void
}
