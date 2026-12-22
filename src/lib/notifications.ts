import { isPermissionGranted, requestPermission, sendNotification } from '@tauri-apps/plugin-notification'
import { Command } from '@tauri-apps/plugin-shell'

/** Native OS notification. Shared by the timer and the social toasts. */
export const sendNativeNotification = async (body: string) => {
  try {
    let granted = await isPermissionGranted()
    if (!granted) {
      const perm = await requestPermission()
      granted = perm === 'granted'
    }
    if (!granted) return
    // Shell out to notify-send (reliable on Linux; the Tauri notification plugin silently fails here).
    const isTauri = !!(window as unknown as Record<string, unknown>).__TAURI_INTERNALS__
    if (isTauri) {
      try {
        await Command.create('notify-send', ['-a', 'Pomidori Clock', 'Pomidori Clock 🍅', body]).execute()
      } catch {
        // notify-send is Linux-only; fall back to the Tauri notification plugin on other OSes.
        try {
          sendNotification({ title: 'Pomidori Clock 🍅', body })
        } catch { /* no notification channel available */ }
      }
    } else {
      sendNotification({ title: 'Pomidori Clock 🍅', body })
    }
  } catch {
    try {
      new window.Notification('Pomidori Clock 🍅', { body })
    } catch { /* ignore */ }
  }
}

// Test hook — call `window.testNotify()` from the Tauri WebView DevTools console
;(window as unknown as Record<string, unknown>).testNotify = () =>
  sendNativeNotification('Test notification — if you see this, the plumbing works')
