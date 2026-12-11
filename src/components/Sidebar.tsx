import {
  BarChart3,
  BookOpen,
  Cpu,
  FileSpreadsheet,
  LayoutDashboard,
  Lightbulb,
  UploadCloud,
  X,
} from 'lucide-react';
import type { DatasetProfile, GeminiAnalysisResult, NavSection } from '../types/analytics';

interface SidebarProps {
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  profile: DatasetProfile | null;
  analysis: GeminiAnalysisResult | null;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: Array<{
  id: NavSection;
  label: string;
  icon: typeof LayoutDashboard;
  requiresProfile?: boolean;
  requiresAnalysis?: boolean;
}> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'upload', label: 'Upload Dataset', icon: UploadCloud },
  { id: 'profile', label: 'Data Profile', icon: BarChart3, requiresProfile: true },
  {
    id: 'recommendations',
    label: 'AI Recommendations',
    icon: Cpu,
    requiresProfile: true,
  },
  {
    id: 'insights',
    label: 'Business Insights',
    icon: Lightbulb,
    requiresAnalysis: true,
  },
  { id: 'about', label: 'About', icon: BookOpen },
];

export function Sidebar({
  activeSection,
  onSelectSection,
  profile,
  analysis,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const renderNavContent = () => (
    <div className="flex h-full flex-col bg-[#0B192C] text-slate-100">
      <div className="border-b border-white/10 px-5 py-5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-white">
              <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
            </div>
            <span className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap">
              DataSense AI
            </span>
          </div>
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
            className="rounded-md p-1.5 text-slate-300 hover:bg-white/10 hover:text-white lg:hidden"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
        <p className="mt-2 text-xs leading-relaxed text-slate-300">
          Turn Your Data Into Intelligent Decisions.
        </p>
      </div>

      <nav aria-label="Primary navigation" className="flex-1 space-y-1 px-3 py-4">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeSection === item.id;
          const isReady =
            (!item.requiresProfile || Boolean(profile)) &&
            (!item.requiresAnalysis || Boolean(analysis));

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectSection(item.id);
                onCloseMobile();
              }}
              aria-current={isActive ? 'page' : undefined}
              className={`flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-medium transition-colors whitespace-nowrap ${
                isActive
                  ? 'bg-blue-600 text-white'
                  : isReady
                  ? 'text-slate-200 hover:bg-white/10 hover:text-white'
                  : 'text-slate-400 hover:bg-white/5 hover:text-slate-200'
              }`}
            >
              <span className="flex items-center gap-3">
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </span>
            </button>
          );
        })}
      </nav>

      {profile && (
        <div className="border-t border-white/10 px-5 py-4 text-xs text-slate-300">
          <div className="font-medium text-white truncate" title={profile.fileName}>
            {profile.fileName}
          </div>
          <div className="mt-1 font-mono tabular-nums text-slate-400">
            {profile.totalRows.toLocaleString()} rows · {profile.totalColumns} cols
          </div>
          {profile.sheetName && profile.fileType !== 'csv' && (
            <div className="mt-0.5 text-slate-400 truncate">
              Sheet: {profile.sheetName}
            </div>
          )}
        </div>
      )}
    </div>
  );

  return (
    <>
      {/* Desktop fixed sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-slate-200 lg:block">
        <div className="sticky top-0 h-screen">{renderNavContent()}</div>
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
        >
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 w-72 max-w-[85vw]">{renderNavContent()}</div>
        </div>
      )}
    </>
  );
}
