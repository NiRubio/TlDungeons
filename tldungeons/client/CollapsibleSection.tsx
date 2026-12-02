import { useState } from 'react'
import type { ReactNode } from 'react'

interface CollapsibleSectionProps {
	title: string
	children: ReactNode
	expanded?: boolean
	onExpandedChange?: (expanded: boolean) => void
}

/** Renders a section with local expansion state or an expansion state controlled by its parent. */
export function CollapsibleSection({
	title,
	children,
	expanded: controlledExpanded,
	onExpandedChange,
}: CollapsibleSectionProps) {
	const [localExpanded, setLocalExpanded] = useState(true)
	const expanded = controlledExpanded ?? localExpanded
	const toggle = () => {
		if (onExpandedChange) onExpandedChange(!expanded)
		else setLocalExpanded(!expanded)
	}

	return (
		<section className="RpgPanel-section">
			<header className="RpgSection-header">
				<h3>{title}</h3>
				<button
					onClick={toggle}
					aria-label={`${expanded ? 'Contraer' : 'Expandir'} ${title}`}
					aria-expanded={expanded}
				>
					{expanded ? '−' : '+'}
				</button>
			</header>
			{expanded && <div className="RpgSection-content">{children}</div>}
		</section>
	)
}
