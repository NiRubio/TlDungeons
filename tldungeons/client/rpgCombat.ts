import {
	createId,
	RpgAbility,
	RpgCampaignRecord,
	RpgCharacter,
	RpgCondition,
	RpgEnemy,
	RpgRoll,
} from './rpgData'

export function getSidesFromExpression(expression: string, diceCount: number): number[] {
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

export function getAbilityModifier(score: number): number {
	return Math.floor((score - 10) / 2)
}

export function formatModifier(modifier: number): string {
	return `${modifier >= 0 ? '+' : ''}${modifier}`
}

export type RpgCombatTargetType = 'enemy' | 'character'

export function getCombatTarget(
	campaign: RpgCampaignRecord,
	type: RpgCombatTargetType,
	id: string
): RpgEnemy | RpgCharacter | undefined {
	return type === 'enemy'
		? campaign.enemies.find((enemy) => enemy.id === id)
		: campaign.characters?.find((character) => character.id === id)
}

export function getSavingThrowBonus(target: RpgEnemy | RpgCharacter, ability: RpgAbility): number {
	return (
		target.savingThrows?.[ability] ??
		getAbilityModifier(target.abilityScores?.[ability] ?? 10)
	)
}

export function updateTargetHitPoints(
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

export function addTargetCondition(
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

export function removeTargetCondition(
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

export function replaceLatestHistoryText(campaign: RpgCampaignRecord, text: string): RpgCampaignRecord {
	if (!campaign.history.length) return campaign
	return {
		...campaign,
		history: [{ ...campaign.history[0], text }, ...campaign.history.slice(1)],
	}
}

export function addCombatFeedback(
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

export function isNaturalRoll(roll: RpgRoll, value: number): boolean {
	return roll.dice.some(
		(die) => typeof die !== 'number' && die.sides === 20 && die.value === value
	)
}

export function doubleDamageDice(expression: string): string {
	return expression.replace(/([+-]?)(\d*)d(\d+)/gi, (_term, sign, count, sides) => {
		const doubledCount = Number(count || '1') * 2
		return `${sign}${doubledCount}d${sides}`
	})
}
