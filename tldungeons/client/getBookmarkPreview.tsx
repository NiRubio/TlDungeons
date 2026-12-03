import { AssetRecordType, TLAsset, TLBookmarkAsset, getHashForString } from 'tldraw'

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null
}

// How does our server handle bookmark unfurling?
export async function getBookmarkPreview({ url }: { url: string }): Promise<TLAsset> {
	// we start with an empty asset record
	const asset: TLBookmarkAsset = {
		id: AssetRecordType.createId(getHashForString(url)),
		typeName: 'asset',
		type: 'bookmark',
		meta: {},
		props: {
			src: url,
			description: '',
			image: '',
			favicon: '',
			title: '',
		},
	}

	try {
		// try to fetch the preview data from the server
		const response = await fetch(`/api/unfurl?url=${encodeURIComponent(url)}`)
		if (!response.ok) throw new Error(`Bookmark preview failed: ${response.status}`)
		const payload: unknown = await response.json()
		const data = isRecord(payload) ? payload : {}

		// fill in our asset with whatever info we found
		asset.props.description = typeof data.description === 'string' ? data.description : ''
		asset.props.image = typeof data.image === 'string' ? data.image : ''
		asset.props.favicon = typeof data.favicon === 'string' ? data.favicon : ''
		asset.props.title = typeof data.title === 'string' ? data.title : ''

		// carry the social image's dimensions on `meta` so embeds (e.g. Vimeo/YouTube) can size
		// themselves to the content's real aspect ratio instead of staying letterboxed
		if (typeof data.imageWidth === 'number') asset.meta.imageWidth = data.imageWidth
		if (typeof data.imageHeight === 'number') asset.meta.imageHeight = data.imageHeight
	} catch (e) {
		console.error(e)
	}

	return asset
}
