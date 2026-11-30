import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { Editor, TLRecord, TLStore } from 'tldraw'
import { createShapeId, getAssetInfo, toRichText, uniqueId } from 'tldraw'
import {
	createId,
	RpgAction,
	RpgCampaignRecord,
	RpgEnemy,
	RpgMacro,
	RpgRoll,
	rollDiceExpression,
} from './rpgData'

const CAMPAIGN_ID = 'rpg_campaign:campaign'

interface RpgPanelProps {
	editor: Editor
	store: TLStore
	roomId: string
	onClipboardPasteHandlerChange: (
		handler: NonNullable<Editor['options']['onClipboardPasteRaw']> | null
	) => void
}

export function RpgPanel({
	editor,
	store,
	roomId,
	onClipboardPasteHandlerChange,
}: RpgPanelProps) {
	const [campaign, setCampaign] = useState<RpgCampaignRecord | null>(null)
	const [diceExpression, setDiceExpression] = useState('1d20')
	const [playerName, setPlayerName] = useState(
		() => localStorage.getItem('rpg-player-name') || 'Jugador'
	)
	const [participant, setParticipant] = useState('')
	const [enemyName, setEnemyName] = useState('')
	const [enemyHp, setEnemyHp] = useState(12)
	const [enemyAc, setEnemyAc] = useState(12)
	const [macroName, setMacroName] = useState('')
	const [macroExpression, setMacroExpression] = useState('1d20')
	const [historyOpen, setHistoryOpen] = useState(true)
	const [panelOpen, setPanelOpen] = useState(true)
	const [diceResult, setDiceResult] = useState<RpgRoll | null>(null)
	const [imageBusy, setImageBusy] = useState<string | null>(null)
	const [imageError, setImageError] = useState<string | null>(null)
	const campaignInitialized = useRef(false)
	const lastShownRoll = useRef<string | null>(null)
	const campaignRef = useRef(campaign)
	campaignRef.current = campaign

	useEffect(() => {
		const update = () => {
			const record = store.get(CAMPAIGN_ID as never) as RpgCampaignRecord | undefined
			setCampaign(record ?? null)
		}
		update()
		const unsubscribe = store.listen(update)
		if (!campaignInitialized.current && !store.has(CAMPAIGN_ID as never)) {
			campaignInitialized.current = true
			const types = store.schema.types as unknown as {
				rpg_campaign: {
					createId: (value: string) => never
					create: (value: object) => RpgCampaignRecord
				}
			}
			store.put([
				types.rpg_campaign.create({
					id: types.rpg_campaign.createId('campaign'),
					typeName: 'rpg_campaign',
				}) as unknown as TLRecord,
			])
		}
		return unsubscribe
	}, [store])

	useEffect(() => {
		localStorage.setItem('rpg-player-name', playerName)
	}, [playerName])

	useEffect(() => {
		if (!diceResult) return
		const timeout = setTimeout(() => setDiceResult(null), 4200)
		return () => clearTimeout(timeout)
	}, [diceResult])

	useEffect(() => {
		const roll = campaign?.lastRoll
		if (!roll || lastShownRoll.current === roll.id) return
		lastShownRoll.current = roll.id
		if (Date.now() - roll.timestamp <= 4200) setDiceResult(roll)
	}, [campaign?.lastRoll])

	useEffect(() => {
		if (!campaign) return
		for (const enemy of campaign.enemies) {
			if (!enemy.canvasShapeId) continue
			const shape = editor.getShape(enemy.canvasShapeId as never)
			if (!shape || shape.type !== 'geo') continue
			const text = formatEnemyToken(enemy)
			const hasImage = Boolean(enemy.canvasImageShapeId)
			const fill = hasImage ? 'none' : 'solid'
			const color = hasImage ? 'white' : 'orange'
			if (
				shape.meta.rpgEnemyText === text &&
				shape.props.fill === fill &&
				shape.props.color === color
			) {
				continue
			}
			editor.updateShape({
				id: shape.id,
				type: 'geo',
				props: {
					richText: toRichText(text),
					fill,
					color,
					verticalAlign: hasImage ? 'end' : 'middle',
				},
				meta: { ...shape.meta, rpgEnemyId: enemy.id, rpgEnemyText: text },
			})
		}
	}, [campaign, editor])

	const save = (next: RpgCampaignRecord) => {
		store.put([next as unknown as TLRecord])
		setCampaign(next)
	}

	const addHistory = (campaignValue: RpgCampaignRecord, text: string) => {
		const action: RpgAction = {
			id: createId('action'),
			time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
			text,
		}
		return { ...campaignValue, history: [action, ...campaignValue.history].slice(0, 100) }
	}

	const roll = (expression: string, label?: string) => {
		if (!campaign) return
		try {
			const result = rollDiceExpression(expression)
			const lastRoll: RpgRoll = {
				id: createId('roll'),
				player: playerName,
				expression,
				dice: result.dice,
				modifier: result.modifier,
				total: result.total,
				timestamp: Date.now(),
			}
			const modifierText =
				result.modifier === 0
					? ''
					: ` ${result.modifier >= 0 ? '+' : ''}${result.modifier} modificador`
			const text = `${playerName} lanzó${label ? ` ${label}` : ''} (${expression}): [${result.dice.join(', ')}]${modifierText} = ${result.total}`
			save({ ...addHistory(campaign, text), lastRoll })
		} catch (error) {
			alert(error instanceof Error ? error.message : 'No se pudo lanzar el dado')
		}
	}

	const addParticipant = () => {
		if (!campaign || !participant.trim()) return
		save({ ...campaign, initiative: [...campaign.initiative, participant.trim()] })
		setParticipant('')
	}

	const addEnemy = () => {
		if (!campaign || !enemyName.trim()) return
		const hp = Math.max(0, Number(enemyHp) || 0)
		const id = createId('enemy')
		const bounds = editor.getViewportPageBounds()
		const canvasShapeId = createShapeId(uniqueId())
		const enemy: RpgEnemy = {
			id,
			canvasShapeId,
			name: enemyName.trim(),
			hp,
			maxHp: hp,
			ac: Math.max(0, Number(enemyAc) || 0),
			status: 'Activo',
			conditions: [],
		}
		editor.createShape({
			id: canvasShapeId,
			type: 'geo',
			x: bounds.center.x - 100,
			y: bounds.center.y - 60,
			props: {
				geo: 'rectangle',
				w: 200,
				h: 120,
				color: 'orange',
				fill: 'solid',
				verticalAlign: 'middle',
				size: 'l',
				richText: toRichText(formatEnemyToken(enemy)),
			},
			meta: { rpgEnemyId: enemy.id, rpgEnemyText: formatEnemyToken(enemy) },
		})
		save({ ...campaign, enemies: [...campaign.enemies, enemy] })
		setEnemyName('')
	}

	const setEnemyImage = async (enemy: RpgEnemy, file: File) => {
		if (!file.type.startsWith('image/')) {
			setImageError('El archivo debe ser una imagen.')
			return
		}
		if (file.size > 10 * 1024 * 1024) {
			setImageError('La imagen no puede superar los 10 MB.')
			return
		}

		setImageBusy(enemy.id)
		setImageError(null)
		try {
			const asset = await getAssetInfo(editor, file)
			if (!asset || asset.type !== 'image') {
				throw new Error('No se pudo leer el archivo de imagen.')
			}
			const upload = await editor.uploadAsset(asset, file)
			asset.props.src = upload.src
			if (upload.meta) asset.meta = { ...asset.meta, ...upload.meta }

			const latestCampaign = store.get(CAMPAIGN_ID as never) as RpgCampaignRecord | undefined
			const latestEnemy = latestCampaign?.enemies.find((item) => item.id === enemy.id)
			if (!latestCampaign || !latestEnemy) {
				throw new Error('El enemigo ya no está disponible en esta sala.')
			}
			const token = latestEnemy.canvasShapeId
				? editor.getCurrentPageShapes().find((shape) => shape.id === latestEnemy.canvasShapeId)
				: null
			const bounds = editor.getViewportPageBounds()
			const blockWidth = token?.type === 'geo' ? token.props.w : 200
			const blockHeight = token?.type === 'geo' ? token.props.h : 120
			const crop = getImageCoverCrop(asset.props.w, asset.props.h, blockWidth, blockHeight)
			const existingImage = latestEnemy.canvasImageShapeId
				? editor.getCurrentPageShapes().find((shape) => shape.id === latestEnemy.canvasImageShapeId)
				: undefined
			const canvasImageShapeId =
				existingImage?.type === 'image' ? existingImage.id : createShapeId(uniqueId())
			let canvasGroupId = latestEnemy.canvasGroupId
				? createShapeId(latestEnemy.canvasGroupId)
				: undefined
			editor.createAssets([asset])
			if (token?.type === 'geo') {
				editor.updateShape({
					id: token.id,
					type: 'geo',
					props: { fill: 'none', color: 'white', verticalAlign: 'end' },
				})
			}
			if (existingImage?.type === 'image') {
				editor.updateShape({
					id: existingImage.id,
					type: 'image',
					...(token && !latestEnemy.canvasGroupId ? { x: token.x, y: token.y } : {}),
					props: {
						assetId: asset.id,
						w: blockWidth,
						h: blockHeight,
						crop,
						altText: `Imagen de ${enemy.name}`,
					},
				})
			} else {
				editor.createShape({
					id: canvasImageShapeId,
					type: 'image',
					x: token ? token.x : bounds.center.x - blockWidth / 2,
					y: token ? token.y : bounds.center.y - blockHeight / 2,
					props: {
						assetId: asset.id,
						w: blockWidth,
						h: blockHeight,
						crop,
						altText: `Imagen de ${enemy.name}`,
					},
					meta: { rpgEnemyId: enemy.id },
				})
			}
			if (token && !canvasGroupId) {
				canvasGroupId = createShapeId(uniqueId())
				editor.sendBackward([canvasImageShapeId])
				editor.groupShapes([token.id, canvasImageShapeId], {
					groupId: canvasGroupId,
					select: false,
				})
				editor.updateShape({
					id: canvasGroupId,
					type: 'group',
					meta: { rpgEnemyId: enemy.id },
				})
			}
			save({
				...latestCampaign,
				enemies: latestCampaign.enemies.map((item) =>
					item.id === enemy.id
						? {
								...item,
								imageSrc: upload.src,
								canvasImageShapeId,
								canvasGroupId: canvasGroupId ?? item.canvasGroupId,
							}
						: item
				),
			})
		} catch (error) {
			setImageError(error instanceof Error ? error.message : 'No se pudo cargar la imagen.')
		} finally {
			setImageBusy(null)
		}
	}

	useEffect(() => {
		const getSelectedEnemy = () => {
			const currentCampaign = campaignRef.current
			if (!currentCampaign) return undefined

			return editor.getSelectedShapes().reduce<RpgEnemy | undefined>((found, shape) => {
				if (found) return found
				const enemyId = shape.meta.rpgEnemyId
				return currentCampaign.enemies.find(
					(enemy) =>
						(typeof enemyId === 'string' && enemy.id === enemyId) ||
						enemy.canvasShapeId === shape.id ||
						enemy.canvasImageShapeId === shape.id
				)
			}, undefined)
		}
		const handleRawPaste: NonNullable<Editor['options']['onClipboardPasteRaw']> = (info) => {
			const enemy = getSelectedEnemy()
			if (enemy && info.source === 'native-event') {
				const file =
					Array.from(info.clipboardData?.items ?? [])
						.find((item) => item.type.startsWith('image/'))
						?.getAsFile() ?? info.clipboardData?.files[0]
				if (file) {
					void setEnemyImage(enemy, file)
					return false
				}
			}
			if (enemy && info.source === 'clipboard-read') {
				const item = info.clipboardItems.find((clipboardItem) =>
					clipboardItem.types.some((type) => type.startsWith('image/'))
				)
				const type = item?.types.find((itemType) => itemType.startsWith('image/'))
				if (item && type) {
					void item
						.getType(type)
						.then((blob) =>
							setEnemyImage(
								enemy,
								new File([blob], `pasted-image.${type.split('/')[1] || 'png'}`, { type })
							)
						)
						.catch((error: unknown) =>
							setImageError(
								error instanceof Error ? error.message : 'No se pudo leer la imagen pegada.'
							)
						)
					return false
				}
			}
			return undefined
		}
		onClipboardPasteHandlerChange(handleRawPaste)
		return () => {
			onClipboardPasteHandlerChange(null)
		}
	}, [editor, onClipboardPasteHandlerChange])

	const changeEnemyHp = (id: string, amount: number) => {
		if (!campaign) return
		const enemy = campaign.enemies.find((item) => item.id === id)
		if (!enemy) return
		const hp = Math.max(0, Math.min(enemy.maxHp, enemy.hp + amount))
		const next = {
			...campaign,
			enemies: campaign.enemies.map((item) => (item.id === id ? { ...item, hp } : item)),
		}
		save(
			addHistory(
				next,
				amount < 0
					? `${enemy.name} recibió ${Math.abs(amount)} de daño; queda a ${hp}/${enemy.maxHp} HP`
					: `${enemy.name} recuperó ${amount} HP; queda a ${hp}/${enemy.maxHp} HP`
			)
		)
	}

	const addMacro = () => {
		if (!campaign || !macroName.trim()) return
		const macro: RpgMacro = {
			id: createId('macro'),
			name: macroName.trim(),
			expression: macroExpression.trim(),
		}
		save({ ...campaign, macros: [...campaign.macros, macro] })
		setMacroName('')
	}

	const addFog = () => {
		const bounds = editor.getViewportPageBounds()
		editor.createShape({
			id: createShapeId(uniqueId()),
			type: 'geo',
			x: bounds.center.x - 150,
			y: bounds.center.y - 100,
			props: { geo: 'rectangle', w: 300, h: 200, color: 'grey', fill: 'solid' },
			opacity: 0.75,
			meta: { rpgFog: true },
		})
	}

	if (!campaign) return null

	return (
		<>
			{panelOpen && diceResult && (
				<div className="DiceRollOverlay" role="status" key={diceResult.id}>
					<div className="DiceRollOverlay-player">{diceResult.player} tira {diceResult.expression}</div>
					<div className="DiceRollOverlay-dice">
						{diceResult.dice.map((die, index) => (
							<span key={index} style={{ animationDelay: `${index * 80}ms` }}>
								{die}
							</span>
						))}
						{diceResult.modifier !== 0 && (
							<span className="DiceRollOverlay-modifier">
								{diceResult.modifier >= 0 ? '+' : ''}
								{diceResult.modifier}
							</span>
						)}
					</div>
					<strong className="DiceRollOverlay-total">{diceResult.total}</strong>
				</div>
			)}
			{panelOpen ? (
				<aside className="RpgPanel">
					<header className="RpgPanel-header">
						<div>
							<strong>Compañero RPG</strong>
							<span>{roomId}</span>
						</div>
						<button
							onClick={() => setPanelOpen(false)}
							aria-label="Minimizar interfaz RPG"
							title="Ocultar interfaz"
						>
							−
						</button>
					</header>

			<CollapsibleSection title="Jugador">
				<label>
					Jugador
					<input value={playerName} onChange={(event) => setPlayerName(event.target.value)} />
				</label>
			</CollapsibleSection>

			<CollapsibleSection title="Dados">
				<div className="RpgRow">
					<input
						value={diceExpression}
						onChange={(event) => setDiceExpression(event.target.value)}
						placeholder="2d6+5"
					/>
					<button className="RpgPrimary" onClick={() => roll(diceExpression)}>
						Tirar
					</button>
				</div>
				<div className="DiceButtons">
					{[4, 6, 8, 12, 20, 100].map((sides) => (
						<button key={sides} onClick={() => roll(`1d${sides}`, `d${sides}`)}>
							d{sides}
						</button>
					))}
				</div>
			</CollapsibleSection>

			<CollapsibleSection title="Macros">
				<div className="MacroList">
					{campaign.macros.map((macro) => (
						<button
							key={macro.id}
							onClick={() => roll(macro.expression, macro.name)}
							title={macro.expression}
						>
							⚔ {macro.name}
						</button>
					))}
				</div>
				<div className="RpgGrid">
					<input
						value={macroName}
						onChange={(event) => setMacroName(event.target.value)}
						placeholder="Ataque espada"
					/>
					<input
						value={macroExpression}
						onChange={(event) => setMacroExpression(event.target.value)}
						placeholder="1d20+7"
					/>
					<button onClick={addMacro}>Añadir macro</button>
				</div>
			</CollapsibleSection>

			<CollapsibleSection title="Iniciativa">
				<div className="RpgRow">
					<input
						value={participant}
						onChange={(event) => setParticipant(event.target.value)}
						placeholder="Nombre"
					/>
					<button onClick={addParticipant}>Añadir</button>
				</div>
				<ol className="InitiativeList">
					{campaign.initiative.map((name, index) => (
						<li
							className={index === campaign.currentTurn ? 'is-current' : ''}
							key={`${name}-${index}`}
						>
							<span>{name}</span>
							<button
								aria-label={`Eliminar ${name}`}
								onClick={() =>
									save({
										...campaign,
										initiative: campaign.initiative.filter((_, itemIndex) => itemIndex !== index),
										currentTurn: 0,
									})
								}
							>
								×
							</button>
						</li>
					))}
				</ol>
				<div className="RpgRow">
					<button
						onClick={() =>
							save({
								...campaign,
								currentTurn:
									campaign.initiative.length === 0
										? 0
										: (campaign.currentTurn - 1 + campaign.initiative.length) %
											campaign.initiative.length,
							})
						}
					>
						←
					</button>
					<button
						className="RpgPrimary"
						onClick={() =>
							save({
								...campaign,
								currentTurn:
									campaign.initiative.length === 0
										? 0
										: (campaign.currentTurn + 1) % campaign.initiative.length,
							})
						}
					>
						Siguiente turno
					</button>
				</div>
			</CollapsibleSection>

			<CollapsibleSection title="Enemigos">
				<div className="RpgGrid">
					<input
						value={enemyName}
						onChange={(event) => setEnemyName(event.target.value)}
						placeholder="Goblin"
					/>
					<input
						type="number"
						value={enemyHp}
						onChange={(event) => setEnemyHp(Number(event.target.value))}
						placeholder="HP"
					/>
					<input
						type="number"
						value={enemyAc}
						onChange={(event) => setEnemyAc(Number(event.target.value))}
						placeholder="CA"
					/>
					<button onClick={addEnemy}>Añadir enemigo</button>
				</div>
				<div className="EnemyList">
					{campaign.enemies.map((enemy) => (
						<div className="EnemyCard" key={enemy.id}>
							{enemy.imageSrc && (
								<img
									className="EnemyPortrait"
									src={new URL(enemy.imageSrc, window.location.origin).toString()}
									alt={enemy.name}
								/>
							)}
							<div className="EnemyTitle">
								<strong>{enemy.name}</strong>
								<span>{enemy.hp}/{enemy.maxHp} HP · CA {enemy.ac}</span>
							</div>
							<div className="HpBar">
								<div style={{ width: `${enemy.maxHp ? (enemy.hp / enemy.maxHp) * 100 : 0}%` }} />
							</div>
							<div
								className="EnemyImagePasteTarget"
							>
								<label>
									{imageBusy === enemy.id ? 'Subiendo imagen…' : 'Elegir imagen'}
									<input
										type="file"
										accept="image/*"
										disabled={imageBusy === enemy.id}
										onChange={(event) => {
											const file = event.target.files?.[0]
											if (file) void setEnemyImage(enemy, file)
											event.target.value = ''
										}}
									/>
								</label>
								<p>Para pegar: selecciona el bloque del enemigo en la pizarra y usa Ctrl+V.</p>
							</div>
							<div className="RpgRow">
								<button onClick={() => changeEnemyHp(enemy.id, -5)}>-5</button>
								<button onClick={() => changeEnemyHp(enemy.id, -1)}>-1</button>
								<button onClick={() => changeEnemyHp(enemy.id, 1)}>+1</button>
								<button onClick={() => changeEnemyHp(enemy.id, 5)}>+5</button>
								<button
									onClick={() => {
										if (enemy.canvasShapeId) {
											if (enemy.canvasGroupId) {
												editor.deleteShape(enemy.canvasGroupId as never)
											} else {
												editor.deleteShape(enemy.canvasShapeId as never)
												if (enemy.canvasImageShapeId) {
													const imageShape = editor
														.getCurrentPageShapes()
														.find((shape) => shape.id === enemy.canvasImageShapeId)
													if (imageShape) editor.deleteShape(imageShape.id)
												}
											}
										}
										save({
											...campaign,
											enemies: campaign.enemies.filter((item) => item.id !== enemy.id),
										})
									}}
								>
									×
								</button>
							</div>
						</div>
					))}
				</div>
				{imageError && <p className="EnemyImageError" role="alert">{imageError}</p>}
			</CollapsibleSection>

			<CollapsibleSection title="Niebla de guerra">
				<button className="RpgPrimary" onClick={addFog}>
					Crear zona oculta
				</button>
				<p>Selecciona una zona gris y bórrala para revelarla.</p>
			</CollapsibleSection>

				</aside>
			) : (
				<button className="RpgReopen" onClick={() => setPanelOpen(true)}>
					🎲 RPG
				</button>
			)}
			{panelOpen && (
				<aside className="RpgHistoryPanel">
					<header className="RpgHistory-header">
						<strong>Tiradas</strong>
						<button
							onClick={() => setHistoryOpen((open) => !open)}
							aria-label={`${historyOpen ? 'Contraer' : 'Expandir'} historial de tiradas`}
							aria-expanded={historyOpen}
						>
							{historyOpen ? '−' : '+'}
						</button>
					</header>
					{historyOpen && (
						<div className="RpgHistory-list">
							{campaign.history
								.filter((item) => item.text.includes(' lanzó'))
								.map((item) => (
									<div key={item.id}>
										<time>{item.time}</time>
										<span>{item.text}</span>
									</div>
								))}
						</div>
					)}
				</aside>
			)}
		</>
	)
}

function formatEnemyToken(enemy: RpgEnemy) {
	return `${enemy.name}\nHP ${enemy.hp}/${enemy.maxHp} · CA ${enemy.ac}`
}

function getImageCoverCrop(
	imageWidth: number,
	imageHeight: number,
	blockWidth: number,
	blockHeight: number
) {
	const imageAspect = imageWidth / imageHeight
	const blockAspect = blockWidth / blockHeight
	if (Math.abs(imageAspect - blockAspect) < 0.001) return null

	if (imageAspect > blockAspect) {
		const visibleWidth = blockAspect / imageAspect
		const inset = (1 - visibleWidth) / 2
		return {
			topLeft: { x: inset, y: 0 },
			bottomRight: { x: 1 - inset, y: 1 },
			isCircle: false,
		}
	}

	const visibleHeight = imageAspect / blockAspect
	const inset = (1 - visibleHeight) / 2
	return {
		topLeft: { x: 0, y: inset },
		bottomRight: { x: 1, y: 1 - inset },
		isCircle: false,
	}
}

function CollapsibleSection({
	title,
	children,
	expanded: controlledExpanded,
	onExpandedChange,
}: {
	title: string
	children: ReactNode
	expanded?: boolean
	onExpandedChange?: (expanded: boolean) => void
}) {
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
