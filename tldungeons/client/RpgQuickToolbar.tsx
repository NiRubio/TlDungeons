import { useEffect, useState } from 'react'
import type { DragEvent } from 'react'
import type { TLStore } from 'tldraw'
import { DefaultToolbar, DefaultToolbarContent } from 'tldraw'
import {
	getFavoriteMacros,
	RPG_CAMPAIGN_ID,
	RPG_MACRO_TYPES,
	RpgCampaignRecord,
} from './rpgData'

interface RpgQuickToolbarProps {
	store: TLStore | undefined
}

export function RpgQuickToolbar({ store }: RpgQuickToolbarProps) {
	const [campaign, setCampaign] = useState<RpgCampaignRecord | null>(null)
	const [favoritesOpen, setFavoritesOpen] = useState(false)
	const [draggedMacroId, setDraggedMacroId] = useState<string | null>(null)

	useEffect(() => {
		if (!store) {
			setCampaign(null)
			return
		}
		const update = () => {
			const record = store.get(RPG_CAMPAIGN_ID as never) as RpgCampaignRecord | undefined
			setCampaign(record ?? null)
		}
		update()
		return store.listen(update)
	}, [store])

	const runMacro = (id: string) =>
		window.dispatchEvent(new CustomEvent('rpg:run-macro', { detail: { macroId: id } }))
	const favorites = campaign ? getFavoriteMacros(campaign.macros) : []

	const reorderFavorites = (event: DragEvent<HTMLButtonElement>, targetId: string) => {
		event.preventDefault()
		const sourceId = event.dataTransfer.getData('text/plain') || draggedMacroId
		if (!sourceId || sourceId === targetId) return
		const sourceIndex = favorites.findIndex((macro) => macro.id === sourceId)
		const targetIndex = favorites.findIndex((macro) => macro.id === targetId)
		if (sourceIndex < 0 || targetIndex < 0) return

		const orderedIds = favorites.map((macro) => macro.id)
		orderedIds.splice(sourceIndex, 1)
		orderedIds.splice(targetIndex, 0, sourceId)
		window.dispatchEvent(
			new CustomEvent('rpg:reorder-favorites', { detail: { macroIds: orderedIds } })
		)
		setDraggedMacroId(null)
	}

	return (
		<>
			<DefaultToolbar>
				<DefaultToolbarContent />
			</DefaultToolbar>
			<div className="RpgFavoritesToolbar">
				<button
					className="RpgFavoritesLauncher"
					type="button"
					aria-label="Abrir macros favoritas"
					aria-expanded={favoritesOpen}
					title="Macros favoritas"
					onClick={() => setFavoritesOpen((open) => !open)}
				>
					🎲
				</button>
				{favoritesOpen && (
					<div className="RpgFavoritesMenu" role="menu" aria-label="Macros favoritas">
						{favorites.length === 0 ? (
							<span className="RpgFavoritesEmpty">Marca macros con ☆ para añadirlas aquí.</span>
						) : (
							favorites.map((macro, index) => {
								const macroType =
									RPG_MACRO_TYPES.find(
										(type) => type.value === (macro.type ?? 'utility')
									) ?? RPG_MACRO_TYPES[RPG_MACRO_TYPES.length - 1]
								const shortcut =
									index < 9 ? `Alt+${index + 1}` : index === 9 ? 'Alt+0' : null
								return (
									<button
										key={macro.id}
										className="RpgFavoriteItem"
										type="button"
										role="menuitem"
										draggable
										data-dragging={draggedMacroId === macro.id}
										title={`${macro.name}${shortcut ? ` · ${shortcut}` : ''} · Arrastra para reordenar`}
										aria-keyshortcuts={shortcut ?? undefined}
										onClick={() => {
											setFavoritesOpen(false)
											runMacro(macro.id)
										}}
										onDragStart={(event) => {
											event.dataTransfer.effectAllowed = 'move'
											event.dataTransfer.setData('text/plain', macro.id)
											setDraggedMacroId(macro.id)
										}}
										onDragOver={(event) => event.preventDefault()}
										onDrop={(event) => reorderFavorites(event, macro.id)}
										onDragEnd={() => setDraggedMacroId(null)}
									>
										<span className="RpgFavoriteDragHandle" aria-hidden="true">
											⠿
										</span>
										<span>{macroType.icon} {macro.name}</span>
										<kbd>{shortcut ?? ''}</kbd>
									</button>
								)
							})
						)}
					</div>
				)}
			</div>
		</>
	)
}
