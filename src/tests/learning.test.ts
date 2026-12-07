import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { LearningAttempt } from '../learning/contracts';
import { isQuestionExamReady, isPortionExamReady } from '../learning/domain';
import { createRevisionAttempts, recordRevisionAnswerAttempt } from '../learning/attemptRecords';
import {
  canScheduleRevisionRecheck, deriveRevisionProgress, interleaveItems, selectRevisionBatch
} from '../learning/revision';
import { buildSubjectRevision } from '../learning/subjectRevision';
import { getRoboticsLesson } from '../data/robotics';
import {
  type RevisionRoundRecord, listLearningAttempts, loadRevisionRound, saveRevisionRound
} from '../learning/persistence';
import { installMockLocalStorage } from './helpers/storage';

const storage = installMockLocalStorage();

describe('Answer attempts', () => {
  test('keeps the answer timestamp, provenance, assistance, AI grading, and skipped outcome', async () => {
    const [skipped, checked] = createRevisionAttempts({
      learnerId: 'shiza', subjectId: 'robotics', lessonId: 'robotics-grade-6-lesson-1',
      mode: 'exam', completedAt: '2026-11-04T12:00:00.000Z', provenance: 'school lesson PDF',
      answers: [
        {
          questionId: 'q1', answer: '', correct: false, skipped: true, prompt: 'What is a domain?',
          attemptId: 'session:q1', attemptedAt: '2026-11-04T11:45:00.000Z', assistance: []
        },
        {
          questionId: 'q2', answer: 'It understands speech.', correct: true, aiChecked: true,
          aiFeedback: 'Good explanation.', prompt: 'What does NLP do?',
          attemptId: 'session:q2', attemptedAt: '2026-11-04T11:46:00.000Z',
          assistance: ['hint'], provenance: 'notebook page 4'
        }
      ]
    });

    assert.equal(skipped.outcome, 'skipped');
    assert.equal(skipped.attemptId, 'session:q1');
    assert.equal(skipped.timestamp, '2026-11-04T11:45:00.000Z');
    assert.equal(skipped.provenance, 'school lesson PDF');
    assert.equal(checked.outcome, 'correct');
    assert.equal(checked.gradingSource, 'ai');
    assert.deepEqual(checked.assistance, ['hint']);
    assert.equal(checked.provenance, 'notebook page 4');

    const [unavailable] = createRevisionAttempts({
      learnerId: 'shiza', subjectId: 'hindi', lessonId: 'shiza-hindi',
      mode: 'practice', completedAt: '2026-11-04T12:00:00.000Z',
      answers: [{
        questionId: 'written-1', answer: 'typed answer', correct: false, ungraded: true,
        prompt: 'Explain the idea'
      }]
    });
    assert.equal(unavailable.outcome, 'ungraded');
    assert.equal(unavailable.gradingSource, 'none');
  });

  test('recorded attempts are stored per learner', async () => {
    storage.clear();
    await recordRevisionAnswerAttempt({
      learnerId: 'fazia', subjectId: 'evs', lessonId: 'fazia-evs', mode: 'practice',
      answer: { questionId: 'rev-q1', answer: 'Correct concept', correct: true, prompt: 'State the concept' }
    });
    const saved = await listLearningAttempts('fazia');
    assert.equal(saved.length, 1);
    assert.equal(saved[0].questionId, 'rev-q1');
    assert.equal(saved[0].outcome, 'correct');
    assert.deepEqual(await listLearningAttempts('shiza'), []);
  });
});

describe('Same-day revision rechecks', () => {
  const revisionAttempt = (
    questionId: string,
    revisionAttemptKind: LearningAttempt['revisionAttemptKind'],
    outcome: LearningAttempt['outcome'],
    revisionSequence: number,
    assistance: LearningAttempt['assistance'] = [],
    revisionBatchId = 'batch-1'
  ) => ({
    questionId,
    revisionAttemptKind,
    outcome,
    revisionSequence,
    revisionBatchId,
    timestamp: `2026-11-04T10:${String(revisionSequence).padStart(2, '0')}:00.000Z`,
    assistance
  });

  test('an immediate correction keeps the initial mistake pending for a later recheck', () => {
    const attempts = [
      revisionAttempt('q1', 'initial', 'incorrect', 1),
      revisionAttempt('q1', 'correction', 'correct', 2, ['answer-revealed'])
    ];
    const [progress] = deriveRevisionProgress(['q1'], attempts);
    assert.equal(progress.checked, true);
    assert.equal(progress.initialOutcome, 'incorrect');
    assert.equal(progress.pendingRecheck, true);
    assert.equal(progress.successfulRecheck, false);
  });

  test('two other questions make a pending item eligible across portions and batches', () => {
    const attempts = [
      revisionAttempt('q1', 'initial', 'incorrect', 1),
      revisionAttempt('q2', 'initial', 'correct', 2),
      revisionAttempt('q3', 'initial', 'skipped', 3)
    ];
    const [first] = deriveRevisionProgress(['q1', 'q2', 'q3'], attempts);
    assert.equal(first.gapCount, 2);
    assert.equal(canScheduleRevisionRecheck('q1', ['q1', 'q2', 'q3'], attempts, 'batch-2'), true);
    assert.deepEqual(
      selectRevisionBatch(['q1'], attempts, 'batch-2', 5, ['q1', 'q2', 'q3']),
      [{ questionId: 'q1', attemptKind: 'recheck' }]
    );
  });

  test('assisted, skipped, and incorrect rechecks remain pending; an unaided correct recheck clears it', () => {
    const initial = [
      revisionAttempt('q1', 'initial', 'correct', 1, ['hint']),
      revisionAttempt('q2', 'initial', 'correct', 2),
      revisionAttempt('q3', 'initial', 'correct', 3)
    ];
    const assisted = deriveRevisionProgress(['q1', 'q2', 'q3'], [
      ...initial,
      revisionAttempt('q1', 'recheck', 'correct', 4, ['hint'], 'batch-2')
    ])[0];
    assert.equal(assisted.pendingRecheck, true);
    assert.equal(assisted.successfulRecheck, false);

    const skipped = deriveRevisionProgress(['q1', 'q2', 'q3'], [
      ...initial,
      revisionAttempt('q1', 'recheck', 'skipped', 4, [], 'batch-2')
    ])[0];
    assert.equal(skipped.pendingRecheck, true);

    const incorrect = deriveRevisionProgress(['q1', 'q2', 'q3'], [
      ...initial,
      revisionAttempt('q1', 'recheck', 'incorrect', 4, [], 'batch-2')
    ])[0];
    assert.equal(incorrect.pendingRecheck, true);

    const resolved = deriveRevisionProgress(['q1', 'q2', 'q3'], [
      ...initial,
      revisionAttempt('q1', 'recheck', 'correct', 4, [], 'batch-2')
    ])[0];
    assert.equal(resolved.pendingRecheck, false);
    assert.equal(resolved.successfulRecheck, true);
  });

  test('ungraded checks neither satisfy the gap nor consume an automatic recheck', () => {
    const attempts = [
      revisionAttempt('q1', 'initial', 'incorrect', 1),
      revisionAttempt('q2', 'initial', 'ungraded', 2),
      revisionAttempt('q3', 'initial', 'correct', 3)
    ];
    const [first] = deriveRevisionProgress(['q1', 'q2', 'q3'], attempts);
    assert.equal(first.gapCount, 1);
    assert.equal(canScheduleRevisionRecheck('q1', ['q1', 'q2', 'q3'], attempts, 'batch-2'), false);
    assert.deepEqual(
      selectRevisionBatch(['q1'], attempts, 'batch-2', 5, ['q1', 'q2', 'q3']),
      []
    );
  });

  test('one item is automatically rechecked at most once in a batch', () => {
    const attempts = [
      revisionAttempt('q1', 'initial', 'incorrect', 1),
      revisionAttempt('q2', 'initial', 'correct', 2),
      revisionAttempt('q3', 'initial', 'correct', 3),
      revisionAttempt('q1', 'recheck', 'incorrect', 4, [], 'batch-2'),
      revisionAttempt('q4', 'initial', 'correct', 5)
    ];
    assert.equal(canScheduleRevisionRecheck('q1', ['q1', 'q2', 'q3', 'q4'], attempts, 'batch-2'), false);
    assert.deepEqual(
      selectRevisionBatch(['q1'], attempts, 'batch-2', 5, ['q1', 'q2', 'q3', 'q4']),
      []
    );
  });

  test('when all questions in the round have been checked, pending rechecks are scheduled even if gapCount < 2', () => {
    // 56 of 56 questions checked, with mistakes occurring on the last two questions (q55, q56)
    const allIds = Array.from({ length: 56 }, (_, i) => `q${i + 1}`);
    const attempts = allIds.map((id, index) => {
      const outcome = (id === 'q55' || id === 'q56') ? 'incorrect' : 'correct';
      return revisionAttempt(id, 'initial', outcome, index + 1);
    });

    const progress = deriveRevisionProgress(allIds, attempts);
    const q55 = progress.find(p => p.questionId === 'q55')!;
    const q56 = progress.find(p => p.questionId === 'q56')!;
    assert.equal(q55.gapCount, 1, 'q55 only had 1 subsequent question');
    assert.equal(q56.gapCount, 0, 'q56 had 0 subsequent questions');
    assert.equal(q55.pendingRecheck, true);
    assert.equal(q56.pendingRecheck, true);

    // selectRevisionBatch must schedule both rechecks rather than returning an empty batch
    const batch = selectRevisionBatch(allIds, attempts, 'batch-next', 5, allIds);
    assert.deepEqual(batch, [
      { questionId: 'q55', attemptKind: 'recheck' },
      { questionId: 'q56', attemptKind: 'recheck' }
    ]);
  });

  test('failed rechecks are NOT immediately eligible again and strictly preserve the spacing rule', () => {
    const allIds = Array.from({ length: 56 }, (_, i) => `q${i + 1}`);
    const initialAttempts = allIds.map((id, index) => {
      const outcome = (id === 'q55' || id === 'q56') ? 'incorrect' : 'correct';
      return revisionAttempt(id, 'initial', outcome, index + 1);
    });

    // Both q55 and q56 are initial mistakes and eligible for the first recheck batch
    const firstBatch = selectRevisionBatch(allIds, initialAttempts, 'batch-recheck-1', 5, allIds);
    assert.deepEqual(firstBatch, [
      { questionId: 'q55', attemptKind: 'recheck' },
      { questionId: 'q56', attemptKind: 'recheck' }
    ]);

    // Now learner attempts recheck on q55 and answers incorrectly
    const attemptsWithFailedRecheck = [
      ...initialAttempts,
      revisionAttempt('q55', 'recheck', 'incorrect', 57, [], 'batch-recheck-1')
    ];

    const progressAfterFail = deriveRevisionProgress(allIds, attemptsWithFailedRecheck);
    const q55AfterFail = progressAfterFail.find(p => p.questionId === 'q55')!;
    assert.equal(q55AfterFail.pendingRecheck, true);
    assert.equal(q55AfterFail.recheckAttempted, true);
    assert.equal(q55AfterFail.gapCount, 0);

    // Starting another batch must NOT allow q55 to be immediately retried
    const secondBatch = selectRevisionBatch(allIds, attemptsWithFailedRecheck, 'batch-recheck-2', 5, allIds);
    assert.deepEqual(secondBatch, [
      { questionId: 'q56', attemptKind: 'recheck' }
    ], 'Failed recheck q55 must not be eligible; only un-rechecked initial mistake q56 is scheduled');

    // After q56 is rechecked and another question intervenes, q55 reaches gapCount >= 2 and becomes eligible
    const attemptsWithGap = [
      ...attemptsWithFailedRecheck,
      revisionAttempt('q56', 'recheck', 'correct', 58, [], 'batch-recheck-2'),
      revisionAttempt('q1', 'exam', 'correct', 59, [])
    ];
    const progressWithGap = deriveRevisionProgress(allIds, attemptsWithGap);
    const q55WithGap = progressWithGap.find(p => p.questionId === 'q55')!;
    assert.equal(q55WithGap.gapCount, 2);

    const thirdBatch = selectRevisionBatch(allIds, attemptsWithGap, 'batch-recheck-3', 5, allIds);
    assert.deepEqual(thirdBatch, [
      { questionId: 'q55', attemptKind: 'recheck' }
    ], 'q55 becomes eligible again only after 2 intervening questions');
  });

  test('does not deadlock a sole remaining failed recheck when all round questions are checked', () => {
    const allIds = ['q1', 'q2', 'q3'];
    const attempts = [
      revisionAttempt('q1', 'initial', 'correct', 1),
      revisionAttempt('q2', 'initial', 'correct', 2),
      revisionAttempt('q3', 'initial', 'incorrect', 3),
      // Learner rechecks q3 and skips or misses it
      revisionAttempt('q3', 'recheck', 'incorrect', 4, [], 'batch-recheck-1')
    ];

    const progress = deriveRevisionProgress(allIds, attempts);
    const q3 = progress.find(p => p.questionId === 'q3')!;
    assert.equal(q3.pendingRecheck, true);
    assert.equal(q3.recheckAttempted, true);
    assert.equal(q3.gapCount, 0);

    // Because all questions are checked and no other questions can build a gap, q3 must remain recheckable
    const batch = selectRevisionBatch(allIds, attempts, 'batch-recheck-2', 5, allIds);
    assert.deepEqual(batch, [
      { questionId: 'q3', attemptKind: 'recheck' }
    ]);
  });

  test('marks questions as checked when rechecked even if initial attempt was filtered out or ungraded', () => {
    const allIds = ['q1'];
    const attempts = [
      revisionAttempt('q1', 'recheck', 'correct', 1)
    ];
    const progress = deriveRevisionProgress(allIds, attempts);
    assert.equal(progress[0].checked, true);
    assert.equal(progress[0].examReady, true);
  });
});



describe('Revision round persistence', () => {
  test('rounds load only for the same learner, subject, and lesson; unreadable rounds are ignored', async () => {
    storage.clear();
    const round: RevisionRoundRecord = {
      revisionRoundId: 'round-1', learnerId: 'fazia', subjectId: 'robotics', lessonId: 'lesson-1',
      startedAt: '2026-11-04T10:00:00Z', questionIds: ['q1', 'q2']
    };
    await saveRevisionRound(round);

    assert.deepEqual(await loadRevisionRound('fazia', 'robotics', 'lesson-1'), round);
    assert.equal(await loadRevisionRound('shiza', 'robotics', 'lesson-1'), null);
    assert.equal(await loadRevisionRound('fazia', 'maths', 'lesson-1'), null);
    assert.equal(await loadRevisionRound('fazia', 'robotics', 'lesson-2'), null);

    const key = 'academy_rec_revision:fazia:robotics:lesson-1';
    const saved = JSON.parse(storage.getItem(key)!);
    storage.setItem(key, JSON.stringify({ ...saved, data: { ...round, questionIds: [] } }));
    assert.equal(await loadRevisionRound('fazia', 'robotics', 'lesson-1'), null);
  });
});

describe('Unified Evidence-Based Learning Framework (Exam-Eve Revision)', () => {
  const revisionItem = (
    questionId: string,
    revisionAttemptKind: LearningAttempt['revisionAttemptKind'],
    outcome: LearningAttempt['outcome'],
    revisionSequence: number,
    assistance: LearningAttempt['assistance'] = [],
    revisionBatchId = 'batch-1'
  ) => ({
    questionId,
    revisionAttemptKind,
    outcome,
    revisionSequence,
    revisionBatchId,
    timestamp: `2026-11-04T10:${String(revisionSequence).padStart(2, '0')}:00.000Z`,
    assistance
  });

  test('Exam-Ready for Tomorrow definition: unaided correct or successful 2+ lagged recheck', () => {
    // 1. Unaided correct on initial recall is immediately exam-ready
    const [q1Progress] = deriveRevisionProgress(['q1'], [
      revisionItem('q1', 'initial', 'correct', 1, [])
    ]);
    assert.equal(q1Progress.examReady, true);
    assert.equal(isQuestionExamReady(q1Progress), true);

    // 2. Assisted correct on initial recall is NOT exam-ready (pending recheck)
    const [q2Progress] = deriveRevisionProgress(['q2'], [
      revisionItem('q2', 'initial', 'correct', 1, ['hint'])
    ]);
    assert.equal(q2Progress.examReady, false);
    assert.equal(q2Progress.pendingRecheck, true);
    assert.equal(isQuestionExamReady(q2Progress), false);

    // 3. Incorrect initial recall is NOT exam-ready
    const [q3Progress] = deriveRevisionProgress(['q3'], [
      revisionItem('q3', 'initial', 'incorrect', 1, [])
    ]);
    assert.equal(q3Progress.examReady, false);
    assert.equal(q3Progress.pendingRecheck, true);
    assert.equal(isQuestionExamReady(q3Progress), false);

    // 4. Immediate correction aids encoding but strictly requires lagged recheck
    const [q3AfterCorrection] = deriveRevisionProgress(['q3'], [
      revisionItem('q3', 'initial', 'incorrect', 1, []),
      revisionItem('q3', 'correction', 'correct', 2, ['answer-revealed'])
    ]);
    assert.equal(q3AfterCorrection.examReady, false);
    assert.equal(q3AfterCorrection.pendingRecheck, true);
    assert.equal(isQuestionExamReady(q3AfterCorrection), false);

    // 5. After 2 other questions (gapCount >= 2), unaided recheck makes it exam-ready
    const progressWithRecheck = deriveRevisionProgress(['q3', 'q4', 'q5'], [
      revisionItem('q3', 'initial', 'incorrect', 1, []),
      revisionItem('q3', 'correction', 'correct', 2, ['answer-revealed']),
      revisionItem('q4', 'initial', 'correct', 3, []),
      revisionItem('q5', 'initial', 'correct', 4, []),
      revisionItem('q3', 'recheck', 'correct', 5, [])
    ]);
    const q3Resolved = progressWithRecheck.find(p => p.questionId === 'q3')!;
    assert.equal(q3Resolved.successfulRecheck, true);
    assert.equal(q3Resolved.pendingRecheck, false);
    assert.equal(q3Resolved.examReady, true);
    assert.equal(isQuestionExamReady(q3Resolved), true);

    // 6. Portion exam-readiness requires all questions to be exam-ready
    assert.equal(isPortionExamReady(progressWithRecheck), true);
    assert.equal(isPortionExamReady([q1Progress, q2Progress]), false);
  });

  test('Immediate correction on another question does NOT increment gapCount for pending rechecks', () => {
    // q0 is pending recheck (gapCount 0)
    // q1 is attempted (initial incorrect) -> q0 gapCount becomes 1
    // q1 is immediately corrected (correction correct) -> q0 gapCount must REMAIN 1, NOT 2
    // q2 is attempted (initial correct) -> q0 gapCount becomes 2
    const progressAfterCorrection = deriveRevisionProgress(['q0', 'q1', 'q2'], [
      revisionItem('q0', 'initial', 'incorrect', 1, []),
      revisionItem('q1', 'initial', 'incorrect', 2, []),
      revisionItem('q1', 'correction', 'correct', 3, ['answer-revealed'])
    ]);
    const q0Mid = progressAfterCorrection.find(p => p.questionId === 'q0')!;
    assert.equal(q0Mid.gapCount, 1, 'q0 gapCount should be 1 after q1 initial; q1 correction must not count as another intervening question');
    assert.equal(canScheduleRevisionRecheck('q0', ['q0', 'q1', 'q2'], [
      revisionItem('q0', 'initial', 'incorrect', 1, []),
      revisionItem('q1', 'initial', 'incorrect', 2, []),
      revisionItem('q1', 'correction', 'correct', 3, ['answer-revealed'])
    ], 'batch-1'), false, 'q0 cannot be rechecked yet because only 1 intervening question occurred');

    // After q2 is attempted, 2 distinct other questions have intervened
    const progressAfterQ2 = deriveRevisionProgress(['q0', 'q1', 'q2'], [
      revisionItem('q0', 'initial', 'incorrect', 1, []),
      revisionItem('q1', 'initial', 'incorrect', 2, []),
      revisionItem('q1', 'correction', 'correct', 3, ['answer-revealed']),
      revisionItem('q2', 'initial', 'correct', 4, [])
    ]);
    const q0Final = progressAfterQ2.find(p => p.questionId === 'q0')!;
    assert.equal(q0Final.gapCount, 2, 'q0 gapCount reaches 2 only after q2 initial');
    assert.equal(canScheduleRevisionRecheck('q0', ['q0', 'q1', 'q2'], [
      revisionItem('q0', 'initial', 'incorrect', 1, []),
      revisionItem('q1', 'initial', 'incorrect', 2, []),
      revisionItem('q1', 'correction', 'correct', 3, ['answer-revealed']),
      revisionItem('q2', 'initial', 'correct', 4, [])
    ], 'batch-1'), true, 'q0 is now ready for recheck after 2 intervening questions');
  });

  test('Multiple attempts on the same intervening question do NOT increment gapCount beyond 1', () => {
    // q0 is pending recheck
    // q1 is attempted (initial incorrect) -> q0 gapCount becomes 1
    // q1 is rechecked later (recheck incorrect) -> q0 gapCount must remain 1 because only 1 distinct question intervened
    const progressWithRepeatQ1 = deriveRevisionProgress(['q0', 'q1', 'q2'], [
      revisionItem('q0', 'initial', 'incorrect', 1, []),
      revisionItem('q1', 'initial', 'incorrect', 2, []),
      revisionItem('q1', 'recheck', 'incorrect', 3, [])
    ]);
    const q0Item = progressWithRepeatQ1.find(p => p.questionId === 'q0')!;
    assert.equal(q0Item.gapCount, 1, 'q0 gapCount must remain 1 when only q1 was attempted multiple times');
    assert.equal(canScheduleRevisionRecheck('q0', ['q0', 'q1', 'q2'], [
      revisionItem('q0', 'initial', 'incorrect', 1, []),
      revisionItem('q1', 'initial', 'incorrect', 2, []),
      revisionItem('q1', 'recheck', 'incorrect', 3, [])
    ], 'batch-1'), false, 'q0 strictly requires 2 distinct intervening questions');
  });

  test('Interleaved batches: All Portions mixes categories round-robin; single portion keeps sequential order', () => {
    const categoryMap: Record<string, string> = {
      'math-1': 'maths',
      'math-2': 'maths',
      'math-3': 'maths',
      'sci-1': 'science',
      'sci-2': 'science',
      'evs-1': 'evs',
      'evs-2': 'evs'
    };
    const allQuestions = ['math-1', 'math-2', 'math-3', 'sci-1', 'sci-2', 'evs-1', 'evs-2'];

    // Interleave items test
    const interleaved = interleaveItems(allQuestions, id => categoryMap[id]);
    assert.deepEqual(interleaved, [
      'math-1', 'sci-1', 'evs-1',
      'math-2', 'sci-2', 'evs-2',
      'math-3'
    ]);

    // Edge cases: empty array and single item
    assert.deepEqual(interleaveItems([], () => 'default'), []);
    assert.deepEqual(interleaveItems(['only-one'], () => 'default'), ['only-one']);

    // Edge case: unbalanced categories (1 item in A, 4 in B) preserves stability
    const unbalanced = ['a-1', 'b-1', 'b-2', 'b-3', 'b-4'];
    const unbalancedCat: Record<string, string> = { 'a-1': 'A', 'b-1': 'B', 'b-2': 'B', 'b-3': 'B', 'b-4': 'B' };
    assert.deepEqual(
      interleaveItems(unbalanced, id => unbalancedCat[id]),
      ['a-1', 'b-1', 'b-2', 'b-3', 'b-4']
    );

    // selectRevisionBatch with batchSize larger than question count
    const batchOversized = selectRevisionBatch(allQuestions, [], 'batch-1', 50, allQuestions, {
      interleave: true,
      categoryByQuestionId: id => categoryMap[id]
    });
    assert.deepEqual(batchOversized.map(s => s.questionId), interleaved);

    // selectRevisionBatch with batchSize 0 (all remaining)
    const batchZero = selectRevisionBatch(allQuestions, [], 'batch-1', 0, allQuestions, {
      interleave: true,
      categoryByQuestionId: id => categoryMap[id]
    });
    assert.deepEqual(batchZero.map(s => s.questionId), interleaved);

    // selectRevisionBatch with interleave: true
    const batchAll = selectRevisionBatch(allQuestions, [], 'batch-1', 4, allQuestions, {
      interleave: true,
      categoryByQuestionId: id => categoryMap[id]
    });
    assert.deepEqual(batchAll.map(s => s.questionId), ['math-1', 'sci-1', 'evs-1', 'math-2']);

    // Single portion selection keeps sequential order
    const singlePortion = ['math-1', 'math-2', 'math-3'];
    const batchSingle = selectRevisionBatch(singlePortion, [], 'batch-1', 2, allQuestions, {
      interleave: false,
      categoryByQuestionId: id => categoryMap[id]
    });
    assert.deepEqual(batchSingle.map(s => s.questionId), ['math-1', 'math-2']);
  });

  test('All 5 subjects provide subtopics/categories for revision interleaving', () => {
    const subjects = ['spell-bee', 'robotics', 'maths', 'malayalam', 'hindi'] as const;
    for (const subjectId of subjects) {
      const studentId = subjectId === 'hindi' ? 'shiza' : 'fazia';
      const revision = buildSubjectRevision(subjectId, studentId, '');
      assert.ok(revision.questions.length > 0, `${subjectId} has questions`);
      const sections = new Set(revision.questions.map(q => q.section));
      assert.ok(sections.size >= 2, `${subjectId} provides multiple subtopics/categories for interleaving (found ${sections.size})`);
      for (const q of revision.questions) {
        assert.ok(q.prompt, `${subjectId} question ${q.id} has prompt`);
        assert.ok(q.explanation || q.answer, `${subjectId} question ${q.id} has feedback explanation or answer`);
      }
    }
  });
});
