import React, { useEffect, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  setDoc,
  updateDoc,
  serverTimestamp,
  query,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  Building2,
  Plus,
  UserPlus,
  Power,
  ArrowRight,
  Database,
  CheckCircle2,
  AlertCircle,
  X,
  Shield,
  KeyRound,
} from 'lucide-react';
import {
  db,
  createSecondaryAuthUser,
  generateInviteCode,
  sanitizeId,
  OperationType,
  handleFirestoreError,
} from '../firebase';
import {
  AuthInvite,
  Center,
  DEFAULT_COURSES,
  UserAccount,
  BLUEPRINT_LIMITS,
} from '../types';
import { seedCambridgeDemoData, DEMO_DEFAULT_PASSWORD } from '../utils/demoData';
import { HamkorLogo } from './HamkorLogo';

interface SuperAdminPanelProps {
  currentUser: UserAccount;
  onEnterCenterAdmin: (center: Center) => void;
}

export function SuperAdminPanel({
  currentUser,
  onEnterCenterAdmin,
}: SuperAdminPanelProps) {
  const [centers, setCenters] = useState<Center[]>([]);
  const [admins, setAdmins] = useState<UserAccount[]>([]);
  const [invites, setInvites] = useState<AuthInvite[]>([]);
  const [loading, setLoading] = useState(true);

  const [showCreateCenter, setShowCreateCenter] = useState(false);
  const [centerName, setCenterName] = useState('');
  const [coursesInput, setCoursesInput] = useState(DEFAULT_COURSES.join(', '));
  const [savingCenter, setSavingCenter] = useState(false);

  const [adminModalCenter, setAdminModalCenter] = useState<Center | null>(null);
  const [adminFullName, setAdminFullName] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPhone, setAdminPhone] = useState('');
  const [adminPassword, setAdminPassword] = useState('Cambridge2026!');
  const [adminUidInput, setAdminUidInput] = useState('');
  const [savingAdmin, setSavingAdmin] = useState(false);

  const [seeding, setSeeding] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    const unsubCenters = onSnapshot(
      collection(db, 'centers'),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as Center);
        list.sort((a, b) => a.name.localeCompare(b.name));
        setCenters(list);
        setLoading(false);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'centers')
    );

    const unsubAdmins = onSnapshot(
      query(collection(db, 'users'), where('role', '==', 'admin')),
      (snap) => {
        setAdmins(snap.docs.map((d) => d.data() as UserAccount));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'users')
    );

    const unsubInvites = onSnapshot(
      query(collection(db, 'auth_invites'), where('used', '==', false)),
      (snap) => {
        setInvites(snap.docs.map((d) => d.data() as AuthInvite));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'auth_invites')
    );

    return () => {
      unsubCenters();
      unsubAdmins();
      unsubInvites();
    };
  }, []);

  const handleCreateCenter = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const trimmedName = centerName.trim().slice(0, BLUEPRINT_LIMITS.NAME_MAX);
    if (trimmedName.length < 2) {
      setFeedback({ type: 'error', text: 'Номи марказ бояд ҳадди ақал 2 ҳарф бошад.' });
      return;
    }

    const courses = coursesInput
      .split(',')
      .map((c) => c.trim())
      .filter((c) => c.length > 0)
      .slice(0, BLUEPRINT_LIMITS.COURSES_MAX);

    if (courses.length === 0) {
      setFeedback({ type: 'error', text: 'Ҳадди ақал як курс ворид намоед.' });
      return;
    }

    const slug = sanitizeId(trimmedName) || `center_${Date.now()}`;
    setSavingCenter(true);
    try {
      await setDoc(doc(db, 'centers', slug), {
        id: slug,
        name: trimmedName,
        courses,
        isActive: true,
        adminEmail: '',
        createdBy: currentUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setCenterName('');
      setCoursesInput(DEFAULT_COURSES.join(', '));
      setShowCreateCenter(false);
      setFeedback({
        type: 'success',
        text: `Маркази «${trimmedName}» бо муваффақият эҷод карда шуд.`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `centers/${slug}`);
    } finally {
      setSavingCenter(false);
    }
  };

  const handleToggleCenterActive = async (center: Center) => {
    setFeedback(null);
    try {
      await updateDoc(doc(db, 'centers', center.id), {
        isActive: !center.isActive,
        updatedAt: serverTimestamp(),
      });
      setFeedback({
        type: 'success',
        text: center.isActive
          ? `Маркази «${center.name}» ғайрифаъол карда шуд.`
          : `Маркази «${center.name}» фаъол карда шуд.`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `centers/${center.id}`);
    }
  };

  const handleCreateAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminModalCenter) return;
    setFeedback(null);

    const fullName = adminFullName.trim().slice(0, BLUEPRINT_LIMITS.NAME_MAX);
    const email = adminEmail.trim().toLowerCase().slice(0, BLUEPRINT_LIMITS.EMAIL_MAX);
    const phone = adminPhone.trim().slice(0, BLUEPRINT_LIMITS.PHONE_MAX);
    const manualUid = adminUidInput.trim();

    if (fullName.length < 2 || !email.includes('@')) {
      setFeedback({
        type: 'error',
        text: 'Лутфан номи пурра ва почтаи дурустро ворид кунед.',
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

    if (!manualUid && adminPassword.length < 6) {
      setFeedback({
        type: 'error',
        text: 'Рамзи муваққатӣ бояд ҳадди ақал 6 аломат бошад (ё Firebase UID-ро ворид намоед).',
      });
      return;
    }

    setSavingAdmin(true);
    try {
      let resolvedUid: string | null = manualUid || null;
      let alreadyExisted = false;

      if (!resolvedUid) {
        const authRes = await createSecondaryAuthUser(email, adminPassword);
        resolvedUid = authRes.uid;
        alreadyExisted = Boolean(authRes.alreadyExisted);

        if (!resolvedUid && authRes.errorCode === 'auth/operation-not-allowed') {
          setFeedback({
            type: 'error',
            text: 'Дар Firebase Console → Authentication → Sign-in method усули Email/Password-ро фаъол намоед ё Firebase UID-и корбарро ворид кунед.',
          });
          return;
        }

        if (!resolvedUid && authRes.errorCode === 'auth/email-already-in-use') {
          const inviteCode = generateInviteCode('CA');
          const batch = writeBatch(db);
          batch.set(doc(db, 'auth_invites', inviteCode), {
            inviteCode,
            centerId: adminModalCenter.id,
            centerName: adminModalCenter.name,
            role: 'admin',
            fullName,
            targetEmail: email,
            used: false,
            createdBy: currentUser.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          batch.update(doc(db, 'centers', adminModalCenter.id), {
            adminEmail: email,
            updatedAt: serverTimestamp(),
          });
          await batch.commit();

          setAdminModalCenter(null);
          setAdminFullName('');
          setAdminEmail('');
          setAdminPhone('');
          setAdminUidInput('');
          setFeedback({
            type: 'success',
            text: `Почтаи ${email} аллакай дар Firebase Authentication вуҷуд дорад. Рамзи пайвастшавӣ сохта шуд: ${inviteCode}. Маъмур ҳангоми воридшавӣ метавонад ин рамзро ворид кунад ё UID-и худро ба шумо диҳад.`,
          });
          return;
        }

        if (!resolvedUid) {
          setFeedback({
            type: 'error',
            text: 'Эҷоди ҳисоби корбар муяссар нашуд.',
          });
          return;
        }
      }

      const batch = writeBatch(db);
      batch.set(doc(db, 'users', resolvedUid), {
        uid: resolvedUid,
        email,
        fullName,
        phone,
        role: 'admin',
        centerId: adminModalCenter.id,
        isActive: true,
        mustChangePassword: !manualUid && !alreadyExisted,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'centers', adminModalCenter.id), {
        adminEmail: email,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();

      setAdminModalCenter(null);
      setAdminFullName('');
      setAdminEmail('');
      setAdminPhone('');
      setAdminUidInput('');
      setFeedback({
        type: 'success',
        text: `Маъмур (${fullName}) барои маркази «${adminModalCenter.name}» бо муваффақият пайваст карда шуд.`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'users');
    } finally {
      setSavingAdmin(false);
    }
  };

  const handleDeleteInvite = async (inviteCode: string) => {
    try {
      await deleteDoc(doc(db, 'auth_invites', inviteCode));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `auth_invites/${inviteCode}`);
    }
  };

  const handleSeedDemo = async () => {
    setSeeding(true);
    setFeedback(null);
    try {
      const res = await seedCambridgeDemoData(currentUser.uid);
      if (res.emailPasswordDisabled) {
        setFeedback({
          type: 'success',
          text: 'Маълумоти намунавӣ (3 омӯзгор, 6 гурӯҳ, 8 донишҷӯ, 5 тест) сабт шуд. Эзоҳ: барои воридшавии омӯзгорон ва донишҷӯён дар Firebase Console усули Email/Password-ро фаъол кунед.',
        });
      } else {
        setFeedback({
          type: 'success',
          text: `Маълумоти намунавӣ пурра сабт шуд (${res.createdAuthUsers} ҳисоби нави воридшавӣ сохта шуд, рамзи аввала: ${DEMO_DEFAULT_PASSWORD}).`,
        });
      }
    } finally {
      setSeeding(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-8 py-6 sm:py-8 space-y-6">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2.5 text-xs font-medium text-[#0943FF] dark:text-[#60A5FA]">
            <HamkorLogo variant="auto" className="h-5" alt="HAMKOR" />
            <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">|</span>
            <Shield className="w-3.5 h-3.5" />
            <span>Идоракунии кулли низом</span>
          </div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            Марказҳои таълимӣ
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleSeedDemo}
            disabled={seeding}
            className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F172A] hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-sm font-medium transition-colors whitespace-nowrap"
          >
            <Database className="w-4 h-4 text-[#0943FF] dark:text-[#60A5FA]" />
            <span>{seeding ? 'Боркунӣ...' : 'Боркунии маълумоти намунавӣ'}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowCreateCenter(true)}
            className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#0943FF] hover:bg-[#0132AB] text-white text-sm font-semibold transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Маркази нав</span>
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
          <span className="leading-relaxed">{feedback.text}</span>
        </div>
      )}

      {/* Centers Grid */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-52 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] animate-pulse"
            />
          ))}
        </div>
      ) : centers.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-10 text-center space-y-4">
          <div className="w-12 h-12 rounded-xl bg-[#EEF4FF] dark:bg-slate-800 text-[#0943FF] dark:text-[#60A5FA] flex items-center justify-center mx-auto">
            <Building2 className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
              Ҳанӯз ягон марказ сабт нашудааст
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              Барои оғози кор «Cambridge Academy» ва маълумоти намунавиро бор кунед ё маркази нав эҷод намоед.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={handleSeedDemo}
              disabled={seeding}
              className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0943FF] hover:bg-[#0132AB] text-white text-sm font-semibold transition-colors whitespace-nowrap"
            >
              <Database className="w-4 h-4" />
              <span>Боркунии Cambridge Academy (Намуна)</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {centers.map((center) => {
            const centerAdmins = admins.filter((a) => a.centerId === center.id);
            return (
              <div
                key={center.id}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-6 flex flex-col justify-between gap-5"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <h2 className="text-lg font-bold text-slate-900 dark:text-white truncate">
                        {center.name}
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
                        ID: {center.id}
                      </p>
                    </div>
                    <span
                      className={`text-xs font-semibold shrink-0 ${
                        center.isActive
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {center.isActive ? 'Фаъол' : 'Ғайрифаъол'}
                    </span>
                  </div>

                  <div className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    <span className="font-medium text-slate-800 dark:text-slate-200">Курсҳо: </span>
                    {center.courses.join(' · ')}
                  </div>

                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400 space-y-1">
                    <div className="font-medium text-slate-700 dark:text-slate-300">
                      Маъмурони марказ ({centerAdmins.length}):
                    </div>
                    {centerAdmins.length === 0 ? (
                      <div className="text-slate-400">Ҳанӯз маъмур таъин нашудааст</div>
                    ) : (
                      centerAdmins.map((adm) => (
                        <div key={adm.uid} className="truncate">
                          {adm.fullName} · {adm.email}
                        </div>
                      ))
                    )}
                    {invites
                      .filter((inv) => inv.centerId === center.id && inv.role === 'admin')
                      .map((inv) => (
                        <div
                          key={inv.inviteCode}
                          className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-[#0943FF] dark:text-[#60A5FA] font-mono-tabular"
                        >
                          <span className="inline-flex items-center gap-1 truncate">
                            <KeyRound className="w-3 h-3 shrink-0" />
                            <span>{inv.inviteCode} ({inv.targetEmail})</span>
                          </span>
                          <button
                            type="button"
                            onClick={() => handleDeleteInvite(inv.inviteCode)}
                            className="text-slate-400 hover:text-red-500 shrink-0"
                            title="Бекор кардан"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => onEnterCenterAdmin(center)}
                    className="flex-1 min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0943FF] hover:bg-[#0132AB] text-white text-xs font-semibold transition-colors whitespace-nowrap"
                  >
                    <span>Идораи марказ</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setAdminModalCenter(center)}
                    title="Таъини маъмур"
                    className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-medium transition-colors whitespace-nowrap"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>Маъмур</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleToggleCenterActive(center)}
                    title={center.isActive ? 'Ғайрифаъол кардан' : 'Фаъол кардан'}
                    aria-label={center.isActive ? 'Ғайрифаъол кардан' : 'Фаъол кардан'}
                    className="min-h-[42px] min-w-[42px] inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition-colors"
                  >
                    <Power className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal: Create Center */}
      {showCreateCenter && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 p-6 space-y-5">
            <div className="flex items-center justify-between gap-4">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                Эҷоди маркази нав
              </h3>
              <button
                type="button"
                onClick={() => setShowCreateCenter(false)}
                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateCenter} className="space-y-4">
              <div className="space-y-1.5">
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">
                  Номи марказ
                </label>
                <input
                  type="text"
                  required
                  maxLength={BLUEPRINT_LIMITS.NAME_MAX}
                  value={centerName}
                  onChange={(e) => setCenterName(e.target.value)}
                  placeholder="Масалан: Oxford Center"
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0943FF]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">
                  Курсҳо (бо вергул ҷудо кунед)
                </label>
                <input
                  type="text"
                  required
                  value={coursesInput}
                  onChange={(e) => setCoursesInput(e.target.value)}
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0943FF]"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateCenter(false)}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  Бекор кардан
                </button>
                <button
                  type="submit"
                  disabled={savingCenter}
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-[#0943FF] hover:bg-[#0132AB] text-white text-sm font-semibold disabled:opacity-60 whitespace-nowrap"
                >
                  {savingCenter ? 'Сабт...' : 'Эҷод кардан'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Create First Admin */}
      {adminModalCenter && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 p-6 space-y-5">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                  Таъини маъмури марказ
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {adminModalCenter.name}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAdminModalCenter(null)}
                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateAdmin} className="space-y-4">
              <div className="space-y-1.5">
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">
                  Ному насаб
                </label>
                <input
                  type="text"
                  required
                  maxLength={BLUEPRINT_LIMITS.NAME_MAX}
                  value={adminFullName}
                  onChange={(e) => setAdminFullName(e.target.value)}
                  placeholder="Рустам Валиев"
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0943FF]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">
                  Почтаи электронӣ
                </label>
                <input
                  type="email"
                  required
                  maxLength={BLUEPRINT_LIMITS.EMAIL_MAX}
                  value={adminEmail}
                  onChange={(e) => setAdminEmail(e.target.value)}
                  placeholder="admin@cambridge.tj"
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0943FF]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">
                  Рақами телефон
                </label>
                <input
                  type="text"
                  maxLength={BLUEPRINT_LIMITS.PHONE_MAX}
                  value={adminPhone}
                  onChange={(e) => setAdminPhone(e.target.value)}
                  placeholder="+992 90 000 0000"
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0943FF]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">
                  Рамзи муваққатӣ
                </label>
                <input
                  type="text"
                  required={!adminUidInput.trim()}
                  minLength={adminUidInput.trim() ? undefined : 6}
                  value={adminPassword}
                  onChange={(e) => setAdminPassword(e.target.value)}
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm font-mono-tabular text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0943FF]"
                />
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Агар корбар аллакай дар Firebase Console сохта шуда бошад, рамзи ӯро ё Firebase UID-и поёнро ворид намоед.
                </p>
              </div>

              <div className="space-y-1.5">
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">
                  Firebase UID (ихтиёрӣ)
                </label>
                <input
                  type="text"
                  value={adminUidInput}
                  onChange={(e) => setAdminUidInput(e.target.value)}
                  placeholder="Масалан: xYz123AbC..."
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm font-mono-tabular text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0943FF]"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setAdminModalCenter(null)}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  Бекор кардан
                </button>
                <button
                  type="submit"
                  disabled={savingAdmin}
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-[#0943FF] hover:bg-[#0132AB] text-white text-sm font-semibold disabled:opacity-60 whitespace-nowrap"
                >
                  {savingAdmin ? 'Сабт...' : 'Таъин кардан'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
