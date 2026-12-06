import { useCallback, useEffect, useRef, useState } from 'react'
import type { BoardApi } from './boardApi'
import { uploadBoardAsset } from './boardAssets'
import { CollapsibleSection } from './CollapsibleSection'
import { RpgCharacterSection } from './RpgCharacterSection'
import { RpgEnemySection } from './RpgEnemySection'
import { RpgMacroSection } from './RpgMacroSection'
import type { RpgMacroEditorState } from './RpgMacroSection'
import { RpgPanelOverlays } from './RpgPanelOverlays'
import {
	addCombatFeedback,
	addHistory,
	addTargetCondition,
	doubleDamageDice,
	formatModifier,
	getCombatTarget,
	getSavingThrowBonus,
	isNaturalRoll,
	replaceLatestHistoryText,
	rollAttackOutsideCombat,
	RpgCombatTargetType,
	updateTargetHitPoints,
} from './rpgCombat'
import {
	createBoardId,
	type BoardItem,
	type BoardRectangleItem,
	type BoardTextItem,
} from '../shared/boardData'
import {
	createId,
	createInitialRpgCampaign,
	RPG_ABILITIES,
	rollCampaignExpression,
	type RpgAbility,
	type RpgCampaignRecord,
	type RpgCharacter,
	type RpgCondition,
	type RpgEnemy,
	type RpgMacro,
	type RpgMacroType,
	type RpgRoll,
	type RpgSpellSaveSuccess,
} from '../shared/rpgData'
import { getRpgModifierAction, getRpgSheetAction } from './rpgSheetActions'
import './styles/rpg-panel.css'
import './styles/rpg-characters-enemies.css'
import './styles/rpg-overlays.css'
import './styles/rpg-targets.css'

interface KonvaRpgPanelProps {
	boardApi: BoardApi | null
	campaign: RpgCampaignRecord | null
	connectionStatus: 'connecting' | 'connected' | 'reconnecting'
	roomId: string
	updateCampaign: (campaign: RpgCampaignRecord) => void
}

const initialAbilityScores: Record<RpgAbility, number> = {
	str: 10,
	dex: 10,
	con: 10,
	int: 10,
	wis: 10,
	cha: 10,
}

const initialSavingThrows: Record<RpgAbility, string> = {
	str: '',
	dex: '',
	con: '',
	int: '',
	wis: '',
	cha: '',
}

export function KonvaRpgPanel({
	boardApi,
	campaign,
	connectionStatus,
	roomId,
	updateCampaign,
}: KonvaRpgPanelProps) {
	const [panelOpen, setPanelOpen] = useState(true)
	const [playerName, setPlayerName] = useState(
		() => localStorage.getItem('rpg-player-name') || 'Jugador'
	)
	const [diceExpression, setDiceExpression] = useState('1d20')
	const [diceResult, setDiceResult] = useState<RpgRoll | null>(null)
	const [participant, setParticipant] = useState('')
	const [enemyName, setEnemyName] = useState('')
	const [enemyHp, setEnemyHp] = useState('')
	const [enemyAc, setEnemyAc] = useState('')
	const [imageBusy, setImageBusy] = useState<string | null>(null)
	const [imageError, setImageError] = useState<string | null>(null)
	const [characterName, setCharacterName] = useState('')
	const [characterHp, setCharacterHp] = useState(10)
	const [characterAc, setCharacterAc] = useState(10)
	const [characterScores, setCharacterScores] =
		useState<Record<RpgAbility, number>>(initialAbilityScores)
	const [characterSaves, setCharacterSaves] =
		useState<Record<RpgAbility, string>>(initialSavingThrows)
	const [characterError, setCharacterError] = useState<string | null>(null)
	const [macroName, setMacroName] = useState('')
	const [editingMacroId, setEditingMacroId] = useState<string | null>(null)
	const [macroExpression, setMacroExpression] = useState('1d20')
	const [macroType, setMacroType] = useState<RpgMacroType>('utility')
	const [macroDamageExpression, setMacroDamageExpression] = useState('1d8')
	const [macroDc, setMacroDc] = useState(13)
	const [macroSaveAbility, setMacroSaveAbility] = useState<RpgAbility>('dex')
	const [macroSaveSuccess, setMacroSaveSuccess] =
		useState<RpgSpellSaveSuccess>('half_damage')
	const [macroConditionName, setMacroConditionName] = useState('')
	const [macroConditionColor, setMacroConditionColor] = useState('#d97706')
	const [commandPaletteOpen, setCommandPaletteOpen] = useState(false)
	const [commandSearch, setCommandSearch] = useState('')
	const [pendingMacroId, setPendingMacroId] = useState<string | null>(null)
	const [targetFocusMessage, setTargetFocusMessage] = useState('')
	const [actionError, setActionError] = useState<string | null>(null)
	const [historyOpen, setHistoryOpen] = useState(true)
	const campaignRef = useRef(campaign)
	const playerNameRef = useRef(playerName)
	const pendingMacroIdRef = useRef(pendingMacroId)
	const lastShownRollId = useRef<string | null>(null)
	const selectedTargetRef = useRef<() => { type: RpgCombatTargetType; id: string } | undefined>(
		() => undefined
	)
	const resolveMacroAgainstTargetRef = useRef<
		(macroId: string, targetType: RpgCombatTargetType, targetId: string) => void
	>(() => {})
	campaignRef.current = campaign
	playerNameRef.current = playerName
	pendingMacroIdRef.current = pendingMacroId

	useEffect(() => {
		try {
			localStorage.setItem('rpg-player-name', playerName)
		} catch (error) {
			console.error('No se pudo guardar el nombre del jugador:', error)
		}
	}, [playerName])

	useEffect(() => {
		if (!campaign?.lastRoll || campaign.lastRoll.id === lastShownRollId.current) return
		lastShownRollId.current = campaign.lastRoll.id
		setDiceResult(campaign.lastRoll)
	}, [campaign?.lastRoll])

	useEffect(() => {
		if (!diceResult) return
		const timeout = window.setTimeout(() => setDiceResult(null), 4500)
		return () => window.clearTimeout(timeout)
	}, [diceResult])

	const save = useCallback(
		(next: RpgCampaignRecord) => {
			updateCampaign(next)
			campaignRef.current = next
			setActionError(null)
		},
		[updateCampaign]
	)

	const roll = useCallback(
		(expression: string, label?: string) => {
			const current = campaignRef.current
			if (!current) return
			try {
				const next = rollCampaignExpression(
					current,
					expression,
					playerName.trim() || 'Jugador',
					label,
					true
				)
				save(next)
				if (next.lastRoll) {
					lastShownRollId.current = next.lastRoll.id
					setDiceResult(next.lastRoll)
				}
			} catch (error) {
				setActionError(error instanceof Error ? error.message : 'No se pudo lanzar el dado.')
			}
		},
		[playerName, save]
	)

	function addParticipant() {
		const current = campaignRef.current
		if (!current || !participant.trim()) return
		save({ ...current, initiative: [...current.initiative, participant.trim()] })
		setParticipant('')
	}

	function addEnemy() {
		if (!boardApi) return
		const current = campaignRef.current
		if (!current || !enemyName.trim()) return
		const center = boardApi.getViewportCenter()
		const id = createId('enemy')
		const tokenId = createBoardId('item')
		const width = 200
		const height = 120
		const x = center.x - width / 2
		const y = center.y - height / 2
		const hp = Math.max(0, Number(enemyHp) || 0)
		const enemy: RpgEnemy = {
			id,
			canvasShapeId: tokenId,
			name: enemyName.trim(),
			hp,
			maxHp: hp,
			ac: Math.max(0, Number(enemyAc) || 0),
		}
		const token: BoardRectangleItem = {
			id: tokenId,
			pageId: boardApi.getActivePageId(),
			type: 'rectangle',
			x,
			y,
			rotation: 0,
			scaleX: 1,
			scaleY: 1,
			zIndex: nextZIndex(boardApi),
			isLocked: false,
			width,
			height,
			fill: '#f97316',
			stroke: '#c2410c',
			strokeWidth: 2,
		}
		const overlays = createEnemyOverlays(enemy, token, boardApi)
		boardApi.addItems([token, ...overlays.items])
		save({ ...current, enemies: [...current.enemies, { ...enemy, ...overlays.ids }] })
		setEnemyName('')
	}

	function addCharacter() {
		const current = campaignRef.current
		const selected = boardApi?.getSelectedItem()
		if (!current || !boardApi) return
		if (!selected || !characterName.trim()) {
			setCharacterError('Selecciona un token de la pizarra antes de vincular el personaje.')
			return
		}
		const hp = Math.max(1, Number(characterHp) || 1)
		const savingThrows: Partial<Record<RpgAbility, number>> = {}
		for (const { value } of RPG_ABILITIES) {
			const rawBonus = characterSaves[value].trim()
			if (rawBonus) {
				if (!/^[+-]?\d+$/.test(rawBonus) || !Number.isSafeInteger(Number(rawBonus))) {
					setCharacterError(`El bonificador de salvación ${value.toUpperCase()} no es válido.`)
					return
				}
				savingThrows[value] = Number(rawBonus)
			}
		}
		const character: RpgCharacter = {
			id: createId('character'),
			name: characterName.trim(),
			playerName: playerName.trim() || 'Jugador',
			canvasShapeId: selected.id,
			hp,
			maxHp: hp,
			ac: Math.max(0, Number(characterAc) || 0),
			abilityScores: characterScores,
			savingThrows,
			effects: [],
		}
		const characters = current.characters ?? []
		const existing = characters.find(
			(item) =>
				item.canvasShapeId === selected.id ||
				item.playerName.trim().toLocaleLowerCase() ===
					character.playerName.trim().toLocaleLowerCase()
		)
		save({
			...current,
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

	function changeHitPoints(type: RpgCombatTargetType, id: string, amount: number) {
		const current = campaignRef.current
		const target = getCombatTarget(current ?? createInitialRpgCampaign(), type, id)
		if (!current || !target) return
		const hp = Math.max(0, Math.min(target.maxHp, target.hp + amount))
		const next =
			type === 'enemy'
				? {
						...current,
						enemies: current.enemies.map((item) => (item.id === id ? { ...item, hp } : item)),
					}
				: {
						...current,
						characters: (current.characters ?? []).map((item) =>
							item.id === id ? { ...item, hp } : item
						),
					}
		save(
			addHistory(
				next,
				amount < 0
					? `${target.name} recibió ${Math.abs(amount)} de daño; queda a ${hp}/${target.maxHp} HP`
					: `${target.name} recuperó ${amount} HP; queda a ${hp}/${target.maxHp} HP`
			)
		)
	}

	function changeSavingThrow(enemyId: string, ability: RpgAbility, bonus: number | undefined) {
		const current = campaignRef.current
		if (!current) return
		save({
			...current,
			enemies: current.enemies.map((enemy) => {
				if (enemy.id !== enemyId) return enemy
				const savingThrows = { ...enemy.savingThrows }
				if (bonus === undefined) delete savingThrows[ability]
				else savingThrows[ability] = bonus
				return { ...enemy, savingThrows }
			}),
		})
	}

	function removeCondition(type: RpgCombatTargetType, targetId: string, condition: RpgCondition) {
		const current = campaignRef.current
		if (!current) return
		if (condition.canvasShapeId && boardApi?.getItem(condition.canvasShapeId)) {
			boardApi.deleteItem(condition.canvasShapeId)
		}
		if (type === 'enemy') {
			save({
				...current,
				enemies: current.enemies.map((enemy) =>
					enemy.id === targetId
						? { ...enemy, effects: (enemy.effects ?? []).filter((item) => item.id !== condition.id) }
						: enemy
				),
			})
		} else {
			save({
				...current,
				characters: (current.characters ?? []).map((character) =>
					character.id === targetId
						? {
								...character,
								effects: (character.effects ?? []).filter((item) => item.id !== condition.id),
							}
						: character
				),
			})
		}
	}

	function removeEnemy(enemy: RpgEnemy) {
		const current = campaignRef.current
		if (!current) return
		for (const id of getEnemyItemIds(enemy)) {
			if (id && boardApi?.getItem(id)) boardApi.deleteItem(id)
		}
		save({ ...current, enemies: current.enemies.filter((item) => item.id !== enemy.id) })
	}

	function removeCharacter(characterId: string) {
		const current = campaignRef.current
		if (!current) return
		const character = current.characters?.find((item) => item.id === characterId)
		if (!character) return
		for (const effect of character.effects ?? []) {
			if (effect.canvasShapeId && boardApi?.getItem(effect.canvasShapeId)) {
				boardApi.deleteItem(effect.canvasShapeId)
			}
		}
		save({
			...current,
			characters: (current.characters ?? []).filter((item) => item.id !== characterId),
		})
	}

	const setEnemyImage = useCallback(async (enemy: RpgEnemy, file: File) => {
		if (!boardApi) return
		if (!file.type.startsWith('image/')) {
			setImageError('El archivo debe ser una imagen.')
			return
		}
		setImageBusy(enemy.id)
		setImageError(null)
		try {
			const src = await uploadBoardAsset(file)
			const current = campaignRef.current
			const latestEnemy = current?.enemies.find((item) => item.id === enemy.id)
			if (!current || !latestEnemy) return
			const token = latestEnemy.canvasShapeId ? boardApi.getItem(latestEnemy.canvasShapeId) : undefined
			if (!token) throw new Error('No se encontró la ficha del enemigo en la pizarra.')
			const width = getItemWidth(token)
			const height = getItemHeight(token)
			const imageId = token.id
			const imageItem: BoardItem = {
				id: imageId,
				pageId: token.pageId,
				type: 'image',
				x: token.x,
				y: token.y,
				rotation: token.rotation,
				scaleX: token.scaleX,
				scaleY: token.scaleY,
				zIndex: token.zIndex,
				// An enemy image replaces the movable token, so it must remain draggable.
				isLocked: false,
				src,
				width,
				height,
				altText: latestEnemy.name,
			}
			if (
				latestEnemy.canvasImageShapeId &&
				latestEnemy.canvasImageShapeId !== token.id &&
				boardApi.getItem(latestEnemy.canvasImageShapeId)
			) {
				boardApi.deleteItem(latestEnemy.canvasImageShapeId)
			}
			boardApi.updateItem(token.id, () => imageItem)
			save({
				...current,
				enemies: current.enemies.map((item) =>
					item.id === enemy.id ? { ...item, imageSrc: src, canvasImageShapeId: undefined } : item
				),
			})
		} catch (error) {
			setImageError(error instanceof Error ? error.message : 'No se pudo subir la imagen.')
		} finally {
			setImageBusy(null)
		}
	}, [boardApi, save])

	useEffect(() => {
		if (!boardApi) return
		const handlePaste = (event: ClipboardEvent) => {
			if (
				event.target instanceof HTMLElement &&
				event.target.closest('input, textarea, select, [contenteditable="true"]')
			) {
				return
			}
			const target = selectedTargetRef.current()
			if (!target || target.type !== 'enemy') return
			const file = Array.from(event.clipboardData?.items ?? [])
				.map((item) => item.getAsFile())
				.find((item): item is File => item?.type.startsWith('image/') ?? false)
			const enemy = campaignRef.current?.enemies.find((item) => item.id === target.id)
			if (!file || !enemy) return
			event.preventDefault()
			event.stopImmediatePropagation()
			void setEnemyImage(enemy, file)
		}
		window.addEventListener('paste', handlePaste, true)
		return () => window.removeEventListener('paste', handlePaste, true)
	}, [boardApi, setEnemyImage])

	function editMacro(macro: RpgMacro) {
		setEditingMacroId(macro.id)
		setMacroName(macro.name)
		setMacroExpression(macro.expression)
		setMacroType(macro.type ?? 'utility')
		setMacroDamageExpression(macro.damageExpression ?? '1d8')
		setMacroDc(macro.dc ?? 13)
		setMacroSaveAbility(macro.saveAbility ?? 'dex')
		setMacroSaveSuccess(macro.saveSuccess ?? 'half_damage')
		setMacroConditionName(macro.conditionOnFailure?.name ?? '')
		setMacroConditionColor('#d97706')
	}

	function resetMacroEditor() {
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

	function saveMacro() {
		const current = campaignRef.current
		if (!current || !macroName.trim()) return
		const existing = current.macros.find((item) => item.id === editingMacroId)
		if (editingMacroId && !existing) {
			resetMacroEditor()
			setActionError('La macro ya no existe; se ha cancelado la edición.')
			return
		}
		const macro: RpgMacro = {
			id: existing?.id ?? createId('macro'),
			name: macroName.trim(),
			expression:
				macroType === 'save'
					? '1d20'
					: macroType === 'spell'
						? macroDamageExpression.trim()
						: macroExpression.trim(),
			type: macroType,
			...(existing?.favoriteOrder === undefined ? {} : { favoriteOrder: existing.favoriteOrder }),
			...(macroType === 'attack' || macroType === 'spell'
				? { damageExpression: macroDamageExpression.trim() }
				: {}),
			...(macroType === 'save' || macroType === 'spell' ? { saveAbility: macroSaveAbility } : {}),
			...(macroType === 'spell'
				? {
						dc: macroDc,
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
			...current,
			macros: existing
				? current.macros.map((item) => (item.id === existing.id ? macro : item))
				: [...current.macros, macro],
		})
		resetMacroEditor()
	}

	function targetForItemId(itemId: string | undefined) {
		const current = campaignRef.current
		if (!current || !itemId) return undefined
		const enemy = current.enemies.find(
			(item) =>
				[
					item.canvasShapeId,
					item.canvasImageShapeId,
					item.canvasGroupId,
					item.canvasNameShapeId,
					item.canvasAcImageShapeId,
					item.canvasAcValueShapeId,
					item.canvasHpTextShapeId,
					item.canvasHpBarBackgroundShapeId,
					item.canvasHpBarFillShapeId,
				].includes(itemId)
		)
		if (enemy) return { type: 'enemy' as const, id: enemy.id }
		const character = current.characters?.find((item) => item.canvasShapeId === itemId)
		return character ? { type: 'character' as const, id: character.id } : undefined
	}

	function selectedTarget() {
		return targetForItemId(boardApi?.getSelectedItem()?.id)
	}

	selectedTargetRef.current = selectedTarget

	function resolveSavingThrow(macro: RpgMacro) {
		const current = campaignRef.current
		if (!current) return
		const character = current.characters?.find(
			(item) =>
				item.playerName.trim().toLocaleLowerCase() ===
				(playerName.trim() || 'Jugador').toLocaleLowerCase()
		)
		if (!character) {
			setActionError('Vincula tu personaje a un token para usar macros de salvación.')
			return
		}
		const ability = macro.saveAbility ?? 'dex'
		const bonus = getSavingThrowBonus(character, ability)
		try {
			let next = rollCampaignExpression(
				current,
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
			setActionError(error instanceof Error ? error.message : 'No se pudo resolver la salvación.')
		}
	}

	function resolveMacroAgainstTarget(
		macroId: string,
		targetType: RpgCombatTargetType,
		targetId: string
	) {
		const current = campaignRef.current
		if (!current) return
		const macro = current.macros.find((item) => item.id === macroId)
		const target = getCombatTarget(current, targetType, targetId)
		if (!macro || !target) return
		try {
			const macroType = macro.type ?? 'utility'
			if (macroType === 'attack') {
				let next = rollCampaignExpression(current, macro.expression, playerName, `${macro.name} · ataque`)
				const attackRoll = next.lastRoll
				if (!attackRoll) return
				const critical = isNaturalRoll(attackRoll, 20)
				const hit = critical || attackRoll.total >= target.ac
				if (hit && macro.damageExpression) {
					const damageExpression = critical
						? doubleDamageDice(macro.damageExpression)
						: macro.damageExpression
					next = rollCampaignExpression(next, damageExpression, playerName, `${macro.name} · daño`)
					const damage = next.lastRoll?.total ?? 0
					const hpUpdate = updateTargetHitPoints(next, targetType, targetId, damage)
					if (hpUpdate) next = hpUpdate.campaign
					next = addHistory(
						next,
						`${macro.name}: ${target.name} ${critical ? 'recibió' : 'recibió'} ${damage} de daño`
					)
				}
				next = addCombatFeedback(next, critical ? 'critical' : hit ? 'hit' : 'miss', target.name)
				save(next)
				return
			}
			if (macroType === 'spell') {
				const ability = macro.saveAbility ?? 'dex'
				const bonus = getSavingThrowBonus(target, ability)
				let next = rollCampaignExpression(
					current,
					`1d20${formatModifier(bonus)}`,
					playerName,
					`${macro.name} · salvación ${ability.toUpperCase()}`
				)
				const succeeded = (next.lastRoll?.total ?? 0) >= (macro.dc ?? 13)
				if (!succeeded || macro.saveSuccess === 'half_damage') {
					next = rollCampaignExpression(
						next,
						macro.expression,
						playerName,
						`${macro.name} · daño`
					)
					const rolledDamage = next.lastRoll?.total ?? 0
					const damage = succeeded ? Math.floor(rolledDamage / 2) : rolledDamage
					const hpUpdate = updateTargetHitPoints(next, targetType, targetId, damage)
					if (hpUpdate) next = hpUpdate.campaign
					next = addHistory(
						next,
						`${macro.name}: ${target.name} ${succeeded ? 'superó la salvación y recibió' : 'falló la salvación y recibió'} ${damage} de daño`
					)
				}
				if (!succeeded && macro.conditionOnFailure) {
					next = addTargetCondition(next, targetType, targetId, macro.conditionOnFailure)
				}
				save(next)
				return
			}
			if (macroType === 'damage') {
				let next = rollCampaignExpression(current, macro.expression, playerName, macro.name)
				const damage = next.lastRoll?.total ?? 0
				const hpUpdate = updateTargetHitPoints(next, targetType, targetId, damage)
				if (hpUpdate) next = hpUpdate.campaign
				save(addHistory(next, `${target.name} recibió ${damage} de daño`))
				return
			}
			roll(macro.expression, macro.name)
		} catch (error) {
			setActionError(error instanceof Error ? error.message : 'No se pudo resolver la acción.')
		}
	}

	resolveMacroAgainstTargetRef.current = resolveMacroAgainstTarget

	function executeMacro(macro: RpgMacro) {
		setCommandPaletteOpen(false)
		const type = macro.type ?? 'utility'
		if (type === 'utility') {
			roll(macro.expression, macro.name)
			return
		}
		if (type === 'save') {
			resolveSavingThrow(macro)
			return
		}
		const target = selectedTarget()
		if (target) {
			resolveMacroAgainstTarget(macro.id, target.type, target.id)
			return
		}
		if (type === 'attack') {
			const current = campaignRef.current
			if (current) {
				try {
					save(rollAttackOutsideCombat(current, macro, playerName))
				} catch (error) {
					setActionError(error instanceof Error ? error.message : 'No se pudo resolver el ataque.')
				}
			}
			return
		}
		setTargetFocusMessage('')
		setPendingMacroId(macro.id)
		boardApi?.selectItem(null)
	}

	useEffect(() => {
		if (!boardApi) return
		return boardApi.subscribe(() => {
			const macroId = pendingMacroIdRef.current
			if (!macroId) return
			const target = selectedTargetRef.current()
			if (!target) {
				if (boardApi.getSelectedItem()) {
					setTargetFocusMessage('Ese elemento no está vinculado a un objetivo RPG.')
				}
				return
			}
			setPendingMacroId(null)
			resolveMacroAgainstTargetRef.current(macroId, target.type, target.id)
		})
	}, [boardApi])

	useEffect(() => {
		if (!boardApi) return
		const synchronizeOverlays = () => {
			const current = campaignRef.current
			if (!current) return
			for (const enemy of current.enemies) {
				const token = enemy.canvasShapeId ? boardApi.getItem(enemy.canvasShapeId) : undefined
				if (!token) continue
				const width = getItemWidth(token)
				const height = getItemHeight(token)
				const hpRatio =
					enemy.maxHp > 0 ? Math.max(0, Math.min(1, enemy.hp / enemy.maxHp)) : 0
				updateOverlayPosition(boardApi, enemy.canvasNameShapeId, token.x, token.y + height + 3, width)
				updateOverlayPosition(boardApi, enemy.canvasAcValueShapeId, token.x + width - 58, token.y + 5)
				updateOverlayText(boardApi, enemy.canvasNameShapeId, enemy.name)
				updateOverlayText(boardApi, enemy.canvasAcValueShapeId, `CA ${enemy.ac}`)
				updateOverlayPosition(
					boardApi,
					enemy.canvasHpTextShapeId,
					token.x + 8,
					token.y + height - 31,
					width - 16
				)
				updateOverlayText(
					boardApi,
					enemy.canvasHpTextShapeId,
					enemy.hp === 0 ? '☠ Derrotado' : `${enemy.hp}/${enemy.maxHp} HP`
				)
				updateOverlayPosition(
					boardApi,
					enemy.canvasHpBarBackgroundShapeId,
					token.x + 8,
					token.y + height - 7,
					width - 16
				)
				updateOverlayPosition(
					boardApi,
					enemy.canvasHpBarFillShapeId,
					token.x + 8,
					token.y + height - 7,
					Math.max(0.1, (width - 16) * hpRatio)
				)
				updateOverlayFill(boardApi, enemy.canvasHpBarFillShapeId, getHpColor(hpRatio))
				if (enemy.canvasImageShapeId) {
					updateOverlayPosition(boardApi, enemy.canvasImageShapeId, token.x, token.y, width, height)
				}
				for (const [index, condition] of (enemy.effects ?? []).entries()) {
					updateOverlayPosition(
						boardApi,
						condition.canvasShapeId,
						token.x,
						token.y - (index + 1) * 28
					)
				}
			}
			for (const character of current.characters ?? []) {
				const token = boardApi.getItem(character.canvasShapeId)
				if (!token) continue
				for (const [index, condition] of (character.effects ?? []).entries()) {
					updateOverlayPosition(
						boardApi,
						condition.canvasShapeId,
						token.x,
						token.y - (index + 1) * 28
					)
				}
			}
		}
		synchronizeOverlays()
		return boardApi.subscribe(synchronizeOverlays)
	}, [boardApi, campaign])

	useEffect(() => {
		const handleKeyDown = (event: KeyboardEvent) => {
			const editing =
				event.target instanceof HTMLElement &&
				event.target.closest('input, textarea, select, [contenteditable="true"]')
			if (editing) return
			if ((event.ctrlKey || event.metaKey) && event.code === 'Space') {
				event.preventDefault()
				setCommandPaletteOpen(true)
				return
			}
			if (event.key === 'Escape') {
				setPendingMacroId(null)
				setCommandPaletteOpen(false)
			}
		}
		const handleBoardRoll = (event: Event) => {
			const detail = (
				event as CustomEvent<{
					expression?: unknown
					label?: unknown
					text?: unknown
					itemId?: unknown
				}>
			).detail
			const label = typeof detail?.label === 'string' ? detail.label : undefined
			if (typeof detail?.expression === 'string' && detail.expression.trim()) {
				roll(detail.expression, label)
				return
			}
			if (typeof detail?.text !== 'string') return

			const current = campaignRef.current
			const action =
				getRpgModifierAction(detail.text) ??
				(current ? getRpgSheetAction(detail.text, current.macros) : undefined)
			if (action?.type === 'roll') {
				roll(action.expression, action.label)
				return
			}
			if (action?.type === 'attack') {
				const target =
					targetForItemId(typeof detail.itemId === 'string' ? detail.itemId : undefined) ??
					selectedTargetRef.current()
				if (target) {
					resolveMacroAgainstTargetRef.current(action.macro.id, target.type, target.id)
				} else if (current) {
					try {
						save(rollAttackOutsideCombat(current, action.macro, playerNameRef.current))
					} catch (error) {
						setActionError(error instanceof Error ? error.message : 'No se pudo resolver el ataque.')
					}
				}
				return
			}
			if (/^(?:\d+)?d\d+(?:\s*[+-]\s*(?:(?:\d+)?d\d+|\d+))*$/i.test(detail.text.trim())) {
				roll(detail.text, label)
			}
		}
		window.addEventListener('keydown', handleKeyDown)
		window.addEventListener('rpg:roll-expression', handleBoardRoll)
		return () => {
			window.removeEventListener('keydown', handleKeyDown)
			window.removeEventListener('rpg:roll-expression', handleBoardRoll)
		}
	}, [roll, save])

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
	const macros = campaign?.macros ?? []
	const pendingMacro = macros.find((macro) => macro.id === pendingMacroId)
	const saveMacroType = (id: string, type: RpgMacroType) => {
		const current = campaignRef.current
		if (!current) return
		save({
			...current,
			macros: current.macros.map((macro) => (macro.id === id ? { ...macro, type } : macro)),
		})
	}
	const toggleMacroFavorite = (id: string) => {
		const current = campaignRef.current
		const macro = current?.macros.find((item) => item.id === id)
		if (!current || !macro) return
		if (typeof macro.favoriteOrder === 'number') {
			save({
				...current,
				macros: current.macros.map((item) =>
					item.id === id ? { ...item, favoriteOrder: undefined } : item
				),
			})
			return
		}
		const favoriteOrder =
			current.macros.reduce(
				(maximum, item) => Math.max(maximum, item.favoriteOrder ?? -1),
				-1
			) + 1
		save({
			...current,
			macros: current.macros.map((item) =>
				item.id === id ? { ...item, favoriteOrder } : item
			),
		})
	}
	const removeMacro = (id: string) => {
		const current = campaignRef.current
		if (!current) return
		save({ ...current, macros: current.macros.filter((macro) => macro.id !== id) })
		if (editingMacroId === id) resetMacroEditor()
	}

	if (!campaign) {
		return <div className="RpgPanel-loading" role="status">Cargando campaña RPG…</div>
	}

	return (
		<>
			<RpgPanelOverlays
				commandPaletteOpen={commandPaletteOpen}
				commandSearch={commandSearch}
				macros={macros}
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
							<span>{roomId} · {connectionStatus}</span>
						</div>
						<button onClick={() => setPanelOpen(false)} aria-label="Minimizar interfaz RPG">
							−
						</button>
					</header>
					<CollapsibleSection title="Jugador">
						<label>
							Jugador
							<input
								value={playerName}
								onChange={(event) => setPlayerName(event.target.value)}
								aria-label="Nombre del jugador"
							/>
						</label>
					</CollapsibleSection>
					<CollapsibleSection title="Dados">
						<div className="RpgRow">
							<input
								value={diceExpression}
								onChange={(event) => setDiceExpression(event.target.value)}
								aria-label="Expresión de dados"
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
					<RpgMacroSection
						macros={macros}
						editor={macroEditor}
						onExecute={executeMacro}
						onUpdateType={saveMacroType}
						onToggleFavorite={toggleMacroFavorite}
						onEdit={editMacro}
						onRemove={removeMacro}
						onSubmit={saveMacro}
						onCancel={resetMacroEditor}
					/>
					<CollapsibleSection title="Iniciativa">
						<div className="RpgRow">
							<input
								value={participant}
								onChange={(event) => setParticipant(event.target.value)}
								aria-label="Nombre de iniciativa"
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
												initiative: campaign.initiative.filter(
													(_, itemIndex) => itemIndex !== index
												),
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
										currentTurn: campaign.initiative.length
											? (campaign.currentTurn - 1 + campaign.initiative.length) %
												campaign.initiative.length
											: 0,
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
										currentTurn: campaign.initiative.length
											? (campaign.currentTurn + 1) % campaign.initiative.length
											: 0,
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
							setCharacterScores((current) => ({ ...current, [ability]: value }))
						}
						savingThrows={characterSaves}
						onSavingThrowChange={(ability, value) =>
							setCharacterSaves((current) => ({ ...current, [ability]: value }))
						}
						error={characterError}
						onAdd={addCharacter}
						onChangeHp={(id, amount) => changeHitPoints('character', id, amount)}
						onRemoveCondition={(id, condition) =>
							removeCondition('character', id, condition)
						}
						onRemove={removeCharacter}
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
						onChangeHp={(id, amount) => changeHitPoints('enemy', id, amount)}
						onChangeSavingThrow={changeSavingThrow}
						onRemoveCondition={(id, condition) => removeCondition('enemy', id, condition)}
						onRemove={removeEnemy}
					/>
					<CollapsibleSection title="Historial de tiradas">
						<button
							onClick={() => setHistoryOpen((open) => !open)}
							aria-expanded={historyOpen}
						>
							{historyOpen ? 'Ocultar historial' : 'Mostrar historial'}
						</button>
						{historyOpen && (
							<ol className="KonvaRpgHistory">
								{campaign.history.map((action) => (
									<li key={action.id}>
										<time>{action.time}</time>
										<span>{action.text}</span>
										{action.repeatable && action.expression && (
											<button
												onClick={() =>
													action.expression && roll(action.expression, action.label)
												}
												aria-label={`Repetir ${action.label || action.expression}`}
											>
												↻
											</button>
										)}
									</li>
								))}
							</ol>
						)}
					</CollapsibleSection>
					{actionError && <p className="RpgError" role="alert">{actionError}</p>}
					<button onClick={() => setCommandPaletteOpen(true)}>Buscar macro…</button>
				</aside>
			) : (
				<button className="RpgReopen" onClick={() => setPanelOpen(true)}>
					🎲 RPG
				</button>
			)}
		</>
	)
}

function createEnemyOverlays(
	enemy: RpgEnemy,
	token: BoardRectangleItem,
	boardApi: BoardApi
): { ids: Partial<Pick<RpgEnemy, 'canvasNameShapeId' | 'canvasAcValueShapeId' | 'canvasHpTextShapeId' | 'canvasHpBarBackgroundShapeId' | 'canvasHpBarFillShapeId'>>; items: BoardItem[] } {
	const pageId = boardApi.getActivePageId()
	const width = token.width
	const height = token.height
	const hpRatio = enemy.maxHp > 0 ? Math.max(0, Math.min(1, enemy.hp / enemy.maxHp)) : 0
	const name = makeTextItem(
		createBoardId('item'),
		pageId,
		token.x,
		token.y + height + 3,
		enemy.name,
		'#172033',
		width
	)
	const ac = makeTextItem(
		createBoardId('item'),
		pageId,
		token.x + width - 58,
		token.y + 5,
		`CA ${enemy.ac}`,
		'#172033',
		54
	)
	const hpText = makeTextItem(
		createBoardId('item'),
		pageId,
		token.x + 8,
		token.y + height - 31,
		`${enemy.hp}/${enemy.maxHp} HP`,
		'#ffffff',
		width - 16
	)
	const barBackgroundId = createBoardId('item')
	const barFillId = createBoardId('item')
	const barBackground = createRectangleItem(
		barBackgroundId,
		pageId,
		token.x + 8,
		token.y + height - 7,
		width - 16,
		4,
		'#334155'
	)
	const barFill = createRectangleItem(
		barFillId,
		pageId,
		token.x + 8,
		token.y + height - 7,
		Math.max(0.1, (width - 16) * hpRatio),
		4,
		getHpColor(hpRatio)
	)
	return {
		ids: {
			canvasNameShapeId: name.id,
			canvasAcValueShapeId: ac.id,
			canvasHpTextShapeId: hpText.id,
			canvasHpBarBackgroundShapeId: barBackgroundId,
			canvasHpBarFillShapeId: barFillId,
		},
		items: [name, ac, hpText, barBackground, barFill],
	}
}

function createRectangleItem(
	id: string,
	pageId: string,
	x: number,
	y: number,
	width: number,
	height: number,
	fill: string
): BoardRectangleItem {
	return {
		id,
		pageId,
		type: 'rectangle',
		x,
		y,
		rotation: 0,
		scaleX: 1,
		scaleY: 1,
		zIndex: Number.MAX_SAFE_INTEGER,
		isLocked: true,
		width,
		height,
		fill,
		stroke: fill,
		strokeWidth: 0,
	}
}

function makeTextItem(
	id: string,
	pageId: string,
	x: number,
	y: number,
	text: string,
	fill: string,
	width = 180
): BoardTextItem {
	return {
		id,
		pageId,
		type: 'text',
		x,
		y,
		rotation: 0,
		scaleX: 1,
		scaleY: 1,
		zIndex: Number.MAX_SAFE_INTEGER,
		isLocked: true,
		text,
		fontSize: 14,
		fontFamily: 'sans-serif',
		fill,
		align: 'center',
		width,
	}
}

function nextZIndex(boardApi: BoardApi): number {
	return (
		Math.max(
			-1,
			...boardApi
				.getDocument()
				.items.filter((item) => item.pageId === boardApi.getActivePageId())
				.map((item) => item.zIndex)
		) + 1
	)
}

function getItemWidth(item: BoardItem): number {
	switch (item.type) {
		case 'rectangle':
		case 'ellipse':
		case 'image':
		case 'video':
		case 'bookmark':
			return item.width
		case 'text':
			return item.width ?? 180
		case 'line':
			return Math.max(1, ...item.points.filter((_, index) => index % 2 === 0))
	}
}

function getItemHeight(item: BoardItem): number {
	switch (item.type) {
		case 'rectangle':
		case 'ellipse':
		case 'image':
		case 'video':
		case 'bookmark':
			return item.height
		case 'text':
			return item.fontSize * 1.5
		case 'line':
			return Math.max(1, ...item.points.filter((_, index) => index % 2 === 1))
	}
}

function updateOverlayPosition(
	boardApi: BoardApi,
	itemId: string | undefined,
	x: number,
	y: number,
	width?: number,
	height?: number
) {
	if (!itemId) return
	const item = boardApi.getItem(itemId)
	if (!item) return
	const nextWidth = width ?? getItemWidth(item)
	const nextHeight = height ?? getItemHeight(item)
	if (
		Math.abs(item.x - x) < 0.5 &&
		Math.abs(item.y - y) < 0.5 &&
		Math.abs(getItemWidth(item) - nextWidth) < 0.5 &&
		Math.abs(getItemHeight(item) - nextHeight) < 0.5
	) {
		return
	}
	const updateItem = boardApi.isDragging() ? boardApi.updateItemTransient : boardApi.updateItem
	updateItem(itemId, (current) => {
		if (
			current.type === 'rectangle' ||
			current.type === 'ellipse' ||
			current.type === 'image' ||
			current.type === 'video' ||
			current.type === 'bookmark'
		) {
			return { ...current, x, y, width: nextWidth, height: nextHeight }
		}
		if (current.type === 'text') return { ...current, x, y, width: nextWidth }
		return { ...current, x, y }
	})
}

function updateOverlayText(boardApi: BoardApi, itemId: string | undefined, text: string) {
	if (!itemId) return
	const item = boardApi.getItem(itemId)
	if (item?.type !== 'text' || item.text === text) return
	const updateItem = boardApi.isDragging() ? boardApi.updateItemTransient : boardApi.updateItem
	updateItem(itemId, (current) =>
		current.type === 'text' ? { ...current, text } : current
	)
}

function updateOverlayFill(boardApi: BoardApi, itemId: string | undefined, fill: string) {
	if (!itemId) return
	const item = boardApi.getItem(itemId)
	if (item?.type !== 'rectangle' || item.fill === fill) return
	const updateItem = boardApi.isDragging() ? boardApi.updateItemTransient : boardApi.updateItem
	updateItem(itemId, (current) =>
		current.type === 'rectangle' ? { ...current, fill, stroke: fill } : current
	)
}

function getEnemyItemIds(enemy: RpgEnemy): Array<string | undefined> {
	return [
		enemy.canvasShapeId,
		enemy.canvasImageShapeId,
		enemy.canvasNameShapeId,
		enemy.canvasAcImageShapeId,
		enemy.canvasAcValueShapeId,
		enemy.canvasHpTextShapeId,
		enemy.canvasHpBarBackgroundShapeId,
		enemy.canvasHpBarFillShapeId,
		...(enemy.effects ?? []).map((effect) => effect.canvasShapeId),
	]
}

function getHpColor(ratio: number): string {
	if (ratio <= 0.25) return '#ef4444'
	if (ratio <= 0.5) return '#eab308'
	return '#22c55e'
}
