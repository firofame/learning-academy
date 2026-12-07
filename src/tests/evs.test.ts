import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  checkEvsAnswer,
  getEvsLesson,
  getEvsLessonForGrade,
  normalizeEvsAnswer,
  EVS_SECTIONS,
  FAZIA_EVS_LESSON
} from '../data/evs';



describe('Fazia Grade 2 EVS curriculum & notebook coverage', () => {

  test('covers all 5 lessons and 71 questions from the supplied primary notebook', () => {
    assert.equal(getEvsLesson('fazia'), FAZIA_EVS_LESSON);
    assert.equal(getEvsLessonForGrade(2), FAZIA_EVS_LESSON);
    assert.equal(FAZIA_EVS_LESSON.grade, 2);
    assert.equal(FAZIA_EVS_LESSON.questions.length, 71);

    // Section breakdown: [Our Food: 11, Our Clothes: 16, Our Houses: 15, Our Transport: 19, Our Festivals: 10]
    const sectionCounts = EVS_SECTIONS.map(section =>
      FAZIA_EVS_LESSON.questions.filter(q => q.section === section.id).length
    );
    assert.deepEqual(sectionCounts, [11, 16, 15, 19, 10]);

    // Unique IDs
    const ids = FAZIA_EVS_LESSON.questions.map(q => q.id);
    assert.equal(new Set(ids).size, 71);

    // Cards check
    assert.equal(FAZIA_EVS_LESSON.cards.length, 5);

    // Prompt and answer checks
    for (const q of FAZIA_EVS_LESSON.questions) {
      assert.ok(q.prompt.length > 0, `Question ${q.id} prompt is empty`);
      assert.ok(q.answer.length > 0, `Question ${q.id} answer is empty`);
      assert.equal(checkEvsAnswer(q, q.answer), true, `Question ${q.id} failed checking its own answer: ${q.answer}`);
      assert.equal(checkEvsAnswer(q, ''), false, `Question ${q.id} accepted empty answer`);
      assert.equal(checkEvsAnswer(q, '   '), false, `Question ${q.id} accepted whitespace-only answer`);
    }

    // Availability checks
    assert.throws(() => getEvsLesson('shiza'), /EVS is not available for Grade 6/);
    assert.equal(getEvsLessonForGrade(6), undefined);
    assert.equal(getEvsLessonForGrade(1), undefined);
  });

  test('normalizes answers and accepts valid aliases', () => {
    assert.equal(normalizeEvsAnswer('  Rice and Wheat.  '), 'rice and wheat');
    assert.equal(normalizeEvsAnswer('Cotton Clothes!'), 'cotton clothes');
    assert.equal(normalizeEvsAnswer('Rice & Wheat.'), 'rice and wheat');
    assert.equal(normalizeEvsAnswer('bones & muscles, ;'), 'bones and muscles');

    // Fill in blanks aliases
    const foodQ3 = FAZIA_EVS_LESSON.questions.find(q => q.id === 'g2-evs-l2-fill-3')!;
    assert.equal(checkEvsAnswer(foodQ3, 'bones and muscles'), true);
    assert.equal(checkEvsAnswer(foodQ3, 'muscles and bones'), true);
    assert.equal(checkEvsAnswer(foodQ3, 'Bones, Muscles'), true);
    assert.equal(checkEvsAnswer(foodQ3, 'bones & muscles'), true);

    const foodQ4 = FAZIA_EVS_LESSON.questions.find(q => q.id === 'g2-evs-l2-fill-4')!;
    assert.equal(checkEvsAnswer(foodQ4, 'Rice & Wheat'), true);
    assert.equal(checkEvsAnswer(foodQ4, 'Rice, wheat'), true);

    const clothesQ7 = FAZIA_EVS_LESSON.questions.find(q => q.id === 'g2-evs-l3-fill-7')!;
    assert.equal(checkEvsAnswer(clothesQ7, 'rubber and plastic'), true);
    assert.equal(checkEvsAnswer(clothesQ7, 'rubber or plastics'), true);

    const housesQ2 = FAZIA_EVS_LESSON.questions.find(q => q.id === 'g2-evs-l4-fill-2')!;
    assert.equal(checkEvsAnswer(housesQ2, 'flats, apartments'), true);
    assert.equal(checkEvsAnswer(housesQ2, 'apartments or flats'), true);

    const transportQ4 = FAZIA_EVS_LESSON.questions.find(q => q.id === 'g2-evs-l5-fill-4')!;
    assert.equal(checkEvsAnswer(transportQ4, 'Camels'), true);
    assert.equal(checkEvsAnswer(transportQ4, 'camel'), true);

    const festivalQ1 = FAZIA_EVS_LESSON.questions.find(q => q.id === 'g2-evs-l6-fill-1')!;
    assert.equal(checkEvsAnswer(festivalQ1, 'festival of colours'), true);
    assert.equal(checkEvsAnswer(festivalQ1, 'festival of colors'), true);

    const festivalQ3 = FAZIA_EVS_LESSON.questions.find(q => q.id === 'g2-evs-l6-fill-3')!;
    assert.equal(checkEvsAnswer(festivalQ3, 'semiya'), true);
    assert.equal(checkEvsAnswer(festivalQ3, 'sevvian'), true);
  });

  test('true/false and multiple-choice questions evaluate correctly', () => {
    const tfQuestion = FAZIA_EVS_LESSON.questions.find(q => q.id === 'g2-evs-l3-tf-1')!;
    assert.equal(checkEvsAnswer(tfQuestion, 'True'), true);
    assert.equal(checkEvsAnswer(tfQuestion, 'true'), true);
    assert.equal(checkEvsAnswer(tfQuestion, 'False'), false);

    const mcqQuestion = FAZIA_EVS_LESSON.questions.find(q => q.id === 'g2-evs-l4-match-1')!;
    assert.equal(checkEvsAnswer(mcqQuestion, 'is made of blocks of snow'), true);
    assert.equal(checkEvsAnswer(mcqQuestion, 'is made of canvas'), false);
  });

  test('written questions have explicit marking criteria', () => {
    const writtenQuestions = FAZIA_EVS_LESSON.questions.filter(q => q.kind === 'written');
    assert.equal(writtenQuestions.length, 19); // 5 (food) + 4 (clothes) + 5 (houses) + 5 (transport)
    for (const q of writtenQuestions) {
      assert.ok('markingCriteria' in q && q.markingCriteria.length > 0, `Written question ${q.id} missing criteria`);
    }
  });
});

