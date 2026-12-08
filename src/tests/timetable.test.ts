import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  GRADE_2_TIMETABLE,
  GRADE_6_TIMETABLE,
  DEFAULT_EXAM_DISPERSAL_TIME,
  getTimetableForGrade,
  getExamStatus,
  getUpcomingExams,
  getNextExam,
  getNextActualExam,
  getNextAppExam,
  parseReferenceDateTime,
  getExamEndCutoffTime,
  isExamPast,
  normalizeTimeString,
  getSubjectExamStatus,
  isSubjectUpcomingOrToday,
  isExamEveBedtime
} from '../data/timetable';
import { getAvailableSubjectsForGrade, getSubjectForView } from '../data/subjects';

describe('Marion Villa Convent First Semester Exam Timetable', () => {
  test('Grade 2 timetable contains all 14 scheduled days from 28/10/26 to 13/11/26', () => {
    assert.equal(GRADE_2_TIMETABLE.length, 14);

    const expectedEntries = [
      { date: '2026-10-28', displayDate: '28/10/26', day: 'Wednesday', subject: 'Regular class / G.K', isHoliday: false },
      { date: '2026-10-29', displayDate: '29/10/26', day: 'Thursday', subject: 'Robotics', subjectId: 'robotics', isHoliday: false },
      { date: '2026-10-30', displayDate: '30/10/26', day: 'Friday', subject: 'Spell Bee / Reading', subjectId: 'spell-bee', isHoliday: false },
      { date: '2026-10-31', displayDate: '31/10/26', day: 'Saturday', subject: 'Computer', isHoliday: false },
      { date: '2026-11-02', displayDate: '02/11/26', day: 'Monday', subject: 'Maths', subjectId: 'maths', isHoliday: false },
      { date: '2026-11-03', displayDate: '03/11/26', day: 'Tuesday', subject: 'English II', isHoliday: false },
      { date: '2026-11-04', displayDate: '04/11/26', day: 'Wednesday', subject: 'Holiday', isHoliday: true },
      { date: '2026-11-05', displayDate: '05/11/26', day: 'Thursday', subject: 'Malayalam (മലയാളം)', subjectId: 'malayalam', isHoliday: false },
      { date: '2026-11-06', displayDate: '06/11/26', day: 'Friday', subject: 'English I', isHoliday: false },
      { date: '2026-11-09', displayDate: '09/11/26', day: 'Monday', subject: 'EVS', subjectId: 'evs', isHoliday: false },
      { date: '2026-11-10', displayDate: '10/11/26', day: 'Tuesday', subject: 'Holiday', isHoliday: true },
      { date: '2026-11-11', displayDate: '11/11/26', day: 'Wednesday', subject: 'Hindi (हिन्दी)', subjectId: 'hindi', isHoliday: false },
      { date: '2026-11-12', displayDate: '12/11/26', day: 'Thursday', subject: 'Holiday', isHoliday: true },
      { date: '2026-11-13', displayDate: '13/11/26', day: 'Friday', subject: 'SUPW / Moral Science / Regular class', subjectId: 'moral-science', isHoliday: false }
    ];

    expectedEntries.forEach((expected, i) => {
      const entry = GRADE_2_TIMETABLE[i];
      assert.equal(entry.date, expected.date, `Mismatch date at index ${i}`);
      assert.equal(entry.displayDate, expected.displayDate);
      assert.equal(entry.dayOfWeek, expected.day);
      assert.equal(entry.subject, expected.subject);
      assert.equal(Boolean(entry.isHoliday), expected.isHoliday);
      if (expected.subjectId) {
        assert.equal(entry.subjectId, expected.subjectId);
      }
    });

    // Check handwritten correction
    assert.ok(GRADE_2_TIMETABLE[0].notes?.includes('Handwritten correction'));
  });

  test('Grade 6 timetable contains all 14 scheduled days from 28/10/26 to 13/11/26', () => {
    assert.equal(GRADE_6_TIMETABLE.length, 14);

    const expectedEntries = [
      { date: '2026-10-28', displayDate: '28/10/26', day: 'Wednesday', subject: 'Spell Bee / Reading', subjectId: 'spell-bee' },
      { date: '2026-10-29', displayDate: '29/10/26', day: 'Thursday', subject: 'Robotics', subjectId: 'robotics' },
      { date: '2026-10-30', displayDate: '30/10/26', day: 'Friday', subject: 'GK / Computer' },
      { date: '2026-10-31', displayDate: '31/10/26', day: 'Saturday', subject: 'English I' },
      { date: '2026-11-02', displayDate: '02/11/26', day: 'Monday', subject: 'Maths', subjectId: 'maths' },
      { date: '2026-11-03', displayDate: '03/11/26', day: 'Tuesday', subject: 'Geography' },
      { date: '2026-11-04', displayDate: '04/11/26', day: 'Wednesday', subject: 'Physics' },
      { date: '2026-11-05', displayDate: '05/11/26', day: 'Thursday', subject: 'Hindi (हिन्दी)', subjectId: 'hindi' },
      { date: '2026-11-06', displayDate: '06/11/26', day: 'Friday', subject: 'Malayalam (മലയാളം)', subjectId: 'malayalam' },
      { date: '2026-11-09', displayDate: '09/11/26', day: 'Monday', subject: 'Chemistry', subjectId: 'chemistry' },
      { date: '2026-11-10', displayDate: '10/11/26', day: 'Tuesday', subject: 'English II', subjectId: 'english', isHoliday: false },
      { date: '2026-11-11', displayDate: '11/11/26', day: 'Wednesday', subject: 'Holiday', isHoliday: true },
      { date: '2026-11-12', displayDate: '12/11/26', day: 'Thursday', subject: 'History / MS', subjectId: 'history', additionalSubjectIds: ['moral-science'], isHoliday: false },
      { date: '2026-11-13', displayDate: '13/11/26', day: 'Friday', subject: 'Biology / SUPW', subjectId: 'biology', isHoliday: false }
    ];

    expectedEntries.forEach((expected, i) => {
      const entry = GRADE_6_TIMETABLE[i];
      assert.equal(entry.date, expected.date, `Mismatch date at index ${i}`);
      assert.equal(entry.displayDate, expected.displayDate);
      assert.equal(entry.dayOfWeek, expected.day);
      assert.equal(entry.subject, expected.subject);
      if (expected.isHoliday !== undefined) {
        assert.equal(Boolean(entry.isHoliday), expected.isHoliday);
      }
      if (expected.subjectId) {
        assert.equal(entry.subjectId, expected.subjectId);
      }
      if (expected.additionalSubjectIds) {
        assert.deepEqual(entry.additionalSubjectIds, expected.additionalSubjectIds);
      }
      if (entry.sessionTime) {
        assert.equal(entry.sessionTime, '8:30 AM – 10:45 AM');
      }
    });
  });

  test('preserves Malayalam and Hindi scripts in timetable entries', () => {
    // Both Grade 2 and Grade 6 contain native scripts for Malayalam and Hindi
    const g2Malayalam = GRADE_2_TIMETABLE.find(e => e.date === '2026-11-05');
    const g2Hindi = GRADE_2_TIMETABLE.find(e => e.date === '2026-11-11');
    assert.ok(g2Malayalam?.subject.includes('മലയാളം'));
    assert.ok(g2Hindi?.subject.includes('हिन्दी'));

    const g6Malayalam = GRADE_6_TIMETABLE.find(e => e.date === '2026-11-06');
    const g6Hindi = GRADE_6_TIMETABLE.find(e => e.date === '2026-11-05');
    assert.ok(g6Malayalam?.subject.includes('മലയാളം'));
    assert.ok(g6Hindi?.subject.includes('हिन्दी'));
  });

  test('timetable subject mappings strictly match available grade revision subjects in the app', () => {
    const grade2Available = getAvailableSubjectsForGrade(2).map(s => s.id);
    const grade6Available = getAvailableSubjectsForGrade(6).map(s => s.id);

    for (const entry of GRADE_2_TIMETABLE) {
      for (const subjectId of [entry.subjectId, ...(entry.additionalSubjectIds ?? [])]) {
        if (!subjectId) continue;
        assert.ok(
          grade2Available.includes(subjectId),
          `Grade 2 entry ${entry.subject} has subjectId ${subjectId} which is not available for Grade 2`
        );
      }
    }

    for (const entry of GRADE_6_TIMETABLE) {
      for (const subjectId of [entry.subjectId, ...(entry.additionalSubjectIds ?? [])]) {
        if (!subjectId) continue;
        assert.ok(
          grade6Available.includes(subjectId),
          `Grade 6 entry ${entry.subject} has subjectId ${subjectId} which is not available for Grade 6`
        );
      }
    }
  });

  test('helper functions handle grade lookup, edge dates, and status transitions', () => {
    assert.equal(getTimetableForGrade(2), GRADE_2_TIMETABLE);
    assert.equal(getTimetableForGrade(6), GRADE_6_TIMETABLE);
    assert.deepEqual(getTimetableForGrade(1), []);
    assert.deepEqual(getTimetableForGrade(99), []);

    // Status calculations
    assert.equal(getExamStatus('2026-10-28', '2026-11-07'), 'past');
    assert.equal(getExamStatus('2026-11-07', '2026-11-07'), 'today');
    assert.equal(getExamStatus('2026-11-09', '2026-11-07'), 'upcoming');

    // Upcoming exams from mid-exam period (e.g. 2026-11-07)
    const upcomingG2 = getUpcomingExams(2, '2026-11-07');
    assert.equal(upcomingG2.length, 5); // 09/11 EVS, 10/11 Holiday, 11/11 Hindi, 12/11 Holiday, 13/11 SUPW
    assert.equal(upcomingG2[0].date, '2026-11-09');
    assert.equal(upcomingG2[0].subject, 'EVS');

    const nextG2 = getNextExam(2, '2026-11-07');
    assert.equal(nextG2?.date, '2026-11-09');
    assert.equal(nextG2?.subject, 'EVS');
    assert.equal(getNextActualExam(2, '2026-11-07')?.date, '2026-11-09');

    const nextG6 = getNextExam(6, '2026-11-07');
    assert.equal(nextG6?.date, '2026-11-09');
    assert.equal(nextG6?.subject, 'Chemistry');
    assert.equal(getNextActualExam(6, '2026-11-07')?.date, '2026-11-09');

    // Holiday / non-exam day edge case (e.g. 2026-11-04 is holiday for Grade 2)
    const onStudyLeaveDay = getNextExam(2, '2026-11-04');
    assert.equal(onStudyLeaveDay?.date, '2026-11-04');
    assert.equal(onStudyLeaveDay?.isHoliday, true);
    // getNextActualExam correctly identifies the upcoming exam after holiday
    const actualAfterLeave = getNextActualExam(2, '2026-11-04');
    assert.equal(actualAfterLeave?.date, '2026-11-05');
    assert.equal(actualAfterLeave?.subject, 'Malayalam (മലയാളം)');

    // Edge case: all exams completed
    const pastAll = getUpcomingExams(2, '2026-11-20');
    assert.deepEqual(pastAll, []);
    assert.equal(getNextExam(2, '2026-11-20'), undefined);
    assert.equal(getNextActualExam(2, '2026-11-20'), undefined);

    // Edge case: before exams started
    const beforeAll = getUpcomingExams(2, '2026-10-01');
    assert.equal(beforeAll.length, 14);
    assert.equal(getNextExam(2, '2026-10-01')?.date, '2026-10-28');
    assert.equal(getNextActualExam(2, '2026-10-01')?.date, '2026-10-28');
  });

  test('timetable view does not collide with learning subjects', () => {
    assert.equal(getSubjectForView('timetable'), undefined);
    assert.equal(getSubjectForView('home'), undefined);
    assert.equal(getSubjectForView('progress'), undefined);
  });

  test('advances Next Exam and transitions status after 11:00 AM exam hours', () => {
    // 1. Time normalization & reference date/time parsing
    assert.equal(DEFAULT_EXAM_DISPERSAL_TIME, '11:00');
    assert.equal(normalizeTimeString('9:30'), '09:30');
    assert.equal(normalizeTimeString('09:30'), '09:30');
    assert.equal(normalizeTimeString('8:30 AM'), '08:30');
    assert.equal(normalizeTimeString('11:00 AM'), '11:00');
    assert.equal(normalizeTimeString('12:00 PM'), '12:00');
    assert.equal(normalizeTimeString('12:30 AM'), '00:30');
    assert.equal(normalizeTimeString('1:15 PM'), '13:15');
    assert.equal(normalizeTimeString('14:11'), '14:11');
    assert.equal(normalizeTimeString('10:45:00'), '10:45');
    assert.equal(normalizeTimeString('invalid'), undefined);
    assert.equal(normalizeTimeString(undefined), undefined);

    assert.deepEqual(parseReferenceDateTime('2026-11-09'), { date: '2026-11-09', time: undefined });
    assert.deepEqual(parseReferenceDateTime('2026-11-09', '14:15'), { date: '2026-11-09', time: '14:15' });
    assert.deepEqual(parseReferenceDateTime('2026-11-09', '9:30'), { date: '2026-11-09', time: '09:30' });
    assert.deepEqual(parseReferenceDateTime('2026-11-09', '1:15 PM'), { date: '2026-11-09', time: '13:15' });
    assert.deepEqual(parseReferenceDateTime('2026-11-09T10:45:00'), { date: '2026-11-09', time: '10:45' });
    assert.deepEqual(parseReferenceDateTime('2026-11-09T9:30'), { date: '2026-11-09', time: '09:30' });
    assert.deepEqual(parseReferenceDateTime('2026-11-09 11:30'), { date: '2026-11-09', time: '11:30' });
    assert.deepEqual(parseReferenceDateTime('2026-11-09 1:15 PM'), { date: '2026-11-09', time: '13:15' });

    // Date object parsing
    const dateMorning = new Date(2026, 10, 9, 8, 30);
    const parsedMorning = parseReferenceDateTime(dateMorning);
    assert.equal(parsedMorning.date, '2026-11-09');
    assert.equal(parsedMorning.time, '08:30');

    // 2. Cutoff calculation helper
    const regular2HourEntry = GRADE_2_TIMETABLE.find(e => e.date === '2026-11-09')!; // EVS
    assert.equal(getExamEndCutoffTime(regular2HourEntry), '11:00');

    const hypothetical3HourEntry = { ...regular2HourEntry, sessionTime: '8:30 AM – 11:45 AM' };
    assert.equal(getExamEndCutoffTime(hypothetical3HourEntry), '11:45');

    const entryWithoutSession = GRADE_2_TIMETABLE.find(e => e.date === '2026-11-13')!; // SUPW
    assert.equal(getExamEndCutoffTime(entryWithoutSession), '11:00');

    // 3. Morning on exam day (2026-11-09, EVS for G2, Chemistry for G6)
    // 8:30 AM: Exam just started -> today's exam is active
    assert.equal(isExamPast(regular2HourEntry, '2026-11-09', '08:30'), false);
    assert.equal(isExamPast(regular2HourEntry, '2026-11-09', '8:30 AM'), false);
    assert.equal(getExamStatus('2026-11-09', '2026-11-09', '08:30'), 'today');
    assert.equal(getNextExam(2, '2026-11-09', '08:30')?.subject, 'EVS');
    assert.equal(getNextActualExam(2, '2026-11-09', '08:30')?.subject, 'EVS');
    assert.equal(getNextExam(6, '2026-11-09', '08:30')?.subject, 'Chemistry');
    assert.equal(getNextActualExam(6, '2026-11-09', '08:30')?.subject, 'Chemistry');

    // Single-digit hour morning regression (9:30 AM): must NOT be treated as >= 11:00
    assert.equal(isExamPast(regular2HourEntry, '2026-11-09', '9:30'), false);
    assert.equal(isExamPast(regular2HourEntry, '2026-11-09', '9:30 AM'), false);
    assert.equal(isExamPast(regular2HourEntry, '2026-11-09T9:30'), false);
    assert.equal(getExamStatus('2026-11-09', '2026-11-09', '9:30'), 'today');
    assert.equal(getNextExam(2, '2026-11-09', '9:30')?.subject, 'EVS');

    // 10:59 AM: Just before dispersal -> still today
    assert.equal(isExamPast(regular2HourEntry, '2026-11-09', '10:59'), false);
    assert.equal(getExamStatus('2026-11-09', '2026-11-09', '10:59'), 'today');
    assert.equal(getNextExam(2, '2026-11-09', '10:59')?.subject, 'EVS');

    // Exactly 11:00 AM: Dispersal cutoff reached -> today's exam is past
    assert.equal(isExamPast(regular2HourEntry, '2026-11-09', '11:00'), true);
    assert.equal(isExamPast(regular2HourEntry, '2026-11-09', '11:00 AM'), true);
    assert.equal(getExamStatus('2026-11-09', '2026-11-09', '11:00'), 'past');
    // Grade 2 advances to Holiday (10/11) and next actual exam is Hindi (11/11)
    const g2At11 = getNextExam(2, '2026-11-09', '11:00');
    assert.equal(g2At11?.date, '2026-11-10');
    assert.equal(g2At11?.subject, 'Holiday');
    assert.equal(g2At11?.isHoliday, true);
    const g2ActualAt11 = getNextActualExam(2, '2026-11-09', '11:00');
    assert.equal(g2ActualAt11?.date, '2026-11-11');
    assert.equal(g2ActualAt11?.subject, 'Hindi (हिन्दी)');

    // Grade 6 advances to English II (10/11)
    const g6At11 = getNextExam(6, '2026-11-09', '11:00');
    assert.equal(g6At11?.date, '2026-11-10');
    assert.equal(g6At11?.subject, 'English II');
    assert.equal(getNextActualExam(6, '2026-11-09', '11:00')?.subject, 'English II');

    // 4. Afternoon after exam hours (the user's reported scenario: 14:11 / 2:11 PM on 2026-11-09)
    assert.equal(getExamStatus('2026-11-09', '2026-11-09', '14:11'), 'past');
    assert.equal(getExamStatus('2026-11-09', '2026-11-09', '2:11 PM'), 'past');
    assert.equal(getNextExam(2, '2026-11-09', '14:11')?.date, '2026-11-10');
    assert.equal(getNextActualExam(2, '2026-11-09', '14:11')?.subject, 'Hindi (हिन्दी)');
    assert.equal(getNextExam(6, '2026-11-09', '14:11')?.subject, 'English II');

    // 5. Holiday day handling (2026-11-04 for Grade 2 vs Grade 6)
    // Grade 2 has Holiday on 2026-11-04:
    // It remains a full-day self-revision day and does NOT get treated as past at 11 AM
    assert.equal(isExamPast(GRADE_2_TIMETABLE.find(e => e.date === '2026-11-04')!, '2026-11-04', '09:00'), false);
    assert.equal(isExamPast(GRADE_2_TIMETABLE.find(e => e.date === '2026-11-04')!, '2026-11-04', '14:00'), false);
    assert.equal(getExamStatus(GRADE_2_TIMETABLE.find(e => e.date === '2026-11-04')!, '2026-11-04', '14:00'), 'today');
    assert.equal(getExamStatus('2026-11-04', '2026-11-04 14:00', 2), 'today');
    assert.equal(getNextExam(2, '2026-11-04', '14:00')?.subject, 'Holiday');
    assert.equal(getNextActualExam(2, '2026-11-04', '14:00')?.subject, 'Malayalam (മലയാളം)');

    // Grade 6 has Physics exam on 2026-11-04:
    // At 14:00, Physics IS an exam that finished, so Grade 6 advances to Hindi (2026-11-05)
    assert.equal(getExamStatus('2026-11-04', '2026-11-04', '14:00', 6), 'past');
    assert.equal(getExamStatus('2026-11-04', '2026-11-04 14:00', 6), 'past');
    assert.equal(getNextExam(6, '2026-11-04', '14:00')?.subject, 'Hindi (हिन्दी)');

    // 6. Final day of examination period (2026-11-13, SUPW / Moral Science)
    assert.equal(getNextExam(2, '2026-11-13', '09:00')?.date, '2026-11-13');
    assert.equal(getNextExam(2, '2026-11-13', '11:00'), undefined);
    assert.equal(getNextActualExam(2, '2026-11-13', '11:00'), undefined);

    // 7. Date object overload
    const afternoonDate = new Date(2026, 10, 9, 14, 0);
    assert.equal(getNextExam(2, afternoonDate)?.date, '2026-11-10');
    assert.equal(getNextActualExam(2, afternoonDate)?.date, '2026-11-11');
  });

  test('determines subject exam status and filters out past exams for revision coverage', () => {
    // 1. Before exam period starts (2026-10-25)
    assert.equal(getSubjectExamStatus('spell-bee', 2, '2026-10-25'), 'upcoming');
    assert.equal(getSubjectExamStatus('maths', 2, '2026-10-25'), 'upcoming');
    assert.equal(isSubjectUpcomingOrToday('maths', 2, '2026-10-25'), true);
    assert.equal(isSubjectUpcomingOrToday('hindi', 2, '2026-10-25'), true);

    // 2. Midway through exam cycle (2026-11-04 - Holiday for Grade 2, Physics for Grade 6)
    // Grade 2 completed: Robotics (10-29), Spell Bee (10-30), Maths (11-02)
    assert.equal(getSubjectExamStatus('robotics', 2, '2026-11-04'), 'past');
    assert.equal(getSubjectExamStatus('spell-bee', 2, '2026-11-04'), 'past');
    assert.equal(getSubjectExamStatus('maths', 2, '2026-11-04'), 'past');
    assert.equal(isSubjectUpcomingOrToday('robotics', 2, '2026-11-04'), false);
    assert.equal(isSubjectUpcomingOrToday('spell-bee', 2, '2026-11-04'), false);
    assert.equal(isSubjectUpcomingOrToday('maths', 2, '2026-11-04'), false);

    // Grade 2 upcoming: Malayalam (11-05), EVS (11-09), Hindi (11-11)
    assert.equal(getSubjectExamStatus('malayalam', 2, '2026-11-04'), 'upcoming');
    assert.equal(getSubjectExamStatus('evs', 2, '2026-11-04'), 'upcoming');
    assert.equal(getSubjectExamStatus('hindi', 2, '2026-11-04'), 'upcoming');
    assert.equal(isSubjectUpcomingOrToday('malayalam', 2, '2026-11-04'), true);
    assert.equal(isSubjectUpcomingOrToday('evs', 2, '2026-11-04'), true);
    assert.equal(isSubjectUpcomingOrToday('hindi', 2, '2026-11-04'), true);

    // 3. On exam day before vs after 11:00 AM cutoff (2026-11-09: EVS for Grade 2, Chemistry for Grade 6)
    // Morning before 11:00 AM -> status 'today', isSubjectUpcomingOrToday is true
    assert.equal(getSubjectExamStatus('evs', 2, '2026-11-09', '09:00'), 'today');
    assert.equal(isSubjectUpcomingOrToday('evs', 2, '2026-11-09', '09:00'), true);
    assert.equal(getSubjectExamStatus('chemistry', 6, '2026-11-09', '09:00'), 'today');
    assert.equal(isSubjectUpcomingOrToday('chemistry', 6, '2026-11-09', '09:00'), true);

    // Afternoon after 11:00 AM -> status 'past', isSubjectUpcomingOrToday is false
    assert.equal(getSubjectExamStatus('evs', 2, '2026-11-09', '11:30'), 'past');
    assert.equal(isSubjectUpcomingOrToday('evs', 2, '2026-11-09', '11:30'), false);
    assert.equal(getSubjectExamStatus('chemistry', 6, '2026-11-09', '11:30'), 'past');
    assert.equal(isSubjectUpcomingOrToday('chemistry', 6, '2026-11-09', '11:30'), false);

    // 4. After all exams completed (2026-11-15)
    assert.equal(getSubjectExamStatus('hindi', 2, '2026-11-15'), 'past');
    assert.equal(getSubjectExamStatus('biology', 6, '2026-11-15'), 'past');
    assert.equal(getSubjectExamStatus('moral-science', 6, '2026-11-11'), 'upcoming');
    assert.equal(getSubjectExamStatus('moral-science', 6, '2026-11-12', '11:30'), 'past');
    assert.equal(isSubjectUpcomingOrToday('hindi', 2, '2026-11-15'), false);
    assert.equal(isSubjectUpcomingOrToday('biology', 6, '2026-11-15'), false);

    // 5. Unscheduled subject fallback
    assert.equal(getSubjectExamStatus('nonexistent' as any, 2, '2026-11-04'), 'unscheduled');
    assert.equal(isSubjectUpcomingOrToday('nonexistent' as any, 2, '2026-11-04'), true);

    // 6. Next App Exam lookup (skips holidays and non-app exams)
    // Grade 6 on 2026-11-10 07:00 AM -> English II
    assert.equal(getNextAppExam(6, '2026-11-10', '07:00')?.subjectId, 'english');
    assert.equal(getNextAppExam(6, '2026-11-10', '07:00')?.subject, 'English II');

    // Grade 6 on 2026-11-10 11:30 AM (after English II) -> Holiday (11/11), next actual exam is History / MS (11/12), next app exam is History / MS (11/12)
    assert.equal(getNextExam(6, '2026-11-10', '11:30')?.subject, 'Holiday');
    assert.equal(getNextActualExam(6, '2026-11-10', '11:30')?.subject, 'History / MS');
    assert.equal(getNextAppExam(6, '2026-11-10', '11:30')?.subjectId, 'history');
    assert.deepEqual(getNextAppExam(6, '2026-11-10', '11:30')?.additionalSubjectIds, ['moral-science']);
    assert.equal(getNextAppExam(6, '2026-11-10', '11:30')?.date, '2026-11-12');

    // Grade 6 on 2026-11-11 11:30 AM (Holiday) -> Next app exam remains History / MS (11/12)
    assert.equal(getNextAppExam(6, '2026-11-11', '11:30')?.subjectId, 'history');
    assert.equal(getNextAppExam(6, '2026-11-11', '11:30')?.date, '2026-11-12');

    // Grade 6 on 2026-11-12 11:30 AM (after History / MS) -> Next app exam is Biology / SUPW (11/13)
    assert.equal(getNextAppExam(6, '2026-11-12', '11:30')?.subjectId, 'biology');
    assert.equal(getNextAppExam(6, '2026-11-12', '11:30')?.date, '2026-11-13');

    // Grade 6 on 2026-11-13 11:30 AM (after Biology / SUPW) -> all app exams completed
    assert.equal(getNextAppExam(6, '2026-11-13', '11:30'), undefined);

    // Biology status on Grade 6:
    // On 2026-11-11: upcoming
    assert.equal(getSubjectExamStatus('biology', 6, '2026-11-11'), 'upcoming');
    assert.equal(isSubjectUpcomingOrToday('biology', 6, '2026-11-11'), true);

    // On 2026-11-13 before 11:00 AM: today
    assert.equal(getSubjectExamStatus('biology', 6, '2026-11-13', '09:00'), 'today');
    assert.equal(isSubjectUpcomingOrToday('biology', 6, '2026-11-13', '09:00'), true);

    // On 2026-11-13 after 11:00 AM: past
    assert.equal(getSubjectExamStatus('biology', 6, '2026-11-13', '11:30'), 'past');
    assert.equal(isSubjectUpcomingOrToday('biology', 6, '2026-11-13', '11:30'), false);

    // Grade 2 on 2026-11-10 (Holiday) -> Hindi (11/11)
    assert.equal(getNextAppExam(2, '2026-11-10')?.subjectId, 'hindi');
  });

  test('treats all non-exam days consistently as Holiday (isHoliday)', () => {
    // 1. Grade 2 holiday entries are unified under subject: 'Holiday' and isHoliday: true
    const g2LeaveDates = ['2026-11-04', '2026-11-10', '2026-11-12'];
    for (const d of g2LeaveDates) {
      const entry = GRADE_2_TIMETABLE.find(e => e.date === d)!;
      assert.equal(entry.subject, 'Holiday');
      assert.equal(entry.isHoliday, true, `Expected ${d} to have isHoliday: true`);
      assert.equal(isExamPast(entry, d, '14:00'), false);
    }

    // 2. Grade 6 November 11 Holiday entry has subject: 'Holiday', isHoliday: true, and is not marked past during afternoon
    const g6Nov11 = GRADE_6_TIMETABLE.find(e => e.date === '2026-11-11')!;
    assert.equal(g6Nov11.subject, 'Holiday');
    assert.equal(g6Nov11.isHoliday, true);
    assert.equal(isExamPast(g6Nov11, '2026-11-11', '14:00'), false);

    // 3. Both Grade 2 and Grade 6 holiday days are excluded from getNextActualExam
    assert.equal(getNextActualExam(2, '2026-11-04')?.subject, 'Malayalam (മലയാളം)');
    assert.equal(getNextActualExam(2, '2026-11-10')?.subject, 'Hindi (हिन्दी)');
    assert.equal(getNextActualExam(6, '2026-11-11')?.subject, 'History / MS');

    // 4. Excluded from getNextAppExam
    assert.equal(getNextAppExam(2, '2026-11-04')?.subjectId, 'malayalam');
    assert.equal(getNextAppExam(2, '2026-11-10')?.subjectId, 'hindi');
    assert.equal(getNextAppExam(6, '2026-11-11')?.subjectId, 'history');
  });
});

describe('Exam-eve bedtime', () => {
  // Local times, so the result does not depend on the machine's time zone.
  const at = (day: number, month: number, hours: number, minutes = 0) => new Date(2026, month - 1, day, hours, minutes);

  test('applies from bedtime on the night before an exam until early morning', () => {
    // Grade 2 sits Robotics on 29/10/26.
    assert.equal(isExamEveBedtime(2, '20:30', at(28, 10, 20, 15)), false);
    assert.equal(isExamEveBedtime(2, '20:30', at(28, 10, 20, 30)), true);
    assert.equal(isExamEveBedtime(2, '20:30', at(29, 10, 1)), true);
    assert.equal(isExamEveBedtime(2, '20:30', at(29, 10, 6)), false);
  });

  test('leaves holidays, the end of the exams and each grade\'s own timetable alone', () => {
    // 04/11/26 is a Grade 2 holiday; 13/11/26 is the last day for both grades.
    assert.equal(isExamEveBedtime(2, '20:30', at(3, 11, 21)), false);
    assert.equal(isExamEveBedtime(2, '20:30', at(13, 11, 22)), false);
    // 11/11/26 is a Grade 6 holiday but a Grade 2 Hindi exam.
    assert.equal(isExamEveBedtime(6, '21:30', at(10, 11, 22)), false);
    assert.equal(isExamEveBedtime(2, '20:30', at(10, 11, 22)), true);
  });
});
