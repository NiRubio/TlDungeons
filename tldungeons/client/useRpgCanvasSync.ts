import { useEffect } from 'react'
import type { Dispatch, SetStateAction } from 'react'
import type { Editor, TLRecord, TLStore } from 'tldraw'
import { createShapeId, toRichText } from 'tldraw'
import { RpgCampaignRecord } from '../shared/rpgData'
import {
	createCaShieldAsset,
	createEnemyCanvasOverlayShapes,
	getEnemyCanvasImageAlignedGroupId,
	getEnemyCanvasOverlayGroupId,
	getEnemyCanvasOverlayIds,
	replaceEnemyHpBarWithLines,
	syncEnemyCanvasOverlayShapes,
} from './rpgEnemyCanvas'

interface UseRpgCanvasSyncProps {
	editor: Editor
	store: TLStore
	campaign: RpgCampaignRecord | null
	campaignRef: { current: RpgCampaignRecord | null }
	setCampaign: Dispatch<SetStateAction<RpgCampaignRecord | null>>
}

/** Migrates legacy enemy overlays and keeps their canvas shapes synchronized with campaign data. */
export function useRpgCanvasSync({
	editor,
	store,
	campaign,
	campaignRef,
	setCampaign,
}: UseRpgCanvasSyncProps) {
	useEffect(() => {
		const currentCampaign = campaignRef.current
		if (!currentCampaign) return
		const caAsset = createCaShieldAsset()
		if (!editor.getAsset(caAsset.id)) editor.createAssets([caAsset])

		let nextEnemies = currentCampaign.enemies
		let migratedEnemies = false
		const activeEnemyIds = new Set(currentCampaign.enemies.map((enemy) => enemy.id))
		for (const shape of editor.getCurrentPageShapes()) {
			if (
				shape.type === 'image' &&
				shape.meta.rpgEnemyOverlay !== 'ac-icon' &&
				typeof shape.meta.rpgEnemyId === 'string' &&
				!activeEnemyIds.has(shape.meta.rpgEnemyId)
			) {
				editor.deleteShape(shape.id)
			}
		}
		for (const enemy of currentCampaign.enemies) {
			if (!enemy.canvasShapeId) continue
			for (const orphanedImage of editor.getCurrentPageShapes()) {
				if (
					orphanedImage.type === 'image' &&
					orphanedImage.meta.rpgEnemyOverlay !== 'ac-icon' &&
					orphanedImage.meta.rpgEnemyId === enemy.id &&
					orphanedImage.id !== enemy.canvasImageShapeId
				) {
					editor.deleteShape(orphanedImage.id)
				}
			}
			const shape = editor.getShape(enemy.canvasShapeId as never)
			if (!shape || shape.type !== 'geo') continue
			const text = ''
			const hasImage = Boolean(enemy.canvasImageShapeId)
			const fill = hasImage ? 'none' : 'solid'
			const color = hasImage ? 'white' : 'orange'
			if (
				shape.meta.rpgEnemyText !== text ||
				shape.props.fill !== fill ||
				shape.props.color !== color
			) {
				editor.updateShape({
					id: shape.id,
					type: 'geo',
					props: {
						richText: toRichText(text),
						fill,
						color,
						verticalAlign: hasImage ? 'end' : 'middle',
					},
					meta: { ...shape.meta, rpgEnemyId: enemy.id, rpgEnemyText: text },
				})
			}

			const canvasImage = enemy.canvasImageShapeId
				? editor.getShape(enemy.canvasImageShapeId as never)
				: undefined
			const tokenPageBounds = editor.getShapePageBounds(shape)
			const imagePageBounds =
				canvasImage?.type === 'image' ? editor.getShapePageBounds(canvasImage) : undefined
			if (
				canvasImage?.type === 'image' &&
				tokenPageBounds &&
				imagePageBounds &&
				(Math.abs(tokenPageBounds.x - imagePageBounds.x) > 1 ||
					Math.abs(tokenPageBounds.y - imagePageBounds.y) > 1 ||
					Math.abs(tokenPageBounds.w - imagePageBounds.w) > 1 ||
					Math.abs(tokenPageBounds.h - imagePageBounds.h) > 1)
			) {
				if (canvasImage.parentId !== editor.getCurrentPageId()) {
					editor.reparentShapes([canvasImage.id], editor.getCurrentPageId())
				}
				editor.updateShape({
					id: canvasImage.id,
					type: 'image',
					x: tokenPageBounds.x,
					y: tokenPageBounds.y,
					props: { w: tokenPageBounds.w, h: tokenPageBounds.h },
				})
				editor.sendBackward([canvasImage.id])

				const previousGroup =
					enemy.canvasGroupId &&
					editor.getShape(enemy.canvasGroupId as never)?.type === 'group'
						? enemy.canvasGroupId
						: undefined
				const groupId = getEnemyCanvasImageAlignedGroupId(enemy)
				const overlayShapeIds = Object.values(getEnemyCanvasOverlayIds(enemy)).filter(
					(id): id is string => Boolean(id && editor.getShape(id as never))
				)
				const groupedIds = previousGroup
					? [canvasImage.id, previousGroup]
					: [shape.id, canvasImage.id, ...overlayShapeIds]
				editor.groupShapes(groupedIds as never, { groupId, select: false })
				editor.sendToBack([canvasImage.id])
				editor.updateShape({
					id: canvasImage.id,
					type: 'image',
					meta: { ...canvasImage.meta, rpgEnemyImageLayerVersion: 2 },
				})
				editor.updateShape({
					id: groupId,
					type: 'group',
					meta: { rpgEnemyId: enemy.id },
				})
				nextEnemies = nextEnemies.map((item) =>
					item.id === enemy.id ? { ...item, canvasGroupId: groupId } : item
				)
				migratedEnemies = true
			}
			const currentCanvasImage = enemy.canvasImageShapeId
				? editor.getShape(enemy.canvasImageShapeId as never)
				: undefined
			if (
				currentCanvasImage?.type === 'image' &&
				currentCanvasImage.meta.rpgEnemyImageLayerVersion !== 2 &&
				enemy.canvasGroupId &&
				currentCanvasImage.parentId === enemy.canvasGroupId
			) {
				editor.sendToBack([currentCanvasImage.id])
				editor.updateShape({
					id: currentCanvasImage.id,
					type: 'image',
					meta: {
						...currentCanvasImage.meta,
						rpgEnemyImageLayerVersion: 2,
					},
				})
			}

			const overlayIds = getEnemyCanvasOverlayIds(enemy)
			const hasOverlayIds = Object.values(overlayIds).every(Boolean)
			const overlayShapes = Object.values(overlayIds).map((id) =>
				id ? editor.getShape(id as never) : undefined
			)
			if (hasOverlayIds && overlayShapes.every((overlay) => overlay !== undefined)) {
				const hpBackground = enemy.canvasHpBarBackgroundShapeId
					? editor.getShape(enemy.canvasHpBarBackgroundShapeId as never)
					: undefined
				const hpFill = enemy.canvasHpBarFillShapeId
					? editor.getShape(enemy.canvasHpBarFillShapeId as never)
					: undefined
				if (hpBackground?.type === 'geo' && hpFill?.type === 'geo') {
					const groupId = replaceEnemyHpBarWithLines(
						editor,
						enemy,
						shape,
						hpBackground,
						hpFill
					)
					nextEnemies = nextEnemies.map((item) =>
						item.id === enemy.id ? { ...item, canvasGroupId: groupId } : item
					)
					migratedEnemies = true
					continue
				}
				if (hpBackground?.type !== 'line' || hpFill?.type !== 'line') continue
				syncEnemyCanvasOverlayShapes(editor, enemy)
				continue
			}

			for (const id of Object.values(overlayIds)) {
				if (id && editor.getShape(id as never)) editor.deleteShape(id as never)
			}
			const createdOverlayIds = createEnemyCanvasOverlayShapes(editor, enemy, shape)
			const previousGroup =
				enemy.canvasGroupId && editor.getShape(enemy.canvasGroupId as never)?.type === 'group'
					? enemy.canvasGroupId
					: undefined
			const imageShape =
				enemy.canvasImageShapeId && editor.getShape(enemy.canvasImageShapeId as never)
					? enemy.canvasImageShapeId
					: undefined
			const groupId = getEnemyCanvasOverlayGroupId(enemy)
			const groupedIds = previousGroup
				? [previousGroup, ...Object.values(createdOverlayIds)]
				: [shape.id, ...(imageShape ? [imageShape] : []), ...Object.values(createdOverlayIds)]
			editor.groupShapes(groupedIds as never, { groupId, select: false })
			if (imageShape) editor.sendToBack([createShapeId(imageShape)])
			editor.updateShape({
				id: groupId,
				type: 'group',
				meta: { rpgEnemyId: enemy.id },
			})
			nextEnemies = nextEnemies.map((item) =>
				item.id === enemy.id
					? { ...item, ...createdOverlayIds, canvasGroupId: groupId }
					: item
			)
			migratedEnemies = true
		}

		if (migratedEnemies) {
			const nextCampaign = { ...currentCampaign, enemies: nextEnemies }
			store.put([nextCampaign as unknown as TLRecord])
			setCampaign(nextCampaign)
		}
	}, [campaign?.enemies, campaignRef, editor, setCampaign, store])

	useEffect(() => {
		const syncConditionOverlays = () => {
			const currentCampaign = campaignRef.current
			if (!currentCampaign) return
			const targets = [
				...currentCampaign.enemies.map((target) => ({ target, effects: target.effects ?? [] })),
				...(currentCampaign.characters ?? []).map((target) => ({
					target,
					effects: target.effects ?? [],
				})),
			]
			for (const { target, effects } of targets) {
				if (!target.canvasShapeId) continue
				const token = editor.getShape(target.canvasShapeId as never)
				if (!token) continue
				const bounds = editor.getShapePageBounds(token)
				if (!bounds) continue
				for (const [index, effect] of effects.entries()) {
					if (!effect.canvasShapeId) continue
					const overlay = editor.getShape(effect.canvasShapeId as never)
					if (overlay?.type !== 'rpg_condition') continue
					const x = bounds.x + (bounds.w - overlay.props.w) / 2
					const y = bounds.y - (index + 1) * 26
					if (Math.abs(overlay.x - x) > 0.5 || Math.abs(overlay.y - y) > 0.5) {
						editor.run(
							() => editor.updateShape({ id: overlay.id, type: 'rpg_condition', x, y }),
							{ ignoreShapeLock: true }
						)
					}
				}
			}
		}
		syncConditionOverlays()
		return store.listen(syncConditionOverlays)
	}, [campaignRef, editor, store])
}
