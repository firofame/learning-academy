import type { LearningSubjectId, StudentId } from '../types';
import type { LearningAttempt, LearningRecord } from './contracts';
import { scheduleDebouncedSync } from '../utils/syncService';

const RECORD_PREFIX = 'academy_rec_';

export interface RevisionRoundRecord {
  revisionRoundId: string;
  learnerId: StudentId;
  subjectId: LearningSubjectId;
  lessonId: string;
  startedAt: string;
  questionIds: string[];
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Every stored learning record for one learner, in id order. */
export function readLearningRecords(learnerId: StudentId): LearningRecord[] {
  const records: LearningRecord[] = [];
  if (typeof localStorage === 'undefined') return records;
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (!key?.startsWith(RECORD_PREFIX)) continue;
    try {
      const parsed: unknown = JSON.parse(localStorage.getItem(key) ?? '');
      if (isPlainRecord(parsed) && parsed.learnerId === learnerId && typeof parsed.id === 'string') {
        records.push(parsed as unknown as LearningRecord);
      }
    } catch { /* Skip unreadable records. */ }
  }
  return records.sort((a, b) => a.id.localeCompare(b.id));
}

/** Stores a record without scheduling a sync; sync itself uses this. */
export function writeLearningRecord(record: LearningRecord): void {
  localStorage.setItem(`${RECORD_PREFIX}${record.id}`, JSON.stringify(record));
}

function saveRecord(record: LearningRecord): void {
  writeLearningRecord(record);
  scheduleDebouncedSync(record.learnerId);
}

function isLearningAttempt(value: unknown): value is LearningAttempt {
  return isPlainRecord(value) && typeof value.attemptId === 'string' &&
    typeof value.subjectId === 'string' && typeof value.lessonId === 'string' &&
    typeof value.questionId === 'string' &&
    typeof value.timestamp === 'string' && Number.isFinite(Date.parse(value.timestamp)) &&
    typeof value.learnerLocalDate === 'string' && Array.isArray(value.assistance) &&
    ['correct', 'incorrect', 'skipped', 'ungraded'].includes(String(value.outcome));
}

export async function saveLearningAttempt(attempt: LearningAttempt): Promise<void> {
  saveRecord({
    id: `attempt:${attempt.learnerId}:${attempt.attemptId}`,
    learnerId: attempt.learnerId,
    subjectId: attempt.subjectId,
    kind: 'attempt',
    updatedAt: attempt.timestamp,
    data: attempt
  });
}

export async function listLearningAttempts(learnerId: StudentId): Promise<LearningAttempt[]> {
  return readLearningRecords(learnerId)
    .filter(record => record.kind === 'attempt' && isLearningAttempt(record.data))
    .map(record => record.data as LearningAttempt)
    .sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));
}

function revisionRoundId(learnerId: StudentId, subjectId: LearningSubjectId, lessonId: string): string {
  return `revision:${learnerId}:${subjectId}:${lessonId}`;
}

function isRevisionRoundRecord(value: unknown): value is RevisionRoundRecord {
  return isPlainRecord(value) && typeof value.revisionRoundId === 'string' &&
    typeof value.startedAt === 'string' &&
    Array.isArray(value.questionIds) && value.questionIds.length > 0 &&
    value.questionIds.every(id => typeof id === 'string');
}

/** The saved round for a lesson, or null when none exists or it is unreadable. */
export async function loadRevisionRound(
  learnerId: StudentId,
  subjectId: LearningSubjectId,
  lessonId: string
): Promise<RevisionRoundRecord | null> {
  const id = revisionRoundId(learnerId, subjectId, lessonId);
  const record = readLearningRecords(learnerId).find(item => item.id === id);
  return record && isRevisionRoundRecord(record.data) ? record.data : null;
}

export async function saveRevisionRound(round: RevisionRoundRecord): Promise<void> {
  saveRecord({
    id: revisionRoundId(round.learnerId, round.subjectId, round.lessonId),
    learnerId: round.learnerId,
    subjectId: round.subjectId,
    kind: 'revision-state',
    updatedAt: new Date().toISOString(),
    data: round
  });
}
