import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import type { Editor, TLEventInfo, TLRecord, TLStore } from 'tldraw'
import {
	createShapeId,
	getAssetInfo,
	toRichText,
	uniqueId,
} from 'tldraw'
import {
	createId,
	getFavoriteMacros,
	RpgAbility,
	RpgCampaignRecord,
	RpgCharacter,
	RpgCondition,
	RpgEnemy,
	RpgMacro,
	RPG_CAMPAIGN_ID as CAMPAIGN_ID,
	RPG_ABILITIES,
	RpgMacroType,
	RpgRoll,
	RpgSpellSaveSuccess,
} from '../shared/rpgData'
import { CollapsibleSection } from './CollapsibleSection'
import { RpgCharacterSection } from './RpgCharacterSection'
import { RpgEnemySection } from './RpgEnemySection'
import { RpgMacroSection } from './RpgMacroSection'
import type { RpgMacroEditorState } from './RpgMacroSection'
import { RpgPanelOverlays } from './RpgPanelOverlays'
import {
	addHistory,
	RpgCombatTargetType,
	removeTargetCondition,
} from './rpgCombat'
import {
	createEnemyCanvasOverlayShapes,
	getEnemyCanvasGroupId,
	getEnemyCanvasOverlayIds,
	getImageCoverCrop,
	syncEnemyCanvasOverlayShapes,
} from './rpgEnemyCanvas'
import { useRpgCanvasSync } from './useRpgCanvasSync'
import { useRpgCombatActions } from './useRpgCombatActions'
import { MAX_IMAGE_UPLOAD_BYTES } from '../shared/uploadPolicy'
import { getRpgModifierAction, getRpgSheetAction } from './rpgSheetActions'

interface RpgPanelProps {
	editor: Editor
	store: TLStore
	roomId: string
	onClipboardPasteHandlerChange: (
		handler: NonNullable<Editor['options']['onClipboardPasteRaw']> | null
	) => void
}

function getCompactHistoryText(text: string) {
	const rollMatch = text.match(/^(.+?) lanzó(?: (.+?))? \(([^)]+)\): \[([^\]]*)\](.*) = ([+-]?\d+)$/)
	if (rollMatch) {
		const [, , label, expression, dice, , total] = rollMatch
		return {
			title: label?.trim() || expression,
			detail: `${expression} · ${dice} → ${total}`,
		}
	}
	return { title: text.replace(/^.+? lanzó /, ''), detail: '' }
}

function getSelectedCombatTarget(editor: Editor, campaign: RpgCampaignRecord) {
	const selectedShapeIds = new Set<string>()
	const selectedEnemyIds = new Set<string>()
	for (const shape of editor.getSelectedShapes()) {
		for (const selectedShape of [shape, ...editor.getShapeAncestors(shape)]) {
			selectedShapeIds.add(selectedShape.id)
			const enemyId = selectedShape.meta.rpgEnemyId
			if (typeof enemyId === 'string') selectedEnemyIds.add(enemyId)
		}
	}

	const enemy = campaign.enemies.find((item) => {
		const shapeIds = [
			item.canvasShapeId,
			item.canvasGroupId,
			item.canvasImageShapeId,
			...Object.values(getEnemyCanvasOverlayIds(item)),
		]
		return (
			selectedEnemyIds.has(item.id) ||
			shapeIds.some((shapeId) => shapeId !== undefined && selectedShapeIds.has(shapeId))
		)
	})
	if (enemy) return { type: 'enemy' as const, id: enemy.id }

	const character = campaign.characters?.find((item) =>
		selectedShapeIds.has(item.canvasShapeId)
	)
	return character ? { type: 'character' as const, id: character.id } : undefined
}

/** Renders the room's synchronized RPG controls and keeps enemy tokens in sync with the board. */
export function RpgPanel({
	editor,
	store,
	roomId,
	onClipboardPasteHandlerChange,
}: RpgPanelProps) {
	const [campaign, setCampaign] = useState<RpgCampaignRecord | null>(null)
	const [diceExpression, setDiceExpression] = useState('1d20')
	const [playerName, setPlayerName] = useState(
		() => localStorage.getItem('rpg-player-name') || 'Jugador'
	)
	const [participant, setParticipant] = useState('')
	const [enemyName, setEnemyName] = useState('')
	const [enemyHp, setEnemyHp] = useState('')
	const [enemyAc, setEnemyAc] = useState('')
	const [characterName, setCharacterName] = useState('')
	const [characterHp, setCharacterHp] = useState(10)
	const [characterAc, setCharacterAc] = useState(10)
	const [characterScores, setCharacterScores] = useState<Record<RpgAbility, number>>({
		str: 10,
		dex: 10,
		con: 10,
		int: 10,
		wis: 10,
		cha: 10,
	})
	const [characterSaves, setCharacterSaves] = useState<Record<RpgAbility, string>>({
		str: '',
		dex: '',
		con: '',
		int: '',
		wis: '',
		cha: '',
	})
	const [characterError, setCharacterError] = useState<string | null>(null)
	const [macroName, setMacroName] = useState('')
	const [editingMacroId, setEditingMacroId] = useState<string | null>(null)
	const [macroExpression, setMacroExpression] = useState('1d20')
	const [macroType, setMacroType] = useState<RpgMacroType>('utility')
	const [macroDamageExpression, setMacroDamageExpression] = useState('1d8')
	const [macroDc, setMacroDc] = useState(13)
	const [macroSaveAbility, setMacroSaveAbility] = useState<RpgAbility>('dex')
	const [macroSaveSuccess, setMacroSaveSuccess] = useState<RpgSpellSaveSuccess>('half_damage')
	const [macroConditionName, setMacroConditionName] = useState('')
	const [macroConditionColor, setMacroConditionColor] = useState('#d97706')
	const [historyOpen, setHistoryOpen] = useState(true)
	const [historyPosition, setHistoryPosition] = useState<{ x: number; y: number } | null>(() => {
		try {
			const saved = sessionStorage.getItem('rpg-history-position')
			if (!saved) return null
			const parsed = JSON.parse(saved) as { x?: number; y?: number }
			if (typeof parsed.x !== 'number' || typeof parsed.y !== 'number') return null
			return { x: parsed.x, y: parsed.y }
		} catch {
			return null
		}
	})
	const historyDragRef = useRef<{
		offsetX: number
		offsetY: number
		width: number
		height: number
	} | null>(null)
	const [panelOpen, setPanelOpen] = useState(true)
	const [commandPaletteOpen, setCommandPaletteOpen] = useState(false)
	const [commandSearch, setCommandSearch] = useState('')
	const [diceResult, setDiceResult] = useState<RpgRoll | null>(null)
	const [pendingMacroId, setPendingMacroId] = useState<string | null>(null)
	const [targetFocusMessage, setTargetFocusMessage] = useState('')
	const [imageBusy, setImageBusy] = useState<string | null>(null)
	const [imageError, setImageError] = useState<string | null>(null)
	const campaignInitialized = useRef(false)
	const lastShownRoll = useRef<string | null>(null)
	const campaignRef = useRef(campaign)
	campaignRef.current = campaign

	useRpgCanvasSync({ editor, store, campaign, campaignRef, setCampaign })

	useEffect(() => {
		// Subscribe to the room campaign record and create its default record once per client.
		const update = () => {
			const record = store.get(CAMPAIGN_ID as never) as RpgCampaignRecord | undefined
			campaignRef.current = record ?? null
			setCampaign(record ?? null)
		}
		update()
		const unsubscribe = store.listen(update)
		if (!campaignInitialized.current && !store.has(CAMPAIGN_ID as never)) {
			campaignInitialized.current = true
			const types = store.schema.types as unknown as {
				rpg_campaign: {
					createId: (value: string) => never
					create: (value: object) => RpgCampaignRecord
				}
			}
			store.put([
				types.rpg_campaign.create({
					id: types.rpg_campaign.createId('campaign'),
					typeName: 'rpg_campaign',
				}) as unknown as TLRecord,
			])
		}
		return unsubscribe
	}, [store])

	useEffect(() => {
		localStorage.setItem('rpg-player-name', playerName)
	}, [playerName])

	useEffect(() => {
		if (!diceResult) return
		const timeout = setTimeout(() => setDiceResult(null), 4200)
		return () => clearTimeout(timeout)
	}, [diceResult])

	useEffect(() => {
		const roll = campaign?.lastRoll
		if (!roll || lastShownRoll.current === roll.id) return
		lastShownRoll.current = roll.id
		if (Date.now() - roll.timestamp <= 4200) setDiceResult(roll)
	}, [campaign?.lastRoll])

	/** Persists a complete campaign record to the room's synchronized document store. */
	const save = useCallback(
		(next: RpgCampaignRecord) => {
			campaignRef.current = next
			store.put([next as unknown as TLRecord])
			setCampaign(next)
		},
		[store]
	)

	const {
		executeAttackWithoutTarget,
		executeMacro,
		resolveMacroAgainstTargetRef,
		roll,
	} = useRpgCombatActions({
		editor,
		campaignRef,
		playerName,
		save,
		setCommandPaletteOpen,
		setPendingMacroId,
		setTargetFocusMessage,
	})

	useEffect(() => {
		const handleSheetRoll = (info: TLEventInfo) => {
			if (
				info.type !== 'pointer' ||
				info.name !== 'pointer_down' ||
				info.button !== 0 ||
				pendingMacroId ||
				editor.getEditingShapeId()
			) {
				return
			}

			const pagePoint = editor.screenToPage(info.point)
			const shape =
				info.target === 'shape'
					? info.shape
					: editor.getShapeAtPoint(pagePoint, { hitInside: true, hitLocked: true })
			if (!shape || shape.type !== 'text') return

			const text = editor.getShapeUtil(shape).getText(shape)
			if (!text) return
			const campaign = campaignRef.current
			if (!campaign) return
			let action = getRpgSheetAction(text, campaign.macros)
			if (!action && /^[+-]\s*\d+$/.test(text.trim())) {
				const clickedBounds = editor.getShapePageBounds(shape)
				if (clickedBounds) {
					const nearbyLabels: { text: string; distance: number }[] = []
					for (const candidate of editor.getCurrentPageShapes()) {
						if (candidate.id === shape.id || candidate.type !== 'text') continue
						const candidateText = editor.getShapeUtil(candidate).getText(candidate)
						const bounds = editor.getShapePageBounds(candidate)
						if (!candidateText || !bounds) continue
						const horizontalGap = Math.max(
							0,
							clickedBounds.x - (bounds.x + bounds.w),
							bounds.x - (clickedBounds.x + clickedBounds.w)
						)
						const verticalGap = Math.max(
							0,
							clickedBounds.y - (bounds.y + bounds.h),
							bounds.y - (clickedBounds.y + clickedBounds.h)
						)
						if (horizontalGap > 180 || verticalGap > 30) continue
						nearbyLabels.push({
							text: candidateText,
							distance: Math.hypot(horizontalGap, verticalGap),
						})
					}
					nearbyLabels.sort((a, b) => a.distance - b.distance)
					for (const nearby of nearbyLabels) {
						action = getRpgSheetAction(text, campaign.macros, nearby.text)
						if (action) break
					}
				}
			}
			action ??= getRpgModifierAction(text)
			if (!action) return

			if (action.type === 'roll') {
				roll(action.expression, action.label)
				return
			}

			const target = getSelectedCombatTarget(editor, campaign)
			if (target) {
				resolveMacroAgainstTargetRef.current(action.macro.id, target.type, target.id)
			} else {
				executeAttackWithoutTarget(action.macro)
			}
		}

		editor.on('before-event', handleSheetRoll)
		return () => {
			editor.off('before-event', handleSheetRoll)
		}
	}, [
		editor,
		executeAttackWithoutTarget,
		pendingMacroId,
		resolveMacroAgainstTargetRef,
		roll,
	])

	useEffect(() => {
		if (!pendingMacroId) return

		const container = editor.getContainer()
		container.classList.add('rpg-target-selection-mode')
		const handleEditorEvent = (info: TLEventInfo) => {
			if (info.type !== 'pointer' || info.name !== 'pointer_down' || info.button !== 0) return

			const pagePoint = editor.screenToPage(info.point)
			const clickedShapes =
				info.target === 'shape' || info.target === 'handle'
					? [info.shape]
					: editor.getShapesAtPoint(pagePoint, { hitInside: true })
			if (info.target !== 'shape' && info.target !== 'handle') {
				const topShape = editor.getShapeAtPoint(pagePoint, {
					hitInside: true,
					hitLocked: true,
				})
				if (topShape && !clickedShapes.some((shape) => shape.id === topShape.id)) {
					clickedShapes.push(topShape)
				}
			}
			if (clickedShapes.length === 0) {
				setTargetFocusMessage('Haz clic en un token vinculado a un personaje u objetivo.')
				return
			}

			const shapeIds = new Set<string>()
			for (const shape of clickedShapes) {
				shapeIds.add(shape.id)
				for (const ancestor of editor.getShapeAncestors(shape)) {
					shapeIds.add(ancestor.id)
				}
			}
			const currentCampaign = campaignRef.current
			if (!currentCampaign) return
			const enemy = currentCampaign.enemies.find(
				(target) =>
					(target.canvasShapeId !== undefined && shapeIds.has(target.canvasShapeId)) ||
					(target.canvasGroupId !== undefined && shapeIds.has(target.canvasGroupId))
			)
			if (enemy) {
				setTargetFocusMessage('')
				resolveMacroAgainstTargetRef.current(pendingMacroId, 'enemy', enemy.id)
				return
			}
			const character = currentCampaign.characters?.find((target) =>
				shapeIds.has(target.canvasShapeId)
			)
			if (character) {
				setTargetFocusMessage('')
				resolveMacroAgainstTargetRef.current(pendingMacroId, 'character', character.id)
				return
			}
			setTargetFocusMessage('Ese token no está vinculado a un personaje u objetivo.')
		}

		editor.on('event', handleEditorEvent)
		return () => {
			editor.off('event', handleEditorEvent)
			container.classList.remove('rpg-target-selection-mode')
		}
	}, [editor, pendingMacroId, resolveMacroAgainstTargetRef])

	useEffect(() => {
		const handleKeyDown = (event: KeyboardEvent) => {
			if ((event.ctrlKey || event.metaKey) && !event.altKey && event.code === 'Space') {
				event.preventDefault()
				setCommandSearch('')
				setCommandPaletteOpen(true)
				return
			}
			if (event.key === 'Escape') {
				setCommandPaletteOpen(false)
				setPendingMacroId(null)
				setTargetFocusMessage('')
			}
			if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.repeat) return
			if (
				event.target instanceof HTMLElement &&
				(event.target.isContentEditable ||
					event.target.matches('input, textarea, select, [role="textbox"]'))
			) {
				return
			}

			const index = event.key === '0' ? 9 : /^[1-9]$/.test(event.key) ? Number(event.key) - 1 : -1
			if (index < 0) return

			const macro = getFavoriteMacros(campaignRef.current?.macros ?? [])[index]
			if (!macro) return

			event.preventDefault()
			executeMacro(macro)
		}

		const handleToolbarMacro = (event: Event) => {
			const macroId = (event as CustomEvent<{ macroId?: unknown }>).detail?.macroId
			if (typeof macroId !== 'string') return
			const macro = campaignRef.current?.macros.find((item) => item.id === macroId)
			if (macro) executeMacro(macro)
		}

		const handleFavoriteReorder = (event: Event) => {
			const macroIds = (event as CustomEvent<{ macroIds?: unknown }>).detail?.macroIds
			const currentCampaign = campaignRef.current
			if (
				!currentCampaign ||
				!Array.isArray(macroIds) ||
				!macroIds.every((id) => typeof id === 'string')
			) {
				return
			}
			const favoriteIds = getFavoriteMacros(currentCampaign.macros).map((macro) => macro.id)
			if (
				macroIds.length !== favoriteIds.length ||
				new Set(macroIds).size !== favoriteIds.length ||
				macroIds.some((id) => !favoriteIds.includes(id))
			) {
				return
			}
			const orderById = new Map(macroIds.map((id, index) => [id, index]))
			save({
				...currentCampaign,
				macros: currentCampaign.macros.map((macro) => {
					const order = orderById.get(macro.id)
					return order === undefined ? macro : { ...macro, favoriteOrder: order }
				}),
			})
		}

		window.addEventListener('keydown', handleKeyDown)
		window.addEventListener('rpg:run-macro', handleToolbarMacro)
		window.addEventListener('rpg:reorder-favorites', handleFavoriteReorder)
		return () => {
			window.removeEventListener('keydown', handleKeyDown)
			window.removeEventListener('rpg:run-macro', handleToolbarMacro)
			window.removeEventListener('rpg:reorder-favorites', handleFavoriteReorder)
		}
	}, [executeMacro, save])

	/** Adds a named participant to the shared initiative order. */
	const addParticipant = () => {
		if (!campaign || !participant.trim()) return
		save({ ...campaign, initiative: [...campaign.initiative, participant.trim()] })
		setParticipant('')
	}

	const addCharacter = () => {
		if (!campaign || !characterName.trim()) return
		const selectedShapeIds = editor.getSelectedShapeIds()
		if (selectedShapeIds.length !== 1) {
			setCharacterError('Selecciona un único token en la pizarra antes de vincular el personaje.')
			return
		}
		const selectedShape = editor.getShape(selectedShapeIds[0])
		if (!selectedShape) {
			setCharacterError('No se pudo encontrar el token seleccionado.')
			return
		}
		const hp = Math.max(1, Number(characterHp) || 1)
		const savingThrows: Partial<Record<RpgAbility, number>> = {}
		for (const { value } of RPG_ABILITIES) {
			const saveBonus = characterSaves[value].trim()
			if (saveBonus) savingThrows[value] = Number(saveBonus)
		}
		const character: RpgCharacter = {
			id: createId('character'),
			name: characterName.trim(),
			playerName: playerName.trim() || 'Jugador',
			canvasShapeId: selectedShape.id,
			hp,
			maxHp: hp,
			ac: Math.max(0, Number(characterAc) || 0),
			abilityScores: characterScores,
			savingThrows,
			effects: [],
		}
		const characters = campaign.characters ?? []
		const playerNameKey = character.playerName.toLocaleLowerCase()
		const existing = characters.find(
			(item) =>
				item.canvasShapeId === selectedShape.id ||
				item.playerName.trim().toLocaleLowerCase() === playerNameKey
		)
		save({
			...campaign,
			characters: existing
				? characters.map((item) =>
						item.id === existing.id
							? { ...character, id: existing.id, effects: item.effects ?? [] }
							: item
					)
				: [...characters, character],
		})
		setCharacterName('')
		setCharacterError(null)
	}

	/** Creates an enemy record and a grouped token with its CA and HP overlays on the canvas. */
	const addEnemy = () => {
		if (!campaign || !enemyName.trim()) return
		const hp = Math.max(0, Number(enemyHp) || 0)
		const id = createId('enemy')
		const bounds = editor.getViewportPageBounds()
		const canvasShapeId = createShapeId(uniqueId())
		const enemy: RpgEnemy = {
			id,
			canvasShapeId,
			name: enemyName.trim(),
			hp,
			maxHp: hp,
			ac: Math.max(0, Number(enemyAc) || 0),
		}
		editor.createShape({
			id: canvasShapeId,
			type: 'geo',
			x: bounds.center.x - 100,
			y: bounds.center.y - 60,
			props: {
				geo: 'rectangle',
				w: 200,
				h: 120,
				color: 'orange',
				fill: 'solid',
				verticalAlign: 'middle',
				size: 'l',
				richText: toRichText(''),
			},
			meta: { rpgEnemyId: enemy.id, rpgEnemyText: '' },
		})
		const token = editor.getShape(canvasShapeId)
		if (!token || token.type !== 'geo') {
			setImageError('No se pudo crear la ficha del enemigo en la pizarra.')
			return
		}
		const overlayIds = createEnemyCanvasOverlayShapes(editor, enemy, token)
		const canvasGroupId = getEnemyCanvasGroupId(enemy)
		editor.groupShapes([token.id, ...Object.values(overlayIds)], {
			groupId: canvasGroupId,
			select: false,
		})
		editor.updateShape({
			id: canvasGroupId,
			type: 'group',
			meta: { rpgEnemyId: enemy.id },
		})
		const enemyWithCanvasOverlays = { ...enemy, ...overlayIds, canvasGroupId }
		syncEnemyCanvasOverlayShapes(editor, enemyWithCanvasOverlays)
		save({
			...campaign,
			enemies: [...campaign.enemies, enemyWithCanvasOverlays],
		})
		setEnemyName('')
	}

	/** Uploads an enemy portrait and binds its image shape to the enemy's board token. */
	const setEnemyImage = useCallback(
		async (enemy: RpgEnemy, file: File) => {
			if (!file.type.startsWith('image/')) {
				setImageError('El archivo debe ser una imagen.')
				return
			}
			if (file.size > MAX_IMAGE_UPLOAD_BYTES) {
				setImageError('La imagen no puede superar los 10 MB.')
				return
			}

			setImageBusy(enemy.id)
			setImageError(null)
			try {
				const asset = await getAssetInfo(editor, file)
				if (!asset || asset.type !== 'image') {
					throw new Error('No se pudo leer el archivo de imagen.')
				}
				const upload = await editor.uploadAsset(asset, file)
				asset.props.src = upload.src
				if (upload.meta) asset.meta = { ...asset.meta, ...upload.meta }

				const latestCampaign = store.get(CAMPAIGN_ID as never) as RpgCampaignRecord | undefined
				const latestEnemy = latestCampaign?.enemies.find((item) => item.id === enemy.id)
				if (!latestCampaign || !latestEnemy) {
					throw new Error('El enemigo ya no está disponible en esta sala.')
				}
			const token = latestEnemy.canvasShapeId
				? editor.getCurrentPageShapes().find((shape) => shape.id === latestEnemy.canvasShapeId)
				: null
			const bounds = editor.getViewportPageBounds()
			const tokenPageBounds = token ? editor.getShapePageBounds(token) : undefined
			const blockWidth = tokenPageBounds?.w ?? (token?.type === 'geo' ? token.props.w : 200)
			const blockHeight = tokenPageBounds?.h ?? (token?.type === 'geo' ? token.props.h : 120)
			const imageX = tokenPageBounds?.x ?? (token ? token.x : bounds.center.x - blockWidth / 2)
			const imageY = tokenPageBounds?.y ?? (token ? token.y : bounds.center.y - blockHeight / 2)
			const crop = getImageCoverCrop(asset.props.w, asset.props.h, blockWidth, blockHeight)
			const existingImage = latestEnemy.canvasImageShapeId
				? editor.getCurrentPageShapes().find((shape) => shape.id === latestEnemy.canvasImageShapeId)
				: undefined
			const canvasImageShapeId =
				existingImage?.type === 'image' ? existingImage.id : createShapeId(uniqueId())
			let canvasGroupId = latestEnemy.canvasGroupId
				? createShapeId(latestEnemy.canvasGroupId)
				: undefined
			editor.createAssets([asset])
			if (token?.type === 'geo') {
				editor.updateShape({
					id: token.id,
					type: 'geo',
					props: { fill: 'none', color: 'white', verticalAlign: 'end' },
				})
			}
			if (existingImage?.type === 'image') {
				if (token && existingImage.parentId !== editor.getCurrentPageId()) {
					editor.reparentShapes([existingImage.id], editor.getCurrentPageId())
				}
				editor.updateShape({
					id: existingImage.id,
					type: 'image',
					...(token ? { x: imageX, y: imageY } : {}),
					props: {
						assetId: asset.id,
						w: blockWidth,
						h: blockHeight,
						crop,
						altText: `Imagen de ${enemy.name}`,
					},
				})
			} else {
				editor.createShape({
					id: canvasImageShapeId,
					type: 'image',
					x: imageX,
					y: imageY,
					props: {
						assetId: asset.id,
						w: blockWidth,
						h: blockHeight,
						crop,
						altText: `Imagen de ${enemy.name}`,
					},
					meta: { rpgEnemyId: enemy.id },
				})
			}
			if (token) {
				const previousGroup =
					latestEnemy.canvasGroupId &&
					editor.getShape(latestEnemy.canvasGroupId as never)?.type === 'group'
						? latestEnemy.canvasGroupId
						: undefined
				canvasGroupId = createShapeId(uniqueId())
				editor.sendToBack([canvasImageShapeId])
				const groupedIds = previousGroup
					? [canvasImageShapeId, previousGroup]
					: [
							canvasImageShapeId,
							token.id,
							...Object.values(getEnemyCanvasOverlayIds(latestEnemy)).filter(
								(id): id is string => Boolean(id)
							),
						]
				editor.groupShapes(groupedIds as never, {
					groupId: canvasGroupId,
					select: false,
				})
				editor.sendToBack([canvasImageShapeId])
				const imageShape = editor.getShape(canvasImageShapeId)
				if (imageShape?.type === 'image') {
					editor.updateShape({
						id: imageShape.id,
						type: 'image',
						meta: { ...imageShape.meta, rpgEnemyImageLayerVersion: 2 },
					})
				}
				editor.updateShape({
					id: canvasGroupId,
					type: 'group',
					meta: { rpgEnemyId: enemy.id },
				})
			}
				save({
					...latestCampaign,
					enemies: latestCampaign.enemies.map((item) =>
						item.id === enemy.id
							? {
									...item,
									imageSrc: upload.src,
									canvasImageShapeId,
									canvasGroupId: canvasGroupId ?? item.canvasGroupId,
								}
							: item
					),
				})
			} catch (error) {
				setImageError(error instanceof Error ? error.message : 'No se pudo cargar la imagen.')
			} finally {
				setImageBusy(null)
			}
		},
		[editor, save, store]
	)

	useEffect(() => {
		// Limit image paste interception to selected enemy tokens and their grouped overlay shapes.
		const getSelectedEnemy = () => {
			const currentCampaign = campaignRef.current
			if (!currentCampaign) return undefined

			const selectedShapeIds = new Set<string>()
			const selectedEnemyIds = new Set<string>()
			for (const shape of editor.getSelectedShapes()) {
				for (const selectedShape of [shape, ...editor.getShapeAncestors(shape)]) {
					selectedShapeIds.add(selectedShape.id)
					const enemyId = selectedShape.meta.rpgEnemyId
					if (typeof enemyId === 'string') selectedEnemyIds.add(enemyId)
				}
			}

			return currentCampaign.enemies.find(
				(enemy) =>
					selectedEnemyIds.has(enemy.id) ||
					[
						enemy.canvasShapeId,
						enemy.canvasGroupId,
						enemy.canvasImageShapeId,
						...Object.values(getEnemyCanvasOverlayIds(enemy)),
					].some((shapeId) => shapeId !== undefined && selectedShapeIds.has(shapeId))
			)
		}
		/** Routes image clipboard data to the selected enemy instead of creating a loose shape. */
		const handleRawPaste: NonNullable<Editor['options']['onClipboardPasteRaw']> = (info) => {
			const enemy = getSelectedEnemy()
			if (enemy && info.source === 'native-event') {
				const file =
					Array.from(info.clipboardData?.items ?? [])
						.find((item) => item.type.startsWith('image/'))
						?.getAsFile() ?? info.clipboardData?.files[0]
				if (file) {
					void setEnemyImage(enemy, file)
					return false
				}
			}
			if (enemy && info.source === 'clipboard-read') {
				const item = info.clipboardItems.find((clipboardItem) =>
					clipboardItem.types.some((type) => type.startsWith('image/'))
				)
				const type = item?.types.find((itemType) => itemType.startsWith('image/'))
				if (item && type) {
					void item
						.getType(type)
						.then((blob) =>
							setEnemyImage(
								enemy,
								new File([blob], `pasted-image.${type.split('/')[1] || 'png'}`, { type })
							)
						)
						.catch((error: unknown) =>
							setImageError(
								error instanceof Error ? error.message : 'No se pudo leer la imagen pegada.'
							)
						)
					return false
				}
			}
			return undefined
		}
		onClipboardPasteHandlerChange(handleRawPaste)
		return () => {
			onClipboardPasteHandlerChange(null)
		}
	}, [editor, onClipboardPasteHandlerChange, setEnemyImage])

	/** Applies a bounded HP change and records the damage or healing in campaign history. */
	const changeEnemyHp = (id: string, amount: number) => {
		if (!campaign) return
		const enemy = campaign.enemies.find((item) => item.id === id)
		if (!enemy) return
		const hp = Math.max(0, Math.min(enemy.maxHp, enemy.hp + amount))
		const next = {
			...campaign,
			enemies: campaign.enemies.map((item) => (item.id === id ? { ...item, hp } : item)),
		}
		save(
			addHistory(
				next,
				amount < 0
					? `${enemy.name} recibió ${Math.abs(amount)} de daño; queda a ${hp}/${enemy.maxHp} HP`
					: `${enemy.name} recuperó ${amount} HP; queda a ${hp}/${enemy.maxHp} HP`
			)
		)
	}

	const changeEnemySavingThrow = (
		enemyId: string,
		ability: RpgAbility,
		bonus: number | undefined
	) => {
		if (!campaign) return
		save({
			...campaign,
			enemies: campaign.enemies.map((enemy) => {
				if (enemy.id !== enemyId) return enemy
				const savingThrows = { ...enemy.savingThrows }
				if (bonus === undefined) {
					delete savingThrows[ability]
				} else {
					savingThrows[ability] = bonus
				}
				return { ...enemy, savingThrows }
			}),
		})
	}

	const changeCharacterHp = (id: string, amount: number) => {
		if (!campaign) return
		const character = campaign.characters?.find((item) => item.id === id)
		if (!character) return
		const hp = Math.max(0, Math.min(character.maxHp, character.hp + amount))
		const next = {
			...campaign,
			characters: campaign.characters?.map((item) =>
				item.id === id ? { ...item, hp } : item
			),
		}
		save(
			addHistory(
				next,
				amount < 0
					? `${character.name} recibió ${Math.abs(amount)} de daño; queda a ${hp}/${character.maxHp} HP`
					: `${character.name} recuperó ${amount} HP; queda a ${hp}/${character.maxHp} HP`
			)
		)
	}

	const removeCondition = (
		type: RpgCombatTargetType,
		targetId: string,
		effect: RpgCondition
	) => {
		if (!campaign) return
		save(removeTargetCondition(campaign, type, targetId, effect.id))
		const overlay = effect.canvasShapeId
			? editor.getShape(effect.canvasShapeId as never)
			: editor
					.getCurrentPageShapes()
					.find((shape) => shape.meta.rpgConditionId === effect.id)
		if (overlay) {
			editor.run(() => editor.deleteShape(overlay.id), { ignoreShapeLock: true })
		}
	}

	const resetMacroEditor = () => {
		setEditingMacroId(null)
		setMacroName('')
		setMacroExpression('1d20')
		setMacroType('utility')
		setMacroDamageExpression('1d8')
		setMacroDc(13)
		setMacroSaveAbility('dex')
		setMacroSaveSuccess('half_damage')
		setMacroConditionName('')
		setMacroConditionColor('#d97706')
	}

	const editMacro = (macro: RpgMacro) => {
		setEditingMacroId(macro.id)
		setMacroName(macro.name)
		setMacroExpression(macro.expression)
		setMacroType(macro.type ?? 'utility')
		setMacroDamageExpression(macro.damageExpression ?? '1d8')
		setMacroDc(macro.dc ?? 13)
		setMacroSaveAbility(macro.saveAbility ?? 'dex')
		setMacroSaveSuccess(macro.saveSuccess ?? 'half_damage')
		setMacroConditionName(macro.conditionOnFailure?.name ?? '')
		setMacroConditionColor(macro.conditionOnFailure?.color ?? '#d97706')
	}

	/** Adds or updates a reusable macro with its action and resolution settings. */
	const addMacro = () => {
		if (!campaign || !macroName.trim()) return
		const existingMacro = editingMacroId
			? campaign.macros.find((item) => item.id === editingMacroId)
			: undefined
		if (editingMacroId && !existingMacro) {
			resetMacroEditor()
			window.alert('La macro ya no existe; se ha cancelado la edición.')
			return
		}
		const macro: RpgMacro = {
			id: existingMacro?.id ?? createId('macro'),
			name: macroName.trim(),
			expression:
				macroType === 'save'
					? '1d20'
					: macroType === 'spell'
						? macroDamageExpression.trim()
						: macroExpression.trim(),
			type: macroType,
			...(typeof existingMacro?.favoriteOrder === 'number'
				? { favoriteOrder: existingMacro.favoriteOrder }
				: {}),
			...(macroType === 'attack' || macroType === 'spell'
				? { damageExpression: macroDamageExpression.trim() }
				: {}),
			...(macroType === 'save' || macroType === 'spell'
				? { saveAbility: macroSaveAbility }
				: {}),
			...(macroType === 'spell' ? { dc: macroDc } : {}),
			...(macroType === 'spell'
				? {
						saveSuccess: macroSaveSuccess,
						...(macroConditionName.trim()
							? {
									conditionOnFailure: {
										name: macroConditionName.trim(),
										color: macroConditionColor,
									},
								}
							: {}),
					}
				: {}),
		}
		save({
			...campaign,
			macros: existingMacro
				? campaign.macros.map((item) => (item.id === existingMacro.id ? macro : item))
				: [...campaign.macros, macro],
		})
		resetMacroEditor()
	}

	const updateMacroType = (id: string, type: RpgMacroType) => {
		if (!campaign) return
		save({
			...campaign,
			macros: campaign.macros.map((macro) => (macro.id === id ? { ...macro, type } : macro)),
		})
	}

	const toggleMacroFavorite = (id: string) => {
		if (!campaign) return
		const macro = campaign.macros.find((item) => item.id === id)
		if (!macro) return

		if (typeof macro.favoriteOrder === 'number') {
			save({
				...campaign,
				macros: campaign.macros.map((item) =>
					item.id === id ? { ...item, favoriteOrder: undefined } : item
				),
			})
			return
		}

		const favoriteOrder =
			campaign.macros.reduce(
				(maxOrder, item) =>
					typeof item.favoriteOrder === 'number'
						? Math.max(maxOrder, item.favoriteOrder)
						: maxOrder,
				-1
			) + 1
		save({
			...campaign,
			macros: campaign.macros.map((item) =>
				item.id === id ? { ...item, favoriteOrder } : item
			),
		})
	}

	const removeMacro = (id: string) => {
		if (!campaign) return
		save({ ...campaign, macros: campaign.macros.filter((macro) => macro.id !== id) })
		if (editingMacroId === id) resetMacroEditor()
	}

	const removeEnemy = (enemy: RpgEnemy) => {
		if (!campaign) return
		if (enemy.canvasShapeId) {
			if (enemy.canvasGroupId) {
				editor.deleteShape(enemy.canvasGroupId as never)
			} else {
				editor.deleteShape(enemy.canvasShapeId as never)
				if (enemy.canvasImageShapeId) {
					const imageShape = editor
						.getCurrentPageShapes()
						.find((shape) => shape.id === enemy.canvasImageShapeId)
					if (imageShape) editor.deleteShape(imageShape.id)
				}
			}
		}
		save({
			...campaign,
			enemies: campaign.enemies.filter((item) => item.id !== enemy.id),
		})
	}

	/** Places a translucent fog-of-war rectangle in the current viewport. */
	const addFog = () => {
		const bounds = editor.getViewportPageBounds()
		editor.createShape({
			id: createShapeId(uniqueId()),
			type: 'geo',
			x: bounds.center.x - 150,
			y: bounds.center.y - 100,
			props: { geo: 'rectangle', w: 300, h: 200, color: 'grey', fill: 'solid' },
			opacity: 0.75,
			meta: { rpgFog: true },
		})
	}

	const moveHistoryPanel = useCallback(
		(event: ReactPointerEvent<HTMLElement>) => {
			const drag = historyDragRef.current
			if (!drag) return
			const next = {
				x: Math.max(
					8,
					Math.min(window.innerWidth - drag.width - 8, event.clientX - drag.offsetX)
				),
				y: Math.max(
					8,
					Math.min(window.innerHeight - drag.height - 8, event.clientY - drag.offsetY)
				),
			}
			setHistoryPosition(next)
		},
		[]
	)
	const startHistoryDrag = useCallback((event: ReactPointerEvent<HTMLElement>) => {
		if ((event.target as HTMLElement).closest('button')) return
		const panel = event.currentTarget.parentElement
		if (!panel) return
		const rect = panel.getBoundingClientRect()
		historyDragRef.current = {
			offsetX: event.clientX - rect.left,
			offsetY: event.clientY - rect.top,
			width: rect.width,
			height: rect.height,
		}
		event.currentTarget.setPointerCapture(event.pointerId)
	}, [])
	const stopHistoryDrag = useCallback((event: ReactPointerEvent<HTMLElement>) => {
		historyDragRef.current = null
		if (event.currentTarget.hasPointerCapture(event.pointerId)) {
			event.currentTarget.releasePointerCapture(event.pointerId)
		}
		setHistoryPosition((position) => {
			if (!position) return null
			sessionStorage.setItem('rpg-history-position', JSON.stringify(position))
			return position
		})
	}, [])

	if (!campaign) return null
	const macroEditor: RpgMacroEditorState = {
		editingId: editingMacroId,
		name: macroName,
		setName: setMacroName,
		expression: macroExpression,
		setExpression: setMacroExpression,
		type: macroType,
		setType: setMacroType,
		damageExpression: macroDamageExpression,
		setDamageExpression: setMacroDamageExpression,
		dc: macroDc,
		setDc: setMacroDc,
		saveAbility: macroSaveAbility,
		setSaveAbility: setMacroSaveAbility,
		saveSuccess: macroSaveSuccess,
		setSaveSuccess: setMacroSaveSuccess,
		conditionName: macroConditionName,
		setConditionName: setMacroConditionName,
		conditionColor: macroConditionColor,
		setConditionColor: setMacroConditionColor,
	}
	const pendingMacro = campaign.macros.find((macro) => macro.id === pendingMacroId)

	return (
		<>
			<RpgPanelOverlays
				commandPaletteOpen={commandPaletteOpen}
				commandSearch={commandSearch}
				macros={campaign.macros}
				diceResult={diceResult}
				pendingMacro={pendingMacro}
				targetFocusMessage={targetFocusMessage}
				onSearchChange={setCommandSearch}
				onCloseCommandPalette={() => setCommandPaletteOpen(false)}
				onExecuteMacro={executeMacro}
				onCancelTarget={() => setPendingMacroId(null)}
			/>
			{panelOpen ? (
				<aside className="RpgPanel">
					<header className="RpgPanel-header">
						<div>
							<strong>Compañero RPG</strong>
							<span>{roomId}</span>
						</div>
						<button
							onClick={() => setPanelOpen(false)}
							aria-label="Minimizar interfaz RPG"
							title="Ocultar interfaz"
						>
							−
						</button>
					</header>
					{/* Cambiar tu nombre de jugador */}
			<CollapsibleSection title="Jugador">
				<label>
					Jugador
					<input value={playerName} onChange={(event) => setPlayerName(event.target.value)} />
				</label>
			</CollapsibleSection>
					{/* Bloque sección de dados */}
			<CollapsibleSection title="Dados">
				<div className="RpgRow">
					<input
						value={diceExpression}
						onChange={(event) => setDiceExpression(event.target.value)}
						placeholder="2d6+5"
					/>
					<button className="RpgPrimary" onClick={() => roll(diceExpression)}>
						Tirar
					</button>
				</div>
				<div className="DiceButtons">
					{[4, 6, 8, 10, 12, 20, 100].map((sides) => (
						<button key={sides} onClick={() => roll(`1d${sides}`, `d${sides}`)}>
							d{sides}
						</button>
					))}
				</div>
			</CollapsibleSection>
					{/* Bloque sección de macros */}
					<RpgMacroSection
						macros={campaign.macros}
						editor={macroEditor}
						onExecute={executeMacro}
						onUpdateType={updateMacroType}
						onToggleFavorite={toggleMacroFavorite}
						onEdit={editMacro}
						onRemove={removeMacro}
						onSubmit={addMacro}
						onCancel={resetMacroEditor}
					/>
						<CollapsibleSection title="Iniciativa">
				<div className="RpgRow">
					<input
						value={participant}
						onChange={(event) => setParticipant(event.target.value)}
						placeholder="Nombre"
					/>
					<button onClick={addParticipant}>Añadir</button>
				</div>
				<ol className="InitiativeList">
					{campaign.initiative.map((name, index) => (
						<li
							className={index === campaign.currentTurn ? 'is-current' : ''}
							key={`${name}-${index}`}
						>
							<span>{name}</span>
							<button
								aria-label={`Eliminar ${name}`}
								onClick={() =>
									save({
										...campaign,
										initiative: campaign.initiative.filter((_, itemIndex) => itemIndex !== index),
										currentTurn: 0,
									})
								}
							>
								×
							</button>
						</li>
					))}
				</ol>
				<div className="RpgRow">
					<button
						onClick={() =>
							save({
								...campaign,
								currentTurn:
									campaign.initiative.length === 0
										? 0
										: (campaign.currentTurn - 1 + campaign.initiative.length) %
											campaign.initiative.length,
							})
						}
					>
						←
					</button>
					<button
						className="RpgPrimary"
						onClick={() =>
							save({
								...campaign,
								currentTurn:
									campaign.initiative.length === 0
										? 0
										: (campaign.currentTurn + 1) % campaign.initiative.length,
							})
						}
					>
						Siguiente turno
					</button>
				</div>
			</CollapsibleSection>

					<RpgCharacterSection
						characters={campaign.characters ?? []}
						name={characterName}
						setName={setCharacterName}
						hp={characterHp}
						setHp={setCharacterHp}
						ac={characterAc}
						setAc={setCharacterAc}
						scores={characterScores}
						onScoreChange={(ability, value) =>
							setCharacterScores({ ...characterScores, [ability]: value })
						}
						savingThrows={characterSaves}
						onSavingThrowChange={(ability, value) =>
							setCharacterSaves({ ...characterSaves, [ability]: value })
						}
						error={characterError}
						onAdd={addCharacter}
						onChangeHp={changeCharacterHp}
						onRemoveCondition={(characterId, effect) =>
							removeCondition('character', characterId, effect)
						}
						onRemove={(characterId) =>
							save({
								...campaign,
								characters: (campaign.characters ?? []).filter(
									(character) => character.id !== characterId
								),
							})
						}
					/>
					<RpgEnemySection
						enemies={campaign.enemies}
						name={enemyName}
						setName={setEnemyName}
						hp={enemyHp}
						setHp={setEnemyHp}
						ac={enemyAc}
						setAc={setEnemyAc}
						imageBusy={imageBusy}
						imageError={imageError}
						onAdd={addEnemy}
						onSetImage={(enemy, file) => void setEnemyImage(enemy, file)}
						onChangeHp={changeEnemyHp}
						onChangeSavingThrow={changeEnemySavingThrow}
						onRemoveCondition={(enemyId, effect) =>
							removeCondition('enemy', enemyId, effect)
						}
						onRemove={removeEnemy}
					/>
						<CollapsibleSection title="Niebla de guerra">
				<button className="RpgPrimary" onClick={addFog}>
					Crear zona oculta
				</button>
				<p>Selecciona una zona gris y bórrala para revelarla.</p>
			</CollapsibleSection>

				</aside>
			) : (
				<button className="RpgReopen" onClick={() => setPanelOpen(true)}>
					🎲 RPG
				</button>
			)}
			{panelOpen && (
				<aside
					className={`RpgHistoryPanel${historyOpen ? '' : ' is-minimized'}`}
					style={
						historyPosition
							? { left: historyPosition.x, top: historyPosition.y, bottom: 'auto' }
							: undefined
					}
				>
					<header
						className="RpgHistory-header"
						onPointerDown={startHistoryDrag}
						onPointerMove={moveHistoryPanel}
						onPointerUp={stopHistoryDrag}
						onPointerCancel={stopHistoryDrag}
					>
						<strong>Tiradas</strong>
						<button
							onClick={() => setHistoryOpen((open) => !open)}
							aria-label={`${historyOpen ? 'Contraer' : 'Expandir'} historial de tiradas`}
							aria-expanded={historyOpen}
						>
							{historyOpen ? '−' : '+'}
						</button>
					</header>
					{historyOpen && (
						<div className="RpgHistory-list">
							{campaign.history
								.filter((item) => item.text.includes(' lanzó'))
								.map((item) => {
									const compact = getCompactHistoryText(item.text)
									return (
										<div className="RpgHistory-entry" key={item.id}>
											<time>{item.time}</time>
											<span className="RpgHistory-content">
												<strong title={item.text}>{compact.title}</strong>
												{compact.detail && <small>{compact.detail}</small>}
											</span>
											{item.repeatable && item.expression && (
												<button
													className="RpgHistory-repeat"
													onClick={() => roll(item.expression!, item.label)}
													aria-label={`Repetir ${item.label || item.expression}`}
													title="Repetir"
												>
													↻
												</button>
											)}
										</div>
									)
								})}
						</div>
					)}
				</aside>
			)}
		</>
	)
}
