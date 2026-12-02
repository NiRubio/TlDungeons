import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { Editor, TLEventInfo, TLRecord, TLStore } from 'tldraw'
import {
	AssetRecordType,
	createShapeId,
	getAssetInfo,
	getHashForString,
	toRichText,
	uniqueId,
} from 'tldraw'
import type { IndexKey, TLImageAsset } from 'tldraw'
import {
	createId,
	getFavoriteMacros,
	isRpgMacroType,
	RpgAction,
	RpgAbility,
	RpgCampaignRecord,
	RpgCharacter,
	RpgCondition,
	RpgEnemy,
	RpgMacro,
	RPG_CAMPAIGN_ID as CAMPAIGN_ID,
	RPG_ABILITIES,
	RPG_MACRO_TYPES,
	RpgMacroType,
	RpgRoll,
	RpgSpellSaveSuccess,
	isRpgSpellSaveSuccess,
	rollCampaignExpression,
} from './rpgData'

const CA_IMAGE_SRC = '/images/CA.png'
const CA_IMAGE_ASSET_ID = AssetRecordType.createId(getHashForString(CA_IMAGE_SRC))

function getSidesFromExpression(expression: string, diceCount: number): number[] {
	const sidesList: number[] = []
	const pattern = /([+-]?)(\d*)d(\d+)/gi
	const normalized = expression.replace(/\s+/g, '')
	let match: RegExpExecArray | null

	while ((match = pattern.exec(normalized)) !== null && sidesList.length < diceCount) {
		const count = Number(match[2] || '1')
		const sides = Number(match[3])
		if (!Number.isInteger(count) || count < 1) continue
		const diceToAdd = Math.min(count, diceCount - sidesList.length)
		for (let i = 0; i < diceToAdd; i++) {
			sidesList.push(sides)
		}
	}

	return sidesList
}

function getAbilityModifier(score: number): number {
	return Math.floor((score - 10) / 2)
}

function formatModifier(modifier: number): string {
	return `${modifier >= 0 ? '+' : ''}${modifier}`
}

type RpgCombatTargetType = 'enemy' | 'character'

function getCombatTarget(
	campaign: RpgCampaignRecord,
	type: RpgCombatTargetType,
	id: string
): RpgEnemy | RpgCharacter | undefined {
	return type === 'enemy'
		? campaign.enemies.find((enemy) => enemy.id === id)
		: campaign.characters?.find((character) => character.id === id)
}

function getSavingThrowBonus(target: RpgEnemy | RpgCharacter, ability: RpgAbility): number {
	return (
		target.savingThrows?.[ability] ??
		getAbilityModifier(target.abilityScores?.[ability] ?? 10)
	)
}

function updateTargetHitPoints(
	campaign: RpgCampaignRecord,
	type: RpgCombatTargetType,
	id: string,
	damage: number
): { campaign: RpgCampaignRecord; hp: number; maxHp: number } | null {
	if (type === 'enemy') {
		const target = campaign.enemies.find((enemy) => enemy.id === id)
		if (!target) return null
		const hp = Math.max(0, Math.min(target.maxHp, target.hp - damage))
		return {
			campaign: {
				...campaign,
				enemies: campaign.enemies.map((enemy) =>
					enemy.id === id ? { ...enemy, hp } : enemy
				),
			},
			hp,
			maxHp: target.maxHp,
		}
	}

	const target = campaign.characters?.find((character) => character.id === id)
	if (!target) return null
	const hp = Math.max(0, Math.min(target.maxHp, target.hp - damage))
	return {
		campaign: {
			...campaign,
			characters: campaign.characters?.map((character) =>
				character.id === id ? { ...character, hp } : character
			),
		},
		hp,
		maxHp: target.maxHp,
	}
}

function addTargetCondition(
	campaign: RpgCampaignRecord,
	type: RpgCombatTargetType,
	id: string,
	condition: Omit<RpgCondition, 'id'>,
	conditionId = createId('condition')
): RpgCampaignRecord {
	const effect: RpgCondition = { id: conditionId, ...condition }
	if (type === 'enemy') {
		return {
			...campaign,
			enemies: campaign.enemies.map((enemy) =>
				enemy.id === id ? { ...enemy, effects: [...(enemy.effects ?? []), effect] } : enemy
			),
		}
	}
	return {
		...campaign,
		characters: campaign.characters?.map((character) =>
			character.id === id
				? { ...character, effects: [...(character.effects ?? []), effect] }
				: character
		),
	}
}

function removeTargetCondition(
	campaign: RpgCampaignRecord,
	type: RpgCombatTargetType,
	id: string,
	conditionId: string
): RpgCampaignRecord {
	if (type === 'enemy') {
		return {
			...campaign,
			enemies: campaign.enemies.map((enemy) =>
				enemy.id === id
					? { ...enemy, effects: (enemy.effects ?? []).filter((effect) => effect.id !== conditionId) }
					: enemy
			),
		}
	}
	return {
		...campaign,
		characters: campaign.characters?.map((character) =>
			character.id === id
				? {
						...character,
						effects: (character.effects ?? []).filter((effect) => effect.id !== conditionId),
					}
				: character
		),
	}
}

function replaceLatestHistoryText(campaign: RpgCampaignRecord, text: string): RpgCampaignRecord {
	if (!campaign.history.length) return campaign
	return {
		...campaign,
		history: [{ ...campaign.history[0], text }, ...campaign.history.slice(1)],
	}
}

function addCombatFeedback(
	campaign: RpgCampaignRecord,
	type: NonNullable<RpgRoll['combatFeedback']>['type'],
	target: string
): RpgCampaignRecord {
	if (!campaign.lastRoll) return campaign
	return {
		...campaign,
		lastRoll: { ...campaign.lastRoll, combatFeedback: { type, target } },
	}
}

function isNaturalRoll(roll: RpgRoll, value: number): boolean {
	return roll.dice.some(
		(die) => typeof die !== 'number' && die.sides === 20 && die.value === value
	)
}

function doubleDamageDice(expression: string): string {
	return expression.replace(/([+-]?)(\d*)d(\d+)/gi, (_term, sign, count, sides) => {
		const doubledCount = Number(count || '1') * 2
		return `${sign}${doubledCount}d${sides}`
	})
}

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

	// Repairs older enemy tokens and keeps each token's canvas overlays and campaign data aligned.
	useEffect(() => {
		if (!campaign) return
		const caAsset = createCaShieldAsset()
		if (!editor.getAsset(caAsset.id)) editor.createAssets([caAsset])

		let nextEnemies = campaign.enemies
		let migratedEnemies = false
		const activeEnemyIds = new Set(campaign.enemies.map((enemy) => enemy.id))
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
		for (const enemy of campaign.enemies) {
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
			const nextCampaign = { ...campaign, enemies: nextEnemies }
			store.put([nextCampaign as unknown as TLRecord])
			setCampaign(nextCampaign)
		}
	}, [campaign, editor, store])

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
	}, [editor, store])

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

	const parsedSides = diceResult
		? getSidesFromExpression(diceResult.expression, diceResult.dice.length)
		: []

	if (!campaign) return null
	const pendingMacro = campaign.macros.find((macro) => macro.id === pendingMacroId)
	const filteredMacros = campaign.macros.filter((macro) =>
		macro.name.toLocaleLowerCase().includes(commandSearch.trim().toLocaleLowerCase())
	)

	return (
		<>
			{commandPaletteOpen && (
				<div
					className="RpgCommandPaletteBackdrop"
					onMouseDown={(event) => {
						if (event.target === event.currentTarget) setCommandPaletteOpen(false)
					}}
				>
					<section
						className="RpgCommandPalette"
						role="dialog"
						aria-modal="true"
						aria-label="Buscar y ejecutar macro"
					>
						<div className="RpgCommandPaletteSearch">
							<input
								autoFocus
								value={commandSearch}
								onChange={(event) => setCommandSearch(event.target.value)}
								aria-label="Buscar macro"
								placeholder="Buscar macro…"
							/>
							<button
								onClick={() => setCommandPaletteOpen(false)}
								aria-label="Cerrar paleta de comandos"
							>
								×
							</button>
						</div>
						<div className="RpgCommandPaletteResults">
							{filteredMacros.map((macro) => {
								const macroType =
									RPG_MACRO_TYPES.find(
										(type) => type.value === (macro.type ?? 'utility')
									) ?? RPG_MACRO_TYPES[RPG_MACRO_TYPES.length - 1]
								return (
									<button
										key={macro.id}
										onClick={() => executeMacro(macro)}
										className="RpgCommandPaletteItem"
									>
										<span>{macroType.icon} {macro.name}</span>
										<small>{macroType.label} · {macro.expression}</small>
									</button>
								)
							})}
							{filteredMacros.length === 0 && <span>No se encontraron macros</span>}
						</div>
						<small>Ctrl + Espacio para buscar · Esc para cerrar</small>
					</section>
				</div>
			)}
			{diceResult && (
				<div className="DiceRollOverlay" role="status" key={diceResult.id}>
					<div className="DiceRollOverlay-player">{diceResult.player} tira {diceResult.expression}</div>
					<div className="DiceRollOverlay-dice">
						{diceResult.dice.map((die, index) => {
							const value = typeof die === 'number' ? die : die.value
							const sides = typeof die === 'number' ? parsedSides[index] : die.sides
							return (
								<span
									key={index}
									className={sides ? `die-shape die-d${sides}` : undefined}
									data-sides={sides}
									style={{ animationDelay: `${index * 80}ms` }}
								>
									{value}
								</span>
							)
						})}
						{diceResult.modifier !== 0 && (
							<span className="DiceRollOverlay-modifier">
								{diceResult.modifier >= 0 ? '+' : ''}
								{diceResult.modifier}
							</span>
						)}
					</div>
					<strong className="DiceRollOverlay-total">{diceResult.total}</strong>
					{diceResult.combatFeedback && (
						<strong
							className={`DiceRollOverlay-feedback is-${diceResult.combatFeedback.type}`}
						>
							{diceResult.combatFeedback.type === 'hit'
								? 'HIT'
								: diceResult.combatFeedback.type === 'miss'
									? 'MISS'
									: diceResult.combatFeedback.type === 'critical'
										? 'CRITICAL HIT'
										: '☠ Derrotado'}{' '}
							· {diceResult.combatFeedback.target}
						</strong>
					)}
				</div>
			)}
			{pendingMacro && (
				<div className="RpgTargetFocus" role="status" aria-live="polite">
					<div>
						<strong>Modo objetivo: {pendingMacro.name}</strong>
						<span>Haz clic izquierdo en el token afectado · Esc para cancelar</span>
						{targetFocusMessage && <small>{targetFocusMessage}</small>}
					</div>
					<button onClick={() => setPendingMacroId(null)}>Cancelar</button>
				</div>
			)}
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
			<CollapsibleSection title="Macros">
				<div className="MacroList">
					{/* Macros ya guardados */}
					{campaign.macros.map((macro) => (
						<div className="MacroItem" key={macro.id}>
							<button
								className="MacroRoll"
								onClick={() => executeMacro(macro)}
								title={macro.expression}
							>
								{RPG_MACRO_TYPES.find((type) => type.value === (macro.type ?? 'utility'))
									?.icon ?? '🎲'}{' '}
								{macro.name}
							</button>
							<select
								className="MacroTypeSelect"
								aria-label={`Tipo de macro ${macro.name}`}
								value={macro.type ?? 'utility'}
								onChange={(event) => {
									if (isRpgMacroType(event.target.value)) {
										updateMacroType(macro.id, event.target.value)
									}
								}}
							>
								{RPG_MACRO_TYPES.map((type) => (
									<option key={type.value} value={type.value}>
										{type.label}
									</option>
								))}
							</select>
							<button
								className="MacroEdit"
								onClick={() => editMacro(macro)}
								aria-label={`Editar macro ${macro.name}`}
								title={`Editar macro ${macro.name}`}
							>
								Editar
							</button>
							<button
								className="MacroFavorite"
								onClick={() => toggleMacroFavorite(macro.id)}
								aria-label={
									typeof macro.favoriteOrder === 'number'
										? `Quitar ${macro.name} de favoritos`
										: `Añadir ${macro.name} a favoritos`
								}
								title={
									typeof macro.favoriteOrder === 'number'
										? 'Quitar de favoritos'
										: 'Añadir a favoritos'
								}
							>
								{typeof macro.favoriteOrder === 'number' ? '★' : '☆'}
							</button>
							<button
								className="MacroDelete"
								onClick={() => removeMacro(macro.id)}
								aria-label={`Eliminar macro ${macro.name}`}
								title={`Eliminar macro ${macro.name}`}
							>
								×
							</button>
						</div>
					))}
				</div>
				<div className="RpgGrid">
					<input
						value={macroName}
						onChange={(event) => setMacroName(event.target.value)}
						aria-label={editingMacroId ? 'Nombre de la macro' : 'Nombre de la nueva macro'}
						placeholder="Ataque espada"
					/>
					{macroType !== 'save' && macroType !== 'spell' && (
						<input
							value={macroExpression}
							onChange={(event) => setMacroExpression(event.target.value)}
							aria-label="Expresión de la nueva macro"
							placeholder={macroType === 'attack' ? '1d20+7' : '1d20'}
						/>
					)}
					<select
						className="MacroTypeSelect"
						aria-label="Tipo de la nueva macro"
						value={macroType}
						onChange={(event) => {
							if (isRpgMacroType(event.target.value)) setMacroType(event.target.value)
						}}
					>
						{RPG_MACRO_TYPES.map((type) => (
							<option key={type.value} value={type.value}>
								{type.label}
							</option>
						))}
					</select>
					{(macroType === 'attack' || macroType === 'spell') && (
						<input
							value={macroDamageExpression}
							onChange={(event) => setMacroDamageExpression(event.target.value)}
							aria-label={macroType === 'attack' ? 'Expresión de daño' : 'Daño del hechizo'}
							placeholder="1d8+3"
						/>
					)}
					{(macroType === 'save' || macroType === 'spell') && (
						<select
							aria-label="Característica de salvación"
							value={macroSaveAbility}
							onChange={(event) => {
								const ability = RPG_ABILITIES.find((item) => item.value === event.target.value)
								if (ability) setMacroSaveAbility(ability.value)
							}}
						>
							{RPG_ABILITIES.map((ability) => (
								<option key={ability.value} value={ability.value}>
									Salvación {ability.label}
								</option>
							))}
						</select>
					)}
					{macroType === 'spell' && (
						<input
							type="number"
							min={1}
							max={30}
							value={macroDc}
							onChange={(event) => setMacroDc(Number(event.target.value))}
							aria-label="Dificultad de salvación del hechizo"
							placeholder="CD"
						/>
					)}
					{macroType === 'spell' && (
						<>
							<select
								aria-label="Efecto si supera la salvación"
								value={macroSaveSuccess}
								onChange={(event) => {
									if (isRpgSpellSaveSuccess(event.target.value)) {
										setMacroSaveSuccess(event.target.value)
									}
								}}
							>
								<option value="half_damage">Mitad de daño al superar</option>
								<option value="none">Sin efecto al superar</option>
							</select>
							<input
								value={macroConditionName}
								onChange={(event) => setMacroConditionName(event.target.value)}
								aria-label="Estado aplicado si falla la salvación"
								placeholder="Estado opcional (p. ej. Aturdido)"
							/>
							<input
								type="color"
								value={macroConditionColor}
								onChange={(event) => setMacroConditionColor(event.target.value)}
								aria-label="Color del estado"
								title="Color del estado"
							/>
						</>
					)}
					<button
						onClick={addMacro}
						disabled={
							!macroName.trim() ||
							((macroType === 'attack' || macroType === 'spell') &&
								!macroDamageExpression.trim()) ||
							(macroType !== 'save' &&
								macroType !== 'spell' &&
								!macroExpression.trim())
						}
					>
						{editingMacroId ? 'Guardar cambios' : 'Añadir macro'}
					</button>
					{editingMacroId && (
						<button onClick={resetMacroEditor}>Cancelar edición</button>
					)}
				</div>
			</CollapsibleSection>
					{/* Bloque sección de iniciativa */}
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

			<CollapsibleSection title="Personajes">
				<div className="RpgGrid">
					<input
						value={characterName}
						onChange={(event) => setCharacterName(event.target.value)}
						aria-label="Nombre del personaje"
						placeholder="Nombre del personaje"
					/>
					<input
						type="number"
						min={1}
						value={characterHp}
						onChange={(event) => setCharacterHp(Number(event.target.value))}
						aria-label="Puntos de vida del personaje"
						placeholder="HP"
					/>
					<input
						type="number"
						min={0}
						value={characterAc}
						onChange={(event) => setCharacterAc(Number(event.target.value))}
						aria-label="Clase de armadura del personaje"
						placeholder="CA"
					/>
					<div className="RpgAbilityGrid">
						{RPG_ABILITIES.map((ability) => (
							<label className="RpgAbilityField" key={ability.value}>
								<span>{ability.label}</span>
								<input
									type="number"
									min={1}
									max={30}
									value={characterScores[ability.value]}
									onChange={(event) =>
										setCharacterScores((current) => ({
											...current,
											[ability.value]: Number(event.target.value),
										}))
									}
									aria-label={`${ability.label} puntuación`}
								/>
								<input
									type="number"
									value={characterSaves[ability.value]}
									onChange={(event) =>
										setCharacterSaves((current) => ({
											...current,
											[ability.value]: event.target.value,
										}))
									}
									aria-label={`${ability.label} bonificador de salvación opcional`}
									placeholder={formatModifier(getAbilityModifier(characterScores[ability.value]))}
									title="Bonificador de salvación; vacío = modificador de característica"
								/>
							</label>
						))}
					</div>
					<button onClick={addCharacter} disabled={!characterName.trim()}>
						Vincular al token seleccionado
					</button>
				</div>
				{characterError && <p className="RpgError" role="alert">{characterError}</p>}
				<div className="EnemyList">
					{(campaign.characters ?? []).map((character) => (
						<div className="EnemyCard" key={character.id}>
							<strong>{character.name}</strong>
							<span>
								{character.playerName} ·{' '}
								{character.hp === 0
									? '☠ Derrotado'
									: `${character.hp}/${character.maxHp} HP`}{' '}
								· CA {character.ac}
							</span>
							<div className="RpgCharacterStats">
								{RPG_ABILITIES.map((ability) => (
									<span key={ability.value}>
										{ability.label}{' '}
										{formatModifier(
											character.savingThrows[ability.value] ??
												getAbilityModifier(character.abilityScores[ability.value])
										)}
									</span>
								))}
							</div>
							{character.effects?.length ? (
								<div className="RpgConditions">
									{character.effects.map((effect) => (
										<span
											className="RpgCondition"
											key={effect.id}
											style={{ color: effect.color, borderColor: effect.color }}
										>
											{effect.name}
											<button
												onClick={() =>
													removeCondition('character', character.id, effect)
												}
												aria-label={`Quitar ${effect.name} de ${character.name}`}
											>
												×
											</button>
										</span>
									))}
								</div>
							) : null}
							<div className="RpgRow">
								<button onClick={() => changeCharacterHp(character.id, -1)}>-1 HP</button>
								<button onClick={() => changeCharacterHp(character.id, 1)}>+1 HP</button>
								<button
									onClick={() =>
										save({
											...campaign,
											characters: (campaign.characters ?? []).filter(
												(item) => item.id !== character.id
											),
										})
									}
									aria-label={`Eliminar personaje ${character.name}`}
								>
									×
								</button>
							</div>
						</div>
					))}
				</div>
			</CollapsibleSection>

			<CollapsibleSection title="Enemigos">
				<div className="RpgGrid">
					<input
						value={enemyName}
						onChange={(event) => setEnemyName(event.target.value)}
						placeholder="Goblin"
					/>
					<input
						type="number"
						value={enemyHp}
						onChange={(event) => setEnemyHp(Number(event.target.value))}
						placeholder="HP"
					/>
					<input
						type="number"
						value={enemyAc}
						onChange={(event) => setEnemyAc(Number(event.target.value))}
						placeholder="CA"
					/>
					<button onClick={addEnemy}>Añadir enemigo</button>
				</div>
				<div className="EnemyList">
					{campaign.enemies.map((enemy) => (
						<div className="EnemyCard" key={enemy.id}>
							<div className="EnemyVisual">
								{enemy.imageSrc ? (
									<img
										className="EnemyPortrait"
										src={new URL(enemy.imageSrc, window.location.origin).toString()}
										alt={enemy.name}
									/>
								) : (
									<div className="EnemyPortraitPlaceholder" aria-label={`Sin imagen de ${enemy.name}`} />
								)}
								<div className="EnemyAc" role="img" aria-label={`Clase de armadura ${enemy.ac}`}>
									<img src={CA_IMAGE_SRC} alt="" />
									<strong>{enemy.ac}</strong>
								</div>
								<div className="EnemyHpOverlay">
									<span>
										{enemy.hp === 0 ? '☠ Derrotado' : `${enemy.hp}/${enemy.maxHp} HP`}
									</span>
									<div
										className={`HpBar${
											enemy.maxHp > 0 && enemy.hp / enemy.maxHp <= 0.25
												? ' is-critical'
												: enemy.maxHp > 0 && enemy.hp / enemy.maxHp <= 0.5
													? ' is-warning'
													: ''
										}`}
										role="progressbar"
										aria-label={`Puntos de vida de ${enemy.name}`}
										aria-valuemin={0}
										aria-valuemax={enemy.maxHp}
										aria-valuenow={Math.max(0, Math.min(enemy.maxHp, enemy.hp))}
									>
										<div
											style={{
												width: `${
													enemy.maxHp > 0
														? Math.max(0, Math.min(100, (enemy.hp / enemy.maxHp) * 100))
														: 0
												}%`,
											}}
										/>
									</div>
								</div>
							</div>
							<div className="EnemyTitle">
								<strong>{enemy.name}</strong>
							</div>
							{enemy.effects?.length ? (
								<div className="RpgConditions">
									{enemy.effects.map((effect) => (
										<span
											className="RpgCondition"
											key={effect.id}
											style={{ color: effect.color, borderColor: effect.color }}
										>
											{effect.name}
											<button
												onClick={() =>
													removeCondition('enemy', enemy.id, effect)
												}
												aria-label={`Quitar ${effect.name} de ${enemy.name}`}
											>
												×
											</button>
										</span>
									))}
								</div>
							) : null}
							<div
								className="EnemyImagePasteTarget"
							>
								<label>
									{imageBusy === enemy.id ? 'Subiendo imagen…' : 'Elegir imagen'}
									<input
										type="file"
										accept="image/*"
										disabled={imageBusy === enemy.id}
										onChange={(event) => {
											const file = event.target.files?.[0]
											if (file) void setEnemyImage(enemy, file)
											event.target.value = ''
										}}
									/>
								</label>
								<p>Para pegar: selecciona el bloque del enemigo en la pizarra y usa Ctrl+V.</p>
							</div>
							<div className="RpgRow">
								<button onClick={() => changeEnemyHp(enemy.id, -5)}>-5</button>
								<button onClick={() => changeEnemyHp(enemy.id, -1)}>-1</button>
								<button onClick={() => changeEnemyHp(enemy.id, 1)}>+1</button>
								<button onClick={() => changeEnemyHp(enemy.id, 5)}>+5</button>
								<button
									onClick={() => {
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
									}}
								>
									×
								</button>
							</div>
						</div>
					))}
				</div>
				{imageError && <p className="EnemyImageError" role="alert">{imageError}</p>}
			</CollapsibleSection>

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
function getEnemyCanvasOverlayIds(enemy: RpgEnemy): EnemyCanvasOverlayIds {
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
function createCaShieldAsset(): TLImageAsset {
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
function createEnemyCanvasOverlayShapes(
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
function replaceEnemyHpBarWithLines(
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
function syncEnemyCanvasOverlayShapes(editor: Editor, enemy: RpgEnemy) {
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

/** Selects the board HP-bar color based on the enemy's remaining HP ratio. */
function getEnemyHpColor(ratio: number): 'green' | 'yellow' | 'red' {
	return ratio <= 0.25 ? 'red' : ratio <= 0.5 ? 'yellow' : 'green'
}

/** Creates a stable tldraw ID for one of an enemy's overlay shapes. */
function getEnemyCanvasOverlayId(enemy: RpgEnemy, overlay: string) {
	return createShapeId(getHashForString(`rpg-enemy:${enemy.id}:${overlay}`))
}

/** Creates the stable group ID used when an enemy token is first created. */
function getEnemyCanvasGroupId(enemy: RpgEnemy) {
	return createShapeId(getHashForString(`rpg-enemy:${enemy.id}:canvas-group`))
}

/** Returns the stable group ID used to repair an enemy whose image was misaligned. */
function getEnemyCanvasImageAlignedGroupId(enemy: RpgEnemy) {
	return createShapeId(getHashForString(`rpg-enemy:${enemy.id}:canvas-group-image-aligned`))
}

/** Returns a new schema-versioned group ID after missing enemy overlays are rebuilt. */
function getEnemyCanvasOverlayGroupId(enemy: RpgEnemy) {
	return createShapeId(getHashForString(`rpg-enemy:${enemy.id}:canvas-group-overlays-v2`))
}

/** Calculates a centered crop so a source image fills the enemy token without distortion. */
function getImageCoverCrop(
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

/** Renders a section with local expansion state or an expansion state controlled by its parent. */
function CollapsibleSection({
	title,
	children,
	expanded: controlledExpanded,
	onExpandedChange,
}: {
	title: string
	children: ReactNode
	expanded?: boolean
	onExpandedChange?: (expanded: boolean) => void
}) {
	const [localExpanded, setLocalExpanded] = useState(true)
	const expanded = controlledExpanded ?? localExpanded
	/** Toggles locally when uncontrolled, or delegates the change to the owning panel. */
	const toggle = () => {
		if (onExpandedChange) onExpandedChange(!expanded)
		else setLocalExpanded(!expanded)
	}

	return (
		<section className="RpgPanel-section">
			<header className="RpgSection-header">
				<h3>{title}</h3>
				<button
					onClick={toggle}
					aria-label={`${expanded ? 'Contraer' : 'Expandir'} ${title}`}
					aria-expanded={expanded}
				>
					{expanded ? '−' : '+'}
				</button>
			</header>
			{expanded && <div className="RpgSection-content">{children}</div>}
		</section>
	)
}
