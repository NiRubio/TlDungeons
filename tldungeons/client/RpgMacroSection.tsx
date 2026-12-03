import {
	isRpgMacroType,
	isRpgSpellSaveSuccess,
	RPG_ABILITIES,
	RPG_MACRO_TYPES,
	RpgMacro,
	RpgMacroType,
	RpgSpellSaveSuccess,
} from '../shared/rpgData'
import { CollapsibleSection } from './CollapsibleSection'

export interface RpgMacroEditorState {
	editingId: string | null
	name: string
	setName: (value: string) => void
	expression: string
	setExpression: (value: string) => void
	type: RpgMacroType
	setType: (value: RpgMacroType) => void
	damageExpression: string
	setDamageExpression: (value: string) => void
	dc: number
	setDc: (value: number) => void
	saveAbility: RpgMacroEditorAbility
	setSaveAbility: (value: RpgMacroEditorAbility) => void
	saveSuccess: RpgSpellSaveSuccess
	setSaveSuccess: (value: RpgSpellSaveSuccess) => void
	conditionName: string
	setConditionName: (value: string) => void
	conditionColor: string
	setConditionColor: (value: string) => void
}

type RpgMacroEditorAbility = (typeof RPG_ABILITIES)[number]['value']

interface RpgMacroSectionProps {
	macros: RpgMacro[]
	editor: RpgMacroEditorState
	onExecute: (macro: RpgMacro) => void
	onUpdateType: (id: string, type: RpgMacroType) => void
	onToggleFavorite: (id: string) => void
	onEdit: (macro: RpgMacro) => void
	onRemove: (id: string) => void
	onSubmit: () => void
	onCancel: () => void
}

export function RpgMacroSection({
	macros,
	editor,
	onExecute,
	onUpdateType,
	onToggleFavorite,
	onEdit,
	onRemove,
	onSubmit,
	onCancel,
}: RpgMacroSectionProps) {
	const {
		editingId,
		name,
		setName,
		expression,
		setExpression,
		type,
		setType,
		damageExpression,
		setDamageExpression,
		dc,
		setDc,
		saveAbility,
		setSaveAbility,
		saveSuccess,
		setSaveSuccess,
		conditionName,
		setConditionName,
		conditionColor,
		setConditionColor,
	} = editor

	return (
		<CollapsibleSection title="Macros">
			<div className="MacroList">
				{macros.map((macro) => (
					<div className="MacroItem" key={macro.id}>
						<button
							className="MacroRoll"
							onClick={() => onExecute(macro)}
							title={macro.expression}
						>
							{RPG_MACRO_TYPES.find((item) => item.value === (macro.type ?? 'utility'))
								?.icon ?? '🎲'}{' '}
							{macro.name}
						</button>
						<select
							className="MacroTypeSelect"
							aria-label={`Tipo de macro ${macro.name}`}
							value={macro.type ?? 'utility'}
							onChange={(event) => {
								if (isRpgMacroType(event.target.value)) {
									onUpdateType(macro.id, event.target.value)
								}
							}}
						>
							{RPG_MACRO_TYPES.map((macroType) => (
								<option key={macroType.value} value={macroType.value}>
									{macroType.label}
								</option>
							))}
						</select>
						<button
							className="MacroEdit"
							onClick={() => onEdit(macro)}
							aria-label={`Editar macro ${macro.name}`}
							title={`Editar macro ${macro.name}`}
						>
							Editar
						</button>
						<button
							className="MacroFavorite"
							onClick={() => onToggleFavorite(macro.id)}
							aria-label={
								typeof macro.favoriteOrder === 'number'
									? `Quitar ${macro.name} de favoritos`
									: `Añadir ${macro.name} a favoritos`
							}
							title={
								typeof macro.favoriteOrder === 'number'
									? 'Quitar de favoritos'
									: 'Añadir a favoritos'
							}
						>
							{typeof macro.favoriteOrder === 'number' ? '★' : '☆'}
						</button>
						<button
							className="MacroDelete"
							onClick={() => onRemove(macro.id)}
							aria-label={`Eliminar macro ${macro.name}`}
							title={`Eliminar macro ${macro.name}`}
						>
							×
						</button>
					</div>
				))}
			</div>
			<div className="RpgGrid">
				<input
					value={name}
					onChange={(event) => setName(event.target.value)}
					aria-label={editingId ? 'Nombre de la macro' : 'Nombre de la nueva macro'}
					placeholder="Ataque espada"
				/>
				{type !== 'save' && type !== 'spell' && (
					<input
						value={expression}
						onChange={(event) => setExpression(event.target.value)}
						aria-label="Expresión de la nueva macro"
						placeholder={type === 'attack' ? '1d20+7' : '1d20'}
					/>
				)}
				<select
					className="MacroTypeSelect"
					aria-label="Tipo de la nueva macro"
					value={type}
					onChange={(event) => {
						if (isRpgMacroType(event.target.value)) setType(event.target.value)
					}}
				>
					{RPG_MACRO_TYPES.map((macroType) => (
						<option key={macroType.value} value={macroType.value}>
							{macroType.label}
						</option>
					))}
				</select>
				{(type === 'attack' || type === 'spell') && (
					<input
						value={damageExpression}
						onChange={(event) => setDamageExpression(event.target.value)}
						aria-label={type === 'attack' ? 'Expresión de daño' : 'Daño del hechizo'}
						placeholder="1d8+3"
					/>
				)}
				{(type === 'save' || type === 'spell') && (
					<select
						aria-label="Característica de salvación"
						value={saveAbility}
						onChange={(event) => {
							const ability = RPG_ABILITIES.find((item) => item.value === event.target.value)
							if (ability) setSaveAbility(ability.value)
						}}
					>
						{RPG_ABILITIES.map((ability) => (
							<option key={ability.value} value={ability.value}>
								Salvación {ability.label}
							</option>
						))}
					</select>
				)}
				{type === 'spell' && (
					<input
						type="number"
						min={1}
						max={30}
						value={dc}
						onChange={(event) => setDc(Number(event.target.value))}
						aria-label="Dificultad de salvación del hechizo"
						placeholder="CD"
					/>
				)}
				{type === 'spell' && (
					<>
						<select
							aria-label="Efecto si supera la salvación"
							value={saveSuccess}
							onChange={(event) => {
								if (isRpgSpellSaveSuccess(event.target.value)) {
									setSaveSuccess(event.target.value)
								}
							}}
						>
							<option value="half_damage">Mitad de daño al superar</option>
							<option value="none">Sin efecto al superar</option>
						</select>
						<input
							value={conditionName}
							onChange={(event) => setConditionName(event.target.value)}
							aria-label="Estado aplicado si falla la salvación"
							placeholder="Estado opcional (p. ej. Aturdido)"
						/>
						<input
							type="color"
							value={conditionColor}
							onChange={(event) => setConditionColor(event.target.value)}
							aria-label="Color del estado"
							title="Color del estado"
						/>
					</>
				)}
				<button
					onClick={onSubmit}
					disabled={
						!name.trim() ||
						((type === 'attack' || type === 'spell') && !damageExpression.trim()) ||
						(type !== 'save' && type !== 'spell' && !expression.trim())
					}
				>
					{editingId ? 'Guardar cambios' : 'Añadir macro'}
				</button>
				{editingId && <button onClick={onCancel}>Cancelar edición</button>}
			</div>
		</CollapsibleSection>
	)
}
