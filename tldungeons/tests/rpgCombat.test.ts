import { afterEach, describe, expect, it, vi } from 'vitest'
import { getSavingThrowBonus, rollAttackOutsideCombat } from '../client/rpgCombat'
import { RpgCampaignRecord, RpgCharacter, RpgEnemy } from '../shared/rpgData'

afterEach(() => {
	vi.restoreAllMocks()
})

describe('getSavingThrowBonus', () => {
	it('defaults an enemy with no explicit save to +0', () => {
		const enemy: RpgEnemy = {
			id: 'golem',
			name: 'Golem',
			hp: 10,
			maxHp: 10,
			ac: 12,
			abilityScores: { dex: 18 },
		}

		expect(getSavingThrowBonus(enemy, 'dex')).toBe(0)
	})

	it('uses an explicitly configured enemy save, including zero', () => {
		const enemy: RpgEnemy = {
			id: 'golem',
			name: 'Golem',
			hp: 10,
			maxHp: 10,
			ac: 12,
			savingThrows: { dex: -1, con: 0 },
		}

		expect(getSavingThrowBonus(enemy, 'dex')).toBe(-1)
		expect(getSavingThrowBonus(enemy, 'con')).toBe(0)
	})

	it('continues deriving a character save from its ability score when unset', () => {
		const character: RpgCharacter = {
			id: 'player',
			name: 'Player',
			playerName: 'Player',
			canvasShapeId: 'shape:player',
			hp: 10,
			maxHp: 10,
			ac: 12,
			abilityScores: {
				str: 10,
				dex: 18,
				con: 10,
				int: 10,
				wis: 10,
				cha: 10,
			},
			savingThrows: {},
		}

		expect(getSavingThrowBonus(character, 'dex')).toBe(4)
	})
})

describe('rollAttackOutsideCombat', () => {
	it('records attack and potential damage without changing target hit points', () => {
		vi.spyOn(Math, 'random').mockReturnValue(0)
		const campaign: RpgCampaignRecord = {
			id: 'campaign',
			typeName: 'rpg_campaign',
			initiative: [],
			currentTurn: 0,
			enemies: [
				{ id: 'target', name: 'Target', hp: 10, maxHp: 10, ac: 12 },
			],
			macros: [],
			history: [],
		}

		const next = rollAttackOutsideCombat(
			campaign,
			{
				id: 'scythe',
				name: 'Guadaña',
				expression: '1d20+10',
				damageExpression: '1d8+4',
				type: 'attack',
			},
			'Ana'
		)

		expect(next.enemies[0].hp).toBe(10)
		expect(next.history[0].text).toContain('ataque 11; daño potencial 5')
		expect(next.history.some((action) => action.text.includes('daño potencial'))).toBe(true)
	})
})
