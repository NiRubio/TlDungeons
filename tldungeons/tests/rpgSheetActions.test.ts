import { describe, expect, it } from 'vitest'
import { getRpgModifierAction, getRpgSheetAction } from '../client/rpgSheetActions'

describe('getRpgSheetAction', () => {
	it.each([
		['Fuerza +4', '1d20+4'],
		['Salvación DES +9', '1d20+9'],
		['Percepción +8', '1d20+8'],
		['Iniciativa +7', '1d20+7'],
		['Fuerza 18 (+4)', '1d20+4'],
	])('creates a roll for %s', (text, expression) => {
		expect(getRpgSheetAction(text, [])).toMatchObject({
			type: 'roll',
			expression,
		})
	})

	it('matches an attack label to its existing attack macro', () => {
		const macro = {
			id: 'scythe',
			name: 'Guadaña',
			expression: '1d20+10',
			type: 'attack' as const,
		}

		expect(getRpgSheetAction('Guadaña +10', [macro])).toEqual({
			type: 'attack',
			macro,
		})
	})

	it('leaves unrelated and unlabeled text alone', () => {
		expect(getRpgSheetAction('Equipo +4', [])).toBeUndefined()
		expect(getRpgSheetAction('+4', [])).toBeUndefined()
		expect(getRpgSheetAction('Rasgo: Ataque poderoso', [])).toBeUndefined()
	})

	it('uses a nearby text label for a separate modifier field', () => {
		expect(getRpgSheetAction('+4', [], 'Fuerza')).toMatchObject({
			type: 'roll',
			expression: '1d20+4',
		})
	})

	it('treats a standalone signed sheet modifier as a generic roll', () => {
		expect(getRpgModifierAction('+7')).toMatchObject({
			type: 'roll',
			label: 'Modificador',
			expression: '1d20+7',
		})
		expect(getRpgModifierAction('8')).toBeUndefined()
	})
})
