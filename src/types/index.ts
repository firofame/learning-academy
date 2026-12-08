/**
 * Core type definitions for Learning Academy
 */

export type StudentId = 'fazia' | 'shiza';

export interface StudentTheme {
  primary: string;
  gradient: string;
  accentBg: string;
  accentText: string;
  accentBorder: string;
  cardGlow: string;
  greeting: string;
  pageTint: string;
}

export interface StudentProfile {
  id: StudentId;
  name: string;
  grade: number;
  gradeLabel: string;
  avatarEmoji: string;
  theme: StudentTheme;
  description: string;
  /** Local 24-hour time ('HH:MM') when exam-eve revision stops so she can sleep. */
  bedtime: string;
}

export type SubjectCategory =
  | 'EVS'
  | 'Biology'
  | 'Physics'
  | 'Chemistry'
  | 'Computer'
  | 'Maths'
  | 'English'
  | 'History'
  | 'Malayalam'
  | 'Hindi';

export type ScriptType = 'english' | 'malayalam' | 'devanagari';

export interface WordEntry {
  id: string;
  studentGrade: number;
  word: string; // Display word (e.g., "Phyllotaxy", "Bicycle", "രാജ്യപത്നി", "भरोसा")
  canonicalSpelling: string; // The primary spelling to check in lowercase
  nativeScript?: string; // For Indic words (e.g. "രാജ്യപത്നി", "भरोसा")
  transliteration?: string; // e.g. "Rajyapathni", "Bharosa"
  subject: SubjectCategory;
  scriptType: ScriptType;
  meaning: string;
  childFriendlySentence: string; // Full sentence with the word
  hiddenSentence: string; // Sentence with blank "______" for clue/test mode
  trickySpot: string; // Pedagogical hint explaining roots, silent letters, or conjuncts
  phoneticGuide: string; // e.g. "FIL-oh-tak-see", "BY-sih-kull"
  letterSpelling: string[]; // ["P", "H", "Y", ...]
  graphemeTiles: string[]; // Syllable or akshara tiles for guided puzzle
  languageCode: 'en-US' | 'hi-IN' | 'ml-IN';
  categoryNumber: number; // 1 to N within subject
}

export type ActiveAppView =
  | 'home'
  | 'spell-bee'
  | 'progress'
  | 'robotics'
  | 'maths'
  | 'malayalam'
  | 'hindi'
  | 'evs'
  | 'biology'
  | 'chemistry'
  | 'english'
  | 'history'
  | 'moral-science'
  | 'timetable';

export type LearningSubjectId = 'spell-bee' | 'robotics' | 'maths' | 'malayalam' | 'hindi' | 'evs' | 'biology' | 'chemistry' | 'english' | 'history' | 'moral-science';

export interface LearningSubject {
  id: LearningSubjectId;
  name: string;
  description: string;
  availableGrades: number[];
  startView: ActiveAppView;
  views: ActiveAppView[];
  emoji?: string;
  color?: string;
  lightBg?: string;
  darkText?: string;
  iconBg?: string;
  buttonBg?: string;
  progressBg?: string;
}

export interface SpellingFeedback {
  isCorrect: boolean;
  userInput: string;
  targetWord: string;
  message: string;
  coachingTip: string;
  highlightedDiff?: {
    expected: string;
    actual: string;
    errorType: 'missing' | 'extra' | 'swapped' | 'vowel' | 'typo';
  };
}
