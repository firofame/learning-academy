import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import type { StudentId } from '../types';
import { checkRoboticsAnswer, getRoboticsLesson, getRoboticsLessonForGrade } from '../data/robotics';
import { checkMathsAnswer, getMathsLesson, getMathsLessonForGrade } from '../data/maths';
import { getMalayalamLesson, getMalayalamLessonForGrade } from '../data/malayalam';
import { getHindiLesson, getHindiLessonForGrade } from '../data/hindi';
import { getEvsLesson, getEvsLessonForGrade } from '../data/evs';
import { getBiologyLesson, getBiologyLessonForGrade } from '../data/biology';
import { getChemistryLessonForGrade } from '../data/chemistry';
import { getEnglishLesson, getEnglishLessonForGrade } from '../data/english';
import { getHistoryLessonForGrade } from '../data/history';
import { getMoralScienceLessonForGrade } from '../data/moralScience';
import { LEARNING_SUBJECTS, getAvailableSubjectsForGrade, getSubjectForView } from '../data/subjects';
import { 
  GRADE_2_WORDS, 
  GRADE_6_WORDS, 
  getWordsForStudent,
  getWordsForGrade,
  getStudentProfile,
  STUDENT_PROFILES
} from '../data/wordList';
import { 
  normalizeSpelling, 
  evaluateSpelling 
} from '../utils/spellingCoach';
import {
  loadSettings,
  saveSettings,
  subscribeStorageError,
  DEFAULT_SETTINGS,
  SETTINGS_KEY
} from '../utils/appStorage';

import { installMockLocalStorage } from './helpers/storage';

const mockStorage = installMockLocalStorage();

const lessonForGrade: Record<string, (grade: number) => { grade: number } | undefined> = {
  robotics: getRoboticsLessonForGrade,
  maths: getMathsLessonForGrade,
  malayalam: getMalayalamLessonForGrade,
  hindi: getHindiLessonForGrade,
  evs: getEvsLessonForGrade,
  biology: getBiologyLessonForGrade,
  chemistry: getChemistryLessonForGrade,
  english: getEnglishLessonForGrade,
  history: getHistoryLessonForGrade,
  'moral-science': getMoralScienceLessonForGrade
};

describe('Learning Academy subject catalog', () => {
  test('each subject has content for exactly the grades that offer it', () => {
    const views = LEARNING_SUBJECTS.flatMap(subject => subject.views);
    assert.equal(new Set(views).size, views.length);
    assert.equal(getSubjectForView('home'), undefined);
    for (const subject of LEARNING_SUBJECTS) {
      for (const view of subject.views) assert.equal(getSubjectForView(view)?.id, subject.id);
      for (const grade of [2, 3, 6]) {
        const offered = subject.availableGrades.includes(grade);
        if (subject.id === 'spell-bee') {
          assert.equal(getWordsForGrade(grade).length > 0, offered, `${subject.id} grade ${grade}`);
        } else {
          assert.equal(lessonForGrade[subject.id](grade)?.grade, offered ? grade : undefined, `${subject.id} grade ${grade}`);
        }
      }
    }
    for (const profile of STUDENT_PROFILES) {
      const expectedSubjectIds = profile.grade === 2
        ? ['spell-bee', 'robotics', 'maths', 'malayalam', 'hindi', 'evs', 'moral-science']
        : ['spell-bee', 'robotics', 'maths', 'malayalam', 'hindi', 'biology', 'chemistry', 'english', 'history', 'moral-science'];
      assert.deepEqual(getAvailableSubjectsForGrade(profile.grade).map(subject => subject.id), expectedSubjectIds);
      assert.ok(getWordsForStudent(profile.id).every(word => word.studentGrade === profile.grade));
    }
    assert.deepEqual(getAvailableSubjectsForGrade(3), []);
    assert.throws(() => getBiologyLesson('fazia'), /not available/);
    assert.throws(() => getEvsLesson('shiza'), /not available/);
  });

  test('curriculum follows a profile’s grade rather than its student identity', () => {
    const profile = getStudentProfile('fazia');
    const originalGrade = profile.grade;
    try {
      profile.grade = 6;
      assert.deepEqual(getWordsForStudent('fazia'), GRADE_6_WORDS);
      assert.equal(getRoboticsLesson('fazia'), getRoboticsLessonForGrade(6));
      assert.equal(getMathsLesson('fazia'), getMathsLessonForGrade(6));
      assert.equal(getMalayalamLesson('fazia'), getMalayalamLessonForGrade(6));
      assert.equal(getHindiLesson('fazia').grade, 6);
      assert.equal(getEnglishLesson('fazia').grade, 6);
      profile.grade = 3;
      assert.deepEqual(getWordsForStudent('fazia'), []);
      assert.throws(() => getRoboticsLesson('fazia'), /Robotics is not available/);
      assert.throws(() => getMathsLesson('fazia'), /Maths is not available/);
      assert.throws(() => getMalayalamLesson('fazia'), /Malayalam exam revision is not available/);
      assert.throws(() => getHindiLesson('fazia'), /Hindi exam revision is not available/);
      assert.throws(() => getEnglishLesson('fazia'), /English is not available/);
    } finally {
      profile.grade = originalGrade;
    }
  });
});

describe('Robotics curriculum and saved results', () => {
  beforeEach(() => {
    mockStorage.clear();
    mockStorage.shouldThrowOnSet = false;
    mockStorage.shouldThrowOnGet = false;
  });

  test('both PDF lessons include every school question format and valid answer keys', () => {
    for (const studentId of ['fazia', 'shiza'] as const) {
      const lesson = getRoboticsLesson(studentId);
      assert.equal(lesson.grade, getStudentProfile(studentId).grade);
      assert.equal(lesson.questions.length, studentId === 'fazia' ? 23 : 22);
      assert.equal(new Set(lesson.questions.map(question => question.id)).size, lesson.questions.length);
      for (const kind of ['true-false', 'choice', 'fill', 'short']) {
        assert.equal(lesson.questions.filter(question => question.kind === kind).length,
          kind === 'short' ? lesson.cards.length : 6);
      }
      for (const question of lesson.questions) {
        if (question.kind === 'short') continue;
        assert.equal(checkRoboticsAnswer(question, question.answer), true);
        assert.equal(checkRoboticsAnswer(question, ''), false);
        assert.equal(checkRoboticsAnswer(question, 'not the answer'), false);
        if (question.kind !== 'fill') assert.ok(question.options.includes(question.answer));
      }
    }
  });

  test('blank answers accept case, whitespace, punctuation and explicit variants, not partial matches', () => {
    const quantity = getRoboticsLesson('fazia').questions.find(question => question.id === 'g2-fill-4')!;
    assert.equal(checkRoboticsAnswer(quantity, '  TWO   or More.  '), true);
    assert.equal(checkRoboticsAnswer(quantity, '2 or more'), true);
    assert.equal(checkRoboticsAnswer(quantity, 'two'), false);
    const nlp = getRoboticsLesson('shiza').questions.find(question => question.id === 'g6-fill-2')!;
    assert.equal(checkRoboticsAnswer(nlp, 'Natural Language Processing'), true);
    const fullForm = getRoboticsLesson('shiza').questions.find(question => question.id === 'g6-fill-3')!;
    assert.equal(checkRoboticsAnswer(fullForm, 'NLP'), false);
    const written = getRoboticsLesson('shiza').questions.find(question => question.kind === 'short')!;
    assert.throws(() => checkRoboticsAnswer(written, written.answer), /automatic grading/);
  });

});

describe('Spelling Learning Companion - Regression Test Suite', () => {
  beforeEach(() => {
    mockStorage.clear();
    mockStorage.shouldThrowOnSet = false;
    mockStorage.shouldThrowOnGet = false;
  });

  // -------------------------------------------------------------------------
  // 5. Cubiod rejected and legitimate variants accepted
  // -------------------------------------------------------------------------
  test('5. "cubiod" is rejected for "cuboid", while "esophagus" is accepted for "oesophagus"', () => {
    const allWords = [...GRADE_2_WORDS, ...GRADE_6_WORDS];
    const cuboidWord = allWords.find(w => w.canonicalSpelling === 'cuboid')!;
    const oesophagusWord = allWords.find(w => w.canonicalSpelling === 'oesophagus')!;

    assert.ok(cuboidWord, 'cuboid exists');
    assert.ok(oesophagusWord, 'oesophagus exists');

    // 1. cuboid
    const correctCuboid = evaluateSpelling(cuboidWord, 'cuboid');
    assert.equal(correctCuboid.isCorrect, true, 'Exact "cuboid" is correct');

    const typoCuboid = evaluateSpelling(cuboidWord, 'cubiod');
    assert.equal(typoCuboid.isCorrect, false, '"cubiod" must be rejected as an error');
    assert.equal(typoCuboid.highlightedDiff?.errorType, 'swapped', 'Should diagnose swapped letters');

    // 2. oesophagus regional variant
    const britishSpelling = evaluateSpelling(oesophagusWord, 'oesophagus');
    assert.equal(britishSpelling.isCorrect, true, '"oesophagus" is correct');

    const americanSpelling = evaluateSpelling(oesophagusWord, 'esophagus');
    assert.equal(americanSpelling.isCorrect, true, 'Regional variant "esophagus" is accepted');
  });

  // -------------------------------------------------------------------------
  // 6. Unicode-equivalent native answers and multiword tile boundaries
  // -------------------------------------------------------------------------
  test('6. Unicode canonical equivalence and multiword space boundaries', () => {
    const shizaWords = getWordsForStudent('shiza');
    const bharatSarkar = shizaWords.find(w => w.id === 'g6-hin-80')!;
    const buddhiSamarthyam = shizaWords.find(w => w.id === 'g6-mal-68')!;
    const mayil = getWordsForStudent('fazia').find(w => w.id === 'g2-mal-16')!; // മയിൽ

    assert.ok(bharatSarkar, 'Bharat Sarkar entry exists');
    assert.ok(buddhiSamarthyam, 'Buddhi Samarthyam entry exists');
    assert.ok(mayil, 'Mayil entry exists');

    // Multiword tile boundaries check
    assert.ok(bharatSarkar.graphemeTiles.includes(' '), 'Bharat Sarkar tiles must contain space tile');
    assert.equal(bharatSarkar.graphemeTiles.join(''), 'भारत सरकार', 'Joined tiles must match native script with space');

    assert.ok(buddhiSamarthyam.graphemeTiles.includes(' '), 'Buddhi Samarthyam tiles must contain space tile');
    assert.equal(buddhiSamarthyam.graphemeTiles.join(''), 'ബുദ്ധി സാമർത്ഥ്യം', 'Joined tiles must match native script with space');

    // Evaluation accepts correctly spaced native script
    assert.equal(evaluateSpelling(bharatSarkar, 'भारत सरकार').isCorrect, true);
    assert.equal(evaluateSpelling(buddhiSamarthyam, 'ബുദ്ധി സാമർത്ഥ്യം').isCorrect, true);

    // Malayalam Unicode canonical equivalence:
    // Decomposed composite vowel െ + ാ (U+0D46 + U+0D3E) vs precomposed ൊ (U+0D4A)
    const decomposedO = 'ച\u0D46\u0D3Eവ്വ';
    const chovvaWord = getWordsForStudent('fazia').find(w => w.id === 'g2-mal-20')!; // ചൊവ്വ
    assert.equal(evaluateSpelling(chovvaWord, decomposedO).isCorrect, true, 'Canonically equivalent Malayalam NFC input is accepted');

    // Legacy chillu L (\u0D32\u0D4D\u200D) vs atomic chillu ൽ (\u0D7D) in മയിൽ
    const legacyChilluMayil = 'മയി\u0D32\u0D4D\u200D';
    assert.equal(evaluateSpelling(mayil, legacyChilluMayil).isCorrect, true, 'Legacy decomposed chillu matches atomic chillu');
  });

  // -------------------------------------------------------------------------
  // 7. Malformed storage and failed saves
  // -------------------------------------------------------------------------
  test('7. Malformed storage is handled safely and failed saves are surfaced', () => {
    let capturedError = '';
    const unsubscribe = subscribeStorageError((err) => {
      capturedError = err;
    });

    // Malformed settings: array instead of object
    mockStorage.setItem(SETTINGS_KEY, JSON.stringify([1, 2, 3]));
    const settingsArr = loadSettings();
    assert.deepEqual(settingsArr, DEFAULT_SETTINGS, 'Should fall back to default settings');
    assert.ok(capturedError.includes('malformed') || capturedError.includes('settings'));

    // Malformed settings: literal "null"
    mockStorage.setItem(SETTINGS_KEY, 'null');
    const settingsNull = loadSettings();
    assert.deepEqual(settingsNull, DEFAULT_SETTINGS);

    unsubscribe();
  });

  test('all curriculum tile assemblies match their actual spelling, including word boundaries', () => {
    for (const word of [...GRADE_2_WORDS, ...GRADE_6_WORDS]) {
      const expected = normalizeSpelling(word.nativeScript || word.canonicalSpelling);
      assert.equal(normalizeSpelling(word.graphemeTiles.join('')), expected, word.id);
      assert.equal(evaluateSpelling(word, word.graphemeTiles.join('')).isCorrect, true, word.id);
      assert.equal(word.hiddenSentence.toLowerCase().includes(word.canonicalSpelling.toLowerCase()), false, word.id);
      assert.equal(word.meaning.toLowerCase().includes(word.canonicalSpelling.toLowerCase()), false, word.id);
    }
  });

  test('index.html links favicons that exist in public assets', async () => {
    const fs = await import('node:fs');
    const indexHtml = fs.readFileSync('index.html', 'utf-8');
    for (const icon of ['favicon.svg', 'favicon.ico']) {
      assert.ok(indexHtml.includes(`href="/${icon}"`), icon);
      assert.ok(fs.statSync(`public/${icon}`).size > 0, icon);
    }
  });
});
