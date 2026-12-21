import type { BoardDocument, BoardItem } from '../shared/boardData'

interface BoardItemRenderBase {
	id: string
	x: number
	y: number
	rotation: number
	scaleX: number
	scaleY: number
	draggable: boolean
}

export type BoardItemRenderDescriptor =
	| (BoardItemRenderBase & {
			kind: 'Rect'
			width: number
			height: number
			fill: string
			stroke: string
			strokeWidth: number
	  })
	| (BoardItemRenderBase & {
			kind: 'Ellipse'
			width: number
			height: number
			fill: string
			stroke: string
			strokeWidth: number
	  })
	| (BoardItemRenderBase & {
			kind: 'Line'
			points: number[]
			closed: boolean
			stroke: string
			strokeWidth: number
			fill?: string
	  })
	| (BoardItemRenderBase & {
			kind: 'Text'
			text: string
			fontSize: number
			fontFamily: string
			fill: string
			align: 'left' | 'center' | 'right'
			width?: number
			rollExpression?: string
	  })
	| (BoardItemRenderBase & {
			kind: 'Image'
			src: string
			width: number
			height: number
			altText?: string
	  })
	| (BoardItemRenderBase & {
			kind: 'Video'
			src: string
			width: number
			height: number
			poster?: string
	  })
	| (BoardItemRenderBase & {
			kind: 'Bookmark'
			url: string
			title: string
			description: string
			image?: string
			favicon?: string
			width: number
			height: number
	  })

export function getBoardPageRenderItems(
	document: BoardDocument,
	pageId: string
): BoardItemRenderDescriptor[] {
	if (!document.pages.some((page) => page.id === pageId)) {
		throw new Error(`No existe la página "${pageId}" en el documento`)
	}

	return document.items
		.filter((item) => item.pageId === pageId)
		.sort((a, b) => a.zIndex - b.zIndex || a.id.localeCompare(b.id))
		.map(toBoardItemRenderDescriptor)
}

export function toBoardItemRenderDescriptor(item: BoardItem): BoardItemRenderDescriptor {
	const base: BoardItemRenderBase = {
		id: item.id,
		x: item.x,
		y: item.y,
		rotation: item.rotation,
		scaleX: item.scaleX,
		scaleY: item.scaleY,
		draggable: !item.isLocked,
	}

	switch (item.type) {
		case 'rectangle':
			return {
				...base,
				kind: 'Rect',
				width: item.width,
				height: item.height,
				fill: item.fill,
				stroke: item.stroke,
				strokeWidth: item.strokeWidth,
			}
		case 'ellipse':
			return {
				...base,
				kind: 'Ellipse',
				width: item.width,
				height: item.height,
				fill: item.fill,
				stroke: item.stroke,
				strokeWidth: item.strokeWidth,
			}
		case 'line':
			return {
				...base,
				kind: 'Line',
				points: item.points,
				closed: item.closed,
				stroke: item.stroke,
				strokeWidth: item.strokeWidth,
				...(item.fill === undefined ? {} : { fill: item.fill }),
			}
		case 'text':
			return {
				...base,
				kind: 'Text',
				text: item.text,
				fontSize: item.fontSize,
				fontFamily: item.fontFamily,
				fill: item.fill,
				align: item.align,
				...(item.width === undefined ? {} : { width: item.width }),
				...(item.rollExpression === undefined
					? {}
					: { rollExpression: item.rollExpression }),
			}
		case 'image':
			return {
				...base,
				kind: 'Image',
				src: item.src,
				width: item.width,
				height: item.height,
				...(item.altText === undefined ? {} : { altText: item.altText }),
			}
		case 'video':
			return {
				...base,
				kind: 'Video',
				src: item.src,
				width: item.width,
				height: item.height,
				...(item.poster === undefined ? {} : { poster: item.poster }),
			}
		case 'bookmark':
			return {
				...base,
				kind: 'Bookmark',
				url: item.url,
				title: item.title,
				description: item.description,
				width: item.width,
				height: item.height,
				...(item.image === undefined ? {} : { image: item.image }),
				...(item.favicon === undefined ? {} : { favicon: item.favicon }),
			}
	}
}
