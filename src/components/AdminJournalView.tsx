import { useEffect, useMemo, useState } from 'react';
import {
  collection,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  Calendar,
  Download,
  Save,
  Database,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { db, OperationType, handleFirestoreError } from '../firebase';
import {
  ATTENDANCE_LABELS_TG,
  AttendanceRecord,
  AttendanceStatus,
  BLUEPRINT_LIMITS,
  Center,
  GradeRecord,
  Group,
  Student,
} from '../types';
import {
  exportDailyJournalToExcel,
  exportMonthlyGroupJournalToExcel,
  MonthlyReportRow,
} from '../utils/excelExport';
import { seedDemoAttendanceAndGradesForCenter } from '../utils/demoData';

interface AdminJournalViewProps {
  center: Center;
  groups: Group[];
  students: Student[];
}

interface DraftRow {
  status: AttendanceStatus;
  score: string;
  comment: string;
}

export function AdminJournalView({
  center,
  groups,
  students,
}: AdminJournalViewProps) {
  const [subTab, setSubTab] = useState<'daily' | 'monthly'>('daily');
  const [selectedGroupId, setSelectedGroupId] = useState<string>(groups[0]?.id ?? '');
  const [selectedDate, setSelectedDate] = useState<string>(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [selectedMonth, setSelectedMonth] = useState<string>(() =>
    new Date().toISOString().slice(0, 7)
  );

  const [groupAttendance, setGroupAttendance] = useState<AttendanceRecord[]>([]);
  const [groupGrades, setGroupGrades] = useState<GradeRecord[]>([]);
  const [draftRows, setDraftRows] = useState<Record<string, DraftRow>>({});
  const [saving, setSaving] = useState(false);
  const [seedingJournal, setSeedingJournal] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    if (!selectedGroupId && groups.length > 0) {
      setSelectedGroupId(groups[0].id);
    }
  }, [groups, selectedGroupId]);

  useEffect(() => {
    if (!selectedGroupId) {
      setGroupAttendance([]);
      setGroupGrades([]);
      return;
    }

    const unsubAtt = onSnapshot(
      query(
        collection(db, 'attendance'),
        where('centerId', '==', center.id),
        where('groupId', '==', selectedGroupId)
      ),
      (snap) => {
        setGroupAttendance(snap.docs.map((d) => d.data() as AttendanceRecord));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'attendance')
    );

    const unsubGr = onSnapshot(
      query(
        collection(db, 'grades'),
        where('centerId', '==', center.id),
        where('groupId', '==', selectedGroupId)
      ),
      (snap) => {
        setGroupGrades(snap.docs.map((d) => d.data() as GradeRecord));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'grades')
    );

    return () => {
      unsubAtt();
      unsubGr();
    };
  }, [center.id, selectedGroupId]);

  const selectedGroup = useMemo(
    () => groups.find((g) => g.id === selectedGroupId) ?? null,
    [groups, selectedGroupId]
  );

  const groupStudents = useMemo(
    () => students.filter((s) => s.groupId === selectedGroupId),
    [students, selectedGroupId]
  );

  const recentDates = useMemo(() => {
    return Array.from(new Set(groupAttendance.map((a) => a.date)))
      .sort((a, b) => b.localeCompare(a))
      .slice(0, 8);
  }, [groupAttendance]);

  const dailyAttMap = useMemo(() => {
    const map: Record<string, AttendanceRecord> = {};
    groupAttendance
      .filter((a) => a.date === selectedDate)
      .forEach((a) => {
        map[a.studentId] = a;
      });
    return map;
  }, [groupAttendance, selectedDate]);

  const dailyGradeMap = useMemo(() => {
    const map: Record<string, GradeRecord> = {};
    groupGrades
      .filter((g) => g.date === selectedDate)
      .forEach((g) => {
        map[g.studentId] = g;
      });
    return map;
  }, [groupGrades, selectedDate]);

  useEffect(() => {
    const next: Record<string, DraftRow> = {};
    for (const st of groupStudents) {
      const att = dailyAttMap[st.id];
      const gr = dailyGradeMap[st.id];
      next[st.id] = {
        status: att ? att.status : 'present',
        score: gr ? String(gr.score) : '',
        comment: gr ? gr.comment : '',
      };
    }
    setDraftRows(next);
  }, [groupStudents, dailyAttMap, dailyGradeMap]);

  const handleSaveAll = async () => {
    if (!selectedGroup || !selectedDate || groupStudents.length === 0) return;
    setFeedback(null);

    for (const st of groupStudents) {
      const row = draftRows[st.id];
      if (row && row.score.trim() !== '') {
        const val = Number(row.score);
        if (Number.isNaN(val) || val < 0 || val > 100) {
          setFeedback({
            type: 'error',
            text: `Баҳои «${st.fullName}» бояд аз 0 то 100 бошад.`,
          });
          return;
        }
      }
    }

    setSaving(true);
    try {
      const batch = writeBatch(db);
      for (const st of groupStudents) {
        const row = draftRows[st.id] ?? {
          status: 'present' as AttendanceStatus,
          score: '',
          comment: '',
        };
        const docId = `${selectedGroup.id}_${st.id}_${selectedDate}`;
        const attRef = doc(db, 'attendance', docId);
        const existsAtt = Boolean(dailyAttMap[st.id]);

        if (existsAtt) {
          batch.update(attRef, {
            status: row.status,
            studentName: st.fullName,
            teacherId: selectedGroup.teacherUid,
            updatedAt: serverTimestamp(),
          });
        } else {
          batch.set(attRef, {
            id: docId,
            centerId: center.id,
            groupId: selectedGroup.id,
            studentId: st.id,
            studentUid: st.uid,
            studentName: st.fullName,
            date: selectedDate,
            status: row.status,
            teacherId: selectedGroup.teacherUid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        const gradeRef = doc(db, 'grades', docId);
        const existsGr = Boolean(dailyGradeMap[st.id]);
        if (row.score.trim() !== '') {
          const parsedScore = Math.round(Number(row.score));
          const cleanComment = row.comment.trim().slice(0, BLUEPRINT_LIMITS.NOTE_MAX);
          if (existsGr) {
            batch.update(gradeRef, {
              score: parsedScore,
              comment: cleanComment,
              studentName: st.fullName,
              teacherId: selectedGroup.teacherUid,
              updatedAt: serverTimestamp(),
            });
          } else {
            batch.set(gradeRef, {
              id: docId,
              centerId: center.id,
              groupId: selectedGroup.id,
              studentId: st.id,
              studentUid: st.uid,
              studentName: st.fullName,
              date: selectedDate,
              score: parsedScore,
              comment: cleanComment,
              teacherId: selectedGroup.teacherUid,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        } else if (existsGr) {
          batch.delete(gradeRef);
        }
      }

      await batch.commit();
      setFeedback({
        type: 'success',
        text: `Журнали санаи ${selectedDate} бо муваффақият сабт карда шуд.`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'admin_journal_save');
    } finally {
      setSaving(false);
    }
  };

  // Monthly attendance report computation
  const monthlyAttendance = useMemo(
    () => groupAttendance.filter((a) => a.date.startsWith(selectedMonth)),
    [groupAttendance, selectedMonth]
  );

  const monthlyGrades = useMemo(
    () => groupGrades.filter((g) => g.date.startsWith(selectedMonth)),
    [groupGrades, selectedMonth]
  );

  const monthlyReportRows: MonthlyReportRow[] = useMemo(() => {
    return groupStudents.map((st) => {
      const stAtt = monthlyAttendance.filter((a) => a.studentId === st.id);
      const stGr = monthlyGrades.filter((g) => g.studentId === st.id);
      const presentCount = stAtt.filter((a) => a.status === 'present').length;
      const lateCount = stAtt.filter((a) => a.status === 'late').length;
      const absentCount = stAtt.filter((a) => a.status === 'absent').length;
      const totalLessons = stAtt.length;
      const attendancePct =
        totalLessons > 0
          ? Math.round(((presentCount + lateCount) / totalLessons) * 100)
          : 0;
      const averageScore =
        stGr.length > 0
          ? Math.round(stGr.reduce((acc, g) => acc + g.score, 0) / stGr.length)
          : null;
      return {
        studentId: st.id,
        fullName: st.fullName,
        totalLessons,
        presentCount,
        lateCount,
        absentCount,
        attendancePct,
        averageScore,
      };
    });
  }, [groupStudents, monthlyAttendance, monthlyGrades]);

  const handleExportExcel = async () => {
    if (!selectedGroup) return;
    setExporting(true);
    try {
      if (subTab === 'daily') {
        await exportDailyJournalToExcel({
          group: selectedGroup,
          date: selectedDate,
          students: groupStudents,
          attendanceMap: dailyAttMap,
          gradeMap: dailyGradeMap,
        });
      } else {
        await exportMonthlyGroupJournalToExcel({
          group: selectedGroup,
          month: selectedMonth,
          reportRows: monthlyReportRows,
          attendanceRecords: monthlyAttendance,
          gradeRecords: monthlyGrades,
        });
      }
      setFeedback({
        type: 'success',
        text: 'Файли Excel (.xlsx) бо муваффақият содир карда шуд.',
      });
    } finally {
      setExporting(false);
    }
  };

  const handleSeedDemoJournal = async () => {
    setSeedingJournal(true);
    setFeedback(null);
    try {
      const count = await seedDemoAttendanceAndGradesForCenter(center.id);
      setFeedback({
        type: 'success',
        text: `Барои 5 дарси охирини донишҷӯён ${count} сабти давомот ва баҳо илова карда шуд.`,
      });
    } finally {
      setSeedingJournal(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            Журнал ва ҳисоботи давомот
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Назорат ва таҳрири журнали гурӯҳҳо, ҳисоботи моҳона ва содирот ба Excel
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleSeedDemoJournal}
            disabled={seedingJournal || students.length === 0}
            className="min-h-[42px] inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F172A] hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-800 dark:text-slate-200 disabled:opacity-50 whitespace-nowrap"
          >
            <Database className="w-4 h-4 text-[#0943FF] dark:text-[#60A5FA]" />
            <span>{seedingJournal ? 'Пуркунӣ...' : 'Намунаи 5 дарс'}</span>
          </button>

          <button
            type="button"
            onClick={handleExportExcel}
            disabled={exporting || !selectedGroup || groupStudents.length === 0}
            className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F172A] hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100 disabled:opacity-50 whitespace-nowrap"
          >
            <Download className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <span>{exporting ? 'Содирот...' : 'Содирот ба Excel'}</span>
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

      {/* Segmented Sub-View Switch */}
      <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800/70">
        <button
          type="button"
          onClick={() => setSubTab('daily')}
          className={`min-h-[38px] px-4 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
            subTab === 'daily'
              ? 'bg-white dark:bg-[#0F172A] text-slate-900 dark:text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
          }`}
        >
          Журнали рӯзона
        </button>
        <button
          type="button"
          onClick={() => setSubTab('monthly')}
          className={`min-h-[38px] px-4 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
            subTab === 'monthly'
              ? 'bg-white dark:bg-[#0F172A] text-slate-900 dark:text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
          }`}
        >
          Ҳисоботи моҳона
        </button>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
        <div className="sm:col-span-7 space-y-1">
          <label className="block text-xs font-medium text-slate-500 dark:text-slate-400">
            Гурӯҳ
          </label>
          <select
            value={selectedGroupId}
            onChange={(e) => setSelectedGroupId(e.target.value)}
            className="w-full min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] text-sm text-slate-900 dark:text-slate-100"
          >
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name} · {g.teacherName}
              </option>
            ))}
          </select>
        </div>

        <div className="sm:col-span-5 space-y-1">
          <label className="block text-xs font-medium text-slate-500 dark:text-slate-400">
            {subTab === 'daily' ? 'Санаи дарс' : 'Моҳи ҳисобот'}
          </label>
          <div className="relative">
            <Calendar className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            {subTab === 'daily' ? (
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="w-full min-h-[44px] pl-10 pr-4 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] text-sm font-mono-tabular text-slate-900 dark:text-slate-100"
              />
            ) : (
              <input
                type="month"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="w-full min-h-[44px] pl-10 pr-4 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] text-sm font-mono-tabular text-slate-900 dark:text-slate-100"
              />
            )}
          </div>
        </div>
      </div>

      {/* DAILY JOURNAL VIEW (READ & EDIT) */}
      {subTab === 'daily' && (
        <div className="space-y-4">
          {recentDates.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="text-slate-500 dark:text-slate-400">Санаҳои сабтшуда:</span>
                {recentDates.map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setSelectedDate(d)}
                    className={`min-h-[34px] px-2.5 py-1 rounded-lg font-mono-tabular border transition-colors ${
                      selectedDate === d
                        ? 'bg-[#0943FF] border-[#0943FF] text-white font-semibold'
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F172A] text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {d}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={handleSaveAll}
                disabled={saving || groupStudents.length === 0}
                className="min-h-[42px] inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-[#0943FF] hover:bg-[#0132AB] disabled:opacity-50 text-white text-xs font-semibold whitespace-nowrap"
              >
                <Save className="w-4 h-4" />
                <span>{saving ? 'Сабт...' : 'Ҳамаро сабт кардан'}</span>
              </button>
            </div>
          )}

          {recentDates.length === 0 && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleSaveAll}
                disabled={saving || groupStudents.length === 0}
                className="min-h-[42px] inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-[#0943FF] hover:bg-[#0132AB] disabled:opacity-50 text-white text-xs font-semibold whitespace-nowrap"
              >
                <Save className="w-4 h-4" />
                <span>{saving ? 'Сабт...' : 'Ҳамаро сабт кардан'}</span>
              </button>
            </div>
          )}

          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden">
            {groupStudents.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">
                Дар ин гурӯҳ донишҷӯ нест.
              </div>
            ) : (
              <>
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-900/40">
                        <th className="py-3 px-4 font-medium">Донишҷӯ</th>
                        <th className="py-3 px-4 font-medium">Давомот</th>
                        <th className="py-3 px-4 font-medium w-32">Баҳо (0–100)</th>
                        <th className="py-3 px-4 font-medium">Шарҳ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {groupStudents.map((st) => {
                        const row = draftRows[st.id] ?? {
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
                                      setDraftRows((prev) => ({
                                        ...prev,
                                        [st.id]: { ...row, status },
                                      }))
                                    }
                                    className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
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
                            </td>
                            <td className="py-3.5 px-4">
                              <input
                                type="number"
                                min={0}
                                max={100}
                                placeholder="0–100"
                                value={row.score}
                                onChange={(e) =>
                                  setDraftRows((prev) => ({
                                    ...prev,
                                    [st.id]: { ...row, score: e.target.value },
                                  }))
                                }
                                className="w-24 min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm font-mono-tabular text-slate-900 dark:text-slate-100"
                              />
                            </td>
                            <td className="py-3.5 px-4">
                              <input
                                type="text"
                                maxLength={BLUEPRINT_LIMITS.NOTE_MAX}
                                placeholder="Шарҳ..."
                                value={row.comment}
                                onChange={(e) =>
                                  setDraftRows((prev) => ({
                                    ...prev,
                                    [st.id]: { ...row, comment: e.target.value },
                                  }))
                                }
                                className="w-full min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100"
                              />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
                  {groupStudents.map((st) => {
                    const row = draftRows[st.id] ?? {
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
                                setDraftRows((prev) => ({
                                  ...prev,
                                  [st.id]: { ...row, status },
                                }))
                              }
                              className={`min-h-[40px] px-2 py-1.5 rounded-xl text-xs font-medium border ${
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
                            placeholder="Баҳо"
                            value={row.score}
                            onChange={(e) =>
                              setDraftRows((prev) => ({
                                ...prev,
                                [st.id]: { ...row, score: e.target.value },
                              }))
                            }
                            className="w-24 min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm font-mono-tabular"
                          />
                          <input
                            type="text"
                            placeholder="Шарҳ..."
                            value={row.comment}
                            onChange={(e) =>
                              setDraftRows((prev) => ({
                                ...prev,
                                [st.id]: { ...row, comment: e.target.value },
                              }))
                            }
                            className="flex-1 min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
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

      {/* MONTHLY ATTENDANCE REPORT VIEW */}
      {subTab === 'monthly' && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden">
          {monthlyReportRows.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              Дар ин гурӯҳ донишҷӯ ёфт нашуд.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-900/40">
                    <th className="py-3 px-4 font-medium">Донишҷӯ</th>
                    <th className="py-3 px-4 text-right font-medium">Дарсҳо</th>
                    <th className="py-3 px-4 text-right font-medium">Ҳозир</th>
                    <th className="py-3 px-4 text-right font-medium">Дермонда</th>
                    <th className="py-3 px-4 text-right font-medium">Ғоиб</th>
                    <th className="py-3 px-4 text-right font-medium">Давомот</th>
                    <th className="py-3 px-4 text-right font-medium">Баҳои миёна</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {monthlyReportRows.map((row) => (
                    <tr key={row.studentId}>
                      <td className="py-3.5 px-4 font-medium text-slate-900 dark:text-white">
                        {row.fullName}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono-tabular text-slate-600 dark:text-slate-300">
                        {row.totalLessons}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono-tabular text-emerald-700 dark:text-emerald-400">
                        {row.presentCount}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono-tabular text-amber-700 dark:text-amber-400">
                        {row.lateCount}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono-tabular text-red-700 dark:text-red-400">
                        {row.absentCount}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono-tabular font-bold text-[#0943FF] dark:text-[#60A5FA]">
                        {row.attendancePct}%
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono-tabular font-semibold text-slate-900 dark:text-white">
                        {row.averageScore !== null ? `${row.averageScore}/100` : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
