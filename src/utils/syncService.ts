import type { StudentId } from '../types';
import type { StudentProgressSnapshot } from '../learning/contracts';
import { readLearningRecords, writeLearningRecord } from '../learning/persistence';
import { mergeProgressSnapshots } from '../learning/progressMerge';

export type SyncStatus = 'idle' | 'syncing' | 'synced' | 'error';

function dispatchSyncEvent(studentId: StudentId): void {
  if (typeof globalThis.dispatchEvent !== 'function') return;
  globalThis.dispatchEvent(new CustomEvent('academy-progress-synced', { detail: { studentId } }));
}

// Only learning records are synced; the active profile and settings stay on this device.
export function buildLocalSnapshot(studentId: StudentId): StudentProgressSnapshot {
  return { studentId, version: 1, syncedAt: new Date().toISOString(), learningRecords: readLearningRecords(studentId) };
}

export function saveSnapshotToLocalStorage(snapshot: StudentProgressSnapshot): void {
  if (typeof localStorage === 'undefined' || !Array.isArray(snapshot.learningRecords)) return;
  for (const record of snapshot.learningRecords) {
    if (record && typeof record.id === 'string' && record.learnerId === snapshot.studentId) {
      try {
        writeLearningRecord(record);
      } catch { /* Keep syncing the remaining records. */ }
    }
  }
}

function getProgressApiUrl(studentId: StudentId): string {
  const envBase = import.meta.env?.VITE_PROGRESS_API_URL
    ? String(import.meta.env.VITE_PROGRESS_API_URL).replace(/\/+$/, '')
    : '';
  return envBase ? `${envBase}/${studentId}` : `/api/progress/${studentId}`;
}

function applyRemoteSnapshotToLocalStorage(incoming: StudentProgressSnapshot): StudentProgressSnapshot {
  const merged = mergeProgressSnapshots(buildLocalSnapshot(incoming.studentId), incoming);
  saveSnapshotToLocalStorage(merged);
  return merged;
}

// ---------------------------------------------------------------------------
// Per-Learner Sync Status Reporting
// ---------------------------------------------------------------------------

const studentSyncStatuses = new Map<StudentId, SyncStatus>([
  ['shiza', 'idle'],
  ['fazia', 'idle']
]);
let currentSyncStatus: SyncStatus = 'idle';
const statusListeners = new Set<(status: SyncStatus, studentId?: StudentId) => void>();
const resetStatusTimers = new Map<StudentId, ReturnType<typeof setTimeout>>();

export function setSyncStatus(status: SyncStatus, studentId?: StudentId): void {
  currentSyncStatus = status;
  if (studentId) {
    studentSyncStatuses.set(studentId, status);
    const existingReset = resetStatusTimers.get(studentId);
    if (existingReset) {
      clearTimeout(existingReset);
      resetStatusTimers.delete(studentId);
    }
  }

  for (const listener of statusListeners) {
    try {
      listener(status, studentId);
    } catch {}
  }

  if (status === 'synced') {
    const timer = setTimeout(() => {
      if (studentId) {
        resetStatusTimers.delete(studentId);
        setSyncStatus('idle', studentId);
      } else {
        setSyncStatus('idle');
      }
    }, 3000);
    if (studentId) {
      resetStatusTimers.set(studentId, timer);
    }
  }
}

export function getSyncStatus(studentId?: StudentId): SyncStatus {
  if (studentId && studentSyncStatuses.has(studentId)) {
    return studentSyncStatuses.get(studentId)!;
  }
  return currentSyncStatus;
}

export function subscribeSyncStatus(
  listener: (status: SyncStatus, studentId?: StudentId) => void,
  studentId?: StudentId
): () => void {
  statusListeners.add(listener);
  listener(getSyncStatus(studentId), studentId);
  return () => {
    statusListeners.delete(listener);
  };
}

// ---------------------------------------------------------------------------
// Network Sync & Per-Learner In-Flight Queue
// ---------------------------------------------------------------------------

const debounceTimers = new Map<StudentId, ReturnType<typeof setTimeout>>();
const inFlightSyncs = new Map<StudentId, Promise<StudentProgressSnapshot | null>>();
const pendingSyncFlags = new Map<StudentId, boolean>([
  ['shiza', false],
  ['fazia', false]
]);

export async function syncProgress(
  studentId: StudentId,
  options?: { keepalive?: boolean }
): Promise<StudentProgressSnapshot | null> {
  const currentInFlight = inFlightSyncs.get(studentId);
  if (currentInFlight) {
    pendingSyncFlags.set(studentId, true);
    await currentInFlight;
    if (pendingSyncFlags.get(studentId)) {
      pendingSyncFlags.set(studentId, false);
      return syncProgress(studentId, options);
    }
    const nextInFlight = inFlightSyncs.get(studentId);
    if (nextInFlight) {
      return nextInFlight;
    }
    return null;
  }

  const executeSync = async (): Promise<StudentProgressSnapshot | null> => {
    setSyncStatus('syncing', studentId);
    let result: StudentProgressSnapshot | null = null;

    try {
      const localSnapshot = buildLocalSnapshot(studentId);
      const url = getProgressApiUrl(studentId);

      const response = await fetch(url, {
        method: 'GET',
        headers: { 'Accept': 'application/json' }
      });

      if (!response.ok) {
        throw new Error(`GET ${url} returned ${response.status}`);
      }

      const remoteData = await response.json();
      const remoteSnapshot: StudentProgressSnapshot = (remoteData && typeof remoteData === 'object' && remoteData.studentId === studentId)
        ? (remoteData as StudentProgressSnapshot)
        : {
            studentId,
            version: 1,
            syncedAt: '',
            learningRecords: []
          };

      const merged = mergeProgressSnapshots(localSnapshot, remoteSnapshot);

      const hasLocalChanges = !remoteData ||
        JSON.stringify(merged.learningRecords) !== JSON.stringify(remoteSnapshot.learningRecords ?? []);

      let finalSnapshot = merged;

      if (hasLocalChanges) {
        const postResponse = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(merged),
          keepalive: options?.keepalive ?? false
        });

        if (!postResponse.ok) {
          throw new Error(`POST ${url} returned ${postResponse.status}`);
        }

        const postResult = await postResponse.json();
        if (!postResult || typeof postResult !== 'object' || postResult.studentId !== studentId) {
          throw new Error(`POST ${url} returned malformed payload`);
        }
        finalSnapshot = postResult as StudentProgressSnapshot;
      }

      result = applyRemoteSnapshotToLocalStorage(finalSnapshot);
      dispatchSyncEvent(studentId);
      setSyncStatus('synced', studentId);
    } catch (err) {
      setSyncStatus('error', studentId);
      pendingSyncFlags.set(studentId, true);
      result = null;
    } finally {
      inFlightSyncs.delete(studentId);
    }

    if (result !== null && pendingSyncFlags.get(studentId)) {
      pendingSyncFlags.set(studentId, false);
      const timer = debounceTimers.get(studentId);
      if (timer) {
        clearTimeout(timer);
        debounceTimers.delete(studentId);
      }
      return syncProgress(studentId, options);
    }

    return result;
  };

  const promise = executeSync();
  inFlightSyncs.set(studentId, promise);
  return promise;
}

// ---------------------------------------------------------------------------
// Per-Learner Debounce Controller
// ---------------------------------------------------------------------------

export function scheduleDebouncedSync(studentId: StudentId): void {
  if (inFlightSyncs.has(studentId)) {
    pendingSyncFlags.set(studentId, true);
  }

  const existingTimer = debounceTimers.get(studentId);
  if (existingTimer) {
    clearTimeout(existingTimer);
  }

  const timer = setTimeout(() => {
    debounceTimers.delete(studentId);
    void syncProgress(studentId);
  }, 3000);

  debounceTimers.set(studentId, timer);
}

export function cancelDebouncedSync(studentId?: StudentId): void {
  if (studentId) {
    const timer = debounceTimers.get(studentId);
    if (timer) {
      clearTimeout(timer);
      debounceTimers.delete(studentId);
    }
  } else {
    for (const [, timer] of debounceTimers.entries()) {
      clearTimeout(timer);
    }
    debounceTimers.clear();
  }
}

export async function flushPendingSync(
  studentId?: StudentId,
  options?: { keepalive?: boolean }
): Promise<StudentProgressSnapshot | null> {
  if (studentId) {
    cancelDebouncedSync(studentId);
    return syncProgress(studentId, options);
  }

  const activeStudents = Array.from(debounceTimers.keys());
  cancelDebouncedSync();
  if (activeStudents.length === 0) return null;
  const results = await Promise.all(activeStudents.map(sId => syncProgress(sId, options)));
  return results[0] ?? null;
}
