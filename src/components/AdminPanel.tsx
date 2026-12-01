import React, { useEffect, useMemo, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  LayoutDashboard,
  Users,
  UserCheck,
  Layers,
  ClipboardCheck,
  Plus,
  Search,
  Pencil,
  Trash2,
  X,
  Database,
  CheckCircle2,
  AlertCircle,
  ArrowLeft,
  BookOpenCheck,
  BarChart3,
} from 'lucide-react';
import {
  db,
  createSecondaryAuthUser,
  generateInviteCode,
  OperationType,
  handleFirestoreError,
} from '../firebase';
import {
  Center,
  Group,
  Student,
  Teacher,
  TestSubmission,
  UserAccount,
  DEFAULT_COURSES,
  BLUEPRINT_LIMITS,
} from '../types';
import { CourseChart } from './CourseChart';
import { AdminJournalView } from './AdminJournalView';
import { ReportsWorkspace } from './ReportsWorkspace';
import { HamkorLogo } from './HamkorLogo';
import { seedCambridgeDemoData, DEMO_DEFAULT_PASSWORD } from '../utils/demoData';

type AdminTab = 'dashboard' | 'students' | 'teachers' | 'groups' | 'journal' | 'reports' | 'results';

interface AdminPanelProps {
  currentUser: UserAccount;
  center: Center;
  onBackToSuperAdmin?: () => void;
}

export function AdminPanel({
  currentUser,
  center,
  onBackToSuperAdmin,
}: AdminPanelProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>('dashboard');
  const [students, setStudents] = useState<Student[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [submissions, setSubmissions] = useState<TestSubmission[]>([]);
  const [loading, setLoading] = useState(true);

  const [searchQuery, setSearchQuery] = useState('');
  const [courseFilter, setCourseFilter] = useState<string>('all');
  const [seeding, setSeeding] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Student modal state
  const [studentModalOpen, setStudentModalOpen] = useState(false);
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);
  const [stFullName, setStFullName] = useState('');
  const [stEmail, setStEmail] = useState('');
  const [stPhone, setStPhone] = useState('');
  const [stGroupId, setStGroupId] = useState('');
  const [stPassword, setStPassword] = useState(DEMO_DEFAULT_PASSWORD);
  const [stUidInput, setStUidInput] = useState('');
  const [savingStudent, setSavingStudent] = useState(false);

  // Teacher modal state
  const [teacherModalOpen, setTeacherModalOpen] = useState(false);
  const [editingTeacher, setEditingTeacher] = useState<Teacher | null>(null);
  const [trFullName, setTrFullName] = useState('');
  const [trEmail, setTrEmail] = useState('');
  const [trPhone, setTrPhone] = useState('');
  const [trCourses, setTrCourses] = useState<string[]>(['English']);
  const [trPassword, setTrPassword] = useState(DEMO_DEFAULT_PASSWORD);
  const [trUidInput, setTrUidInput] = useState('');
  const [savingTeacher, setSavingTeacher] = useState(false);

  // Group modal state
  const [groupModalOpen, setGroupModalOpen] = useState(false);
  const [editingGroup, setEditingGroup] = useState<Group | null>(null);
  const [grName, setGrName] = useState('');
  const [grCourse, setGrCourse] = useState(center.courses[0] ?? 'English');
  const [grTeacherId, setGrTeacherId] = useState('');
  const [grSchedule, setGrSchedule] = useState('');
  const [savingGroup, setSavingGroup] = useState(false);

  // Confirm delete state
  const [deleteConfirm, setDeleteConfirm] = useState<{
    kind: 'student' | 'teacher' | 'group';
    id: string;
    label: string;
  } | null>(null);

  const coursesList = center.courses.length > 0 ? center.courses : DEFAULT_COURSES;

  useEffect(() => {
    setLoading(true);
    const unsubStudents = onSnapshot(
      query(collection(db, 'students'), where('centerId', '==', center.id)),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as Student);
        list.sort((a, b) => a.fullName.localeCompare(b.fullName));
        setStudents(list);
        setLoading(false);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'students')
    );

    const unsubTeachers = onSnapshot(
      query(collection(db, 'teachers'), where('centerId', '==', center.id)),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as Teacher);
        list.sort((a, b) => a.fullName.localeCompare(b.fullName));
        setTeachers(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'teachers')
    );

    const unsubGroups = onSnapshot(
      query(collection(db, 'groups'), where('centerId', '==', center.id)),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as Group);
        list.sort((a, b) => a.name.localeCompare(b.name));
        setGroups(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'groups')
    );

    const unsubSubs = onSnapshot(
      query(collection(db, 'test_submissions'), where('centerId', '==', center.id)),
      (snap) => {
        setSubmissions(snap.docs.map((d) => d.data() as TestSubmission));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'test_submissions')
    );

    return () => {
      unsubStudents();
      unsubTeachers();
      unsubGroups();
      unsubSubs();
    };
  }, [center.id]);

  // Dashboard metrics
  const averageTestScore = useMemo(() => {
    if (submissions.length === 0) return 0;
    const sum = submissions.reduce((acc, s) => acc + (s.percentage || 0), 0);
    return Math.round(sum / submissions.length);
  }, [submissions]);

  const studentsPerCourse = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const c of coursesList) counts[c] = 0;
    for (const st of students) {
      counts[st.course] = (counts[st.course] || 0) + 1;
    }
    return Object.entries(counts).map(([course, count]) => ({ course, count }));
  }, [coursesList, students]);

  // Filtered lists
  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return students.filter((s) => {
      const matchesCourse = courseFilter === 'all' || s.course === courseFilter;
      const matchesQuery =
        !q ||
        s.fullName.toLowerCase().includes(q) ||
        s.email.toLowerCase().includes(q) ||
        s.phone.toLowerCase().includes(q) ||
        s.groupName.toLowerCase().includes(q);
      return matchesCourse && matchesQuery;
    });
  }, [students, searchQuery, courseFilter]);

  const filteredTeachers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return teachers.filter((t) => {
      const matchesCourse =
        courseFilter === 'all' || t.courses.includes(courseFilter);
      const matchesQuery =
        !q ||
        t.fullName.toLowerCase().includes(q) ||
        t.email.toLowerCase().includes(q) ||
        t.phone.toLowerCase().includes(q);
      return matchesCourse && matchesQuery;
    });
  }, [teachers, searchQuery, courseFilter]);

  const filteredGroups = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return groups.filter((g) => {
      const matchesCourse = courseFilter === 'all' || g.course === courseFilter;
      const matchesQuery =
        !q ||
        g.name.toLowerCase().includes(q) ||
        g.teacherName.toLowerCase().includes(q) ||
        g.course.toLowerCase().includes(q);
      return matchesCourse && matchesQuery;
    });
  }, [groups, searchQuery, courseFilter]);

  const filteredSubmissions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return submissions.filter((s) => {
      const matchesCourse = courseFilter === 'all' || s.course === courseFilter;
      const matchesQuery =
        !q ||
        s.studentName.toLowerCase().includes(q) ||
        s.testTitle.toLowerCase().includes(q);
      return matchesCourse && matchesQuery;
    });
  }, [submissions, searchQuery, courseFilter]);

  // Seed Demo Data
  const handleSeedDemo = async () => {
    setSeeding(true);
    setFeedback(null);
    try {
      const res = await seedCambridgeDemoData(currentUser.uid);
      if (res.emailPasswordDisabled) {
        setFeedback({
          type: 'success',
          text: 'Маълумоти намунавӣ (3 омӯзгор, 6 гурӯҳ, 8 донишҷӯ, 5 тест) бор карда шуд. Эзоҳ: барои воридшавии корбарони нав дар Firebase Console усули Email/Password-ро фаъол созед.',
        });
      } else {
        setFeedback({
          type: 'success',
          text: `Маълумоти намунавӣ бор карда шуд (${res.createdAuthUsers} ҳисоби нави корбарӣ эҷод шуд).`,
        });
      }
    } finally {
      setSeeding(false);
    }
  };

  // Student CRUD
  const openAddStudent = () => {
    setEditingStudent(null);
    setStFullName('');
    setStEmail('');
    setStPhone('+992 ');
    setStGroupId(groups[0]?.id ?? '');
    setStPassword(DEMO_DEFAULT_PASSWORD);
    setStUidInput('');
    setStudentModalOpen(true);
  };

  const openEditStudent = (st: Student) => {
    setEditingStudent(st);
    setStFullName(st.fullName);
    setStEmail(st.email);
    setStPhone(st.phone);
    setStGroupId(st.groupId);
    setStUidInput('');
    setStudentModalOpen(true);
  };

  const handleSaveStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    const fullName = stFullName.trim().slice(0, BLUEPRINT_LIMITS.NAME_MAX);
    const email = stEmail.trim().toLowerCase().slice(0, BLUEPRINT_LIMITS.EMAIL_MAX);
    const phone = stPhone.trim().slice(0, BLUEPRINT_LIMITS.PHONE_MAX);
    const selectedGroup = groups.find((g) => g.id === stGroupId);
    const manualUid = stUidInput.trim();

    if (fullName.length < 2 || !email.includes('@') || !selectedGroup) {
      setFeedback({
        type: 'error',
        text: 'Лутфан ному насаб, почтаи дуруст ва гурӯҳро интихоб намоед.',
      });
      return;
    }

    if (manualUid && !/^[a-zA-Z0-9_-]{4,128}$/.test(manualUid)) {
      setFeedback({
        type: 'error',
        text: 'Формати Firebase UID нодуруст аст.',
      });
      return;
    }

    setSavingStudent(true);
    try {
      if (editingStudent) {
        await updateDoc(doc(db, 'students', editingStudent.id), {
          fullName,
          phone,
          groupId: selectedGroup.id,
          groupName: selectedGroup.name,
          course: selectedGroup.course,
          teacherUid: selectedGroup.teacherUid,
          updatedAt: serverTimestamp(),
        });
        if (!editingStudent.uid.startsWith('pending_') && !editingStudent.uid.startsWith('demo_')) {
          await updateDoc(doc(db, 'users', editingStudent.uid), {
            fullName,
            phone,
            updatedAt: serverTimestamp(),
          });
        }
        setFeedback({ type: 'success', text: `Маълумоти ${fullName} навсозӣ шуд.` });
      } else {
        if (!manualUid && stPassword.length < 6) {
          setFeedback({ type: 'error', text: 'Рамзи муваққатӣ бояд ҳадди ақал 6 аломат бошад.' });
          setSavingStudent(false);
          return;
        }

        const studentId = `student_${Date.now()}`;
        let resolvedUid: string | null = manualUid || null;
        let alreadyExisted = false;
        let inviteCodeCreated: string | null = null;

        if (!resolvedUid) {
          const authRes = await createSecondaryAuthUser(email, stPassword);
          resolvedUid = authRes.uid;
          alreadyExisted = Boolean(authRes.alreadyExisted);

          if (!resolvedUid && authRes.errorCode === 'auth/email-already-in-use') {
            inviteCodeCreated = generateInviteCode('ST');
          }
        }

        const batch = writeBatch(db);
        const recordUid = resolvedUid ?? `pending_${studentId}`;
        batch.set(doc(db, 'students', studentId), {
          id: studentId,
          centerId: center.id,
          uid: recordUid,
          fullName,
          email,
          phone,
          groupId: selectedGroup.id,
          groupName: selectedGroup.name,
          course: selectedGroup.course,
          teacherUid: selectedGroup.teacherUid,
          isActive: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        if (resolvedUid) {
          batch.set(doc(db, 'users', resolvedUid), {
            uid: resolvedUid,
            email,
            fullName,
            phone,
            role: 'student',
            centerId: center.id,
            isActive: true,
            mustChangePassword: !manualUid && !alreadyExisted,
            linkedRecordId: studentId,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else if (inviteCodeCreated) {
          batch.set(doc(db, 'auth_invites', inviteCodeCreated), {
            inviteCode: inviteCodeCreated,
            centerId: center.id,
            centerName: center.name,
            role: 'student',
            fullName,
            targetEmail: email,
            linkedRecordId: studentId,
            used: false,
            createdBy: currentUser.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        await batch.commit();
        setFeedback({
          type: 'success',
          text: resolvedUid
            ? `Донишҷӯ ${fullName} илова ва ба марказ пайваст карда шуд.`
            : inviteCodeCreated
              ? `Донишҷӯ ${fullName} сабт шуд. Азбаски ин почта аллакай дар Firebase Auth ҳаст, рамзи пайвастшавӣ сохта шуд: ${inviteCodeCreated}`
              : `Донишҷӯ ${fullName} ба рӯйхат сабт шуд (дар Firebase Console Email/Password-ро фаъол кунед).`,
        });
      }
      setStudentModalOpen(false);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'students');
    } finally {
      setSavingStudent(false);
    }
  };

  // Teacher CRUD
  const openAddTeacher = () => {
    setEditingTeacher(null);
    setTrFullName('');
    setTrEmail('');
    setTrPhone('+992 ');
    setTrCourses([coursesList[0] ?? 'English']);
    setTrPassword(DEMO_DEFAULT_PASSWORD);
    setTrUidInput('');
    setTeacherModalOpen(true);
  };

  const openEditTeacher = (tr: Teacher) => {
    setEditingTeacher(tr);
    setTrFullName(tr.fullName);
    setTrEmail(tr.email);
    setTrPhone(tr.phone);
    setTrCourses(tr.courses);
    setTrUidInput('');
    setTeacherModalOpen(true);
  };

  const toggleTeacherCourse = (course: string) => {
    setTrCourses((prev) =>
      prev.includes(course)
        ? prev.length > 1
          ? prev.filter((c) => c !== course)
          : prev
        : [...prev, course].slice(0, BLUEPRINT_LIMITS.TEACHER_COURSES_MAX)
    );
  };

  const handleSaveTeacher = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    const fullName = trFullName.trim().slice(0, BLUEPRINT_LIMITS.NAME_MAX);
    const email = trEmail.trim().toLowerCase().slice(0, BLUEPRINT_LIMITS.EMAIL_MAX);
    const phone = trPhone.trim().slice(0, BLUEPRINT_LIMITS.PHONE_MAX);
    const manualUid = trUidInput.trim();

    if (fullName.length < 2 || !email.includes('@') || trCourses.length === 0) {
      setFeedback({
        type: 'error',
        text: 'Лутфан ному насаб, почта ва ҳадди ақал як фанро интихоб кунед.',
      });
      return;
    }

    if (manualUid && !/^[a-zA-Z0-9_-]{4,128}$/.test(manualUid)) {
      setFeedback({
        type: 'error',
        text: 'Формати Firebase UID нодуруст аст.',
      });
      return;
    }

    setSavingTeacher(true);
    try {
      if (editingTeacher) {
        const batch = writeBatch(db);
        batch.update(doc(db, 'teachers', editingTeacher.id), {
          fullName,
          phone,
          courses: trCourses,
          updatedAt: serverTimestamp(),
        });
        if (!editingTeacher.uid.startsWith('pending_') && !editingTeacher.uid.startsWith('demo_')) {
          batch.update(doc(db, 'users', editingTeacher.uid), {
            fullName,
            phone,
            updatedAt: serverTimestamp(),
          });
        }
        // Sync teacherName on linked groups
        for (const grp of groups.filter((g) => g.teacherId === editingTeacher.id)) {
          batch.update(doc(db, 'groups', grp.id), {
            teacherName: fullName,
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
        setFeedback({ type: 'success', text: `Маълумоти омӯзгор ${fullName} навсозӣ шуд.` });
      } else {
        if (!manualUid && trPassword.length < 6) {
          setFeedback({ type: 'error', text: 'Рамзи муваққатӣ бояд ҳадди ақал 6 аломат бошад.' });
          setSavingTeacher(false);
          return;
        }

        const teacherId = `teacher_${Date.now()}`;
        let resolvedUid: string | null = manualUid || null;
        let alreadyExisted = false;
        let inviteCodeCreated: string | null = null;

        if (!resolvedUid) {
          const authRes = await createSecondaryAuthUser(email, trPassword);
          resolvedUid = authRes.uid;
          alreadyExisted = Boolean(authRes.alreadyExisted);

          if (!resolvedUid && authRes.errorCode === 'auth/email-already-in-use') {
            inviteCodeCreated = generateInviteCode('TR');
          }
        }

        const batch = writeBatch(db);
        const recordUid = resolvedUid ?? `pending_${teacherId}`;
        batch.set(doc(db, 'teachers', teacherId), {
          id: teacherId,
          centerId: center.id,
          uid: recordUid,
          fullName,
          email,
          phone,
          courses: trCourses,
          isActive: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        if (resolvedUid) {
          batch.set(doc(db, 'users', resolvedUid), {
            uid: resolvedUid,
            email,
            fullName,
            phone,
            role: 'teacher',
            centerId: center.id,
            isActive: true,
            mustChangePassword: !manualUid && !alreadyExisted,
            linkedRecordId: teacherId,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else if (inviteCodeCreated) {
          batch.set(doc(db, 'auth_invites', inviteCodeCreated), {
            inviteCode: inviteCodeCreated,
            centerId: center.id,
            centerName: center.name,
            role: 'teacher',
            fullName,
            targetEmail: email,
            linkedRecordId: teacherId,
            used: false,
            createdBy: currentUser.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        await batch.commit();
        setFeedback({
          type: 'success',
          text: resolvedUid
            ? `Омӯзгор ${fullName} илова ва ба марказ пайваст карда шуд.`
            : inviteCodeCreated
              ? `Омӯзгор ${fullName} сабт шуд. Азбаски ин почта аллакай дар Firebase Auth ҳаст, рамзи пайвастшавӣ сохта шуд: ${inviteCodeCreated}`
              : `Омӯзгор ${fullName} илова карда шуд.`,
        });
      }
      setTeacherModalOpen(false);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'teachers');
    } finally {
      setSavingTeacher(false);
    }
  };

  // Group CRUD
  const openAddGroup = () => {
    setEditingGroup(null);
    setGrName('');
    setGrCourse(coursesList[0] ?? 'English');
    setGrTeacherId(teachers[0]?.id ?? '');
    setGrSchedule('Душ / Чор / Ҷум · 14:00');
    setGroupModalOpen(true);
  };

  const openEditGroup = (gr: Group) => {
    setEditingGroup(gr);
    setGrName(gr.name);
    setGrCourse(gr.course);
    setGrTeacherId(gr.teacherId);
    setGrSchedule(gr.schedule);
    setGroupModalOpen(true);
  };

  const handleSaveGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    const name = grName.trim().slice(0, BLUEPRINT_LIMITS.NAME_MAX);
    const schedule = grSchedule.trim().slice(0, BLUEPRINT_LIMITS.SCHEDULE_MAX);
    const teacher = teachers.find((t) => t.id === grTeacherId);

    if (name.length < 2 || !teacher) {
      setFeedback({
        type: 'error',
        text: 'Лутфан номи гурӯҳ ва омӯзгорро интихоб намоед.',
      });
      return;
    }

    setSavingGroup(true);
    try {
      if (editingGroup) {
        const batch = writeBatch(db);
        batch.update(doc(db, 'groups', editingGroup.id), {
          name,
          course: grCourse,
          teacherId: teacher.id,
          teacherUid: teacher.uid,
          teacherName: teacher.fullName,
          schedule,
          updatedAt: serverTimestamp(),
        });
        // Keep students in this group synchronized
        for (const st of students.filter((s) => s.groupId === editingGroup.id)) {
          batch.update(doc(db, 'students', st.id), {
            groupName: name,
            course: grCourse,
            teacherUid: teacher.uid,
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
        setFeedback({ type: 'success', text: `Гурӯҳи «${name}» навсозӣ шуд.` });
      } else {
        const groupId = `group_${Date.now()}`;
        await setDoc(doc(db, 'groups', groupId), {
          id: groupId,
          centerId: center.id,
          name,
          course: grCourse,
          teacherId: teacher.id,
          teacherUid: teacher.uid,
          teacherName: teacher.fullName,
          schedule,
          isActive: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        setFeedback({ type: 'success', text: `Гурӯҳи «${name}» эҷод шуд.` });
      }
      setGroupModalOpen(false);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'groups');
    } finally {
      setSavingGroup(false);
    }
  };

  // Delete handler
  const handleConfirmDelete = async () => {
    if (!deleteConfirm) return;
    setFeedback(null);
    const { kind, id, label } = deleteConfirm;
    try {
      if (kind === 'student') {
        const st = students.find((s) => s.id === id);
        await deleteDoc(doc(db, 'students', id));
        if (st?.uid) {
          await deleteDoc(doc(db, 'users', st.uid)).catch(() => {});
        }
      } else if (kind === 'teacher') {
        const tr = teachers.find((t) => t.id === id);
        await deleteDoc(doc(db, 'teachers', id));
        if (tr?.uid) {
          await deleteDoc(doc(db, 'users', tr.uid)).catch(() => {});
        }
      } else {
        await deleteDoc(doc(db, 'groups', id));
      }
      setFeedback({ type: 'success', text: `«${label}» бо муваффақият ҳазф шуд.` });
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `${kind}s/${id}`);
    } finally {
      setDeleteConfirm(null);
    }
  };

  const navItems: { id: AdminTab; label: string; shortLabel: string; icon: React.ReactNode }[] = [
    { id: 'dashboard', label: 'Шарҳи умумӣ', shortLabel: 'Асосӣ', icon: <LayoutDashboard className="w-4 h-4" /> },
    { id: 'students', label: 'Донишҷӯён', shortLabel: 'Донишҷӯён', icon: <Users className="w-4 h-4" /> },
    { id: 'teachers', label: 'Омӯзгорон', shortLabel: 'Омӯзгорон', icon: <UserCheck className="w-4 h-4" /> },
    { id: 'groups', label: 'Гурӯҳҳо', shortLabel: 'Гурӯҳҳо', icon: <Layers className="w-4 h-4" /> },
    { id: 'journal', label: 'Журнал ва давомот', shortLabel: 'Журнал', icon: <BookOpenCheck className="w-4 h-4" /> },
    { id: 'reports', label: 'Ҳисоботҳо ва содирот', shortLabel: 'Ҳисоботҳо', icon: <BarChart3 className="w-4 h-4" /> },
    { id: 'results', label: 'Натиҷаҳои тестҳо', shortLabel: 'Натиҷаҳо', icon: <ClipboardCheck className="w-4 h-4" /> },
  ];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-8 py-6 pb-24 lg:pb-8 flex flex-col lg:flex-row gap-6">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 shrink-0 flex-col gap-2">
        {onBackToSuperAdmin && (
          <button
            type="button"
            onClick={onBackToSuperAdmin}
            className="mb-2 min-h-[40px] inline-flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Бозгашт ба рӯйхати марказҳо</span>
          </button>
        )}

        <div className="p-4 rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#0F172A] space-y-2.5 mb-2">
          <div className="pb-2 border-b border-slate-100 dark:border-slate-800">
            <HamkorLogo variant="auto" className="h-5" alt="HAMKOR" />
          </div>
          <div className="space-y-0.5">
            <div className="text-xs text-slate-500 dark:text-slate-400">Маркази таълимӣ</div>
            <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
              {center.name}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
              {coursesList.length} курс · {center.isActive ? 'Фаъол' : 'Ғайрифаъол'}
            </div>
          </div>
        </div>

        <nav className="space-y-1">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  setSearchQuery('');
                  setCourseFilter('all');
                }}
                className={`w-full min-h-[44px] flex items-center gap-3 px-4 py-2.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#0943FF] text-white'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-[#EEF4FF] hover:text-[#0132AB] dark:hover:bg-slate-800/80 dark:hover:text-white'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </aside>

      {/* Main Content Viewport */}
      <div className="flex-1 min-w-0 space-y-6">
        {onBackToSuperAdmin && (
          <div className="lg:hidden">
            <button
              type="button"
              onClick={onBackToSuperAdmin}
              className="min-h-[40px] inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] text-xs font-medium text-slate-700 dark:text-slate-200"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Марказҳо</span>
            </button>
          </div>
        )}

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
            <span className="leading-relaxed">{feedback.text}</span>
          </div>
        )}

        {/* TAB 1: DASHBOARD */}
        {activeTab === 'dashboard' && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
                  Шарҳи умумии {center.name}
                </h1>
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  Нишондиҳандаҳои асосӣ ва тақсимоти донишҷӯён
                </p>
              </div>
              {center.id === 'cambridge_academy' && (
                <button
                  type="button"
                  onClick={handleSeedDemo}
                  disabled={seeding}
                  className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F172A] hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-medium text-slate-800 dark:text-slate-100 transition-colors whitespace-nowrap"
                >
                  <Database className="w-4 h-4 text-[#0943FF] dark:text-[#60A5FA]" />
                  <span>{seeding ? 'Боркунӣ...' : 'Боркунии маълумоти намунавӣ'}</span>
                </button>
              )}
            </div>

            {/* 4 KPI Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] space-y-1.5">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Донишҷӯён
                </div>
                <div className="text-2xl sm:text-3xl font-bold font-mono-tabular text-slate-900 dark:text-white">
                  {loading ? '—' : students.length}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Фаъол дар марказ
                </div>
              </div>

              <div className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] space-y-1.5">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Омӯзгорон
                </div>
                <div className="text-2xl sm:text-3xl font-bold font-mono-tabular text-slate-900 dark:text-white">
                  {loading ? '—' : teachers.length}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Ҳайати таълимӣ
                </div>
              </div>

              <div className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] space-y-1.5">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Гурӯҳҳо
                </div>
                <div className="text-2xl sm:text-3xl font-bold font-mono-tabular text-slate-900 dark:text-white">
                  {loading ? '—' : groups.length}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Аз {coursesList.length} курс
                </div>
              </div>

              <div className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] space-y-1.5">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Баҳои миёнаи тестҳо
                </div>
                <div className="text-2xl sm:text-3xl font-bold font-mono-tabular text-[#0943FF] dark:text-[#60A5FA]">
                  {loading ? '—' : `${averageTestScore}%`}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
                  {submissions.length} супориш
                </div>
              </div>
            </div>

            {/* Chart + Recent Results */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-6 space-y-4">
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">
                    Донишҷӯён аз рӯи курсҳо
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Тақсимоти ҷорӣ дар самтҳои таълим
                  </p>
                </div>
                <CourseChart data={studentsPerCourse} />
              </div>

              <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-6 space-y-4">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <h2 className="text-base font-bold text-slate-900 dark:text-white">
                      Натиҷаҳои охирини тестҳо
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Супоришҳои охирини донишҷӯёни марказ
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('results')}
                    className="text-xs font-semibold text-[#0943FF] dark:text-[#60A5FA] hover:underline whitespace-nowrap"
                  >
                    Ҳамаи натиҷаҳо
                  </button>
                </div>

                {submissions.length === 0 ? (
                  <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                    Ҳанӯз ягон тест супорида нашудааст.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                          <th className="py-2.5 pr-4 font-medium">Донишҷӯ</th>
                          <th className="py-2.5 pr-4 font-medium">Курс</th>
                          <th className="py-2.5 text-right font-medium">Натиҷа</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {submissions.slice(0, 6).map((sub) => (
                          <tr key={sub.id}>
                            <td className="py-3 pr-4 font-medium text-slate-900 dark:text-slate-100">
                              {sub.studentName}
                            </td>
                            <td className="py-3 pr-4 text-slate-600 dark:text-slate-400">
                              {sub.course}
                            </td>
                            <td className="py-3 text-right font-mono-tabular font-semibold text-slate-900 dark:text-white">
                              {sub.totalScore}/{sub.maxScore} · {sub.percentage}%
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: STUDENTS CRUD */}
        {activeTab === 'students' && (
          <div className="space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
                  Донишҷӯён
                </h1>
                <p className="text-sm text-slate-500 dark:text-slate-400 font-mono-tabular">
                  Ҳамагӣ {students.length} нафар
                </p>
              </div>
              <button
                type="button"
                onClick={openAddStudent}
                disabled={groups.length === 0}
                className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-[#0943FF] hover:bg-[#0132AB] disabled:opacity-50 text-white text-sm font-semibold transition-colors whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>Донишҷӯи нав</span>
              </button>
            </div>

            {groups.length === 0 && (
              <div className="p-4 rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/40 text-xs text-amber-900 dark:text-amber-200">
                Барои илова кардани донишҷӯ, аввал дар бахши «Гурӯҳҳо» ҳадди ақал як гурӯҳ эҷод намоед.
              </div>
            )}

            {/* Filter & Search Bar */}
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Ҷустуҷӯ аз рӯи ном, почта, телефон ё гурӯҳ..."
                  className="w-full min-h-[44px] pl-10 pr-4 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0943FF]"
                />
              </div>
              <select
                value={courseFilter}
                onChange={(e) => setCourseFilter(e.target.value)}
                className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] text-sm text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-[#0943FF]"
              >
                <option value="all">Ҳамаи курсҳо</option>
                {coursesList.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>

            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden">
              {filteredStudents.length === 0 ? (
                <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
                  Донишҷӯён мувофиқи ҷустуҷӯ ёфт нашуданд.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-900/40">
                        <th className="py-3 px-4 font-medium">Ному насаб</th>
                        <th className="py-3 px-4 font-medium">Тамос</th>
                        <th className="py-3 px-4 font-medium">Гурӯҳ / Курс</th>
                        <th className="py-3 px-4 text-right font-medium">Амалҳо</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {filteredStudents.map((st) => (
                        <tr key={st.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/30">
                          <td className="py-3.5 px-4 font-medium text-slate-900 dark:text-white">
                            {st.fullName}
                          </td>
                          <td className="py-3.5 px-4 text-slate-600 dark:text-slate-400 text-xs">
                            <div>{st.email}</div>
                            <div className="font-mono-tabular mt-0.5">{st.phone}</div>
                          </td>
                          <td className="py-3.5 px-4 text-xs text-slate-700 dark:text-slate-300">
                            <span className="font-medium">{st.groupName}</span>
                            <span className="mx-1.5 text-slate-400">·</span>
                            <span className="text-[#0943FF] dark:text-[#60A5FA] font-medium">{st.course}</span>
                          </td>
                          <td className="py-3.5 px-4 text-right">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => openEditStudent(st)}
                                aria-label={`Таҳрири ${st.fullName}`}
                                className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-[#0943FF] hover:bg-[#EEF4FF] dark:hover:bg-slate-800 transition-colors"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setDeleteConfirm({
                                    kind: 'student',
                                    id: st.id,
                                    label: st.fullName,
                                  })
                                }
                                aria-label={`Ҳазфи ${st.fullName}`}
                                className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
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

        {/* TAB 3: TEACHERS CRUD */}
        {activeTab === 'teachers' && (
          <div className="space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
                  Омӯзгорон
                </h1>
                <p className="text-sm text-slate-500 dark:text-slate-400 font-mono-tabular">
                  Ҳамагӣ {teachers.length} нафар
                </p>
              </div>
              <button
                type="button"
                onClick={openAddTeacher}
                className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-[#0943FF] hover:bg-[#0132AB] text-white text-sm font-semibold transition-colors whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>Омӯзгори нав</span>
              </button>
            </div>

            <div className="flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Ҷустуҷӯ аз рӯи ном, почта ё телефон..."
                  className="w-full min-h-[44px] pl-10 pr-4 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0943FF]"
                />
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden">
              {filteredTeachers.length === 0 ? (
                <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
                  Омӯзгорон ёфт нашуданд.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-900/40">
                        <th className="py-3 px-4 font-medium">Ному насаб</th>
                        <th className="py-3 px-4 font-medium">Тамос</th>
                        <th className="py-3 px-4 font-medium">Фанҳо / Курсҳо</th>
                        <th className="py-3 px-4 text-right font-medium">Амалҳо</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {filteredTeachers.map((tr) => (
                        <tr key={tr.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/30">
                          <td className="py-3.5 px-4 font-medium text-slate-900 dark:text-white">
                            {tr.fullName}
                          </td>
                          <td className="py-3.5 px-4 text-xs text-slate-600 dark:text-slate-400">
                            <div>{tr.email}</div>
                            <div className="font-mono-tabular mt-0.5">{tr.phone}</div>
                          </td>
                          <td className="py-3.5 px-4 text-xs text-slate-700 dark:text-slate-300">
                            {tr.courses.join(' · ')}
                          </td>
                          <td className="py-3.5 px-4 text-right">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => openEditTeacher(tr)}
                                aria-label={`Таҳрири ${tr.fullName}`}
                                className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-[#0943FF] hover:bg-[#EEF4FF] dark:hover:bg-slate-800 transition-colors"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setDeleteConfirm({
                                    kind: 'teacher',
                                    id: tr.id,
                                    label: tr.fullName,
                                  })
                                }
                                aria-label={`Ҳазфи ${tr.fullName}`}
                                className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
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

        {/* TAB 4: GROUPS CRUD */}
        {activeTab === 'groups' && (
          <div className="space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
                  Гурӯҳҳо
                </h1>
                <p className="text-sm text-slate-500 dark:text-slate-400 font-mono-tabular">
                  Ҳамагӣ {groups.length} гурӯҳ
                </p>
              </div>
              <button
                type="button"
                onClick={openAddGroup}
                disabled={teachers.length === 0}
                className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-[#0943FF] hover:bg-[#0132AB] disabled:opacity-50 text-white text-sm font-semibold transition-colors whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>Гурӯҳи нав</span>
              </button>
            </div>

            {teachers.length === 0 && (
              <div className="p-4 rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/40 text-xs text-amber-900 dark:text-amber-200">
                Барои эҷоди гурӯҳ аввал ҳадди ақал як омӯзгорро илова намоед.
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Ҷустуҷӯи гурӯҳ ё омӯзгор..."
                  className="w-full min-h-[44px] pl-10 pr-4 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0943FF]"
                />
              </div>
              <select
                value={courseFilter}
                onChange={(e) => setCourseFilter(e.target.value)}
                className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] text-sm text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-[#0943FF]"
              >
                <option value="all">Ҳамаи курсҳо</option>
                {coursesList.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredGroups.map((gr) => {
                const count = students.filter((s) => s.groupId === gr.id).length;
                return (
                  <div
                    key={gr.id}
                    className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-5 flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-3">
                        <h3 className="text-base font-bold text-slate-900 dark:text-white">
                          {gr.name}
                        </h3>
                        <span className="text-xs font-semibold text-[#0943FF] dark:text-[#60A5FA] shrink-0">
                          {gr.course}
                        </span>
                      </div>
                      <div className="text-xs text-slate-600 dark:text-slate-400 space-y-1">
                        <div>Омӯзгор: <span className="font-medium text-slate-800 dark:text-slate-200">{gr.teacherName}</span></div>
                        <div>Ҷадвал: {gr.schedule}</div>
                        <div className="font-mono-tabular">Шумораи донишҷӯён: {count}</div>
                      </div>
                    </div>
                    <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                      <button
                        type="button"
                        onClick={() => openEditGroup(gr)}
                        className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>Таҳрир</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setDeleteConfirm({
                            kind: 'group',
                            id: gr.id,
                            label: gr.name,
                          })
                        }
                        className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Ҳазф</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* TAB 5: ELECTRONIC JOURNAL & MONTHLY REPORT */}
        {activeTab === 'journal' && (
          <AdminJournalView center={center} groups={groups} students={students} />
        )}

        {/* TAB 6: REPORTS & EXPORT */}
        {activeTab === 'reports' && (
          <ReportsWorkspace
            role="admin"
            currentUser={currentUser}
            center={center}
            groups={groups}
            students={students}
            submissions={submissions}
          />
        )}

        {/* TAB 7: TEST RESULTS */}
        {activeTab === 'results' && (
          <div className="space-y-5">
            <div>
              <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
                Натиҷаҳои тестҳои марказ
              </h1>
              <p className="text-sm text-slate-500 dark:text-slate-400 font-mono-tabular">
                Ҳамагӣ {submissions.length} супориш · Миёна: {averageTestScore}%
              </p>
            </div>

            <div className="flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Ҷустуҷӯи донишҷӯ ё номи тест..."
                  className="w-full min-h-[44px] pl-10 pr-4 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0943FF]"
                />
              </div>
              <select
                value={courseFilter}
                onChange={(e) => setCourseFilter(e.target.value)}
                className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] text-sm text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-[#0943FF]"
              >
                <option value="all">Ҳамаи курсҳо</option>
                {coursesList.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>

            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden">
              {filteredSubmissions.length === 0 ? (
                <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
                  Натиҷаи тестҳо ёфт нашуд.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-900/40">
                        <th className="py-3 px-4 font-medium">Донишҷӯ</th>
                        <th className="py-3 px-4 font-medium">Тест</th>
                        <th className="py-3 px-4 font-medium">Курс</th>
                        <th className="py-3 px-4 font-medium">Ҳолат</th>
                        <th className="py-3 px-4 text-right font-medium">Хол / Фоиз</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {filteredSubmissions.map((sub) => (
                        <tr key={sub.id}>
                          <td className="py-3.5 px-4 font-medium text-slate-900 dark:text-white">
                            {sub.studentName}
                          </td>
                          <td className="py-3.5 px-4 text-slate-600 dark:text-slate-300">
                            {sub.testTitle}
                          </td>
                          <td className="py-3.5 px-4 text-xs text-slate-600 dark:text-slate-400">
                            {sub.course}
                          </td>
                          <td className="py-3.5 px-4 text-xs">
                            <span
                              className={
                                sub.status === 'graded'
                                  ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                                  : 'text-amber-700 dark:text-amber-400 font-medium'
                              }
                            >
                              {sub.status === 'graded' ? 'Баҳогузорӣ шуд' : 'Интизори санҷиш'}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono-tabular font-semibold text-slate-900 dark:text-white">
                            {sub.totalScore}/{sub.maxScore} · {sub.percentage}%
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

      {/* Mobile Bottom Tab Navigation */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-[#0B1120]/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 flex items-center overflow-x-auto h-16 px-1">
        {navItems.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`flex-1 min-w-[64px] flex flex-col items-center justify-center gap-1 min-h-[44px] px-1 text-[10px] font-medium transition-colors whitespace-nowrap ${
                active
                  ? 'text-[#0943FF] dark:text-[#60A5FA] font-semibold'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {item.icon}
              <span className="truncate max-w-[64px]">{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>

      {/* Modal: Student Add/Edit */}
      {studentModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 p-6 space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between gap-4">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                {editingStudent ? 'Таҳрири донишҷӯ' : 'Иловаи донишҷӯи нав'}
              </h3>
              <button
                type="button"
                onClick={() => setStudentModalOpen(false)}
                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveStudent} className="space-y-4">
              <div className="space-y-1.5">
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">
                  Ному насаб
                </label>
                <input
                  type="text"
                  required
                  maxLength={BLUEPRINT_LIMITS.NAME_MAX}
                  value={stFullName}
                  onChange={(e) => setStFullName(e.target.value)}
                  className="w-full min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">
                  Почтаи электронӣ
                </label>
                <input
                  type="email"
                  required
                  disabled={!!editingStudent}
                  maxLength={BLUEPRINT_LIMITS.EMAIL_MAX}
                  value={stEmail}
                  onChange={(e) => setStEmail(e.target.value)}
                  className="w-full min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 disabled:opacity-60 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">
                  Телефон
                </label>
                <input
                  type="text"
                  required
                  maxLength={BLUEPRINT_LIMITS.PHONE_MAX}
                  value={stPhone}
                  onChange={(e) => setStPhone(e.target.value)}
                  className="w-full min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm font-mono-tabular text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">
                  Гурӯҳ
                </label>
                <select
                  required
                  value={stGroupId}
                  onChange={(e) => setStGroupId(e.target.value)}
                  className="w-full min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100"
                >
                  {groups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name} ({g.course})
                    </option>
                  ))}
                </select>
              </div>
              {!editingStudent && (
                <>
                  <div className="space-y-1.5">
                    <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">
                      Рамзи муваққатӣ
                    </label>
                    <input
                      type="text"
                      required={!stUidInput.trim()}
                      minLength={stUidInput.trim() ? undefined : 6}
                      value={stPassword}
                      onChange={(e) => setStPassword(e.target.value)}
                      className="w-full min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm font-mono-tabular text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">
                      Firebase UID (ихтиёрӣ)
                    </label>
                    <input
                      type="text"
                      value={stUidInput}
                      onChange={(e) => setStUidInput(e.target.value)}
                      placeholder="Агар дар Firebase Console сохта шуда бошад"
                      className="w-full min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm font-mono-tabular text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </>
              )}
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setStudentModalOpen(false)}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap"
                >
                  Бекор кардан
                </button>
                <button
                  type="submit"
                  disabled={savingStudent}
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-[#0943FF] hover:bg-[#0132AB] text-white text-sm font-semibold disabled:opacity-60 whitespace-nowrap"
                >
                  {savingStudent ? 'Сабт...' : 'Сабт кардан'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Teacher Add/Edit */}
      {teacherModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 p-6 space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between gap-4">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                {editingTeacher ? 'Таҳрири омӯзгор' : 'Иловаи омӯзгори нав'}
              </h3>
              <button
                type="button"
                onClick={() => setTeacherModalOpen(false)}
                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveTeacher} className="space-y-4">
              <div className="space-y-1.5">
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">
                  Ному насаб
                </label>
                <input
                  type="text"
                  required
                  maxLength={BLUEPRINT_LIMITS.NAME_MAX}
                  value={trFullName}
                  onChange={(e) => setTrFullName(e.target.value)}
                  className="w-full min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">
                  Почтаи электронӣ
                </label>
                <input
                  type="email"
                  required
                  disabled={!!editingTeacher}
                  maxLength={BLUEPRINT_LIMITS.EMAIL_MAX}
                  value={trEmail}
                  onChange={(e) => setTrEmail(e.target.value)}
                  className="w-full min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 disabled:opacity-60 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">
                  Телефон
                </label>
                <input
                  type="text"
                  required
                  maxLength={BLUEPRINT_LIMITS.PHONE_MAX}
                  value={trPhone}
                  onChange={(e) => setTrPhone(e.target.value)}
                  className="w-full min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm font-mono-tabular text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">
                  Курсҳо
                </label>
                <div className="flex flex-wrap gap-2">
                  {coursesList.map((c) => {
                    const selected = trCourses.includes(c);
                    return (
                      <button
                        key={c}
                        type="button"
                        onClick={() => toggleTeacherCourse(c)}
                        className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                          selected
                            ? 'bg-[#0943FF] border-[#0943FF] text-white'
                            : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {c}
                      </button>
                    );
                  })}
                </div>
              </div>
              {!editingTeacher && (
                <>
                  <div className="space-y-1.5">
                    <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">
                      Рамзи муваққатӣ
                    </label>
                    <input
                      type="text"
                      required={!trUidInput.trim()}
                      minLength={trUidInput.trim() ? undefined : 6}
                      value={trPassword}
                      onChange={(e) => setTrPassword(e.target.value)}
                      className="w-full min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm font-mono-tabular text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">
                      Firebase UID (ихтиёрӣ)
                    </label>
                    <input
                      type="text"
                      value={trUidInput}
                      onChange={(e) => setTrUidInput(e.target.value)}
                      placeholder="Агар дар Firebase Console сохта шуда бошад"
                      className="w-full min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm font-mono-tabular text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </>
              )}
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setTeacherModalOpen(false)}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap"
                >
                  Бекор кардан
                </button>
                <button
                  type="submit"
                  disabled={savingTeacher}
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-[#0943FF] hover:bg-[#0132AB] text-white text-sm font-semibold disabled:opacity-60 whitespace-nowrap"
                >
                  {savingTeacher ? 'Сабт...' : 'Сабт кардан'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Group Add/Edit */}
      {groupModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 p-6 space-y-5">
            <div className="flex items-center justify-between gap-4">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                {editingGroup ? 'Таҳрири гурӯҳ' : 'Эҷоди гурӯҳи нав'}
              </h3>
              <button
                type="button"
                onClick={() => setGroupModalOpen(false)}
                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveGroup} className="space-y-4">
              <div className="space-y-1.5">
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">
                  Номи гурӯҳ
                </label>
                <input
                  type="text"
                  required
                  maxLength={BLUEPRINT_LIMITS.NAME_MAX}
                  value={grName}
                  onChange={(e) => setGrName(e.target.value)}
                  placeholder="English Intermediate B1"
                  className="w-full min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">
                  Курс
                </label>
                <select
                  value={grCourse}
                  onChange={(e) => setGrCourse(e.target.value)}
                  className="w-full min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100"
                >
                  {coursesList.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">
                  Омӯзгор
                </label>
                <select
                  required
                  value={grTeacherId}
                  onChange={(e) => setGrTeacherId(e.target.value)}
                  className="w-full min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100"
                >
                  {teachers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.fullName} ({t.courses.join(', ')})
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">
                  Ҷадвали дарсҳо
                </label>
                <input
                  type="text"
                  maxLength={BLUEPRINT_LIMITS.SCHEDULE_MAX}
                  value={grSchedule}
                  onChange={(e) => setGrSchedule(e.target.value)}
                  className="w-full min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setGroupModalOpen(false)}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap"
                >
                  Бекор кардан
                </button>
                <button
                  type="submit"
                  disabled={savingGroup}
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-[#0943FF] hover:bg-[#0132AB] text-white text-sm font-semibold disabled:opacity-60 whitespace-nowrap"
                >
                  {savingGroup ? 'Сабт...' : 'Сабт кардан'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirm Delete Modal */}
      {deleteConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 p-6 space-y-4">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">
              Тасдиқи ҳазф
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Оё шумо мутмаин ҳастед, ки мехоҳед «{deleteConfirm.label}»-ро ҳазф кунед?
            </p>
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setDeleteConfirm(null)}
                className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-300"
              >
                Не, бекор кун
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-semibold"
              >
                Бале, ҳазф шавад
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
