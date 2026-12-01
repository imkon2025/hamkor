import { Sun, Moon } from 'lucide-react';

interface ThemeToggleProps {
  isDark: boolean;
  onToggle: () => void;
}

export function ThemeToggle({ isDark, onToggle }: ThemeToggleProps) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={isDark ? 'Гузаштан ба реҷаи равшан' : 'Гузаштан ба реҷаи торик'}
      title={isDark ? 'Реҷаи равшан' : 'Реҷаи торик'}
      className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F172A] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors text-xs font-medium whitespace-nowrap shrink-0"
    >
      {isDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-[#0943FF]" />}
      <span className="hidden sm:inline">{isDark ? 'Равшан' : 'Торик'}</span>
    </button>
  );
}
