import { HTMLContainer, Rectangle2d, ShapeUtil } from 'tldraw'
import type { TLShape } from 'tldraw'
import { rpgConditionShapeProps } from '../shared/rpgConditionShapeSchema'

export type RpgConditionShape = TLShape<'rpg_condition'>

export class RpgConditionShapeUtil extends ShapeUtil<RpgConditionShape> {
	static override type = 'rpg_condition' as const
	static override props = rpgConditionShapeProps

	override getDefaultProps(): RpgConditionShape['props'] {
		return { w: 120, h: 24, text: '', color: '#ffffff' }
	}

	override getGeometry(shape: RpgConditionShape) {
		return new Rectangle2d({
			width: shape.props.w,
			height: shape.props.h,
			isFilled: true,
		})
	}

	override component(shape: RpgConditionShape) {
		return (
			<HTMLContainer
				style={{
					width: shape.props.w,
					height: shape.props.h,
					pointerEvents: 'none',
				}}
			>
				<div
					style={{
						width: '100%',
						height: '100%',
						display: 'flex',
						alignItems: 'center',
						justifyContent: 'center',
						color: shape.props.color,
						fontSize: 14,
						fontWeight: 700,
						textShadow: '0 1px 3px rgba(0, 0, 0, 0.9)',
					}}
				>
					<span
						title={shape.props.text}
						style={{
							width: '100%',
							overflow: 'hidden',
							textOverflow: 'ellipsis',
							whiteSpace: 'nowrap',
						}}
					>
						{shape.props.text}
					</span>
				</div>
			</HTMLContainer>
		)
	}

	override getIndicatorPath(shape: RpgConditionShape) {
		const path = new Path2D()
		path.rect(0, 0, shape.props.w, shape.props.h)
		return path
	}

	override canBind() {
		return false
	}

	override canResize() {
		return false
	}

	override canEdit() {
		return false
	}

	override canSnap() {
		return false
	}
}
