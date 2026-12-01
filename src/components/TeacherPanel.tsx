import React, { useEffect, useMemo, useState } from 'react';
import {
  collection,
  doc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  Layers,
  BookOpenCheck,
  FileText,
  Save,
  Plus,
  CheckCircle2,
  AlertCircle,
  X,
  Calendar,
  BarChart3,
  Send,
  EyeOff,
  Trash2,
} from 'lucide-react';
import {
  buildFirestoreErrorInfo,
  db,
  OperationType,
  handleFirestoreError,
} from '../firebase';
import {
  AnswerKeyItem,
  ATTENDANCE_LABELS_TG,
  AttendanceRecord,
  AttendanceStatus,
  BLUEPRINT_LIMITS,
  Center,
  GradeRecord,
  Group,
  Student,
  TestQuestion,
  TestStatus,
  TestSubmission,
  UserAccount,
  WeeklyTest,
} from '../types';
import { ReportsWorkspace } from './ReportsWorkspace';
import { HamkorLogo } from './HamkorLogo';

function toTimestampMillis(ts: unknown): number {
  if (!ts) return 0;
  if (typeof ts === 'object' && ts !== null && 'toMillis' in ts && typeof (ts as { toMillis: unknown }).toMillis === 'function') {
    return (ts as { toMillis: () => number }).toMillis();
  }
  if (typeof ts === 'object' && ts !== null && 'seconds' in ts && typeof (ts as { seconds: unknown }).seconds === 'number') {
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

interface DraftQuestionInput {
  id: string;
  type: 'mcq' | 'written';
  prompt: string;
  options: [string, string, string, string];
  correctIndex: number;
  sampleAnswer: string;
  points: number;
}

const createEmptyQuestion = (index: number): DraftQuestionInput => ({
  id: `q_${Date.now()}_${index}`,
  type: 'mcq',
  prompt: '',
  options: ['', '', '', ''],
  correctIndex: 0,
  sampleAnswer: '',
  points: 20,
});

type TeacherTab = 'journal' | 'groups' | 'tests' | 'reports';

interface TeacherPanelProps {
  currentUser: UserAccount;
  center: Center;
}

interface DraftJournalRow {
  status: AttendanceStatus;
  score: string;
  comment: string;
}

export function TeacherPanel({ currentUser, center }: TeacherPanelProps) {
  const [activeTab, setActiveTab] = useState<TeacherTab>('journal');
  const [groups, setGroups] = useState<Group[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [tests, setTests] = useState<WeeklyTest[]>([]);
  const [submissions, setSubmissions] = useState<TestSubmission[]>([]);
  const [recentDates, setRecentDates] = useState<string[]>([]);

  const [selectedGroupId, setSelectedGroupId] = useState('');
  const [journalDate, setJournalDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [journalDraft, setJournalDraft] = useState<Record<string, DraftJournalRow>>({});
  const [existingAttendanceIds, setExistingAttendanceIds] = useState<Set<string>>(new Set());
  const [existingGradeIds, setExistingGradeIds] = useState<Set<string>>(new Set());
  const [loadingJournal, setLoadingJournal] = useState(false);
  const [savingJournal, setSavingJournal] = useState(false);

  // Create test modal
  const [testModalOpen, setTestModalOpen] = useState(false);
  const [testTitle, setTestTitle] = useState('');
  const [testDescription, setTestDescription] = useState('');
  const [testGroupId, setTestGroupId] = useState('');
  const [testCourse, setTestCourse] = useState('');
  const [testDuration, setTestDuration] = useState(15);
  const [testDueDate, setTestDueDate] = useState('');
  const [draftQuestions, setDraftQuestions] = useState<DraftQuestionInput[]>([
    createEmptyQuestion(1),
  ]);
  const [savingTest, setSavingTest] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [togglingTestId, setTogglingTestId] = useState<string | null>(null);

  // Manual grading modal
  const [gradingSub, setGradingSub] = useState<TestSubmission | null>(null);
  const [manualPoints, setManualPoints] = useState<Record<string, string>>({});

  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    const unsubGroups = onSnapshot(
      query(
        collection(db, 'groups'),
        where('centerId', '==', center.id),
        where('teacherUid', '==', currentUser.uid)
      ),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as Group);
        list.sort((a, b) => a.name.localeCompare(b.name));
        setGroups(list);
      },
      (err) => {
        console.error('Firestore Error:', JSON.stringify(buildFirestoreErrorInfo(err, OperationType.LIST, 'groups')));
        setFeedback({ type: 'error', text: 'Боркунии рӯйхати гурӯҳҳо муяссар нашуд.' });
      }
    );

    const unsubStudents = onSnapshot(
      query(
        collection(db, 'students'),
        where('centerId', '==', center.id),
        where('teacherUid', '==', currentUser.uid)
      ),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as Student);
        list.sort((a, b) => a.fullName.localeCompare(b.fullName));
        setStudents(list);
      },
      (err) => {
        console.error('Firestore Error:', JSON.stringify(buildFirestoreErrorInfo(err, OperationType.LIST, 'students')));
      }
    );

    const unsubTests = onSnapshot(
      query(
        collection(db, 'tests'),
        where('centerId', '==', center.id),
        where('teacherUid', '==', currentUser.uid)
      ),
      (snap) => {
        setTests(snap.docs.map((d) => d.data() as WeeklyTest));
      },
      (err) => {
        console.error('Firestore Error:', JSON.stringify(buildFirestoreErrorInfo(err, OperationType.LIST, 'tests')));
        setFeedback({ type: 'error', text: 'Боркунии тестҳо имконнопазир шуд.' });
      }
    );

    const unsubSubs = onSnapshot(
      query(
        collection(db, 'test_submissions'),
        where('centerId', '==', center.id),
        where('teacherUid', '==', currentUser.uid)
      ),
      (snap) => {
        setSubmissions(snap.docs.map((d) => d.data() as TestSubmission));
      },
      (err) => {
        console.error('Firestore Error:', JSON.stringify(buildFirestoreErrorInfo(err, OperationType.LIST, 'test_submissions')));
      }
    );

    return () => {
      unsubGroups();
      unsubStudents();
      unsubTests();
      unsubSubs();
    };
  }, [center.id, currentUser.uid]);

  useEffect(() => {
    if (groups.length === 0) return;
    if (!selectedGroupId || !groups.some((g) => g.id === selectedGroupId)) {
      setSelectedGroupId(groups[0].id);
    }
    if (!testGroupId || (testGroupId !== 'all' && !groups.some((g) => g.id === testGroupId))) {
      setTestGroupId(groups[0].id);
      setTestCourse((prev) => prev || groups[0].course);
    }
  }, [groups, selectedGroupId, testGroupId]);

  const teacherCourses = useMemo(() => {
    const set = new Set<string>(groups.map((g) => g.course).filter(Boolean));
    if (set.size === 0 && center.courses?.length) {
      center.courses.forEach((c) => set.add(c));
    }
    return Array.from(set);
  }, [groups, center.courses]);

  const sortedTests = useMemo(() => {
    return [...tests].sort(
      (a, b) => toTimestampMillis(b.createdAt) - toTimestampMillis(a.createdAt)
    );
  }, [tests]);

  const groupStudents = useMemo(
    () => students.filter((s) => s.groupId === selectedGroupId),
    [students, selectedGroupId]
  );

  // Load recent lesson dates for the selected group
  useEffect(() => {
    if (!selectedGroupId) {
      setRecentDates([]);
      return;
    }
    const unsubRecent = onSnapshot(
      query(
        collection(db, 'attendance'),
        where('centerId', '==', center.id),
        where('teacherId', '==', currentUser.uid),
        where('groupId', '==', selectedGroupId)
      ),
      (snap) => {
        const uniqueDates = Array.from(
          new Set(snap.docs.map((d) => (d.data() as AttendanceRecord).date))
        ).sort((a, b) => b.localeCompare(a));
        setRecentDates(uniqueDates.slice(0, 7));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'attendance')
    );
    return () => unsubRecent();
  }, [center.id, currentUser.uid, selectedGroupId]);

  // Load attendance + grades for selected group & date
  useEffect(() => {
    if (!selectedGroupId || !journalDate) return;
    let active = true;

    const loadDateJournal = async () => {
      setLoadingJournal(true);
      try {
        const [attSnap, gradeSnap] = await Promise.all([
          getDocs(
            query(
              collection(db, 'attendance'),
              where('centerId', '==', center.id),
              where('teacherId', '==', currentUser.uid),
              where('groupId', '==', selectedGroupId),
              where('date', '==', journalDate)
            )
          ),
          getDocs(
            query(
              collection(db, 'grades'),
              where('centerId', '==', center.id),
              where('teacherId', '==', currentUser.uid),
              where('groupId', '==', selectedGroupId),
              where('date', '==', journalDate)
            )
          ),
        ]);

        if (!active) return;

        const attMap: Record<string, AttendanceRecord> = {};
        const attIds = new Set<string>();
        attSnap.docs.forEach((d) => {
          const rec = d.data() as AttendanceRecord;
          attMap[rec.studentId] = rec;
          attIds.add(rec.id);
        });

        const grMap: Record<string, GradeRecord> = {};
        const grIds = new Set<string>();
        gradeSnap.docs.forEach((d) => {
          const rec = d.data() as GradeRecord;
          grMap[rec.studentId] = rec;
          grIds.add(rec.id);
        });

        const nextDraft: Record<string, DraftJournalRow> = {};
        for (const st of groupStudents) {
          const att = attMap[st.id];
          const gr = grMap[st.id];
          nextDraft[st.id] = {
            status: att ? att.status : 'present',
            score: gr ? String(gr.score) : '',
            comment: gr ? gr.comment : '',
          };
        }

        setExistingAttendanceIds(attIds);
        setExistingGradeIds(grIds);
        setJournalDraft(nextDraft);
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, 'attendance_grades');
      } finally {
        if (active) setLoadingJournal(false);
      }
    };

    loadDateJournal();
    return () => {
      active = false;
    };
  }, [center.id, currentUser.uid, selectedGroupId, journalDate, groupStudents]);

  const handleSaveAllJournal = async () => {
    if (!selectedGroupId || !journalDate || groupStudents.length === 0) return;
    setFeedback(null);

    // Validate 0-100 grades first
    for (const st of groupStudents) {
      const row = journalDraft[st.id];
      if (row && row.score.trim() !== '') {
        const val = Number(row.score);
        if (Number.isNaN(val) || val < 0 || val > 100) {
          setFeedback({
            type: 'error',
            text: `Баҳои донишҷӯ «${st.fullName}» бояд аз 0 то 100 бошад.`,
          });
          return;
        }
      }
    }

    setSavingJournal(true);
    try {
      const batch = writeBatch(db);
      const nextAttIds = new Set(existingAttendanceIds);
      const nextGradeIds = new Set(existingGradeIds);

      for (const st of groupStudents) {
        const row = journalDraft[st.id] ?? {
          status: 'present' as AttendanceStatus,
          score: '',
          comment: '',
        };
        const docId = `${selectedGroupId}_${st.id}_${journalDate}`;
        const attRef = doc(db, 'attendance', docId);

        if (existingAttendanceIds.has(docId)) {
          batch.update(attRef, {
            status: row.status,
            studentName: st.fullName,
            teacherId: currentUser.uid,
            updatedAt: serverTimestamp(),
          });
        } else {
          batch.set(attRef, {
            id: docId,
            centerId: center.id,
            groupId: selectedGroupId,
            studentId: st.id,
            studentUid: st.uid,
            studentName: st.fullName,
            date: journalDate,
            status: row.status,
            teacherId: currentUser.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          nextAttIds.add(docId);
        }

        const gradeRef = doc(db, 'grades', docId);
        if (row.score.trim() !== '') {
          const parsedScore = Math.round(Number(row.score));
          const cleanComment = row.comment.trim().slice(0, BLUEPRINT_LIMITS.NOTE_MAX);
          if (existingGradeIds.has(docId)) {
            batch.update(gradeRef, {
              score: parsedScore,
              comment: cleanComment,
              studentName: st.fullName,
              teacherId: currentUser.uid,
              updatedAt: serverTimestamp(),
            });
          } else {
            batch.set(gradeRef, {
              id: docId,
              centerId: center.id,
              groupId: selectedGroupId,
              studentId: st.id,
              studentUid: st.uid,
              studentName: st.fullName,
              date: journalDate,
              score: parsedScore,
              comment: cleanComment,
              teacherId: currentUser.uid,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            nextGradeIds.add(docId);
          }
        } else if (existingGradeIds.has(docId)) {
          batch.delete(gradeRef);
          nextGradeIds.delete(docId);
        }
      }

      await batch.commit();
      setExistingAttendanceIds(nextAttIds);
      setExistingGradeIds(nextGradeIds);
      setFeedback({
        type: 'success',
        text: `Журнали санаи ${journalDate} барои ${groupStudents.length} донишҷӯ бо муваффақият сабт карда шуд.`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'attendance_grades_batch');
    } finally {
      setSavingJournal(false);
    }
  };

  const openCreateTestModal = () => {
    const defaultGrp = groups.find((g) => g.id === selectedGroupId) ?? groups[0];
    setTestTitle('');
    setTestDescription('');
    setTestGroupId(defaultGrp?.id || '');
    setTestCourse(defaultGrp?.course || teacherCourses[0] || '');
    setTestDuration(15);
    setTestDueDate('');
    setDraftQuestions([createEmptyQuestion(1)]);
    setModalError(null);
    setTestModalOpen(true);
  };

  const handleSaveOrPublishTest = async (publishNow: boolean) => {
    setModalError(null);
    const isAllGroups = testGroupId === 'all';
    const grp = isAllGroups ? null : groups.find((g) => g.id === testGroupId);
    const resolvedCourse = (isAllGroups ? testCourse : grp?.course ?? '').trim();
    const trimmedTitle = testTitle.trim().slice(0, BLUEPRINT_LIMITS.TITLE_MAX);
    const durationNum = Math.round(Number(testDuration));

    if ((!isAllGroups && !grp) || !resolvedCourse || trimmedTitle.length < 2) {
      setModalError('Лутфан номи тест (ҳадди ақал 2 аломат), гурӯҳ ва курсро пур кунед.');
      return;
    }
    if (Number.isNaN(durationNum) || durationNum < 1 || durationNum > 180) {
      setModalError('Вақти тест бояд аз 1 то 180 дақиқа бошад.');
      return;
    }
    if (draftQuestions.length === 0 || draftQuestions.length > BLUEPRINT_LIMITS.QUESTIONS_MAX) {
      setModalError(`Тест бояд аз 1 то ${BLUEPRINT_LIMITS.QUESTIONS_MAX} савол дошта бошад.`);
      return;
    }

    for (let i = 0; i < draftQuestions.length; i++) {
      const dq = draftQuestions[i];
      if (!dq.prompt.trim()) {
        setModalError(`Матни саволи ${i + 1}-ро ворид кунед.`);
        return;
      }
      if (dq.type === 'mcq' && dq.options.some((opt) => !opt.trim())) {
        setModalError(`Ҳамаи 4 варианти саволи ${i + 1}-ро пур кунед.`);
        return;
      }
      if (Number(dq.points) < 1) {
        setModalError(`Холи саволи ${i + 1} бояд на камтар аз 1 бошад.`);
        return;
      }
    }

    setSavingTest(true);
    setFeedback(null);
    try {
      const testId = `test_${Date.now()}`;
      const status: TestStatus = publishNow ? 'published' : 'draft';
      const questions: TestQuestion[] = draftQuestions.map((dq, idx) => ({
        id: `q_${idx + 1}`,
        type: dq.type,
        prompt: dq.prompt.trim(),
        ...(dq.type === 'mcq' ? { options: dq.options.map((o) => o.trim()) } : {}),
        points: Math.max(1, Math.round(Number(dq.points) || 20)),
      }));
      const answers: AnswerKeyItem[] = draftQuestions.map((dq, idx) => ({
        questionId: `q_${idx + 1}`,
        type: dq.type,
        ...(dq.type === 'mcq'
          ? { correctIndex: dq.correctIndex }
          : { sampleAnswer: dq.sampleAnswer.trim() }),
      }));

      const cleanDesc =
        testDescription.trim().slice(0, BLUEPRINT_LIMITS.DESCRIPTION_MAX) ||
        (isAllGroups
          ? `Тести ҳафтаина барои ҳамаи гурӯҳҳои курси ${resolvedCourse}`
          : `Тести ҳафтаина барои гурӯҳи ${grp?.name ?? ''}`);

      const batch = writeBatch(db);
      batch.set(doc(db, 'tests', testId), {
        id: testId,
        centerId: center.id,
        course: resolvedCourse,
        groupId: isAllGroups ? 'all' : grp!.id,
        title: trimmedTitle,
        description: cleanDesc,
        durationMinutes: durationNum,
        teacherUid: currentUser.uid,
        teacherName: currentUser.fullName,
        isPublished: publishNow,
        status,
        publishedAt: publishNow ? serverTimestamp() : null,
        ...(testDueDate ? { dueDate: testDueDate } : {}),
        questions,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'test_answer_keys', testId), {
        testId,
        centerId: center.id,
        teacherUid: currentUser.uid,
        answers,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      setTestModalOpen(false);
      setTestTitle('');
      setTestDescription('');
      setTestDueDate('');
      setDraftQuestions([createEmptyQuestion(1)]);
      const targetMsg = isAllGroups
        ? `ҳамаи гурӯҳҳои курси «${resolvedCourse}»`
        : `гурӯҳи «${grp?.name ?? ''}»`;
      setFeedback({
        type: 'success',
        text: publishNow
          ? `Тести «${trimmedTitle}» бо муваффақият нашр шуд ва барои донишҷӯёни ${targetMsg} дастрас гардид.`
          : `Тести «${trimmedTitle}» ҳамчун сиёҳнавис сабт шуд. Он то нашр кардан ба донишҷӯён намоён намешавад.`,
      });
    } catch (err) {
      const info = buildFirestoreErrorInfo(err, OperationType.CREATE, 'tests');
      console.error('Firestore Error:', JSON.stringify(info));
      setModalError('Сабти тест иҷро нашуд. Лутфан маълумот ва дастрасиро санҷед.');
      setFeedback({ type: 'error', text: 'Сабт ё нашри тест муваффақ нашуд.' });
    } finally {
      setSavingTest(false);
    }
  };

  const handleTogglePublishTest = async (test: WeeklyTest, publish: boolean) => {
    setTogglingTestId(test.id);
    setFeedback(null);
    try {
      const nextStatus: TestStatus = publish ? 'published' : 'unpublished';
      await updateDoc(doc(db, 'tests', test.id), {
        isPublished: publish,
        status: nextStatus,
        ...(publish ? { publishedAt: serverTimestamp() } : {}),
        updatedAt: serverTimestamp(),
      });
      setFeedback({
        type: 'success',
        text: publish
          ? `Тести «${test.title}» нашр шуд ва барои донишҷӯён дастрас гардид.`
          : `Тести «${test.title}» аз нашр гирифта шуд.`,
      });
    } catch (err) {
      const info = buildFirestoreErrorInfo(err, OperationType.UPDATE, `tests/${test.id}`);
      console.error('Firestore Error:', JSON.stringify(info));
      setFeedback({
        type: 'error',
        text: 'Тағйир додани ҳолати нашри тест имконнопазир шуд.',
      });
    } finally {
      setTogglingTestId(null);
    }
  };

  const handleSaveManualGrades = async () => {
    if (!gradingSub) return;
    let manualTotal = 0;
    const updatedAnswers = gradingSub.answers.map((ans) => {
      if (ans.writtenText !== undefined) {
        const pts = Math.max(0, Number(manualPoints[ans.questionId] ?? ans.pointsAwarded ?? 0));
        manualTotal += pts;
        return { ...ans, pointsAwarded: pts, isCorrect: pts > 0 };
      }
      return ans;
    });

    const totalScore = gradingSub.autoScore + manualTotal;
    const percentage = Math.min(100, Math.round((totalScore / gradingSub.maxScore) * 100));

    try {
      await updateDoc(doc(db, 'test_submissions', gradingSub.id), {
        answers: updatedAnswers,
        manualScore: manualTotal,
        totalScore,
        percentage,
        status: 'graded',
        gradedAt: serverTimestamp(),
      });
      setGradingSub(null);
      setFeedback({ type: 'success', text: 'Баҳои саволҳои хаттӣ сабт карда шуд.' });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `test_submissions/${gradingSub.id}`);
    }
  };

  const navItems: { id: TeacherTab; label: string; icon: React.ReactNode }[] = [
    { id: 'journal', label: 'Журнали электронӣ', icon: <BookOpenCheck className="w-4 h-4" /> },
    { id: 'groups', label: 'Гурӯҳҳои ман', icon: <Layers className="w-4 h-4" /> },
    { id: 'tests', label: 'Тестҳои ҳафтаина', icon: <FileText className="w-4 h-4" /> },
    { id: 'reports', label: 'Ҳисоботҳо', icon: <BarChart3 className="w-4 h-4" /> },
  ];

  const isExistingDate = existingAttendanceIds.size > 0;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-8 py-6 pb-24 lg:pb-8 flex flex-col lg:flex-row gap-6">
      <aside className="hidden lg:flex lg:w-64 shrink-0 flex-col gap-2">
        <div className="p-4 rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#0F172A] space-y-2.5 mb-2">
          <div className="pb-2 border-b border-slate-100 dark:border-slate-800">
            <HamkorLogo variant="auto" className="h-5" alt="HAMKOR" />
          </div>
          <div className="space-y-0.5">
            <div className="text-xs text-slate-500 dark:text-slate-400">Утоқи омӯзгор</div>
            <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
              {currentUser.fullName}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {groups.length} гурӯҳ · {students.length} донишҷӯ
            </div>
          </div>
        </div>

        <nav className="space-y-1">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`w-full min-h-[44px] flex items-center gap-3 px-4 py-2.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap ${
                activeTab === item.id
                  ? 'bg-[#0943FF] text-white'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-[#EEF4FF] hover:text-[#0132AB] dark:hover:bg-slate-800/80 dark:hover:text-white'
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}
        </nav>
      </aside>

      <div className="flex-1 min-w-0 space-y-6">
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

        {/* TAB 1: ELECTRONIC JOURNAL */}
        {activeTab === 'journal' && (
          <div className="space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
                  Журнали электронӣ
                </h1>
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  Қайди давомот, баҳо (0–100) ва шарҳ барои санаи интихобшуда
                </p>
              </div>
              <button
                type="button"
                onClick={handleSaveAllJournal}
                disabled={savingJournal || loadingJournal || groupStudents.length === 0}
                className="min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#0943FF] hover:bg-[#0132AB] disabled:opacity-50 text-white text-sm font-semibold transition-colors whitespace-nowrap"
              >
                <Save className="w-4 h-4" />
                <span>{savingJournal ? 'Сабт шуда истодааст...' : 'Ҳамаро сабт кардан'}</span>
              </button>
            </div>

            {/* Group & Date Selectors */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <div className="sm:col-span-7 space-y-1">
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400">
                  Гурӯҳ
                </label>
                <select
                  value={selectedGroupId}
                  onChange={(e) => {
                    setSelectedGroupId(e.target.value);
                    setFeedback(null);
                  }}
                  className="w-full min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0943FF]"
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

              <div className="sm:col-span-5 space-y-1">
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400">
                  Санаи дарс
                </label>
                <div className="relative">
                  <Calendar className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="date"
                    value={journalDate}
                    onChange={(e) => {
                      setJournalDate(e.target.value);
                      setFeedback(null);
                    }}
                    className="w-full min-h-[44px] pl-10 pr-4 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] text-sm font-mono-tabular text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0943FF]"
                  />
                </div>
              </div>
            </div>

            {/* Quick Past Dates Switcher */}
            {recentDates.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="text-slate-500 dark:text-slate-400">Санаҳои сабтшуда:</span>
                {recentDates.map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => {
                      setJournalDate(d);
                      setFeedback(null);
                    }}
                    className={`min-h-[34px] px-2.5 py-1 rounded-lg font-mono-tabular border transition-colors ${
                      journalDate === d
                        ? 'bg-[#0943FF] border-[#0943FF] text-white font-semibold'
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F172A] text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {d}
                  </button>
                ))}
                <span className="ml-auto text-xs text-slate-500 dark:text-slate-400">
                  {isExistingDate ? 'Ҳолати таҳрири сабти мавҷуда' : 'Сабти дарси нав'}
                </span>
              </div>
            )}

            {/* Students Attendance & Grades Table / Mobile Cards */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden">
              {loadingJournal ? (
                <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
                  Боркунии журнали санаи {journalDate}...
                </div>
              ) : groupStudents.length === 0 ? (
                <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
                  Дар ин гурӯҳ донишҷӯ нест.
                </div>
              ) : (
                <>
                  {/* Desktop Table */}
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-900/40">
                          <th className="py-3 px-4 font-medium">Донишҷӯ</th>
                          <th className="py-3 px-4 font-medium">Давомот</th>
                          <th className="py-3 px-4 font-medium w-32">Баҳо (0–100)</th>
                          <th className="py-3 px-4 font-medium">Шарҳ (ихтиёрӣ)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {groupStudents.map((st) => {
                          const row = journalDraft[st.id] ?? {
                            status: 'present' as AttendanceStatus,
                            score: '',
                            comment: '',
                          };
                          return (
                            <tr key={st.id}>
                              <td className="py-3.5 px-4 font-medium text-slate-900 dark:text-white">
                                {st.fullName}
                              </td>
                              <td className="py-3.5 px-4">
                                <div className="inline-flex items-center gap-1.5">
                                  {(['present', 'late', 'absent'] as const).map((status) => (
                                    <button
                                      key={status}
                                      type="button"
                                      onClick={() =>
                                        setJournalDraft((prev) => ({
                                          ...prev,
                                          [st.id]: { ...row, status },
                                        }))
                                      }
                                      className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap ${
                                        row.status === status
                                          ? status === 'present'
                                            ? 'bg-emerald-600 border-emerald-600 text-white'
                                            : status === 'absent'
                                            ? 'bg-red-600 border-red-600 text-white'
                                            : 'bg-amber-600 border-amber-600 text-white'
                                          : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                                      }`}
                                    >
                                      {ATTENDANCE_LABELS_TG[status]}
                                    </button>
                                  ))}
                                </div>
                              </td>
                              <td className="py-3.5 px-4">
                                <input
                                  type="number"
                                  min={0}
                                  max={100}
                                  placeholder="0–100"
                                  value={row.score}
                                  onChange={(e) =>
                                    setJournalDraft((prev) => ({
                                      ...prev,
                                      [st.id]: { ...row, score: e.target.value },
                                    }))
                                  }
                                  className="w-24 min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm font-mono-tabular text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0943FF]"
                                />
                              </td>
                              <td className="py-3.5 px-4">
                                <input
                                  type="text"
                                  maxLength={BLUEPRINT_LIMITS.NOTE_MAX}
                                  placeholder="Шарҳи омӯзгор..."
                                  value={row.comment}
                                  onChange={(e) =>
                                    setJournalDraft((prev) => ({
                                      ...prev,
                                      [st.id]: { ...row, comment: e.target.value },
                                    }))
                                  }
                                  className="w-full min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0943FF]"
                                />
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Mobile Card List */}
                  <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
                    {groupStudents.map((st) => {
                      const row = journalDraft[st.id] ?? {
                        status: 'present' as AttendanceStatus,
                        score: '',
                        comment: '',
                      };
                      return (
                        <div key={st.id} className="p-4 space-y-3">
                          <div className="font-semibold text-sm text-slate-900 dark:text-white">
                            {st.fullName}
                          </div>
                          <div className="grid grid-cols-3 gap-2">
                            {(['present', 'late', 'absent'] as const).map((status) => (
                              <button
                                key={status}
                                type="button"
                                onClick={() =>
                                  setJournalDraft((prev) => ({
                                    ...prev,
                                    [st.id]: { ...row, status },
                                  }))
                                }
                                className={`min-h-[42px] px-2 py-2 rounded-xl text-xs font-medium border transition-colors ${
                                  row.status === status
                                    ? status === 'present'
                                      ? 'bg-emerald-600 border-emerald-600 text-white'
                                      : status === 'absent'
                                      ? 'bg-red-600 border-red-600 text-white'
                                      : 'bg-amber-600 border-amber-600 text-white'
                                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                                }`}
                              >
                                {ATTENDANCE_LABELS_TG[status]}
                              </button>
                            ))}
                          </div>
                          <div className="flex gap-2">
                            <input
                              type="number"
                              min={0}
                              max={100}
                              placeholder="Баҳо (0–100)"
                              value={row.score}
                              onChange={(e) =>
                                setJournalDraft((prev) => ({
                                  ...prev,
                                  [st.id]: { ...row, score: e.target.value },
                                }))
                              }
                              className="w-28 min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm font-mono-tabular text-slate-900 dark:text-slate-100"
                            />
                            <input
                              type="text"
                              maxLength={BLUEPRINT_LIMITS.NOTE_MAX}
                              placeholder="Шарҳ (ихтиёрӣ)..."
                              value={row.comment}
                              onChange={(e) =>
                                setJournalDraft((prev) => ({
                                  ...prev,
                                  [st.id]: { ...row, comment: e.target.value },
                                }))
                              }
                              className="flex-1 min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100"
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: MY GROUPS */}
        {activeTab === 'groups' && (
          <div className="space-y-6">
            <div>
              <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
                Гурӯҳҳо ва донишҷӯёни ман
              </h1>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Шумо танҳо гурӯҳҳо ва донишҷӯёни худро мебинед
              </p>
            </div>

            {groups.length === 0 ? (
              <div className="p-10 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] text-center text-sm text-slate-500">
                Ҳанӯз ба шумо гурӯҳ вобаста карда нашудааст.
              </div>
            ) : (
              <div className="space-y-4">
                {groups.map((gr) => {
                  const list = students.filter((s) => s.groupId === gr.id);
                  return (
                    <div
                      key={gr.id}
                      className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-5 space-y-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h2 className="text-base font-bold text-slate-900 dark:text-white">
                            {gr.name}
                          </h2>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {gr.course} · {gr.schedule}
                          </p>
                        </div>
                        <span className="text-xs font-mono-tabular font-semibold text-[#0943FF] dark:text-[#60A5FA]">
                          {list.length} донишҷӯ
                        </span>
                      </div>

                      {list.length > 0 && (
                        <div className="divide-y divide-slate-100 dark:divide-slate-800 border-t border-slate-100 dark:border-slate-800">
                          {list.map((st) => (
                            <div
                              key={st.id}
                              className="py-2.5 flex items-center justify-between gap-4 text-sm"
                            >
                              <span className="font-medium text-slate-800 dark:text-slate-200">
                                {st.fullName}
                              </span>
                              <span className="text-xs font-mono-tabular text-slate-500 dark:text-slate-400">
                                {st.phone}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: WEEKLY TESTS */}
        {activeTab === 'tests' && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
                  Тестҳои ҳафтаина
                </h1>
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  Сохтани тестҳои интихобӣ ва хаттӣ, санҷиши натиҷаҳо
                </p>
              </div>
              <button
                type="button"
                onClick={openCreateTestModal}
                disabled={groups.length === 0}
                className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-[#0943FF] hover:bg-[#0132AB] disabled:opacity-50 text-white text-sm font-semibold whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>Эҷоди тести нав</span>
              </button>
            </div>

            {sortedTests.length === 0 ? (
              <div className="p-10 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] text-center text-sm text-slate-500 dark:text-slate-400">
                Ҳанӯз ягон тест эҷод карда нашудааст. Барои оғоз «Эҷоди тести нав»-ро пахш кунед.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {sortedTests.map((t) => {
                  const isPublished = t.isPublished && (!t.status || t.status === 'published');
                  const statusLabel = isPublished
                    ? 'Нашршуда'
                    : t.status === 'unpublished'
                    ? 'Пинҳон'
                    : 'Сиёҳнавис';
                  const statusBadgeClass = isPublished
                    ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-900'
                    : t.status === 'unpublished'
                    ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-900'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700';
                  const grpName =
                    t.groupId === 'all'
                      ? 'Ҳамаи гурӯҳҳои курс'
                      : groups.find((g) => g.id === t.groupId)?.name ?? t.groupId;
                  const pubDate = formatDateLabel(t.publishedAt ?? t.createdAt);

                  return (
                    <div
                      key={t.id}
                      className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-5 flex flex-col justify-between gap-4"
                    >
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-xs font-semibold text-[#0943FF] dark:text-[#60A5FA]">
                            {t.course} · {grpName}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold shrink-0 ${statusBadgeClass}`}
                          >
                            {statusLabel}
                          </span>
                        </div>
                        <h3 className="text-base font-bold text-slate-900 dark:text-white">
                          {t.title}
                        </h3>
                        {t.description && (
                          <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2">
                            {t.description}
                          </p>
                        )}
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
                          <span>{t.questions.length} савол · {t.durationMinutes} дақ</span>
                          {pubDate && <span>Сана: {pubDate}</span>}
                          {t.dueDate && <span>Мӯҳлат: {t.dueDate}</span>}
                        </div>
                      </div>

                      <div className="flex items-center justify-end pt-3 border-t border-slate-100 dark:border-slate-800">
                        {isPublished ? (
                          <button
                            type="button"
                            disabled={togglingTestId === t.id}
                            onClick={() => handleTogglePublishTest(t, false)}
                            className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
                          >
                            <EyeOff className="w-3.5 h-3.5" />
                            <span>{togglingTestId === t.id ? 'Навсозӣ...' : 'Аз нашр гирифтан'}</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={togglingTestId === t.id}
                            onClick={() => handleTogglePublishTest(t, true)}
                            className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#0943FF] hover:bg-[#0132AB] text-white text-xs font-semibold disabled:opacity-50"
                          >
                            <Send className="w-3.5 h-3.5" />
                            <span>{togglingTestId === t.id ? 'Нашр...' : 'Нашр кардан'}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {submissions.length > 0 && (
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-5 space-y-4">
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Супоришҳои донишҷӯён
                </h2>
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {submissions.map((sub) => (
                    <div
                      key={sub.id}
                      className="py-3 flex flex-wrap items-center justify-between gap-3 text-sm"
                    >
                      <div>
                        <div className="font-medium text-slate-900 dark:text-white">
                          {sub.studentName}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {sub.testTitle}
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="font-mono-tabular font-semibold text-slate-900 dark:text-white">
                          {sub.totalScore}/{sub.maxScore} ({sub.percentage}%)
                        </span>
                        {sub.status === 'pending_review' && (
                          <button
                            type="button"
                            onClick={() => setGradingSub(sub)}
                            className="px-3 py-1.5 rounded-lg bg-[#0943FF] hover:bg-[#0132AB] text-white text-xs font-medium transition-colors"
                          >
                            Баҳогузорӣ
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
        {/* TAB 4: REPORTS & EXPORT (TEACHER OWN GROUPS ONLY) */}
        {activeTab === 'reports' && (
          <ReportsWorkspace
            role="teacher"
            currentUser={currentUser}
            center={center}
            groups={groups}
            students={students}
            tests={tests}
            submissions={submissions}
          />
        )}
      </div>

      {/* Mobile Bottom Nav */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-[#0B1120]/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 grid grid-cols-4 h-16">
        {navItems.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setActiveTab(item.id)}
            className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium ${
              activeTab === item.id
                ? 'text-[#0943FF] dark:text-[#60A5FA] font-semibold'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            {item.icon}
            <span className="truncate max-w-[72px]">{item.label}</span>
          </button>
        ))}
      </nav>

      {/* Modal: Create Weekly Test */}
      {testModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="w-full max-w-2xl rounded-2xl bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 p-6 space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between gap-4">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                Эҷоди тести ҳафтаина
              </h3>
              <button
                type="button"
                onClick={() => setTestModalOpen(false)}
                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-slate-400"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSaveOrPublishTest(true);
              }}
              className="space-y-4"
            >
              {modalError && (
                <div className="p-3 rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-red-900 dark:text-red-200 text-xs flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600 dark:text-red-400" />
                  <span>{modalError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2 space-y-1">
                  <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                    Номи тест
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={BLUEPRINT_LIMITS.TITLE_MAX}
                    value={testTitle}
                    onChange={(e) => setTestTitle(e.target.value)}
                    placeholder="Санҷиши ҳафтаи 2"
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                    Вақт (дақиқа)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={180}
                    value={testDuration}
                    onChange={(e) => setTestDuration(Number(e.target.value))}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm font-mono-tabular"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  Тавсифи тест (ихтиёрӣ)
                </label>
                <textarea
                  rows={2}
                  maxLength={BLUEPRINT_LIMITS.DESCRIPTION_MAX}
                  value={testDescription}
                  onChange={(e) => setTestDescription(e.target.value)}
                  placeholder="Мавзӯъҳо ва дастур барои донишҷӯён..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                    Гурӯҳ
                  </label>
                  <select
                    value={testGroupId}
                    onChange={(e) => {
                      const val = e.target.value;
                      setTestGroupId(val);
                      if (val !== 'all') {
                        const matched = groups.find((g) => g.id === val);
                        if (matched) setTestCourse(matched.course);
                      }
                    }}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
                  >
                    {groups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name} ({g.course})
                      </option>
                    ))}
                    <option value="all">Ҳамаи гурӯҳҳои курс</option>
                  </select>
                </div>

                {testGroupId === 'all' && (
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                      Курс
                    </label>
                    <select
                      value={testCourse}
                      onChange={(e) => setTestCourse(e.target.value)}
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
                    >
                      {teacherCourses.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className={testGroupId === 'all' ? 'sm:col-span-2 space-y-1' : 'space-y-1'}>
                  <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                    Мӯҳлати супоридан (ихтиёрӣ)
                  </label>
                  <input
                    type="date"
                    value={testDueDate}
                    onChange={(e) => setTestDueDate(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm font-mono-tabular"
                  />
                </div>
              </div>

              <div className="space-y-4">
                {draftQuestions.map((dq, qIdx) => (
                  <div
                    key={dq.id}
                    className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                        Саволи {qIdx + 1}
                      </span>
                      <div className="flex items-center gap-2">
                        <label className="inline-flex items-center gap-1.5 text-xs text-slate-500">
                          <span>Хол:</span>
                          <input
                            type="number"
                            min={1}
                            max={100}
                            value={dq.points}
                            onChange={(e) => {
                              const val = Number(e.target.value);
                              setDraftQuestions((prev) =>
                                prev.map((item, idx) =>
                                  idx === qIdx ? { ...item, points: val } : item
                                )
                              );
                            }}
                            className="w-16 min-h-[30px] px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-mono-tabular"
                          />
                        </label>
                        <select
                          value={dq.type}
                          onChange={(e) => {
                            const nextType = e.target.value as 'mcq' | 'written';
                            setDraftQuestions((prev) =>
                              prev.map((item, idx) =>
                                idx === qIdx ? { ...item, type: nextType } : item
                              )
                            );
                          }}
                          className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
                        >
                          <option value="mcq">Интихобӣ (Автоматӣ)</option>
                          <option value="written">Хаттӣ (Дастӣ)</option>
                        </select>
                        {draftQuestions.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              setDraftQuestions((prev) => prev.filter((_, idx) => idx !== qIdx))
                            }
                            aria-label={`Ҳазфи саволи ${qIdx + 1}`}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-red-600"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                    <input
                      type="text"
                      required
                      placeholder="Матни саволро ворид кунед..."
                      value={dq.prompt}
                      onChange={(e) => {
                        const val = e.target.value;
                        setDraftQuestions((prev) =>
                          prev.map((item, idx) =>
                            idx === qIdx ? { ...item, prompt: val } : item
                          )
                        );
                      }}
                      className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
                    />

                    {dq.type === 'mcq' ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {dq.options.map((opt, oIdx) => (
                          <div key={oIdx} className="flex items-center gap-2">
                            <input
                              type="radio"
                              name={`correct_${dq.id}`}
                              checked={dq.correctIndex === oIdx}
                              onChange={() => {
                                setDraftQuestions((prev) =>
                                  prev.map((item, idx) =>
                                    idx === qIdx ? { ...item, correctIndex: oIdx } : item
                                  )
                                );
                              }}
                            />
                            <input
                              type="text"
                              required
                              placeholder={`Вариант ${oIdx + 1}`}
                              value={opt}
                              onChange={(e) => {
                                const val = e.target.value;
                                setDraftQuestions((prev) =>
                                  prev.map((item, idx) => {
                                    if (idx !== qIdx) return item;
                                    const updatedOptions: [string, string, string, string] = [
                                      ...item.options,
                                    ] as [string, string, string, string];
                                    updatedOptions[oIdx] = val;
                                    return { ...item, options: updatedOptions };
                                  })
                                );
                              }}
                              className="flex-1 min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
                            />
                          </div>
                        ))}
                      </div>
                    ) : (
                      <input
                        type="text"
                        placeholder="Ҷавоби намунавӣ барои роҳнамои омӯзгор (ихтиёрӣ)"
                        value={dq.sampleAnswer}
                        onChange={(e) => {
                          const val = e.target.value;
                          setDraftQuestions((prev) =>
                            prev.map((item, idx) =>
                              idx === qIdx ? { ...item, sampleAnswer: val } : item
                            )
                          );
                        }}
                        className="w-full min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
                      />
                    )}
                  </div>
                ))}

                {draftQuestions.length < BLUEPRINT_LIMITS.QUESTIONS_MAX && (
                  <button
                    type="button"
                    onClick={() =>
                      setDraftQuestions((prev) => [...prev, createEmptyQuestion(prev.length + 1)])
                    }
                    className="min-h-[40px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    + Иловаи саволи дигар
                  </button>
                )}
              </div>

              <div className="flex flex-wrap justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setTestModalOpen(false)}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium"
                >
                  Бекор кардан
                </button>
                <button
                  type="button"
                  disabled={savingTest}
                  onClick={() => handleSaveOrPublishTest(false)}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-[#0943FF]/40 dark:border-slate-600 text-[#0132AB] dark:text-slate-200 hover:bg-[#EEF4FF] dark:hover:bg-slate-800 text-sm font-semibold disabled:opacity-50"
                >
                  {savingTest ? 'Сабт...' : 'Сиёҳнавис сабт'}
                </button>
                <button
                  type="submit"
                  disabled={savingTest}
                  className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-[#0943FF] hover:bg-[#0132AB] text-white text-sm font-semibold disabled:opacity-50"
                >
                  <Send className="w-4 h-4" />
                  <span>{savingTest ? 'Нашр...' : 'Нашр кардан'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Manual Grade Written Answers */}
      {gradingSub && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 p-6 space-y-4">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">
              Санҷиши ҷавобҳои хаттӣ — {gradingSub.studentName}
            </h3>
            <div className="space-y-3">
              {gradingSub.answers
                .filter((a) => a.writtenText !== undefined)
                .map((ans) => (
                  <div
                    key={ans.questionId}
                    className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2"
                  >
                    <div className="text-xs text-slate-500">Савол: {ans.questionId}</div>
                    <div className="text-sm text-slate-900 dark:text-white">
                      {ans.writtenText || '(Бе ҷавоб)'}
                    </div>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      placeholder="Хол"
                      value={manualPoints[ans.questionId] ?? ''}
                      onChange={(e) =>
                        setManualPoints((prev) => ({
                          ...prev,
                          [ans.questionId]: e.target.value,
                        }))
                      }
                      className="w-28 min-h-[38px] px-3 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-mono-tabular"
                    />
                  </div>
                ))}
            </div>
            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setGradingSub(null)}
                className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm"
              >
                Бекор кардан
              </button>
              <button
                type="button"
                onClick={handleSaveManualGrades}
                className="min-h-[42px] px-5 py-2 rounded-xl bg-[#0943FF] text-white text-sm font-semibold"
              >
                Сабти баҳо
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
