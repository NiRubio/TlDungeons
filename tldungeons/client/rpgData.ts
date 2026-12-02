import { T } from '@tldraw/validate'
import type { CustomRecordInfo } from '@tldraw/tlschema'

export const RPG_CAMPAIGN_ID = 'rpg_campaign:campaign'

export interface RpgEnemy {
	id: string
	canvasShapeId?: string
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
	status: 'Activo' | 'Inconsciente' | 'Muerto' | 'Otro'
	conditions: string[]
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
	canvasShapeId?: string
}

export interface RpgCharacter {
	id: string
	name: string
	playerName: string
	canvasShapeId: string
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
	conditionOnFailure?: Omit<RpgCondition, 'id' | 'canvasShapeId'>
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

export interface RpgAction {
	id: string
	time: string
	text: string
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

/** Defines the document-scoped campaign record synchronized with every client in a room. */
export const rpgCampaignRecordConfig: CustomRecordInfo = {
	scope: 'document',
	validator: T.object({
		id: T.string,
		typeName: T.literal('rpg_campaign'),
		initiative: T.arrayOf(T.string),
		currentTurn: T.number,
		enemies: T.arrayOf(
			T.object({
				id: T.string,
				canvasShapeId: T.string.optional(),
				canvasImageShapeId: T.string.optional(),
				canvasGroupId: T.string.optional(),
				canvasNameShapeId: T.string.optional(),
				canvasAcImageShapeId: T.string.optional(),
				canvasAcValueShapeId: T.string.optional(),
				canvasHpTextShapeId: T.string.optional(),
				canvasHpBarBackgroundShapeId: T.string.optional(),
				canvasHpBarFillShapeId: T.string.optional(),
				imageSrc: T.string.optional(),
				name: T.string,
				hp: T.number,
				maxHp: T.number,
				ac: T.number,
				status: T.literalEnum('Activo', 'Inconsciente', 'Muerto', 'Otro'),
				conditions: T.arrayOf(T.string),
				abilityScores: T.object({
					str: T.number.optional(),
					dex: T.number.optional(),
					con: T.number.optional(),
					int: T.number.optional(),
					wis: T.number.optional(),
					cha: T.number.optional(),
				}).optional(),
				savingThrows: T.object({
					str: T.number.optional(),
					dex: T.number.optional(),
					con: T.number.optional(),
					int: T.number.optional(),
					wis: T.number.optional(),
					cha: T.number.optional(),
				}).optional(),
				effects: T.arrayOf(
					T.object({
						id: T.string,
						name: T.string,
						color: T.string,
						canvasShapeId: T.string.optional(),
					})
				).optional(),
			})
		),
		characters: T.arrayOf(
			T.object({
				id: T.string,
				name: T.string,
				playerName: T.string,
				canvasShapeId: T.string,
				hp: T.number,
				maxHp: T.number,
				ac: T.number,
				abilityScores: T.object({
					str: T.number,
					dex: T.number,
					con: T.number,
					int: T.number,
					wis: T.number,
					cha: T.number,
				}),
				savingThrows: T.object({
					str: T.number.optional(),
					dex: T.number.optional(),
					con: T.number.optional(),
					int: T.number.optional(),
					wis: T.number.optional(),
					cha: T.number.optional(),
				}),
				effects: T.arrayOf(
					T.object({
						id: T.string,
						name: T.string,
						color: T.string,
						canvasShapeId: T.string.optional(),
					})
				).optional(),
			})
		).optional(),
		macros: T.arrayOf(
			T.object({
				id: T.string,
				name: T.string,
				expression: T.string,
				type: T.literalEnum('attack', 'damage', 'save', 'spell', 'utility').optional(),
				favoriteOrder: T.integer.optional(),
				damageExpression: T.string.optional(),
				dc: T.number.optional(),
				saveAbility: T.literalEnum('str', 'dex', 'con', 'int', 'wis', 'cha').optional(),
				saveSuccess: T.literalEnum('none', 'half_damage').optional(),
				conditionOnFailure: T.object({
					name: T.string,
					color: T.string,
				}).optional(),
			})
		),
		history: T.arrayOf(
			T.object({
				id: T.string,
				time: T.string,
				text: T.string,
			})
		),
		lastRoll: T.object({
			id: T.string,
			player: T.string,
			expression: T.string,
			dice: T.arrayOf(
				T.or(
					T.number,
					T.object({
						value: T.number,
						sides: T.number,
					})
				)
			),
			modifier: T.number,
			total: T.number,
			timestamp: T.number,
			combatFeedback: T.object({
				type: T.literalEnum('hit', 'miss', 'critical', 'death'),
				target: T.string,
			}).optional(),
		}).optional(),
	}),
	createDefaultProperties: () => ({
		initiative: [],
		currentTurn: 0,
		enemies: [],
		characters: [],
		macros: [],
		history: [],
	}),
}

/** Generates a short identifier for RPG entries that do not need a tldraw shape ID. */
export function createId(prefix: string) {
	return `${prefix}-${Math.random().toString(36).slice(2, 10)}`
}

export function rollCampaignExpression(
	campaign: RpgCampaignRecord,
	expression: string,
	playerName: string,
	label?: string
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
	}

	return {
		...campaign,
		history: [action, ...campaign.history].slice(0, 100),
		lastRoll,
	}
}

/**
 * Rolls a supported dice expression and returns each result, the modifier, and the total.
 * Supports d4, d6, d8, d12, d20, and d100, with up to 100 dice in each term.
 */
export function rollDiceExpression(expression: string) {
	const normalized = expression.trim().replace(/\s+/g, '')
	const dicePattern = /([+-]?)(\d*)d(\d+)/gi
	let total = 0
	let modifier = 0
	const dice: {value: number, sides: number}[] = []
		let match: RegExpExecArray | null

	while ((match = dicePattern.exec(normalized)) !== null) {
		const sign = match[1] === '-' ? -1 : 1
		const count = Number(match[2] || '1')
		const sides = Number(match[3])
		if (!Number.isInteger(count) || count < 1 || count > 100 || ![4, 6, 8, 12, 20, 100].includes(sides)) {
			throw new Error('Expresion de dados no valida')
		}
		for (let i = 0; i < count; i++) {
			const value = Math.floor(Math.random() * sides) + 1
			dice.push({ value, sides })
			total += sign * value
		}
	}
	
	const remainder = normalized.replace(dicePattern, '');
	const modifierMatches = remainder.match(/[+-]\d+/g);
	if (modifierMatches) {
		for (const item of modifierMatches) {
			modifier += Number(item)
		}
	}
	total += modifier

	if (!dice.length) throw new Error('Usa una expresion como 2d6+5')
	return { dice, modifier, total }
}
