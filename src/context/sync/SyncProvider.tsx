import { useState, useCallback, useEffect } from 'react';
import { useIsOnline } from '../connectivity/ConnectivityHook';
import { useAuth } from '../auth/AuthHook';
import { pullTable, previewPurge as previewPurgeRows, purgeDeleted as purgeDeletedRows, pushTable } from '@/context/sync/sync-data';
import { EMPTY_PURGE_COUNTS } from '@/context/sync/purge';
import type { SyncableRegistry } from '@/context/sync/sync-diff';
import { useDb } from '../db/DbHook';
import { onLocalChange } from '@/context/sync/sync-bus';
import { supabase } from '@/db/supabase';
import { SyncContext, type RemoteChanges, type SyncStatus } from './SyncContext';
import type { LocalUser } from '@/db/schema.sqlite';

const ALL_TABLES = ['Task', 'Category', 'TaskCategory', 'PomodoroConfig', 'PomodoroSession', 'TimerState'];

// Retry scheduling lives here so a failing pull/push re-runs itself at most
// once per tick — the old status-effect version rescheduled on every
// setStatus transition and piled up overlapping full-table pulls.
const retryTimers: { pull?: ReturnType<typeof setTimeout>, push?: ReturnType<typeof setTimeout> } = {};
const retryRegistry: { pull?: (tables: string[]) => Promise<void>, push?: (tables: string[]) => Promise<void> } = {};

const scheduleRetry = (kind: 'pull' | 'push', tables: string[]) => {
  if (retryTimers[kind]) return;
  retryTimers[kind] = setTimeout(() => {
    retryTimers[kind] = undefined;
    retryRegistry[kind]?.(tables);
  }, 1000);
}

// Serialize pulls and pushes. The 300s timer, realtime events, reconnect and
// provider mounts all fire independently and used to overlap on the same rows.
const chains: Record<'pull' | 'push', Promise<unknown>> = {
  pull: Promise.resolve(),
  push: Promise.resolve(),
};
const serial = <T,>(kind: 'pull' | 'push', task: () => Promise<T>): Promise<T> => {
  const run = chains[kind].then(task, task);
  chains[kind] = run.catch(() => undefined);
  return run;
};

export function SyncProvider({ children }: { children: React.ReactNode }) {
  const isOnline = useIsOnline();
  const { status: authStatus, localUserId, user, setUser, setLocalUserId, setStatus: setAuthStatus, refreshSession } = useAuth();
  const [status, setStatus] = useState<SyncStatus>('idle');
  const [remoteChanges, setRemoteChanges] = useState<RemoteChanges[]>([] as RemoteChanges[]);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);
  const db = useDb();

  const pushTables = useCallback(async (tables: string[] = ALL_TABLES) => {
    if (!db || !isOnline || authStatus !== 'authenticated') return;
    await serial('push', async () => {
      setStatus('syncing');
      try {
        for (const table of tables) {
          const pendingLocalRegistries = await db.select<SyncableRegistry[]>(
            `SELECT * FROM "${table}" WHERE user_id = $1 AND (is_synced = 0 OR deleted_at IS NOT NULL)`,
            [localUserId]
          );
          if (pendingLocalRegistries.length === 0) continue;
          await pushTable(table, pendingLocalRegistries);
        }

        setLastSyncedAt(new Date());
        setStatus('idle');
      } catch (err) {
        setStatus('error');
        console.error("Error pushing: ", err)
        scheduleRetry('push', tables);
      }
    });
  }, [db, isOnline, authStatus, localUserId]);

  const notifyRemoteChange = (tableName: string, isRemoteSynced: boolean, prev: RemoteChanges[] = remoteChanges) => {
    return [
      ...prev.filter(rc => rc.table !== tableName),
      {
        table: tableName,
        remoteSynced: isRemoteSynced
      }
    ]
  }

  const pullFromRemote = useCallback(async (tables: string[] = ALL_TABLES) => {
    if (!db || !isOnline || authStatus !== 'authenticated') return;

    await serial('pull', async () => {
      setStatus('syncing');
      try {
        for (const table of tables) {
          const applied = await pullTable(table, localUserId);
          // Only wake table consumers when rows actually landed locally.
          // Marking unchanged tables on every startup pull re-ran config and
          // timer effects and made the clock flicker between preset and
          // restored time.
          if (!applied) continue;
          setRemoteChanges(prev => [
            ...prev.filter(rc => rc.table !== table),
            { table, remoteSynced: false },
          ]);
        }

        setLastSyncedAt(new Date());
        setStatus('idle');
      } catch (err) {
        setStatus('error')
        console.error("Error pulling: ", err);
        scheduleRetry('pull', tables);
      }
    });
  }, [db, isOnline, authStatus, localUserId]);

  // Keep latest pull/push available to scheduleRetry (set in an effect so the
  // catch blocks never reference the callbacks before their declaration).
  useEffect(() => {
    retryRegistry.pull = pullFromRemote;
    retryRegistry.push = pushTables;
  }, [pullFromRemote, pushTables]);

  const sync = useCallback(async () => {
    if (!db || !isOnline || authStatus !== 'authenticated') {
      return;
    }
    await pullFromRemote();
    await pushTables(ALL_TABLES);
  }, [pullFromRemote, pushTables, authStatus, isOnline, db]);

  const previewPurge = useCallback(async (cutoff: string | null) => {
    if (!db) return EMPTY_PURGE_COUNTS;
    return previewPurgeRows(localUserId, cutoff);
  }, [db, localUserId]);

  const purgeDeleted = useCallback(async (cutoff: string | null) => {
    if (!db || !isOnline || authStatus !== 'authenticated') {
      throw new Error('Purging needs an internet connection and a signed-in account.');
    }
    return serial('push', async () => {
      setStatus('syncing');
      try {
        const counts = await purgeDeletedRows(localUserId, cutoff);
        setStatus('idle');
        // Let every table provider refresh from the local mirror.
        setRemoteChanges((prev) => {
          const tables = ['Task', 'TaskCategory', 'PomodoroSession', 'PomodoroConfig'];
          return [
            ...prev.filter((change) => !tables.includes(change.table)),
            ...tables.map((table) => ({ table, remoteSynced: false })),
          ];
        });
        return counts;
      } catch (err) {
        setStatus('error');
        throw err;
      }
    });
  }, [db, isOnline, authStatus, localUserId]);

  useEffect(() => {
    const initializeRemoteChanges = () => {
      const initRemoteChanges: RemoteChanges[] = ALL_TABLES.map(tableName => {
        return {
          table: tableName,
          remoteSynced: true
        };
      })

      setRemoteChanges(initRemoteChanges);
    }
    initializeRemoteChanges();
  }, [])

  useEffect(() => {
    if (!db) {
      return;
    }
    const activeUserID = async () => {
      const activeUsersList = await db.select<{ active_user_id: string | null }[]>(
        "SELECT active_user_id FROM AppState"
      );
      return activeUsersList[0]?.active_user_id ?? null;
    }

    const updateUser = async () => {

      const userID = await activeUserID();
      if (!userID) return;

      const users: LocalUser[] = await db.select<LocalUser[]>(
        "SELECT * FROM User WHERE id=$1", [userID]
      );
      const user = users[0];
      console.log("AppState event: ", user);
      if (!user) return;

      setUser(user);
      setLocalUserId(userID);
      // Restored users must leave 'loading' or the whole UI gates off.
      // Guests have no keychain session; authenticated users start as
      // 'pending' and refreshSession promotes them via SIGNED_IN (or the
      // reconnect-on-reconnect effect if offline).
      if (user.is_guest) {
        setAuthStatus('guest');
        return;
      }
      setAuthStatus('pending');
      await refreshSession(user);
    };

    updateUser();
  }, [db])

  // Static sync as long as there is internet connection. Pulling only would
  // leave rows written outside the app (MCP server) unsynced until re-login.
  useEffect(() => {
    if (!isOnline || authStatus !== 'authenticated') return;
    const interval = setInterval(() => { void sync(); }, 300_000); // every 300s
    return () => clearInterval(interval);
  }, [isOnline, authStatus, sync]);

  // External SQLite writers never fire notifyLocalChange, so push pending local
  // rows when the user comes back to the app window.
  useEffect(() => {
    if (!db || !isOnline || authStatus !== 'authenticated') return;
    const onFocus = () => { void pushTables(ALL_TABLES); };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [db, isOnline, authStatus, pushTables]);

  // Dynamic pulling triggered once there is any changes in the remote database.
  useEffect(() => {
    if (!isOnline || authStatus !== 'authenticated') return;

    let channel = supabase.channel('sync-changes');

    ALL_TABLES.forEach((table) => {
      channel = channel.on('postgres_changes',
        { event: '*', schema: 'pomidori_clock', table, filter: `user_id=eq.${localUserId}` },
        async () => {
          await pullFromRemote([table])
        }
      );
    });

    channel = channel.subscribe((status, err) => {
      console.log('sync channel status:', status, err);
    });

    return () => { supabase.removeChannel(channel); };
  }, [isOnline, authStatus, localUserId, pullFromRemote]);


  // Semi-automatic pushing once there is any changes in the local database.
  // The changes are made once 'notifyLocalChange(table)' is called.
  useEffect(() => {
    if (!db || !isOnline || authStatus !== 'authenticated') return;

    let timeout: ReturnType<typeof setTimeout>;
    const pendingTables = new Set<string>();

    const unsubscribe = onLocalChange((table) => {
      pendingTables.add(table);
      clearTimeout(timeout);
      timeout = setTimeout(async () => {
        const tables = Array.from(pendingTables);
        pendingTables.clear();
        await pushTables(tables);
      }, 2000);
    });

    return () => { unsubscribe(); clearTimeout(timeout); };
  }, [pushTables, authStatus, isOnline, db]);

  // Auto-sync whenever connectivity is regained
  useEffect(() => {
    if (!isOnline || authStatus !== 'authenticated') return;
    const syncChanges = async () => {
      await sync();
    }
    syncChanges();

  }, [isOnline, authStatus, sync]);

  // Recover session when connectivity is regained while user is pending
  useEffect(() => {
    if (!isOnline || authStatus !== 'pending' || !user) return;
    refreshSession();

  }, [isOnline, authStatus, user]);


  return (
    <SyncContext.Provider value={{ status, lastSyncedAt, sync, remoteChanges, setRemoteChanges, notifyRemoteChange, previewPurge, purgeDeleted }}>
      {children}
    </SyncContext.Provider>
  );
}
