import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import {
  User,
  FileCheck2,
  Clock,
  ArrowRight,
  CheckCircle2,
  XCircle,
  BarChart3,
  Calendar,
  AlertCircle,
} from 'lucide-react';
import { buildFirestoreErrorInfo, db, OperationType, handleFirestoreError } from '../firebase';
import {
  ATTENDANCE_LABELS_TG,
  AttendanceRecord,
  Center,
  GradeRecord,
  Student,
  SubmissionAnswerItem,
  TestAnswerKey,
  TestSubmission,
  UserAccount,
  WeeklyTest,
} from '../types';
import { ProgressLineChart } from './ProgressLineChart';
import { ReportsWorkspace } from './ReportsWorkspace';
import { HamkorLogo } from './HamkorLogo';

function toTimestampMillis(ts: unknown): number {
  if (!ts) return 0;
  if (
    typeof ts === 'object' &&
    ts !== null &&
    'toMillis' in ts &&
    typeof (ts as { toMillis: unknown }).toMillis === 'function'
  ) {
    return (ts as { toMillis: () => number }).toMillis();
  }
  if (
    typeof ts === 'object' &&
    ts !== null &&
    'seconds' in ts &&
    typeof (ts as { seconds: unknown }).seconds === 'number'
  ) {
    return (ts as { seconds: number }).seconds * 1000;
  }
  if (ts instanceof Date) return ts.getTime();
  if (typeof ts === 'string' || typeof ts === 'number') {
    const parsed = new Date(ts).getTime();
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  return 0;
}

function formatDateLabel(ts: unknown): string {
  const ms = toTimestampMillis(ts);
  if (!ms) return '';
  return new Date(ms).toISOString().slice(0, 10);
}

type StudentTab = 'cabinet' | 'tests' | 'report';

interface StudentPanelProps {
  currentUser: UserAccount;
  center: Center;
}

export function StudentPanel({ currentUser, center }: StudentPanelProps) {
  const [activeTab, setActiveTab] = useState<StudentTab>('cabinet');
  const [studentProfile, setStudentProfile] = useState<Student | null>(null);
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [attendanceRecords, setAttendanceRecords] = useState<AttendanceRecord[]>([]);
  const [gradeRecords, setGradeRecords] = useState<GradeRecord[]>([]);
  const [tests, setTests] = useState<WeeklyTest[]>([]);
  const [submissions, setSubmissions] = useState<TestSubmission[]>([]);
  const [testSubmitError, setTestSubmitError] = useState<string | null>(null);

  // Active test taking state
  const [takingTest, setTakingTest] = useState<WeeklyTest | null>(null);
  const [currentQuestionIdx, setCurrentQuestionIdx] = useState(0);
  const [selectedMcq, setSelectedMcq] = useState<Record<string, number>>({});
  const [writtenAnswers, setWrittenAnswers] = useState<Record<string, string>>({});
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [submittingTest, setSubmittingTest] = useState(false);

  // Post-submission review state
  const [reviewSubmission, setReviewSubmission] = useState<TestSubmission | null>(null);
  const [reviewTest, setReviewTest] = useState<WeeklyTest | null>(null);
  const [reviewKey, setReviewKey] = useState<TestAnswerKey | null>(null);

  useEffect(() => {
    const unsubStudent = onSnapshot(
      query(
        collection(db, 'students'),
        where('centerId', '==', center.id),
        where('uid', '==', currentUser.uid)
      ),
      async (snap) => {
        if (!snap.empty) {
          setStudentProfile(snap.docs[0].data() as Student);
          setProfileLoaded(true);
          return;
        }
        if (currentUser.linkedRecordId) {
          try {
            const fallbackSnap = await getDoc(doc(db, 'students', currentUser.linkedRecordId));
            if (fallbackSnap.exists()) {
              const data = fallbackSnap.data() as Student;
              if (data.centerId === center.id) {
                setStudentProfile(data);
              }
            }
          } catch {
            // Ignore fallback read failure under rules
          }
        }
        setProfileLoaded(true);
      },
      (err) => {
        console.error('Firestore Error:', JSON.stringify(buildFirestoreErrorInfo(err, OperationType.LIST, 'students')));
        setProfileLoaded(true);
      }
    );

    const unsubAttendance = onSnapshot(
      query(
        collection(db, 'attendance'),
        where('centerId', '==', center.id),
        where('studentUid', '==', currentUser.uid)
      ),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as AttendanceRecord);
        list.sort((a, b) => b.date.localeCompare(a.date));
        setAttendanceRecords(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'attendance')
    );

    const unsubGrades = onSnapshot(
      query(
        collection(db, 'grades'),
        where('centerId', '==', center.id),
        where('studentUid', '==', currentUser.uid)
      ),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as GradeRecord);
        list.sort((a, b) => b.date.localeCompare(a.date));
        setGradeRecords(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'grades')
    );

    const unsubTests = onSnapshot(
      query(
        collection(db, 'tests'),
        where('centerId', '==', center.id),
        where('isPublished', '==', true)
      ),
      (snap) => {
        setTests(snap.docs.map((d) => d.data() as WeeklyTest));
      },
      (err) => {
        console.error('Firestore Error:', JSON.stringify(buildFirestoreErrorInfo(err, OperationType.LIST, 'tests')));
      }
    );

    const unsubSubs = onSnapshot(
      query(
        collection(db, 'test_submissions'),
        where('centerId', '==', center.id),
        where('studentUid', '==', currentUser.uid)
      ),
      (snap) => {
        setSubmissions(snap.docs.map((d) => d.data() as TestSubmission));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'test_submissions')
    );

    return () => {
      unsubStudent();
      unsubAttendance();
      unsubGrades();
      unsubTests();
      unsubSubs();
    };
  }, [center.id, currentUser.uid, currentUser.linkedRecordId]);

  const relevantTests = useMemo(() => {
    if (!studentProfile) return [];
    const studentGroupId = studentProfile.groupId;
    const studentCourse = (studentProfile.course || '').trim().toLowerCase();

    return tests
      .filter((t) => {
        const isPublishedStatus =
          t.isPublished === true && (!t.status || t.status === 'published');
        if (!isPublishedStatus || t.centerId !== center.id) return false;
        const testCourse = (t.course || '').trim().toLowerCase();
        const matchesGroup = t.groupId === studentGroupId;
        const matchesCourseWide = t.groupId === 'all' && testCourse === studentCourse;
        return matchesGroup || matchesCourseWide;
      })
      .sort(
        (a, b) =>
          toTimestampMillis(b.publishedAt ?? b.createdAt) -
          toTimestampMillis(a.publishedAt ?? a.createdAt)
      );
  }, [tests, studentProfile, center.id]);

  const averageGrade = useMemo(() => {
    if (gradeRecords.length === 0) return 0;
    const sum = gradeRecords.reduce((acc, g) => acc + g.score, 0);
    return Math.round(sum / gradeRecords.length);
  }, [gradeRecords]);

  const attendanceStats = useMemo(() => {
    const total = attendanceRecords.length;
    const present = attendanceRecords.filter((a) => a.status === 'present').length;
    const late = attendanceRecords.filter((a) => a.status === 'late').length;
    const absent = attendanceRecords.filter((a) => a.status === 'absent').length;
    const percentage = total > 0 ? Math.round(((present + late) / total) * 100) : 100;
    return { total, present, late, absent, percentage };
  }, [attendanceRecords]);

  const openReview = useCallback(async (sub: TestSubmission, testObj: WeeklyTest | null) => {
    setReviewSubmission(sub);
    setReviewTest(testObj);
    try {
      const keySnap = await getDoc(doc(db, 'test_answer_keys', sub.testId));
      if (keySnap.exists()) {
        const keyData = keySnap.data() as TestAnswerKey;
        setReviewKey(keyData);

        if (testObj) {
          let autoScore = 0;
          let maxScore = 0;
          const gradedAnswers = sub.answers.map((ans) => {
            const q = testObj.questions.find((item) => item.id === ans.questionId);
            const keyItem = keyData.answers.find((item) => item.questionId === ans.questionId);
            const pts = q?.points ?? 20;
            maxScore += pts;
            if (q?.type === 'mcq' && keyItem) {
              const isCorrect = ans.selectedIndex === keyItem.correctIndex;
              if (isCorrect) autoScore += pts;
              return { ...ans, isCorrect, pointsAwarded: isCorrect ? pts : 0 };
            }
            return ans;
          });
          setReviewSubmission({
            ...sub,
            answers: gradedAnswers,
            autoScore,
            totalScore: autoScore + sub.manualScore,
            maxScore: maxScore || sub.maxScore,
            percentage: maxScore ? Math.round(((autoScore + sub.manualScore) / maxScore) * 100) : sub.percentage,
          });
        }
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `test_answer_keys/${sub.testId}`);
    }
  }, []);

  const handleSubmitTest = useCallback(async () => {
    if (!takingTest || !studentProfile || submittingTest) return;
    setSubmittingTest(true);
    setTestSubmitError(null);
    try {
      const submissionId = `${currentUser.uid}_${takingTest.id}`;
      const maxScore = takingTest.questions.reduce((acc, q) => acc + (q.points || 20), 0);
      const hasWritten = takingTest.questions.some((q) => q.type === 'written');

      const answersPayload: SubmissionAnswerItem[] = takingTest.questions.map((q) => ({
        questionId: q.id,
        selectedIndex: q.type === 'mcq' ? selectedMcq[q.id] ?? null : null,
        ...(q.type === 'written' ? { writtenText: (writtenAnswers[q.id] ?? '').trim() } : {}),
      }));

      const totalDurationSecs = (takingTest.durationMinutes || 15) * 60;
      const timeSpentSeconds = Math.max(1, totalDurationSecs - Math.max(0, secondsLeft));

      const initialSubmission: TestSubmission = {
        id: submissionId,
        centerId: center.id,
        testId: takingTest.id,
        testTitle: takingTest.title,
        course: takingTest.course,
        groupId: studentProfile.groupId,
        studentId: studentProfile.id,
        studentUid: currentUser.uid,
        studentName: studentProfile.fullName,
        teacherUid: takingTest.teacherUid,
        answers: answersPayload,
        autoScore: 0,
        manualScore: 0,
        totalScore: 0,
        maxScore: maxScore || 100,
        percentage: 0,
        timeSpentSeconds,
        status: hasWritten ? 'pending_review' : 'graded',
        submittedAt: serverTimestamp(),
      };

      await setDoc(doc(db, 'test_submissions', submissionId), initialSubmission);

      const keySnap = await getDoc(doc(db, 'test_answer_keys', takingTest.id));
      let finalSubmission = initialSubmission;
      if (keySnap.exists()) {
        const keyData = keySnap.data() as TestAnswerKey;
        let autoScore = 0;
        const gradedAnswers = answersPayload.map((ans) => {
          const q = takingTest.questions.find((item) => item.id === ans.questionId);
          const k = keyData.answers.find((item) => item.questionId === ans.questionId);
          const pts = q?.points ?? 20;
          if (q?.type === 'mcq' && k) {
            const isCorrect = ans.selectedIndex === k.correctIndex;
            if (isCorrect) autoScore += pts;
            return { ...ans, isCorrect, pointsAwarded: isCorrect ? pts : 0 };
          }
          return ans;
        });
        const percentage = maxScore ? Math.round((autoScore / maxScore) * 100) : 0;
        finalSubmission = {
          ...initialSubmission,
          answers: gradedAnswers,
          autoScore,
          totalScore: autoScore,
          percentage,
        };
        setReviewKey(keyData);
      }

      const finishedTest = takingTest;
      setTakingTest(null);
      setReviewTest(finishedTest);
      setReviewSubmission(finalSubmission);
    } catch (err) {
      const info = buildFirestoreErrorInfo(err, OperationType.CREATE, 'test_submissions');
      console.error('Firestore Error:', JSON.stringify(info));
      setTestSubmitError('Ирсоли ҷавобҳои тест иҷро нашуд. Лутфан дубора кӯшиш кунед.');
    } finally {
      setSubmittingTest(false);
    }
  }, [
    takingTest,
    studentProfile,
    submittingTest,
    currentUser.uid,
    center.id,
    selectedMcq,
    writtenAnswers,
    secondsLeft,
  ]);

  useEffect(() => {
    if (!takingTest) return;
    if (secondsLeft <= 0) {
      handleSubmitTest();
      return;
    }
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => prev - 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [takingTest, secondsLeft, handleSubmitTest]);

  const startTest = (test: WeeklyTest) => {
    setTakingTest(test);
    setCurrentQuestionIdx(0);
    setSelectedMcq({});
    setWrittenAnswers({});
    setSecondsLeft((test.durationMinutes || 15) * 60);
    setReviewSubmission(null);
  };

  const formatTimer = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  if (takingTest) {
    const q = takingTest.questions[currentQuestionIdx];
    const isLast = currentQuestionIdx === takingTest.questions.length - 1;
    return (
      <div className="max-w-2xl mx-auto px-4 py-8 space-y-6">
        {testSubmitError && (
          <div className="p-3.5 rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-red-900 dark:text-red-200 text-xs flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600 dark:text-red-400" />
            <span>{testSubmitError}</span>
          </div>
        )}

        <div className="flex items-center justify-between gap-4 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">{takingTest.course}</div>
            <div className="text-sm font-bold text-slate-900 dark:text-white">{takingTest.title}</div>
          </div>
          <div className="flex items-center gap-2 font-mono-tabular text-base font-bold text-[#0943FF] dark:text-[#60A5FA]">
            <Clock className="w-4 h-4" />
            <span>{formatTimer(secondsLeft)}</span>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-6 space-y-5">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
            <span>
              Саволи {currentQuestionIdx + 1} аз {takingTest.questions.length}
            </span>
            <span>{q.points} хол</span>
          </div>

          <h2 className="text-lg font-semibold text-slate-900 dark:text-white leading-relaxed">
            {q.prompt}
          </h2>

          {q.type === 'mcq' && q.options ? (
            <div className="space-y-2.5">
              {q.options.map((opt, idx) => {
                const selected = selectedMcq[q.id] === idx;
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setSelectedMcq((prev) => ({ ...prev, [q.id]: idx }))}
                    className={`w-full min-h-[48px] text-left px-4 py-3 rounded-xl border text-sm transition-colors ${
                      selected
                        ? 'border-[#0943FF] bg-[#0943FF] text-white font-medium'
                        : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200'
                    }`}
                  >
                    {opt}
                  </button>
                );
              })}
            </div>
          ) : (
            <textarea
              rows={4}
              value={writtenAnswers[q.id] ?? ''}
              onChange={(e) => setWrittenAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))}
              placeholder="Ҷавоби худро нависед..."
              className="w-full p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100"
            />
          )}

          <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              disabled={currentQuestionIdx === 0}
              onClick={() => setCurrentQuestionIdx((i) => Math.max(0, i - 1))}
              className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium disabled:opacity-40"
            >
              Қаблӣ
            </button>

            {isLast ? (
              <button
                type="button"
                onClick={handleSubmitTest}
                disabled={submittingTest}
                className="min-h-[44px] px-5 py-2 rounded-xl bg-[#0943FF] hover:bg-[#0132AB] text-white text-sm font-semibold"
              >
                {submittingTest ? 'Ирсол...' : 'Анҷом ва супоридан'}
              </button>
            ) : (
              <button
                type="button"
                onClick={() =>
                  setCurrentQuestionIdx((i) => Math.min(takingTest.questions.length - 1, i + 1))
                }
                className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-[#0943FF] hover:bg-[#0132AB] text-white text-sm font-semibold"
              >
                <span>Навбатӣ</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-8 py-6 pb-24 lg:pb-8 flex flex-col lg:flex-row gap-6">
      <aside className="hidden lg:flex lg:w-64 shrink-0 flex-col gap-2">
        <div className="p-4 rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#0F172A] space-y-2.5 mb-2">
          <div className="pb-2 border-b border-slate-100 dark:border-slate-800">
            <HamkorLogo variant="auto" className="h-5" alt="HAMKOR" />
          </div>
          <div className="space-y-0.5">
            <div className="text-xs text-slate-500 dark:text-slate-400">Кабинети донишҷӯ</div>
            <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
              {studentProfile?.fullName ?? currentUser.fullName}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
              {studentProfile ? `${studentProfile.groupName} · ${studentProfile.course}` : center.name}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setActiveTab('cabinet')}
          className={`w-full min-h-[44px] flex items-center gap-3 px-4 py-2.5 rounded-xl text-sm font-medium transition-colors ${
            activeTab === 'cabinet'
              ? 'bg-[#0943FF] text-white'
              : 'text-slate-700 dark:text-slate-300 hover:bg-[#EEF4FF] hover:text-[#0132AB] dark:hover:bg-slate-800/80 dark:hover:text-white'
          }`}
        >
          <User className="w-4 h-4" />
          <span>Кабинети шахсӣ</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('tests')}
          className={`w-full min-h-[44px] flex items-center gap-3 px-4 py-2.5 rounded-xl text-sm font-medium transition-colors ${
            activeTab === 'tests'
              ? 'bg-[#0943FF] text-white'
              : 'text-slate-700 dark:text-slate-300 hover:bg-[#EEF4FF] hover:text-[#0132AB] dark:hover:bg-slate-800/80 dark:hover:text-white'
          }`}
        >
          <FileCheck2 className="w-4 h-4" />
          <span>Тестҳои ҳафтаина</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('report')}
          className={`w-full min-h-[44px] flex items-center gap-3 px-4 py-2.5 rounded-xl text-sm font-medium transition-colors ${
            activeTab === 'report'
              ? 'bg-[#0943FF] text-white'
              : 'text-slate-700 dark:text-slate-300 hover:bg-[#EEF4FF] hover:text-[#0132AB] dark:hover:bg-slate-800/80 dark:hover:text-white'
          }`}
        >
          <BarChart3 className="w-4 h-4" />
          <span>Ҳисоботи ман</span>
        </button>
      </aside>

      <div className="flex-1 min-w-0 space-y-6">
        {activeTab === 'cabinet' && (
          <div className="space-y-6">
            <div>
              <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
                Кабинети шахсӣ
              </h1>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                {studentProfile
                  ? `${studentProfile.groupName} · ${studentProfile.course}`
                  : 'Таърихи давомот, баҳоҳо ва пешрафти таълимӣ'}
              </p>
            </div>

            {/* 4 KPI Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] space-y-1">
                <div className="text-xs text-slate-500 dark:text-slate-400">Фоизи давомот</div>
                <div className="text-2xl sm:text-3xl font-bold font-mono-tabular text-emerald-700 dark:text-emerald-400">
                  {attendanceStats.percentage}%
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
                  {attendanceStats.present} ҳозир · {attendanceStats.late} дер · {attendanceStats.absent} ғоиб
                </div>
              </div>

              <div className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] space-y-1">
                <div className="text-xs text-slate-500 dark:text-slate-400">Баҳои миёна</div>
                <div className="text-2xl sm:text-3xl font-bold font-mono-tabular text-[#0943FF] dark:text-[#60A5FA]">
                  {averageGrade}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
                  Аз 100 хол ({gradeRecords.length} баҳо)
                </div>
              </div>

              <div className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] space-y-1">
                <div className="text-xs text-slate-500 dark:text-slate-400">Дарсҳои қайдшуда</div>
                <div className="text-2xl sm:text-3xl font-bold font-mono-tabular text-slate-900 dark:text-white">
                  {attendanceStats.total}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Дар журнали электронӣ
                </div>
              </div>

              <div className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] space-y-1">
                <div className="text-xs text-slate-500 dark:text-slate-400">Тестҳо</div>
                <div className="text-2xl sm:text-3xl font-bold font-mono-tabular text-slate-900 dark:text-white">
                  {submissions.length}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Супоридашуда
                </div>
              </div>
            </div>

            {/* Progress Line Chart */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-6 space-y-4">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Графикаи пешрафти баҳоҳо
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Тағйирёбии баҳоҳои шумо аз рӯи санаи дарсҳо
                </p>
              </div>
              <ProgressLineChart grades={gradeRecords} />
            </div>

            {/* Attendance History & Grades List */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Attendance History */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-6 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">
                    Таърихи давомот
                  </h2>
                  <span className="text-xs font-mono-tabular text-slate-500 dark:text-slate-400">
                    {attendanceStats.percentage}% ҳузур
                  </span>
                </div>

                {attendanceRecords.length === 0 ? (
                  <p className="text-sm text-slate-500 dark:text-slate-400 py-6 text-center">
                    Ҳанӯз сабти давомот вуҷуд надорад.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {attendanceRecords.map((rec) => {
                      const statusColor =
                        rec.status === 'present'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : rec.status === 'late'
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-red-700 dark:text-red-400';
                      const StatusIcon =
                        rec.status === 'present'
                          ? CheckCircle2
                          : rec.status === 'late'
                          ? Clock
                          : XCircle;
                      return (
                        <div
                          key={rec.id}
                          className="py-3 flex items-center justify-between gap-4 text-sm"
                        >
                          <span className="font-mono-tabular text-slate-800 dark:text-slate-200">
                            {rec.date}
                          </span>
                          <span className={`inline-flex items-center gap-1.5 text-xs font-semibold ${statusColor}`}>
                            <StatusIcon className="w-4 h-4 shrink-0" />
                            <span>{ATTENDANCE_LABELS_TG[rec.status]}</span>
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Grades List */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-6 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">
                    Рӯйхати баҳоҳо ва шарҳҳо
                  </h2>
                  <span className="text-xs font-mono-tabular text-[#0943FF] dark:text-[#60A5FA] font-semibold">
                    Миёна: {averageGrade}/100
                  </span>
                </div>

                {gradeRecords.length === 0 ? (
                  <p className="text-sm text-slate-500 dark:text-slate-400 py-6 text-center">
                    Ҳанӯз баҳо сабт нашудааст.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {gradeRecords.map((gr) => (
                      <div key={gr.id} className="py-3 space-y-1">
                        <div className="flex items-center justify-between gap-4 text-sm">
                          <span className="font-mono-tabular text-slate-700 dark:text-slate-300">
                            {gr.date}
                          </span>
                          <span className="font-mono-tabular font-bold text-[#0943FF] dark:text-[#60A5FA]">
                            {gr.score} / 100
                          </span>
                        </div>
                        {gr.comment && (
                          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                            {gr.comment}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'tests' && (
          <div className="space-y-6">
            <div>
              <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
                Тестҳои ҳафтаина
              </h1>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Ҳар як тестро танҳо як маротиба супоридан мумкин аст
              </p>
            </div>

            {reviewSubmission && (
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                      Натиҷа: {reviewSubmission.testTitle}
                    </h2>
                    <p className="text-sm font-mono-tabular text-[#0943FF] dark:text-[#60A5FA] font-semibold">
                      Хол: {reviewSubmission.totalScore}/{reviewSubmission.maxScore} ({reviewSubmission.percentage}%)
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setReviewSubmission(null)}
                    className="text-xs font-medium text-slate-500 hover:text-slate-800"
                  >
                    Пӯшидан
                  </button>
                </div>

                {reviewTest && reviewKey && (
                  <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                    {reviewTest.questions.map((q, idx) => {
                      const stuAns = reviewSubmission.answers.find((a) => a.questionId === q.id);
                      const keyAns = reviewKey.answers.find((k) => k.questionId === q.id);
                      const isCorrect =
                        q.type === 'mcq' &&
                        keyAns &&
                        stuAns?.selectedIndex === keyAns.correctIndex;
                      return (
                        <div
                          key={q.id}
                          className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-1.5 text-sm"
                        >
                          <div className="flex items-start gap-2 font-medium text-slate-900 dark:text-white">
                            {isCorrect ? (
                              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                            ) : (
                              <XCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                            )}
                            <span>
                              {idx + 1}. {q.prompt}
                            </span>
                          </div>
                          {q.type === 'mcq' && q.options && keyAns && (
                            <div className="pl-6 text-xs space-y-1 text-slate-600 dark:text-slate-400">
                              <div>
                                Ҷавоби шумо:{' '}
                                <span className="font-medium text-slate-800 dark:text-slate-200">
                                  {typeof stuAns?.selectedIndex === 'number'
                                    ? q.options[stuAns.selectedIndex]
                                    : 'Интихоб нашуд'}
                                </span>
                              </div>
                              {!isCorrect && typeof keyAns.correctIndex === 'number' && (
                                <div className="text-emerald-700 dark:text-emerald-400">
                                  Ҷавоби дуруст: {q.options[keyAns.correctIndex]}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {!profileLoaded ? (
              <div className="p-10 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] text-center text-sm text-slate-500 dark:text-slate-400">
                Боркунии тестҳои дастрас...
              </div>
            ) : !studentProfile ? (
              <div className="p-10 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] text-center text-sm text-slate-500 dark:text-slate-400">
                Профили донишҷӯ ба гурӯҳ вобаста нашудааст. Лутфан ба маъмури марказ муроҷиат кунед.
              </div>
            ) : relevantTests.length === 0 ? (
              <div className="p-10 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] text-center text-sm text-slate-500 dark:text-slate-400">
                Ҳоло барои гурӯҳ ё курси шумо («{studentProfile.groupName} · {studentProfile.course}») тести нашршуда мавҷуд нест.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {relevantTests.map((t) => {
                  const existingSub = submissions.find((s) => s.testId === t.id);
                  const pubDate = formatDateLabel(t.publishedAt ?? t.createdAt);
                  return (
                    <div
                      key={t.id}
                      className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-5 flex flex-col justify-between gap-4"
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[#0943FF] dark:text-[#60A5FA]">
                            {t.course}
                          </span>
                          <span className="text-xs font-mono-tabular text-slate-500">
                            {t.questions.length} савол · {t.durationMinutes} дақ
                          </span>
                        </div>
                        <h3 className="text-base font-bold text-slate-900 dark:text-white">
                          {t.title}
                        </h3>
                        {t.description && (
                          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                            {t.description}
                          </p>
                        )}
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400 pt-1">
                          <span>Омӯзгор: {t.teacherName}</span>
                          {pubDate && (
                            <span className="inline-flex items-center gap-1 font-mono-tabular">
                              <Calendar className="w-3.5 h-3.5" />
                              Нашр: {pubDate}
                            </span>
                          )}
                          {t.dueDate && (
                            <span className="font-mono-tabular text-amber-700 dark:text-amber-400 font-medium">
                              Мӯҳлат: {t.dueDate}
                            </span>
                          )}
                        </div>
                      </div>

                      {existingSub ? (
                        <button
                          type="button"
                          onClick={() => openReview(existingSub, t)}
                          className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          Натиҷа: {existingSub.percentage}% · Тафсилот
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => startTest(t)}
                          className="min-h-[42px] px-4 py-2 rounded-xl bg-[#0943FF] hover:bg-[#0132AB] text-white text-xs font-semibold"
                        >
                          Оғози тест
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {activeTab === 'report' && (
          <ReportsWorkspace
            role="student"
            currentUser={currentUser}
            center={center}
            groups={[]}
            students={studentProfile ? [studentProfile] : []}
            tests={relevantTests}
            submissions={submissions}
            studentAttendance={attendanceRecords}
            studentGrades={gradeRecords}
          />
        )}
      </div>

      {/* Mobile Bottom Nav */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-[#0B1120]/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 grid grid-cols-3 h-16">
        <button
          type="button"
          onClick={() => setActiveTab('cabinet')}
          className={`flex flex-col items-center justify-center gap-1 text-xs font-medium ${
            activeTab === 'cabinet'
              ? 'text-[#0943FF] dark:text-[#60A5FA] font-semibold'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <User className="w-4 h-4" />
          <span>Кабинет</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('tests')}
          className={`flex flex-col items-center justify-center gap-1 text-xs font-medium ${
            activeTab === 'tests'
              ? 'text-[#0943FF] dark:text-[#60A5FA] font-semibold'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <FileCheck2 className="w-4 h-4" />
          <span>Тестҳо</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('report')}
          className={`flex flex-col items-center justify-center gap-1 text-xs font-medium ${
            activeTab === 'report'
              ? 'text-[#0943FF] dark:text-[#60A5FA] font-semibold'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <BarChart3 className="w-4 h-4" />
          <span>Ҳисобот</span>
        </button>
      </nav>
    </div>
  );
}
