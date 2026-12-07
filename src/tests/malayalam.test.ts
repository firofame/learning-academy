import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  checkMalayalamAnswer,
  FAZIA_MALAYALAM_LESSON,
  getMalayalamLesson,
  getMalayalamLessonForGrade,
  MALAYALAM_SECTIONS,
  SHIZA_MALAYALAM_LESSON
} from '../data/malayalam';



describe('Fazia Grade 2 Malayalam exam portions', () => {

  test('covers all seven provided sections and 77 practice questions', () => {
    assert.equal(getMalayalamLesson('fazia').grade, 2);
    assert.equal(FAZIA_MALAYALAM_LESSON.questions.length, 77);
    assert.deepEqual(
      MALAYALAM_SECTIONS.map(section =>
        FAZIA_MALAYALAM_LESSON.questions.filter(question => question.section === section.id).length
      ),
      [15, 10, 15, 9, 17, 4, 7]
    );
    for (const question of FAZIA_MALAYALAM_LESSON.questions) {
      assert.ok(question.prompt.length > 0);
      assert.ok(question.answer.length > 0);
      assert.equal(checkMalayalamAnswer(question, question.answer), true);
      assert.equal(checkMalayalamAnswer(question, ''), false);
    }
    assert.equal(getMalayalamLessonForGrade(2), FAZIA_MALAYALAM_LESSON);
    assert.equal(getMalayalamLessonForGrade(3), undefined);
  });

  test('frames revision cues as paired lookups and preserves the supplied final sign rows', () => {
    const revisionQuestions = FAZIA_MALAYALAM_LESSON.questions.filter(question => question.section === 'revision');
    assert.ok(revisionQuestions.every(question =>
      question.prompt.startsWith('ഈ അക്ഷരക്കൂട്ടങ്ങൾക്ക് നൽകിയിരിക്കുന്ന വാക്ക് എഴുതുക:')
    ));
    assert.equal(revisionQuestions[2].prompt, 'ഈ അക്ഷരക്കൂട്ടങ്ങൾക്ക് നൽകിയിരിക്കുന്ന വാക്ക് എഴുതുക: ന്ത്, ന്ന്.');
    assert.equal(revisionQuestions[2].answer, 'പന്ത്');
    assert.equal(revisionQuestions[5].prompt, 'ഈ അക്ഷരക്കൂട്ടങ്ങൾക്ക് നൽകിയിരിക്കുന്ന വാക്ക് എഴുതുക: സ്ഥ, സ്ത.');
    assert.equal(revisionQuestions[5].answer, 'പുസ്തകം');

    const signQuestions = FAZIA_MALAYALAM_LESSON.questions.filter(question => question.section === 'signs');
    assert.deepEqual(signQuestions.slice(-3).map(question => [question.prompt, question.answer]), [
      ['പട്ടികയിൽ "്ര" എന്നതിന് നൽകിയിരിക്കുന്ന ചിഹ്നം എഴുതുക.', '്ര'],
      ['പട്ടികയിൽ "വ" എന്നതിന് നൽകിയിരിക്കുന്ന ചിഹ്നം എഴുതുക.', '്വ'],
      ['പട്ടികയിൽ "യ" എന്നതിന് നൽകിയിരിക്കുന്ന ചിഹ്നം എഴുതുക.', '്യ']
    ]);
  });

  test('two-word questions accept either order but require both distinct examples', () => {
    const question = FAZIA_MALAYALAM_LESSON.questions.find(entry => entry.kind === 'pair');
    assert.ok(question && question.kind === 'pair');
    assert.equal(
      checkMalayalamAnswer(question, `${question.answerWords[1]} ${question.answerWords[0]}`),
      true
    );
    assert.equal(checkMalayalamAnswer(question, question.answerWords[0]), false);
    assert.equal(
      checkMalayalamAnswer(question, `${question.answerWords[0]}, ${question.answerWords[0]}`),
      false
    );
  });

  test('text answers normalize Unicode composition and surrounding punctuation', () => {
    const question = FAZIA_MALAYALAM_LESSON.questions.find(entry => entry.answer === 'മുയൽ');
    assert.ok(question);
    assert.equal(checkMalayalamAnswer(question, `${'മുയൽ'.normalize('NFD')}.`), true);
    assert.equal(checkMalayalamAnswer(question, 'മാൻ'), false);
  });

});

describe('Shiza Grade 6 Malayalam exam portions', () => {

  test('covers all 176 supplied exercises across ten sections without renumbering earlier questions', () => {
    const lesson = getMalayalamLesson('shiza');
    assert.equal(lesson.grade, 6);
    assert.equal(lesson, SHIZA_MALAYALAM_LESSON);
    assert.equal(lesson.questions.length, 176);
    assert.deepEqual(
      lesson.sections.map(section =>
        lesson.questions.filter(question => question.section === section.id).length
      ),
      [62, 2, 8, 14, 10, 19, 18, 11, 7, 25]
    );
    assert.equal(new Set(lesson.questions.map(question => question.id)).size, 176);
    const previousQuestions = lesson.questions.slice(0, 69);
    assert.ok(previousQuestions.every(question => /^g6-mal-(?:l[12]-|vigraham-)/u.test(question.id)));
    assert.equal(previousQuestions[0].id, 'g6-mal-l1-meaning-1');
    assert.equal(previousQuestions.at(-1)?.id, 'g6-mal-l2-answer-6');
    for (const [number, count] of [[3, 37], [4, 24], [5, 46]]) {
      const questions = lesson.questions.filter(question => question.id.startsWith(`g6-mal-l${number}-`));
      assert.equal(questions.length, count, `Lesson ${number} matches its supplied exercise count`);
      assert.ok(questions.every(question => question.prompt.startsWith(`പാഠം ${number} · `)));
    }
    for (const question of lesson.questions) {
      assert.ok(question.prompt.length > 0);
      assert.ok(question.answer.length > 0);
      assert.equal(checkMalayalamAnswer(question, question.answer), true);
      assert.equal(checkMalayalamAnswer(question, ''), false);
      assert.equal(/[\u0000\uFFFD]/u.test(question.prompt + question.answer), false);
    }
  });

  test('preserves supplied answers and flags source gaps rather than inventing exercises', () => {
    for (const [id, answer] of [
      ['g6-mal-l3-meaning-6', 'കണ്ടുപിടിച്ചയാൾ'],
      ['g6-mal-l3-gender-3', 'രാജ്ഞി'],
      ['g6-mal-l3-split-3', 'കോർത്ത് + ഇണക്കി'],
      ['g6-mal-l3-join-3', 'ധാരാളമുണ്ട്'],
      ['g6-mal-l3-vigraham-1', 'രാജാവിന്റെ പത്നി'],
      ['g6-mal-l4-meaning-5', 'പതിനായിരം'],
      ['g6-mal-l4-synonym-2', 'ആഗ്രഹം, ഇച്ഛ'],
      ['g6-mal-l4-join-1', 'വസ്ത്രമതുപോലും'],
      ['g6-mal-l5-meaning-13', 'അഭിനന്ദിച്ച് നൽകുന്ന സമ്മാനം'],
      ['g6-mal-l5-synonym-2', 'വ്യസനം, ശോകം, കദനം'],
      ['g6-mal-l5-split-5', 'രക്ഷിക്കാൻ + എത്തിയ'],
      ['g6-mal-l5-vigraham-3', 'ബുദ്ധിയിലുള്ള സാമർഥ്യം']
    ]) {
      assert.equal(lessonQuestion(id).answer, answer);
    }
    assert.deepEqual(
      SHIZA_MALAYALAM_LESSON.questions
        .filter(question => question.id.startsWith('g6-mal-l4-answer-'))
        .map(question => question.id),
      ['g6-mal-l4-answer-4', 'g6-mal-l4-answer-5']
    );
    assert.match(SHIZA_MALAYALAM_LESSON.sourceNote, /poem lines are not supplied/);
    assert.match(SHIZA_MALAYALAM_LESSON.sourceNote, /ആദ്യകൃതി.*teacher confirmation/);
  });

  test('uses the supplied അപ്രതീക്ഷിതം sentence cue under its original stable ID', () => {
    const question = lessonQuestion('g6-mal-l2-sentence-2');
    assert.match(question.prompt, /“അപ്രതീക്ഷിതം”/);
    assert.equal(checkMalayalamAnswer(question, 'അപ്രതീക്ഷിതമായി എനിക്ക് ഒരു മിഠായി കിട്ടി.'), true);
    assert.equal(checkMalayalamAnswer(question, 'പ്രതീക്ഷയോടെ എനിക്ക് ഒരു മിഠായി കിട്ടി.'), false);
    assert.ok(question.kind === 'written');
    assert.match(question.markingCriteria, /uses അപ്രതീക്ഷിതം or an inflected form/);
  });

  test('checks both multiple meanings locally in either order without accepting duplicates', () => {
    const question = lessonQuestion('g6-mal-l4-multiple-meaning-1');
    assert.equal(question.section, 'multiple-meanings');
    assert.equal(checkMalayalamAnswer(question, 'ധനം, ആശയം'), true);
    assert.equal(checkMalayalamAnswer(question, 'ആശയം'), false);
    assert.equal(checkMalayalamAnswer(question, 'ധനം, ധനം'), false);
    const second = lessonQuestion('g6-mal-l5-multiple-meaning-1');
    assert.equal(checkMalayalamAnswer(second, 'മനസ്സിലാക്കിക്കൊടുക്കുക, അണിയിക്കുക'), true);
    assert.equal(checkMalayalamAnswer(second, 'അണിയിക്കുക'), false);
  });

  test('checks split words in order and accepts the notebook’s alternative split', () => {
    const standard = lessonQuestion('g6-mal-l1-split-1');
    assert.equal(checkMalayalamAnswer(standard, 'ചാലെ + പിടിച്ച് + അങ്ങ്'), true);
    assert.equal(checkMalayalamAnswer(standard, 'ചാലെ, പിടിച്ച്, അങ്ങ്'), true);
    assert.equal(checkMalayalamAnswer(standard, 'ചാലെ പിടിച്ച് അങ്ങ്'), true);
    assert.equal(checkMalayalamAnswer(standard, 'ചാലെ + പിടിച്ച് അങ്ങ്'), true);
    assert.equal(checkMalayalamAnswer(standard, 'ചാലെ, പിടിച്ച് + അങ്ങ്'), true);
    assert.equal(checkMalayalamAnswer(standard, 'പിടിച്ച് + ചാലെ + അങ്ങ്'), false);
    assert.equal(checkMalayalamAnswer(standard, 'ചാലെ + പിടിച്ച്'), false);

    const notebookVariant = lessonQuestion('g6-mal-l2-split-4');
    assert.equal(checkMalayalamAnswer(notebookVariant, 'വഴങ്ങുക + ഇല്ല'), true);
    assert.equal(checkMalayalamAnswer(notebookVariant, 'വഴങ്ങി + ഇല്ല'), true);
  });

  test('accepts all three synonyms in any order and requires every word', () => {
    const question = lessonQuestion('g6-mal-l2-synonym-1');
    assert.equal(checkMalayalamAnswer(question, 'ജഗത്ത്, ഭുവനം, വിശ്വം'), true);
    assert.equal(checkMalayalamAnswer(question, 'വിശ്വം ജഗത്ത് ഭുവനം'), true);
    assert.equal(checkMalayalamAnswer(question, 'ജഗത്ത്, ഭുവനം'), false);
    assert.equal(checkMalayalamAnswer(question, 'ജഗത്ത്, ഭുവനം, ജഗത്ത്'), false);
  });

});

function lessonQuestion(id: string) {
  return SHIZA_MALAYALAM_LESSON.questions.find(question => question.id === id)!;
}
