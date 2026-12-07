import type { LearningSubjectId, StudentId } from '../types';
import type {
  AssistanceKind, AttemptGradingSource, AttemptOutcome, LearningAttempt,
  RevisionAttemptKind, RevisionResponseFormat, SessionMode
} from './contracts';
import { localCalendarDate } from './domain';
import { saveLearningAttempt } from './persistence';

export interface RevisionAnswerForAttempt {
  questionId: string;
  answer: string;
  correct: boolean;
  prompt: string;
  explanation?: string;
  provenance?: string;
  aiChecked?: boolean;
  aiFeedback?: string;
  parentChecked?: boolean;
  ungraded?: boolean;
  assistance?: readonly AssistanceKind[];
  attemptedAt?: string;
  attemptId?: string;
  skipped?: boolean;
  revisionRoundId?: string;
  revisionBatchId?: string;
  revisionAttemptKind?: RevisionAttemptKind;
  responseFormat?: RevisionResponseFormat;
  revisionSequence?: number;
}

export function createRevisionAttempts(input: {
  learnerId: StudentId;
  subjectId: LearningSubjectId;
  lessonId: string;
  mode: SessionMode;
  completedAt: string;
  provenance?: string;
  answers: readonly RevisionAnswerForAttempt[];
}): LearningAttempt[] {
  const timestamp = Number.isFinite(Date.parse(input.completedAt)) ? input.completedAt : new Date().toISOString();
  return input.answers.map(answer => {
    const attemptTimestamp = answer.attemptedAt && Number.isFinite(Date.parse(answer.attemptedAt))
      ? answer.attemptedAt
      : timestamp;
    const gradingSource: AttemptGradingSource = answer.ungraded
      ? 'none'
      : answer.parentChecked ? 'parent' : answer.aiChecked ? 'ai' : 'deterministic';
    const outcome: AttemptOutcome = answer.ungraded
      ? 'ungraded'
      : answer.correct ? 'correct' : answer.skipped || answer.answer.trim() === '' ? 'skipped' : 'incorrect';
    return {
      attemptId: answer.attemptId ?? `${input.subjectId}:${input.learnerId}:${input.mode}:${attemptTimestamp}:${answer.questionId}`,
      learnerId: input.learnerId,
      subjectId: input.subjectId,
      lessonId: input.lessonId,
      questionId: answer.questionId,
      timestamp: attemptTimestamp,
      learnerLocalDate: localCalendarDate(new Date(attemptTimestamp)),
      sessionMode: input.mode,
      submittedAnswer: answer.answer,
      questionPrompt: answer.prompt,
      explanation: answer.explanation,
      provenance: answer.provenance ?? input.provenance,
      assistance: answer.assistance ?? [],
      gradingSource,
      ...(answer.revisionRoundId ? { revisionRoundId: answer.revisionRoundId } : {}),
      ...(answer.revisionBatchId ? { revisionBatchId: answer.revisionBatchId } : {}),
      ...(answer.revisionAttemptKind ? { revisionAttemptKind: answer.revisionAttemptKind } : {}),
      ...(answer.responseFormat ? { responseFormat: answer.responseFormat } : {}),
      ...(answer.revisionSequence !== undefined ? { revisionSequence: answer.revisionSequence } : {}),
      outcome,
      ...(answer.aiFeedback ? { feedback: answer.aiFeedback } : {})
    };
  });
}

export async function recordRevisionAnswerAttempt(input: {
  learnerId: StudentId;
  subjectId: LearningSubjectId;
  lessonId: string;
  mode: SessionMode;
  answer: RevisionAnswerForAttempt;
}): Promise<void> {
  const attemptedAt = input.answer.attemptedAt ?? new Date().toISOString();
  const [attempt] = createRevisionAttempts({
    learnerId: input.learnerId,
    subjectId: input.subjectId,
    lessonId: input.lessonId,
    mode: input.mode,
    completedAt: attemptedAt,
    answers: [{ ...input.answer, attemptedAt }]
  });
  await saveLearningAttempt(attempt);
}
