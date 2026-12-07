import { useSync } from '@tldraw/sync'
import { ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useParams } from 'react-router-dom'
import { defaultShapeUtils, Editor, Tldraw } from 'tldraw'
import type { Editor as TldrawEditor } from 'tldraw'
import { getBookmarkPreview } from '../getBookmarkPreview'
import { multiplayerAssetStore } from '../multiplayerAssetStore'
import { RpgPanel } from '../RpgPanel'
import { RpgQuickToolbar } from '../RpgQuickToolbar'
import { RpgConditionShapeUtil } from '../RpgConditionShape'
import { rpgCampaignRecordConfig } from '../../shared/rpgTldrawSchema'

const rpgRecords = { rpg_campaign: rpgCampaignRecordConfig }
const rpgShapeUtils = [...defaultShapeUtils, RpgConditionShapeUtil]
type ClipboardPasteHandler = NonNullable<TldrawEditor['options']['onClipboardPasteRaw']>

/** Connects the shared drawing and RPG campaign to the room's multiplayer sync store. */
export function Room() {
	const { roomId } = useParams<{ roomId: string }>()

	// Create a store connected to multiplayer.
	const store = useSync({
		// We need to know the websockets URI...
		uri: `${window.location.origin}/api/connect/${roomId}`,
		// ...and how to handle static assets like images & videos
		assets: multiplayerAssetStore,
		records: rpgRecords,
		shapeUtils: rpgShapeUtils,
	})
	const tldrawComponents = useMemo(
		() => ({
			Toolbar: () => <RpgQuickToolbar store={store.store} />,
		}),
		[store.store]
	)
	const [editor, setEditor] = useState<Editor | null>(null)
	const clipboardPasteHandler = useRef<ClipboardPasteHandler | null>(null)
	/** Keeps the RPG paste handler behind tldraw's single raw-clipboard callback. */
	const setClipboardPasteHandler = useCallback((handler: ClipboardPasteHandler | null) => {
		clipboardPasteHandler.current = handler
	}, [])
	const tldrawOptions = useMemo(
		() => ({
			deepLinks: true as const,
			onClipboardPasteRaw: (info: Parameters<ClipboardPasteHandler>[0]) =>
				clipboardPasteHandler.current?.(info),
		}),
		[]
	)

	return (
		<RoomWrapper roomId={roomId}>
			<Tldraw
				// we can pass the connected store into the Tldraw component which will handle
				// loading states & enable multiplayer UX like cursors & a presence menu
				store={store}
				components={tldrawComponents}
				shapeUtils={rpgShapeUtils}
				options={tldrawOptions}
				onMount={(editor) => {
					// when the editor is ready, we need to register our bookmark unfurling service
					editor.registerExternalAssetHandler('url', getBookmarkPreview)
					setEditor(editor)
				}}
			/>
			{editor && store.status === 'synced-remote' && (
				<RpgPanel
					editor={editor}
					store={store.store}
					roomId={roomId ?? ''}
					onClipboardPasteHandlerChange={setClipboardPasteHandler}
				/>
			)}
		</RoomWrapper>
	)
}

function RoomWrapper({ children, roomId }: { children: ReactNode; roomId?: string }) {
	const [copyStatus, setCopyStatus] = useState<'copied' | 'error' | null>(null)

	useEffect(() => {
		if (!copyStatus) return
		const timeout = setTimeout(() => setCopyStatus(null), 3000)
		return () => clearTimeout(timeout)
	}, [copyStatus])

	return (
		<div className="RoomWrapper">
			<div className="RoomWrapper-header">
				<WifiIcon />
				<div>{roomId}</div>
				<button
					className="RoomWrapper-copy"
					onClick={async () => {
						try {
							await navigator.clipboard.writeText(window.location.href)
							setCopyStatus('copied')
						} catch (error) {
							console.error('Failed to copy room link:', error)
							setCopyStatus('error')
						}
					}}
					aria-label="Copiar enlace de la sala"
				>
					Copiar enlace
				</button>
				{copyStatus && (
					<span role="status">
						{copyStatus === 'copied'
							? 'Enlace copiado'
							: 'No se pudo copiar el enlace'}
					</span>
				)}
			</div>
			<div className="RoomWrapper-content">{children}</div>
		</div>
	)
}

function WifiIcon() {
	return (
		<svg
			xmlns="http://www.w3.org/2000/svg"
			fill="none"
			viewBox="0 0 24 24"
			strokeWidth="1.5"
			stroke="currentColor"
			width={16}
		>
			<path
				strokeLinecap="round"
				strokeLinejoin="round"
				d="M8.288 15.038a5.25 5.25 0 0 1 7.424 0M5.106 11.856c3.807-3.808 9.98-3.808 13.788 0M1.924 8.674c5.565-5.565 14.587-5.565 20.152 0M12.53 18.22l-.53.53-.53-.53a.75.75 0 0 1 1.06 0Z"
			/>
		</svg>
	)
}
