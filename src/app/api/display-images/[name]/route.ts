import { servePublicFile } from '@/lib/serve-public-file'

export const dynamic = 'force-dynamic'

/**
 * 固定文件名的头像 / favicon 读取入口。
 *
 * 为什么不直接走 /data/images/avatar：
 * Next 会把构建时已存在的 public 文件收进静态清单，优先于 /data/[...path] 路由，
 * 于是 cache-control / content-type 会退回 Next 默认值。放到 /api 下可以保证
 * 始终走运行时路由，no-cache 与字节嗅探都生效。
 */
export async function GET(_request: Request, { params }: { params: Promise<{ name: string }> }) {
	const { name } = await params
	if (name !== 'avatar' && name !== 'favicon') {
		return new Response('Not found', { status: 404 })
	}
	return servePublicFile('data', ['images', name])
}
