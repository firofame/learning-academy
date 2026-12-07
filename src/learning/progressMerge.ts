import type { LearningRecord, StudentProgressSnapshot } from './contracts';

/**
 * Deterministic merge shared by the browser and the Worker.
 * Attempts are immutable once graded, except that a graded copy replaces an
 * ungraded one. Other records keep the later `updatedAt`.
 */
export function mergeLearningRecords(
  local: readonly LearningRecord[],
  remote: readonly LearningRecord[]
): LearningRecord[] {
  const map = new Map<string, LearningRecord>();
  for (const record of local) {
    if (record && typeof record.id === 'string') map.set(record.id, record);
  }

  for (const record of remote) {
    if (!record || typeof record.id !== 'string') continue;
    const existing = map.get(record.id);
    if (!existing) {
      map.set(record.id, record);
    } else if (record.kind === 'attempt') {
      const existingOutcome = (existing.data as { outcome?: string } | undefined)?.outcome;
      const remoteOutcome = (record.data as { outcome?: string } | undefined)?.outcome;
      if (existingOutcome === 'ungraded' && remoteOutcome !== 'ungraded') map.set(record.id, record);
    } else if ((Date.parse(record.updatedAt) || 0) > (Date.parse(existing.updatedAt) || 0)) {
      map.set(record.id, record);
    }
  }

  return [...map.values()].sort((a, b) => a.id.localeCompare(b.id));
}

export function mergeProgressSnapshots(
  local: StudentProgressSnapshot,
  remote: StudentProgressSnapshot
): StudentProgressSnapshot {
  if (local.studentId !== remote.studentId) {
    throw new Error(`Cannot merge snapshots for different students: ${local.studentId} vs ${remote.studentId}`);
  }
  const syncedAt = [local.syncedAt, remote.syncedAt]
    .filter(Boolean)
    .sort((a, b) => ((Date.parse(a) || 0) - (Date.parse(b) || 0)) || a.localeCompare(b))
    .at(-1) ?? new Date().toISOString();

  return {
    studentId: local.studentId,
    version: 1,
    syncedAt,
    learningRecords: mergeLearningRecords(local.learningRecords || [], remote.learningRecords || [])
  };
}
