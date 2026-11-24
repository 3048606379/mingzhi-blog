import path from 'path'
import fs from 'fs/promises'

/**
 * Runtime fallback for serving files under public/.
 *
 * In production (`next start`) Next.js only serves public/ files that existed
 * at build time — files written later by the admin APIs (new blog posts, site
 * config, uploaded images) would 404. Route handlers under /blogs/[...path]
 * and /data/[...path] call this to read those files straight from disk.
 */

const PUBLIC_DIR = path.join(process.cwd(), 'public')

// 固定文件名的图片会原地覆盖，必须每次回源，不能用长缓存。
// 故意不带扩展名：next.config 的 headers() 会给所有 .png/.jpg 等静态图片加 7 天缓存，
// 而这两个文件是原地覆盖的，必须绕开那条规则，缓存头由 /data/[...path] 自己返回。
const FIXED_NAME_ASSETS = new Set(['avatar', 'favicon'])

/** 按真实字节判断图片类型，避免扩展名与实际内容不一致时 Content-Type 出错 */
function sniffImageMime(data: Uint8Array): string | null {
	if (data.length >= 8 && data[0] === 0x89 && data[1] === 0x50 && data[2] === 0x4e && data[3] === 0x47) return 'image/png'
	if (data.length >= 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) return 'image/jpeg'
	if (data.length >= 12 && String.fromCharCode(...data.subarray(0, 4)) === 'RIFF' && String.fromCharCode(...data.subarray(8, 12)) === 'WEBP') return 'image/webp'
	if (data.length >= 6 && (String.fromCharCode(...data.subarray(0, 6)) === 'GIF87a' || String.fromCharCode(...data.subarray(0, 6)) === 'GIF89a')) return 'image/gif'
	if (data.length >= 12 && String.fromCharCode(...data.subarray(4, 12)) === 'ftypavif') return 'image/avif'
	return null
}

const CONTENT_TYPES: Record<string, string> = {
	'.md': 'text/markdown; charset=utf-8',
	'.json': 'application/json; charset=utf-8',
	'.webp': 'image/webp',
	'.png': 'image/png',
	'.jpg': 'image/jpeg',
	'.jpeg': 'image/jpeg',
	'.gif': 'image/gif',
	'.avif': 'image/avif',
	'.svg': 'image/svg+xml',
	'.mp3': 'audio/mpeg',
	'.wav': 'audio/wav'
}

export async function servePublicFile(subdir: string, segments: string[]): Promise<Response> {
	const baseDir = path.join(PUBLIC_DIR, subdir)
	const filePath = path.join(baseDir, ...segments)

	// reject path traversal outside public/<subdir>
	if (filePath !== baseDir && !filePath.startsWith(baseDir + path.sep)) {
		return new Response('Not found', { status: 404 })
	}

	try {
		const data = await fs.readFile(filePath)
		const ext = path.extname(filePath).toLowerCase()
		const isText = ext === '.md' || ext === '.json'
		// avatar/favicon keep a fixed name and get overwritten in place — never long-cache them
		const noCache = isText || FIXED_NAME_ASSETS.has(path.basename(filePath))
		return new Response(new Uint8Array(data), {
			headers: {
				'Content-Type': sniffImageMime(data) ?? CONTENT_TYPES[ext] ?? 'application/octet-stream',
				// markdown/json/fixed-name images get edited in place — always revalidate.
				// binary assets are content-hash named — safe to cache forever.
				'Cache-Control': noCache ? 'no-cache' : 'public, max-age=31536000, immutable'
			}
		})
	} catch {
		return new Response('Not found', { status: 404 })
	}
}
