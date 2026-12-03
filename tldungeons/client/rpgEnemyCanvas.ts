import type { Editor, IndexKey, TLImageAsset } from 'tldraw'
import {
	AssetRecordType,
	createShapeId,
	getHashForString,
	toRichText,
} from 'tldraw'
import { RpgEnemy } from '../shared/rpgData'

export const CA_IMAGE_SRC = '/images/CA.png'
const CA_IMAGE_ASSET_ID = AssetRecordType.createId(getHashForString(CA_IMAGE_SRC))

type EnemyCanvasOverlayIds = Pick<
	RpgEnemy,
	| 'canvasNameShapeId'
	| 'canvasAcImageShapeId'
	| 'canvasAcValueShapeId'
	| 'canvasHpTextShapeId'
	| 'canvasHpBarBackgroundShapeId'
	| 'canvasHpBarFillShapeId'
>

type CreatedEnemyCanvasOverlayIds = {
	[Key in keyof EnemyCanvasOverlayIds]-?: ReturnType<typeof createShapeId>
}

/** Returns the stored IDs of the enemy's name, CA, and HP overlay shapes. */
export function getEnemyCanvasOverlayIds(enemy: RpgEnemy): EnemyCanvasOverlayIds {
	return {
		canvasNameShapeId: enemy.canvasNameShapeId,
		canvasAcImageShapeId: enemy.canvasAcImageShapeId,
		canvasAcValueShapeId: enemy.canvasAcValueShapeId,
		canvasHpTextShapeId: enemy.canvasHpTextShapeId,
		canvasHpBarBackgroundShapeId: enemy.canvasHpBarBackgroundShapeId,
		canvasHpBarFillShapeId: enemy.canvasHpBarFillShapeId,
	}
}

/** Builds the static tldraw image asset used by CA badges on the canvas. */
export function createCaShieldAsset(): TLImageAsset {
	return {
		id: CA_IMAGE_ASSET_ID,
		typeName: 'asset',
		type: 'image',
		props: {
			name: 'CA.png',
			src: CA_IMAGE_SRC,
			w: 329,
			h: 356,
			mimeType: 'image/png',
			isAnimated: false,
		},
		meta: {},
	}
}

/** Creates the synchronized name, CA, and HP shapes that visually overlay an enemy token. */
export function createEnemyCanvasOverlayShapes(
	editor: Editor,
	enemy: RpgEnemy,
	token: Extract<ReturnType<Editor['getShape']>, { type: 'geo' }>
): CreatedEnemyCanvasOverlayIds {
	const caAsset = createCaShieldAsset()
	if (!editor.getAsset(caAsset.id)) editor.createAssets([caAsset])

	const bounds = editor.getShapePageBounds(token)
	const x = bounds?.x ?? token.x
	const y = bounds?.y ?? token.y
	const width = bounds?.w ?? token.props.w
	const height = bounds?.h ?? token.props.h
	const iconWidth = 28
	const iconHeight = 30
	const acTextWidth = iconWidth + 16
	const barInset = 8
	const barWidth = Math.max(1, width - barInset * 2)
	const hpLabel = enemy.hp === 0 ? '☠ Derrotado' : `${enemy.hp}/${enemy.maxHp} HP`
	const hpRatio = enemy.maxHp > 0 ? Math.max(0, Math.min(1, enemy.hp / enemy.maxHp)) : 0
	const meta = { rpgEnemyId: enemy.id }
	const ids: CreatedEnemyCanvasOverlayIds = {
		canvasNameShapeId: getEnemyCanvasOverlayId(enemy, 'name'),
		canvasAcImageShapeId: getEnemyCanvasOverlayId(enemy, 'ac-image'),
		canvasAcValueShapeId: getEnemyCanvasOverlayId(enemy, 'ac-value'),
		canvasHpTextShapeId: getEnemyCanvasOverlayId(enemy, 'hp-text'),
		canvasHpBarBackgroundShapeId: getEnemyCanvasOverlayId(enemy, 'hp-background'),
		canvasHpBarFillShapeId: getEnemyCanvasOverlayId(enemy, 'hp-fill'),
	}

	editor.createShape({
		id: ids.canvasNameShapeId,
		type: 'text',
		x,
		y: y + height + 3,
		meta: { ...meta, rpgEnemyOverlay: 'name', rpgEnemyValue: enemy.name },
		props: {
			color: 'black',
			size: 's',
			font: 'sans',
			textAlign: 'middle',
			w: width,
			richText: toRichText(enemy.name),
			autoSize: false,
		},
	})
	editor.createShape({
		id: ids.canvasAcImageShapeId,
		type: 'image',
		x: x + width - iconWidth - 6,
		y: y + 5,
		meta: { ...meta, rpgEnemyOverlay: 'ac-icon' },
		props: {
			assetId: caAsset.id,
			w: iconWidth,
			h: iconHeight,
			altText: 'Clase de armadura',
		},
	})
	editor.createShape({
		id: ids.canvasAcValueShapeId,
		type: 'text',
		x: x + width - iconWidth - 6 - (acTextWidth - iconWidth) / 2,
		y: y + 8,
		meta: { ...meta, rpgEnemyOverlay: 'ac-value', rpgEnemyValue: String(enemy.ac) },
		props: {
			color: 'black',
			size: 's',
			font: 'sans',
			textAlign: 'middle',
			w: acTextWidth,
			richText: toRichText(String(enemy.ac)),
			autoSize: false,
		},
	})
	editor.createShape({
		id: ids.canvasHpTextShapeId,
		type: 'text',
		x: x + barInset,
		y: y + height - 32,
		meta: {
			...meta,
			rpgEnemyOverlay: 'hp-text',
			rpgEnemyValue: hpLabel,
		},
		props: {
			color: 'white',
			size: 's',
			font: 'sans',
			textAlign: 'middle',
			w: barWidth,
			richText: toRichText(hpLabel),
			autoSize: false,
		},
	})
	createHpBarLine(
		editor,
		ids.canvasHpBarBackgroundShapeId,
		x + barInset,
		y + height - 6,
		barWidth,
		'grey',
		{ ...meta, rpgEnemyOverlay: 'hp-bar-background' }
	)
	createHpBarLine(
		editor,
		ids.canvasHpBarFillShapeId,
		x + barInset,
		y + height - 6,
		Math.max(0.1, barWidth * hpRatio),
		getEnemyHpColor(hpRatio),
		{
			...meta,
			rpgEnemyOverlay: 'hp-bar-fill',
			rpgEnemyHpRatio: hpRatio,
		},
		hpRatio > 0 ? 1 : 0
	)
	return ids
}

/** Draws a solid line for one layer of the canvas HP bar. */
function createHpBarLine(
	editor: Editor,
	id: ReturnType<typeof createShapeId>,
	x: number,
	y: number,
	width: number,
	color: 'grey' | 'green' | 'yellow' | 'red',
	meta: Record<string, string | number | boolean>,
	opacity = 1
) {
	editor.createShape({
		id,
		type: 'line',
		x,
		y,
		opacity,
		meta,
		props: {
			color,
			dash: 'solid',
			size: 'xl',
			spline: 'line',
			scale: 1,
			points: {
				a1: { id: 'a1', index: 'a1' as IndexKey, x: 0, y: 0 },
				a2: { id: 'a2', index: 'a2' as IndexKey, x: width, y: 0 },
			},
		},
	})
}

/** Replaces legacy rectangular HP-bar shapes with solid lines and regroups the enemy token. */
export function replaceEnemyHpBarWithLines(
	editor: Editor,
	enemy: RpgEnemy,
	token: Extract<ReturnType<Editor['getShape']>, { type: 'geo' }>,
	oldBackground: Extract<ReturnType<Editor['getShape']>, { type: 'geo' }>,
	oldFill: Extract<ReturnType<Editor['getShape']>, { type: 'geo' }>
) {
	const bounds = editor.getShapePageBounds(oldBackground)
	const x = bounds?.x ?? oldBackground.x
	const y = bounds ? bounds.y + bounds.h / 2 : oldBackground.y + oldBackground.props.h / 2
	const width = bounds?.w ?? oldBackground.props.w
	const ratio = enemy.maxHp > 0 ? Math.max(0, Math.min(1, enemy.hp / enemy.maxHp)) : 0
	const meta = { rpgEnemyId: enemy.id }
	const backgroundId = oldBackground.id
	const fillId = oldFill.id

	editor.deleteShape(backgroundId)
	editor.deleteShape(fillId)
	createHpBarLine(editor, backgroundId, x, y, width, 'grey', {
		...meta,
		rpgEnemyOverlay: 'hp-bar-background',
	})
	createHpBarLine(
		editor,
		fillId,
		x,
		y,
		Math.max(0.1, width * ratio),
		getEnemyHpColor(ratio),
		{
			...meta,
			rpgEnemyOverlay: 'hp-bar-fill',
			rpgEnemyHpRatio: ratio,
		},
		ratio > 0 ? 1 : 0
	)

	const previousGroup =
		enemy.canvasGroupId && editor.getShape(enemy.canvasGroupId as never)?.type === 'group'
			? enemy.canvasGroupId
			: undefined
	const imageShape =
		enemy.canvasImageShapeId && editor.getShape(enemy.canvasImageShapeId as never)
			? enemy.canvasImageShapeId
			: undefined
	const otherOverlayIds = Object.values(getEnemyCanvasOverlayIds(enemy)).filter(
		(id) => id && id !== enemy.canvasHpBarBackgroundShapeId && id !== enemy.canvasHpBarFillShapeId
	)
	const groupId = createShapeId(getHashForString(`rpg-enemy:${enemy.id}:canvas-group-hp-line`))
	const groupedIds = previousGroup
		? [previousGroup, backgroundId, fillId]
		: [token.id, ...(imageShape ? [imageShape] : []), ...otherOverlayIds, backgroundId, fillId]
	editor.groupShapes(groupedIds as never, { groupId, select: false })
	editor.updateShape({ id: groupId, type: 'group', meta: { rpgEnemyId: enemy.id } })
	syncEnemyCanvasOverlayShapes(editor, { ...enemy, canvasGroupId: groupId })
	return groupId
}

/** Updates canvas overlay text and the HP bar after synchronized enemy data changes. */
export function syncEnemyCanvasOverlayShapes(editor: Editor, enemy: RpgEnemy) {
	const name = enemy.canvasNameShapeId
		? editor.getShape(enemy.canvasNameShapeId as never)
		: undefined
	if (name?.type === 'text' && name.meta.rpgEnemyValue !== enemy.name) {
		editor.updateShape({
			id: name.id,
			type: 'text',
			props: { richText: toRichText(enemy.name) },
			meta: { ...name.meta, rpgEnemyValue: enemy.name },
		})
	}

	const acValue = enemy.canvasAcValueShapeId
		? editor.getShape(enemy.canvasAcValueShapeId as never)
		: undefined
	const acImage = enemy.canvasAcImageShapeId
		? editor.getShape(enemy.canvasAcImageShapeId as never)
		: undefined
	if (acImage?.type === 'image' && acValue?.type === 'text') {
		const textWidth = acImage.props.w + 16
		const textX = acImage.x - (textWidth - acImage.props.w) / 2
		const textY = acImage.y + (acImage.props.h - 24) / 2
		if (
			acValue.props.w !== textWidth ||
			acValue.x !== textX ||
			acValue.y !== textY
		) {
			editor.updateShape({
				id: acValue.id,
				type: 'text',
				x: textX,
				y: textY,
				props: { w: textWidth },
			})
		}
	}
	if (acValue?.type === 'text' && acValue.meta.rpgEnemyValue !== String(enemy.ac)) {
		editor.updateShape({
			id: acValue.id,
			type: 'text',
			props: { richText: toRichText(String(enemy.ac)) },
			meta: { ...acValue.meta, rpgEnemyValue: String(enemy.ac) },
		})
	}

	const hpText = enemy.canvasHpTextShapeId
		? editor.getShape(enemy.canvasHpTextShapeId as never)
		: undefined
	const hpLabel = enemy.hp === 0 ? '☠ Derrotado' : `${enemy.hp}/${enemy.maxHp} HP`
	if (hpText?.type === 'text' && hpText.meta.rpgEnemyValue !== hpLabel) {
		editor.updateShape({
			id: hpText.id,
			type: 'text',
			props: { richText: toRichText(hpLabel) },
			meta: { ...hpText.meta, rpgEnemyValue: hpLabel },
		})
	}

	const hpBackground = enemy.canvasHpBarBackgroundShapeId
		? editor.getShape(enemy.canvasHpBarBackgroundShapeId as never)
		: undefined
	const hpFill = enemy.canvasHpBarFillShapeId
		? editor.getShape(enemy.canvasHpBarFillShapeId as never)
		: undefined
	if (hpBackground?.type !== 'line' || hpFill?.type !== 'line') return
	if (hpFill.meta.rpgEnemyHpBarFillOnTop !== true) {
		editor.bringToFront([hpFill.id])
		editor.updateShape({
			id: hpFill.id,
			type: 'line',
			meta: { ...hpFill.meta, rpgEnemyHpBarFillOnTop: true },
		})
	}

	const hpRatio =
		enemy.maxHp > 0 ? Math.max(0, Math.min(1, enemy.hp / enemy.maxHp)) : 0
	const fillWidth = Math.max(0.1, hpBackground.props.points.a2.x * hpRatio)
	const fillColor = getEnemyHpColor(hpRatio)
	const points = {
		...hpFill.props.points,
		a2: { ...hpFill.props.points.a2, x: fillWidth },
	}
	if (
		hpFill.meta.rpgEnemyHpRatio !== hpRatio ||
		hpFill.props.points.a2.x !== fillWidth ||
		hpFill.props.color !== fillColor ||
		hpFill.opacity !== (hpRatio > 0 ? 1 : 0)
	) {
		editor.updateShape({
			id: hpFill.id,
			type: 'line',
			opacity: hpRatio > 0 ? 1 : 0,
			props: { points, color: fillColor },
			meta: { ...hpFill.meta, rpgEnemyHpRatio: hpRatio },
		})
	}
}

function getEnemyHpColor(ratio: number): 'green' | 'yellow' | 'red' {
	return ratio <= 0.25 ? 'red' : ratio <= 0.5 ? 'yellow' : 'green'
}

function getEnemyCanvasOverlayId(enemy: RpgEnemy, overlay: string) {
	return createShapeId(getHashForString(`rpg-enemy:${enemy.id}:${overlay}`))
}

export function getEnemyCanvasGroupId(enemy: RpgEnemy) {
	return createShapeId(getHashForString(`rpg-enemy:${enemy.id}:canvas-group`))
}

export function getEnemyCanvasImageAlignedGroupId(enemy: RpgEnemy) {
	return createShapeId(getHashForString(`rpg-enemy:${enemy.id}:canvas-group-image-aligned`))
}

export function getEnemyCanvasOverlayGroupId(enemy: RpgEnemy) {
	return createShapeId(getHashForString(`rpg-enemy:${enemy.id}:canvas-group-overlays-v2`))
}

/** Calculates a centered crop so a source image fills the enemy token without distortion. */
export function getImageCoverCrop(
	imageWidth: number,
	imageHeight: number,
	blockWidth: number,
	blockHeight: number
) {
	const imageAspect = imageWidth / imageHeight
	const blockAspect = blockWidth / blockHeight
	if (Math.abs(imageAspect - blockAspect) < 0.001) return null

	if (imageAspect > blockAspect) {
		const visibleWidth = blockAspect / imageAspect
		const inset = (1 - visibleWidth) / 2
		return {
			topLeft: { x: inset, y: 0 },
			bottomRight: { x: 1 - inset, y: 1 },
			isCircle: false,
		}
	}

	const visibleHeight = imageAspect / blockAspect
	const inset = (1 - visibleHeight) / 2
	return {
		topLeft: { x: 0, y: inset },
		bottomRight: { x: 1, y: 1 - inset },
		isCircle: false,
	}
}
