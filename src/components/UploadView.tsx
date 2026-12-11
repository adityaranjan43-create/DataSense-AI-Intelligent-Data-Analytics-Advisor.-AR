import { useRef, useState } from 'react';
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  FileSpreadsheet,
  Loader2,
  Play,
  Table as TableIcon,
  UploadCloud,
} from 'lucide-react';
import type { AnalyticalObjectiveId, DatasetProfile } from '../types/analytics';
import { formatFileSize } from '../utils/fileParser';

interface UploadViewProps {
  profile: DatasetProfile | null;
  availableSheets: string[];
  selectedSheet: string;
  onFileSelected: (file: File) => Promise<void>;
  onSheetChange: (sheetName: string) => void;
  selectedObjective: AnalyticalObjectiveId;
  onObjectiveChange: (objective: AnalyticalObjectiveId) => void;
  selectedTarget: string;
  onTargetChange: (target: string) => void;
  tenureReferenceDate: string;
  onReferenceDateChange: (nextDate: string) => void;
  onRunAnalysis: () => Promise<void>;
  isParsing: boolean;
  isAnalyzing: boolean;
  uploadError: string | null;
  analysisError: string | null;
}

const OBJECTIVE_OPTIONS: AnalyticalObjectiveId[] = [
  'auto',
  'Classification',
  'Regression',
  'Clustering',
  'Customer Segmentation',
  'Time-Series Forecasting',
  'Anomaly Detection',
  'Association Rule Mining',
  'Recommendation Systems',
  'Statistical Hypothesis Testing',
  'Exploratory Data Analysis',
];

export function UploadView({
  profile,
  availableSheets,
  selectedSheet,
  onFileSelected,
  onSheetChange,
  selectedObjective,
  onObjectiveChange,
  selectedTarget,
  onTargetChange,
  tenureReferenceDate,
  onReferenceDateChange,
  onRunAnalysis,
  isParsing,
  isAnalyzing,
  uploadError,
  analysisError,
}: UploadViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    await onFileSelected(files[0]);
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    await handleFiles(e.dataTransfer.files);
  };

  const targetEligibleColumns = profile
    ? profile.columns.filter(
        (c) => !c.isConstant && !c.isIdentifier && c.inferredType !== 'empty'
      )
    : [];

  const hasJoiningDateColumn = Boolean(
    profile?.columns.some((c) => c.isJoiningDate) || (profile?.derivedFeatures.length ?? 0) > 0
  );

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="max-w-2xl">
          <h2 className="font-display text-xl font-semibold text-slate-900">
            Upload Your Dataset for Automated Profiling & AI Advisory
          </h2>
          <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
            Upload a CSV, XLSX, or XLS file. DataSense AI detects dates, currency figures,
            identifiers, and unique names locally, checks parse completeness and dual outliers,
            and pairs diagnostics with verified Gemini analysis.
          </p>
        </div>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`mt-5 flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-10 text-center transition-colors ${
            isDragging
              ? 'border-blue-600 bg-blue-50/70'
              : 'border-slate-300 bg-slate-50/70 hover:border-slate-400'
          }`}
        >
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-blue-600/10 text-blue-700">
            {isParsing ? (
              <Loader2 className="h-6 w-6 animate-spin" aria-hidden="true" />
            ) : (
              <UploadCloud className="h-6 w-6" aria-hidden="true" />
            )}
          </div>
          <p className="mt-4 text-sm font-medium text-slate-900">
            Drag and drop a CSV or Excel dataset here
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Supported formats: .csv, .xlsx, .xls · Up to 25 MB
          </p>

          <input
            ref={fileInputRef}
            id="dataset-file-input"
            type="file"
            accept=".csv,.xlsx,.xls"
            aria-label="Upload CSV or Excel dataset"
            className="sr-only"
            onChange={(e) => {
              void handleFiles(e.target.files);
              e.target.value = '';
            }}
          />

          <button
            type="button"
            disabled={isParsing}
            onClick={() => fileInputRef.current?.click()}
            className="mt-5 inline-flex items-center gap-2 rounded-lg bg-[#0B192C] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
          >
            <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
            <span>{isParsing ? 'Reading Dataset...' : 'Browse Files'}</span>
          </button>
        </div>

        {uploadError && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
            <span>{uploadError}</span>
          </div>
        )}
      </section>

      {profile && (
        <>
          <section className="rounded-xl border border-slate-200 bg-white p-6">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-5">
              <div>
                <div className="flex items-center gap-2 text-xs font-medium text-emerald-700">
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  <span>Dataset loaded and profiled</span>
                </div>
                <h3 className="mt-1 font-display text-lg font-semibold text-slate-900">
                  {profile.fileName}
                </h3>
                <p className="mt-0.5 font-mono text-xs tabular-nums text-slate-500">
                  {formatFileSize(profile.fileSizeBytes)} · {profile.fileType.toUpperCase()} ·{' '}
                  {profile.totalRows.toLocaleString()} rows · {profile.originalColumnCount} uploaded
                  columns
                  {profile.derivedFeatures.length > 0
                    ? ` (+${profile.derivedFeatures.length} derived)`
                    : ''}{' '}
                  · {profile.completenessPercent}% effective completeness
                  {profile.failedConversionCellCount > 0
                    ? ` (${profile.failedConversionCellCount} failed conversion${
                        profile.failedConversionCellCount === 1 ? '' : 's'
                      })`
                    : ''}
                </p>
              </div>

              {availableSheets.length > 1 && (
                <div className="flex flex-col gap-1">
                  <label
                    htmlFor="excel-sheet-select"
                    className="text-xs font-medium text-slate-700"
                  >
                    Excel Sheet ({availableSheets.length} sheets)
                  </label>
                  <select
                    id="excel-sheet-select"
                    value={selectedSheet}
                    onChange={(e) => onSheetChange(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-900 focus:border-blue-600 focus:outline-none"
                  >
                    {availableSheets.map((sheet) => (
                      <option key={sheet} value={sheet}>
                        {sheet}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {hasJoiningDateColumn && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-4 rounded-lg border border-blue-200 bg-blue-50/70 px-4 py-3 text-xs text-slate-700">
                <div className="flex items-start gap-2.5">
                  <CalendarClock
                    className="mt-0.5 h-4 w-4 shrink-0 text-blue-700"
                    aria-hidden="true"
                  />
                  <div>
                    <span className="font-semibold text-slate-900">
                      {profile.derivedFeatures.length > 0
                        ? 'Derived Employee Tenure Computed: '
                        : 'Joining Date Detected (Tenure Pending Valid Dates): '}
                    </span>
                    {profile.derivedFeatures.length > 0 ? (
                      profile.derivedFeatures.map((df) => (
                        <span key={df.name}>
                          <span className="font-mono font-medium text-slate-900">{df.name}</span>{' '}
                          calculated from{' '}
                          <span className="font-mono text-slate-800">{df.sourceColumn}</span> across{' '}
                          {df.computedCount.toLocaleString()} rows
                          {df.failedCount > 0
                            ? ` (${df.failedCount} unparseable/ambiguous skipped)`
                            : ''}{' '}
                          using reference date{' '}
                          <span className="font-mono font-semibold text-blue-800">
                            {df.referenceDate}
                          </span>
                          .
                        </span>
                      ))
                    ) : (
                      <span>
                        No unambiguous joining dates were parsed to compute tenure; inspect flagged
                        date formats in Data Profile.
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <label
                    htmlFor="upload-tenure-reference-date"
                    className="font-medium text-slate-700 whitespace-nowrap"
                  >
                    Tenure Reference Date:
                  </label>
                  <input
                    id="upload-tenure-reference-date"
                    type="date"
                    aria-label="Tenure Reference Date"
                    value={tenureReferenceDate}
                    onChange={(e) => onReferenceDateChange(e.target.value)}
                    className="rounded-lg border border-blue-300 bg-white px-2.5 py-1.5 font-mono text-xs font-medium text-slate-900 focus:border-blue-600 focus:outline-none"
                  />
                </div>
              </div>
            )}

            {/* Objective & Target selection + Run AI Analysis CTA */}
            <div className="mt-5 grid gap-4 md:grid-cols-3">
              <div>
                <label
                  htmlFor="upload-objective-select"
                  className="block text-xs font-medium text-slate-700"
                >
                  Analytical Objective
                </label>
                <select
                  id="upload-objective-select"
                  value={selectedObjective}
                  onChange={(e) =>
                    onObjectiveChange(e.target.value as AnalyticalObjectiveId)
                  }
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                >
                  <option value="auto">Auto-Detect Best Objective</option>
                  {OBJECTIVE_OPTIONS.filter((o) => o !== 'auto').map((obj) => (
                    <option key={obj} value={obj}>
                      {obj}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="upload-target-select"
                  className="block text-xs font-medium text-slate-700"
                >
                  Target Variable (Optional)
                </label>
                <select
                  id="upload-target-select"
                  value={selectedTarget}
                  onChange={(e) => onTargetChange(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                >
                  <option value="">None / Auto-Evaluate</option>
                  {targetEligibleColumns.map((col) => (
                    <option key={col.name} value={col.name}>
                      {col.name} ({col.inferredType})
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-end">
                <button
                  type="button"
                  disabled={isAnalyzing}
                  onClick={() => void onRunAnalysis()}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-700 disabled:opacity-60 whitespace-nowrap"
                >
                  {isAnalyzing ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      <span>Running Gemini Analysis...</span>
                    </>
                  ) : (
                    <>
                      <Play className="h-4 w-4" aria-hidden="true" />
                      <span>Generate AI Recommendations</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {analysisError && (
              <div
                role="alert"
                className="mt-4 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
                <span>{analysisError}</span>
              </div>
            )}
          </section>

          {/* First 10 Rows Preview */}
          <section className="rounded-xl border border-slate-200 bg-white p-6">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                <TableIcon className="h-4 w-4 text-blue-600" aria-hidden="true" />
                <h3 className="font-display text-base font-semibold text-slate-900">
                  Dataset Preview (First {profile.previewRows.length} Rows)
                </h3>
              </div>
              <span className="font-mono text-xs tabular-nums text-slate-500">
                Showing {profile.previewRows.length} of {profile.totalRows.toLocaleString()} rows
              </span>
            </div>

            <div className="mt-4 overflow-x-auto rounded-lg border border-slate-200">
              <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                <thead className="bg-slate-50">
                  <tr>
                    <th className="px-3 py-2.5 font-mono font-medium text-slate-500">#</th>
                    {profile.columns.map((col) => (
                      <th
                        key={col.name}
                        className="px-3 py-2.5 font-semibold text-slate-800 whitespace-nowrap"
                      >
                        <div>{col.name}</div>
                        <div className="text-[11px] font-normal text-slate-500">
                          {col.inferredType}
                          {col.isUniqueName ? ' · name' : ''}
                          {col.isDerivedFeature && col.referenceDate
                            ? ` · ref ${col.referenceDate}`
                            : ''}
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {profile.previewRows.map((row, idx) => (
                    <tr key={idx} className="hover:bg-slate-50/70">
                      <td className="px-3 py-2 font-mono tabular-nums text-slate-400">
                        {idx + 1}
                      </td>
                      {profile.columns.map((col) => {
                        const raw = row[col.name];
                        const display =
                          raw === null || raw === undefined || String(raw).trim() === ''
                            ? '—'
                            : String(raw);
                        return (
                          <td
                            key={col.name}
                            className={`max-w-[220px] truncate px-3 py-2 ${
                              display === '—'
                                ? 'italic text-amber-600'
                                : col.inferredType === 'numeric'
                                ? 'font-mono tabular-nums text-slate-800'
                                : 'text-slate-700'
                            }`}
                            title={display}
                          >
                            {display}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
