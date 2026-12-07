import * as Y from 'yjs'
import {
	createInitialBoardDocument,
	parseBoardDocument,
	type BoardDocument,
	type BoardItem,
	type BoardPage,
	type BoardWorkbook,
} from './boardData'
import type {
	RpgCampaignRecord,
	RpgCharacter,
	RpgCondition,
	RpgEnemy,
	RpgMacro,
	RpgRoll,
} from './rpgData'

const META_MAP = 'board'
const RPG_MAP = 'rpg'
const WORKBOOKS_MAP = 'workbooks'
const PAGES_MAP = 'pages'
const ITEMS_MAP = 'items'

export function createRoomInitialDocument(roomId: string): BoardDocument {
	const roomKey = encodeURIComponent(roomId)
	return createInitialBoardDocument(
		`board:${roomKey}`,
		`workbook:${roomKey}:default`,
		`page:${roomKey}:default`
	)
}

export function writeBoardDocument(
	doc: Y.Doc,
	next: BoardDocument,
	previous?: BoardDocument,
	origin?: unknown
): void {
	doc.transact(() => {
		const meta = doc.getMap<unknown>(META_MAP)
		if (meta.get('id') !== next.id) meta.set('id', next.id)
		if (meta.get('version') !== next.version) meta.set('version', next.version)
		syncCollection<BoardWorkbook>(doc.getMap(WORKBOOKS_MAP), next.workbooks, previous?.workbooks)
		syncCollection<BoardPage>(doc.getMap(PAGES_MAP), next.pages, previous?.pages)
		syncCollection<BoardItem>(doc.getMap(ITEMS_MAP), next.items, previous?.items)
	}, origin)
}

export function readBoardDocument(doc: Y.Doc): BoardDocument {
	const parsed = parseBoardDocument({
		id: doc.getMap<unknown>(META_MAP).get('id'),
		version: doc.getMap<unknown>(META_MAP).get('version'),
		workbooks: [...doc.getMap<BoardWorkbook>(WORKBOOKS_MAP).values()],
		pages: [...doc.getMap<BoardPage>(PAGES_MAP).values()],
		items: [...doc.getMap<BoardItem>(ITEMS_MAP).values()],
	})
	return {
		...parsed,
		workbooks: parsed.workbooks.sort(compareOrder),
		pages: parsed.pages.sort(compareOrder),
		items: parsed.items.sort(
			(left, right) => left.zIndex - right.zIndex || left.id.localeCompare(right.id)
		),
	}
}

export function readRpgCampaign(doc: Y.Doc): RpgCampaignRecord | null {
	const fields = doc.getMap<unknown>(RPG_MAP)
	if (!fields.size) return null
	const campaign: unknown = Object.fromEntries(fields.entries())
	if (!isRpgCampaignRecord(campaign)) {
		throw new Error('Los datos de campaña RPG recibidos no son válidos.')
	}
	return campaign
}

export function validateSharedDocument(doc: Y.Doc): {
	board: BoardDocument
	campaign: RpgCampaignRecord
} {
	const board = readBoardDocument(doc)
	const campaign = readRpgCampaign(doc)
	if (!campaign) throw new Error('El documento compartido no contiene una campaña RPG válida.')
	return { board, campaign }
}

export function writeRpgCampaign(
	doc: Y.Doc,
	next: RpgCampaignRecord,
	previous: RpgCampaignRecord | null,
	origin?: unknown
): void {
	doc.transact(() => {
		const fields = doc.getMap<unknown>(RPG_MAP)
		const previousFields = Object.fromEntries(Object.entries(previous ?? {}))
		const nextFields = Object.fromEntries(Object.entries(next))
		for (const key of Object.keys(previousFields)) {
			if (!(key in nextFields)) fields.delete(key)
		}
		for (const [key, value] of Object.entries(nextFields)) {
			if (JSON.stringify(previousFields[key]) !== JSON.stringify(value)) {
				fields.set(key, value)
			}
		}
	}, origin)
}

function syncCollection<T extends { id: string }>(
	target: Y.Map<T>,
	next: T[],
	previous?: T[]
): void {
	const previousById = new Map((previous ?? []).map((value) => [value.id, value]))
	const nextIds = new Set(next.map((value) => value.id))
	for (const id of previousById.keys()) {
		if (!nextIds.has(id)) target.delete(id)
	}
	for (const value of next) {
		if (JSON.stringify(previousById.get(value.id)) !== JSON.stringify(value)) {
			target.set(value.id, value)
		}
	}
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null
}

function isString(value: unknown): value is string {
	return typeof value === 'string'
}

function isFiniteNumber(value: unknown): value is number {
	return typeof value === 'number' && Number.isFinite(value)
}

function isOptionalString(value: unknown): boolean {
	return value === undefined || isString(value)
}

function isOptionalNumber(value: unknown): boolean {
	return value === undefined || isFiniteNumber(value)
}

function isStringArray(value: unknown): value is string[] {
	return Array.isArray(value) && value.every(isString)
}

function isRpgCondition(value: unknown): value is RpgCondition {
	return (
		isRecord(value) &&
		isString(value.id) &&
		isString(value.name) &&
		isString(value.color) &&
		isOptionalString(value.canvasShapeId)
	)
}

function isEffects(value: unknown): boolean {
	return value === undefined || (Array.isArray(value) && value.every(isRpgCondition))
}

function isAbilityScores(value: unknown, required: boolean): boolean {
	if (!isRecord(value)) return false
	return ['str', 'dex', 'con', 'int', 'wis', 'cha'].every((ability) =>
		required ? isFiniteNumber(value[ability]) : isOptionalNumber(value[ability])
	)
}

function isSavingThrows(value: unknown): boolean {
	return isAbilityScores(value, false)
}

function isRpgEnemy(value: unknown): value is RpgEnemy {
	return (
		isRecord(value) &&
		isString(value.id) &&
		isString(value.name) &&
		isFiniteNumber(value.hp) &&
		isFiniteNumber(value.maxHp) &&
		isFiniteNumber(value.ac) &&
		isOptionalString(value.canvasShapeId) &&
		isOptionalString(value.canvasImageShapeId) &&
		isOptionalString(value.canvasGroupId) &&
		isOptionalString(value.canvasNameShapeId) &&
		isOptionalString(value.canvasAcImageShapeId) &&
		isOptionalString(value.canvasAcValueShapeId) &&
		isOptionalString(value.canvasHpTextShapeId) &&
		isOptionalString(value.canvasHpBarBackgroundShapeId) &&
		isOptionalString(value.canvasHpBarFillShapeId) &&
		isOptionalString(value.imageSrc) &&
		(value.status === undefined ||
			value.status === 'Activo' ||
			value.status === 'Inconsciente' ||
			value.status === 'Muerto' ||
			value.status === 'Otro') &&
		(value.conditions === undefined || isStringArray(value.conditions)) &&
		(value.abilityScores === undefined || isAbilityScores(value.abilityScores, false)) &&
		(value.savingThrows === undefined || isSavingThrows(value.savingThrows)) &&
		isEffects(value.effects)
	)
}

function isRpgCharacter(value: unknown): value is RpgCharacter {
	return (
		isRecord(value) &&
		isString(value.id) &&
		isString(value.name) &&
		isString(value.playerName) &&
		isString(value.canvasShapeId) &&
		isFiniteNumber(value.hp) &&
		isFiniteNumber(value.maxHp) &&
		isFiniteNumber(value.ac) &&
		isAbilityScores(value.abilityScores, true) &&
		isSavingThrows(value.savingThrows) &&
		isEffects(value.effects)
	)
}

function isRpgMacro(value: unknown): value is RpgMacro {
	if (!isRecord(value)) return false
	const condition = value.conditionOnFailure
	return (
		isString(value.id) &&
		isString(value.name) &&
		isString(value.expression) &&
		(value.type === undefined ||
			value.type === 'attack' ||
			value.type === 'damage' ||
			value.type === 'save' ||
			value.type === 'spell' ||
			value.type === 'utility') &&
		(value.favoriteOrder === undefined ||
			(typeof value.favoriteOrder === 'number' && Number.isInteger(value.favoriteOrder))) &&
		isOptionalString(value.damageExpression) &&
		isOptionalNumber(value.dc) &&
		(value.saveAbility === undefined ||
			['str', 'dex', 'con', 'int', 'wis', 'cha'].includes(String(value.saveAbility))) &&
		(value.saveSuccess === undefined ||
			value.saveSuccess === 'none' ||
			value.saveSuccess === 'half_damage') &&
		(condition === undefined ||
			(isRecord(condition) && isString(condition.name) && isString(condition.color)))
	)
}

function isRpgAction(value: unknown): boolean {
	return (
		isRecord(value) &&
		isString(value.id) &&
		isString(value.time) &&
		isString(value.text) &&
		isOptionalString(value.expression) &&
		isOptionalString(value.label) &&
		(value.repeatable === undefined || typeof value.repeatable === 'boolean')
	)
}

function isRpgRoll(value: unknown): value is RpgRoll {
	if (!isRecord(value) || !Array.isArray(value.dice)) return false
	const feedback = value.combatFeedback
	return (
		isString(value.id) &&
		isString(value.player) &&
		isString(value.expression) &&
		value.dice.every(
			(die) =>
				isFiniteNumber(die) ||
				(isRecord(die) && isFiniteNumber(die.value) && isFiniteNumber(die.sides))
		) &&
		isFiniteNumber(value.modifier) &&
		isFiniteNumber(value.total) &&
		isFiniteNumber(value.timestamp) &&
		(feedback === undefined ||
			(isRecord(feedback) &&
				(feedback.type === 'hit' ||
					feedback.type === 'miss' ||
					feedback.type === 'critical' ||
					feedback.type === 'death') &&
				isString(feedback.target)))
	)
}

function isRpgCampaignRecord(value: unknown): value is RpgCampaignRecord {
	if (
		!isRecord(value) ||
		!isString(value.id) ||
		value.typeName !== 'rpg_campaign' ||
		!isStringArray(value.initiative) ||
		!isFiniteNumber(value.currentTurn) ||
		!Array.isArray(value.enemies) ||
		!value.enemies.every(isRpgEnemy) ||
		!Array.isArray(value.macros) ||
		!value.macros.every(isRpgMacro) ||
		!Array.isArray(value.history) ||
		!value.history.every(isRpgAction) ||
		(value.characters !== undefined &&
			(!Array.isArray(value.characters) || !value.characters.every(isRpgCharacter))) ||
		(value.lastRoll !== undefined && !isRpgRoll(value.lastRoll))
	) {
		return false
	}
	return true
}

function compareOrder(
	left: { order: number; id: string },
	right: { order: number; id: string }
): number {
	return left.order - right.order || left.id.localeCompare(right.id)
}
