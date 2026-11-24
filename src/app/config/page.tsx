'use client'

import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { useAuthStore } from '@/hooks/use-auth'
import { useConfigStore } from '@/app/(home)/stores/config-store'
import { useTransitionNavigate } from '@/hooks/use-page-transition'
import { LoginModal } from '@/components/login-modal'
import { hashFileSHA256 } from '@/lib/file-utils'
import { pushDisplayImages, type ArtImage } from './services/push-display-images'

/**
 * 首页展示图片编辑器。
 *
 * 旧版完整 config 界面（文字 / 主题 / 社交按钮 / 开关项）已归档到
 * archive/legacy-config-20261124/，这里只保留仍在使用的图片：
 *   - favicon
 *   - 头像
 *   - 首页 Art 展示图
 *
 * 保存接口只改写 site-content.json 的 artImages / currentArtImageId，
 * 其它字段原样保留。
 */

type PendingFile = { file: File; previewUrl: string }

const MAX_FILE_BYTES = 10 * 1024 * 1024
const ART_EXT = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif', 'avif'])
const EXT_BY_TYPE: Record<string, string> = {
	'image/png': 'png',
	'image/jpeg': 'jpg',
	'image/webp': 'webp',
	'image/gif': 'gif',
	'image/avif': 'avif'
}

const btnBase = 'border bg-transparent px-4 py-2 text-xs tracking-[0.15em] transition-colors disabled:opacity-40'
const btnStyle = { borderColor: 'var(--color-border)', color: '#888' }

function SectionHeader({ children }: { children: React.ReactNode }) {
	return (
		<div className='mb-4 border-t pt-6 text-[9px] tracking-[0.35em]' style={{ color: '#444', borderColor: 'var(--color-border)' }}>
			{'// '}
			{children}
		</div>
	)
}

function fileExt(file: File): string {
	const byType = EXT_BY_TYPE[file.type]
	if (byType) return byType
	const byName = file.name.split('.').pop()?.toLowerCase()
	if (byName && ART_EXT.has(byName)) return byName === 'jpeg' ? 'jpg' : byName
	return 'png'
}

function checkFile(file: File): boolean {
	if (!file.type.startsWith('image/')) {
		toast.error(`${file.name} 不是图片文件`)
		return false
	}
	if (file.size > MAX_FILE_BYTES) {
		toast.error(`${file.name} 超过 10MB`)
		return false
	}
	return true
}

export default function DisplayImagesPage() {
	const { isAuth, login } = useAuthStore()
	const { siteContent, setSiteContent, loaded } = useConfigStore()
	const navigate = useTransitionNavigate()

	const [artImages, setArtImages] = useState<ArtImage[]>([])
	const [currentArtImageId, setCurrentArtImageId] = useState('')
	const [originalIds, setOriginalIds] = useState<string[]>([])
	const [uploads, setUploads] = useState<Record<string, PendingFile>>({})
	const [avatarItem, setAvatarItem] = useState<PendingFile | null>(null)
	const [faviconItem, setFaviconItem] = useState<PendingFile | null>(null)
	const [artUrlInput, setArtUrlInput] = useState('')
	const [showLogin, setShowLogin] = useState(false)
	const [isSaving, setIsSaving] = useState(false)

	const initialized = useRef(false)
	const avatarInputRef = useRef<HTMLInputElement>(null)
	const faviconInputRef = useRef<HTMLInputElement>(null)
	const artInputRef = useRef<HTMLInputElement>(null)
	const objectUrls = useRef<Set<string>>(new Set())

	const trackUrl = (url: string) => {
		objectUrls.current.add(url)
		return url
	}
	const releaseUrl = (url: string) => {
		URL.revokeObjectURL(url)
		objectUrls.current.delete(url)
	}
	const releaseAll = () => {
		objectUrls.current.forEach(url => URL.revokeObjectURL(url))
		objectUrls.current.clear()
	}

	// 等 config-store 从 /data/site/site-content.json 加载完成后再灌入表单
	useEffect(() => {
		if (!loaded || initialized.current) return
		initialized.current = true
		const imgs = (siteContent.artImages ?? []).map(item => ({ id: item.id, url: item.url }))
		setArtImages(imgs)
		setCurrentArtImageId(siteContent.currentArtImageId || imgs[0]?.id || '')
		setOriginalIds(imgs.map(item => item.id))
	}, [loaded, siteContent])

	useEffect(() => {
		return () => releaseAll()
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [])

	const handleBrandingSelect = (kind: 'avatar' | 'favicon') => (e: React.ChangeEvent<HTMLInputElement>) => {
		const file = e.target.files?.[0]
		if (!file) return
		if (!checkFile(file)) return
		const next = { file, previewUrl: trackUrl(URL.createObjectURL(file)) }
		if (kind === 'avatar') {
			if (avatarItem) releaseUrl(avatarItem.previewUrl)
			setAvatarItem(next)
		} else {
			if (faviconItem) releaseUrl(faviconItem.previewUrl)
			setFaviconItem(next)
		}
		if (e.currentTarget) e.currentTarget.value = ''
	}

	const handleArtFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
		const files = Array.from(e.target.files || [])
		if (files.length === 0) return

		const seen = new Set(Object.keys(uploads))
		for (const file of files) {
			if (!checkFile(file)) continue
			const hash = await hashFileSHA256(file)
			const id = hash
			if (seen.has(id)) continue
			seen.add(id)

			const url = `/data/images/art/${id}.${fileExt(file)}`
			const previewUrl = trackUrl(URL.createObjectURL(file))

			setUploads(prev => (prev[id] ? prev : { ...prev, [id]: { file, previewUrl } }))
			setArtImages(prev => (prev.some(item => item.id === id) ? prev : [...prev, { id, url }]))
			setCurrentArtImageId(prev => prev || id)
		}

		if (e.currentTarget) e.currentTarget.value = ''
	}

	const handleAddUrl = () => {
		const url = artUrlInput.trim()
		if (!url) {
			toast.error('请输入图片 URL')
			return
		}
		if (!/^(https?:\/\/|\/)/i.test(url)) {
			toast.error('请输入 http(s):// 或 / 开头的地址')
			return
		}
		const id = `url-${Date.now()}`
		setArtImages(prev => [...prev, { id, url }])
		setCurrentArtImageId(prev => prev || id)
		setArtUrlInput('')
	}

	const handleRemoveArt = (id: string) => {
		const pending = uploads[id]
		if (pending) {
			releaseUrl(pending.previewUrl)
			setUploads(prev => {
				const next = { ...prev }
				delete next[id]
				return next
			})
		}
		const remaining = artImages.filter(item => item.id !== id)
		setArtImages(remaining)
		setCurrentArtImageId(prev => (prev === id ? remaining[0]?.id || '' : prev))
	}

	const doSave = async () => {
		if (isSaving) return
		setIsSaving(true)
		try {
			const pendingUploads: Record<string, File> = {}
			for (const [id, item] of Object.entries(uploads)) {
				if (artImages.some(image => image.id === id)) pendingUploads[id] = item.file
			}
			const removedIds = originalIds.filter(id => !artImages.some(item => item.id === id))

			const res = await pushDisplayImages({
				avatar: avatarItem?.file ?? null,
				favicon: faviconItem?.file ?? null,
				artImages,
				currentArtImageId: currentArtImageId || artImages[0]?.id || '',
				uploads: pendingUploads,
				removedIds
			})

			setSiteContent({ ...siteContent, artImages: res.artImages, currentArtImageId: res.currentArtImageId })
			releaseAll()
			setUploads({})
			setAvatarItem(null)
			setFaviconItem(null)
			navigate('/')
		} catch (error: any) {
			console.error('Failed to save display images:', error)
			toast.error(`保存失败: ${error?.message || '未知错误'}`)
		} finally {
			setIsSaving(false)
		}
	}

	const handleSaveClick = () => {
		if (!isAuth) {
			setShowLogin(true)
			return
		}
		void doSave()
	}

	const handleLoginAndSave = async (password: string) => {
		const ok = await login(password)
		if (ok) {
			setShowLogin(false)
			await doSave()
		}
		return ok
	}

	return (
		<>
			<LoginModal open={showLogin} onClose={() => setShowLogin(false)} onLogin={handleLoginAndSave} />

			<div className='flex flex-col gap-8 px-10 py-8'>
				<div className='flex items-center justify-between' style={{ animation: 'hud-row-in 0.4s ease both' }}>
					<div className='flex items-baseline gap-4'>
						<span className='text-[9px] tracking-[0.35em]' style={{ color: '#444' }}>
							{'// DISPLAY_IMAGES'}
						</span>
						<span className='text-xs tracking-[0.15em]' style={{ color: 'var(--color-brand)' }}>
							首页展示图片
						</span>
					</div>
					<div className='flex gap-2'>
						<button className={`${btnBase} hover:border-[var(--color-brand)] hover:text-white`} style={btnStyle} onClick={() => navigate('/')} disabled={isSaving}>
							&gt; 返回
						</button>
						<button
							className={`${btnBase} hover:bg-[rgba(167,139,250,0.1)]`}
							style={{ borderColor: 'var(--color-brand)', color: 'var(--color-brand)' }}
							onClick={handleSaveClick}
							disabled={isSaving}>
							&gt; {isSaving ? '保存中...' : isAuth ? '保存' : '登录/保存'}
						</button>
					</div>
				</div>

				<div className='hud-skin space-y-8' style={{ animation: 'hud-row-in 0.4s ease both' }}>
					<div>
						<SectionHeader>BRANDING</SectionHeader>
						<div className='grid grid-cols-2 gap-4'>
							<div>
								<label className='mb-2 block text-[10px] tracking-[0.2em] text-[#555]'>Favicon</label>
								<input ref={faviconInputRef} type='file' accept='image/*' className='hidden' onChange={handleBrandingSelect('favicon')} />
								<div
									className='group relative h-20 w-20 cursor-pointer overflow-hidden rounded-lg border bg-white/5'
									style={{ borderColor: 'var(--color-border)' }}
									onClick={() => faviconInputRef.current?.click()}>
									<img src={faviconItem?.previewUrl ?? '/api/display-images/favicon'} alt='favicon' className='h-full w-full object-cover' />
									<div className='pointer-events-none absolute inset-0 flex items-center justify-center rounded-lg bg-black/40 opacity-0 transition-opacity group-hover:opacity-100'>
										<span className='text-xs text-white'>更换</span>
									</div>
								</div>
							</div>
							<div>
								<label className='mb-2 block text-[10px] tracking-[0.2em] text-[#555]'>Avatar</label>
								<input ref={avatarInputRef} type='file' accept='image/*' className='hidden' onChange={handleBrandingSelect('avatar')} />
								<div
									className='group relative h-20 w-20 cursor-pointer overflow-hidden rounded-full border bg-white/5'
									style={{ borderColor: 'var(--color-border)' }}
									onClick={() => avatarInputRef.current?.click()}>
									<img src={avatarItem?.previewUrl ?? '/api/display-images/avatar'} alt='avatar' className='h-full w-full object-cover' />
									<div className='pointer-events-none absolute inset-0 flex items-center justify-center rounded-full bg-black/40 opacity-0 transition-opacity group-hover:opacity-100'>
										<span className='text-xs text-white'>更换</span>
									</div>
								</div>
							</div>
						</div>
					</div>

					<div>
						<SectionHeader>ART_IMAGES</SectionHeader>
						<input ref={artInputRef} type='file' accept='image/*' multiple className='hidden' onChange={handleArtFiles} />
						{artImages.length === 0 && (
							<p className='mb-2 text-xs' style={{ color: '#555' }}>
								还没有展示图，点击下方「+」添加；未配置时首页回退到 /images/art/cat.png。
							</p>
						)}
						<div className='grid grid-cols-4 gap-3 max-sm:grid-cols-3'>
							{artImages.map(item => {
								const pending = uploads[item.id]
								const src = pending?.previewUrl ?? item.url
								const isActive = currentArtImageId === item.id
								return (
									<div key={item.id} className='group relative'>
										<button
											type='button'
											onClick={() => setCurrentArtImageId(item.id)}
											className={`block w-full overflow-hidden rounded-lg border bg-white/5 transition-all ${isActive ? 'ring-brand shadow-md ring-2' : 'hover:border-brand/60'}`}
											style={{ borderColor: 'var(--color-border)' }}>
											<img src={src} alt='art preview' className='h-24 w-full object-cover' />
										</button>
										{isActive && (
											<span className='bg-brand pointer-events-none absolute top-1 left-1 rounded-full px-2 py-0.5 text-[10px] text-white shadow'>当前使用</span>
										)}
										<button
											type='button'
											onClick={() => handleRemoveArt(item.id)}
											className='text-secondary absolute top-1 right-1 hidden rounded-full border bg-black/70 px-1.5 py-0.5 text-[10px] group-hover:block'
											style={{ borderColor: 'var(--color-border)' }}>
											删除
										</button>
									</div>
								)
							})}
							<div className='flex items-center justify-center'>
								<button
									type='button'
									onClick={() => artInputRef.current?.click()}
									className='hover:border-brand/60 flex h-24 w-full items-center justify-center rounded-lg border border-dashed bg-transparent text-2xl text-gray-400 transition-colors hover:bg-white/5'
									style={{ borderColor: 'var(--color-border)' }}>
									+
								</button>
							</div>
						</div>
						<div className='mt-3 flex gap-2'>
							<input
								type='url'
								value={artUrlInput}
								onChange={e => setArtUrlInput(e.target.value)}
								onKeyDown={e => {
									if (e.key === 'Enter') {
										e.preventDefault()
										handleAddUrl()
									}
								}}
								placeholder='输入外链图片 URL'
								className='bg-secondary/10 flex-1 rounded-lg border px-3 py-1.5 text-xs'
							/>
							<button
								type='button'
								onClick={handleAddUrl}
								className='rounded-lg border bg-transparent px-3 py-1.5 text-xs transition-colors hover:border-[var(--color-brand)] hover:text-white'
								style={{ borderColor: 'var(--color-border)', color: '#888' }}>
								添加 URL
							</button>
						</div>
					</div>

					<p className='border-t pt-4 text-[10px] leading-relaxed tracking-[0.08em]' style={{ borderColor: 'var(--color-border)', color: '#4a4a4a' }}>
						只保存 favicon、头像与首页 Art 图；meta / 主题色 / 社交按钮等字段保持原样。
						新图写入 /data/images/，单张上限 10MB，建议先用 /image-toolbox 压到 1600px WebP。
					</p>
				</div>
			</div>
		</>
	)
}
