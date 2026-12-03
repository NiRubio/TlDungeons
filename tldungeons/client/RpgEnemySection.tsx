import { CollapsibleSection } from './CollapsibleSection'
import { CA_IMAGE_SRC } from './rpgEnemyCanvas'
import { RPG_ABILITIES, RpgAbility, RpgEnemy, RpgCondition } from '../shared/rpgData'

interface RpgEnemySectionProps {
	enemies: RpgEnemy[]
	name: string
	setName: (value: string) => void
	hp: number
	setHp: (value: number) => void
	ac: number
	setAc: (value: number) => void
	imageBusy: string | null
	imageError: string | null
	onAdd: () => void
	onSetImage: (enemy: RpgEnemy, file: File) => void
	onChangeHp: (id: string, amount: number) => void
	onChangeSavingThrow: (enemyId: string, ability: RpgAbility, bonus: number | undefined) => void
	onRemoveCondition: (enemyId: string, condition: RpgCondition) => void
	onRemove: (enemy: RpgEnemy) => void
}

export function RpgEnemySection({
	enemies,
	name,
	setName,
	hp,
	setHp,
	ac,
	setAc,
	imageBusy,
	imageError,
	onAdd,
	onSetImage,
	onChangeHp,
	onChangeSavingThrow,
	onRemoveCondition,
	onRemove,
}: RpgEnemySectionProps) {
	return (
		<CollapsibleSection title="Enemigos">
			<div className="RpgGrid">
				<input
					value={name}
					onChange={(event) => setName(event.target.value)}
					placeholder="Goblin"
				/>
				<input
					type="number"
					value={hp}
					onChange={(event) => setHp(Number(event.target.value))}
					placeholder="HP"
				/>
				<input
					type="number"
					value={ac}
					onChange={(event) => setAc(Number(event.target.value))}
					placeholder="CA"
				/>
				<button onClick={onAdd}>Añadir enemigo</button>
			</div>
			<div className="EnemyList">
				{enemies.map((enemy) => (
					<div className="EnemyCard" key={enemy.id}>
						<div className="EnemyVisual">
							{enemy.imageSrc ? (
								<img
									className="EnemyPortrait"
									src={new URL(enemy.imageSrc, window.location.origin).toString()}
									alt={enemy.name}
								/>
							) : (
								<div
									className="EnemyPortraitPlaceholder"
									aria-label={`Sin imagen de ${enemy.name}`}
								/>
							)}
							<div className="EnemyAc" role="img" aria-label={`Clase de armadura ${enemy.ac}`}>
								<img src={CA_IMAGE_SRC} alt="" />
								<strong>{enemy.ac}</strong>
							</div>
							<div className="EnemyHpOverlay">
								<span>
									{enemy.hp === 0 ? '☠ Derrotado' : `${enemy.hp}/${enemy.maxHp} HP`}
								</span>
								<div
									className={`HpBar${
										enemy.maxHp > 0 && enemy.hp / enemy.maxHp <= 0.25
											? ' is-critical'
											: enemy.maxHp > 0 && enemy.hp / enemy.maxHp <= 0.5
												? ' is-warning'
												: ''
									}`}
									role="progressbar"
									aria-label={`Puntos de vida de ${enemy.name}`}
									aria-valuemin={0}
									aria-valuemax={enemy.maxHp}
									aria-valuenow={Math.max(0, Math.min(enemy.maxHp, enemy.hp))}
								>
									<div
										style={{
											width: `${
												enemy.maxHp > 0
													? Math.max(0, Math.min(100, (enemy.hp / enemy.maxHp) * 100))
													: 0
											}%`,
										}}
									/>
								</div>
							</div>
						</div>
						<div className="EnemyTitle">
							<strong>{enemy.name}</strong>
						</div>
						<div className="RpgCharacterStats RpgEnemySaves">
							{RPG_ABILITIES.map((ability) => (
								<label key={ability.value}>
									<span>{ability.label}</span>
									<input
										key={`${enemy.id}-${ability.value}-${enemy.savingThrows?.[ability.value] ?? ''}`}
										type="text"
										inputMode="decimal"
										defaultValue={enemy.savingThrows?.[ability.value]?.toString() ?? ''}
										aria-label={`${enemy.name}: bonificador de salvación ${ability.label}`}
										placeholder="+0"
										title="Bonificador de salvación; vacío = +0"
										onBlur={(event) => {
											const value = event.currentTarget.value.trim()
											if (!value) {
												onChangeSavingThrow(enemy.id, ability.value, undefined)
												return
											}
											if (/^[+-]?\d+$/.test(value) && Number.isSafeInteger(Number(value))) {
												onChangeSavingThrow(enemy.id, ability.value, Number(value))
												return
											}
											event.currentTarget.value =
												enemy.savingThrows?.[ability.value]?.toString() ?? ''
										}}
									/>
								</label>
							))}
						</div>
						{enemy.effects?.length ? (
							<div className="RpgConditions">
								{enemy.effects.map((effect) => (
									<span
										className="RpgCondition"
										key={effect.id}
										style={{ color: effect.color, borderColor: effect.color }}
									>
										{effect.name}
										<button
											onClick={() => onRemoveCondition(enemy.id, effect)}
											aria-label={`Quitar ${effect.name} de ${enemy.name}`}
										>
											×
										</button>
									</span>
								))}
							</div>
						) : null}
						<div className="EnemyImagePasteTarget">
							<label>
								{imageBusy === enemy.id ? 'Subiendo imagen…' : 'Elegir imagen'}
								<input
									type="file"
									accept="image/*"
									disabled={imageBusy === enemy.id}
									onChange={(event) => {
										const file = event.target.files?.[0]
										if (file) onSetImage(enemy, file)
										event.target.value = ''
									}}
								/>
							</label>
							<p>Para pegar: selecciona el bloque del enemigo en la pizarra y usa Ctrl+V.</p>
						</div>
						<div className="RpgRow">
							<button onClick={() => onChangeHp(enemy.id, -5)}>-5</button>
							<button onClick={() => onChangeHp(enemy.id, -1)}>-1</button>
							<button onClick={() => onChangeHp(enemy.id, 1)}>+1</button>
							<button onClick={() => onChangeHp(enemy.id, 5)}>+5</button>
							<button onClick={() => onRemove(enemy)}>×</button>
						</div>
					</div>
				))}
			</div>
			{imageError && (
				<p className="EnemyImageError" role="alert">
					{imageError}
				</p>
			)}
		</CollapsibleSection>
	)
}
