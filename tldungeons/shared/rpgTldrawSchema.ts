import { T } from '@tldraw/validate'
import type { CustomRecordInfo } from '@tldraw/tlschema'

/** Legacy tldraw record schema used only by the rollback room. */
export const rpgCampaignRecordConfig: CustomRecordInfo = {
	scope: 'document',
	validator: T.object({
		id: T.string,
		typeName: T.literal('rpg_campaign'),
		initiative: T.arrayOf(T.string),
		currentTurn: T.number,
		enemies: T.arrayOf(T.any),
		characters: T.arrayOf(T.any).optional(),
		macros: T.arrayOf(T.any),
		history: T.arrayOf(T.any),
		lastRoll: T.any.optional(),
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
