export type UpdaterStatus =
  | 'idle'
  | 'checking'
  | 'available'
  | 'downloading'
  | 'installing'
  | 'restarting'
  | 'uptodate'
  | 'error'

export type UpdateInfo = {
  version: string
  currentVersion: string
  date?: string
  body?: string
}

export type DownloadProgress = {
  downloaded: number
  total: number | null
}

export type UpdaterState = {
  status: UpdaterStatus
  update: UpdateInfo | null
  progress: DownloadProgress | null
  error: string | null
  dialogOpen: boolean
}

export const initialUpdaterState: UpdaterState = {
  status: 'idle',
  update: null,
  progress: null,
  error: null,
  dialogOpen: false,
}

export type UpdaterAction =
  | { type: 'check-started'; openDialog: boolean }
  | { type: 'update-found'; update: UpdateInfo }
  | { type: 'up-to-date' }
  | { type: 'check-failed'; error: string; showError: boolean }
  | { type: 'download-started' }
  | { type: 'download-total'; total: number | null }
  | { type: 'download-progress'; chunkLength: number }
  | { type: 'installing' }
  | { type: 'installed' }
  | { type: 'install-failed'; error: string }
  | { type: 'dialog-open' }
  | { type: 'dialog-close' }

const busy = (status: UpdaterStatus) => status === 'downloading' || status === 'installing'

export function updaterReducer(state: UpdaterState, action: UpdaterAction): UpdaterState {
  switch (action.type) {
    case 'check-started':
      return {
        ...state,
        status: 'checking',
        // Retrying after a failed install starts a fresh check with a new handle.
        update: state.status === 'error' ? null : state.update,
        error: null,
        progress: null,
        dialogOpen: state.dialogOpen || action.openDialog,
      }
    case 'update-found':
      // Never force the dialog open here: the user may have closed it while
      // the check was still in flight, and auto-checks must stay unobtrusive.
      return { ...state, status: 'available', update: action.update, error: null, progress: null }
    case 'up-to-date':
      return { ...state, status: 'uptodate', update: null, error: null, progress: null }
    case 'check-failed':
      // Automatic checks fail silently (offline, GitHub hiccup, ...).
      if (!action.showError) return { ...state, status: state.update ? 'available' : 'idle', error: null }
      return { ...state, status: 'error', error: action.error, progress: null }
    case 'download-started':
      return { ...state, status: 'downloading', progress: { downloaded: 0, total: null }, error: null, dialogOpen: true }
    case 'download-total':
      if (state.status !== 'downloading' || !state.progress) return state
      return {
        ...state,
        progress: { ...state.progress, total: action.total !== null && action.total > 0 ? action.total : null },
      }
    case 'download-progress':
      if (state.status !== 'downloading' || !state.progress) return state
      return { ...state, progress: { ...state.progress, downloaded: state.progress.downloaded + action.chunkLength } }
    case 'installing':
      return state.status === 'downloading' ? { ...state, status: 'installing' } : state
    case 'installed':
      return { ...state, status: 'restarting', progress: null, error: null }
    case 'install-failed':
      return { ...state, status: 'error', error: action.error, progress: null, dialogOpen: true }
    case 'dialog-open':
      return state.dialogOpen ? state : { ...state, dialogOpen: true }
    case 'dialog-close': {
      // The dialog cannot be dismissed mid-download/install.
      if (busy(state.status)) return state
      const reset = state.status === 'error' || state.status === 'uptodate' || state.status === 'checking'
      if (!reset) return { ...state, dialogOpen: false }
      return {
        ...state,
        dialogOpen: false,
        status: state.update ? 'available' : 'idle',
        error: null,
        progress: null,
      }
    }
  }
}

/** 0–100, or null when the server did not send a content length. */
export function progressPercent(progress: DownloadProgress | null): number | null {
  if (!progress || !progress.total || progress.total <= 0) return null
  return Math.min(100, Math.max(0, Math.round((progress.downloaded / progress.total) * 100)))
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  if (bytes < 1024) return `${Math.round(bytes)} B`
  const units = ['KB', 'MB', 'GB']
  let value = bytes / 1024
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit += 1
  }
  return `${value.toFixed(value >= 10 ? 0 : 1)} ${units[unit]}`
}
