import React, { useState } from 'react';
import {
  User,
  linkWithPopup,
  sendEmailVerification,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import {
  Copy,
  Check,
  RefreshCw,
  LogOut,
  AlertCircle,
  CheckCircle2,
  MailCheck,
} from 'lucide-react';
import {
  auth,
  BOOTSTRAP_SUPER_ADMIN_EMAIL,
  db,
  buildFirestoreErrorInfo,
  googleProvider,
  OperationType,
} from '../firebase';
import { AuthInvite } from '../types';
import { HamkorLogo } from './HamkorLogo';

interface PendingLinkViewProps {
  firebaseUser: User;
  onLinked: () => Promise<void>;
}

export function PendingLinkView({ firebaseUser, onLinked }: PendingLinkViewProps) {
  const [inviteCode, setInviteCode] = useState('');
  const [copiedUid, setCopiedUid] = useState(false);
  const [linking, setLinking] = useState(false);
  const [rechecking, setRechecking] = useState(false);
  const [sendingVerification, setSendingVerification] = useState(false);
  const [googleVerifying, setGoogleVerifying] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const isBootstrapSuperAdminEmail =
    (firebaseUser.email || '').trim().toLowerCase() === BOOTSTRAP_SUPER_ADMIN_EMAIL;

  const handleCopyUid = async () => {
    try {
      await navigator.clipboard.writeText(firebaseUser.uid);
      setCopiedUid(true);
      setTimeout(() => setCopiedUid(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleRecheck = async () => {
    setErrorMsg(null);
    setRechecking(true);
    try {
      await firebaseUser.reload();
      await firebaseUser.getIdToken(true);
      await onLinked();
    } catch {
      setErrorMsg('Ҳолати ҳисоб санҷида нашуд. Лутфан дубора кӯшиш кунед.');
    } finally {
      setRechecking(false);
    }
  };

  const handleSendVerification = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setSendingVerification(true);
    try {
      await sendEmailVerification(firebaseUser);
      setSuccessMsg(
        'Паёми тасдиқ ба почтаи электронии шумо фиристода шуд. Пас аз пахши пайванд дар почта тугмаи «Дубора санҷидан»-ро пахш кунед.'
      );
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code: unknown }).code)
          : '';
      if (code === 'auth/too-many-requests') {
        setErrorMsg('Паём аллакай фиристода шудааст. Лутфан пас аз чанд дақиқа дубора кӯшиш кунед.');
      } else {
        setErrorMsg('Фиристодани паёми тасдиқ имконнопазир шуд.');
      }
    } finally {
      setSendingVerification(false);
    }
  };

  const handleGoogleVerify = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setGoogleVerifying(true);
    try {
      try {
        await linkWithPopup(firebaseUser, googleProvider);
      } catch (linkErr: unknown) {
        const code =
          typeof linkErr === 'object' && linkErr !== null && 'code' in linkErr
            ? String((linkErr as { code: unknown }).code)
            : '';
        if (
          code === 'auth/credential-already-in-use' ||
          code === 'auth/email-already-in-use' ||
          code === 'auth/provider-already-linked'
        ) {
          await signInWithPopup(auth, googleProvider);
        } else {
          throw linkErr;
        }
      }
      if (auth.currentUser) {
        await auth.currentUser.reload();
        await auth.currentUser.getIdToken(true);
      }
      await onLinked();
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code: unknown }).code)
          : '';
      if (code !== 'auth/popup-closed-by-user') {
        setErrorMsg('Тасдиқ тавассути Google анҷом наёфт. Лутфан дубора кӯшиш кунед.');
      }
    } finally {
      setGoogleVerifying(false);
    }
  };

  const handleClaimInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const code = inviteCode.trim();
    if (code === firebaseUser.uid) {
      setErrorMsg(
        'Шумо Firebase UID-и худро ворид кардед, на рамзи пайвастшавиро. Рамзи пайвастшавӣ аз маъмур гирифта мешавад (масалан: CA_...). Агар шумо UID-ро ба маъмур додед, пас аз сабти он тугмаи «Дубора санҷидан»-ро пахш кунед.'
      );
      return;
    }

    if (code.length < 8) {
      setErrorMsg('Рамзи пайвастшавӣ бояд на камтар аз 8 аломат бошад.');
      return;
    }

    setLinking(true);
    let inviteSnap;
    try {
      const inviteRef = doc(db, 'auth_invites', code);
      inviteSnap = await getDoc(inviteRef);
    } catch (err) {
      const info = buildFirestoreErrorInfo(err, OperationType.GET, `auth_invites/${code}`);
      console.error('Invite lookup error:', JSON.stringify(info));
      setErrorMsg('Рамзи пайвастшавӣ санҷида нашуд. Лутфан дурустии рамзро бо маъмури марказ санҷед.');
      setLinking(false);
      return;
    }

    if (!inviteSnap.exists()) {
      setErrorMsg('Рамзи пайвастшавӣ ёфт нашуд. Лутфан рамзи дақиқи CA_... -ро аз маъмур санҷед.');
      setLinking(false);
      return;
    }

    const invite = inviteSnap.data() as AuthInvite;
    if (invite.used) {
      setErrorMsg('Ин рамзи пайвастшавӣ аллакай истифода шудааст.');
      setLinking(false);
      return;
    }

    try {
      const inviteRef = doc(db, 'auth_invites', code);
      const email = (firebaseUser.email || invite.targetEmail).trim().toLowerCase();
      const batch = writeBatch(db);
      batch.set(doc(db, 'users', firebaseUser.uid), {
        uid: firebaseUser.uid,
        email,
        fullName: invite.fullName || firebaseUser.displayName || 'Корбар',
        phone: '',
        role: invite.role,
        centerId: invite.centerId,
        isActive: true,
        mustChangePassword: false,
        ...(invite.linkedRecordId ? { linkedRecordId: invite.linkedRecordId } : {}),
        inviteCode: code,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      batch.update(inviteRef, {
        used: true,
        claimedByUid: firebaseUser.uid,
        updatedAt: serverTimestamp(),
      });

      if (invite.linkedRecordId && invite.role === 'teacher') {
        batch.update(doc(db, 'teachers', invite.linkedRecordId), {
          uid: firebaseUser.uid,
          updatedAt: serverTimestamp(),
        });
      } else if (invite.linkedRecordId && invite.role === 'student') {
        batch.update(doc(db, 'students', invite.linkedRecordId), {
          uid: firebaseUser.uid,
          updatedAt: serverTimestamp(),
        });
      }

      await batch.commit();
      setSuccessMsg('Ҳисоби шумо бо муваффақият ба марказ пайваст карда шуд.');
      await onLinked();
    } catch (err) {
      const info = buildFirestoreErrorInfo(err, OperationType.WRITE, `auth_invites/${code}`);
      console.error('Invite claim error:', JSON.stringify(info));
      setErrorMsg('Пайвасткунӣ иҷро нашуд. Лутфан рамзро санҷед ё ба маъмури марказ муроҷиат кунед.');
    } finally {
      setLinking(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#F7F9FC] dark:bg-[#070B14] p-4">
      <div className="w-full max-w-md bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 space-y-6">
        <div className="flex items-center justify-between gap-4">
          <HamkorLogo variant="auto" className="h-7" alt="HAMKOR" />
          <button
            type="button"
            onClick={() => signOut(auth)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 px-3 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            Баромадан
          </button>
        </div>

        <div className="space-y-1.5">
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            Пайвасткунии ҳисоб ба марказ
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            {isBootstrapSuperAdminEmail && !firebaseUser.emailVerified
              ? 'Шумо бо почтаи Роҳбари кулл ворид шудед, аммо почта ҳанӯз тасдиқ нашудааст. Тавассути Google тасдиқ кунед ё паёми тасдиқи почтаро фиристед.'
              : 'Воридшавӣ ба Firebase тасдиқ шуд, аммо ин ҳисоб ҳанӯз ба маркази таълимӣ пайваст нашудааст. UID-ро ба маъмури марказ диҳед ё рамзи пайвастшавиро (CA_...) ворид кунед.'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 p-4 space-y-3 text-xs">
          <div>
            <div className="text-slate-500 dark:text-slate-400">Почтаи электронӣ</div>
            <div className="font-semibold text-slate-900 dark:text-white mt-0.5 break-all">
              {firebaseUser.email || '—'}
            </div>
          </div>
          <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
            <div className="text-slate-500 dark:text-slate-400">Firebase UID</div>
            <div className="flex items-center justify-between gap-2 mt-1">
              <code className="font-mono-tabular text-slate-900 dark:text-slate-100 break-all">
                {firebaseUser.uid}
              </code>
              <button
                type="button"
                onClick={handleCopyUid}
                className="min-h-[34px] inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 shrink-0 whitespace-nowrap"
              >
                {copiedUid ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedUid ? 'Нусха шуд' : 'Нусха'}</span>
              </button>
            </div>
          </div>
        </div>

        {!firebaseUser.emailVerified && (
          <div className="rounded-xl border border-blue-200 dark:border-blue-900/70 bg-[#EEF4FF] dark:bg-blue-950/30 p-3.5 space-y-2.5">
            <div className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
              <MailCheck className="w-4 h-4 shrink-0 mt-0.5 text-[#0943FF] dark:text-[#60A5FA]" />
              <span>
                {isBootstrapSuperAdminEmail
                  ? 'Барои фаъолсозии дастрасии Роҳбари кулл, почтаро тасдиқ кунед ё бо Google ворид шавед:'
                  : 'Агар почтаи шумо аллакай дар марказ сабт бошад, пас аз тасдиқи почта ҳисоб худкор пайваст мешавад:'}
              </span>
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              {isBootstrapSuperAdminEmail && (
                <button
                  type="button"
                  onClick={handleGoogleVerify}
                  disabled={googleVerifying}
                  className="flex-1 min-h-[38px] px-3 py-2 rounded-lg bg-[#0943FF] hover:bg-[#0132AB] disabled:opacity-60 text-white text-xs font-semibold transition-colors whitespace-nowrap"
                >
                  {googleVerifying ? 'Пайвастшавӣ...' : 'Тасдиқ тавассути Google'}
                </button>
              )}
              <button
                type="button"
                onClick={handleSendVerification}
                disabled={sendingVerification}
                className="flex-1 min-h-[38px] px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-60 text-slate-800 dark:text-slate-100 text-xs font-medium transition-colors whitespace-nowrap"
              >
                {sendingVerification ? 'Фиристодан...' : 'Фиристодани паёми тасдиқ'}
              </button>
            </div>
          </div>
        )}

        {errorMsg && (
          <div className="p-3.5 rounded-xl border border-red-200 dark:border-red-900/70 bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-200 text-xs flex items-start gap-2.5 leading-relaxed">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600 dark:text-red-400" />
            <span>{errorMsg}</span>
          </div>
        )}

        {successMsg && (
          <div className="p-3.5 rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200 text-xs flex items-start gap-2.5 leading-relaxed">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
            <span>{successMsg}</span>
          </div>
        )}

        <form onSubmit={handleClaimInvite} className="space-y-3">
          <div className="space-y-1.5">
            <label
              htmlFor="invite-code"
              className="block text-sm font-medium text-slate-700 dark:text-slate-300"
            >
              Рамзи пайвастшавӣ (аз маъмур)
            </label>
            <input
              id="invite-code"
              type="text"
              value={inviteCode}
              onChange={(e) => setInviteCode(e.target.value)}
              placeholder="Масалан: CA_8K3M9P2Q7X"
              className="w-full min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm font-mono-tabular text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0943FF]"
            />
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
            <button
              type="submit"
              disabled={linking || !inviteCode.trim()}
              className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl bg-[#0943FF] hover:bg-[#0132AB] disabled:opacity-50 text-white text-sm font-semibold transition-colors whitespace-nowrap"
            >
              {linking ? 'Пайвастшавӣ...' : 'Пайваст кардан'}
            </button>

            <button
              type="button"
              onClick={handleRecheck}
              disabled={rechecking}
              className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <RefreshCw className={`w-4 h-4 ${rechecking ? 'animate-spin' : ''}`} />
              <span>Дубора санҷидан</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
