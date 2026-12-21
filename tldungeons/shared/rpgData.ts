export const RPG_CAMPAIGN_ID = 'rpg_campaign:campaign'

export function createInitialRpgCampaign(): RpgCampaignRecord {
	return {
		id: RPG_CAMPAIGN_ID,
		typeName: 'rpg_campaign',
		initiative: [],
		currentTurn: 0,
		enemies: [],
		macros: [],
		history: [],
		characters: [],
	}
}

export interface RpgEnemy {
	id: string
	/** Stable application-level link to the board item. */
	boardItemId?: string
	canvasImageShapeId?: string
	canvasGroupId?: string
	canvasNameShapeId?: string
	canvasAcImageShapeId?: string
	canvasAcValueShapeId?: string
	canvasHpTextShapeId?: string
	canvasHpBarBackgroundShapeId?: string
	canvasHpBarFillShapeId?: string
	imageSrc?: string
	name: string
	hp: number
	maxHp: number
	ac: number
	/** @deprecated Retained for old synchronized campaign records. */
	status?: 'Activo' | 'Inconsciente' | 'Muerto' | 'Otro'
	/** @deprecated Retained for old synchronized campaign records. */
	conditions?: string[]
	abilityScores?: Partial<Record<RpgAbility, number>>
	savingThrows?: Partial<Record<RpgAbility, number>>
	effects?: RpgCondition[]
}

export const RPG_ABILITIES = [
	{ value: 'str', label: 'FUE' },
	{ value: 'dex', label: 'DES' },
	{ value: 'con', label: 'CON' },
	{ value: 'int', label: 'INT' },
	{ value: 'wis', label: 'SAB' },
	{ value: 'cha', label: 'CAR' },
] as const

export type RpgAbility = (typeof RPG_ABILITIES)[number]['value']

export interface RpgCondition {
	id: string
	name: string
	color: string
}

export interface RpgCharacter {
	id: string
	name: string
	playerName: string
	boardItemId: string
	hp: number
	maxHp: number
	ac: number
	abilityScores: Record<RpgAbility, number>
	savingThrows: Partial<Record<RpgAbility, number>>
	effects?: RpgCondition[]
}

export type RpgSpellSaveSuccess = 'none' | 'half_damage'

export function isRpgSpellSaveSuccess(value: string): value is RpgSpellSaveSuccess {
	return value === 'none' || value === 'half_damage'
}

export interface RpgMacro {
	id: string
	name: string
	expression: string
	type?: RpgMacroType
	favoriteOrder?: number
	damageExpression?: string
	dc?: number
	saveAbility?: RpgAbility
	saveSuccess?: RpgSpellSaveSuccess
	conditionOnFailure?: Omit<RpgCondition, 'id'>
}

export const RPG_MACRO_TYPES = [
	{ value: 'attack', label: 'Ataque', icon: '⚔' },
	{ value: 'damage', label: 'Daño', icon: '🩸' },
	{ value: 'save', label: 'Salvación', icon: '🛡' },
	{ value: 'spell', label: 'Hechizo', icon: '🔥' },
	{ value: 'utility', label: 'Utilidad', icon: '🎲' },
] as const

export type RpgMacroType = (typeof RPG_MACRO_TYPES)[number]['value']

export function isRpgMacroType(value: string): value is RpgMacroType {
	return RPG_MACRO_TYPES.some((macroType) => macroType.value === value)
}

export function getFavoriteMacros(macros: RpgMacro[]): RpgMacro[] {
	return macros
		.filter((macro) => typeof macro.favoriteOrder === 'number')
		.sort((a, b) => (a.favoriteOrder ?? 0) - (b.favoriteOrder ?? 0))
}

export function reorderFavoriteMacroIds(
	favoriteIds: string[],
	sourceId: string,
	targetId: string,
	insertAfter: boolean
): string[] | undefined {
	if (sourceId === targetId) return undefined

	const sourceIndex = favoriteIds.indexOf(sourceId)
	const targetIndex = favoriteIds.indexOf(targetId)
	if (sourceIndex < 0 || targetIndex < 0) return undefined

	const orderedIds = [...favoriteIds]
	orderedIds.splice(sourceIndex, 1)
	const adjustedTargetIndex = orderedIds.indexOf(targetId) + (insertAfter ? 1 : 0)
	orderedIds.splice(adjustedTargetIndex, 0, sourceId)
	return orderedIds
}

export interface RpgAction {
	id: string
	time: string
	text: string
	expression?: string
	label?: string
	repeatable?: boolean
}

export interface RpgDie {
	value: number
	sides: number
}

export interface RpgRoll {
	id: string
	player: string
	expression: string
	dice: (RpgDie | number)[]
	modifier: number
	total: number
	timestamp: number
	combatFeedback?: {
		type: 'hit' | 'miss' | 'critical' | 'death'
		target: string
	}
}

export interface RpgCampaignRecord {
	id: string
	typeName: 'rpg_campaign'
	initiative: string[]
	currentTurn: number
	enemies: RpgEnemy[]
	macros: RpgMacro[]
	history: RpgAction[]
	characters?: RpgCharacter[]
	lastRoll?: RpgRoll
}

/** Generates a short identifier for RPG entries that do not need a canvas-node ID. */
export function createId(prefix: string) {
	return `${prefix}-${Math.random().toString(36).slice(2, 10)}`
}

export function rollCampaignExpression(
	campaign: RpgCampaignRecord,
	expression: string,
	playerName: string,
	label?: string,
	repeatable = false
): RpgCampaignRecord {
	const result = rollDiceExpression(expression)
	const lastRoll: RpgRoll = {
		id: createId('roll'),
		player: playerName,
		expression,
		dice: result.dice,
		modifier: result.modifier,
		total: result.total,
		timestamp: Date.now(),
	}
	const modifierText =
		result.modifier === 0
			? ''
			: ` ${result.modifier >= 0 ? '+' : ''}${result.modifier} modificador`
	const action: RpgAction = {
		id: createId('action'),
		time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
		text: `${playerName} lanzó${label ? ` ${label}` : ''} (${expression}): [${result.dice.map((die) => die.value).join(', ')}]${modifierText} = ${result.total}`,
		expression,
		label,
		repeatable,
	}

	return {
		...campaign,
		history: [action, ...campaign.history].slice(0, 100),
		lastRoll,
	}
}

/**
 * Rolls a supported dice expression and returns each result, the modifier, and the total.
 * Supports d4, d6, d8, d10, d12, d20, and d100, with up to 100 dice in each term.
 */
export function rollDiceExpression(expression: string) {
	const normalized = expression.trim().replace(/\s+/g, '')
	const termPattern = /([+-]?)(?:(\d*)d(\d+)|(\d+))/gi
	const terms: (
		| { sign: number; count: number; sides: number }
		| { sign: number; value: number }
	)[] = []
	let cursor = 0

	while (cursor < normalized.length) {
		const match = termPattern.exec(normalized)
		if (!match || match.index !== cursor || (terms.length > 0 && !match[1])) {
			throw new Error('Expresion de dados no valida')
		}

		const sign = match[1] === '-' ? -1 : 1
		if (match[3] !== undefined) {
			const count = Number(match[2] || '1')
			const sides = Number(match[3])
			if (
				!Number.isInteger(count) ||
				count < 1 ||
				count > 100 ||
				![4, 6, 8, 10, 12, 20, 100].includes(sides)
			) {
				throw new Error('Expresion de dados no valida')
			}
			terms.push({ sign, count, sides })
		} else {
			const value = Number(match[4])
			if (!Number.isSafeInteger(value)) {
				throw new Error('Expresion de dados no valida')
			}
			terms.push({ sign, value })
		}
		cursor = termPattern.lastIndex
	}

	if (!terms.some((term) => 'sides' in term)) {
		throw new Error('Usa una expresion como 2d6+5')
	}

	let total = 0
	let modifier = 0
	const dice: {value: number, sides: number}[] = []
	for (const term of terms) {
		if ('sides' in term) {
			for (let i = 0; i < term.count; i++) {
				const value = Math.floor(Math.random() * term.sides) + 1
				dice.push({ value, sides: term.sides })
				total += term.sign * value
			}
		} else {
			modifier += term.sign * term.value
		}
	}
	total += modifier

	return { dice, modifier, total }
}
