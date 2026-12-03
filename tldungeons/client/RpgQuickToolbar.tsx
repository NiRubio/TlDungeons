import { useEffect, useRef, useState } from 'react'
import type { TLStore } from 'tldraw'
import { DefaultToolbar, DefaultToolbarContent } from 'tldraw'
import {
	getFavoriteMacros,
	RPG_CAMPAIGN_ID,
	RPG_MACRO_TYPES,
	reorderFavoriteMacroIds,
	RpgCampaignRecord,
} from '../shared/rpgData'

interface RpgQuickToolbarProps {
	store: TLStore | undefined
}

export function RpgQuickToolbar({ store }: RpgQuickToolbarProps) {
	const [campaign, setCampaign] = useState<RpgCampaignRecord | null>(null)
	const [favoritesOpen, setFavoritesOpen] = useState(false)
	const [draggedMacroId, setDraggedMacroId] = useState<string | null>(null)
	const draggedMacroIdRef = useRef<string | null>(null)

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

	const favoritesRef = useRef(favorites)
	favoritesRef.current = favorites

	useEffect(() => {
		const getFavoriteItem = (target: EventTarget | null) =>
			target instanceof Element
				? target.closest<HTMLElement>('[data-rpg-favorite-id]')
				: null

		const handleDragOver = (event: globalThis.DragEvent) => {
			if (!getFavoriteItem(event.target)) return
			event.preventDefault()
			if (event.dataTransfer) event.dataTransfer.dropEffect = 'move'
		}

		const handleDrop = (event: globalThis.DragEvent) => {
			const targetItem = getFavoriteItem(event.target)
			const targetId = targetItem?.dataset.rpgFavoriteId
			const sourceId =
				event.dataTransfer?.getData('text/plain') || draggedMacroIdRef.current
			if (!targetId || !sourceId) return

			const targetBounds = targetItem.getBoundingClientRect()
			const orderedIds = reorderFavoriteMacroIds(
				favoritesRef.current.map((macro) => macro.id),
				sourceId,
				targetId,
				event.clientY >= targetBounds.top + targetBounds.height / 2
			)
			if (!orderedIds) return

			event.preventDefault()
			event.stopPropagation()
			window.dispatchEvent(
				new CustomEvent('rpg:reorder-favorites', { detail: { macroIds: orderedIds } })
			)
			draggedMacroIdRef.current = null
			setDraggedMacroId(null)
		}

		const handleDragEnd = () => {
			draggedMacroIdRef.current = null
			setDraggedMacroId(null)
		}

		document.addEventListener('dragover', handleDragOver, true)
		document.addEventListener('drop', handleDrop, true)
		document.addEventListener('dragend', handleDragEnd, true)
		return () => {
			document.removeEventListener('dragover', handleDragOver, true)
			document.removeEventListener('drop', handleDrop, true)
			document.removeEventListener('dragend', handleDragEnd, true)
		}
	}, [])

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
										data-rpg-favorite-id={macro.id}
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
											draggedMacroIdRef.current = macro.id
											setDraggedMacroId(macro.id)
										}}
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
