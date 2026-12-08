import type { LearningSubjectId, StudentId } from '../types';

/** Types shared by the browser and the Worker. */

export type SessionMode = 'practice' | 'exam';
export type AttemptOutcome = 'correct' | 'incorrect' | 'skipped' | 'ungraded';
export type AttemptGradingSource = 'deterministic' | 'ai' | 'parent' | 'none';
export type AssistanceKind = 'answer-revealed' | 'tile-helper' | 'hint' | 'read-aloud' | 'other';
export type RevisionAttemptKind = 'initial' | 'correction' | 'recheck' | 'exam';
export type RevisionResponseFormat = 'written' | 'choice';

/**
 * An optional "why?" asked after a correct answer. Both fields come from the teacher's notes;
 * the learner compares her own explanation with the reference, and nothing is graded or saved.
 */
export interface SelfExplanation {
  prompt: string;
  reference: string;
}

export interface LearningAttempt {
  attemptId: string;
  learnerId: StudentId;
  subjectId: LearningSubjectId;
  lessonId: string;
  questionId: string;
  timestamp: string;
  learnerLocalDate: string;
  sessionMode: SessionMode;
  submittedAnswer: string | null;
  questionPrompt?: string;
  explanation?: string;
  provenance?: string;
  assistance: readonly AssistanceKind[];
  gradingSource: AttemptGradingSource;
  revisionRoundId?: string;
  revisionBatchId?: string;
  revisionAttemptKind?: RevisionAttemptKind;
  responseFormat?: RevisionResponseFormat;
  revisionSequence?: number;
  outcome: AttemptOutcome;
  feedback?: string;
}

export interface LearningRecord<T = unknown> {
  id: string;
  learnerId: StudentId;
  subjectId: LearningSubjectId;
  kind: 'attempt' | 'revision-state';
  updatedAt: string;
  data: T;
}

export interface StudentProgressSnapshot {
  studentId: StudentId;
  version: 1;
  syncedAt: string;
  learningRecords: LearningRecord[];
}
