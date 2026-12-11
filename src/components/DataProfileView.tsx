import { useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Coins,
  Database,
  Info,
  Scale,
  Search,
  Wrench,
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
import type { ColumnProfile, DatasetProfile } from '../types/analytics';

interface DataProfileViewProps {
  profile: DatasetProfile;
  tenureReferenceDate: string;
  onReferenceDateChange: (nextDate: string) => void;
  onGoUpload: () => void;
}

export function DataProfileView({
  profile,
  tenureReferenceDate,
  onReferenceDateChange,
}: DataProfileViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [selectedColumnName, setSelectedColumnName] = useState<string>(
    profile.numericColumns[0] ??
      profile.categoricalColumns[0] ??
      profile.columns[0]?.name ??
      ''
  );

  const filteredColumns = profile.columns.filter((c) => {
    const matchesQuery = c.name.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesType =
      typeFilter === 'all' ||
      (typeFilter === 'issues' && (c.missingCount > 0 || c.unusableCount > 0)) ||
      c.inferredType === typeFilter;
    return matchesQuery && matchesType;
  });

  const activeColumn: ColumnProfile | undefined =
    profile.columns.find((c) => c.name === selectedColumnName) ?? profile.columns[0];

  const missingChartData = profile.columns
    .filter((c) => c.missingCount > 0)
    .sort((a, b) => b.missingPercent - a.missingPercent)
    .slice(0, 12)
    .map((c) => ({
      column: c.name.length > 16 ? `${c.name.slice(0, 15)}…` : c.name,
      fullName: c.name,
      missingPercent: c.missingPercent,
      missingCount: c.missingCount,
    }));

  const conversionColumns = profile.columns.filter(
    (c) => c.conversionReport || (c.unusableCount > 0 && c.inferredType !== 'datetime')
  );

  const dateColumnsWithReports = profile.columns.filter((c) => c.dateParseReport);

  const hasJoiningDateColumn = Boolean(
    profile.columns.some((c) => c.isJoiningDate) || profile.derivedFeatures.length > 0
  );

  const numericColumnsWithStats = profile.columns.filter(
    (c) => c.inferredType === 'numeric' && c.numericSummary
  );

  return (
    <div className="space-y-6">
      {/* Section A: Overview Metrics */}
      <section aria-labelledby="profile-overview-heading">
        <h2 id="profile-overview-heading" className="sr-only">
          Dataset Profile Overview
        </h2>
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="text-xs font-medium text-slate-500">Total Observations</div>
            <div className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-900">
              {profile.totalRows.toLocaleString()}
            </div>
            <div className="mt-1 text-xs text-slate-500">
              {profile.duplicateRowCount > 0
                ? `${profile.duplicateRowCount} duplicates (${profile.duplicateRowPercent}%)`
                : 'No duplicate rows'}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="text-xs font-medium text-slate-500">Total Features</div>
            <div className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-900">
              {profile.totalColumns}
            </div>
            <div className="mt-1 text-xs text-slate-500">
              {profile.numericColumns.length} numeric · {profile.categoricalColumns.length}{' '}
              categorical
              {profile.derivedFeatures.length > 0
                ? ` · ${profile.derivedFeatures.length} derived`
                : ''}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="text-xs font-medium text-slate-500">Effective Completeness</div>
            <div className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-900">
              {profile.completenessPercent}%
            </div>
            <div className="mt-1 text-xs text-slate-500">
              {profile.failedConversionCellCount > 0
                ? `${profile.failedConversionCellCount} failed conversion(s) excluded from stats`
                : `${profile.columns.filter((c) => c.missingCount > 0).length} column(s) with blanks`}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="text-xs font-medium text-slate-500">Special Columns</div>
            <div className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-900">
              {profile.datetimeColumns.length + profile.identifierColumns.length}
            </div>
            <div className="mt-1 text-xs text-slate-500">
              {profile.datetimeColumns.length} date · {profile.identifierColumns.length} ID/name ·{' '}
              {profile.constantColumns.length} constant
            </div>
          </div>
        </div>
      </section>

      {hasJoiningDateColumn && (
        <section className="rounded-xl border border-blue-200 bg-blue-50/60 px-6 py-4">
          <div className="flex flex-wrap items-center justify-between gap-4 text-xs">
            <div className="flex items-start gap-2.5 text-slate-800">
              <CalendarClock
                className="mt-0.5 h-4 w-4 shrink-0 text-blue-700"
                aria-hidden="true"
              />
              <div>
                <span className="font-semibold text-slate-900">
                  {profile.derivedFeatures.length > 0
                    ? 'Employee Tenure Derived Automatically: '
                    : 'Joining Date Column Detected (No Valid Dates Parsed): '}
                </span>
                {profile.derivedFeatures.length > 0 ? (
                  profile.derivedFeatures.map((df) => (
                    <span key={df.name}>
                      <span className="font-mono font-semibold text-slate-900">
                        {df.name}
                      </span>{' '}
                      computed from{' '}
                      <span className="font-mono text-slate-800">{df.sourceColumn}</span> across{' '}
                      {df.computedCount.toLocaleString()} valid dates
                      {df.failedCount > 0 ? ` (${df.failedCount} unparseable/ambiguous)` : ''}.
                    </span>
                  ))
                ) : (
                  <span>
                    All candidate joining dates were ambiguous or failed parsing and could not be
                    converted into tenure without guessing.
                  </span>
                )}
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <label
                htmlFor="profile-tenure-reference-date"
                className="font-semibold text-blue-900 whitespace-nowrap"
              >
                Reference Date:
              </label>
              <input
                id="profile-tenure-reference-date"
                type="date"
                aria-label="Tenure Reference Date"
                value={tenureReferenceDate}
                onChange={(e) => onReferenceDateChange(e.target.value)}
                className="rounded-lg border border-blue-300 bg-white px-2.5 py-1.5 font-mono text-xs font-semibold text-blue-900 focus:border-blue-600 focus:outline-none"
              />
            </div>
          </div>
        </section>
      )}

      {/* Section B: Column & Data Type Analysis */}
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900">
              Column & Data Type Analysis
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Click any column row to inspect distributions, conversion logs, and IQR vs. Z-score outliers.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter columns..."
                aria-label="Filter columns by name"
                className="rounded-lg border border-slate-300 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
              {[
                { id: 'all', label: 'All' },
                { id: 'numeric', label: 'Numeric' },
                { id: 'categorical', label: 'Categorical' },
                { id: 'datetime', label: 'Date' },
                { id: 'issues', label: 'Missing / Failed' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setTypeFilter(tab.id)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                    typeFilter === tab.id
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="mt-4 overflow-x-auto rounded-lg border border-slate-200">
          <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
            <thead className="bg-slate-50 text-slate-600">
              <tr>
                <th className="px-4 py-3 font-semibold">Column Name</th>
                <th className="px-4 py-3 font-semibold">Detected Type</th>
                <th className="px-4 py-3 text-right font-semibold">Missing / Failed</th>
                <th className="px-4 py-3 text-right font-semibold">Unique</th>
                <th className="px-4 py-3 text-right font-semibold">Summary / Range</th>
                <th className="px-4 py-3 font-semibold">Flags & Role</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {filteredColumns.map((col) => {
                const isSelected = activeColumn?.name === col.name;
                const flags: string[] = [];
                if (col.isUniqueName) flags.push('Unique name (non-predictor)');
                else if (col.isIdentifier) flags.push('Identifier (exclude)');
                if (col.isJoiningDate) flags.push('Joining date');
                if (col.isDerivedFeature)
                  flags.push(`Derived (ref ${col.referenceDate ?? profile.tenureReferenceDate})`);
                if (col.isConstant) flags.push('Constant');
                if (col.isHighCardinality) flags.push('High cardinality');
                if (
                  col.numericSummary &&
                  (col.numericSummary.outlierCount > 0 ||
                    col.numericSummary.zScoreOutlierCount > 0)
                ) {
                  flags.push(
                    `Outliers IQR:${col.numericSummary.outlierCount} Z:${col.numericSummary.zScoreOutlierCount}`
                  );
                }
                if (col.conversionReport?.hasCurrencyFormatting) {
                  flags.push(
                    `Currency (${col.conversionReport.detectedSymbols.join('/') || 'formatted'})`
                  );
                }
                if (col.unusableCount > 0) {
                  flags.push(`${col.unusableCount} failed conversion`);
                }

                return (
                  <tr
                    key={col.name}
                    onClick={() => setSelectedColumnName(col.name)}
                    className={`cursor-pointer transition-colors ${
                      isSelected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                    }`}
                  >
                    <td className="px-4 py-2.5 font-medium text-slate-900">
                      <button
                        type="button"
                        onClick={() => setSelectedColumnName(col.name)}
                        className="text-left font-medium text-slate-900 hover:text-blue-700"
                      >
                        {col.name}
                      </button>
                    </td>
                    <td className="px-4 py-2.5 capitalize text-slate-700">
                      {col.inferredType}
                    </td>
                    <td
                      className={`px-4 py-2.5 text-right font-mono tabular-nums ${
                        col.missingPercent >= 20 || col.unusableCount > 0
                          ? 'font-semibold text-red-700'
                          : col.missingCount > 0
                          ? 'text-amber-700'
                          : 'text-slate-600'
                      }`}
                    >
                      {col.missingCount} ({col.missingPercent}%)
                      {col.unusableCount > 0 ? ` · ${col.unusableCount} err` : ''}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700">
                      {col.uniqueCount.toLocaleString()}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {col.numericSummary
                        ? `Mean ${col.numericSummary.mean} · [${col.numericSummary.min}, ${col.numericSummary.max}]`
                        : col.categoricalSummary?.topValues[0]
                        ? `Top: "${col.categoricalSummary.topValues[0].value}" (${col.categoricalSummary.topValues[0].percent}%)`
                        : col.sampleValues[0] ?? '—'}
                    </td>
                    <td className="px-4 py-2.5 text-slate-600">
                      {flags.length > 0 ? flags.join(' · ') : 'Predictor-eligible'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Date Parsing & Ambiguity Audit Log */}
      {dateColumnsWithReports.length > 0 && (
        <section className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex items-center gap-2">
            <CalendarClock className="h-4 w-4 text-blue-600" aria-hidden="true" />
            <h3 className="font-display text-base font-semibold text-slate-900">
              Date Detection & Ambiguity Audit Log
            </h3>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Explicitly reports only the original date formats observed in the dataset alongside
            standardized YYYY-MM-DD normalization. Ambiguous slash/dash date orders are flagged
            rather than guessed.
          </p>

          <div className="mt-4 overflow-x-auto rounded-lg border border-slate-200">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Date Column</th>
                  <th className="px-4 py-2.5 font-semibold">Original Format(s)</th>
                  <th className="px-4 py-2.5 font-semibold">Normalized Format</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Parsed Valid</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Ambiguous</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Failed</th>
                  <th className="px-4 py-2.5 font-semibold">Flagged Samples</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {dateColumnsWithReports.map((col) => {
                  const dr = col.dateParseReport!;
                  const flaggedSamples = [
                    ...dr.ambiguousExamples,
                    ...dr.failedExamples,
                  ].slice(0, 4);
                  const originalFormatText =
                    dr.originalSamples && dr.originalSamples.length > 0
                      ? dr.originalSamples.join(', ')
                      : dr.detectedFormats.join(', ') || 'Date';
                  const normalizedFormatText =
                    dr.parsedCount > 0
                      ? dr.normalizedSamples && dr.normalizedSamples.length > 0
                        ? `${dr.normalizedFormat ?? 'YYYY-MM-DD'} (${dr.normalizedSamples[0]})`
                        : dr.normalizedFormat ?? 'YYYY-MM-DD'
                      : 'None';
                  return (
                    <tr key={col.name}>
                      <td className="px-4 py-2.5 font-mono font-medium text-slate-900">
                        {col.name}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-slate-700">
                        {originalFormatText}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-blue-800">
                        {normalizedFormatText}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-emerald-700">
                        {dr.parsedCount.toLocaleString()}
                      </td>
                      <td
                        className={`px-4 py-2.5 text-right font-mono tabular-nums ${
                          dr.ambiguousCount > 0 ? 'font-semibold text-amber-700' : 'text-slate-600'
                        }`}
                      >
                        {dr.ambiguousCount.toLocaleString()}
                      </td>
                      <td
                        className={`px-4 py-2.5 text-right font-mono tabular-nums ${
                          dr.failedCount > 0 ? 'font-semibold text-red-700' : 'text-slate-600'
                        }`}
                      >
                        {dr.failedCount.toLocaleString()}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-slate-600">
                        {flaggedSamples.length > 0
                          ? flaggedSamples.join(', ')
                          : 'None (100% unambiguous)'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Currency Cleaning & Conversion Audit Log (when currency/parse failures exist) */}
      {conversionColumns.length > 0 && (
        <section className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex items-center gap-2">
            <Coins className="h-4 w-4 text-blue-600" aria-hidden="true" />
            <h3 className="font-display text-base font-semibold text-slate-900">
              Currency Cleaning & Conversion Log
            </h3>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Summary statistics reflect successfully parsed numeric values; validly converted
            currency tokens and genuinely unparseable tokens are tracked separately below.
          </p>

          <div className="mt-4 overflow-x-auto rounded-lg border border-slate-200">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Column</th>
                  <th className="px-4 py-2.5 font-semibold">Detected Format</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Converted</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Failed</th>
                  <th className="px-4 py-2.5 font-semibold">Original Formatted Samples</th>
                  <th className="px-4 py-2.5 font-semibold">Unparseable Samples</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {conversionColumns.map((col) => {
                  const failedTokens =
                    col.unusableCount > 0
                      ? col.conversionReport?.failedExamples.length
                        ? col.conversionReport.failedExamples.join(', ')
                        : col.inconsistentValueExamples.length
                        ? col.inconsistentValueExamples.join(', ')
                        : `${col.unusableCount} unparseable value(s)`
                      : 'None (0 failed)';
                  const convertedSamples =
                    col.conversionReport?.convertedExamples &&
                    col.conversionReport.convertedExamples.length > 0
                      ? col.conversionReport.convertedExamples.join(', ')
                      : col.conversionReport && col.conversionReport.convertedCount > 0
                      ? 'Standard numeric'
                      : 'None';

                  return (
                    <tr key={col.name}>
                      <td className="px-4 py-2.5 font-mono font-medium text-slate-900">
                        {col.name}
                      </td>
                      <td className="px-4 py-2.5 text-slate-700">
                        {col.conversionReport?.detectedSymbols.length
                          ? `Currency (${col.conversionReport.detectedSymbols.join(', ')})`
                          : col.inferredType === 'datetime'
                          ? 'Date parsing'
                          : 'Formatted numeric'}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-emerald-700">
                        {col.conversionReport
                          ? col.conversionReport.convertedCount.toLocaleString()
                          : (col.nonMissingCount - col.unusableCount).toLocaleString()}
                      </td>
                      <td
                        className={`px-4 py-2.5 text-right font-mono tabular-nums ${
                          col.unusableCount > 0 ? 'font-semibold text-red-700' : 'text-slate-600'
                        }`}
                      >
                        {col.unusableCount.toLocaleString()}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-emerald-800">
                        {convertedSamples}
                      </td>
                      <td
                        className={`px-4 py-2.5 font-mono ${
                          col.unusableCount > 0 ? 'font-medium text-red-700' : 'text-slate-600'
                        }`}
                      >
                        {failedTokens}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Column Statistical Detail & Missing Values Analysis */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900">
                Column Statistical Inspector
              </h3>
              {activeColumn && (
                <p className="mt-0.5 text-xs text-slate-500">
                  {activeColumn.name} · {activeColumn.inferredType} ·{' '}
                  {(activeColumn.nonMissingCount - activeColumn.unusableCount).toLocaleString()}{' '}
                  usable values
                  {activeColumn.referenceDate
                    ? ` · Reference Date ${activeColumn.referenceDate}`
                    : ''}
                </p>
              )}
            </div>
            <Database className="h-4 w-4 text-blue-600" aria-hidden="true" />
          </div>

          {activeColumn?.numericSummary ? (
            <div className="mt-4 space-y-4">
              <div className="grid grid-cols-2 gap-3 border-y border-slate-100 py-3 text-xs sm:grid-cols-4">
                <div>
                  <span className="text-slate-500">Mean</span>
                  <div className="font-mono text-sm font-semibold tabular-nums text-slate-900">
                    {activeColumn.numericSummary.mean}
                  </div>
                </div>
                <div>
                  <span className="text-slate-500">Median</span>
                  <div className="font-mono text-sm font-semibold tabular-nums text-slate-900">
                    {activeColumn.numericSummary.median}
                  </div>
                </div>
                <div>
                  <span className="text-slate-500">Std Dev</span>
                  <div className="font-mono text-sm font-semibold tabular-nums text-slate-900">
                    {activeColumn.numericSummary.stdDev}
                  </div>
                </div>
                <div>
                  <span className="text-slate-500">Min / Max</span>
                  <div className="font-mono text-sm font-semibold tabular-nums text-slate-900">
                    {activeColumn.numericSummary.min} – {activeColumn.numericSummary.max}
                  </div>
                </div>
                <div>
                  <span className="text-slate-500">IQR Outliers (1.5×)</span>
                  <div className="font-mono text-sm font-semibold tabular-nums text-amber-700">
                    {activeColumn.numericSummary.outlierCount} (
                    {activeColumn.numericSummary.outlierPercent}%)
                  </div>
                </div>
                <div>
                  <span className="text-slate-500">Z-Score Outliers (|z|&gt;3)</span>
                  <div className="font-mono text-sm font-semibold tabular-nums text-blue-700">
                    {activeColumn.numericSummary.zScoreOutlierCount} (
                    {activeColumn.numericSummary.zScoreOutlierPercent}%)
                  </div>
                </div>
                <div>
                  <span className="text-slate-500">IQR Lower Fence</span>
                  <div className="font-mono text-sm font-semibold tabular-nums text-slate-700">
                    {activeColumn.numericSummary.lowerFence}
                  </div>
                </div>
                <div>
                  <span className="text-slate-500">IQR Upper Fence</span>
                  <div className="font-mono text-sm font-semibold tabular-nums text-slate-700">
                    {activeColumn.numericSummary.upperFence}
                  </div>
                </div>
              </div>

              <div className="h-56 w-full" data-testid="numeric-histogram-chart">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={activeColumn.numericSummary.histogram}
                    margin={{ top: 8, right: 8, left: -12, bottom: 20 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis
                      dataKey="bin"
                      tick={{ fontSize: 10, fill: '#475569' }}
                      interval={0}
                      angle={-15}
                      textAnchor="end"
                    />
                    <YAxis tick={{ fontSize: 11, fill: '#475569' }} />
                    <Tooltip
                      contentStyle={{
                        fontSize: '12px',
                        borderRadius: '8px',
                        border: '1px solid #e2e8f0',
                      }}
                    />
                    <Bar
                      dataKey="count"
                      name="Observations"
                      fill="#2563EB"
                      radius={[4, 4, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          ) : activeColumn?.categoricalSummary ? (
            <div className="mt-4 space-y-4">
              <div className="grid grid-cols-3 gap-3 border-y border-slate-100 py-3 text-xs">
                <div>
                  <span className="text-slate-500">Unique Categories</span>
                  <div className="font-mono text-sm font-semibold tabular-nums text-slate-900">
                    {activeColumn.categoricalSummary.uniqueCount}
                  </div>
                </div>
                <div>
                  <span className="text-slate-500">Case Conflicts</span>
                  <div className="font-mono text-sm font-semibold tabular-nums text-slate-900">
                    {activeColumn.categoricalSummary.inconsistentCaseCount}
                  </div>
                </div>
                <div>
                  <span className="text-slate-500">Whitespace Issues</span>
                  <div className="font-mono text-sm font-semibold tabular-nums text-slate-900">
                    {activeColumn.categoricalSummary.whitespaceIssueCount}
                  </div>
                </div>
              </div>

              <div className="h-56 w-full" data-testid="categorical-bar-chart">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={activeColumn.categoricalSummary.topValues.slice(0, 7)}
                    layout="vertical"
                    margin={{ top: 4, right: 16, left: 10, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis type="number" tick={{ fontSize: 11, fill: '#475569' }} />
                    <YAxis
                      type="category"
                      dataKey="value"
                      width={100}
                      tick={{ fontSize: 11, fill: '#334155' }}
                    />
                    <Tooltip
                      contentStyle={{
                        fontSize: '12px',
                        borderRadius: '8px',
                        border: '1px solid #e2e8f0',
                      }}
                    />
                    <Bar
                      dataKey="count"
                      name="Frequency"
                      fill="#0F172A"
                      radius={[0, 4, 4, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          ) : (
            <div className="mt-6 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
              <p className="font-medium text-slate-800">
                Sample values for {activeColumn?.name ?? 'column'}:
              </p>
              <p className="mt-1.5 font-mono text-slate-700">
                {activeColumn?.sampleValues.length
                  ? activeColumn.sampleValues.join(' · ')
                  : 'No non-missing sample values'}
              </p>
            </div>
          )}
        </section>

        {/* Section D: Missing Values Analysis */}
        <section className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900">
                Missing Values Analysis
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Percentage of blank cells across all {profile.totalRows.toLocaleString()} rows
              </p>
            </div>
            <Info className="h-4 w-4 text-blue-600" aria-hidden="true" />
          </div>

          {missingChartData.length > 0 ? (
            <div className="mt-4 h-64 w-full" data-testid="missing-values-chart">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={missingChartData}
                  layout="vertical"
                  margin={{ top: 4, right: 20, left: 12, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis
                    type="number"
                    domain={[0, 100]}
                    unit="%"
                    tick={{ fontSize: 11, fill: '#475569' }}
                  />
                  <YAxis
                    type="category"
                    dataKey="column"
                    width={110}
                    tick={{ fontSize: 11, fill: '#334155' }}
                  />
                  <Tooltip
                    formatter={(value: unknown) => [`${value}% missing`, 'Missing Rate']}
                    contentStyle={{
                      fontSize: '12px',
                      borderRadius: '8px',
                      border: '1px solid #e2e8f0',
                    }}
                  />
                  <Bar
                    dataKey="missingPercent"
                    name="Missing %"
                    fill="#D97706"
                    radius={[0, 4, 4, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="mt-6 space-y-3">
              <div className="flex items-center gap-3 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
                <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" aria-hidden="true" />
                <span>
                  Zero blank cells across uploaded columns
                  {profile.failedConversionCellCount > 0
                    ? ` (however, ${profile.failedConversionCellCount} unparseable token(s) reduced effective completeness to ${profile.completenessPercent}%).`
                    : '.'}
                </span>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Side-by-Side IQR vs. Z-Score Outlier Comparison & Methodology Guide */}
      {numericColumnsWithStats.length > 0 && (
        <section className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex items-center gap-2">
            <Scale className="h-4 w-4 text-blue-600" aria-hidden="true" />
            <h3 className="font-display text-base font-semibold text-slate-900">
              Outlier Comparison: IQR vs. Z-Score & Methodology Guide
            </h3>
          </div>

          <div className="mt-4 grid gap-6 lg:grid-cols-3">
            <div className="overflow-x-auto rounded-lg border border-slate-200 lg:col-span-2">
              <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                <thead className="bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Numeric Column</th>
                    <th className="px-4 py-2.5 text-right font-semibold">
                      IQR Outliers (1.5×)
                    </th>
                    <th className="px-4 py-2.5 text-right font-semibold">
                      Z-Score Outliers (|z|&gt;3)
                    </th>
                    <th className="px-4 py-2.5 text-right font-semibold">IQR Fences</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {numericColumnsWithStats.map((col) => (
                    <tr key={col.name}>
                      <td className="px-4 py-2 font-mono font-medium text-slate-900">
                        {col.name}
                      </td>
                      <td className="px-4 py-2 text-right font-mono tabular-nums text-amber-700">
                        {col.numericSummary!.outlierCount} ({col.numericSummary!.outlierPercent}
                        %)
                      </td>
                      <td className="px-4 py-2 text-right font-mono tabular-nums text-blue-700">
                        {col.numericSummary!.zScoreOutlierCount} (
                        {col.numericSummary!.zScoreOutlierPercent}%)
                      </td>
                      <td className="px-4 py-2 text-right font-mono tabular-nums text-slate-600">
                        [{col.numericSummary!.lowerFence}, {col.numericSummary!.upperFence}]
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="space-y-3 rounded-lg bg-slate-50 p-4 text-xs leading-relaxed text-slate-700">
              <div>
                <h4 className="font-semibold text-slate-900">IQR Rule (1.5 × IQR)</h4>
                <p className="mt-0.5 text-slate-600">
                  Uses non-parametric quartiles (Q1 and Q3). Ideal for skewed business metrics like
                  salaries, spend, or tenure because extreme values do not distort the fences.
                </p>
              </div>
              <div className="border-t border-slate-200 pt-3">
                <h4 className="font-semibold text-slate-900">Z-Score Rule (|z| &gt; 3)</h4>
                <p className="mt-0.5 text-slate-600">
                  Measures standard deviations from the mean, assuming roughly normal bell-curve
                  distributions. One extreme point inflates standard deviation and can mask moderate
                  anomalies.
                </p>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Section C & E: Data Quality Report & Suggested Preprocessing */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-600" aria-hidden="true" />
            <h3 className="font-display text-base font-semibold text-slate-900">
              Data Quality Report
            </h3>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Automated checks for conversion failures, missingness, duplicates, dual outliers,
            leakage, and sensitive attributes.
          </p>

          {profile.qualityIssues.length === 0 ? (
            <div className="mt-4 flex items-center gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
              <span>No structural data quality warnings were flagged.</span>
            </div>
          ) : (
            <ul className="mt-4 divide-y divide-slate-200">
              {profile.qualityIssues.map((issue) => (
                <li key={issue.id} className="py-3.5 first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-900">
                      {issue.title}
                    </span>
                    <span
                      className={`text-xs font-medium capitalize ${
                        issue.severity === 'high'
                          ? 'text-red-700'
                          : issue.severity === 'medium'
                          ? 'text-amber-700'
                          : 'text-slate-600'
                      }`}
                    >
                      {issue.severity} severity · {issue.metricValue}
                    </span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">
                    {issue.detail}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex items-center gap-2">
            <Wrench className="h-4 w-4 text-blue-600" aria-hidden="true" />
            <h3 className="font-display text-base font-semibold text-slate-900">
              Suggested Preprocessing Pipeline
            </h3>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Recommended scaling, encoding, imputation, and feature-filtering transformations.
          </p>

          {profile.preprocessingSuggestions.length === 0 ? (
            <p className="mt-4 text-sm text-slate-600">
              Minimal preprocessing needed beyond standard train/test splitting.
            </p>
          ) : (
            <ul className="mt-4 divide-y divide-slate-200">
              {profile.preprocessingSuggestions.map((step) => (
                <li key={step.id} className="py-3.5 first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-900">
                      {step.technique}
                    </span>
                    <span className="text-xs font-medium capitalize text-blue-700">
                      {step.priority} priority
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-800">{step.action}</p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-500">
                    Why necessary: {step.rationale}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
