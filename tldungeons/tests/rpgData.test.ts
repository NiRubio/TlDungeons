import { afterEach, describe, expect, it, vi } from 'vitest'
import {
	reorderFavoriteMacroIds,
	rollCampaignExpression,
	rollDiceExpression,
	type RpgCampaignRecord,
} from '../shared/rpgData'

afterEach(() => {
	vi.restoreAllMocks()
})

describe('rollDiceExpression', () => {
	it('parses multi-term expressions without counting dice as modifiers', () => {
		vi.spyOn(Math, 'random').mockReturnValue(0)

		const result = rollDiceExpression('1d8+12d8+4')

		expect(result.dice).toHaveLength(13)
		expect(result.dice.every((die) => die.sides === 8)).toBe(true)
		expect(result.modifier).toBe(4)
		expect(result.total).toBe(17)
	})

	it('supports negative dice, modifiers, and whitespace', () => {
		vi.spyOn(Math, 'random').mockReturnValue(0)

		const result = rollDiceExpression(' -2d6 - 3 ')

		expect(result.modifier).toBe(-3)
		expect(result.total).toBe(-5)
	})

	it('supports the standard ten-sided die', () => {
		vi.spyOn(Math, 'random').mockReturnValue(0.9)

		expect(rollDiceExpression('1d10').total).toBe(10)
	})

	it.each([
		'1d6abc',
		'1d6+3foo',
		'1d6++2',
		'1d6+-2',
		'1d2',
		'101d6',
		'999999999999999999999d6',
		'1d6+999999999999999999999',
		'4',
	])('rejects malformed or unsupported expression %s', (expression) => {
		expect(() => rollDiceExpression(expression)).toThrow()
	})
})

describe('rollCampaignExpression', () => {
	it('stores repeat metadata for reusable free rolls', () => {
		vi.spyOn(Math, 'random').mockReturnValue(0)
		const campaign: RpgCampaignRecord = {
			id: 'campaign',
			typeName: 'rpg_campaign',
			initiative: [],
			currentTurn: 0,
			enemies: [],
			macros: [],
			history: [],
		}

		const next = rollCampaignExpression(campaign, '1d20+3', 'Ana', 'Percepción', true)

		expect(next.history[0]).toMatchObject({
			text: expect.stringContaining('Percepción'),
			expression: '1d20+3',
			label: 'Percepción',
			repeatable: true,
		})
	})
})

describe('reorderFavoriteMacroIds', () => {
	it('moves an item before or after the dropped-on favorite', () => {
		expect(reorderFavoriteMacroIds(['a', 'b', 'c'], 'c', 'a', false)).toEqual([
			'c',
			'a',
			'b',
		])
		expect(reorderFavoriteMacroIds(['a', 'b', 'c'], 'a', 'b', true)).toEqual([
			'b',
			'a',
			'c',
		])
	})

	it('ignores unknown or identical items', () => {
		expect(reorderFavoriteMacroIds(['a', 'b'], 'a', 'missing', false)).toBeUndefined()
		expect(reorderFavoriteMacroIds(['a', 'b'], 'a', 'a', false)).toBeUndefined()
	})
})
