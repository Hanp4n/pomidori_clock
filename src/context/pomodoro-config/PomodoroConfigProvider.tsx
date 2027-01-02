import React, { useCallback, useEffect, useState } from 'react';
import type { LocalPomodoroConfig } from '@/db/schema.sqlite';
import { useDb } from '../db/DbHook';
import { useAuth } from '../auth/AuthHook';
import { useSync } from '../sync/SyncHook';
import { createPomodoroConfig as createConfigOp, updatePomodoroConfig as updateConfigOp, getOperation } from '@/db/local-agnostic-operations';
import { notifyLocalChange } from '../sync/sync-bus';
import { PomodoroConfigContext, type NewPomodoroConfigInput } from './PomodoroConfigContext';
import { pickConfigRow } from './select-config';
import {
  addPreset as addPresetToList,
  deletePreset as deletePresetFromList,
  ensurePresets,
  findActivePreset,
  makePreset,
  parsePresets,
  presetTimes,
  serializePresets,
  updatePreset as updatePresetInList,
  type PomodoroPresetInput,
} from './presets';

const CONFIG_COLUMNS = 'id, user_id, focus_time, short_break_time, long_break_time, long_break_count, focus_auto, break_auto, sound_enabled, restart_on_task_switch, presets, active_preset_id, created_at, updated_at, deleted_at, is_synced';

export function PomodoroConfigProvider({ children }: { children: React.ReactNode }) {
  const db = useDb();
  const { user, localUserId, status: authStatus } = useAuth();
  const { sync, remoteChanges, setRemoteChanges, notifyRemoteChange } = useSync();
  const [config, setConfig] = useState<LocalPomodoroConfig | null>(null);

  // Config is a singleton per account, but sync merges rows by id and every
  // device/install used to mint its own row, so accounts ended up with dozens.
  // Keep the picked row and tombstone the rest: soft deletes ride the normal
  // sync, so the cleanup reaches Supabase and every other device.
  const collapseConfigRows = useCallback(async (
    rows: LocalPomodoroConfig[],
  ): Promise<LocalPomodoroConfig | null> => {
    const winner = pickConfigRow(rows);
    if (!db || !winner || rows.length < 2) return winner;

    for (const row of rows) {
      if (row.id === winner.id) continue;
      const operation = getOperation(
        'PomodoroConfig',
        authStatus === 'guest' ? 'HARD_DELETE' : 'SOFT_DELETE',
      )(row);
      await db.execute(operation.sql, operation.values);
    }
    notifyLocalChange('PomodoroConfig');
    return winner;
  }, [db, authStatus]);

  const fetchConfig = useCallback(async (): Promise<LocalPomodoroConfig | null> => {
    if (!db || !user) return null;
    const rows = await db.select<LocalPomodoroConfig[]>(
      `SELECT ${CONFIG_COLUMNS} FROM PomodoroConfig WHERE user_id = $1 AND deleted_at IS NULL`,
      [user.id],
    );
    return collapseConfigRows(rows);
  }, [db, user, collapseConfigRows]);

  const persistUpdated = useCallback(async (updated: LocalPomodoroConfig) => {
    if (!db) { console.error('update skipped: db unavailable'); return; }
    const { sql, values } = updateConfigOp(updated);
    await db.execute(sql, values);
    notifyLocalChange("PomodoroConfig");
    setConfig(updated);
  }, [db]);

  // Legacy rows have no presets yet. Seed one from their current timer values
  // and keep the active pointer valid so consumers can always show a name.
  const normalizeConfig = useCallback(async (row: LocalPomodoroConfig): Promise<LocalPomodoroConfig> => {
    const state = ensurePresets(row);
    if (!state.changed) return row;
    const updated: LocalPomodoroConfig = {
      ...row,
      presets: serializePresets(state.presets),
      active_preset_id: state.activePresetId,
      updated_at: new Date().toISOString(),
      is_synced: 0,
    };
    await persistUpdated(updated);
    return updated;
  }, [persistUpdated]);

  const refreshConfig = useCallback(async (): Promise<LocalPomodoroConfig | null> => {
    const fetched = await fetchConfig();
    if (!fetched) {
      setConfig(null);
      return null;
    }
    const normalized = await normalizeConfig(fetched);
    setConfig(normalized);
    return normalized;
  }, [fetchConfig, normalizeConfig]);

  const addConfig = useCallback(async (input: NewPomodoroConfigInput) => {
    if (!db) { console.error('addConfig skipped: db unavailable'); return; }
    if (!localUserId) return;

    // One timestamp for both fields: pickConfigRow treats updated_at >
    // created_at as "edited by the user", and a millisecond write skew is not
    // an edit.
    const now = new Date().toISOString();
    const times = {
      focus_time: input.focus_time ?? 52,
      short_break_time: input.short_break_time ?? 17,
      long_break_time: input.long_break_time ?? 20,
      long_break_count: input.long_break_count ?? 4,
    };
    const preset = makePreset({ name: 'Default', ...times });
    const newConfig: LocalPomodoroConfig = {
      id: crypto.randomUUID(),
      user_id: localUserId,
      ...times,
      focus_auto: input.focus_auto ?? 0,
      break_auto: input.break_auto ?? 0,
      sound_enabled: input.sound_enabled ?? 1,
      restart_on_task_switch: input.restart_on_task_switch ?? 1,
      presets: serializePresets([preset]),
      active_preset_id: preset.id,
      created_at: now,
      updated_at: now,
      deleted_at: null,
      is_synced: 0,
    };

    const { sql, values } = createConfigOp(newConfig);
    await db.execute(sql, values);
    notifyLocalChange("PomodoroConfig");

    setConfig(newConfig);
  }, [db, localUserId]);

  const updateConfig = useCallback(async (input: NewPomodoroConfigInput) => {
    if (!db) { console.error('updateConfig skipped: db unavailable'); return; }
    if (!config) return;

    const updated: LocalPomodoroConfig = {
      ...config,
      focus_time: input.focus_time ?? config.focus_time,
      short_break_time: input.short_break_time ?? config.short_break_time,
      long_break_time: input.long_break_time ?? config.long_break_time,
      long_break_count: input.long_break_count ?? config.long_break_count,
      focus_auto: input.focus_auto ?? config.focus_auto,
      break_auto: input.break_auto ?? config.break_auto,
      sound_enabled: input.sound_enabled ?? config.sound_enabled,
      restart_on_task_switch: input.restart_on_task_switch ?? config.restart_on_task_switch,
      updated_at: new Date().toISOString(),
      is_synced: 0,
    };

    await persistUpdated(updated);
  }, [db, config, persistUpdated]);

  const createPreset = useCallback(async (input: PomodoroPresetInput) => {
    if (!config) return;
    const state = ensurePresets(config);
    const { presets: nextPresets, preset } = addPresetToList(state.presets, input);
    const updated: LocalPomodoroConfig = {
      ...config,
      ...presetTimes(preset),
      presets: serializePresets(nextPresets),
      active_preset_id: preset.id,
      updated_at: new Date().toISOString(),
      is_synced: 0,
    };
    await persistUpdated(updated);
  }, [config, persistUpdated]);

  const updatePreset = useCallback(async (id: string, input: PomodoroPresetInput) => {
    if (!config) return;
    const state = ensurePresets(config);
    if (!state.presets.some(preset => preset.id === id)) return;
    const nextPresets = updatePresetInList(state.presets, id, input);
    const updatedPreset = nextPresets.find(preset => preset.id === id)!;
    const updated: LocalPomodoroConfig = {
      ...config,
      ...(state.activePresetId === id ? presetTimes(updatedPreset) : {}),
      presets: serializePresets(nextPresets),
      active_preset_id: state.activePresetId,
      updated_at: new Date().toISOString(),
      is_synced: 0,
    };
    await persistUpdated(updated);
  }, [config, persistUpdated]);

  const deletePreset = useCallback(async (id: string) => {
    if (!config) return;
    const state = ensurePresets(config);
    const result = deletePresetFromList(state.presets, state.activePresetId, id);
    if (result.presets === state.presets) return;
    const active = findActivePreset(result.presets, result.activePresetId)!;
    const updated: LocalPomodoroConfig = {
      ...config,
      ...presetTimes(active),
      presets: serializePresets(result.presets),
      active_preset_id: result.activePresetId,
      updated_at: new Date().toISOString(),
      is_synced: 0,
    };
    await persistUpdated(updated);
  }, [config, persistUpdated]);

  const activatePreset = useCallback(async (id: string) => {
    if (!config) return;
    const state = ensurePresets(config);
    const target = state.presets.find(preset => preset.id === id);
    if (!target) return;
    if (!state.changed && state.activePresetId === id) return;
    const updated: LocalPomodoroConfig = {
      ...config,
      ...presetTimes(target),
      presets: serializePresets(state.presets),
      active_preset_id: id,
      updated_at: new Date().toISOString(),
      is_synced: 0,
    };
    await persistUpdated(updated);
  }, [config, persistUpdated]);

  const deleteConfig = useCallback(async () => {
    if (!db) { console.error('deleteConfig skipped: db unavailable'); return; }
    if (!config) return;
    const deleteType = authStatus === "guest" ? 'HARD_DELETE' : 'SOFT_DELETE';

    const { sql, values } = getOperation("PomodoroConfig", deleteType)(config);
    await db.execute(sql, values);
    notifyLocalChange("PomodoroConfig");

    setConfig(null);
  }, [db, authStatus, config]);

  useEffect(() => {
    // Drop the previous account's row the moment auth leaves it behind —
    // keeping it around leaked one user's config into the next session.
    if (authStatus === 'loading' || !db || !user) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setConfig(null);
      return;
    }
    let cancelled = false;
    const load = async () => {
      try {
        // Pull the account's remote config first. Creating the local default
        // before pulling would mint a second row (different id) that sync
        // merges by id, so devices stay pinned to their own stale row and
        // never see each other's edits.
        if (authStatus !== 'guest') await sync();
        if (cancelled) return;
        // ponytail: the provider owns row creation — no row means create it here
        // so consumers never invent defaults of their own.
        const fetched = await fetchConfig();
        if (cancelled) return;
        if (!fetched) await addConfig({});
        else {
          const normalized = await normalizeConfig(fetched);
          if (!cancelled) setConfig(normalized);
        }
      } catch (err) {
        console.error('Failed to load pomodoro config:', err);
      }
    };
    load();
    return () => { cancelled = true; };
  }, [db, user, authStatus, fetchConfig, addConfig, normalizeConfig, sync]);

  useEffect(() => {
    const configRemoteChanges = remoteChanges.find(remoteChange => remoteChange.table === "PomodoroConfig") ?? null;
    if (configRemoteChanges && !configRemoteChanges.remoteSynced && db) {
      const update = async () => {
        const newRemoteChanges = notifyRemoteChange("PomodoroConfig", true);
        setRemoteChanges([...newRemoteChanges]);
        const fetched = await refreshConfig();
        // A tombstone pushed by another device can delete the last local row.
        // Pulls never recreate rows, so the account would stay config-less
        // until a restart: recreate a default right after the successful pull.
        if (!fetched) await addConfig({});
      };
      update();
    }
  }, [remoteChanges, db, notifyRemoteChange, setRemoteChanges, refreshConfig, addConfig]);

  const presets = parsePresets(config?.presets);
  const activePreset = findActivePreset(presets, config?.active_preset_id ?? null);

  return (
    <PomodoroConfigContext.Provider value={{
      config,
      presets,
      activePresetId: activePreset?.id ?? null,
      activePreset,
      refreshConfig,
      addConfig,
      updateConfig,
      deleteConfig,
      createPreset,
      updatePreset,
      deletePreset,
      activatePreset,
    }}>
      {children}
    </PomodoroConfigContext.Provider>
  );
}

export default PomodoroConfigProvider;
