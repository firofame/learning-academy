import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  checkEnglishAnswer,
  getEnglishLesson,
  getEnglishLessonForGrade,
  normalizeEnglishAnswer,
  ENGLISH_SECTIONS,
  SHIZA_ENGLISH_LESSON
} from '../data/english';



describe('Shiza Grade 6 English curriculum & study notes coverage', () => {

  test('covers all 3 units and 56 questions from the supplied classwork notes compendium', () => {
    assert.equal(getEnglishLesson('shiza'), SHIZA_ENGLISH_LESSON);
    assert.equal(getEnglishLessonForGrade(6), SHIZA_ENGLISH_LESSON);
    assert.equal(SHIZA_ENGLISH_LESSON.grade, 6);
    assert.equal(SHIZA_ENGLISH_LESSON.questions.length, 56);

    // Section breakdown: [unit-1: 12, unit-2: 23, unit-3: 21]
    const sectionCounts = ENGLISH_SECTIONS.map(section =>
      SHIZA_ENGLISH_LESSON.questions.filter(q => q.section === section.id).length
    );
    assert.deepEqual(sectionCounts, [12, 23, 21]);

    // Check all questions have valid prompt, answer, explanation, marking criteria
    for (const q of SHIZA_ENGLISH_LESSON.questions) {
      assert.ok(q.id.startsWith('g6-eng-'));
      assert.ok(q.prompt.length > 5);
      assert.ok(q.answer.length > 0);
      assert.ok(q.markingCriteria.length > 10);
      assert.ok(q.explanation.length > 10);
      assert.ok(q.acceptedAnswers.includes(q.answer));
    }

    // Verify study cards
    assert.equal(SHIZA_ENGLISH_LESSON.cards.length, 6);
    for (const card of SHIZA_ENGLISH_LESSON.cards) {
      assert.ok(card.id.startsWith('g6-eng-card-'));
      assert.ok(card.title.length > 0);
      assert.ok(card.prompt.length > 0);
      assert.ok(card.answer.length > 0);
      assert.ok(card.memoryTip.length > 0);
    }
  });

  test('deterministic matching handles exact answers, casing, punctuation, and aliases', () => {
    // 1. One-word substitution with hyphenation
    const selfConfidentQ = SHIZA_ENGLISH_LESSON.questions.find(q => q.id === 'g6-eng-u2-ows-5');
    assert.ok(selfConfidentQ);
    assert.ok(checkEnglishAnswer(selfConfidentQ, 'Self-confident'));
    assert.ok(checkEnglishAnswer(selfConfidentQ, 'self confident'));
    assert.ok(checkEnglishAnswer(selfConfidentQ, 'Self-confidence'));
    assert.ok(!checkEnglishAnswer(selfConfidentQ, 'nervous'));

    // 2. Word meaning with slash/alternative
    const leadingQ = SHIZA_ENGLISH_LESSON.questions.find(q => q.id === 'g6-eng-u1-wm-4');
    assert.ok(leadingQ);
    assert.ok(checkEnglishAnswer(leadingQ, 'Chief / main'));
    assert.ok(checkEnglishAnswer(leadingQ, 'chief'));
    assert.ok(checkEnglishAnswer(leadingQ, 'main'));
    assert.ok(checkEnglishAnswer(leadingQ, 'Chief or main'));
    assert.ok(!checkEnglishAnswer(leadingQ, 'trailing'));

    // 3. Archaic term aliases
    const thyQ = SHIZA_ENGLISH_LESSON.questions.find(q => q.id === 'g6-eng-u3-vam-2');
    assert.ok(thyQ);
    assert.ok(checkEnglishAnswer(thyQ, "An archaic/poetic form of 'your'"));
    assert.ok(checkEnglishAnswer(thyQ, 'your'));
    assert.ok(checkEnglishAnswer(thyQ, 'Your'));

    const wertQ = SHIZA_ENGLISH_LESSON.questions.find(q => q.id === 'g6-eng-u3-vam-6');
    assert.ok(wertQ);
    assert.ok(checkEnglishAnswer(wertQ, "Archaic second-person past form of 'were' (you were)"));
    assert.ok(checkEnglishAnswer(wertQ, 'you were'));

    // 4. Model sentence deterministic pass for sentence formation
    const panopliedQ = SHIZA_ENGLISH_LESSON.questions.find(q => q.id === 'g6-eng-u2-sf-1');
    assert.ok(panopliedQ);
    assert.ok(checkEnglishAnswer(panopliedQ, 'The sky was panoplied with stars sparkling in the quiet night.'));
    assert.ok(checkEnglishAnswer(panopliedQ, 'the sky was panoplied with stars sparkling in the quiet night'));

    const immemorialSentenceQ = SHIZA_ENGLISH_LESSON.questions.find(q => q.id === 'g6-eng-u3-sa-1');
    assert.ok(immemorialSentenceQ);
    assert.ok(checkEnglishAnswer(immemorialSentenceQ, 'The hills have stood here since time immemorial.'));
    assert.ok(checkEnglishAnswer(immemorialSentenceQ, 'the hills have stood here since time immemorial'));

    // Rejection of empty or irrelevant answer
    assert.equal(checkEnglishAnswer(panopliedQ, ''), false);
    assert.equal(checkEnglishAnswer(panopliedQ, 'I like apples.'), false);
  });

  test('normalizes answers properly', () => {
    assert.equal(normalizeEnglishAnswer('  "Hello—World"  '), 'hello-world');
    assert.equal(normalizeEnglishAnswer("It's ‘good’"), 'its good');
  });

});
