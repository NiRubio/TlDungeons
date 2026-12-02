import { useEffect, useRef, useState } from 'react'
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
	RpgAction,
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
	rollCampaignExpression,
} from './rpgData'
import { CollapsibleSection } from './CollapsibleSection'
import { RpgCharacterSection } from './RpgCharacterSection'
import { RpgEnemySection } from './RpgEnemySection'
import { RpgMacroSection } from './RpgMacroSection'
import type { RpgMacroEditorState } from './RpgMacroSection'
import { RpgPanelOverlays } from './RpgPanelOverlays'
import {
	addCombatFeedback,
	addTargetCondition,
	doubleDamageDice,
	formatModifier,
	getCombatTarget,
	getSavingThrowBonus,
	isNaturalRoll,
	removeTargetCondition,
	replaceLatestHistoryText,
	RpgCombatTargetType,
	updateTargetHitPoints,
} from './rpgCombat'
import {
	createEnemyCanvasOverlayShapes,
	getEnemyCanvasGroupId,
	getEnemyCanvasOverlayIds,
	getImageCoverCrop,
	syncEnemyCanvasOverlayShapes,
} from './rpgEnemyCanvas'
import { useRpgCanvasSync } from './useRpgCanvasSync'

interface RpgPanelProps {
	editor: Editor
	store: TLStore
	roomId: string
	onClipboardPasteHandlerChange: (
		handler: NonNullable<Editor['options']['onClipboardPasteRaw']> | null
	) => void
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
	const [enemyHp, setEnemyHp] = useState(12)
	const [enemyAc, setEnemyAc] = useState(12)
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
	const [panelOpen, setPanelOpen] = useState(true)
	const [commandPaletteOpen, setCommandPaletteOpen] = useState(false)
	const [commandSearch, setCommandSearch] = useState('')
	const [diceResult, setDiceResult] = useState<RpgRoll | null>(null)
	const [pendingMacroId, setPendingMacroId] = useState<string | null>(null)
	const [targetFocusMessage, setTargetFocusMessage] = useState('')
	const resolveMacroAgainstTargetRef = useRef<
		(macroId: string, targetType: RpgCombatTargetType, targetId: string) => void
	>(() => {})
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
	const save = (next: RpgCampaignRecord) => {
		campaignRef.current = next
		store.put([next as unknown as TLRecord])
		setCampaign(next)
	}

	/** Prepends an event to the campaign log and limits the retained history to 100 entries. */
	const addHistory = (campaignValue: RpgCampaignRecord, text: string) => {
		const action: RpgAction = {
			id: createId('action'),
			time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
			text,
		}
		return { ...campaignValue, history: [action, ...campaignValue.history].slice(0, 100) }
	}

	/** Rolls an expression, records its result, and publishes it for the on-board animation. */
	const roll = (expression: string, label?: string) => {
		if (!campaign) return
		try {
			save(rollCampaignExpression(campaign, expression, playerName, label))
		} catch (error) {
			alert(error instanceof Error ? error.message : 'No se pudo lanzar el dado')
		}
	}

	const resolveSavingThrow = (macro: RpgMacro) => {
		const currentCampaign = campaignRef.current
		if (!currentCampaign) return
		const character = currentCampaign.characters?.find(
			(item) => item.playerName.trim().toLocaleLowerCase() === playerName.trim().toLocaleLowerCase()
		)
		if (!character) {
			alert('Vincula tu personaje a un token para usar macros de salvación.')
			return
		}
		const ability = macro.saveAbility ?? 'dex'
		const bonus = getSavingThrowBonus(character, ability)
		try {
			let next = rollCampaignExpression(
				currentCampaign,
				`1d20${formatModifier(bonus)}`,
				playerName,
				`${macro.name} · salvación ${ability.toUpperCase()}`
			)
			next = replaceLatestHistoryText(
				next,
				`${playerName} lanzó ${macro.name}: salvación ${ability.toUpperCase()} ${formatModifier(bonus)} = ${next.lastRoll?.total ?? 0}`
			)
			save(next)
		} catch (error) {
			alert(error instanceof Error ? error.message : 'No se pudo resolver la salvación')
		}
	}

	const executeMacro = (macro: RpgMacro) => {
		setCommandPaletteOpen(false)
		const macroType = macro.type ?? 'utility'
		if (macroType === 'utility') {
			roll(macro.expression, macro.name)
			return
		}
		if (macroType === 'save') {
			resolveSavingThrow(macro)
			return
		}
		setTargetFocusMessage('')
		setPendingMacroId(macro.id)
	}

	const createConditionOverlay = (
		target: RpgEnemy | RpgCharacter,
		condition: Omit<RpgCondition, 'id' | 'canvasShapeId'>,
		index: number,
		conditionId: string
	): string | undefined => {
		const token = editor.getShape(target.canvasShapeId as never)
		if (!token) return undefined
		const bounds = editor.getShapePageBounds(token)
		if (!bounds) return undefined
		const width = Math.max(80, Math.min(280, condition.name.length * 9 + 16))
		const id = createShapeId(uniqueId())
		editor.createShape({
			id: id as never,
			type: 'rpg_condition',
			x: bounds.x + (bounds.w - width) / 2,
			y: bounds.y - (index + 1) * 26,
			isLocked: true,
			props: { w: width, h: 24, text: condition.name, color: condition.color },
			meta: { rpgConditionId: conditionId },
		})
		return id
	}

	const resolveMacroAgainstTarget = (
		macroId: string,
		targetType: RpgCombatTargetType,
		targetId: string
	) => {
		const currentCampaign = campaignRef.current
		if (!currentCampaign) return
		const macro = currentCampaign.macros.find((item) => item.id === macroId)
		const target = getCombatTarget(currentCampaign, targetType, targetId)
		if (!macro || !target) return

		try {
			const macroType = macro.type ?? 'utility'
			if (macroType === 'attack') {
				let next = rollCampaignExpression(
					currentCampaign,
					macro.expression,
					playerName,
					`${macro.name} · ataque`
				)
				const attackRoll = next.lastRoll
				const attackTotal = attackRoll?.total ?? 0
				const critical = attackRoll ? isNaturalRoll(attackRoll, 20) : false
				const naturalOne = attackRoll ? isNaturalRoll(attackRoll, 1) : false
				if (naturalOne || (!critical && attackTotal < target.ac)) {
					next = replaceLatestHistoryText(
						next,
						`${playerName} lanzó ${macro.name} contra ${target.name}: falla (${attackTotal} contra CA ${target.ac})`
					)
					next = addCombatFeedback(next, 'miss', target.name)
					save(next)
					setPendingMacroId(null)
					return
				}
				if (!macro.damageExpression) {
					next = replaceLatestHistoryText(
						next,
						`${playerName} lanzó ${macro.name} contra ${target.name}: ${critical ? 'impacto crítico' : 'impacta'} (${attackTotal} contra CA ${target.ac})`
					)
					next = addCombatFeedback(next, critical ? 'critical' : 'hit', target.name)
					save(next)
					setPendingMacroId(null)
					return
				}
				const damageExpression = critical
					? doubleDamageDice(macro.damageExpression)
					: macro.damageExpression
				next = rollCampaignExpression(
					next,
					damageExpression,
					playerName,
					`${macro.name} · ${critical ? 'daño crítico' : 'daño'}`
				)
				const rawDamage = Math.max(0, next.lastRoll?.total ?? 0)
				const hpUpdate = updateTargetHitPoints(next, targetType, targetId, rawDamage)
				if (!hpUpdate) return
				next = addCombatFeedback(
					hpUpdate.campaign,
					hpUpdate.hp === 0 ? 'death' : critical ? 'critical' : 'hit',
					target.name
				)
				next = addHistory(
					next,
					`${playerName} lanzó ${macro.name} contra ${target.name}: ${critical ? 'impacto crítico' : 'impacta'} (${attackTotal} contra CA ${target.ac}) e inflige ${target.hp - hpUpdate.hp} de daño; queda a ${hpUpdate.hp}/${hpUpdate.maxHp} HP`
				)
				save(next)
				setPendingMacroId(null)
				return
			}

			if (macroType === 'damage') {
				let next = rollCampaignExpression(
					currentCampaign,
					macro.expression,
					playerName,
					`${macro.name} · daño`
				)
				const rawDamage = Math.max(0, next.lastRoll?.total ?? 0)
				const hpUpdate = updateTargetHitPoints(next, targetType, targetId, rawDamage)
				if (!hpUpdate) return
				if (hpUpdate.hp === 0) next = addCombatFeedback(hpUpdate.campaign, 'death', target.name)
				else next = hpUpdate.campaign
				next = addHistory(
					next,
					`${playerName} lanzó ${macro.name} contra ${target.name}: inflige ${target.hp - hpUpdate.hp} de daño; queda a ${hpUpdate.hp}/${hpUpdate.maxHp} HP`
				)
				save(next)
				setPendingMacroId(null)
				return
			}

			const ability = macro.saveAbility ?? 'dex'
			const saveBonus = getSavingThrowBonus(target, ability)
			const saveExpression = `1d20${formatModifier(saveBonus)}`
			let next = rollCampaignExpression(
				currentCampaign,
				saveExpression,
				playerName,
				`${macro.name} · salvación ${ability.toUpperCase()}`
			)
			const saveTotal = next.lastRoll?.total ?? 0
			const dc = macro.dc
			if (macroType === 'save') {
				const resultText = dc
					? `${playerName} lanzó ${macro.name} para ${target.name}: obtiene ${saveTotal} en salvación ${ability.toUpperCase()}${saveBonus >= 0 ? ` (+${saveBonus})` : ` (${saveBonus})`}${saveTotal >= dc ? ` y supera la CD ${dc}` : ` y falla la CD ${dc}`}`
					: `${playerName} lanzó ${macro.name} para ${target.name}: obtiene ${saveTotal} en salvación ${ability.toUpperCase()}`
				next = replaceLatestHistoryText(next, resultText)
				save(next)
				setPendingMacroId(null)
				return
			}

			const saveSuccess = macro.saveSuccess ?? 'half_damage'
			const saveSucceeded = saveTotal >= (dc ?? 10)
			if (saveSucceeded && saveSuccess === 'none') {
				next = addHistory(
					next,
					`${playerName} lanzó ${macro.name} contra ${target.name}: supera la CD ${dc ?? 10}; no recibe daño ni condición`
				)
				save(next)
				setPendingMacroId(null)
				return
			}

			const damageExpression = macro.damageExpression ?? macro.expression
			next = rollCampaignExpression(
				next,
				damageExpression,
				playerName,
				`${macro.name} · daño`
			)
			const rolledDamage = Math.max(0, next.lastRoll?.total ?? 0)
			const damage = saveSucceeded && saveSuccess === 'half_damage'
				? Math.ceil(rolledDamage / 2)
				: rolledDamage
			const hpUpdate = updateTargetHitPoints(next, targetType, targetId, damage)
			if (!hpUpdate) return
			next =
				hpUpdate.hp === 0
					? addCombatFeedback(hpUpdate.campaign, 'death', target.name)
					: hpUpdate.campaign
			if (!saveSucceeded && macro.conditionOnFailure) {
				const conditionId = createId('condition')
				const canvasShapeId = createConditionOverlay(
					target,
					macro.conditionOnFailure,
					target.effects?.length ?? 0,
					conditionId
				)
				next = addTargetCondition(next, targetType, targetId, {
					...macro.conditionOnFailure,
					...(canvasShapeId ? { canvasShapeId } : {}),
				}, conditionId)
			}
			const conditionText =
				!saveSucceeded && macro.conditionOnFailure
					? ` y aplica ${macro.conditionOnFailure.name}`
					: ''
			next = addHistory(
				next,
				`${playerName} lanzó ${macro.name} contra ${target.name}: ${saveSucceeded ? 'supera' : 'falla'} la CD ${dc ?? 10}; ${damage} de daño${saveSucceeded && saveSuccess === 'half_damage' ? ' (mitad)' : ''}${conditionText}, queda a ${hpUpdate.hp}/${hpUpdate.maxHp} HP`
			)
			save(next)
			setPendingMacroId(null)
		} catch (error) {
			alert(error instanceof Error ? error.message : 'No se pudo resolver la acción')
		}
	}

	resolveMacroAgainstTargetRef.current = resolveMacroAgainstTarget

	useEffect(() => {
		if (!pendingMacroId) return

		const container = editor.getContainer()
		container.classList.add('rpg-target-selection-mode')
		const handleEditorEvent = (info: TLEventInfo) => {
			if (info.type !== 'pointer' || info.name !== 'pointer_down' || info.button !== 0) return

			const clickedShape =
				info.target === 'shape' || info.target === 'handle'
					? info.shape
					: info.target === 'selection'
						? editor.getSelectedShapes()[0]
						: undefined
			if (!clickedShape) {
				setTargetFocusMessage('Haz clic en un token vinculado a un personaje u objetivo.')
				return
			}

			const shapeIds = new Set<string>([
				clickedShape.id,
				...editor.getShapeAncestors(clickedShape).map((shape) => shape.id),
			])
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
	}, [editor, pendingMacroId])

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
	}, [executeMacro])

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
		if (!selectedShape || selectedShape.type === 'group') {
			setCharacterError('Selecciona la forma del token, no un grupo.')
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
			status: 'Activo',
			conditions: [],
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
	const setEnemyImage = async (enemy: RpgEnemy, file: File) => {
		if (!file.type.startsWith('image/')) {
			setImageError('El archivo debe ser una imagen.')
			return
		}
		if (file.size > 10 * 1024 * 1024) {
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
	}

	useEffect(() => {
		// Limit image paste interception to selected enemy tokens and their grouped overlay shapes.
		const getSelectedEnemy = () => {
			const currentCampaign = campaignRef.current
			if (!currentCampaign) return undefined

			return editor.getSelectedShapes().reduce<RpgEnemy | undefined>((found, shape) => {
				if (found) return found
				const enemyId = shape.meta.rpgEnemyId
				return currentCampaign.enemies.find(
					(enemy) =>
						(typeof enemyId === 'string' && enemy.id === enemyId) ||
						enemy.canvasShapeId === shape.id ||
						enemy.canvasImageShapeId === shape.id
				)
			}, undefined)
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
	}, [editor, onClipboardPasteHandlerChange])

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
					{[4, 6, 8, 12, 20, 100].map((sides) => (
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
				<aside className="RpgHistoryPanel">
					<header className="RpgHistory-header">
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
								.map((item) => (
									<div key={item.id}>
										<time>{item.time}</time>
										<span>{item.text}</span>
									</div>
								))}
						</div>
					)}
				</aside>
			)}
		</>
	)
}
