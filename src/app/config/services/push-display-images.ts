import { toast } from 'sonner'
import { fileToBase64NoPrefix } from '@/lib/file-utils'
import { apiFetch } from '@/lib/api-client'

export type ArtImage = { id: string; url: string }

export type PushDisplayImagesParams = {
	/** 只在用户重新选择时才上传；null 表示保持原图 */
	avatar?: File | null
	favicon?: File | null
	/** 保存后的完整 art 列表（新图 + 旧图 + 外链） */
	artImages: ArtImage[]
	currentArtImageId: string
	/** 本次新增、需要落盘的文件，key 必须出现在 artImages 里 */
	uploads: Record<string, File>
	/** 被移除的旧图 id，服务端只会删自己管理的 /data/images/art 文件 */
	removedIds: string[]
}

export async function pushDisplayImages(params: PushDisplayImagesParams): Promise<{ artImages: ArtImage[]; currentArtImageId: string }> {
	const payload: any = {
		artImages: params.artImages,
		currentArtImageId: params.currentArtImageId,
		removedIds: params.removedIds
	}

	if (params.avatar) payload.avatar = { data: await fileToBase64NoPrefix(params.avatar) }
	if (params.favicon) payload.favicon = { data: await fileToBase64NoPrefix(params.favicon) }

	const uploads: Record<string, { data: string }> = {}
	for (const [id, file] of Object.entries(params.uploads)) {
		uploads[id] = { data: await fileToBase64NoPrefix(file) }
	}
	if (Object.keys(uploads).length > 0) payload.uploads = uploads

	const res = await apiFetch('/api/display-images', {
		method: 'PUT',
		body: JSON.stringify(payload)
	})
	const data = await res.json()

	toast.success('保存成功')
	return {
		artImages: data.artImages ?? params.artImages,
		currentArtImageId: data.currentArtImageId ?? params.currentArtImageId
	}
}
