import { getSidesFromExpression } from './rpgCombat'
import { RPG_MACRO_TYPES, RpgMacro, RpgRoll } from '../shared/rpgData'

interface RpgPanelOverlaysProps {
	commandPaletteOpen: boolean
	commandSearch: string
	macros: RpgMacro[]
	diceResult: RpgRoll | null
	pendingMacro?: RpgMacro
	targetFocusMessage: string
	onSearchChange: (value: string) => void
	onCloseCommandPalette: () => void
	onExecuteMacro: (macro: RpgMacro) => void
	onCancelTarget: () => void
}

export function RpgPanelOverlays({
	commandPaletteOpen,
	commandSearch,
	macros,
	diceResult,
	pendingMacro,
	targetFocusMessage,
	onSearchChange,
	onCloseCommandPalette,
	onExecuteMacro,
	onCancelTarget,
}: RpgPanelOverlaysProps) {
	const filteredMacros = macros.filter((macro) =>
		macro.name.toLocaleLowerCase().includes(commandSearch.trim().toLocaleLowerCase())
	)
	const parsedSides = diceResult
		? getSidesFromExpression(diceResult.expression, diceResult.dice.length)
		: []

	return (
		<>
			{commandPaletteOpen && (
				<div
					className="RpgCommandPaletteBackdrop"
					onMouseDown={(event) => {
						if (event.target === event.currentTarget) onCloseCommandPalette()
					}}
				>
					<section
						className="RpgCommandPalette"
						role="dialog"
						aria-modal="true"
						aria-label="Buscar y ejecutar macro"
					>
						<div className="RpgCommandPaletteSearch">
							<input
								autoFocus
								value={commandSearch}
								onChange={(event) => onSearchChange(event.target.value)}
								aria-label="Buscar macro"
								placeholder="Buscar macro…"
							/>
							<button
								onClick={onCloseCommandPalette}
								aria-label="Cerrar paleta de comandos"
							>
								×
							</button>
						</div>
						<div className="RpgCommandPaletteResults">
							{filteredMacros.map((macro) => {
								const macroType =
									RPG_MACRO_TYPES.find(
										(type) => type.value === (macro.type ?? 'utility')
									) ?? RPG_MACRO_TYPES[RPG_MACRO_TYPES.length - 1]
								return (
									<button
										key={macro.id}
										onClick={() => onExecuteMacro(macro)}
										className="RpgCommandPaletteItem"
									>
										<span>
											{macroType.icon} {macro.name}
										</span>
										<small>
											{macroType.label} · {macro.expression}
										</small>
									</button>
								)
							})}
							{filteredMacros.length === 0 && <span>No se encontraron macros</span>}
						</div>
						<small>Ctrl + Espacio para buscar · Esc para cerrar</small>
					</section>
				</div>
			)}
			{diceResult && (
				<div className="DiceRollOverlay" role="status" key={diceResult.id}>
					<div className="DiceRollOverlay-player">
						{diceResult.player} tira {diceResult.expression}
					</div>
					<div className="DiceRollOverlay-dice">
						{diceResult.dice.map((die, index) => {
							const value = typeof die === 'number' ? die : die.value
							const sides = typeof die === 'number' ? parsedSides[index] : die.sides
							return (
								<span
									key={index}
									className={sides ? `die-shape die-d${sides}` : undefined}
									data-sides={sides}
									style={{ animationDelay: `${index * 80}ms` }}
								>
									{value}
								</span>
							)
						})}
						{diceResult.modifier !== 0 && (
							<span className="DiceRollOverlay-modifier">
								{diceResult.modifier >= 0 ? '+' : ''}
								{diceResult.modifier}
							</span>
						)}
					</div>
					<strong className="DiceRollOverlay-total">{diceResult.total}</strong>
					{diceResult.combatFeedback && (
						<strong
							className={`DiceRollOverlay-feedback is-${diceResult.combatFeedback.type}`}
						>
							{diceResult.combatFeedback.type === 'hit'
								? 'HIT'
								: diceResult.combatFeedback.type === 'miss'
									? 'MISS'
									: diceResult.combatFeedback.type === 'critical'
										? 'CRITICAL HIT'
										: '☠ Derrotado'}{' '}
							· {diceResult.combatFeedback.target}
						</strong>
					)}
				</div>
			)}
			{pendingMacro && (
				<div className="RpgTargetFocus" role="status" aria-live="polite">
					<div>
						<strong>Modo objetivo: {pendingMacro.name}</strong>
						<span>Haz clic izquierdo en el token afectado · Esc para cancelar</span>
						{targetFocusMessage && <small>{targetFocusMessage}</small>}
					</div>
					<button onClick={onCancelTarget}>Cancelar</button>
				</div>
			)}
		</>
	)
}
