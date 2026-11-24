/**
 * Clipboard write with a fallback for non-secure contexts / older browsers.
 * Returns whether the copy actually succeeded.
 */
export async function copyText(text: string): Promise<boolean> {
	try {
		if (typeof navigator !== 'undefined' && navigator.clipboard && window.isSecureContext) {
			await navigator.clipboard.writeText(text)
			return true
		}
	} catch {
		/* fall through to execCommand */
	}

	try {
		const textarea = document.createElement('textarea')
		textarea.value = text
		textarea.setAttribute('readonly', '')
		textarea.style.position = 'fixed'
		textarea.style.top = '-9999px'
		textarea.style.opacity = '0'
		document.body.appendChild(textarea)
		textarea.select()
		const ok = document.execCommand('copy')
		document.body.removeChild(textarea)
		return ok
	} catch {
		return false
	}
}
