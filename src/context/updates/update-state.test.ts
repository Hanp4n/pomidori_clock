import { describe, expect, it } from 'vitest'
import {
  formatBytes,
  initialUpdaterState,
  progressPercent,
  updaterReducer,
  type UpdateInfo,
  type UpdaterAction,
  type UpdaterState,
} from './update-state'

const update: UpdateInfo = {
  version: '1.0.4',
  currentVersion: '1.0.3',
  date: '2026-12-29T10:00:00.000Z',
  body: 'Notes',
}

const run = (state: UpdaterState, ...actions: UpdaterAction[]) => actions.reduce(updaterReducer, state)

describe('updaterReducer', () => {
  it('auto-checks without opening the dialog and surfaces the update', () => {
    const checking = run(initialUpdaterState, { type: 'check-started', openDialog: false })
    expect(checking).toMatchObject({ status: 'checking', dialogOpen: false })

    const found = run(checking, { type: 'update-found', update })
    expect(found).toMatchObject({ status: 'available', update, dialogOpen: false, error: null })
  })

  it('manual checks open the dialog immediately and show up-to-date', () => {
    const found = run(
      initialUpdaterState,
      { type: 'check-started', openDialog: true },
      { type: 'update-found', update },
    )
    expect(found.dialogOpen).toBe(true)

    const uptodate = run(initialUpdaterState, { type: 'check-started', openDialog: true }, { type: 'up-to-date' })
    expect(uptodate).toMatchObject({ status: 'uptodate', update: null, dialogOpen: true })

    const closed = updaterReducer(uptodate, { type: 'dialog-close' })
    expect(closed).toMatchObject({ status: 'idle', dialogOpen: false, error: null })
  })

  it('keeps the dialog closed when the user cancels a manual check', () => {
    const cancelled = updaterReducer(
      run(initialUpdaterState, { type: 'check-started', openDialog: true }),
      { type: 'dialog-close' },
    )
    expect(cancelled).toMatchObject({ status: 'idle', dialogOpen: false })

    const lateResult = updaterReducer(cancelled, { type: 'update-found', update })
    expect(lateResult).toMatchObject({ status: 'available', dialogOpen: false })
  })

  it('hides automatic check failures but shows manual ones', () => {
    const autoFailed = run(
      initialUpdaterState,
      { type: 'check-started', openDialog: false },
      { type: 'check-failed', error: 'offline', showError: false },
    )
    expect(autoFailed).toMatchObject({ status: 'idle', error: null, dialogOpen: false })

    const manualFailed = run(
      initialUpdaterState,
      { type: 'check-started', openDialog: true },
      { type: 'check-failed', error: 'offline', showError: true },
    )
    expect(manualFailed).toMatchObject({ status: 'error', error: 'offline', dialogOpen: true })

    const closed = updaterReducer(manualFailed, { type: 'dialog-close' })
    expect(closed).toMatchObject({ status: 'idle', error: null, dialogOpen: false })
  })

  it('tracks download progress and finishes in the restarting state', () => {
    const available = updaterReducer(initialUpdaterState, { type: 'update-found', update })

    const downloading = run(
      available,
      { type: 'download-started' },
      { type: 'download-total', total: 2048 },
      { type: 'download-progress', chunkLength: 1024 },
    )
    expect(downloading).toMatchObject({
      status: 'downloading',
      dialogOpen: true,
      progress: { downloaded: 1024, total: 2048 },
    })

    // The dialog cannot be dismissed while the download/install is running.
    expect(updaterReducer(downloading, { type: 'dialog-close' })).toBe(downloading)

    const restarted = run(
      downloading,
      { type: 'download-progress', chunkLength: 1024 },
      { type: 'installing' },
      { type: 'installed' },
    )
    expect(restarted).toMatchObject({ status: 'restarting', progress: null, update, dialogOpen: true })

    const closed = updaterReducer(restarted, { type: 'dialog-close' })
    expect(closed).toMatchObject({ status: 'restarting', dialogOpen: false, update })
    expect(updaterReducer(closed, { type: 'dialog-open' }).dialogOpen).toBe(true)
  })

  it('ignores invalid content lengths and impossible transitions', () => {
    const downloading = run(
      initialUpdaterState,
      { type: 'download-started' },
      { type: 'download-total', total: 0 },
      { type: 'installing' },
    )
    expect(downloading.progress).toEqual({ downloaded: 0, total: null })
    expect(downloading.status).toBe('installing')

    // Progress events arriving after install started must not resurrect a bar.
    expect(updaterReducer(downloading, { type: 'download-progress', chunkLength: 10 })).toBe(downloading)
    expect(updaterReducer(initialUpdaterState, { type: 'installing' }).status).toBe('idle')
  })

  it('moves to an error state when installation fails and can retry after closing', () => {
    const failed = run(
      initialUpdaterState,
      { type: 'update-found', update },
      { type: 'dialog-open' },
      { type: 'download-started' },
      { type: 'install-failed', error: 'signature mismatch' },
    )
    expect(failed).toMatchObject({ status: 'error', error: 'signature mismatch', dialogOpen: true, update })

    const closed = updaterReducer(failed, { type: 'dialog-close' })
    expect(closed).toMatchObject({ status: 'available', error: null, dialogOpen: false, update })
  })
})

describe('progress helpers', () => {
  it('computes percentages and handles unknown totals', () => {
    expect(progressPercent(null)).toBeNull()
    expect(progressPercent({ downloaded: 10, total: null })).toBeNull()
    expect(progressPercent({ downloaded: 10, total: 0 })).toBeNull()
    expect(progressPercent({ downloaded: 512, total: 2048 })).toBe(25)
    expect(progressPercent({ downloaded: 4096, total: 2048 })).toBe(100)
  })

  it('formats byte counts', () => {
    expect(formatBytes(0)).toBe('0 B')
    expect(formatBytes(512)).toBe('512 B')
    expect(formatBytes(1536)).toBe('1.5 KB')
    expect(formatBytes(15 * 1024 * 1024)).toBe('15 MB')
    expect(formatBytes(1.5 * 1024 ** 3)).toBe('1.5 GB')
  })
})
