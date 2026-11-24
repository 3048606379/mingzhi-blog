import { NextRequest } from 'next/server'
import { validateAuth } from '@/lib/server-auth'
import { readJson, writeJson } from '@/lib/server-data'
import fs from 'fs/promises'
import path from 'path'

/**
 * 首页展示图片专用接口（取代已归档的 /api/site-content）。
 *
 * 只处理三类图片：
 *   - favicon  → public/data/images/favicon
 *   - avatar   → public/data/images/avatar
 *   - art 图   → public/data/images/art/<id>.<ext>
 *
 * 只改写 site-content.json 里的 artImages / currentArtImageId，
 * 其余字段（meta/theme/socialButtons/...）原样保留，避免误伤旧配置。
 */

const PUBLIC_DIR = path.join(process.cwd(), 'public')
const DISPLAY_DIR = path.join(PUBLIC_DIR, 'data', 'images')
const ART_DIR = path.join(DISPLAY_DIR, 'art')

const MAX_IMAGE_BYTES = 10 * 1024 * 1024
const MAX_TOTAL_BYTES = 40 * 1024 * 1024
const MAX_ART_IMAGES = 60

type ArtImage = { id: string; url: string }

const ID_RE = /^[A-Za-z0-9_-]{1,80}$/
const LOCAL_ART_URL_RE = /^\/data\/images\/art\/([A-Za-z0-9_-]{1,80})\.(png|jpe?g|webp|gif|avif)$/i

/** 只接受真实图片字节，拒绝 svg / html / 脚本等可执行内容。 */
function sniffImageExt(buf: Buffer): string | null {
	if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png'
	if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg'
	if (buf.length >= 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') return 'webp'
	if (buf.length >= 6 && (buf.subarray(0, 6).toString('ascii') === 'GIF87a' || buf.subarray(0, 6).toString('ascii') === 'GIF89a')) return 'gif'
	if (buf.length >= 12 && buf.subarray(4, 12).toString('ascii') === 'ftypavif') return 'avif'
	if (buf.length >= 12 && buf.subarray(4, 12).toString('ascii') === 'ftypavis') return 'avif'
	return null
}

function decodeImage(data: unknown): Buffer | null {
	if (typeof data !== 'string' || data.length === 0) return null
	// base64 解码后大小 ≈ 字符数 * 3 / 4，先按字符数做一次便宜的上限检查
	if (data.length > Math.ceil((MAX_IMAGE_BYTES * 4) / 3) + 16) return null
	const buf = Buffer.from(data, 'base64')
	if (buf.length === 0 || buf.length > MAX_IMAGE_BYTES) return null
	return buf
}

async function writeImage(dir: string, filename: string, buf: Buffer): Promise<void> {
	await fs.mkdir(dir, { recursive: true })
	const target = path.join(dir, filename)
	const tmp = `${target}.${process.pid}.tmp`
	await fs.writeFile(tmp, buf)
	await fs.rename(tmp, target)
}

async function removeImage(url: string): Promise<void> {
	// 只删除本接口自己管理的目录，绝不动 public/images/art 里的源码资产
	const match = url.match(LOCAL_ART_URL_RE)
	if (!match) return
	const target = path.join(ART_DIR, `${match[1]}.${match[2]}`)
	try {
		await fs.unlink(target)
	} catch {
		/* ignore */
	}
}

function normalizeArtImages(input: unknown): ArtImage[] | null {
	if (!Array.isArray(input)) return null
	const list: ArtImage[] = []
	const seen = new Set<string>()
	for (const item of input) {
		if (!item || typeof item !== 'object') return null
		const { id, url } = item as Record<string, unknown>
		if (typeof id !== 'string' || !ID_RE.test(id) || seen.has(id)) return null
		if (typeof url !== 'string' || url.length === 0 || url.length > 2048) return null
		const isLocal = LOCAL_ART_URL_RE.test(url)
		const isLegacy = /^\/images\/art\/[A-Za-z0-9_-]+\.(png|jpe?g|webp|gif|avif)$/i.test(url)
		const isRemote = /^https?:\/\//i.test(url)
		if (!isLocal && !isLegacy && !isRemote) return null
		seen.add(id)
		list.push({ id, url })
	}
	if (list.length > MAX_ART_IMAGES) return null
	return list
}

export async function PUT(request: NextRequest) {
	const authErr = validateAuth(request)
	if (authErr) return authErr

	let body: Record<string, any>
	try {
		body = await request.json()
	} catch {
		return Response.json({ error: '请求体过大或 JSON 格式错误' }, { status: 413 })
	}

	const artImages = normalizeArtImages(body.artImages ?? [])
	if (!artImages) {
		return Response.json({ error: 'artImages 格式不合法' }, { status: 400 })
	}

	const currentArtImageId = typeof body.currentArtImageId === 'string' ? body.currentArtImageId : ''
	if (currentArtImageId && !artImages.some(item => item.id === currentArtImageId)) {
		return Response.json({ error: 'currentArtImageId 不在 artImages 中' }, { status: 400 })
	}

	const uploads: Record<string, unknown> = body.uploads && typeof body.uploads === 'object' ? body.uploads : {}
	const removedIds: string[] = Array.isArray(body.removedIds) ? body.removedIds.filter((id: unknown) => typeof id === 'string') : []

	// 先解码，全部合法再落盘，避免写一半失败
	const decodedArt = new Map<string, { ext: string; buf: Buffer }>()
	let totalBytes = 0
	for (const [id, value] of Object.entries(uploads)) {
		if (!ID_RE.test(id)) return Response.json({ error: '图片 id 不合法' }, { status: 400 })
		const entry = artImages.find(item => item.id === id)
		if (!entry) return Response.json({ error: `上传的图片 ${id} 不在 artImages 中` }, { status: 400 })
		const buf = decodeImage((value as any)?.data)
		if (!buf) return Response.json({ error: '图片为空或超过 10MB' }, { status: 413 })
		const ext = sniffImageExt(buf)
		if (!ext) return Response.json({ error: '仅支持 PNG / JPEG / WebP / GIF / AVIF' }, { status: 415 })
		if (!LOCAL_ART_URL_RE.test(entry.url)) {
			return Response.json({ error: '新上传图片的 URL 必须位于 /data/images/art/' }, { status: 400 })
		}
		totalBytes += buf.length
		if (totalBytes > MAX_TOTAL_BYTES) return Response.json({ error: '单次上传总量超过 40MB' }, { status: 413 })
		decodedArt.set(id, { ext, buf })
	}

	const avatar = body.avatar ? decodeImage(body.avatar.data) : null
	const favicon = body.favicon ? decodeImage(body.favicon.data) : null
	if (body.avatar && !avatar) return Response.json({ error: '头像为空或超过 10MB' }, { status: 413 })
	if (body.favicon && !favicon) return Response.json({ error: 'favicon 为空或超过 10MB' }, { status: 413 })
	if (avatar && !sniffImageExt(avatar)) return Response.json({ error: '头像仅支持 PNG / JPEG / WebP / GIF / AVIF' }, { status: 415 })
	if (favicon && !sniffImageExt(favicon)) return Response.json({ error: 'favicon 仅支持 PNG / JPEG / WebP / GIF / AVIF' }, { status: 415 })

	try {
		const existing = (await readJson<Record<string, any>>('site', 'site-content.json')) ?? {}
		const previousArt: ArtImage[] = Array.isArray(existing.artImages) ? existing.artImages : []

		if (avatar) await writeImage(DISPLAY_DIR, 'avatar', avatar)
		if (favicon) await writeImage(DISPLAY_DIR, 'favicon', favicon)

		for (const [id, { ext, buf }] of decodedArt) {
			const entry = artImages.find(item => item.id === id)!
			// 以真实字节嗅探出的扩展名为准，防止 .png 里塞 jpg / 伪装扩展名
			entry.url = `/data/images/art/${id}.${ext}`
			await writeImage(ART_DIR, `${id}.${ext}`, buf)
		}

		// 删除被移除的、且由本接口管理的 art 文件
		const nextIds = new Set(artImages.map(item => item.id))
		for (const id of removedIds) {
			const old = previousArt.find(item => item.id === id)
			if (old && !nextIds.has(id)) await removeImage(old.url)
		}

		const nextContent = {
			...existing,
			artImages,
			currentArtImageId: currentArtImageId || artImages[0]?.id || ''
		}
		await writeJson('site', 'site-content.json', nextContent)

		return Response.json({
			ok: true,
			artImages,
			currentArtImageId: nextContent.currentArtImageId
		})
	} catch (err: any) {
		console.error('Display images save error:', err)
		return Response.json({ error: err?.message || 'Internal error' }, { status: 500 })
	}
}
