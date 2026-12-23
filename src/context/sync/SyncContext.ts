import { createContext } from "react";
import type { PurgeCounts } from "./purge";

export type SyncStatus = 'idle' | 'syncing' | 'error';
export interface SyncContextValue {
  status: SyncStatus;
  lastSyncedAt: Date | null;
  sync: () => Promise<void>;
  remoteChanges: RemoteChanges[];
  setRemoteChanges: (changes: RemoteChanges[]) => void;
  notifyRemoteChange: (tableName: string, isRemoteSynced: boolean) => RemoteChanges[];
  /** What a purge with this cutoff would delete. */
  previewPurge: (cutoff: string | null) => Promise<PurgeCounts>;
  /** Permanently deletes tombstones (and aged-out sessions) locally and remotely. */
  purgeDeleted: (cutoff: string | null) => Promise<PurgeCounts>;
}
export interface RemoteChanges {
  table: string,
  remoteSynced: boolean
}

export const SyncContext = createContext<SyncContextValue | null>(null);
