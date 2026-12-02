import { T } from '@tldraw/validate'
import type { CustomRecordInfo } from '@tldraw/tlschema'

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
}

export interface RpgMacro {
	id: string
	name: string
	expression: string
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
}

export interface RpgCampaignRecord {
	id: string
	typeName: 'rpg_campaign'
	initiative: string[]
	currentTurn: number
	enemies: RpgEnemy[]
	macros: RpgMacro[]
	history: RpgAction[]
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
			})
		),
		macros: T.arrayOf(
			T.object({
				id: T.string,
				name: T.string,
				expression: T.string,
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
		}).optional(),
	}),
	createDefaultProperties: () => ({
		initiative: [],
		currentTurn: 0,
		enemies: [],
		macros: [],
		history: [],
	}),
}

/** Generates a short identifier for RPG entries that do not need a tldraw shape ID. */
export function createId(prefix: string) {
	return `${prefix}-${Math.random().toString(36).slice(2, 10)}`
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
