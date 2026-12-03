import { CollapsibleSection } from './CollapsibleSection'
import { formatModifier, getAbilityModifier } from './rpgCombat'
import { RPG_ABILITIES, RpgAbility, RpgCharacter, RpgCondition } from '../shared/rpgData'

interface RpgCharacterSectionProps {
	characters: RpgCharacter[]
	name: string
	setName: (value: string) => void
	hp: number
	setHp: (value: number) => void
	ac: number
	setAc: (value: number) => void
	scores: Record<RpgAbility, number>
	onScoreChange: (ability: RpgAbility, value: number) => void
	savingThrows: Record<RpgAbility, string>
	onSavingThrowChange: (ability: RpgAbility, value: string) => void
	error: string | null
	onAdd: () => void
	onChangeHp: (id: string, amount: number) => void
	onRemoveCondition: (characterId: string, condition: RpgCondition) => void
	onRemove: (characterId: string) => void
}

export function RpgCharacterSection({
	characters,
	name,
	setName,
	hp,
	setHp,
	ac,
	setAc,
	scores,
	onScoreChange,
	savingThrows,
	onSavingThrowChange,
	error,
	onAdd,
	onChangeHp,
	onRemoveCondition,
	onRemove,
}: RpgCharacterSectionProps) {
	return (
		<CollapsibleSection title="Personajes">
			<div className="RpgGrid">
				<input
					value={name}
					onChange={(event) => setName(event.target.value)}
					aria-label="Nombre del personaje"
					placeholder="Nombre del personaje"
				/>
				<input
					type="number"
					min={1}
					value={hp}
					onChange={(event) => setHp(Number(event.target.value))}
					aria-label="Puntos de vida del personaje"
					placeholder="HP"
				/>
				<input
					type="number"
					min={0}
					value={ac}
					onChange={(event) => setAc(Number(event.target.value))}
					aria-label="Clase de armadura del personaje"
					placeholder="CA"
				/>
				<div className="RpgAbilityGrid">
					{RPG_ABILITIES.map((ability) => (
						<label className="RpgAbilityField" key={ability.value}>
							<span>{ability.label}</span>
							<input
								type="number"
								min={1}
								max={30}
								value={scores[ability.value]}
								onChange={(event) =>
									onScoreChange(ability.value, Number(event.target.value))
								}
								aria-label={`${ability.label} puntuación`}
							/>
							<input
								type="number"
								value={savingThrows[ability.value]}
								onChange={(event) =>
									onSavingThrowChange(ability.value, event.target.value)
								}
								aria-label={`${ability.label} bonificador de salvación opcional`}
								placeholder={formatModifier(getAbilityModifier(scores[ability.value]))}
								title="Bonificador de salvación; vacío = modificador de característica"
							/>
						</label>
					))}
				</div>
				<button onClick={onAdd} disabled={!name.trim()}>
					Vincular al token seleccionado
				</button>
			</div>
			{error && (
				<p className="RpgError" role="alert">
					{error}
				</p>
			)}
			<div className="EnemyList">
				{characters.map((character) => (
					<div className="EnemyCard" key={character.id}>
						<strong>{character.name}</strong>
						<span>
							{character.playerName} ·{' '}
							{character.hp === 0
								? '☠ Derrotado'
								: `${character.hp}/${character.maxHp} HP`}{' '}
							· CA {character.ac}
						</span>
						<div className="RpgCharacterStats">
							{RPG_ABILITIES.map((ability) => (
								<span key={ability.value}>
									{ability.label}{' '}
									{formatModifier(
										character.savingThrows[ability.value] ??
											getAbilityModifier(character.abilityScores[ability.value])
									)}
								</span>
							))}
						</div>
						{character.effects?.length ? (
							<div className="RpgConditions">
								{character.effects.map((effect) => (
									<span
										className="RpgCondition"
										key={effect.id}
										style={{ color: effect.color, borderColor: effect.color }}
									>
										{effect.name}
										<button
											onClick={() => onRemoveCondition(character.id, effect)}
											aria-label={`Quitar ${effect.name} de ${character.name}`}
										>
											×
										</button>
									</span>
								))}
							</div>
						) : null}
						<div className="RpgRow">
							<button onClick={() => onChangeHp(character.id, -1)}>-1 HP</button>
							<button onClick={() => onChangeHp(character.id, 1)}>+1 HP</button>
							<button
								onClick={() => onRemove(character.id)}
								aria-label={`Eliminar personaje ${character.name}`}
							>
								×
							</button>
						</div>
					</div>
				))}
			</div>
		</CollapsibleSection>
	)
}
