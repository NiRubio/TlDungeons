import {
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
	type KeyboardEvent as ReactKeyboardEvent,
	type ReactNode,
	type CSSProperties,
} from 'react'
import Konva from 'konva'
import {
	Ellipse,
	Group,
	Image as KonvaImage,
	Layer,
	Line,
	Rect,
	Stage,
	Text as KonvaText,
	Transformer,
} from 'react-konva'
import { getBoardPageRenderItems } from '../client/boardItemRenderModel'
import { getBoardBookmarkPreview, uploadBoardAsset } from '../client/boardAssets'
import type { BoardApi } from '../client/boardApi'
import {
	createBoardId,
	createInitialBoardDocument,
	createInitialBoardViewState,
	type BoardImageItem,
	type BoardDocument,
	type BoardItem,
	type BoardTextItem,
	type BoardVideoItem,
} from '../shared/boardData'
import './board.css'

type Tool = 'select' | 'rectangle' | 'ellipse' | 'freehand' | 'text'

interface Point {
	x: number
	y: number
}

interface SelectionBox {
	start: Point
	current: Point
}

type ContextSubmenu = 'edit' | 'organize' | 'reorder' | 'page' | null

interface ContextMenuState {
	x: number
	y: number
	itemIds: string[]
	submenu: ContextSubmenu
}

interface Draft {
	tool: 'rectangle' | 'ellipse' | 'freehand'
	start: Point
	current: Point
	points: number[]
}

interface HistoryState {
	past: BoardDocument[]
	future: BoardDocument[]
}

interface TextEditSession {
	item: BoardTextItem
	text: string
	originalText: string
	isNew: boolean
}

interface BoardEditorProps {
	sharedDocument?: BoardDocument
	onDocumentChange?: (document: BoardDocument) => void
	onBoardApiReady?: (api: BoardApi | null) => void
}

export function BoardEditor({
	sharedDocument,
	onDocumentChange,
	onBoardApiReady,
}: BoardEditorProps = {}) {
	const [initialDocument] = useState(() => sharedDocument ?? createInitialBoardDocument())
	const [document, setDocument] = useState(initialDocument)
	const documentRef = useRef(document)
	documentRef.current = document
	const [viewState, setViewState] = useState(() =>
		createInitialBoardViewState(initialDocument)
	)
	const [viewport, setViewport] = useState({ x: 0, y: 0, scale: 1 })
	const [stageSize, setStageSize] = useState({ width: 0, height: 0 })
	const [tool, setTool] = useState<Tool>('select')
	const [selectedItemId, setSelectedItemId] = useState<string | null>(null)
	const [selectedItemIds, setSelectedItemIds] = useState<string[]>([])
	const [draft, setDraft] = useState<Draft | null>(null)
	const [selectionBox, setSelectionBox] = useState<SelectionBox | null>(null)
	const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null)
	const [history, setHistory] = useState<HistoryState>({ past: [], future: [] })
	const [pageMenuOpen, setPageMenuOpen] = useState(false)
	const [workbookMenuOpen, setWorkbookMenuOpen] = useState(false)
	const [workbookMenuSide, setWorkbookMenuSide] = useState<'left' | 'right'>('right')
	const [renamingPage, setRenamingPage] = useState(false)
	const [pageNameDraft, setPageNameDraft] = useState('')
	const [textEdit, setTextEdit] = useState<TextEditSession | null>(null)
	const [assetBusy, setAssetBusy] = useState(false)
	const [assetError, setAssetError] = useState<string | null>(null)
	const [viewportElement, setViewportElement] = useState<HTMLDivElement | null>(null)
	const [spacePressed, setSpacePressed] = useState(false)
	const headerRef = useRef<HTMLElement | null>(null)
	const fileInputRef = useRef<HTMLInputElement>(null)
	const transformerRef = useRef<Konva.Transformer>(null)
	const nodeRefs = useRef(new Map<string, Konva.Node>())
	const transientItemsRef = useRef(new Map<string, BoardItem>())
	const draggingItemIdRef = useRef<string | null>(null)
	const dragSelectionRef = useRef<Map<string, Point> | null>(null)
	const panning = useRef<{ point: Point; moved: boolean; button: number; itemId?: string } | null>(null)
	const cancelPageRename = useRef(false)
	const textEditorRef = useRef<HTMLTextAreaElement>(null)
	const textEditFinishing = useRef(false)
	const lastWorldPoint = useRef<Point | null>(null)
	const boardApiActionsRef = useRef<Omit<BoardApi, 'subscribe'> | null>(null)
	const boardApiListenersRef = useRef(new Set<() => void>())

	const workbooks = useMemo(
		() => [...document.workbooks].sort(compareOrder),
		[document.workbooks]
	)
	const activeWorkbook = requireValue(
		document.workbooks.find((workbook) => workbook.id === viewState.activeWorkbookId),
		'El libro activo ya no existe en el documento'
	)
	const pages = useMemo(
		() =>
			document.pages
				.filter((page) => page.workbookId === activeWorkbook.id)
				.sort(compareOrder),
		[activeWorkbook.id, document.pages]
	)
	const activePage = requireValue(
		pages.find((page) => page.id === viewState.activePageId),
		'La página activa ya no existe en el libro'
	)

	useEffect(() => {
		if (
			!sharedDocument ||
			getBoardDocumentSignature(sharedDocument) ===
				getBoardDocumentSignature(documentRef.current)
		) {
			return
		}
		documentRef.current = sharedDocument
		setDocument(sharedDocument)
		setHistory({ past: [], future: [] })
		setSelectedItemId(null)
		setSelectedItemIds([])
	}, [sharedDocument])

	useEffect(() => {
		for (const listener of boardApiListenersRef.current) listener()
	}, [document, selectedItemId])
	const renderItems = useMemo(
		() => getBoardPageRenderItems(document, activePage.id),
		[activePage.id, document]
	)
	const selectedItem = document.items.find((item) => item.id === selectedItemId)
	const selectedItems = document.items.filter((item) => selectedItemIds.includes(item.id))

	useEffect(() => {
		if (!viewportElement) return
		const observer = new ResizeObserver(([entry]) => {
			setStageSize({
				width: Math.floor(entry.contentRect.width),
				height: Math.floor(entry.contentRect.height),
			})
		})
		observer.observe(viewportElement)
		return () => observer.disconnect()
	}, [viewportElement])

	useEffect(() => {
		if (!pageMenuOpen && !workbookMenuOpen) return
		const closeMenusOutsideHeader = (event: PointerEvent) => {
			if (event.target instanceof Node && !headerRef.current?.contains(event.target)) {
				setPageMenuOpen(false)
				setWorkbookMenuOpen(false)
			}
		}
		globalThis.document.addEventListener('pointerdown', closeMenusOutsideHeader)
		return () =>
			globalThis.document.removeEventListener('pointerdown', closeMenusOutsideHeader)
	}, [pageMenuOpen, workbookMenuOpen])

	useEffect(() => {
		if (!contextMenu) return
		const closeContextMenu = (event: PointerEvent) => {
			if (event.target instanceof Element && event.target.closest('.board-context-menu')) return
			setContextMenu(null)
		}
		globalThis.document.addEventListener('pointerdown', closeContextMenu)
		return () => globalThis.document.removeEventListener('pointerdown', closeContextMenu)
	}, [contextMenu])

	useEffect(() => {
		if (!textEdit) return
		const input = textEditorRef.current
		input?.focus()
		if (input) input.setSelectionRange(input.value.length, input.value.length)
	}, [textEdit?.item.id])

	useEffect(() => {
		const transformer = transformerRef.current
		if (!transformer) return
		const selectedNodes =
			tool === 'select' && !textEdit
				? selectedItems
						.filter((item) => !item.isLocked)
						.map((item) => nodeRefs.current.get(item.id))
						.filter((node): node is Konva.Node => node !== undefined)
				: []
		transformer.nodes(selectedNodes)
		transformer.getLayer()?.batchDraw()
	}, [renderItems, selectedItems, textEdit, tool])

	useEffect(() => {
		const handleKeyDown = (event: KeyboardEvent) => {
			const editingText =
				event.target instanceof HTMLElement &&
				event.target.closest('input, textarea, select, [contenteditable="true"]')
			if (event.code === 'Space' && !editingText) {
				setSpacePressed(true)
				event.preventDefault()
			}
			if (editingText) return
			if (!event.ctrlKey && !event.metaKey && !event.altKey) {
				const toolShortcuts: Record<string, Tool> = {
					v: 'select',
					r: 'rectangle',
					o: 'ellipse',
					d: 'freehand',
					t: 'text',
				}
				const shortcutTool = toolShortcuts[event.key.toLowerCase()]
				if (shortcutTool) {
					event.preventDefault()
					setDraft(null)
					setTool(shortcutTool)
					return
				}
			}
			if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
				event.preventDefault()
				if (event.shiftKey) redo()
				else undo()
				return
			}
			if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'y') {
				event.preventDefault()
				redo()
				return
			}
			if (event.key === 'Escape') {
				if (pageMenuOpen || workbookMenuOpen) {
					setPageMenuOpen(false)
					setWorkbookMenuOpen(false)
					return
				}
				setDraft(null)
				setTool('select')
				selectItems([])
				return
			}
			if (event.key === 'Delete' || event.key === 'Backspace') {
				if (selectedItemId) {
					event.preventDefault()
					deleteSelectedItem()
				}
			}
		}
		const handleKeyUp = (event: KeyboardEvent) => {
			if (event.code === 'Space') setSpacePressed(false)
		}
		window.addEventListener('keydown', handleKeyDown)
		window.addEventListener('keyup', handleKeyUp)
		return () => {
			window.removeEventListener('keydown', handleKeyDown)
			window.removeEventListener('keyup', handleKeyUp)
		}
	})

	useEffect(() => {
		const handlePaste = (event: ClipboardEvent) => {
			if (
				event.target instanceof HTMLElement &&
				event.target.closest('input, textarea, select, [contenteditable="true"]')
			) {
				return
			}
			const files = Array.from(event.clipboardData?.items ?? [])
				.map((item) => item.getAsFile())
				.filter((file): file is File => file !== null)
			if (files.length) {
				event.preventDefault()
				void addMediaFiles(files, lastWorldPoint.current ?? getDefaultMediaPoint())
				return
			}
			const text = event.clipboardData?.getData('text/plain').trim()
			if (!text || !/^https?:\/\/\S+$/i.test(text)) return
			event.preventDefault()
			void addBookmark(text, lastWorldPoint.current ?? getDefaultMediaPoint())
		}
		window.addEventListener('paste', handlePaste)
		return () => window.removeEventListener('paste', handlePaste)
	})

	function commitDocument(nextDocument: BoardDocument) {
		const currentDocument = documentRef.current
		if (nextDocument === currentDocument) return
		setHistory((current) => ({
			past: [...current.past, currentDocument].slice(-50),
			future: [],
		}))
		documentRef.current = nextDocument
		setDocument(nextDocument)
		onDocumentChange?.(nextDocument)
	}

	function undo() {
		const previous = history.past[history.past.length - 1]
		if (!previous) return
		setHistory({
			past: history.past.slice(0, -1),
			future: [document, ...history.future],
		})
		documentRef.current = previous
		setDocument(previous)
		setSelectedItemId(null)
	}

	function redo() {
		const next = history.future[0]
		if (!next) return
		setHistory({
			past: [...history.past, document].slice(-50),
			future: history.future.slice(1),
		})
		documentRef.current = next
		setDocument(next)
		setSelectedItemId(null)
	}

	function addWorkbook() {
		const workbookId = createBoardId('workbook')
		const pageId = createBoardId('page')
		const nextOrder = Math.max(-1, ...document.workbooks.map((item) => item.order)) + 1
		const workbook = {
			id: workbookId,
			title: `Libro ${document.workbooks.length + 1}`,
			order: nextOrder,
		}
		const page = { id: pageId, workbookId, title: 'Página 1', order: 0 }
		commitDocument({
			...document,
			workbooks: [...document.workbooks, workbook],
			pages: [...document.pages, page],
		})
		setViewState({ activeWorkbookId: workbookId, activePageId: pageId })
		setSelectedItemId(null)
		setWorkbookMenuOpen(false)
	}

	function toggleWorkbookMenu(side: 'left' | 'right') {
		setPageMenuOpen(false)
		if (workbookMenuOpen && workbookMenuSide === side) {
			setWorkbookMenuOpen(false)
			return
		}
		setWorkbookMenuSide(side)
		setWorkbookMenuOpen(true)
	}

	function togglePageMenu() {
		setWorkbookMenuOpen(false)
		setPageMenuOpen((open) => !open)
	}

	function addPage() {
		const workbookPages = document.pages.filter(
			(page) => page.workbookId === activeWorkbook.id
		)
		const nextOrder = Math.max(-1, ...workbookPages.map((page) => page.order)) + 1
		const pageId = createBoardId('page')
		const page = {
			id: pageId,
			workbookId: activeWorkbook.id,
			title: `Página ${workbookPages.length + 1}`,
			order: nextOrder,
		}
		commitDocument({ ...document, pages: [...document.pages, page] })
		setViewState({ activeWorkbookId: activeWorkbook.id, activePageId: pageId })
		setSelectedItemId(null)
		setPageMenuOpen(false)
	}

	function switchWorkbook(workbookId: string) {
		const firstPage = document.pages.filter((page) => page.workbookId === workbookId).sort(compareOrder)[0]
		if (!firstPage) throw new Error(`El libro "${workbookId}" no contiene páginas`)
		setViewState({ activeWorkbookId: workbookId, activePageId: firstPage.id })
		setSelectedItemId(null)
		setWorkbookMenuOpen(false)
	}

	function switchPage(pageId: string) {
		if (!pages.some((page) => page.id === pageId)) {
			throw new Error(`La página "${pageId}" no pertenece al libro activo`)
		}
		setViewState({ activeWorkbookId: activeWorkbook.id, activePageId: pageId })
		setSelectedItemId(null)
		setPageMenuOpen(false)
	}

	function renameActivePage(title: string) {
		const nextTitle = title.trim()
		if (!nextTitle || nextTitle === activePage.title) return
		commitDocument({
			...document,
			pages: document.pages.map((page) =>
				page.id === activePage.id ? { ...page, title: nextTitle } : page
			),
		})
	}

	function updateItem(itemId: string, update: (item: BoardItem) => BoardItem) {
		const currentDocument = documentRef.current
		const item = currentDocument.items.find((entry) => entry.id === itemId)
		if (!item) return
		commitDocument({
			...currentDocument,
			items: currentDocument.items.map((entry) => (entry.id === itemId ? update(item) : entry)),
		})
	}

	function startItemDrag(itemId: string) {
		const ids = selectedItemIds.includes(itemId) ? selectedItemIds : [itemId]
		if (!selectedItemIds.includes(itemId)) selectItems(ids, itemId)
		dragSelectionRef.current = new Map(
			documentRef.current.items
				.filter((item) => ids.includes(item.id))
				.map((item) => [item.id, { x: item.x, y: item.y }])
		)
	}

	function updateItemPositionDuringDrag(itemId: string) {
		const node = nodeRefs.current.get(itemId)
		if (!node) return
		const currentDocument = documentRef.current
		const dragSelection = dragSelectionRef.current ?? new Map([[itemId, { x: node.x(), y: node.y() }]])
		const activeStart = dragSelection.get(itemId) ?? { x: node.x(), y: node.y() }
		const dx = node.x() - activeStart.x
		const dy = node.y() - activeStart.y
		draggingItemIdRef.current = itemId
		for (const [id, start] of dragSelection) {
			const currentItem = transientItemsRef.current.get(id) ??
				currentDocument.items.find((item) => item.id === id)
			if (!currentItem) continue
			const nextPosition = id === itemId ? { x: node.x(), y: node.y() } : { x: start.x + dx, y: start.y + dy }
			const itemNode = nodeRefs.current.get(id)
			if (itemNode && id !== itemId) itemNode.position(nextPosition)
			transientItemsRef.current.set(id, { ...currentItem, ...nextPosition })
		}
		for (const listener of boardApiListenersRef.current) listener()
	}

	function finishItemDrag(itemId: string) {
		const currentDocument = documentRef.current
		const node = nodeRefs.current.get(itemId)
		const nextItems = currentDocument.items.map((item) => {
			const transientItem = transientItemsRef.current.get(item.id)
			if (item.id === itemId && node) return { ...item, x: node.x(), y: node.y() }
			return transientItem ?? item
		})
		transientItemsRef.current.clear()
		draggingItemIdRef.current = null
		dragSelectionRef.current = null
		commitDocument({ ...currentDocument, items: nextItems })
	}

	function updateItemTransient(itemId: string, update: (item: BoardItem) => BoardItem) {
		const currentItem = transientItemsRef.current.get(itemId) ??
			documentRef.current.items.find((item) => item.id === itemId)
		if (!currentItem) return
		const nextItem = update(currentItem)
		transientItemsRef.current.set(itemId, nextItem)
		applyItemToNode(nextItem)
		for (const listener of boardApiListenersRef.current) listener()
	}

	function applyItemToNode(item: BoardItem) {
		const node = nodeRefs.current.get(item.id)
		if (!node) return
		node.setAttrs({
			x: item.x,
			y: item.y,
			rotation: item.rotation,
			scaleX: item.scaleX,
			scaleY: item.scaleY,
		})
		if ('width' in item) node.setAttr('width', item.width)
		if ('height' in item) node.setAttr('height', item.height)
		if (item.type === 'text') node.setAttrs({ text: item.text, fill: item.fill })
		if (item.type === 'rectangle') node.setAttrs({ fill: item.fill, stroke: item.stroke })
		node.getLayer()?.batchDraw()
	}

	function deleteSelectedItem() {
		const ids = selectedItemIds.length ? selectedItemIds : selectedItemId ? [selectedItemId] : []
		const deletableIds = new Set(
			document.items.filter((item) => ids.includes(item.id) && !item.isLocked).map((item) => item.id)
		)
		if (!deletableIds.size) return
		commitDocument({
			...document,
			items: document.items.filter((item) => !deletableIds.has(item.id)),
		})
		setSelectedItemId(null)
		setSelectedItemIds([])
	}

	function selectItems(ids: string[], primaryId = ids[0] ?? null) {
		setSelectedItemIds(ids)
		setSelectedItemId(primaryId)
	}

	function selectItem(itemId: string, additive = false) {
		if (!additive) {
			selectItems([itemId], itemId)
			return
		}
		const nextIds = selectedItemIds.includes(itemId)
			? selectedItemIds.filter((id) => id !== itemId)
			: [...selectedItemIds, itemId]
		selectItems(nextIds, nextIds.includes(itemId) ? itemId : nextIds[0] ?? null)
	}

	function getContextItems(): BoardItem[] {
		const ids = new Set(contextMenu?.itemIds ?? selectedItemIds)
		return documentRef.current.items.filter((item) => ids.has(item.id) && !item.isLocked)
	}

	function openContextMenu(clientX: number, clientY: number, itemId?: string) {
		const itemIds = itemId
			? selectedItemIds.includes(itemId)
				? selectedItemIds
				: [itemId]
			: selectedItemIds
		if (!itemIds.length) return
		const bounds = viewportElement?.getBoundingClientRect()
		if (!bounds) return
		selectItems(itemIds, itemIds[0])
		setContextMenu({
			x: clientX - bounds.left,
			y: clientY - bounds.top,
			itemIds,
			submenu: null,
		})
	}

	function updateContextItems(update: (item: BoardItem) => BoardItem) {
		const items = getContextItems()
		if (!items.length) return
		const ids = new Set(items.map((item) => item.id))
		commitDocument({
			...documentRef.current,
			items: documentRef.current.items.map((item) => (ids.has(item.id) ? update(item) : item)),
		})
	}

	function frameContextItems() {
		const items = getContextItems()
		if (!items.length || !stageSize.width || !stageSize.height) return
		const left = Math.min(...items.map((item) => item.x))
		const top = Math.min(...items.map((item) => item.y))
		const right = Math.max(...items.map((item) => item.x + getItemWidth(item)))
		const bottom = Math.max(...items.map((item) => item.y + getItemHeight(item)))
		const center = { x: (left + right) / 2, y: (top + bottom) / 2 }
		setViewport((current) => ({
			...current,
			x: stageSize.width / 2 - center.x * current.scale,
			y: stageSize.height / 2 - center.y * current.scale,
		}))
		setContextMenu(null)
	}

	function flipContextItems(axis: 'x' | 'y') {
		updateContextItems((item) =>
			axis === 'x' ? { ...item, scaleX: -item.scaleX } : { ...item, scaleY: -item.scaleY }
		)
		setContextMenu(null)
	}

	function toggleContextItemLocks() {
		const ids = new Set(contextMenu?.itemIds ?? selectedItemIds)
		const items = documentRef.current.items.filter((item) => ids.has(item.id))
		if (!items.length) return
		const shouldLock = items.some((item) => !item.isLocked)
		commitDocument({
			...documentRef.current,
			items: documentRef.current.items.map((item) =>
				ids.has(item.id) ? { ...item, isLocked: shouldLock } : item
			),
		})
		setContextMenu(null)
	}

	function reorderContextItems(direction: 'front' | 'forward' | 'backward' | 'back') {
		const items = getContextItems()
		if (!items.length) return
		const ids = new Set(items.map((item) => item.id))
		const pageItems = documentRef.current.items.filter(
			(item) => item.pageId === activePage.id && item.zIndex !== Number.MAX_SAFE_INTEGER
		)
		const selected = pageItems.filter((item) => ids.has(item.id))
		const other = pageItems.filter((item) => !ids.has(item.id))
		let ordered: BoardItem[]
		if (direction === 'front') ordered = [...other, ...selected]
		else if (direction === 'back') ordered = [...selected, ...other]
		else {
			const sorted = [...pageItems].sort((a, b) => a.zIndex - b.zIndex || a.id.localeCompare(b.id))
			const offset = direction === 'forward' ? 1 : -1
			ordered = sorted.map((item, index) => {
				if (!ids.has(item.id)) return item
				const targetIndex = Math.max(0, Math.min(sorted.length - 1, index + offset))
				return sorted[targetIndex]
			})
			const unique = [...new Set(ordered.map((item) => item.id))]
			ordered = unique.map((id) => sorted.find((item) => item.id === id) as BoardItem)
		}
		const zById = new Map(ordered.map((item, index) => [item.id, index]))
		commitDocument({
			...documentRef.current,
			items: documentRef.current.items.map((item) =>
				zById.has(item.id) ? { ...item, zIndex: zById.get(item.id) ?? item.zIndex } : item
			),
		})
		setContextMenu(null)
	}

	function moveContextItemsToPage(pageId: string) {
		const page = documentRef.current.pages.find((item) => item.id === pageId)
		if (!page) return
		updateContextItems((item) => ({ ...item, pageId }))
		setContextMenu(null)
	}

	async function copyContextItems() {
		const items = getContextItems()
		if (!items.length) return
		try {
			await navigator.clipboard.writeText(JSON.stringify(items))
		} catch {
			setAssetError('No se pudieron copiar los elementos.')
		}
		setContextMenu(null)
	}

	async function pasteContextItems() {
		try {
			const parsed: unknown = JSON.parse(await navigator.clipboard.readText())
			if (!Array.isArray(parsed)) return
			const pasted = parsed
				.filter((item): item is BoardItem => typeof item === 'object' && item !== null && 'type' in item)
				.map((item) => ({ ...item, id: createBoardId('item'), pageId: activePage.id, x: item.x + 24, y: item.y + 24 }))
			if (pasted.length) commitDocument({ ...documentRef.current, items: [...documentRef.current.items, ...pasted] })
		} catch {
			setAssetError('El portapapeles no contiene elementos de la pizarra.')
		}
		setContextMenu(null)
	}

	function duplicateContextItems() {
		const copies = getContextItems().map((item) => ({ ...item, id: createBoardId('item'), x: item.x + 24, y: item.y + 24 }))
		if (copies.length) commitDocument({ ...documentRef.current, items: [...documentRef.current.items, ...copies] })
		setContextMenu(null)
	}

	function deleteContextItems() {
		const ids = new Set(getContextItems().map((item) => item.id))
		if (!ids.size) return
		commitDocument({ ...documentRef.current, items: documentRef.current.items.filter((item) => !ids.has(item.id)) })
		selectItems([])
		setContextMenu(null)
	}

	function selectAllContextItems() {
		const ids = documentRef.current.items
			.filter((item) => item.pageId === activePage.id && !item.isLocked && item.zIndex !== Number.MAX_SAFE_INTEGER)
			.map((item) => item.id)
		selectItems(ids)
		setContextMenu(null)
	}

	function toggleSelectedItemLock() {
		if (!selectedItem) return
		updateItem(selectedItem.id, (item) => ({ ...item, isLocked: !item.isLocked }))
	}

	function addItem(item: BoardItem) {
		commitDocument({ ...document, items: [...document.items, item] })
		setSelectedItemId(null)
	}

	function getDefaultMediaPoint(offset = 0): Point {
		return {
			x: (stageSize.width / 2 - viewport.x) / viewport.scale + offset,
			y: (stageSize.height / 2 - viewport.y) / viewport.scale + offset,
		}
	}

	async function addMediaFile(file: File, point: Point, zIndex: number): Promise<BoardItem> {
		const kind = file.type.startsWith('image/')
			? 'image'
			: file.type.startsWith('video/')
				? 'video'
				: undefined
		if (!kind) throw new Error(`${file.name}: tipo de archivo no compatible.`)

		const dimensions = await readMediaDimensions(file)
		const scale = Math.min(1, 500 / dimensions.width, 400 / dimensions.height)
		const width = Math.max(1, dimensions.width * scale)
		const height = Math.max(1, dimensions.height * scale)
		const src = await uploadBoardAsset(file)
		const base = {
			id: createBoardId('item'),
			pageId: activePage.id,
			x: point.x,
			y: point.y,
			rotation: 0,
			scaleX: 1,
			scaleY: 1,
			zIndex,
			isLocked: false,
			src,
			width,
			height,
		}
		const item: BoardImageItem | BoardVideoItem =
			kind === 'image'
				? { ...base, type: 'image', altText: file.name }
				: { ...base, type: 'video' }
		return item
	}

	async function addMediaFiles(files: File[], point: Point) {
		setAssetBusy(true)
		setAssetError(null)
		const errors: string[] = []
		const addedItems: BoardItem[] = []
		const firstZIndex = nextZIndex()
		for (const [index, file] of files.entries()) {
			try {
				addedItems.push(
					await addMediaFile(
						file,
						{ x: point.x + index * 24, y: point.y + index * 24 },
						firstZIndex + index
					)
				)
			} catch (error) {
				errors.push(error instanceof Error ? error.message : `No se pudo cargar ${file.name}.`)
			}
		}
		if (addedItems.length) {
			const currentDocument = documentRef.current
			commitDocument({ ...currentDocument, items: [...currentDocument.items, ...addedItems] })
			setSelectedItemId(null)
		}
		setAssetError(errors.length ? errors.join(' ') : null)
		setAssetBusy(false)
	}

	async function addBookmark(url: string, point: Point) {
		setAssetBusy(true)
		setAssetError(null)
		try {
			const preview = await getBoardBookmarkPreview(url)
			const currentDocument = documentRef.current
			const pageItems = currentDocument.items.filter((item) => item.pageId === activePage.id)
			const item: BoardItem = {
				id: createBoardId('item'),
				pageId: activePage.id,
				type: 'bookmark',
				x: point.x,
				y: point.y,
				rotation: 0,
				scaleX: 1,
				scaleY: 1,
				zIndex: Math.max(-1, ...pageItems.map((existing) => existing.zIndex)) + 1,
				isLocked: false,
				url: preview.url,
				title: preview.title,
				description: preview.description,
				...(preview.image ? { image: preview.image } : {}),
				...(preview.favicon ? { favicon: preview.favicon } : {}),
				width: 320,
				height: 160,
			}
			commitDocument({ ...currentDocument, items: [...currentDocument.items, item] })
			setSelectedItemId(null)
		} catch (error) {
			setAssetError(error instanceof Error ? error.message : 'No se pudo cargar la vista previa.')
		} finally {
			setAssetBusy(false)
		}
	}

	function pointFromClient(clientX: number, clientY: number): Point {
		const bounds = viewportElement?.getBoundingClientRect()
		if (!bounds) return getDefaultMediaPoint()
		return {
			x: (clientX - bounds.left - viewport.x) / viewport.scale,
			y: (clientY - bounds.top - viewport.y) / viewport.scale,
		}
	}

	function beginTextEditing(item: BoardTextItem, isNew: boolean) {
		textEditFinishing.current = false
		setSelectedItemId(isNew ? null : item.id)
		setTextEdit({
			item,
			text: isNew ? '' : item.text,
			originalText: item.text,
			isNew,
		})
	}

	function finishTextEditing(save: boolean) {
		const session = textEdit
		if (!session || textEditFinishing.current) return
		textEditFinishing.current = true
		setTextEdit(null)
		if (!save) return
		if (session.isNew) {
			if (!session.text.trim()) return
			addItem({ ...session.item, text: session.text })
			return
		}
		if (session.text !== session.originalText) {
			updateItem(session.item.id, (item) =>
				item.type === 'text' ? { ...item, text: session.text } : item
			)
		}
	}

	function nextZIndex() {
		return (
			Math.max(
				-1,
				...document.items
					.filter((item) => item.pageId === activePage.id)
					.map((item) => item.zIndex)
			) + 1
		)
	}

	function getWorldPoint(stage: Konva.Stage): Point | undefined {
		const pointer = stage.getPointerPosition()
		if (!pointer) return undefined
		return {
			x: (pointer.x - viewport.x) / viewport.scale,
			y: (pointer.y - viewport.y) / viewport.scale,
		}
	}

	function getItemIdForNode(node: Konva.Node): string | undefined {
		let current: Konva.Node | null = node
		const itemIds = new Set(documentRef.current.items.map((item) => item.id))
		while (current) {
			const id = current.id()
			if (itemIds.has(id)) return id
			current = current.getParent()
		}
		return undefined
	}

	function handleCanvasMouseDown(event: Konva.KonvaEventObject<MouseEvent>) {
		const stage = event.target.getStage()
		if (!stage) return
		const pointer = stage.getPointerPosition()
		const worldPoint = getWorldPoint(stage)
		if (!pointer || !worldPoint) return

		if (spacePressed || event.evt.button === 2 || event.evt.button === 1) {
			event.evt.preventDefault()
			panning.current = {
				point: pointer,
				moved: false,
				button: event.evt.button,
				itemId: event.evt.button === 2 ? getItemIdForNode(event.target) : undefined,
			}
			return
		}
		if (tool === 'select' && event.target === stage) {
			setSelectionBox({ start: worldPoint, current: worldPoint })
			selectItems([])
			return
		}
		if (tool === 'select') return
		if (tool === 'text') return
		setDraft({
			tool,
			start: worldPoint,
			current: worldPoint,
			points: [0, 0],
		})
	}

	function handleCanvasClick(event: Konva.KonvaEventObject<MouseEvent>) {
		const stage = event.target.getStage()
		const worldPoint = stage ? getWorldPoint(stage) : undefined
		if (!worldPoint) return
		lastWorldPoint.current = worldPoint
		if (tool !== 'text') return
		beginTextEditing(
			{
				id: createBoardId('item'),
				pageId: activePage.id,
				type: 'text',
				x: worldPoint.x,
				y: worldPoint.y,
				rotation: 0,
				scaleX: 1,
				scaleY: 1,
				zIndex: nextZIndex(),
				isLocked: false,
				text: '',
				fontSize: 24,
				fontFamily: 'sans-serif',
				fill: '#172033',
				align: 'left',
				width: 240,
			},
			true
		)
	}

	function handleCanvasMouseMove(event: Konva.KonvaEventObject<MouseEvent>) {
		const stage = event.target.getStage()
		const pointer = stage?.getPointerPosition()
		if (!pointer) return

		if (panning.current) {
			const dx = pointer.x - panning.current.point.x
			const dy = pointer.y - panning.current.point.y
			if (dx !== 0 || dy !== 0) panning.current.moved = true
			panning.current.point = pointer
			setViewport((current) => ({ ...current, x: current.x + dx, y: current.y + dy }))
			return
		}

		const worldPoint = stage ? getWorldPoint(stage) : undefined
		if (!worldPoint) return
		lastWorldPoint.current = worldPoint
		if (selectionBox) {
			setSelectionBox((current) => (current ? { ...current, current: worldPoint } : null))
			return
		}
		if (!draft) return
		setDraft((current) => {
			if (!current) return null
			return {
				...current,
				current: worldPoint,
				points:
					current.tool === 'freehand'
						? [...current.points, worldPoint.x - current.start.x, worldPoint.y - current.start.y]
						: current.points,
			}
		})
	}

	function handleCanvasMouseUp(event?: Konva.KonvaEventObject<MouseEvent>) {
		if (panning.current) {
			const pan = panning.current
			panning.current = null
			if (pan.button === 2 && !pan.moved && event) {
				openContextMenu(event.evt.clientX, event.evt.clientY, pan.itemId)
			}
			return
		}
		if (selectionBox) {
			const left = Math.min(selectionBox.start.x, selectionBox.current.x)
			const top = Math.min(selectionBox.start.y, selectionBox.current.y)
			const right = Math.max(selectionBox.start.x, selectionBox.current.x)
			const bottom = Math.max(selectionBox.start.y, selectionBox.current.y)
			const ids = document.items
				.filter((item) => item.pageId === activePage.id)
				.filter((item) => !item.isLocked && item.zIndex !== Number.MAX_SAFE_INTEGER)
				.filter((item) => {
					const width = getItemWidth(item) * Math.abs(item.scaleX)
					const height = getItemHeight(item) * Math.abs(item.scaleY)
					const itemLeft = item.x + Math.min(0, width)
					const itemTop = item.y + Math.min(0, height)
					const itemRight = item.x + Math.max(0, width)
					const itemBottom = item.y + Math.max(0, height)
					return itemLeft >= left && itemTop >= top && itemRight <= right && itemBottom <= bottom
				})
				.map((item) => item.id)
			selectItems(ids)
			setSelectionBox(null)
			return
		}
		if (!draft) return

		const { start, current, tool: draftTool } = draft
		const x = Math.min(start.x, current.x)
		const y = Math.min(start.y, current.y)
		const width = Math.abs(current.x - start.x)
		const height = Math.abs(current.y - start.y)
		const common = {
			id: createBoardId('item'),
			pageId: activePage.id,
			x: draftTool === 'freehand' ? start.x : x,
			y: draftTool === 'freehand' ? start.y : y,
			rotation: 0,
			scaleX: 1,
			scaleY: 1,
			zIndex: nextZIndex(),
			isLocked: false,
		}

		if (draftTool === 'freehand' && draft.points.length >= 4) {
			addItem({
				...common,
				type: 'line',
				points: draft.points,
				closed: false,
				stroke: '#172033',
				strokeWidth: 3,
			})
		} else if (width >= 8 && height >= 8 && draftTool === 'rectangle') {
			addItem({
				...common,
				type: 'rectangle',
				width,
				height,
				fill: '#f97316',
				stroke: '#172033',
				strokeWidth: 1,
			})
		} else if (width >= 8 && height >= 8 && draftTool === 'ellipse') {
			addItem({
				...common,
				type: 'ellipse',
				width,
				height,
				fill: '#93c5fd',
				stroke: '#172033',
				strokeWidth: 1,
			})
		}
		setDraft(null)
	}

	function handleWheel(event: Konva.KonvaEventObject<WheelEvent>) {
		event.evt.preventDefault()
		const stage = event.target.getStage()
		const pointer = stage?.getPointerPosition()
		if (!pointer) return

		const nextScale = clamp(
			viewport.scale * (event.evt.deltaY < 0 ? 1.1 : 1 / 1.1),
			0.2,
			4
		)
		const worldPoint = {
			x: (pointer.x - viewport.x) / viewport.scale,
			y: (pointer.y - viewport.y) / viewport.scale,
		}
		setViewport({
			scale: nextScale,
			x: pointer.x - worldPoint.x * nextScale,
			y: pointer.y - worldPoint.y * nextScale,
		})
	}

	function zoomByStep(factor: number) {
	setZoomAtCenter(clamp(viewport.scale * factor, 0.2, 4))
}

function setZoomAtCenter(nextScale: number) {
	const center = {
		x: stageSize.width / 2,
		y: stageSize.height / 2,
	}
	const worldPoint = {
		x: (center.x - viewport.x) / viewport.scale,
		y: (center.y - viewport.y) / viewport.scale,
	}
	setViewport({
		scale: nextScale,
		x: center.x - worldPoint.x * nextScale,
		y: center.y - worldPoint.y * nextScale,
	})
}

function handleTransformEnd(itemId: string) {
		const node = nodeRefs.current.get(itemId)
		if (!node) return
		updateItem(itemId, (item) => ({
			...item,
			x: node.x(),
			y: node.y(),
			rotation: node.rotation(),
			scaleX: node.scaleX(),
			scaleY: node.scaleY(),
		}))
	}

	function renameOnKeyDown(event: ReactKeyboardEvent<HTMLInputElement>) {
		if (event.key === 'Enter') {
			event.preventDefault()
			renameActivePage(pageNameDraft)
			setRenamingPage(false)
		}
		if (event.key === 'Escape') {
			cancelPageRename.current = true
			setRenamingPage(false)
		}
	}

	const textEditStyle: CSSProperties | undefined = textEdit
		? {
				left: viewport.x + textEdit.item.x * viewport.scale,
				top: viewport.y + textEdit.item.y * viewport.scale,
				width:
					(textEdit.item.width ?? 240) *
					Math.abs(viewport.scale * textEdit.item.scaleX),
				fontSize:
					textEdit.item.fontSize *
					Math.abs(viewport.scale * textEdit.item.scaleY),
				fontFamily: textEdit.item.fontFamily,
				color: textEdit.item.fill,
				textAlign: textEdit.item.align,
				transform: `rotate(${textEdit.item.rotation}deg)`,
			}
		: undefined

	const pageName = renamingPage ? (
		<input
			autoFocus
			aria-label="Nombre de página"
			className="board-page-name-input"
			value={pageNameDraft}
			onFocus={(event) => event.currentTarget.select()}
			onChange={(event) => setPageNameDraft(event.target.value)}
			onBlur={() => {
				if (cancelPageRename.current) {
					cancelPageRename.current = false
					return
				}
				renameActivePage(pageNameDraft)
				setRenamingPage(false)
			}}
			onKeyDown={renameOnKeyDown}
		/>
	) : (
		<button
			className="board-breadcrumb-page"
			title="Pulsa para cambiar el nombre de la página"
			onClick={() => {
				setPageNameDraft(activePage.title)
				setRenamingPage(true)
			}}
		>
			{activePage.title}
		</button>
	)

	boardApiActionsRef.current = {
		getDocument: () => documentRef.current,
		getActivePageId: () => activePage.id,
		getSelectedItem: () =>
			documentRef.current.items.find((item) => item.id === selectedItemId),
		getItem: (itemId) => transientItemsRef.current.get(itemId) ?? documentRef.current.items.find((item) => item.id === itemId),
		getViewportCenter: getDefaultMediaPoint,
		addItem: (item) =>
			requireValue(boardApiActionsRef.current, 'La API de pizarra no está lista.').addItems([item]),
		addItems: (items) => {
			const currentDocument = documentRef.current
			const currentIds = new Set(currentDocument.items.map((item) => item.id))
			for (const item of items) {
				if (currentIds.has(item.id)) {
					throw new Error(`El elemento "${item.id}" ya existe en la pizarra.`)
				}
				currentIds.add(item.id)
			}
			commitDocument({ ...currentDocument, items: [...currentDocument.items, ...items] })
			setSelectedItemId(null)
		},
		updateItem: (itemId, update) => {
			const currentDocument = documentRef.current
			const currentItem = currentDocument.items.find((item) => item.id === itemId)
			if (!currentItem) throw new Error(`No existe el elemento "${itemId}".`)
			const updatedItem = update(currentItem)
			if (updatedItem.id !== itemId) {
				throw new Error('La actualización no puede cambiar el ID del elemento.')
			}
			commitDocument({
				...currentDocument,
				items: currentDocument.items.map((item) =>
					item.id === itemId ? updatedItem : item
				),
			})
		},
		updateItemTransient,
		isDragging: () => draggingItemIdRef.current !== null,
		deleteItem: (itemId) => {
			const currentDocument = documentRef.current
			if (!currentDocument.items.some((item) => item.id === itemId)) {
				throw new Error(`No existe el elemento "${itemId}".`)
			}
			commitDocument({
				...currentDocument,
				items: currentDocument.items.filter((item) => item.id !== itemId),
			})
			setSelectedItemId((selectedId) => (selectedId === itemId ? null : selectedId))
		},
		selectItem: (itemId) => {
			if (itemId && !documentRef.current.items.some((item) => item.id === itemId)) {
				throw new Error(`No existe el elemento "${itemId}".`)
			}
			selectItems(itemId ? [itemId] : [])
		},
	}
	const boardApi = useMemo<BoardApi>(
		() => ({
			getDocument: () =>
				requireValue(boardApiActionsRef.current, 'La API de pizarra no está lista.').getDocument(),
			getActivePageId: () =>
				requireValue(boardApiActionsRef.current, 'La API de pizarra no está lista.').getActivePageId(),
			getSelectedItem: () =>
				requireValue(boardApiActionsRef.current, 'La API de pizarra no está lista.').getSelectedItem(),
			getItem: (itemId) =>
				requireValue(boardApiActionsRef.current, 'La API de pizarra no está lista.').getItem(itemId),
			getViewportCenter: () =>
				requireValue(boardApiActionsRef.current, 'La API de pizarra no está lista.').getViewportCenter(),
			addItem: (item) =>
				requireValue(boardApiActionsRef.current, 'La API de pizarra no está lista.').addItem(item),
			addItems: (items) =>
				requireValue(boardApiActionsRef.current, 'La API de pizarra no está lista.').addItems(items),
			updateItem: (itemId, update) =>
				requireValue(boardApiActionsRef.current, 'La API de pizarra no está lista.').updateItem(itemId, update),
			updateItemTransient: (itemId, update) => boardApiActionsRef.current?.updateItemTransient(itemId, update),
			isDragging: () => boardApiActionsRef.current?.isDragging() ?? false,
			deleteItem: (itemId) =>
				requireValue(boardApiActionsRef.current, 'La API de pizarra no está lista.').deleteItem(itemId),
			selectItem: (itemId) =>
				requireValue(boardApiActionsRef.current, 'La API de pizarra no está lista.').selectItem(itemId),
			subscribe: (listener) => {
				boardApiListenersRef.current.add(listener)
				return () => boardApiListenersRef.current.delete(listener)
			},
		}),
		[]
	)

	useEffect(() => {
		onBoardApiReady?.(boardApi)
		return () => onBoardApiReady?.(null)
	}, [boardApi, onBoardApiReady])

	const renderBoardItem = (item: ReturnType<typeof getBoardPageRenderItems>[number]) => (
		<BoardItemNode
			key={item.id}
			item={item}
			tool={tool}
			hidden={textEdit?.item.id === item.id}
			onMediaError={setAssetError}
			onOpenBookmark={(url) => window.open(url, '_blank', 'noopener,noreferrer')}
			onSelect={(additive) => selectItem(item.id, additive)}
			onRegister={(node) => {
				if (node) nodeRefs.current.set(item.id, node)
				else nodeRefs.current.delete(item.id)
			}}
			onDragStart={() => startItemDrag(item.id)}
			onDragEnd={() => finishItemDrag(item.id)}
			onDragMove={() => updateItemPositionDuringDrag(item.id)}
			onTransformEnd={() => handleTransformEnd(item.id)}
			onTextEditStart={() => {
				const current = document.items.find(
					(entry): entry is BoardTextItem => entry.id === item.id && entry.type === 'text'
				)
				if (current) beginTextEditing(current, false)
			}}
		/>
	)

	const overlayItemIds = new Set(
		document.items
			.filter((item) => item.zIndex === Number.MAX_SAFE_INTEGER)
			.map((item) => item.id)
	)
	const regularItems = renderItems.filter((item) => !overlayItemIds.has(item.id))
	const overlayItems = renderItems.filter((item) => overlayItemIds.has(item.id))

	return (
		<main className="board-editor">
			<header className="board-header" ref={headerRef}>
				<nav className="board-breadcrumb" aria-label="Ubicación de la pizarra">
					<button
						className="board-icon-button"
						aria-label="Abrir pestañas y añadir libro"
						aria-expanded={workbookMenuOpen}
						title="Ver libros o añadir uno"
						onClick={() => toggleWorkbookMenu('left')}
					>
						+
						<span aria-hidden="true">▾</span>
					</button>
					<span className="board-breadcrumb-separator">/</span>
					<span className="board-breadcrumb-book">{activeWorkbook.title}</span>
					<span className="board-breadcrumb-separator">/</span>
					{pageName}
					<button
						className="board-page-menu-trigger"
						aria-label="Ver páginas del libro"
						aria-expanded={pageMenuOpen}
						onClick={togglePageMenu}
					>
						▾
					</button>
					<button
						className="board-icon-button"
						aria-label="Añadir página"
						title="Añadir página"
						onClick={addPage}
					>
						+
					</button>
					{pageMenuOpen && (
						<div className="board-menu board-page-menu" role="menu" aria-label="Páginas">
							{pages.map((page) => (
								<button
									key={page.id}
									role="menuitem"
									className={page.id === activePage.id ? 'is-active' : ''}
									onClick={() => switchPage(page.id)}
								>
									{page.title}
								</button>
							))}
							<button role="menuitem" onClick={addPage}>
								+ Añadir página
							</button>
						</div>
					)}
				</nav>

				<div className="board-workbook-picker">
					<button
						className="board-picker-trigger"
						aria-label={`Pestañas: cambiar de libro (actual ${activeWorkbook.title})`}
						aria-expanded={workbookMenuOpen}
						onClick={() => toggleWorkbookMenu('right')}
					>
						<span className="board-picker-label">Pestañas</span>
						<span className="board-picker-current">{activeWorkbook.title}</span>
						<span aria-hidden="true">▾</span>
					</button>
				</div>
				{workbookMenuOpen && (
					<div
						className={`board-menu board-workbook-menu board-workbook-menu--${workbookMenuSide}`}
						role="menu"
						aria-label="Libros de la sala"
					>
						{workbooks.map((workbook) => (
							<button
								key={workbook.id}
								role="menuitemradio"
								aria-checked={workbook.id === activeWorkbook.id}
								className={workbook.id === activeWorkbook.id ? 'is-active' : ''}
								onClick={() => switchWorkbook(workbook.id)}
							>
								<span>{workbook.title}</span>
								{workbook.id === activeWorkbook.id && (
									<span aria-hidden="true">✓</span>
								)}
							</button>
						))}
						<div className="board-menu-divider" />
						<button role="menuitem" onClick={addWorkbook}>
							+ Añadir libro
						</button>
					</div>
				)}
			</header>

			<div className="board-toolbar" role="toolbar" aria-label="Herramientas de dibujo">
				<ToolButton
					active={tool === 'select'}
					shortcut="V"
					label="Seleccionar"
					onClick={() => setTool('select')}
				>
					<IconCursor />
				</ToolButton>
				<ToolButton
					active={tool === 'rectangle'}
					shortcut="R"
					label="Rectángulo"
					onClick={() => setTool('rectangle')}
				>
					<IconRectangle />
				</ToolButton>
				<ToolButton
					active={tool === 'ellipse'}
					shortcut="O"
					label="Elipse"
					onClick={() => setTool('ellipse')}
				>
					<IconEllipse />
				</ToolButton>
				<ToolButton
					active={tool === 'freehand'}
					shortcut="D"
					label="Dibujo libre"
					onClick={() => setTool('freehand')}
				>
					<IconPencil />
				</ToolButton>
				<ToolButton
					active={tool === 'text'}
					shortcut="T"
					label="Texto"
					onClick={() => setTool('text')}
				>
					<IconText />
				</ToolButton>
				<ToolButton
					active={false}
					shortcut=""
					label={assetBusy ? 'Subiendo…' : 'Imagen o vídeo'}
					onClick={() => fileInputRef.current?.click()}
				>
					<IconImage />
				</ToolButton>
				<input
					ref={fileInputRef}
					className="board-file-input"
					type="file"
					accept="image/*,video/*"
					multiple
					onChange={(event) => {
						const files = Array.from(event.target.files ?? [])
						if (files.length) {
							void addMediaFiles(files, lastWorldPoint.current ?? getDefaultMediaPoint())
						}
						event.target.value = ''
					}}
				/>
				<ToolButton
					active={false}
					shortcut="Ctrl+Z"
					label="Deshacer"
					disabled={history.past.length === 0}
					onClick={undo}
				>
					<IconUndo />
				</ToolButton>
				<ToolButton
					active={false}
					shortcut="Ctrl+Mayús+Z"
					label="Rehacer"
					disabled={history.future.length === 0}
					onClick={redo}
				>
					<IconRedo />
				</ToolButton>
				<ToolButton
					active={false}
					shortcut=""
					label={selectedItem?.isLocked ? 'Desbloquear' : 'Bloquear'}
					disabled={!selectedItem}
					onClick={toggleSelectedItemLock}
				>
					{selectedItem?.isLocked ? <IconUnlocked /> : <IconLocked />}
				</ToolButton>
				<ToolButton
					active={false}
					shortcut="Supr"
					label="Eliminar"
					disabled={!selectedItem || selectedItem.isLocked}
					onClick={deleteSelectedItem}
				>
					<IconTrash />
				</ToolButton>
			</div>

			<div className="board-zoom-pill">
				<button
					aria-label="Alejar"
					title="Alejar"
					className="board-zoom-pill-button"
					onClick={() => zoomByStep(1 / 1.2)}
				>
					−
				</button>
				<button
					className="board-zoom-pill-value"
					title="Restablecer al 100%"
					onClick={() => setZoomAtCenter(1)}
				>
					{Math.round(viewport.scale * 100)}%
				</button>
				<button
					aria-label="Acercar"
					title="Acercar"
					className="board-zoom-pill-button"
					onClick={() => zoomByStep(1.2)}
				>
					+
				</button>
			</div>

			<div
				className="board-canvas-viewport"
				ref={setViewportElement}
				onDragOver={(event) => event.preventDefault()}
				onDrop={(event) => {
					event.preventDefault()
					const files = Array.from(event.dataTransfer.files)
					const point = pointFromClient(event.clientX, event.clientY)
					if (files.length) void addMediaFiles(files, point)
					else {
						const text = event.dataTransfer.getData('text/plain').trim()
						if (/^https?:\/\/\S+$/i.test(text)) void addBookmark(text, point)
					}
				}}
			>
				{assetError && (
					<div className="board-media-error" role="alert">
						{assetError}
						<button aria-label="Cerrar error de medios" onClick={() => setAssetError(null)}>
							×
						</button>
					</div>
				)}
				{stageSize.width > 0 && stageSize.height > 0 && (
					<Stage
						width={stageSize.width}
						height={stageSize.height}
						className="board-stage"
						style={{
							cursor: spacePressed
								? 'grab'
								: tool === 'select'
									? 'default'
									: tool === 'text'
										? 'text'
										: 'crosshair',
						}}
						onMouseDown={handleCanvasMouseDown}
						onContextMenu={(event) => event.evt.preventDefault()}
						onClick={handleCanvasClick}
						onMouseMove={handleCanvasMouseMove}
						onMouseUp={(event) => handleCanvasMouseUp(event)}
						onMouseLeave={() => handleCanvasMouseUp()}
						onWheel={handleWheel}
					>
						<Layer>
							<Group x={viewport.x} y={viewport.y} scaleX={viewport.scale} scaleY={viewport.scale}>
								{regularItems.map(renderBoardItem)}
								{selectionBox && <SelectionBoxPreview box={selectionBox} />}
								{draft && <DraftPreview draft={draft} />}
							</Group>
							<Group x={viewport.x} y={viewport.y} scaleX={viewport.scale} scaleY={viewport.scale} listening={false}>
								{overlayItems.map(renderBoardItem)}
							</Group>
							<Transformer
								ref={transformerRef}
								rotateEnabled
								keepRatio={false}
								enabledAnchors={[
									'top-left',
									'top-center',
									'top-right',
									'middle-left',
									'middle-right',
									'bottom-left',
									'bottom-center',
									'bottom-right',
								]}
							/>
						</Layer>
					</Stage>
				)}
				{contextMenu && (
					<div
						className="board-context-menu"
						style={{ left: contextMenu.x, top: contextMenu.y }}
						onContextMenu={(event) => event.preventDefault()}
					>
						<button disabled>Comentario</button>
						<button disabled>Chat con cursor <span>/</span></button>
						<div className="board-context-menu-item">
							<button onClick={() => setContextMenu((menu) => (menu ? { ...menu, submenu: 'edit' } : menu))}>Editar <b>›</b></button>
							{contextMenu.submenu === 'edit' && <div className="board-context-submenu">
								<button onClick={frameContextItems}>Enmarcar selección</button>
								<button disabled>Editar enlace...</button>
								<button onClick={toggleContextItemLocks}>Bloquear/desbloquear <span>Shift + L</span></button>
							</div>}
						</div>
						<div className="board-context-menu-item">
							<button onClick={() => setContextMenu((menu) => (menu ? { ...menu, submenu: 'organize' } : menu))}>Organizar <b>›</b></button>
							{contextMenu.submenu === 'organize' && <div className="board-context-submenu">
								<button onClick={frameContextItems}>Enmarcar selección</button>
								<button onClick={() => flipContextItems('x')}>Voltear H <span>Shift + H</span></button>
								<button onClick={() => flipContextItems('y')}>Voltear V <span>Shift + V</span></button>
							</div>}
						</div>
						<div className="board-context-menu-item">
							<button onClick={() => setContextMenu((menu) => (menu ? { ...menu, submenu: 'reorder' } : menu))}>Reordenar <b>›</b></button>
							{contextMenu.submenu === 'reorder' && <div className="board-context-submenu">
								<button onClick={() => reorderContextItems('front')}>Traer al frente</button>
								<button onClick={() => reorderContextItems('forward')}>Traer hacia adelante <span>Alt + ]</span></button>
								<button onClick={() => reorderContextItems('backward')}>Enviar hacia atrás <span>Alt + [</span></button>
								<button onClick={() => reorderContextItems('back')}>Enviar al fondo</button>
							</div>}
						</div>
						<div className="board-context-menu-item">
							<button onClick={() => setContextMenu((menu) => (menu ? { ...menu, submenu: 'page' } : menu))}>Mover a la página <b>›</b></button>
							{contextMenu.submenu === 'page' && <div className="board-context-submenu">
								{document.pages.map((page) => <button key={page.id} onClick={() => moveContextItemsToPage(page.id)}>{page.title}</button>)}
								<button onClick={() => { addPage(); setContextMenu(null) }}>Nueva página</button>
							</div>}
						</div>
						<div className="board-context-divider" />
						<button onClick={() => { void copyContextItems(); deleteContextItems() }}>Cortar <span>Ctrl + X</span></button>
						<button onClick={() => { void copyContextItems() }}>Copiar <span>Ctrl + C</span></button>
						<button onClick={() => { void pasteContextItems() }}>Pegar <span>Ctrl + V</span></button>
						<button onClick={duplicateContextItems}>Duplicar <span>Ctrl + D</span></button>
						<button onClick={deleteContextItems}>Eliminar <span>⌫</span></button>
						<div className="board-context-divider" />
						<button disabled>Copiar como <b>›</b></button>
						<button disabled>Exportar como <b>›</b></button>
						<button disabled>Descargar original</button>
						<div className="board-context-divider" />
						<button onClick={selectAllContextItems}>Seleccionar todo <span>Ctrl + A</span></button>
					</div>
				)}
				{textEdit && (
					<textarea
						ref={textEditorRef}
						className="board-canvas-text-editor"
						aria-label="Editar texto del lienzo"
						rows={1}
						value={textEdit.text}
						style={textEditStyle}
						onChange={(event) =>
							setTextEdit((current) =>
								current ? { ...current, text: event.target.value } : current
							)
						}
						onInput={(event) => {
							const input = event.currentTarget
							input.style.height = 'auto'
							input.style.height = `${input.scrollHeight}px`
						}}
						onBlur={() => finishTextEditing(true)}
						onKeyDown={(event) => {
							if (event.key === 'Escape') {
								event.preventDefault()
								finishTextEditing(false)
							} else if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
								event.preventDefault()
								finishTextEditing(true)
							}
						}}
					/>
				)}
			</div>
		</main>
	)

}

function ToolButton({
	active,
	children,
	label,
	shortcut,
	onClick,
	disabled = false,
}: {
	active: boolean
	children: ReactNode
	label: string
	shortcut: string
	onClick: () => void
	disabled?: boolean
}) {
	return (
		<button
			className={`board-tool-button${active ? ' is-active' : ''}`}
			title={shortcut ? `${label} (${shortcut})` : label}
			aria-keyshortcuts={shortcut || undefined}
			aria-pressed={active}
			aria-label={label}
			disabled={disabled}
			onClick={onClick}
		>
			{children}
		</button>
	)
}

function Icon({ children, viewBox = '0 0 24 24' }: { children: ReactNode; viewBox?: string }) {
	return (
		<svg
			aria-hidden="true"
			viewBox={viewBox}
			width="20"
			height="20"
			fill="none"
			stroke="currentColor"
			strokeWidth="1.7"
			strokeLinecap="round"
			strokeLinejoin="round"
		>
			{children}
		</svg>
	)
}

function IconCursor() {
	return (
		<Icon>
			<path d="M5 3l7.5 17 2.2-6.3L21 11.5 5 3z" fill="currentColor" stroke="none" />
		</Icon>
	)
}

function IconRectangle() {
	return (
		<Icon>
			<rect x="4" y="6" width="16" height="12" rx="2" />
		</Icon>
	)
}

function IconEllipse() {
	return (
		<Icon>
			<ellipse cx="12" cy="12" rx="8.5" ry="6.5" />
		</Icon>
	)
}

function IconPencil() {
	return (
		<Icon>
			<path d="M4 20l1-4L16.5 4.5a2.1 2.1 0 013 3L8 19l-4 1z" />
		</Icon>
	)
}

function IconText() {
	return (
		<Icon>
			<path d="M6 5h12M12 5v14M9 19h6" />
		</Icon>
	)
}

function IconImage() {
	return (
		<Icon>
			<rect x="4" y="5" width="16" height="14" rx="2" />
			<circle cx="9" cy="10" r="1.6" />
			<path d="M5 17l4.5-4.5 3 3 3-3L20 17" />
		</Icon>
	)
}

function IconUndo() {
	return (
		<Icon>
			<path d="M8 5L4 9l4 4" />
			<path d="M4 9h9a6 6 0 016 6v1" />
		</Icon>
	)
}

function IconRedo() {
	return (
		<Icon>
			<path d="M16 5l4 4-4 4" />
			<path d="M20 9h-9a6 6 0 00-6 6v1" />
		</Icon>
	)
}

function IconLocked() {
	return (
		<Icon>
			<rect x="6" y="11" width="12" height="9" rx="2" />
			<path d="M9 11V8a3 3 0 016 0v3" />
		</Icon>
	)
}

function IconUnlocked() {
	return (
		<Icon>
			<rect x="6" y="11" width="12" height="9" rx="2" />
			<path d="M9 11V8a3 3 0 015.7-1.3" />
		</Icon>
	)
}

function IconTrash() {
	return (
		<Icon>
			<path d="M5 7h14M10 7V5h4v2M7 7l1 13h8l1-13" />
		</Icon>
	)
}

function BoardItemNode({
	item,
	tool,
	hidden,
	onSelect,
	onRegister,
	onDragStart,
	onDragMove,
	onDragEnd,
	onTransformEnd,
	onTextEditStart,
	onMediaError,
	onOpenBookmark,
}: {
	item: ReturnType<typeof getBoardPageRenderItems>[number]
	tool: Tool
	hidden: boolean
	onSelect: (additive: boolean) => void
	onRegister: (node: Konva.Node | null) => void
	onDragStart: () => void
	onDragMove: () => void
	onDragEnd: () => void
	onTransformEnd: () => void
	onTextEditStart: () => void
	onMediaError: (message: string) => void
	onOpenBookmark: (url: string) => void
}) {
	const common = {
		id: item.id,
		visible: !hidden,
		x: item.x,
		y: item.y,
		rotation: item.rotation,
		scaleX: item.scaleX,
		scaleY: item.scaleY,
		draggable: tool === 'select' && item.draggable,
		onClick: tool === 'select' ? (event: Konva.KonvaEventObject<MouseEvent>) => onSelect(event.evt.shiftKey) : undefined,
		onTap: tool === 'select' ? (event: Konva.KonvaEventObject<TouchEvent>) => onSelect(event.evt.shiftKey) : undefined,
		onDragStart,
		onDragMove,
		onDragEnd,
		onTransformEnd,
		ref: onRegister,
	}

	switch (item.kind) {
		case 'Rect':
			return (
				<Rect
					{...common}
					width={item.width}
					height={item.height}
					fill={item.fill}
					stroke={item.stroke}
					strokeWidth={item.strokeWidth}
				/>
			)
		case 'Ellipse':
			return (
				<Group {...common}>
					<Ellipse
						x={item.width / 2}
						y={item.height / 2}
						radiusX={item.width / 2}
						radiusY={item.height / 2}
						fill={item.fill}
						stroke={item.stroke}
						strokeWidth={item.strokeWidth}
					/>
				</Group>
			)
		case 'Line':
			return (
				<Line
					{...common}
					points={item.points}
					closed={item.closed}
					fill={item.fill}
					stroke={item.stroke}
					strokeWidth={item.strokeWidth}
				/>
			)
		case 'Text':
			return (
				<KonvaText
					{...common}
					text={item.text}
					width={item.width}
					fontSize={item.fontSize}
					fontFamily={item.fontFamily}
					fill={item.fill}
					align={item.align}
					onClick={(event) => {
						common.onClick?.(event)
						event.cancelBubble = true
						dispatchRpgTextClick(item)
					}}
					onTap={(event) => {
						common.onTap?.(event)
						event.cancelBubble = true
						dispatchRpgTextClick(item)
					}}
					onDblClick={() => {
						if (!item.draggable) return
						onTextEditStart()
					}}
					onDblTap={() => {
						if (!item.draggable) return
						onTextEditStart()
					}}
				/>
			)
		case 'Image':
			return <BoardImageNode item={item} common={common} onMediaError={onMediaError} />
		case 'Video':
			return <BoardVideoNode item={item} common={common} onMediaError={onMediaError} />
		case 'Bookmark':
			return (
				<BoardBookmarkNode
					item={item}
					common={common}
					onOpen={() => onOpenBookmark(item.url)}
				/>
			)
	}
}

type BoardNodeCommon = {
	id: string
	visible: boolean
	x: number
	y: number
	rotation: number
	scaleX: number
	scaleY: number
	draggable: boolean
	onClick: ((event: Konva.KonvaEventObject<MouseEvent>) => void) | undefined
	onTap: ((event: Konva.KonvaEventObject<TouchEvent>) => void) | undefined
	onDragStart: () => void
	onDragMove: () => void
	onDragEnd: () => void
	onTransformEnd: () => void
	ref: (node: Konva.Node | null) => void
}

function useLoadedImage(src: string | undefined, onError?: () => void) {
	const [image, setImage] = useState<HTMLImageElement | null>(null)
	const [failed, setFailed] = useState(false)
	useEffect(() => {
		if (!src) {
			setImage(null)
			setFailed(false)
			return
		}
		let active = true
		const loaded = new window.Image()
		loaded.onload = () => {
			if (active) setImage(loaded)
		}
		loaded.onerror = () => {
			if (!active) return
			setFailed(true)
			onError?.()
		}
		loaded.src = src
		return () => {
			active = false
			loaded.onload = null
			loaded.onerror = null
		}
	}, [onError, src])
	return { image, failed }
}

function BoardImageNode({
	item,
	common,
	onMediaError,
}: {
	item: Extract<ReturnType<typeof getBoardPageRenderItems>[number], { kind: 'Image' }>
	common: BoardNodeCommon
	onMediaError: (message: string) => void
}) {
	const reportLoadError = useCallback(
		() => onMediaError(`No se pudo cargar la imagen "${item.altText ?? item.src}".`),
		[item.altText, item.src, onMediaError]
	)
	const { image, failed } = useLoadedImage(item.src, reportLoadError)
	return (
		<Group {...common}>
			{image ? (
				<KonvaImage image={image} width={item.width} height={item.height} />
			) : (
				<>
					<Rect
						width={item.width}
						height={item.height}
						fill="#e2e8f0"
						stroke="#64748b"
						dash={[6, 4]}
					/>
					<KonvaText
						width={item.width}
						height={item.height}
						text={failed ? 'No se pudo cargar la imagen' : 'Cargando imagen…'}
						align="center"
						verticalAlign="middle"
						fontSize={14}
						fill="#334155"
					/>
				</>
			)}
		</Group>
	)
}

function BoardVideoNode({
	item,
	common,
	onMediaError,
}: {
	item: Extract<ReturnType<typeof getBoardPageRenderItems>[number], { kind: 'Video' }>
	common: BoardNodeCommon
	onMediaError: (message: string) => void
}) {
	const [video, setVideo] = useState<HTMLVideoElement | null>(null)
	const [playing, setPlaying] = useState(false)
	const imageRef = useRef<Konva.Image>(null)
	useEffect(() => {
		const media = document.createElement('video')
		media.preload = 'metadata'
		media.playsInline = true
		media.src = item.src
		const handlePlay = () => setPlaying(true)
		const handlePause = () => setPlaying(false)
		const handleEnded = () => setPlaying(false)
		const handleError = () => onMediaError(`No se pudo cargar el vídeo "${item.src}".`)
		media.addEventListener('play', handlePlay)
		media.addEventListener('pause', handlePause)
		media.addEventListener('ended', handleEnded)
		media.addEventListener('error', handleError)
		setVideo(media)
		media.load()
		return () => {
			media.pause()
			media.removeEventListener('play', handlePlay)
			media.removeEventListener('pause', handlePause)
			media.removeEventListener('ended', handleEnded)
			media.removeEventListener('error', handleError)
			media.removeAttribute('src')
			media.load()
		}
	}, [item.src, onMediaError])

	useEffect(() => {
		if (!video || !playing) return
		let animationFrame = 0
		const drawFrame = () => {
			imageRef.current?.getLayer()?.batchDraw()
			animationFrame = window.requestAnimationFrame(drawFrame)
		}
		animationFrame = window.requestAnimationFrame(drawFrame)
		return () => window.cancelAnimationFrame(animationFrame)
	}, [playing, video])

	function togglePlayback(event: Konva.KonvaEventObject<MouseEvent>) {
		event.cancelBubble = true
		if (!video) return
		if (video.paused) {
			void video.play().catch(() => {
				onMediaError('El navegador no pudo reproducir este vídeo.')
			})
		} else {
			video.pause()
		}
	}

	function togglePlaybackOnTap(event: Konva.KonvaEventObject<TouchEvent>) {
		event.cancelBubble = true
		if (!video) return
		if (video.paused) {
			void video.play().catch(() => onMediaError('El navegador no pudo reproducir este vídeo.'))
		} else {
			video.pause()
		}
	}

	return (
		<Group {...common}>
			{item.poster ? (
				<BoardVideoPoster item={item} />
			) : (
				<Rect width={item.width} height={item.height} fill="#0f172a" />
			)}
			<KonvaImage
				ref={imageRef}
				image={video ?? undefined}
				width={item.width}
				height={item.height}
				listening={false}
			/>
			<Rect
				x={item.width / 2 - 28}
				y={item.height / 2 - 22}
				width={56}
				height={44}
				cornerRadius={8}
				fill="#0f172acc"
				onClick={togglePlayback}
				onTap={togglePlaybackOnTap}
			/>
			<KonvaText
				x={item.width / 2 - 28}
				y={item.height / 2 - 22}
				width={56}
				height={44}
				text={playing ? 'Ⅱ' : '▶'}
				align="center"
				verticalAlign="middle"
				fontSize={22}
				fill="#ffffff"
				onClick={togglePlayback}
				onTap={togglePlaybackOnTap}
			/>
		</Group>
	)
}

function BoardVideoPoster({
	item,
}: {
	item: Extract<ReturnType<typeof getBoardPageRenderItems>[number], { kind: 'Video' }>
}) {
	const { image } = useLoadedImage(item.poster)
	if (!image) return <Rect width={item.width} height={item.height} fill="#0f172a" />
	return <KonvaImage image={image} width={item.width} height={item.height} />
}

function BoardBookmarkNode({
	item,
	common,
	onOpen,
}: {
	item: Extract<ReturnType<typeof getBoardPageRenderItems>[number], { kind: 'Bookmark' }>
	common: BoardNodeCommon
	onOpen: () => void
}) {
	const { image } = useLoadedImage(item.image)
	const textX = image ? 100 : 12
	const textWidth = item.width - textX - 12
	return (
		<Group
			{...common}
			onDblClick={onOpen}
			onDblTap={onOpen}
		>
			<Rect
				width={item.width}
				height={item.height}
				fill="#ffffff"
				stroke="#cbd5e1"
				cornerRadius={10}
				shadowColor="#0f172a"
				shadowBlur={8}
				shadowOpacity={0.12}
				shadowOffsetY={2}
			/>
			{image && (
				<KonvaImage
					image={image}
					x={12}
					y={12}
					width={76}
					height={76}
				/>
			)}
			<KonvaText
				x={textX}
				y={12}
				width={textWidth}
				height={38}
				text={item.title}
				fontSize={15}
				fontStyle="bold"
				fill="#172033"
				wrap="word"
			/>
			<KonvaText
				x={12}
				y={image ? 98 : 58}
				width={item.width - 24}
				height={38}
				text={item.description || item.url}
				fontSize={12}
				fill="#475569"
				wrap="word"
			/>
			<KonvaText
				x={12}
				y={item.height - 20}
				width={item.width - 24}
				height={14}
				text={new URL(item.url).hostname}
				fontSize={10}
				fill="#64748b"
			/>
		</Group>
	)
}

function SelectionBoxPreview({ box }: { box: SelectionBox }) {
	return (
		<Rect
			x={Math.min(box.start.x, box.current.x)}
			y={Math.min(box.start.y, box.current.y)}
			width={Math.abs(box.current.x - box.start.x)}
			height={Math.abs(box.current.y - box.start.y)}
			fill="rgba(59, 130, 246, 0.12)"
			stroke="#2563eb"
			strokeWidth={1}
			dash={[6, 4]}
			listening={false}
		/>
	)
}

function getItemWidth(item: BoardItem): number {
	if ('width' in item && typeof item.width === 'number') return item.width
	if (item.type === 'line') return Math.max(1, ...item.points.filter((_, index) => index % 2 === 0))
	return 1
}

function getItemHeight(item: BoardItem): number {
	if ('height' in item && typeof item.height === 'number') return item.height
	if (item.type === 'text') return item.fontSize * 1.5
	if (item.type === 'line') return Math.max(1, ...item.points.filter((_, index) => index % 2 === 1))
	return 1
}

function DraftPreview({ draft }: { draft: Draft }) {
	const x = Math.min(draft.start.x, draft.current.x)
	const y = Math.min(draft.start.y, draft.current.y)
	const width = Math.abs(draft.current.x - draft.start.x)
	const height = Math.abs(draft.current.y - draft.start.y)

	if (draft.tool === 'rectangle') {
		return <Rect x={x} y={y} width={width} height={height} fill="#f9731640" stroke="#f97316" />
	}
	if (draft.tool === 'ellipse') {
		return (
			<Ellipse
				x={x + width / 2}
				y={y + height / 2}
				radiusX={width / 2}
				radiusY={height / 2}
				fill="#93c5fd66"
				stroke="#2563eb"
			/>
		)
	}
	return (
		<Line
			x={draft.start.x}
			y={draft.start.y}
			points={draft.points}
			stroke="#172033"
			strokeWidth={3}
		/>
	)
}

function compareOrder(a: { order: number; id: string }, b: { order: number; id: string }) {
	return a.order - b.order || a.id.localeCompare(b.id)
}

function clamp(value: number, min: number, max: number) {
	return Math.max(min, Math.min(max, value))
}

function requireValue<T>(value: T | null | undefined, message: string): T {
	if (value === null || value === undefined) throw new Error(message)
	return value
}

function dispatchRpgTextClick(
	item: Extract<ReturnType<typeof getBoardPageRenderItems>[number], { kind: 'Text' }>
): void {
	if (
		!item.rollExpression &&
		!/[+-]\s*\d+|\b\d*d\d+\b/i.test(item.text.trim())
	) {
		return
	}
	window.dispatchEvent(
		new CustomEvent('rpg:roll-expression', {
			detail: {
				expression: item.rollExpression,
				label: item.text,
				text: item.text,
				itemId: item.id,
			},
		})
	)
}

function getBoardDocumentSignature(document: BoardDocument): string {
	const byId = <T extends { id: string }>(items: T[]) =>
		[...items].sort((left, right) => left.id.localeCompare(right.id))
	return JSON.stringify({
		id: document.id,
		version: document.version,
		workbooks: byId(document.workbooks),
		pages: byId(document.pages),
		items: byId(document.items),
	})
}

function readMediaDimensions(file: File): Promise<{ width: number; height: number }> {
	const objectUrl = URL.createObjectURL(file)
	return new Promise((resolve, reject) => {
		const cleanup = () => URL.revokeObjectURL(objectUrl)
		const fail = () => {
			cleanup()
			reject(new Error(`No se pudieron leer las dimensiones de "${file.name}".`))
		}
		const succeed = (width: number, height: number) => {
			cleanup()
			if (width <= 0 || height <= 0) {
				reject(new Error(`El archivo "${file.name}" no contiene dimensiones válidas.`))
				return
			}
			resolve({ width, height })
		}
		if (file.type.startsWith('video/')) {
			const video = document.createElement('video')
			video.preload = 'metadata'
			video.onloadedmetadata = () => succeed(video.videoWidth, video.videoHeight)
			video.onerror = fail
			video.src = objectUrl
			video.load()
			return
		}
		const image = new window.Image()
		image.onload = () => succeed(image.naturalWidth, image.naturalHeight)
		image.onerror = fail
		image.src = objectUrl
	})
}
