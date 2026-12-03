import { T } from '@tldraw/validate'

/** Shared custom-shape validator used by both the editor and room Worker. */
declare module '@tldraw/tlschema' {
	interface TLGlobalShapePropsMap {
		rpg_condition: { w: number; h: number; text: string; color: string }
	}
}

export const rpgConditionShapeProps = {
	w: T.number,
	h: T.number,
	text: T.string,
	color: T.string,
}

export const rpgConditionShapeSchema = { props: rpgConditionShapeProps }
