import React, { useState } from 'react';
import {
  signInWithEmailAndPassword,
  signInWithPopup,
} from 'firebase/auth';
import {
  Eye,
  EyeOff,
  Lock,
  Mail,
  ArrowRight,
  AlertCircle,
  ExternalLink,
} from 'lucide-react';
import {
  auth,
  googleProvider,
  FIREBASE_PROJECT_ID,
} from '../firebase';
import { ThemeToggle } from './ThemeToggle';
import { HamkorEmblem, HamkorLogo } from './HamkorLogo';

interface LoginViewProps {
  isDark: boolean;
  onToggleTheme: () => void;
  authNotice?: string | null;
  onClearNotice?: () => void;
}

export function LoginView({ isDark, onToggleTheme, authNotice, onClearNotice }: LoginViewProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showEmailDisabledGuide, setShowEmailDisabledGuide] = useState(false);

  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setShowEmailDisabledGuide(false);
    onClearNotice?.();

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !password) {
      setErrorMsg('Лутфан почтаи электронӣ ва рамзи убурро ворид намоед.');
      return;
    }

    setLoading(true);
    try {
      await signInWithEmailAndPassword(auth, cleanEmail, password);
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code: unknown }).code)
          : '';
      if (code === 'auth/operation-not-allowed') {
        setShowEmailDisabledGuide(true);
        setErrorMsg(
          'Воридшавӣ бо почта ва рамз дар танзимоти Firebase Authentication ҳанӯз фаъол карда нашудааст.'
        );
      } else if (
        code === 'auth/invalid-credential' ||
        code === 'auth/wrong-password' ||
        code === 'auth/user-not-found'
      ) {
        setErrorMsg('Почтаи электронӣ ё рамзи убур нодуруст аст.');
      } else if (code === 'auth/invalid-email') {
        setErrorMsg('Формати почтаи электронӣ нодуруст аст.');
      } else if (code === 'auth/too-many-requests') {
        setErrorMsg('Кӯшишҳои зиёди номуваффақ. Лутфан баъдтар дубора кӯшиш кунед.');
      } else {
        setErrorMsg('Хатогӣ ҳангоми воридшавӣ. Лутфан маълумотро санҷед.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    setErrorMsg(null);
    setShowEmailDisabledGuide(false);
    onClearNotice?.();
    setGoogleLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code: unknown }).code)
          : '';
      if (code !== 'auth/popup-closed-by-user') {
        setErrorMsg('Воридшавӣ тавассути Google қатъ карда шуд ё хатогӣ рух дод.');
      }
    } finally {
      setGoogleLoading(false);
    }
  };

  const consoleAuthUrl = `https://console.firebase.google.com/project/${FIREBASE_PROJECT_ID}/authentication/providers`;

  return (
    <div className="min-h-screen flex flex-col bg-[#F7F9FC] dark:bg-[#070B14] text-slate-900 dark:text-slate-100">
      {/* Top Bar */}
      <header className="w-full border-b border-slate-200/80 dark:border-slate-800/80 bg-white/95 dark:bg-[#0B1120]/95 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center min-w-0">
            <HamkorLogo variant="auto" className="h-7 sm:h-8" alt="HAMKOR Group" />
          </div>
          <ThemeToggle isDark={isDark} onToggle={onToggleTheme} />
        </div>
      </header>

      {/* Main Split Content */}
      <main className="flex-1 flex items-center justify-center p-4 sm:p-8">
        <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 rounded-2xl overflow-hidden border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#0F172A] shadow-sm">
          {/* Left Institutional Showcase Panel */}
          <div className="lg:col-span-5 bg-gradient-to-br from-[#01288E] via-[#0132AB] to-[#0943FF] text-white p-7 sm:p-10 flex flex-col justify-between gap-8">
            <div className="space-y-6">
              <div className="flex items-center justify-between gap-4">
                <HamkorLogo variant="white" className="h-8 sm:h-9" alt="HAMKOR" />
                <HamkorEmblem
                  className="w-16 sm:w-20 aspect-[1271/1238] rounded-xl ring-1 ring-white/25 shadow-md"
                  alt="HAMKOR emblem"
                />
              </div>

              <div className="space-y-3">
                <p className="text-xs font-semibold tracking-wide text-blue-100/90">
                  HAMKOR
                </p>
                <h1 className="text-2xl sm:text-3xl font-bold leading-snug text-balance">
                  Одна платформа. Множество возможностей.
                </h1>
                <p className="text-sm text-blue-50/90 leading-relaxed">
                  Единая платформа для управления образовательным процессом, взаимодействия
                  преподавателей и студентов, а также проверки знаний. Всё необходимое в одном
                  месте, просто и удобно.
                </p>
              </div>
            </div>

            <div className="space-y-3 pt-6 border-t border-white/20">
              <p className="text-xs font-medium text-blue-100/80">
                Самтҳои асосии таълим
              </p>
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-sm font-medium text-white">
                <span>English</span>
                <span className="text-blue-200/70" aria-hidden="true">·</span>
                <span>Chinese</span>
                <span className="text-blue-200/70" aria-hidden="true">·</span>
                <span>Korean</span>
                <span className="text-blue-200/70" aria-hidden="true">·</span>
                <span>German</span>
                <span className="text-blue-200/70" aria-hidden="true">·</span>
                <span>TOEFL</span>
              </div>
              <p className="text-xs text-blue-100/75 leading-relaxed">
                Ҳар як корбар танҳо ба маълумоти марказ ва нақши худ дастрасӣ дорад.
              </p>
            </div>
          </div>

          {/* Right Auth Form Panel */}
          <div className="lg:col-span-7 p-6 sm:p-10 flex flex-col justify-center">
            <div className="max-w-md w-full mx-auto space-y-6">
              <div className="space-y-1.5">
                <h2 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
                  Воридшавӣ ба кабинет
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  Почтаи электронӣ ва рамзи убури худро ворид намоед.
                </p>
              </div>

              {authNotice && (
                <div className="p-3.5 rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 text-xs leading-relaxed flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                  <span>{authNotice}</span>
                </div>
              )}

              {errorMsg && (
                <div className="p-3.5 rounded-xl border border-red-200 dark:border-red-900/70 bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-200 text-xs leading-relaxed space-y-2">
                  <div className="flex items-start gap-2.5">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600 dark:text-red-400" />
                    <span>{errorMsg}</span>
                  </div>
                  {showEmailDisabledGuide && (
                    <div className="pl-6 space-y-1.5 text-slate-700 dark:text-slate-300">
                      <p>
                        Барои фаъолсозӣ: Firebase Console → Authentication → Sign-in method → Email/Password-ро фаъол созед.
                      </p>
                      <a
                        href={consoleAuthUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 font-semibold text-[#0943FF] dark:text-[#60A5FA] hover:underline"
                      >
                        Кушодани Firebase Console
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  )}
                </div>
              )}

              <form onSubmit={handleEmailLogin} className="space-y-4">
                <div className="space-y-1.5">
                  <label
                    htmlFor="login-email"
                    className="block text-sm font-medium text-slate-700 dark:text-slate-300"
                  >
                    Почтаи электронӣ
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="login-email"
                      type="email"
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@hamkor.tj"
                      className="w-full min-h-[44px] pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/80 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0943FF] focus:border-transparent transition-shadow"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="login-password"
                    className="block text-sm font-medium text-slate-700 dark:text-slate-300"
                  >
                    Рамзи убур
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="login-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full min-h-[44px] pl-10 pr-11 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/80 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0943FF] focus:border-transparent transition-shadow"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Пинҳон кардани рамз' : 'Намоиши рамз'}
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-[40px] min-h-[40px] flex items-center justify-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full min-h-[46px] px-5 py-2.5 rounded-xl bg-[#0943FF] hover:bg-[#0132AB] disabled:opacity-60 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                >
                  <span>{loading ? 'Воридшавӣ...' : 'Ворид шудан'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>

              <div className="relative flex items-center gap-3 py-1">
                <div className="flex-1 h-px bg-slate-200 dark:bg-slate-800" />
                <span className="text-xs text-slate-400">ё</span>
                <div className="flex-1 h-px bg-slate-200 dark:bg-slate-800" />
              </div>

              <button
                type="button"
                onClick={handleGoogleLogin}
                disabled={googleLoading}
                className="w-full min-h-[44px] px-5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-sm font-medium flex items-center justify-center gap-2.5 transition-colors whitespace-nowrap"
              >
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                  />
                </svg>
                <span>{googleLoading ? 'Пайвастшавӣ...' : 'Воридшавӣ тавассути Google'}</span>
              </button>

              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed pt-1">
                Барои омӯзгорон ва донишҷӯён: пас аз воридшавии аввал тағйир додани рамзи убур ҳатмӣ мебошад.
              </p>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
