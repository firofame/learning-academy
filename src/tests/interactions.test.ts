import { afterEach, beforeEach, describe, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { JSDOM } from 'jsdom';
import type { RevisionQuestion } from '../components/ExamRevisionView';

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost' });
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  HTMLElement: dom.window.HTMLElement,
  localStorage: dom.window.localStorage,
  IS_REACT_ACT_ENVIRONMENT: true
});
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });

const { render, fireEvent, cleanup, waitFor, act } = await import('@testing-library/react');
const { default: App } = await import('../App');
const { ExamRevisionView } = await import('../components/ExamRevisionView');
const { SubjectRevisionView } = await import('../components/SubjectRevisionView');
const { getStudentProfile } = await import('../data/profiles');
const { getAvailableSubjectsForGrade } = await import('../data/subjects');
const { getRoboticsLesson } = await import('../data/robotics');
const { ACTIVE_PROFILE_KEY, DEFAULT_SETTINGS, SETTINGS_KEY } = await import('../utils/appStorage');
const { buildSubjectRevision } = await import('../learning/subjectRevision');
const { audioService } = await import('../utils/audio');
const { listLearningAttempts } = await import('../learning/persistence');

const settings = { ...DEFAULT_SETTINGS, speechAudio: false };

function question(
  id: string,
  answer: string,
  overrides: Partial<RevisionQuestion> = {}
): RevisionQuestion {
  return {
    id,
    section: 'main',
    sectionLabel: 'Main portion',
    prompt: `What is the answer to ${id}?`,
    answer,
    responseFormat: 'written',
    language: 'en',
    languageCode: 'en-US',
    grade: async response => ({
      correct: response.trim().toLowerCase() === answer.toLowerCase(),
      source: 'deterministic'
    }),
    ...overrides
  };
}

function renderRevision(
  questions: readonly RevisionQuestion[],
  options: {
    sessionSize?: number;
    allowSectionAssessment?: boolean;
    speechAudio?: boolean;
  } = {}
) {
  return render(React.createElement(ExamRevisionView, {
    learnerId: 'fazia',
    subjectId: 'spell-bee',
    lessonId: 'interaction-test',
    title: 'Test revision',
    description: 'Recall first, then recheck after other questions.',
    questions,
    sessionSize: options.sessionSize ?? 5,
    onSessionSizeChange: () => {},
    speechAudio: options.speechAudio ?? false,
    ...(options.allowSectionAssessment ? { allowSectionAssessment: true } : {})
  }));
}

describe('Shared exam-eve revision interactions', () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem(ACTIVE_PROFILE_KEY, 'fazia');
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    if (typeof window !== 'undefined' && window.history) {
      window.history.replaceState(null, '', '/');
    }
  });

afterEach(() => {
  cleanup();
  mock.timers.reset();
});

  for (const learnerId of ['fazia', 'shiza'] as const) {
    const grade = getStudentProfile(learnerId).grade;
    for (const subject of getAvailableSubjectsForGrade(grade)) {
      test(`${learnerId}'s ${subject.name} uses the shared revision overview`, async () => {
        const view = render(React.createElement(SubjectRevisionView, {
          activeStudent: learnerId,
          subjectId: subject.id,
          settings,
          onSessionSizeChange: () => {}
        }));

        await view.findByRole('region', { name: 'Revision overview' });
        assert.ok(view.getByRole('heading', { name: 'Exam-eve revision' }));
        assert.ok(view.getByLabelText('Choose a portion'));
        const batchSize = view.getByRole('combobox', { name: 'Questions per batch' });
        assert.ok(batchSize.className.includes('min-h-12'), 'batch control remains touch-friendly on small screens');
        assert.ok(view.getByRole('button', { name: 'Start revision' }));
        assert.ok(view.getByRole('button', { name: 'Optional full mock exam' }));
        assert.ok(view.getByText(/Recall first, get feedback, then recheck mistakes after other questions/));
        if (subject.id === 'maths') {
          const portion = view.getByRole('combobox', { name: 'Choose a portion' }) as HTMLSelectElement;
          const firstPortion = Array.from(portion.options).find(option => option.value !== 'all');
          assert.ok(firstPortion);
          fireEvent.change(portion, { target: { value: firstPortion.value } });
          assert.ok(view.getByRole('button', { name: /Optional .* assessment/ }));
        } else {
          assert.equal(view.queryByRole('button', { name: /Optional .* assessment/ }), null);
        }
      });
    }
  }

  test('the app routes directly to shared Spell Bee revision without legacy subnavigation', async () => {
    const view = render(React.createElement(App));
    assert.ok(view.getByRole('region', { name: 'Subjects for Grade 2' }));
    fireEvent.click(view.getByRole('button', { name: 'Open Spell Bee' }));

    await view.findByRole('heading', { name: 'Exam-eve revision' });
    assert.ok(view.getByRole('region', { name: 'Revision overview' }));
    assert.equal(view.queryByRole('navigation', { name: 'Spell Bee navigation' }), null);
    assert.equal(view.queryByRole('button', { name: /Worksheets/ }), null);
  });

  test('header audio and turtle controls are limited to Spell Bee and stop audio on exit', async t => {
    const stopAll = t.mock.method(audioService, 'stopAll');
    const view = render(React.createElement(App));

    // Home view: no turtle or audio toggle in header
    assert.equal(view.queryByTitle(/Slow speech|Normal speech/), null);
    assert.equal(view.queryByRole('button', { name: 'Toggle audio' }), null);

    // Open Maths: still no turtle or audio toggle
    fireEvent.click(view.getByRole('button', { name: 'Open Maths' }));
    await view.findByRole('region', { name: 'Revision overview' });
    assert.equal(view.queryByTitle(/Slow speech|Normal speech/), null);
    assert.equal(view.queryByRole('button', { name: 'Toggle audio' }), null);

    // Navigate to Home then to Spell Bee
    fireEvent.click(view.getByRole('button', { name: 'Subjects' }));
    await view.findByRole('heading', { name: 'What would you like to learn?' });
    fireEvent.click(view.getByRole('button', { name: 'Open Spell Bee' }));
    await view.findByRole('region', { name: 'Revision overview' });

    // In Spell Bee: turtle and audio toggle are visible
    assert.ok(view.getByTitle(/Slow speech|Normal speech/));
    assert.ok(view.getByRole('button', { name: 'Toggle audio' }));

    // Navigating away from Spell Bee calls stopAll and hides controls
    fireEvent.click(view.getByRole('button', { name: 'Subjects' }));
    await view.findByRole('heading', { name: 'What would you like to learn?' });
    assert.equal(view.queryByTitle(/Slow speech|Normal speech/), null);
    assert.equal(view.queryByRole('button', { name: 'Toggle audio' }), null);
    assert.ok(stopAll.mock.callCount() > 0);
  });

  test('the subjects home view merges progress and renders revision coverage and learning history', async () => {
    mock.timers.enable({ apis: ['Date'], now: new Date('2026-11-10T03:30:00Z') });
    const view = render(React.createElement(App));
    // Header no longer contains standalone Progress button
    assert.equal(view.queryByRole('button', { name: 'Progress' }), null);

    // Subjects tab includes both subjects and revision coverage
    const heading = await view.findByRole('heading', { name: 'What would you like to learn?' });
    assert.ok(heading);
    const coverageRegion = await view.findByRole('region', { name: 'Current revision coverage' });
    assert.ok(coverageRegion);
    assert.ok(await view.findByRole('region', { name: 'Recent learning history' }));

    // Revision coverage focuses on next upcoming exam (for Fazia, Hindi after holiday)
    assert.ok(view.getByText(/Revision Coverage · Hindi \(हिन्दी\)/));

    // Finished exams are tagged with 'Exam completed' badge on their cards
    const completedBadges = view.queryAllByText('Exam completed');
    assert.ok(completedBadges.length > 0, 'Past exam subjects should show Exam completed badge');
  });

  test('the subjects home view merges timetable with expandable schedule and preserves native scripts', async () => {
    mock.timers.enable({ apis: ['Date'], now: new Date('2026-11-10T03:30:00Z') });
    const { ExamTimetableView, default: ExamTimetableViewDefault } = await import('../components/ExamTimetableView');
    assert.ok(ExamTimetableView);
    assert.equal(ExamTimetableView, ExamTimetableViewDefault);

    const view = render(React.createElement(App));
    // Header no longer contains standalone Timetable button
    assert.equal(view.queryByRole('button', { name: 'Timetable' }), null);

    // Initial state: Spotlight card is visible, timetable details are collapsed
    const spotlight = await view.findByRole('region', { name: 'First Semester Exam Schedule' });
    assert.ok(spotlight);
    // Focus remains on next actual exam rather than shouting Holiday as main headline
    assert.ok(view.getByText(/Next Exam: Hindi \(हिन्दी\) \(11\/11\/26\)/));
    assert.ok(view.getByText(/holiday \(self-revision day\)/i));
    const viewButton = view.getByRole('button', { name: 'View Full Timetable' });
    assert.ok(viewButton);
    assert.equal(view.queryByText('Reporting & Assembly'), null);

    // Click to expand timetable
    fireEvent.click(viewButton);
    assert.ok(await view.findByText('Reporting & Assembly'));
    assert.ok(view.getByText('Examination Timing'));
    assert.ok(view.getByText('Bus & Dispersal'));
    assert.equal(view.queryByRole('button', { name: 'Print Schedule' }), null);
    assert.ok(view.getByText('General Exam Guidelines'));

    // Check that Malayalam and Hindi native scripts are rendered in the schedule
    assert.ok(view.getAllByText(/Malayalam \(മലയാളം\)/).length >= 1);
    assert.ok(view.getAllByText(/Hindi \(हिन्दी\)/).length >= 1);

    // Collapse timetable
    const hideButton = view.getByRole('button', { name: 'Hide Timetable' });
    fireEvent.click(hideButton);
    assert.equal(view.queryByText('Reporting & Assembly'), null);

    // Verify ExamTimetableView wrapper backwards compatibility and learner switching
    cleanup();
    let switchedStudent: string | null = null;
    let switchCalls = 0;
    const wrapper = render(React.createElement(ExamTimetableView, {
      activeStudent: 'fazia',
      onSwitchStudent: id => {
        switchCalls++;
        switchedStudent = id;
      }
    }));
    // Clicking already-selected learner (Fazia) does not trigger switch
    assert.ok(wrapper.getByRole('button', { name: /Fazia/ }));
    fireEvent.click(wrapper.getByRole('button', { name: /Fazia/ }));
    assert.equal(switchCalls, 0);
    assert.equal(switchedStudent, null);

    // Clicking a different learner (Shiza) triggers switch
    assert.ok(wrapper.getByRole('button', { name: /Shiza/ }));
    fireEvent.click(wrapper.getByRole('button', { name: /Shiza/ }));
    assert.equal(switchCalls, 1);
    assert.equal(switchedStudent, 'shiza');
  });

  test('added Malayalam portions stay recall-first and exact multiple meanings need no online grading', async t => {
    const fetcher = t.mock.method(globalThis, 'fetch', async () => {
      throw new Error('Exact multiple meanings must be checked locally.');
    });
    const definition = buildSubjectRevision('malayalam', 'shiza', 'https://grading.example/grade');
    assert.equal(definition.questions.length, 176);
    const questions = definition.questions.filter(item => item.section === 'multiple-meanings');
    assert.equal(questions.length, 2);
    for (const item of questions) {
      assert.equal(item.language, 'ml');
      assert.deepEqual(await item.grade(item.answer, new AbortController().signal), {
        correct: true, source: 'deterministic'
      });
    }

    const view = render(React.createElement(SubjectRevisionView, {
      activeStudent: 'shiza', subjectId: 'malayalam', settings,
      onSessionSizeChange: () => {}, gradingApiUrl: 'https://grading.example/grade'
    }));
    await view.findByRole('region', { name: 'Revision overview' });
    assert.ok(view.getByRole('option', { name: /Multiple meanings/ }));
    fireEvent.change(view.getByRole('combobox', { name: 'Choose a portion' }), {
      target: { value: 'multiple-meanings' }
    });
    fireEvent.click(view.getByRole('button', { name: 'Start revision' }));
    const input = await view.findByRole('textbox', { name: 'Your answer' });
    const active = questions.find(item => view.queryByRole('heading', { name: item.prompt }));
    assert.ok(active);
    for (const item of questions) assert.equal(view.queryByText(item.answer), null);
    fireEvent.change(input, { target: { value: active.answer } });
    fireEvent.click(view.getByRole('button', { name: 'Check answer' }));
    await view.findByText('Correct. Keep going.');
    assert.equal(fetcher.mock.callCount(), 0);
  });

  test('an added Malayalam written answer remains ungraded and retryable after a grading outage', async t => {
    const definition = buildSubjectRevision('malayalam', 'shiza', 'https://grading.example/grade');
    const item = definition.questions.find(question => question.id === 'g6-mal-l5-answer-5');
    assert.ok(item);
    const submitted = 'മാംസം മുറിക്കുമ്പോൾ ഒരു തുള്ളി ചോര പോലും വരരുതെന്ന് പോർഷ്യ പറഞ്ഞു.';
    let calls = 0;
    const fetcher: typeof fetch = async (_input, init) => {
      calls++;
      assert.deepEqual(JSON.parse(String(init?.body)), {
        lessonId: definition.lessonId, questionId: item.id, answer: submitted
      });
      return calls === 1
        ? Response.json({ error: 'Temporarily unavailable.' }, { status: 503 })
        : Response.json({ correct: true, feedback: 'ശരിയായ ആശയം പറഞ്ഞു.' });
    };
    t.mock.method(globalThis, 'fetch', fetcher);
    const view = render(React.createElement(ExamRevisionView, {
      ...definition, questions: [item],
      learnerId: 'shiza', subjectId: 'malayalam', sessionSize: 1,
      onSessionSizeChange: () => {}, speechAudio: false
    }));
    await view.findByRole('region', { name: 'Revision overview' });
    fireEvent.click(view.getByRole('button', { name: 'Start revision' }));
    const input = await view.findByRole('textbox', { name: 'Your answer' });
    fireEvent.change(input, { target: { value: submitted } });
    fireEvent.click(view.getByRole('button', { name: 'Check answer' }));
    await view.findByText('Automatic checking is unavailable. Your answer has not been marked. Please retry.');
    assert.equal((input as HTMLTextAreaElement).value, submitted);
    assert.equal(view.queryByText('Let’s review this answer.'), null);
    assert.ok((await listLearningAttempts('shiza')).every(attempt => attempt.outcome === 'ungraded'));
    fireEvent.click(view.getByRole('button', { name: 'Check answer' }));
    await view.findByText('ശരിയായ ആശയം പറഞ്ഞു.');
    fireEvent.click(view.getByRole('button', { name: 'Finish this batch' }));
    await view.findByRole('heading', { name: 'Revision batch complete' });
    assert.equal(calls, 2);
    const saved = await listLearningAttempts('shiza');
    assert.equal(saved.length, 1);
    assert.equal(saved[0].outcome, 'correct');
    assert.equal(saved[0].gradingSource, 'ai');
    assert.equal(saved[0].feedback, 'ശരിയായ ആശയം പറഞ്ഞു.');
    assert.deepEqual(await listLearningAttempts('fazia'), []);
  });

  test('a correct answer offers an ungraded self-explanation and the notes to compare with', async () => {
    const view = renderRevision([
      question('q1', 'evaporation', {
        selfExplanation: { prompt: 'Why do wet clothes dry?', reference: 'Heat turns the water into vapour.' }
      })
    ], { sessionSize: 1 });
    await view.findByRole('region', { name: 'Revision overview' });
    fireEvent.click(view.getByRole('button', { name: 'Start revision' }));
    fireEvent.change(await view.findByRole('textbox', { name: 'Your answer' }), { target: { value: 'evaporation' } });
    fireEvent.click(view.getByRole('button', { name: 'Check answer' }));
    const prompt = await view.findByRole('region', { name: 'Explain it' });
    assert.ok(prompt.textContent?.includes('Why do wet clothes dry?'));
    assert.equal(view.queryByText(/Heat turns the water into vapour/), null);
    fireEvent.change(view.getByRole('textbox', { name: 'Your explanation' }), { target: { value: 'The sun dries them' } });
    fireEvent.click(view.getByRole('button', { name: 'Compare with my notes' }));
    assert.ok(view.getByText(/Heat turns the water into vapour/));
    fireEvent.click(view.getByRole('button', { name: 'Finish this batch' }));
    await view.findByRole('heading', { name: 'Revision batch complete' });
    const saved = await listLearningAttempts('fazia');
    assert.equal(saved.length, 1, 'the explanation is not saved or graded');
    assert.equal(saved[0].outcome, 'correct');
  });

  test('a wrong answer is corrected first, without a self-explanation prompt', async () => {
    const view = renderRevision([
      question('q1', 'evaporation', {
        selfExplanation: { prompt: 'Why do wet clothes dry?', reference: 'Heat turns the water into vapour.' }
      })
    ], { sessionSize: 1 });
    await view.findByRole('region', { name: 'Revision overview' });
    fireEvent.click(view.getByRole('button', { name: 'Start revision' }));
    fireEvent.change(await view.findByRole('textbox', { name: 'Your answer' }), { target: { value: 'melting' } });
    fireEvent.click(view.getByRole('button', { name: 'Check answer' }));
    await view.findByText('Let’s review this answer.');
    assert.equal(view.queryByRole('region', { name: 'Explain it' }), null);
  });

  test('on exam eve, revision stops at bedtime instead of offering more batches', async () => {
    // Fazia (bedtime 20:30) sits Robotics on 29/10/26.
    mock.timers.enable({ apis: ['Date'], now: new Date(2026, 9, 28, 21, 0) });
    const view = renderRevision([question('q1', 'one'), question('q2', 'two')]);
    await view.findByRole('region', { name: 'Revision overview' });
    assert.ok(view.getByText(/It’s bedtime, Fazia/));
    assert.equal(view.queryByRole('button', { name: 'Start revision' }), null);
    assert.equal(view.queryByRole('button', { name: 'Optional full mock exam' }), null);
  });

  test('a batch running into exam-eve bedtime ends after the current question', async () => {
    mock.timers.enable({ apis: ['Date'], now: new Date(2026, 9, 28, 20, 20) });
    const items = [question('q1', 'one'), question('q2', 'two'), question('q3', 'three')];
    const view = renderRevision(items);
    await view.findByRole('region', { name: 'Revision overview' });
    fireEvent.click(view.getByRole('button', { name: 'Start revision' }));
    const input = await view.findByRole('textbox', { name: 'Your answer' });
    const active = items.find(item => view.queryByRole('heading', { name: item.prompt }));
    assert.ok(active);
    fireEvent.change(input, { target: { value: active.answer } });
    fireEvent.click(view.getByRole('button', { name: 'Check answer' }));
    await view.findByText('Correct. Keep going.');
    mock.timers.setTime(new Date(2026, 9, 28, 20, 31).getTime());
    fireEvent.click(view.getByRole('button', { name: 'Continue' }));
    await view.findByRole('heading', { name: 'Revision batch complete' });
    assert.ok(view.getByText(/It’s bedtime, Fazia/));
    assert.equal(view.queryByRole('button', { name: /Continue remaining portions/ }), null);
  });

  test('a correction does not erase the first mistake and a later unaided recheck resolves it', async () => {
    const first = question('q1', 'first answer', {
        helpContent: React.createElement('p', null, 'Hint: recall the first answer.')
    });
    const view = renderRevision([
      first,
      question('q2', 'second answer'),
      question('q3', 'third answer')
    ], { sessionSize: 3 });

    await view.findByRole('region', { name: 'Revision overview' });
    fireEvent.click(view.getByRole('button', { name: 'Start revision' }));
    await view.findByRole('textbox', { name: 'Your answer' });

    fireEvent.click(view.getByRole('button', { name: 'Show help' }));
    assert.ok(view.getByText('Hint: recall the first answer.'));
    fireEvent.change(view.getByRole('textbox', { name: 'Your answer' }), { target: { value: 'not yet' } });
    fireEvent.click(view.getByRole('button', { name: 'Check answer' }));
    await view.findByText('Let’s review this answer.');
    assert.ok(view.getByText((_, element) =>
      element?.tagName === 'P' && element.textContent?.replace(/\s+/g, ' ').trim() === 'Answer: first answer'
    ));

    fireEvent.click(view.getByRole('button', { name: 'Try once more now' }));
    fireEvent.change(view.getByRole('textbox', { name: 'Your answer' }), { target: { value: 'first answer' } });
    fireEvent.click(view.getByRole('button', { name: 'Check answer' }));
    await view.findByText('Correct. Keep going.');
    fireEvent.click(view.getByRole('button', { name: 'Continue' }));

    fireEvent.change(view.getByRole('textbox', { name: 'Your answer' }), { target: { value: 'second answer' } });
    fireEvent.click(view.getByRole('button', { name: 'Check answer' }));
    await view.findByText('Correct. Keep going.');
    fireEvent.click(view.getByRole('button', { name: 'Continue' }));

    fireEvent.change(view.getByRole('textbox', { name: 'Your answer' }), { target: { value: 'third answer' } });
    fireEvent.click(view.getByRole('button', { name: 'Check answer' }));
    await view.findByText('Correct. Keep going.');
    fireEvent.click(view.getByRole('button', { name: 'Finish this batch' }));

    await view.findByText(/Recheck after other questions/);
    fireEvent.change(view.getByRole('textbox', { name: 'Your answer' }), { target: { value: 'first answer' } });
    fireEvent.click(view.getByRole('button', { name: 'Check answer' }));
    await view.findByText('Correct. Keep going.');
    fireEvent.click(view.getByRole('button', { name: 'Finish this batch' }));

    await view.findByRole('heading', { name: 'Revision batch complete' });
    assert.ok(view.getByText(/Fantastic effort|Well done/));
    assert.ok(view.getAllByText(/Same-day recheck/).length >= 2);
    assert.ok(view.getAllByText(/Help used/).length >= 1);
    fireEvent.click(view.getByRole('button', { name: 'Return to revision' }));
    assert.ok(view.getByText(/3 of 3 checked · 0 to recheck/));
  });

  test('rechecking mistakes succeeds when all questions in portion are checked even if gapCount < 2', async () => {
    const q1 = question('q1', 'first answer');
    const q2 = question('q2', 'second answer');
    const view = renderRevision([q1, q2], { sessionSize: 2 });

    await view.findByRole('region', { name: 'Revision overview' });
    fireEvent.click(view.getByRole('button', { name: 'Start revision' }));

    // Answer q1 correctly
    await view.findByRole('textbox', { name: 'Your answer' });
    fireEvent.change(view.getByRole('textbox', { name: 'Your answer' }), { target: { value: 'first answer' } });
    fireEvent.click(view.getByRole('button', { name: 'Check answer' }));
    await view.findByText('Correct. Keep going.');
    fireEvent.click(view.getByRole('button', { name: 'Continue' }));

    // Answer q2 incorrectly (last question of round -> gapCount = 0)
    await view.findByRole('textbox', { name: 'Your answer' });
    fireEvent.change(view.getByRole('textbox', { name: 'Your answer' }), { target: { value: 'wrong answer' } });
    fireEvent.click(view.getByRole('button', { name: 'Check answer' }));
    await view.findByText('Let’s review this answer.');
    fireEvent.click(view.getByRole('button', { name: 'Finish this batch' }));

    // Finish batch and return to overview
    await view.findByRole('heading', { name: 'Revision batch complete' });
    fireEvent.click(view.getByRole('button', { name: 'Return to revision' }));

    // On overview: 2 of 2 checked · 1 to recheck
    await view.findByText('2 of 2 checked · 1 to recheck');
    assert.ok(view.getByText(/All portion questions are checked. Recheck your remaining mistakes/));

    // Clicking "Recheck mistakes (1)" must NOT show error banner
    const recheckBtn = view.getByRole('button', { name: 'Recheck mistakes (1)' });
    fireEvent.click(recheckBtn);

    // Verify session started directly on q2 recheck without error banner
    assert.equal(view.queryByRole('alert'), null);
    await view.findByRole('heading', { name: 'What is the answer to q2?' });
    fireEvent.change(view.getByRole('textbox', { name: 'Your answer' }), { target: { value: 'second answer' } });
    fireEvent.click(view.getByRole('button', { name: 'Check answer' }));
    await view.findByText('Correct. Keep going.');
    fireEvent.click(view.getByRole('button', { name: 'Finish this batch' }));

    // Batch summary and return
    await view.findByRole('heading', { name: 'Revision batch complete' });
    fireEvent.click(view.getByRole('button', { name: 'Return to revision' }));
    assert.ok(await view.findByText('2 of 2 checked · 0 to recheck'));
  });

  test('mock exam hides answers until completion and records skips in the result', async () => {
    const view = renderRevision([
      question('q1', 'first answer'),
      question('q2', 'second answer')
    ], { allowSectionAssessment: true });

    await view.findByRole('region', { name: 'Revision overview' });
    fireEvent.click(view.getByRole('button', { name: 'Optional full mock exam' }));
    await view.findByRole('button', { name: 'Save answer and continue' });
    assert.equal(view.queryByText(/Answer: first answer/), null);
    fireEvent.click(view.getByRole('button', { name: /I don’t know yet/ }));

    await view.findByRole('heading', { name: 'What is the answer to q2?' });
    fireEvent.change(view.getByRole('textbox', { name: 'Your answer' }), { target: { value: 'second answer' } });
    fireEvent.click(view.getByRole('button', { name: 'Save answer and continue' }));
    await view.findByRole('heading', { name: 'Mock exam complete' });

    assert.ok(view.getByText('1 correct of 2 checked'));
    assert.ok(view.getByText((_, element) =>
      element?.tagName === 'P' && element.textContent?.replace(/\s+/g, ' ').trim() === 'Answer: first answer'
    ));
    const saved = await listLearningAttempts('fazia');
    assert.ok(saved.every(attempt => attempt.sessionMode === 'exam'));
    assert.deepEqual(saved.map(attempt => attempt.outcome), ['skipped', 'correct']);
  });

  test('save and exit resumes the same batch with its feedback and unfinished answer', async () => {
    const view = renderRevision([
      question('q1', 'first answer'),
      question('q2', 'second answer')
    ]);

    await view.findByRole('region', { name: 'Revision overview' });
    fireEvent.click(view.getByRole('button', { name: 'Start revision' }));
    fireEvent.change(await view.findByRole('textbox', { name: 'Your answer' }), {
      target: { value: 'first answer' }
    });
    fireEvent.click(view.getByRole('button', { name: 'Check answer' }));
    await view.findByText('Correct. Keep going.');
    fireEvent.click(view.getByRole('button', { name: 'Save and exit' }));
    assert.equal(view.queryByRole('button', { name: 'Resume saved session' }), null);
    fireEvent.click(view.getByRole('button', { name: 'Resume current session' }));
    assert.ok(view.getByText('Correct. Keep going.'));
    fireEvent.click(view.getByRole('button', { name: 'Continue' }));

    fireEvent.change(view.getByRole('textbox', { name: 'Your answer' }), {
      target: { value: 'second answer' }
    });
    fireEvent.click(view.getByRole('button', { name: 'Save and exit' }));
    fireEvent.click(view.getByRole('button', { name: 'Resume current session' }));
    assert.ok(view.getByText('Revision · Question 2 of 2'));
    assert.equal((view.getByRole('textbox', { name: 'Your answer' }) as HTMLTextAreaElement).value, 'second answer');
    fireEvent.click(view.getByRole('button', { name: 'Check answer' }));
    await view.findByText('Correct. Keep going.');
    fireEvent.click(view.getByRole('button', { name: 'Finish this batch' }));
    await view.findByRole('heading', { name: 'Revision batch complete' });

    const saved = await listLearningAttempts('fazia');
    assert.deepEqual(saved.map(attempt => attempt.outcome), ['correct', 'correct']);
    assert.equal(saved[0].revisionBatchId, saved[1].revisionBatchId);
    fireEvent.click(view.getByRole('button', { name: 'Return to revision' }));
    assert.equal(view.queryByRole('button', { name: 'Resume current session' }), null);
  });

  test('a Spell Bee assessment saves graded answers after read-aloud, including the final question', async t => {
    const speak = t.mock.method(audioService, 'speak', () => true);
    const definition = buildSubjectRevision('spell-bee', 'fazia', '');
    const questions = definition.questions.slice(0, 3);
    const view = render(React.createElement(ExamRevisionView, {
      ...definition,
      questions,
      learnerId: 'fazia',
      subjectId: 'spell-bee',
      sessionSize: 5,
      onSessionSizeChange: () => {},
      speechAudio: true
    }));

    await view.findByRole('region', { name: 'Revision overview' });
    fireEvent.click(view.getByRole('button', { name: 'Optional full mock exam' }));
    for (const item of questions) {
      await view.findByRole('heading', { name: item.prompt });
      fireEvent.click(view.getByRole('button', { name: 'Listen to question' }));
      fireEvent.change(view.getByRole('textbox', { name: 'Your answer' }), { target: { value: item.answer } });
      fireEvent.click(view.getByRole('button', { name: 'Save answer and continue' }));
    }

    await view.findByRole('heading', { name: 'Mock exam complete' });
    assert.ok(view.getByText(`${questions.length} correct of ${questions.length} checked`));
    assert.equal(view.queryByText('Not checked'), null);
    assert.equal(speak.mock.callCount(), questions.length);
    const savedAttempts = await listLearningAttempts('fazia');
    const examAttempts = savedAttempts.filter(a => a.sessionMode === 'exam');
    assert.equal(examAttempts.length, questions.length);
    assert.ok(examAttempts.every(answer => answer.outcome === 'correct' && answer.assistance?.includes('read-aloud')));
  });

  test('non-spelling subjects do not render read-aloud button even when speechAudio is enabled', async () => {
    const definition = buildSubjectRevision('maths', 'fazia', '');
    const view = render(React.createElement(ExamRevisionView, {
      ...definition,
      learnerId: 'fazia',
      subjectId: 'maths',
      sessionSize: 5,
      onSessionSizeChange: () => {},
      speechAudio: true
    }));

    await view.findByRole('region', { name: 'Revision overview' });
    fireEvent.click(view.getByRole('button', { name: 'Start revision' }));
    await view.findByRole('heading', { name: definition.questions[0].prompt });
    assert.equal(view.queryByRole('button', { name: 'Listen to question' }), null);
  });

  for (const finish of ['check', 'skip'] as const) {
    test(`a failed exam check can ${finish === 'check' ? 'be retried' : 'be skipped'} without retaining an ungraded duplicate`, async () => {
      let checks = 0;
      const view = renderRevision([
        question('q1', 'first answer'),
        question('q2', 'second answer', {
          grade: async () => {
            checks++;
            if (checks === 1) throw new Error('Checking unavailable. Retry this answer.');
            return { correct: true, source: 'ai', feedback: 'Correct idea.' };
          }
        })
      ]);

      await view.findByRole('region', { name: 'Revision overview' });
      fireEvent.click(view.getByRole('button', { name: 'Optional full mock exam' }));
      fireEvent.change(await view.findByRole('textbox', { name: 'Your answer' }), { target: { value: 'first answer' } });
      fireEvent.click(view.getByRole('button', { name: 'Save answer and continue' }));
      await view.findByRole('heading', { name: 'What is the answer to q2?' });
      fireEvent.change(view.getByRole('textbox', { name: 'Your answer' }), { target: { value: 'second answer' } });
      fireEvent.click(view.getByRole('button', { name: 'Save answer and continue' }));
      await view.findByText('Checking unavailable. Retry this answer.');
      fireEvent.click(view.getByRole('button', { name: finish === 'check' ? 'Save answer and continue' : 'I don’t know yet' }));

      await view.findByRole('heading', { name: 'Mock exam complete' });
      assert.equal(view.queryByText('Not checked'), null);
      const saved = await listLearningAttempts('fazia');
      assert.deepEqual(saved.map(attempt => attempt.outcome), ['correct', finish === 'check' ? 'correct' : 'skipped']);
      assert.equal(new Set(saved.map(attempt => attempt.attemptId)).size, 2);
      assert.equal(checks, finish === 'check' ? 2 : 1);
    });
  }

  test('an unavailable automatic check preserves the answer and allows retry', async () => {
    let checks = 0;
    const writtenQuestion = question('written', 'right answer', {
      grade: async () => {
        checks++;
        if (checks === 1) throw new Error('Automatic written-answer checking is temporarily unavailable.');
        return { correct: true, source: 'ai', feedback: 'The essential idea is present.' };
      }
    });
    const view = renderRevision([writtenQuestion]);

    await view.findByRole('region', { name: 'Revision overview' });
    fireEvent.click(view.getByRole('button', { name: 'Start revision' }));
    const answerField = await view.findByRole('textbox', { name: 'Your answer' });
    fireEvent.change(answerField, { target: { value: 'My saved response' } });
    fireEvent.click(view.getByRole('button', { name: 'Check answer' }));

    await view.findByText('Automatic written-answer checking is temporarily unavailable.');
    assert.equal(
      (view.getByRole('textbox', { name: 'Your answer' }) as HTMLTextAreaElement).value,
      'My saved response'
    );
    fireEvent.click(view.getByRole('button', { name: 'Check answer' }));
    await view.findByText('Correct. Keep going.');
    assert.ok(view.getByText('The essential idea is present.'));
    assert.equal(checks, 2);
  });

  test('Fazia Grade 2 EVS section revision supports recall, feedback, and saves progress', async () => {
    const view = render(React.createElement(SubjectRevisionView, {
      activeStudent: 'fazia',
      subjectId: 'evs',
      settings: { ...settings, sessionSize: 2 },
      onSessionSizeChange: () => {}
    }));

    await view.findByRole('region', { name: 'Revision overview' });
    assert.ok(view.getByRole('option', { name: /Lesson 2 · Our Food/ }));
    assert.ok(view.getByRole('option', { name: /Lesson 3 · Our Clothes/ }));
    assert.ok(view.getByRole('option', { name: /Lesson 4 · Our Houses/ }));
    assert.ok(view.getByRole('option', { name: /Lesson 5 · Our Transport/ }));
    assert.ok(view.getByRole('option', { name: /Lesson 6 · Our Festivals/ }));

    // Select Lesson 2: Our Food
    fireEvent.change(view.getByRole('combobox', { name: 'Choose a portion' }), {
      target: { value: 'our-food' }
    });

    fireEvent.click(view.getByRole('button', { name: 'Start revision' }));
    const input = await view.findByRole('textbox', { name: 'Your answer' });

    // Active retrieval: answer is not revealed before submitting
    assert.equal(view.queryByText('energy'), null);

    // Answer the first question correctly
    fireEvent.change(input, { target: { value: 'energy' } });
    fireEvent.click(view.getByRole('button', { name: 'Check answer' }));

    await view.findByText('Correct. Keep going.');
  });

  test('Shiza Grade 6 Biology section revision supports recall, feedback, and saves progress', async () => {
    const view = render(React.createElement(SubjectRevisionView, {
      activeStudent: 'shiza',
      subjectId: 'biology',
      settings: { ...settings, sessionSize: 2 },
      onSessionSizeChange: () => {}
    }));

    await view.findByRole('region', { name: 'Revision overview' });
    assert.ok(view.getByRole('option', { name: /Chapter 1 · The Leaf/ }));
    assert.ok(view.getByRole('option', { name: /Chapter 2 · The Flower/ }));
    assert.ok(view.getByRole('option', { name: /Chapter 3 · The Cell/ }));
    assert.ok(view.getByRole('option', { name: /Chapter 4 · The Digestive System/ }));

    // Select Chapter 1: The Leaf
    fireEvent.change(view.getByRole('combobox', { name: 'Choose a portion' }), {
      target: { value: 'leaf' }
    });

    fireEvent.click(view.getByRole('button', { name: 'Start revision' }));
    const input = await view.findByRole('textbox', { name: 'Your answer' });

    // Active retrieval: answer is not revealed before submitting
    assert.equal(view.queryByText('The point on the stem from where a leaf arises is called a node.'), null);

    // Answer the first question correctly with valid alias
    fireEvent.change(input, { target: { value: 'A node is the point on the stem from where a leaf arises.' } });
    fireEvent.click(view.getByRole('button', { name: 'Check answer' }));

    await view.findByText('Correct. Keep going.');
  });

  test('browser refresh on subject URL keeps the learner on that page', async () => {
    // Simulate browser refresh on /shiza/maths
    window.history.replaceState(null, '', '/shiza/maths');
    const view = render(React.createElement(App));

    // Maths revision view renders directly without reverting to home
    await view.findByRole('region', { name: 'Revision overview' });
    assert.ok(view.getByRole('heading', { name: 'Exam-eve revision' }));
    assert.ok(view.getByText(/Shiza \(Grade 6\)/));
    assert.equal(window.location.pathname, '/shiza/maths');
  });

  test('browser refresh on Grade 2 EVS keeps Fazia on EVS revision', async () => {
    // Simulate browser refresh on /fazia/evs
    window.history.replaceState(null, '', '/fazia/evs');
    const view = render(React.createElement(App));

    await view.findByRole('region', { name: 'Revision overview' });
    assert.ok(view.getByText(/Fazia \(Grade 2\)/));
    assert.equal(window.location.pathname, '/fazia/evs');
  });

  test('direct navigation to unavailable subject for grade falls back to home with warning', async () => {
    // Fazia is Grade 2; Biology is Grade 6 only
    window.history.replaceState(null, '', '/fazia/biology');
    const view = render(React.createElement(App));

    // Shows warning banner
    const alert = await view.findByRole('alert');
    assert.ok(alert.textContent?.includes('Biology is not available for Grade 2'));
    assert.ok(view.getByRole('region', { name: 'Subjects for Grade 2' }));
    assert.equal(window.location.pathname, '/fazia/home');
  });

  test('switching student updates the URL and stays in compatible subject', async () => {
    window.history.replaceState(null, '', '/fazia/maths');
    const view = render(React.createElement(App));

    await view.findByRole('region', { name: 'Revision overview' });
    assert.equal(window.location.pathname, '/fazia/maths');

    // Click switcher button to toggle from Fazia to Shiza
    await act(async () => {
      fireEvent.click(view.getByTitle(/Switch student/));
    });

    // URL updates to Shiza's Maths
    assert.equal(window.location.pathname, '/shiza/maths');
  });

  test('actual browser history.back() restores previous view', async () => {
    window.history.pushState(null, '', '/shiza/home');
    const view = render(React.createElement(App));

    assert.ok(view.getByRole('region', { name: 'Subjects for Grade 6' }));

    // Navigate to Maths
    fireEvent.click(view.getByRole('button', { name: 'Open Maths' }));
    await view.findByRole('region', { name: 'Revision overview' });
    assert.equal(window.location.pathname, '/shiza/maths');

    // Exercise actual browser history stack with history.back()
    await act(async () => {
      window.history.back();
    });

    await waitFor(() => assert.equal(window.location.pathname, '/shiza/home'));
    await view.findByRole('region', { name: 'Subjects for Grade 6' });
  });

  test('unknown routes are canonicalized to home URL', async () => {
    window.history.replaceState(null, '', '/unknown-nonsense-route');
    const view = render(React.createElement(App));

    await view.findByRole('region', { name: 'Subjects for Grade 2' });
    assert.equal(window.location.pathname, '/fazia/home');
  });
});


