export const MAX_IMAGE_UPLOAD_BYTES = 10 * 1024 * 1024
export const MAX_VIDEO_UPLOAD_BYTES = 50 * 1024 * 1024

export function getUploadSizeLimit(contentType: string): number | undefined {
	const mediaType = contentType.split(';', 1)[0].trim().toLowerCase()
	if (/^image\/[a-z0-9][a-z0-9.+-]*$/.test(mediaType)) return MAX_IMAGE_UPLOAD_BYTES
	if (/^video\/[a-z0-9][a-z0-9.+-]*$/.test(mediaType)) return MAX_VIDEO_UPLOAD_BYTES
	return undefined
}
