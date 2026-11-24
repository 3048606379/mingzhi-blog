export type CursorSuccessPayload = {
	/** 视口坐标（通常是点击时的 clientX / clientY） */
	x: number
	y: number
	text?: string
	/** 成功态持续时间，默认 1300ms */
	duration?: number
}

type Listener = (payload: CursorSuccessPayload) => void

const listeners = new Set<Listener>()

/** 触发一次指针成功反馈（十字线 + 方块→勾 + 左上方提示） */
export function showCursorSuccess(payload: CursorSuccessPayload): void {
	listeners.forEach(listener => listener(payload))
}

export function onCursorSuccess(listener: Listener): () => void {
	listeners.add(listener)
	return () => {
		listeners.delete(listener)
	}
}

/** 自定义指针只在 lg（>=1024px）渲染，窄屏退回 toast */
export function isCursorFeedbackAvailable(): boolean {
	if (typeof window === 'undefined') return false
	return window.matchMedia('(min-width: 1024px)').matches
}
