import { useCallback, useRef } from 'react'
import type { Dispatch, SetStateAction } from 'react'
import type { Editor } from 'tldraw'
import { createShapeId, uniqueId } from 'tldraw'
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
	createId,
	RpgCampaignRecord,
	RpgCharacter,
	RpgCondition,
	RpgEnemy,
	RpgMacro,
	rollCampaignExpression,
} from '../shared/rpgData'

type ResolveMacroAgainstTarget = (
	macroId: string,
	targetType: RpgCombatTargetType,
	targetId: string
) => void

interface UseRpgCombatActionsProps {
	editor: Editor
	campaignRef: { current: RpgCampaignRecord | null }
	playerName: string
	save: (campaign: RpgCampaignRecord) => void
	setCommandPaletteOpen: Dispatch<SetStateAction<boolean>>
	setPendingMacroId: Dispatch<SetStateAction<string | null>>
	setTargetFocusMessage: Dispatch<SetStateAction<string>>
}

export function useRpgCombatActions({
	editor,
	campaignRef,
	playerName,
	save,
	setCommandPaletteOpen,
	setPendingMacroId,
	setTargetFocusMessage,
}: UseRpgCombatActionsProps) {
	const roll = useCallback(
		(expression: string, label?: string) => {
			const campaign = campaignRef.current
			if (!campaign) return
			try {
				save(rollCampaignExpression(campaign, expression, playerName, label, true))
			} catch (error) {
				alert(error instanceof Error ? error.message : 'No se pudo lanzar el dado')
			}
		},
		[campaignRef, playerName, save]
	)

	const resolveSavingThrow = useCallback(
		(macro: RpgMacro) => {
			const campaign = campaignRef.current
			if (!campaign) return
			const character = campaign.characters?.find(
				(item) =>
					item.playerName.trim().toLocaleLowerCase() ===
					playerName.trim().toLocaleLowerCase()
			)
			if (!character) {
				alert('Vincula tu personaje a un token para usar macros de salvación.')
				return
			}
			const ability = macro.saveAbility ?? 'dex'
			const bonus = getSavingThrowBonus(character, ability)
			try {
				let next = rollCampaignExpression(
					campaign,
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
		},
		[campaignRef, playerName, save]
	)

	const executeAttackWithoutTarget = useCallback(
		(macro: RpgMacro) => {
			const campaign = campaignRef.current
			if (!campaign) return
			try {
				save(rollAttackOutsideCombat(campaign, macro, playerName))
			} catch (error) {
				alert(error instanceof Error ? error.message : 'No se pudo resolver el ataque')
			}
		},
		[campaignRef, playerName, save]
	)

	const executeMacro = useCallback(
		(macro: RpgMacro) => {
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
		},
		[
			resolveSavingThrow,
			roll,
			setCommandPaletteOpen,
			setPendingMacroId,
			setTargetFocusMessage,
		]
	)

	const createConditionOverlay = useCallback(
		(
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
		},
		[editor]
	)

	const resolveMacroAgainstTarget = useCallback(
		(macroId: string, targetType: RpgCombatTargetType, targetId: string) => {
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
					next =
						hpUpdate.hp === 0
							? addCombatFeedback(hpUpdate.campaign, 'death', target.name)
							: hpUpdate.campaign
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
				const damage =
					saveSucceeded && saveSuccess === 'half_damage'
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
					next = addTargetCondition(
						next,
						targetType,
						targetId,
						{
							...macro.conditionOnFailure,
							...(canvasShapeId ? { canvasShapeId } : {}),
						},
						conditionId
					)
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
		},
		[
			campaignRef,
			createConditionOverlay,
			playerName,
			save,
			setPendingMacroId,
		]
	)

	const resolveMacroAgainstTargetRef = useRef<ResolveMacroAgainstTarget>(
		resolveMacroAgainstTarget
	)
	resolveMacroAgainstTargetRef.current = resolveMacroAgainstTarget

	return { executeAttackWithoutTarget, executeMacro, resolveMacroAgainstTargetRef, roll }
}
