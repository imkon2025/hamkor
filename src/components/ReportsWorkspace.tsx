import { useEffect, useMemo, useState } from 'react';
import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import {
  ArrowUpDown,
  BarChart3,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  Download,
  FileSpreadsheet,
  FileText,
  Layers,
  AlertCircle,
  User,
  XCircle,
} from 'lucide-react';
import { db, OperationType, handleFirestoreError } from '../firebase';
import {
  ATTENDANCE_LABELS_TG,
  AttendanceRecord,
  Center,
  DEFAULT_COURSES,
  GradeRecord,
  Group,
  Student,
  TestAnswerKey,
  TestSubmission,
  UserAccount,
  WeeklyTest,
} from '../types';
import { ProgressLineChart } from './ProgressLineChart';
import { CourseComparisonChart } from './CourseComparisonChart';
import {
  CourseComparisonExportRow,
  exportCourseReportToPdf,
  exportGroupReportToPdf,
  exportStudentReportToPdf,
  exportTestReportToPdf,
  GroupReportExportRow,
  StudentPdfLessonRow,
  StudentPdfTestRow,
  TestReportExportRow,
  TestWrongQuestionExportItem,
} from '../utils/pdfExport';
import {
  exportCourseReportToExcel,
  exportGroupReportToExcel,
  exportStudentReportToExcel,
  exportTestReportToExcel,
} from '../utils/excelExport';

type ReportType = 'student' | 'group' | 'test' | 'course';
type GroupSortKey = 'fullName' | 'averageGrade' | 'attendancePct' | 'lastTestPct';

interface ReportsWorkspaceProps {
  role: 'admin' | 'teacher' | 'student';
  currentUser: UserAccount;
  center: Center;
  groups: Group[];
  students: Student[];
  tests?: WeeklyTest[];
  submissions: TestSubmission[];
  studentAttendance?: AttendanceRecord[];
  studentGrades?: GradeRecord[];
}

function formatTimeSpent(seconds?: number): string {
  if (typeof seconds !== 'number' || Number.isNaN(seconds) || seconds < 0) {
    return '—';
  }
  const mins = Math.floor(seconds / 60);
  const secs = Math.round(seconds % 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function ReportsWorkspace({
  role,
  currentUser,
  center,
  groups,
  students,
  tests: propTests,
  submissions,
  studentAttendance,
  studentGrades,
}: ReportsWorkspaceProps) {
  const [reportType, setReportType] = useState<ReportType>(
    role === 'student' ? 'student' : 'group'
  );
  const [attendanceRecords, setAttendanceRecords] = useState<AttendanceRecord[]>(
    studentAttendance ?? []
  );
  const [gradeRecords, setGradeRecords] = useState<GradeRecord[]>(studentGrades ?? []);
  const [centerTests, setCenterTests] = useState<WeeklyTest[]>(propTests ?? []);
  const [answerKeysMap, setAnswerKeysMap] = useState<Record<string, TestAnswerKey>>({});

  // Filters & sorting
  const [selectedStudentId, setSelectedStudentId] = useState<string>(students[0]?.id ?? '');
  const [selectedGroupId, setSelectedGroupId] = useState<string>(groups[0]?.id ?? '');
  const [groupMonthMode, setGroupMonthMode] = useState<'all' | 'month'>('all');
  const [groupMonth, setGroupMonth] = useState<string>(() => new Date().toISOString().slice(0, 7));
  const [groupSortKey, setGroupSortKey] = useState<GroupSortKey>('fullName');
  const [groupSortAsc, setGroupSortAsc] = useState<boolean>(true);
  const [selectedTestId, setSelectedTestId] = useState<string>('');
  const [selectedCourseFilter, setSelectedCourseFilter] = useState<string>('all');

  const [exportingType, setExportingType] = useState<'excel' | 'pdf' | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (studentAttendance) setAttendanceRecords(studentAttendance);
  }, [studentAttendance]);

  useEffect(() => {
    if (studentGrades) setGradeRecords(studentGrades);
  }, [studentGrades]);

  useEffect(() => {
    if (propTests) setCenterTests(propTests);
  }, [propTests]);

  useEffect(() => {
    if (!selectedStudentId && students.length > 0) {
      setSelectedStudentId(students[0].id);
    }
  }, [students, selectedStudentId]);

  useEffect(() => {
    if (!selectedGroupId && groups.length > 0) {
      setSelectedGroupId(groups[0].id);
    }
  }, [groups, selectedGroupId]);

  const activeTests = propTests ?? centerTests;
  useEffect(() => {
    if (!selectedTestId && activeTests.length > 0) {
      setSelectedTestId(activeTests[0].id);
    }
  }, [activeTests, selectedTestId]);

  // Role-scoped Firestore reads strictly honoring existing Security Rules
  useEffect(() => {
    if (role === 'student') {
      return;
    }

    const attQuery =
      role === 'admin'
        ? query(collection(db, 'attendance'), where('centerId', '==', center.id))
        : query(
            collection(db, 'attendance'),
            where('centerId', '==', center.id),
            where('teacherId', '==', currentUser.uid)
          );

    const gradeQuery =
      role === 'admin'
        ? query(collection(db, 'grades'), where('centerId', '==', center.id))
        : query(
            collection(db, 'grades'),
            where('centerId', '==', center.id),
            where('teacherId', '==', currentUser.uid)
          );

    const keyQuery =
      role === 'admin'
        ? query(collection(db, 'test_answer_keys'), where('centerId', '==', center.id))
        : query(
            collection(db, 'test_answer_keys'),
            where('centerId', '==', center.id),
            where('teacherUid', '==', currentUser.uid)
          );

    const unsubAtt = onSnapshot(
      attQuery,
      (snap) => setAttendanceRecords(snap.docs.map((d) => d.data() as AttendanceRecord)),
      (err) => handleFirestoreError(err, OperationType.LIST, 'attendance')
    );

    const unsubGr = onSnapshot(
      gradeQuery,
      (snap) => setGradeRecords(snap.docs.map((d) => d.data() as GradeRecord)),
      (err) => handleFirestoreError(err, OperationType.LIST, 'grades')
    );

    const unsubKeys = onSnapshot(
      keyQuery,
      (snap) => {
        const map: Record<string, TestAnswerKey> = {};
        snap.docs.forEach((d) => {
          const data = d.data() as TestAnswerKey;
          map[data.testId] = data;
        });
        setAnswerKeysMap(map);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'test_answer_keys')
    );

    let unsubTests: (() => void) | undefined;
    if (!propTests && role === 'admin') {
      unsubTests = onSnapshot(
        query(collection(db, 'tests'), where('centerId', '==', center.id)),
        (snap) => setCenterTests(snap.docs.map((d) => d.data() as WeeklyTest)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'tests')
      );
    }

    return () => {
      unsubAtt();
      unsubGr();
      unsubKeys();
      unsubTests?.();
    };
  }, [role, center.id, currentUser.uid, propTests]);

  // For students: only fetch answer keys of tests they have already submitted (strict get rule)
  useEffect(() => {
    if (role !== 'student' || submissions.length === 0) return;
    let cancelled = false;

    const loadStudentKeys = async () => {
      const map: Record<string, TestAnswerKey> = {};
      await Promise.all(
        submissions.map(async (sub) => {
          try {
            const snap = await getDoc(doc(db, 'test_answer_keys', sub.testId));
            if (snap.exists()) {
              const data = snap.data() as TestAnswerKey;
              map[data.testId] = data;
            }
          } catch {
            // Ignore if answer key is inaccessible
          }
        })
      );
      if (!cancelled) {
        setAnswerKeysMap(map);
      }
    };

    loadStudentKeys();
    return () => {
      cancelled = true;
    };
  }, [role, submissions]);

  // Helper to enrich submission score & wrong questions using test + answer key
  const evaluateSubmission = (sub: TestSubmission) => {
    const testObj = activeTests.find((t) => t.id === sub.testId);
    const keyObj = answerKeysMap[sub.testId];
    const wrongQuestions: TestWrongQuestionExportItem[] = [];

    let computedAutoScore = sub.autoScore;
    let computedMaxScore = sub.maxScore || 100;

    if (testObj && keyObj) {
      let autoSum = 0;
      let maxSum = 0;

      testObj.questions.forEach((q, idx) => {
        const pts = q.points || 20;
        maxSum += pts;
        const ans = sub.answers.find((a) => a.questionId === q.id);
        const key = keyObj.answers.find((k) => k.questionId === q.id);

        if (q.type === 'mcq' && key) {
          const isCorrect =
            typeof ans?.selectedIndex === 'number' && ans.selectedIndex === key.correctIndex;
          if (isCorrect) {
            autoSum += pts;
          } else {
            const studentAnswerText =
              typeof ans?.selectedIndex === 'number' && q.options?.[ans.selectedIndex]
                ? q.options[ans.selectedIndex]
                : 'Интихоб нашуд';
            const correctAnswerText =
              typeof key.correctIndex === 'number' && q.options?.[key.correctIndex]
                ? q.options[key.correctIndex]
                : '—';
            wrongQuestions.push({
              questionIndex: idx + 1,
              prompt: q.prompt,
              studentAnswer: studentAnswerText,
              correctAnswer: correctAnswerText,
            });
          }
        } else if (q.type === 'written') {
          const ptsAwarded = ans?.pointsAwarded ?? 0;
          if (sub.status === 'graded' && ptsAwarded < pts) {
            wrongQuestions.push({
              questionIndex: idx + 1,
              prompt: q.prompt,
              studentAnswer: ans?.writtenText?.trim() || 'Ҷавоб навишта нашуд',
              correctAnswer: key?.sampleAnswer || 'Арзёбии хаттии омӯзгор',
            });
          }
        }
      });

      if (sub.autoScore === 0 && autoSum > 0) {
        computedAutoScore = autoSum;
      }
      if (maxSum > 0) {
        computedMaxScore = maxSum;
      }
    }

    const totalScore =
      sub.totalScore > 0 ? sub.totalScore : computedAutoScore + (sub.manualScore || 0);
    const percentage =
      sub.percentage > 0
        ? sub.percentage
        : computedMaxScore > 0
        ? Math.min(100, Math.round((totalScore / computedMaxScore) * 100))
        : 0;

    return {
      totalScore,
      maxScore: computedMaxScore,
      percentage,
      timeSpentLabel: formatTimeSpent(sub.timeSpentSeconds),
      statusLabel: sub.status === 'graded' ? 'Баҳогузорӣ шуд' : 'Интизори санҷиш',
      wrongQuestions,
    };
  };

  // ---------------------------------------------------------------------------
  // 1. STUDENT REPORT DATA
  // ---------------------------------------------------------------------------
  const targetStudent = useMemo(
    () => students.find((s) => s.id === selectedStudentId) ?? students[0] ?? null,
    [students, selectedStudentId]
  );

  const studentAttList = useMemo(() => {
    if (!targetStudent) return [];
    return attendanceRecords
      .filter((a) => a.studentId === targetStudent.id || a.studentUid === targetStudent.uid)
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [attendanceRecords, targetStudent]);

  const studentGradeList = useMemo(() => {
    if (!targetStudent) return [];
    return gradeRecords
      .filter((g) => g.studentId === targetStudent.id || g.studentUid === targetStudent.uid)
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [gradeRecords, targetStudent]);

  const studentAvgGrade = useMemo(() => {
    if (studentGradeList.length === 0) return null;
    const sum = studentGradeList.reduce((acc, g) => acc + g.score, 0);
    return Math.round(sum / studentGradeList.length);
  }, [studentGradeList]);

  const studentAttendancePct = useMemo(() => {
    if (studentAttList.length === 0) return 0;
    const attended = studentAttList.filter(
      (a) => a.status === 'present' || a.status === 'late'
    ).length;
    return Math.round((attended / studentAttList.length) * 100);
  }, [studentAttList]);

  const studentSubList = useMemo(() => {
    if (!targetStudent) return [];
    return submissions.filter(
      (s) => s.studentId === targetStudent.id || s.studentUid === targetStudent.uid
    );
  }, [submissions, targetStudent]);

  const studentTestRows: StudentPdfTestRow[] = useMemo(() => {
    return studentSubList.map((sub) => {
      const ev = evaluateSubmission(sub);
      return {
        testTitle: sub.testTitle,
        course: sub.course,
        scoreLabel: `${ev.totalScore}/${ev.maxScore}`,
        percentage: ev.percentage,
        timeSpentLabel: ev.timeSpentLabel,
        statusLabel: ev.statusLabel,
      };
    });
  }, [studentSubList, activeTests, answerKeysMap]);

  const studentLessonRows: StudentPdfLessonRow[] = useMemo(() => {
    const allDates = Array.from(
      new Set([
        ...studentAttList.map((a) => a.date),
        ...studentGradeList.map((g) => g.date),
      ])
    ).sort((a, b) => b.localeCompare(a));

    return allDates.map((d) => {
      const att = studentAttList.find((a) => a.date === d);
      const gr = studentGradeList.find((g) => g.date === d);
      return {
        date: d,
        attendanceStatus: att?.status ?? null,
        score: gr ? gr.score : null,
        comment: gr?.comment ?? '',
      };
    });
  }, [studentAttList, studentGradeList]);

  // ---------------------------------------------------------------------------
  // 2. GROUP REPORT DATA (sortable & filterable by month)
  // ---------------------------------------------------------------------------
  const selectedGroup = useMemo(
    () => groups.find((g) => g.id === selectedGroupId) ?? groups[0] ?? null,
    [groups, selectedGroupId]
  );

  const groupReportRows: GroupReportExportRow[] = useMemo(() => {
    if (!selectedGroup) return [];
    const groupStudents = students.filter((s) => s.groupId === selectedGroup.id);

    const rows: GroupReportExportRow[] = groupStudents.map((st) => {
      const attList = attendanceRecords.filter(
        (a) =>
          a.groupId === selectedGroup.id &&
          (a.studentId === st.id || a.studentUid === st.uid) &&
          (groupMonthMode === 'all' || a.date.startsWith(groupMonth))
      );
      const grList = gradeRecords.filter(
        (g) =>
          g.groupId === selectedGroup.id &&
          (g.studentId === st.id || g.studentUid === st.uid) &&
          (groupMonthMode === 'all' || g.date.startsWith(groupMonth))
      );

      const attended = attList.filter((a) => a.status === 'present' || a.status === 'late').length;
      const attendancePct = attList.length > 0 ? Math.round((attended / attList.length) * 100) : 0;
      const averageGrade =
        grList.length > 0
          ? Math.round(grList.reduce((acc, g) => acc + g.score, 0) / grList.length)
          : null;

      const stSubs = submissions.filter(
        (s) => s.studentId === st.id || s.studentUid === st.uid
      );
      const latestSub = stSubs[stSubs.length - 1];
      let lastTestScoreLabel = '—';
      let lastTestPct: number | null = null;
      if (latestSub) {
        const ev = evaluateSubmission(latestSub);
        lastTestScoreLabel = `${ev.totalScore}/${ev.maxScore} (${ev.percentage}%)`;
        lastTestPct = ev.percentage;
      }

      return {
        studentId: st.id,
        fullName: st.fullName,
        averageGrade,
        attendancePct,
        lastTestScoreLabel,
        lastTestPct,
        lessonsCount: attList.length,
      };
    });

    rows.sort((a, b) => {
      let cmp = 0;
      if (groupSortKey === 'fullName') {
        cmp = a.fullName.localeCompare(b.fullName);
      } else if (groupSortKey === 'averageGrade') {
        cmp = (a.averageGrade ?? -1) - (b.averageGrade ?? -1);
      } else if (groupSortKey === 'attendancePct') {
        cmp = a.attendancePct - b.attendancePct;
      } else {
        cmp = (a.lastTestPct ?? -1) - (b.lastTestPct ?? -1);
      }
      return groupSortAsc ? cmp : -cmp;
    });

    return rows;
  }, [
    selectedGroup,
    students,
    attendanceRecords,
    gradeRecords,
    submissions,
    groupMonthMode,
    groupMonth,
    groupSortKey,
    groupSortAsc,
    activeTests,
    answerKeysMap,
  ]);

  const toggleGroupSort = (key: GroupSortKey) => {
    if (groupSortKey === key) {
      setGroupSortAsc((prev) => !prev);
    } else {
      setGroupSortKey(key);
      setGroupSortAsc(key === 'fullName');
    }
  };

  // ---------------------------------------------------------------------------
  // 3. TEST REPORT DATA
  // ---------------------------------------------------------------------------
  const selectedTest = useMemo(
    () => activeTests.find((t) => t.id === selectedTestId) ?? activeTests[0] ?? null,
    [activeTests, selectedTestId]
  );

  const testReportRows: TestReportExportRow[] = useMemo(() => {
    if (!selectedTest) return [];
    const testSubs = submissions.filter((s) => s.testId === selectedTest.id);
    return testSubs
      .map((sub) => {
        const ev = evaluateSubmission(sub);
        return {
          studentId: sub.studentId,
          studentName: sub.studentName,
          scoreLabel: `${ev.totalScore}/${ev.maxScore}`,
          totalScore: ev.totalScore,
          maxScore: ev.maxScore,
          percentage: ev.percentage,
          timeSpentLabel: ev.timeSpentLabel,
          statusLabel: ev.statusLabel,
          wrongQuestions: ev.wrongQuestions,
        };
      })
      .sort((a, b) => b.percentage - a.percentage);
  }, [selectedTest, submissions, activeTests, answerKeysMap]);

  const testAveragePct = useMemo(() => {
    if (testReportRows.length === 0) return 0;
    return Math.round(
      testReportRows.reduce((acc, r) => acc + r.percentage, 0) / testReportRows.length
    );
  }, [testReportRows]);

  // ---------------------------------------------------------------------------
  // 4. COURSE COMPARISON REPORT DATA (ADMIN)
  // ---------------------------------------------------------------------------
  const coursesList = center.courses.length > 0 ? center.courses : DEFAULT_COURSES;

  const courseComparisonRows: CourseComparisonExportRow[] = useMemo(() => {
    const filteredGroups =
      selectedCourseFilter === 'all'
        ? groups
        : groups.filter((g) => g.course === selectedCourseFilter);

    return filteredGroups.map((gr) => {
      const grStudents = students.filter((s) => s.groupId === gr.id);
      const grAtt = attendanceRecords.filter((a) => a.groupId === gr.id);
      const grGrades = gradeRecords.filter((g) => g.groupId === gr.id);
      const grSubs = submissions.filter((s) => s.groupId === gr.id);

      const attended = grAtt.filter((a) => a.status === 'present' || a.status === 'late').length;
      const attendancePct = grAtt.length > 0 ? Math.round((attended / grAtt.length) * 100) : 0;
      const averageGrade =
        grGrades.length > 0
          ? Math.round(grGrades.reduce((acc, g) => acc + g.score, 0) / grGrades.length)
          : null;

      const avgTestPct =
        grSubs.length > 0
          ? Math.round(
              grSubs.reduce((acc, s) => acc + evaluateSubmission(s).percentage, 0) / grSubs.length
            )
          : null;

      return {
        groupId: gr.id,
        groupName: gr.name,
        course: gr.course,
        teacherName: gr.teacherName,
        studentCount: grStudents.length,
        averageGrade,
        attendancePct,
        averageTestPct: avgTestPct,
      };
    });
  }, [groups, students, attendanceRecords, gradeRecords, submissions, selectedCourseFilter, activeTests, answerKeysMap]);

  // ---------------------------------------------------------------------------
  // EXPORT HANDLERS (EXCEL & PDF)
  // ---------------------------------------------------------------------------
  const handleExportExcel = async () => {
    setFeedback(null);
    setExportingType('excel');
    try {
      if (reportType === 'student' && targetStudent) {
        await exportStudentReportToExcel({
          studentName: targetStudent.fullName,
          groupName: targetStudent.groupName,
          course: targetStudent.course,
          averageGrade: studentAvgGrade,
          attendancePct: studentAttendancePct,
          testRows: studentTestRows,
          lessonRows: studentLessonRows,
        });
      } else if (reportType === 'group' && selectedGroup) {
        await exportGroupReportToExcel({
          groupName: selectedGroup.name,
          course: selectedGroup.course,
          monthLabel: groupMonthMode === 'all' ? 'Ҳамаи моҳҳо' : groupMonth,
          rows: groupReportRows,
        });
      } else if (reportType === 'test' && selectedTest) {
        await exportTestReportToExcel({
          testTitle: selectedTest.title,
          rows: testReportRows,
        });
      } else if (reportType === 'course') {
        await exportCourseReportToExcel({
          courseLabel: selectedCourseFilter === 'all' ? 'Ҳамаи курсҳо' : selectedCourseFilter,
          rows: courseComparisonRows,
        });
      }
      setFeedback({ type: 'success', text: 'Файли Excel (.xlsx) бо муваффақият содир карда шуд.' });
    } catch (err) {
      console.error('Excel export error:', err);
      setFeedback({ type: 'error', text: 'Ҳангоми содироти Excel хатогӣ ба амал омад.' });
    } finally {
      setExportingType(null);
    }
  };

  const handleExportPdf = async () => {
    setFeedback(null);
    setExportingType('pdf');
    try {
      if (reportType === 'student' && targetStudent) {
        await exportStudentReportToPdf({
          centerName: center.name,
          studentName: targetStudent.fullName,
          groupName: targetStudent.groupName,
          course: targetStudent.course,
          averageGrade: studentAvgGrade,
          attendancePct: studentAttendancePct,
          testRows: studentTestRows,
          lessonRows: studentLessonRows,
        });
      } else if (reportType === 'group' && selectedGroup) {
        await exportGroupReportToPdf({
          centerName: center.name,
          groupName: selectedGroup.name,
          course: selectedGroup.course,
          teacherName: selectedGroup.teacherName,
          monthLabel: groupMonthMode === 'all' ? 'Ҳамаи моҳҳо' : groupMonth,
          rows: groupReportRows,
        });
      } else if (reportType === 'test' && selectedTest) {
        const grpName =
          groups.find((g) => g.id === selectedTest.groupId)?.name ?? selectedTest.course;
        await exportTestReportToPdf({
          centerName: center.name,
          testTitle: selectedTest.title,
          course: selectedTest.course,
          groupName: grpName,
          averagePct: testAveragePct,
          rows: testReportRows,
        });
      } else if (reportType === 'course') {
        await exportCourseReportToPdf({
          centerName: center.name,
          courseLabel: selectedCourseFilter === 'all' ? 'Ҳамаи курсҳо' : selectedCourseFilter,
          rows: courseComparisonRows,
        });
      }
      setFeedback({ type: 'success', text: 'Файли PDF бо ҳуруфи кириллӣ бо муваффақият содир шуд.' });
    } catch (err) {
      console.error('PDF export error:', err);
      setFeedback({ type: 'error', text: 'Ҳангоми содироти PDF хатогӣ ба амал омад.' });
    } finally {
      setExportingType(null);
    }
  };

  const canExport =
    (reportType === 'student' && Boolean(targetStudent)) ||
    (reportType === 'group' && Boolean(selectedGroup)) ||
    (reportType === 'test' && Boolean(selectedTest)) ||
    reportType === 'course';

  const reportTabs: { id: ReportType; label: string; icon: React.ReactNode }[] = [
    ...(role !== 'student'
      ? [{ id: 'group' as ReportType, label: 'Ҳисоботи гурӯҳ', icon: <Layers className="w-4 h-4" /> }]
      : []),
    { id: 'student', label: role === 'student' ? 'Ҳисоботи ман' : 'Ҳисоботи донишҷӯ', icon: <User className="w-4 h-4" /> },
    ...(role !== 'student'
      ? [{ id: 'test' as ReportType, label: 'Ҳисоботи тест', icon: <ClipboardList className="w-4 h-4" /> }]
      : []),
    ...(role === 'admin'
      ? [{ id: 'course' as ReportType, label: 'Ҳисоботи курсҳо', icon: <BarChart3 className="w-4 h-4" /> }]
      : []),
  ];

  return (
    <div className="space-y-6">
      {/* Header & Export Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            {role === 'student' ? 'Ҳисоботи пешрафти ман' : 'Ҳисоботҳо ва содирот'}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {role === 'student'
              ? 'Натиҷаҳои инфиродӣ, давомот ва содирот ба Excel / PDF'
              : role === 'teacher'
              ? 'Ҳисоботи гурӯҳҳо, донишҷӯён ва тестҳои шумо'
              : 'Таҳлили пурраи марказ аз рӯи донишҷӯ, гурӯҳ, тест ва курсҳо'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportExcel}
            disabled={exportingType !== null || !canExport}
            className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F172A] hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100 disabled:opacity-50 whitespace-nowrap"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <span>{exportingType === 'excel' ? 'Содирот...' : 'Содирот ба Excel'}</span>
          </button>

          <button
            type="button"
            onClick={handleExportPdf}
            disabled={exportingType !== null || !canExport}
            className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#0943FF] hover:bg-[#0132AB] text-white text-xs font-semibold disabled:opacity-50 whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            <span>{exportingType === 'pdf' ? 'Тайёркунии PDF...' : 'Содирот ба PDF'}</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`p-4 rounded-xl border text-sm flex items-start gap-3 ${
            feedback.type === 'success'
              ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200'
              : 'border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-red-900 dark:text-red-200'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-5 h-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
          ) : (
            <AlertCircle className="w-5 h-5 shrink-0 text-red-600 dark:text-red-400" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Report Type Segmented Switch (Admin & Teacher) */}
      {role !== 'student' && (
        <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800/70 w-fit max-w-full">
          {reportTabs.map((t) => {
            const active = reportType === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setReportType(t.id);
                  setFeedback(null);
                }}
                className={`min-h-[38px] inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-white dark:bg-[#0F172A] text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {t.icon}
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* ==================================================================== */}
      {/* 1. STUDENT REPORT                                                    */}
      {/* ==================================================================== */}
      {reportType === 'student' && (
        <div className="space-y-6">
          {role !== 'student' && (
            <div className="max-w-md space-y-1">
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400">
                Донишҷӯро интихоб кунед
              </label>
              <select
                value={targetStudent?.id ?? ''}
                onChange={(e) => setSelectedStudentId(e.target.value)}
                className="w-full min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] text-sm text-slate-900 dark:text-slate-100"
              >
                {students.length === 0 ? (
                  <option value="">Донишҷӯ ёфт нашуд</option>
                ) : (
                  students.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.fullName} · {st.groupName} ({st.course})
                    </option>
                  ))
                )}
              </select>
            </div>
          )}

          {!targetStudent ? (
            <div className="p-10 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] text-center text-sm text-slate-500">
              Маълумоти донишҷӯ ёфт нашуд.
            </div>
          ) : (
            <>
              {/* Student Profile Summary + 4 KPIs */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] space-y-1">
                  <div className="text-xs text-slate-500 dark:text-slate-400">Донишҷӯ ва курс</div>
                  <div className="text-base font-bold text-slate-900 dark:text-white truncate">
                    {targetStudent.fullName}
                  </div>
                  <div className="text-xs text-[#0943FF] dark:text-[#60A5FA] truncate">
                    {targetStudent.groupName} · {targetStudent.course}
                  </div>
                </div>

                <div className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] space-y-1">
                  <div className="text-xs text-slate-500 dark:text-slate-400">Баҳои миёна</div>
                  <div className="text-2xl sm:text-3xl font-bold font-mono-tabular text-[#0943FF] dark:text-[#60A5FA]">
                    {studentAvgGrade !== null ? `${studentAvgGrade}` : '—'}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
                    Аз 100 хол ({studentGradeList.length} баҳо)
                  </div>
                </div>

                <div className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] space-y-1">
                  <div className="text-xs text-slate-500 dark:text-slate-400">Фоизи давомот</div>
                  <div className="text-2xl sm:text-3xl font-bold font-mono-tabular text-emerald-700 dark:text-emerald-400">
                    {studentAttendancePct}%
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
                    {studentAttList.length} дарси қайдшуда
                  </div>
                </div>

                <div className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] space-y-1">
                  <div className="text-xs text-slate-500 dark:text-slate-400">Тестҳо</div>
                  <div className="text-2xl sm:text-3xl font-bold font-mono-tabular text-slate-900 dark:text-white">
                    {studentTestRows.length}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Тестҳои супоридашуда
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
                    Тағйирёбии баҳоҳои {targetStudent.fullName} аз рӯи санаи дарсҳо
                  </p>
                </div>
                <ProgressLineChart grades={studentGradeList} />
              </div>

              {/* Test Results Table */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden">
                <div className="p-5 border-b border-slate-100 dark:border-slate-800">
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">
                    Рӯйхати натиҷаҳои тестҳо
                  </h2>
                </div>
                {studentTestRows.length === 0 ? (
                  <div className="p-8 text-center text-sm text-slate-500">
                    Донишҷӯ ҳанӯз тесте насупоридааст.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-900/40">
                          <th className="py-3 px-4 font-medium">Тест</th>
                          <th className="py-3 px-4 font-medium">Курс</th>
                          <th className="py-3 px-4 text-right font-medium">Хол</th>
                          <th className="py-3 px-4 text-right font-medium">Фоиз</th>
                          <th className="py-3 px-4 text-right font-medium">Вақти сарфшуда</th>
                          <th className="py-3 px-4 font-medium">Ҳолат</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {studentTestRows.map((row, idx) => (
                          <tr key={`${row.testTitle}_${idx}`}>
                            <td className="py-3.5 px-4 font-medium text-slate-900 dark:text-white">
                              {row.testTitle}
                            </td>
                            <td className="py-3.5 px-4 text-xs text-slate-600 dark:text-slate-400">
                              {row.course}
                            </td>
                            <td className="py-3.5 px-4 text-right font-mono-tabular text-slate-800 dark:text-slate-200">
                              {row.scoreLabel}
                            </td>
                            <td className="py-3.5 px-4 text-right font-mono-tabular font-bold text-[#0943FF] dark:text-[#60A5FA]">
                              {row.percentage}%
                            </td>
                            <td className="py-3.5 px-4 text-right font-mono-tabular text-slate-600 dark:text-slate-300">
                              {row.timeSpentLabel}
                            </td>
                            <td className="py-3.5 px-4 text-xs text-slate-600 dark:text-slate-300">
                              {row.statusLabel}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* ==================================================================== */}
      {/* 2. GROUP REPORT (SORTABLE & FILTERABLE BY MONTH)                     */}
      {/* ==================================================================== */}
      {reportType === 'group' && role !== 'student' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <div className="md:col-span-5 space-y-1">
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400">
                Гурӯҳ
              </label>
              <select
                value={selectedGroup?.id ?? ''}
                onChange={(e) => setSelectedGroupId(e.target.value)}
                className="w-full min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] text-sm text-slate-900 dark:text-slate-100"
              >
                {groups.length === 0 ? (
                  <option value="">Гурӯҳ ёфт нашуд</option>
                ) : (
                  groups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name} ({g.course})
                    </option>
                  ))
                )}
              </select>
            </div>

            <div className="md:col-span-4 space-y-1">
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400">
                Филтри давра
              </label>
              <div className="flex items-center gap-1 p-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] min-h-[44px]">
                <button
                  type="button"
                  onClick={() => setGroupMonthMode('all')}
                  className={`flex-1 min-h-[34px] px-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                    groupMonthMode === 'all'
                      ? 'bg-[#0943FF] text-white'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Ҳамаи моҳҳо
                </button>
                <button
                  type="button"
                  onClick={() => setGroupMonthMode('month')}
                  className={`flex-1 min-h-[34px] px-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                    groupMonthMode === 'month'
                      ? 'bg-[#0943FF] text-white'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Аз рӯи моҳ
                </button>
              </div>
            </div>

            <div className="md:col-span-3 space-y-1">
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400">
                Моҳ
              </label>
              <input
                type="month"
                disabled={groupMonthMode === 'all'}
                value={groupMonth}
                onChange={(e) => setGroupMonth(e.target.value)}
                className="w-full min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] disabled:opacity-50 text-sm font-mono-tabular text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden">
            {groupReportRows.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">
                Дар ин гурӯҳ донишҷӯ ёфт нашуд.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-900/40">
                      <th className="py-3 px-4 font-medium">
                        <button
                          type="button"
                          onClick={() => toggleGroupSort('fullName')}
                          className="inline-flex items-center gap-1.5 font-medium hover:text-slate-900 dark:hover:text-white"
                        >
                          <span>Донишҷӯ</span>
                          <ArrowUpDown className="w-3.5 h-3.5" />
                        </button>
                      </th>
                      <th className="py-3 px-4 text-right font-medium">Дарсҳо</th>
                      <th className="py-3 px-4 text-right font-medium">
                        <button
                          type="button"
                          onClick={() => toggleGroupSort('averageGrade')}
                          className="inline-flex items-center gap-1.5 font-medium hover:text-slate-900 dark:hover:text-white ml-auto"
                        >
                          <span>Баҳои миёна</span>
                          <ArrowUpDown className="w-3.5 h-3.5" />
                        </button>
                      </th>
                      <th className="py-3 px-4 text-right font-medium">
                        <button
                          type="button"
                          onClick={() => toggleGroupSort('attendancePct')}
                          className="inline-flex items-center gap-1.5 font-medium hover:text-slate-900 dark:hover:text-white ml-auto"
                        >
                          <span>Давомот (%)</span>
                          <ArrowUpDown className="w-3.5 h-3.5" />
                        </button>
                      </th>
                      <th className="py-3 px-4 text-right font-medium">
                        <button
                          type="button"
                          onClick={() => toggleGroupSort('lastTestPct')}
                          className="inline-flex items-center gap-1.5 font-medium hover:text-slate-900 dark:hover:text-white ml-auto"
                        >
                          <span>Тести охирин</span>
                          <ArrowUpDown className="w-3.5 h-3.5" />
                        </button>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {groupReportRows.map((row) => (
                      <tr key={row.studentId} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                        <td className="py-3.5 px-4 font-medium text-slate-900 dark:text-white">
                          {row.fullName}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono-tabular text-slate-600 dark:text-slate-300">
                          {row.lessonsCount}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono-tabular font-semibold text-slate-900 dark:text-white">
                          {row.averageGrade !== null ? `${row.averageGrade}/100` : '—'}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono-tabular font-bold text-emerald-700 dark:text-emerald-400">
                          {row.attendancePct}%
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono-tabular text-[#0943FF] dark:text-[#60A5FA] font-semibold">
                          {row.lastTestScoreLabel}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* 3. TEST REPORT (SCORE, %, TIME SPENT, WRONG QUESTIONS)               */}
      {/* ==================================================================== */}
      {reportType === 'test' && role !== 'student' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
            <div className="md:col-span-7 space-y-1">
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400">
                Тестро интихоб кунед
              </label>
              <select
                value={selectedTest?.id ?? ''}
                onChange={(e) => setSelectedTestId(e.target.value)}
                className="w-full min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] text-sm text-slate-900 dark:text-slate-100"
              >
                {activeTests.length === 0 ? (
                  <option value="">Тест ёфт нашуд</option>
                ) : (
                  activeTests.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title} ({t.course})
                    </option>
                  ))
                )}
              </select>
            </div>

            {selectedTest && (
              <div className="md:col-span-5 flex items-center justify-between gap-4 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] min-h-[44px] text-xs">
                <span className="text-slate-500 dark:text-slate-400">
                  Супоридашуда: <strong className="font-mono-tabular text-slate-900 dark:text-white">{testReportRows.length}</strong>
                </span>
                <span className="text-slate-500 dark:text-slate-400">
                  Натиҷаи миёна: <strong className="font-mono-tabular text-[#0943FF] dark:text-[#60A5FA]">{testAveragePct}%</strong>
                </span>
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden">
            {testReportRows.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">
                Барои ин тест ҳанӯз супориш сабт нашудааст.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-900/40">
                      <th className="py-3 px-4 font-medium">Донишҷӯ</th>
                      <th className="py-3 px-4 text-right font-medium">Хол</th>
                      <th className="py-3 px-4 text-right font-medium">Фоиз</th>
                      <th className="py-3 px-4 text-right font-medium">Вақти сарфшуда</th>
                      <th className="py-3 px-4 font-medium">Ҳолат</th>
                      <th className="py-3 px-4 text-right font-medium">Хатоҳо</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {testReportRows.map((row) => (
                      <tr key={row.studentId}>
                        <td className="py-3.5 px-4 font-medium text-slate-900 dark:text-white">
                          {row.studentName}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono-tabular text-slate-800 dark:text-slate-200">
                          {row.scoreLabel}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono-tabular font-bold text-[#0943FF] dark:text-[#60A5FA]">
                          {row.percentage}%
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono-tabular text-slate-600 dark:text-slate-300">
                          {row.timeSpentLabel}
                        </td>
                        <td className="py-3.5 px-4 text-xs text-slate-600 dark:text-slate-300">
                          {row.statusLabel}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono-tabular font-semibold text-red-600 dark:text-red-400">
                          {row.wrongQuestions.length}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Wrong Questions with Correct Answers per Student */}
          {testReportRows.some((r) => r.wrongQuestions.length > 0) && (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-6 space-y-5">
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-[#0943FF] dark:text-[#60A5FA]" />
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Саволҳои нодуруст ва ҷавобҳои дуруст
                </h2>
              </div>

              <div className="space-y-5">
                {testReportRows
                  .filter((r) => r.wrongQuestions.length > 0)
                  .map((row) => (
                    <div
                      key={row.studentId}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-sm text-slate-900 dark:text-white">
                          {row.studentName}
                        </span>
                        <span className="text-xs font-mono-tabular text-red-600 dark:text-red-400 font-semibold">
                          {row.wrongQuestions.length} саволи нодуруст
                        </span>
                      </div>

                      <div className="divide-y divide-slate-100 dark:divide-slate-800">
                        {row.wrongQuestions.map((w) => (
                          <div key={w.questionIndex} className="py-2.5 space-y-1 text-xs">
                            <div className="font-medium text-slate-800 dark:text-slate-200 flex items-start gap-2">
                              <XCircle className="w-3.5 h-3.5 text-red-500 shrink-0 mt-0.5" />
                              <span>
                                {w.questionIndex}. {w.prompt}
                              </span>
                            </div>
                            <div className="pl-5 text-slate-600 dark:text-slate-400">
                              Ҷавоби донишҷӯ: <span className="text-red-700 dark:text-red-400 font-medium">{w.studentAnswer}</span>
                            </div>
                            <div className="pl-5 text-emerald-700 dark:text-emerald-400">
                              Ҷавоби дуруст: <span className="font-semibold">{w.correctAnswer}</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ==================================================================== */}
      {/* 4. COURSE COMPARISON REPORT (ADMIN ONLY)                             */}
      {/* ==================================================================== */}
      {reportType === 'course' && role === 'admin' && (
        <div className="space-y-6">
          <div className="max-w-xs space-y-1">
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400">
              Курсро интихоб кунед
            </label>
            <select
              value={selectedCourseFilter}
              onChange={(e) => setSelectedCourseFilter(e.target.value)}
              className="w-full min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] text-sm text-slate-900 dark:text-slate-100"
            >
              <option value="all">Ҳамаи курсҳо</option>
              {coursesList.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-6 space-y-4">
            <div className="flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-[#0943FF] dark:text-[#60A5FA]" />
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Муқоисаи гурӯҳҳо аз рӯи баҳо ва давомот
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Диаграммаи муқоисавии гурӯҳҳои фаъол дар марказ
                </p>
              </div>
            </div>
            <CourseComparisonChart rows={courseComparisonRows} />
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden">
            {courseComparisonRows.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">
                Гурӯҳҳо ёфт нашуданд.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-900/40">
                      <th className="py-3 px-4 font-medium">Гурӯҳ</th>
                      <th className="py-3 px-4 font-medium">Курс</th>
                      <th className="py-3 px-4 font-medium">Омӯзгор</th>
                      <th className="py-3 px-4 text-right font-medium">Донишҷӯён</th>
                      <th className="py-3 px-4 text-right font-medium">Баҳои миёна</th>
                      <th className="py-3 px-4 text-right font-medium">Давомот (%)</th>
                      <th className="py-3 px-4 text-right font-medium">Миёнаи тест</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {courseComparisonRows.map((row) => (
                      <tr key={row.groupId}>
                        <td className="py-3.5 px-4 font-medium text-slate-900 dark:text-white">
                          {row.groupName}
                        </td>
                        <td className="py-3.5 px-4 text-xs text-[#0943FF] dark:text-[#60A5FA] font-semibold">
                          {row.course}
                        </td>
                        <td className="py-3.5 px-4 text-xs text-slate-600 dark:text-slate-400">
                          {row.teacherName}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono-tabular text-slate-700 dark:text-slate-300">
                          {row.studentCount}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono-tabular font-semibold text-slate-900 dark:text-white">
                          {row.averageGrade !== null ? `${row.averageGrade}/100` : '—'}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono-tabular font-bold text-emerald-700 dark:text-emerald-400">
                          {row.attendancePct}%
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono-tabular font-semibold text-[#0943FF] dark:text-[#60A5FA]">
                          {row.averageTestPct !== null ? `${row.averageTestPct}%` : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
