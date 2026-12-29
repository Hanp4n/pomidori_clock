import { useCallback, useEffect, useReducer, useRef, useState } from 'react'
import { check, type Update } from '@tauri-apps/plugin-updater'
import { relaunch } from '@tauri-apps/plugin-process'
import { getVersion } from '@tauri-apps/api/app'
import { canSelfUpdate, isTauri } from '@/lib/platform'
import { toast } from '@/hooks/use-toast'
import {
  initialUpdaterState,
  updaterReducer,
  type UpdateInfo,
  type UpdaterAction,
} from '@/context/updates/update-state'

const INITIAL_CHECK_DELAY_MS = 4000
const CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000
const CHECK_TIMEOUT_MS = 20_000

const errorMessage = (error: unknown) => (error instanceof Error ? error.message : String(error))

/**
 * Watches for desktop app updates and drives the download/install/relaunch
 * flow. The button stays hidden until an update is actually available.
 */
export function useUpdater({ pauseTimer }: { pauseTimer?: () => void } = {}) {
  const [state, dispatch] = useReducer(updaterReducer, initialUpdaterState)
  const [currentVersion, setCurrentVersion] = useState<string | null>(null)

  // Mirrors the reducer state synchronously so async callbacks can read the
  // latest status without waiting for a re-render.
  const stateRef = useRef(state)
  const updateRef = useRef<Update | null>(null)
  const checkingRef = useRef(false)
  const mountedRef = useRef(true)
  const pauseTimerRef = useRef(pauseTimer)

  useEffect(() => {
    pauseTimerRef.current = pauseTimer
  }, [pauseTimer])

  const send = useCallback((action: UpdaterAction) => {
    stateRef.current = updaterReducer(stateRef.current, action)
    dispatch(action)
  }, [])

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      const pending = updateRef.current
      updateRef.current = null
      void pending?.close().catch(() => {})
    }
  }, [])

  useEffect(() => {
    if (!isTauri) return
    let cancelled = false
    getVersion()
      .then(version => { if (!cancelled) setCurrentVersion(version) })
      .catch(() => {})
    return () => { cancelled = true }
  }, [])

  const runCheck = useCallback(async (manual: boolean, force = false) => {
    if (!canSelfUpdate) return
    const current = stateRef.current
    if (
      checkingRef.current ||
      current.status === 'checking' ||
      current.status === 'downloading' ||
      current.status === 'installing' ||
      current.status === 'restarting'
    ) {
      return
    }
    // An update is already known: just reopen its dialog instead of re-fetching.
    if (!force && current.update && current.status !== 'uptodate') {
      if (manual) send({ type: 'dialog-open' })
      return
    }
    if (force) {
      // A previous install attempt closed the handle; fetch a fresh one.
      const previous = updateRef.current
      updateRef.current = null
      void previous?.close().catch(() => {})
    }

    checkingRef.current = true
    send({ type: 'check-started', openDialog: manual })
    try {
      const next = await check({ timeout: CHECK_TIMEOUT_MS })
      if (!mountedRef.current) {
        void next?.close().catch(() => {})
        return
      }
      if (next) {
        updateRef.current = next
        const info: UpdateInfo = {
          version: next.version,
          currentVersion: next.currentVersion,
          date: next.date,
          body: next.body,
        }
        send({ type: 'update-found', update: info })
      } else {
        send({ type: 'up-to-date' })
      }
    } catch (error) {
      if (!manual) console.warn('Update check failed', error)
      send({ type: 'check-failed', error: errorMessage(error), showError: manual })
    } finally {
      checkingRef.current = false
    }
  }, [send])

  // Check shortly after startup and then periodically, so a published release
  // turns into a visible button without the user having to look for it.
  useEffect(() => {
    if (!canSelfUpdate) return
    const first = window.setTimeout(() => { void runCheck(false) }, INITIAL_CHECK_DELAY_MS)
    const interval = window.setInterval(() => { void runCheck(false) }, CHECK_INTERVAL_MS)
    return () => {
      window.clearTimeout(first)
      window.clearInterval(interval)
    }
  }, [runCheck])

  const checkForUpdates = useCallback(() => { void runCheck(true) }, [runCheck])

  // Used by the dialog's "Try again" button after a failed check or install.
  const retry = useCallback(() => {
    const hadUpdate = stateRef.current.update !== null && stateRef.current.status === 'error'
    void runCheck(true, hadUpdate)
  }, [runCheck])

  const openDialog = useCallback(() => { send({ type: 'dialog-open' }) }, [send])

  const closeDialog = useCallback(() => { send({ type: 'dialog-close' }) }, [send])

  const startUpdate = useCallback(async () => {
    const update = updateRef.current
    const current = stateRef.current
    if (!update || current.status === 'downloading' || current.status === 'installing' || current.status === 'restarting') {
      return
    }

    // Installing restarts the app; pause the timer so a running pomodoro is not lost.
    pauseTimerRef.current?.()
    send({ type: 'download-started' })
    try {
      await update.downloadAndInstall(event => {
        if (!mountedRef.current) return
        if (event.event === 'Started') {
          send({ type: 'download-total', total: event.data.contentLength ?? null })
        } else if (event.event === 'Progress') {
          send({ type: 'download-progress', chunkLength: event.data.chunkLength })
        } else if (event.event === 'Finished') {
          send({ type: 'installing' })
        }
      })
      // Windows exits into the installer here, so this mostly runs on macOS/Linux.
      updateRef.current = null
      void update.close().catch(() => {})
      if (mountedRef.current) send({ type: 'installed' })
    } catch (error) {
      console.error('Update installation failed', error)
      updateRef.current = null
      void update.close().catch(() => {})
      if (mountedRef.current) send({ type: 'install-failed', error: errorMessage(error) })
    }
  }, [send])

  const restart = useCallback(async () => {
    try {
      await relaunch()
    } catch (error) {
      toast({
        title: 'Could not restart the app',
        description: `${errorMessage(error)} Close and reopen Pomidori Clock to finish updating.`,
      })
    }
  }, [])

  return {
    ...state,
    currentVersion,
    supported: canSelfUpdate,
    checkForUpdates,
    retry,
    openDialog,
    closeDialog,
    startUpdate,
    restart,
  }
}
