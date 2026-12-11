import { Download, Menu, RotateCcw } from 'lucide-react';
import type { DatasetProfile, GeminiAnalysisResult, NavSection } from '../types/analytics';

interface TopBarProps {
  activeSection: NavSection;
  profile: DatasetProfile | null;
  analysis: GeminiAnalysisResult | null;
  onOpenMobileMenu: () => void;
  onDownloadPdf: () => void;
  onReset: () => void;
}

const SECTION_TITLES: Record<NavSection, string> = {
  dashboard: 'Executive Dashboard',
  upload: 'Upload Dataset',
  profile: 'Data Profile & Quality',
  recommendations: 'AI Algorithm Recommendations',
  insights: 'Business Applications & Insights',
  about: 'About DataSense AI',
};

export function TopBar({
  activeSection,
  profile,
  analysis,
  onOpenMobileMenu,
  onDownloadPdf,
  onReset,
}: TopBarProps) {
  const formattedTimestamp = analysis?.generatedAt
    ? new Date(analysis.generatedAt).toLocaleString()
    : profile?.profiledAt
    ? new Date(profile.profiledAt).toLocaleString()
    : null;

  return (
    <header className="z-30 border-b border-slate-200 bg-white lg:sticky lg:top-0">
      <div className="flex flex-wrap items-center justify-between gap-4 px-4 py-3 sm:px-6 lg:px-8">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={onOpenMobileMenu}
            aria-label="Open navigation menu"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 lg:hidden"
          >
            <Menu className="h-5 w-5" aria-hidden="true" />
          </button>
          <div className="min-w-0">
            <h1 className="font-display text-base font-semibold text-slate-900 sm:text-lg truncate">
              {SECTION_TITLES[activeSection]}
            </h1>
            {profile && (
              <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
                <span className="font-medium text-slate-700 truncate max-w-[200px] sm:max-w-xs">
                  {profile.fileName}
                </span>
                {formattedTimestamp && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      Analyzed {formattedTimestamp}
                    </span>
                  </>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {profile && (
            <button
              type="button"
              onClick={onReset}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 whitespace-nowrap shrink-0"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Reset Analysis</span>
            </button>
          )}
          {profile && analysis && (
            <button
              type="button"
              onClick={onDownloadPdf}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Download PDF Report</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
