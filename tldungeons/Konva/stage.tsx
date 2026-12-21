import { useEffect, useRef, useState } from 'react'
import Konva from 'konva'
import { Layer, Rect, Stage, Transformer } from 'react-konva'

export function BoardPrototype() {
	const [position, setPosition] = useState({ x: 80, y: 80 })
	const [size, setSize] = useState({ width: 120, height: 80 })
	const [selected, setSelected] = useState(false)
	const shapeRef = useRef<Konva.Rect>(null)
	const transformerRef = useRef<Konva.Transformer>(null)

	useEffect(() => {
		const transformer = transformerRef.current
		if (!transformer) return
		transformer.nodes(selected && shapeRef.current ? [shapeRef.current] : [])
		transformer.getLayer()?.batchDraw()
	}, [selected])

	return (
		<Stage
			width={window.innerWidth}
			height={window.innerHeight}
			onMouseDown={(event) => {
				if (event.target === event.target.getStage()) setSelected(false)
			}}
			onTouchStart={(event) => {
				if (event.target === event.target.getStage()) setSelected(false)
			}}
		>
			<Layer>
				<Rect
					ref={shapeRef}
					x={position.x}
					y={position.y}
					width={size.width}
					height={size.height}
					fill="#f97316"
					draggable
					onClick={() => setSelected(true)}
					onTap={() => setSelected(true)}
					onDragEnd={(event) => setPosition(event.target.position())}
					onTransformEnd={() => {
						const shape = shapeRef.current
						if (!shape) return
						setPosition({ x: shape.x(), y: shape.y() })
						setSize({
							width: Math.max(20, shape.width() * shape.scaleX()),
							height: Math.max(20, shape.height() * shape.scaleY()),
						})
						shape.scaleX(1)
						shape.scaleY(1)
					}}
				/>
				{selected && <Transformer ref={transformerRef} />}
			</Layer>
		</Stage>
	)
}
