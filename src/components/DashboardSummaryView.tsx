import {
  ArrowRight,
  BarChart3,
  Cpu,
  FileSpreadsheet,
  Lightbulb,
  UploadCloud,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  DatasetProfile,
  GeminiAnalysisResult,
  NavSection,
} from '../types/analytics';
import { formatFileSize } from '../utils/fileParser';

interface DashboardSummaryViewProps {
  profile: DatasetProfile | null;
  analysis: GeminiAnalysisResult | null;
  onNavigate: (section: NavSection) => void;
  onRunAnalysis: () => Promise<void>;
  isAnalyzing: boolean;
}

export function DashboardSummaryView({
  profile,
  analysis,
  onNavigate,
  onRunAnalysis,
  isAnalyzing,
}: DashboardSummaryViewProps) {
  if (!profile) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 sm:p-12">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold text-blue-700">
            DataSense AI Workspace
          </p>
          <h2 className="mt-2 font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl text-balance">
            Turn Your Data Into Intelligent Decisions
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-slate-600">
            Upload any CSV or Excel dataset to begin. DataSense AI automatically profiles
            column distributions, flags missing values, outliers, and data leakage risks,
            and pairs programmatic diagnostics with Gemini to rank suitable machine
            learning algorithms and business applications.
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate('upload')}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-700 whitespace-nowrap"
            >
              <UploadCloud className="h-4 w-4" aria-hidden="true" />
              <span>Upload CSV or Excel Dataset</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('about')}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
            >
              <span>How DataSense AI Works</span>
            </button>
          </div>
        </div>

        <div className="mt-10 grid gap-6 border-t border-slate-200 pt-8 md:grid-cols-3">
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <FileSpreadsheet className="h-4 w-4 text-blue-600" aria-hidden="true" />
              <span>1. Automated Data Profiling</span>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
              Detects numeric, categorical, datetime, identifier, and constant columns
              alongside exact summary statistics, missing rates, duplicates, and IQR
              outliers.
            </p>
          </div>
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Cpu className="h-4 w-4 text-blue-600" aria-hidden="true" />
              <span>2. Dynamic Algorithm Ranking</span>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
              Evaluates viable analytical objectives and uses Gemini to rank ML algorithms
              with strengths, assumptions, preprocessing steps, and qualitative fit scores.
            </p>
          </div>
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Lightbulb className="h-4 w-4 text-blue-600" aria-hidden="true" />
              <span>3. Business & Executive Report</span>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
              Translates technical recommendations into industry-specific business
              outcomes and exports a complete PDF advisory report.
            </p>
          </div>
        </div>
      </div>
    );
  }

  const columnTypeDistribution = [
    { type: 'Numeric', count: profile.numericColumns.length },
    { type: 'Categorical', count: profile.categoricalColumns.length },
    { type: 'Date/Time', count: profile.datetimeColumns.length },
    { type: 'Text', count: profile.textColumns.length },
    { type: 'Identifier', count: profile.identifierColumns.length },
    { type: 'Constant', count: profile.constantColumns.length },
  ].filter((d) => d.count > 0);

  return (
    <div className="space-y-6">
      {/* Section A: Dataset Overview Strip */}
      <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="text-xs font-medium text-slate-500">Dataset Shape</div>
          <div className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-900">
            {profile.totalRows.toLocaleString()} × {profile.totalColumns}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {formatFileSize(profile.fileSizeBytes)} · {profile.fileType.toUpperCase()}
            {profile.derivedFeatures.length > 0
              ? ` · +${profile.derivedFeatures.length} tenure col`
              : ''}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="text-xs font-medium text-slate-500">Cell Completeness</div>
          <div className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-900">
            {profile.completenessPercent}%
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {profile.duplicateRowCount} duplicates
            {profile.failedConversionCellCount > 0
              ? ` · ${profile.failedConversionCellCount} parse fail`
              : ''}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="text-xs font-medium text-slate-500">Quality Alerts</div>
          <div className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-900">
            {profile.qualityIssues.length}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {profile.preprocessingSuggestions.length} preprocessing steps suggested
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="text-xs font-medium text-slate-500">
            Best Recommended Model
          </div>
          <div className="mt-1.5 font-display text-lg font-semibold text-slate-900 truncate">
            {analysis ? analysis.bestAlgorithm.name : 'Pending AI Run'}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {analysis
              ? `${analysis.objectiveAssessment.selectedObjective} · Qualitative fit ${analysis.bestAlgorithm.qualitativeSuitabilityScore}/100`
              : 'Click below to generate AI insights'}
          </div>
        </div>
      </section>

      {/* Executive Summary Banner */}
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        {analysis ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-xs font-medium text-blue-700">
                  Executive Advisory · {analysis.detectedDomain}
                </div>
                <h2 className="mt-0.5 font-display text-lg font-semibold text-slate-900">
                  {analysis.objectiveAssessment.selectedObjective} Strategy Summary
                </h2>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onNavigate('recommendations')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                >
                  <span>Full Algorithm Ranking</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('insights')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B192C] px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap"
                >
                  <span>Business Insights</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
            <p className="text-sm leading-relaxed text-slate-700">
              {analysis.executiveSummary}
            </p>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Dataset Profiled — Ready for Gemini AI Recommendations
              </h2>
              <p className="mt-1 text-xs text-slate-600">
                Inspect programmatic statistics in Data Profile or generate AI algorithm
                and business recommendations now.
              </p>
            </div>
            <button
              type="button"
              disabled={isAnalyzing}
              onClick={() => void onRunAnalysis()}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60 whitespace-nowrap"
            >
              <Cpu className="h-4 w-4" aria-hidden="true" />
              <span>
                {isAnalyzing ? 'Running Gemini Analysis...' : 'Run Gemini Analysis'}
              </span>
            </button>
          </div>
        )}
      </section>

      {/* Two-Column Visual Summary */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900">
                Column Type Composition
              </h3>
              <p className="text-xs text-slate-500">
                Programmatic semantic classification across {profile.totalColumns} columns
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('profile')}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-900 whitespace-nowrap"
            >
              <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Open Data Profile</span>
            </button>
          </div>

          <div className="mt-4 h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={columnTypeDistribution}
                margin={{ top: 8, right: 12, left: -12, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="type" tick={{ fontSize: 11, fill: '#475569' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#475569' }} />
                <Tooltip
                  contentStyle={{
                    fontSize: '12px',
                    borderRadius: '8px',
                    border: '1px solid #e2e8f0',
                  }}
                />
                <Bar dataKey="count" name="Columns" fill="#0F172A" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900">
                {analysis ? 'Top Ranked Algorithms' : 'Programmatic Objective Candidates'}
              </h3>
              <p className="text-xs text-slate-500">
                {analysis
                  ? 'Qualitative suitability scores (not measured model accuracy)'
                  : 'Evaluated from column data types and observation count'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('recommendations')}
              className="text-xs font-medium text-blue-700 hover:text-blue-900 whitespace-nowrap"
            >
              View Details
            </button>
          </div>

          {analysis ? (
            <ul className="mt-4 divide-y divide-slate-200">
              {analysis.rankedAlgorithms.slice(0, 4).map((alg) => (
                <li
                  key={alg.rank}
                  className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900 truncate">
                      #{alg.rank} {alg.name}
                    </div>
                    <div className="text-xs text-slate-500 truncate">
                      {alg.family} · {alg.interpretability} interpretability
                    </div>
                  </div>
                  <span className="font-mono text-sm font-semibold tabular-nums text-blue-700 shrink-0">
                    {alg.qualitativeSuitabilityScore}/100
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <ul className="mt-4 divide-y divide-slate-200">
              {profile.objectiveCandidates.slice(0, 5).map((obj) => (
                <li
                  key={obj.objective}
                  className="flex items-center justify-between gap-4 py-2.5 first:pt-0 last:pb-0 text-xs"
                >
                  <span className="font-medium text-slate-900">{obj.objective}</span>
                  <span
                    className={`font-medium ${
                      obj.suitability === 'Recommended'
                        ? 'text-emerald-700'
                        : obj.suitability === 'Possible'
                        ? 'text-blue-700'
                        : 'text-slate-500'
                    }`}
                  >
                    {obj.suitability}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
