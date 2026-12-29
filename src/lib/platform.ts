export const isMobile =
  typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

/** True when the page runs inside the Tauri webview rather than a plain browser. */
export const isTauri =
  typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

/**
 * In-app updates use Tauri's updater plugin, which only supports desktop.
 * Dev builds are excluded so `tauri dev` never replaces itself with a release.
 */
export const canSelfUpdate = isTauri && !isMobile && import.meta.env.PROD;
