import type { RpgMacro } from '../shared/rpgData'

export type RpgSheetAction =
	| { type: 'roll'; label: string; expression: string }
	| { type: 'attack'; macro: RpgMacro }

const ROLL_LABELS = [
	'fuerza',
	'fue',
	'str',
	'destreza',
	'des',
	'dex',
	'constitucion',
	'con',
	'inteligencia',
	'int',
	'sabiduria',
	'sab',
	'wis',
	'carisma',
	'car',
	'cha',
	'salvacion',
	'acrobacias',
	'arcanos',
	'atletismo',
	'engano',
	'historia',
	'interpretacion',
	'intimidacion',
	'investigacion',
	'juego de manos',
	'medicina',
	'naturaleza',
	'percepcion',
	'perspicacia',
	'persuasion',
	'religion',
	'sigilo',
	'supervivencia',
	'trato con animales',
	'iniciativa',
]

function normalizeText(text: string) {
	return text
		.normalize('NFD')
		.replace(/[\u0300-\u036f]/g, '')
		.toLocaleLowerCase()
		.trim()
}

export function getRpgSheetAction(
	text: string,
	macros: RpgMacro[],
	contextText?: string
): RpgSheetAction | undefined {
	const sourceText = contextText ? `${contextText} ${text}` : text
	const normalized = normalizeText(sourceText)
	const bonusMatches = [...normalized.matchAll(/[+-]\s*\d+/g)]
	const bonusMatch = bonusMatches[bonusMatches.length - 1]
	if (!bonusMatch || bonusMatch.index === undefined) return undefined

	const labelText = normalized.slice(0, bonusMatch.index).trim()
	const rawBonusMatch = [...sourceText.matchAll(/[+-]\s*\d+/g)].pop()
	const macro = macros.find((item) => {
		if ((item.type ?? 'utility') !== 'attack') return false
		const macroName = normalizeText(item.name)
		return labelText === macroName || labelText.startsWith(`${macroName} `)
	})
	if (macro) return { type: 'attack', macro }

	const hasRollLabel = ROLL_LABELS.some((label) =>
		new RegExp(`^${label}([^a-z]|$)`).test(labelText)
	)
	if (!hasRollLabel) return undefined

	const modifier = Number(bonusMatch[0].replace(/\s/g, ''))
	if (!Number.isSafeInteger(modifier)) return undefined

	const label = (rawBonusMatch?.index === undefined
		? labelText
		: sourceText.slice(0, rawBonusMatch.index)
	)
		.replace(/\d+/g, '')
		.replace(/[():]/g, '')
		.trim()
	return {
		type: 'roll',
		label: label || 'Ficha',
		expression: `1d20${modifier >= 0 ? '+' : ''}${modifier}`,
	}
}

export function getRpgModifierAction(text: string): RpgSheetAction | undefined {
	const modifierText = text.trim()
	if (!/^[+-]\s*\d+$/.test(modifierText)) return undefined
	const modifier = Number(modifierText.replace(/\s/g, ''))
	if (!Number.isSafeInteger(modifier)) return undefined
	return {
		type: 'roll',
		label: 'Modificador',
		expression: `1d20${modifier >= 0 ? '+' : ''}${modifier}`,
	}
}
