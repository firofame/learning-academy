import type { AttemptOutcome } from './contracts';

/** Local calendar date, intentionally independent of UTC date boundaries. */
export function localCalendarDate(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export interface ExamReadinessEvidence {
  checked: boolean;
  initialOutcome?: AttemptOutcome;
  initialAssisted?: boolean;
  pendingRecheck?: boolean;
  successfulRecheck?: boolean;
}

/**
 * Exam-Ready for Tomorrow:
 * A question or portion is Exam-Ready once answered correctly unaided
 * OR successfully rechecked after a 2+ question lag in the revision session.
 * Multi-day requirements contradict exam-eve study and do not apply.
 */
export function isQuestionExamReady(question: ExamReadinessEvidence): boolean {
  if (!question.checked) return false;
  if (question.pendingRecheck) return false;
  if (question.initialOutcome === 'correct' && !question.initialAssisted) return true;
  return Boolean(question.successfulRecheck);
}

export function isPortionExamReady(questions: readonly ExamReadinessEvidence[]): boolean {
  return questions.length > 0 && questions.every(isQuestionExamReady);
}
