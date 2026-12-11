import { useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Award,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Info,
  Layers,
  Loader2,
  RefreshCw,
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
  AnalyticalObjectiveId,
  DatasetProfile,
  GeminiAnalysisResult,
} from '../types/analytics';

interface RecommendationsViewProps {
  profile: DatasetProfile;
  analysis: GeminiAnalysisResult | null;
  selectedObjective: AnalyticalObjectiveId;
  onObjectiveChange: (objective: AnalyticalObjectiveId) => void;
  selectedTarget: string;
  onTargetChange: (target: string) => void;
  onRegenerate: () => Promise<void>;
  isAnalyzing: boolean;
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

export function RecommendationsView({
  profile,
  analysis,
  selectedObjective,
  onObjectiveChange,
  selectedTarget,
  onTargetChange,
  onRegenerate,
  isAnalyzing,
  analysisError,
}: RecommendationsViewProps) {
  const [expandedRank, setExpandedRank] = useState<number | null>(1);

  const targetEligibleColumns = profile.columns.filter(
    (c) => !c.isConstant && !c.isIdentifier && c.inferredType !== 'empty'
  );

  return (
    <div className="space-y-6">
      {/* Objective & Target Controls */}
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900">
              Analytical Objective & Target Configuration
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Override the analytical objective or target variable and regenerate verified Gemini
              recommendations at any time.
            </p>
          </div>
          {analysis && (
            <div className="text-xs text-slate-600">
              Detected domain:{' '}
              <span className="font-semibold text-slate-900">
                {analysis.detectedDomain}
              </span>
              {analysis.modelUsed ? (
                <span className="text-slate-500"> · Verified model: {analysis.modelUsed}</span>
              ) : null}
            </div>
          )}
        </div>

        <div className="mt-4 grid gap-4 md:grid-cols-3">
          <div>
            <label
              htmlFor="rec-objective-select"
              className="block text-xs font-medium text-slate-700"
            >
              Analytical Objective
            </label>
            <select
              id="rec-objective-select"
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
              htmlFor="rec-target-select"
              className="block text-xs font-medium text-slate-700"
            >
              Target Variable (Optional)
            </label>
            <select
              id="rec-target-select"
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
              onClick={() => void onRegenerate()}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-700 disabled:opacity-60 whitespace-nowrap"
            >
              {isAnalyzing ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Analyzing with Gemini...</span>
                </>
              ) : (
                <>
                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                  <span>
                    {analysis
                      ? 'Regenerate Recommendations'
                      : 'Generate AI Recommendations'}
                  </span>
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

      {/* Section F: Programmatic Analytical Objective Suitability Matrix */}
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <h3 className="font-display text-base font-semibold text-slate-900">
          Possible Analytical Objectives
        </h3>
        <p className="mt-0.5 text-xs text-slate-500">
          Programmatic evaluation of candidate objectives based on column types, row count, and
          temporal structure.
        </p>

        <div className="mt-4 overflow-x-auto rounded-lg border border-slate-200">
          <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
            <thead className="bg-slate-50 text-slate-600">
              <tr>
                <th className="px-4 py-3 font-semibold">Objective</th>
                <th className="px-4 py-3 font-semibold">Suitability</th>
                <th className="px-4 py-3 font-semibold">Candidate Targets</th>
                <th className="px-4 py-3 font-semibold">Assessment Rationale</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {profile.objectiveCandidates.map((item) => (
                <tr key={item.objective} className="hover:bg-slate-50/60">
                  <td className="px-4 py-2.5 font-medium text-slate-900 whitespace-nowrap">
                    {item.objective}
                  </td>
                  <td className="px-4 py-2.5 whitespace-nowrap">
                    <span
                      className={`font-medium ${
                        item.suitability === 'Recommended'
                          ? 'text-emerald-700'
                          : item.suitability === 'Possible'
                          ? 'text-blue-700'
                          : 'text-slate-500'
                      }`}
                    >
                      {item.suitability}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 font-mono text-slate-600">
                    {item.candidateTargets.length > 0
                      ? item.candidateTargets.slice(0, 3).join(', ')
                      : 'Unsupervised / N/A'}
                  </td>
                  <td className="px-4 py-2.5 text-slate-600">{item.reason}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {isAnalyzing && !analysis && (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center">
          <Loader2 className="mx-auto h-8 w-8 animate-spin text-blue-600" aria-hidden="true" />
          <p className="mt-3 font-display text-base font-semibold text-slate-900">
            Generating Dataset-Specific Recommendations...
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Evaluating column distributions, conversion audits, mixed-data constraints, and
            algorithm suitability via Gemini.
          </p>
        </div>
      )}

      {analysis && (
        <>
          {/* Section G: Recommended Target and Input Variables */}
          <section className="rounded-xl border border-slate-200 bg-white p-6">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900">
                  Target & Input Variable Selection
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Selected Objective:{' '}
                  <span className="font-semibold text-slate-900">
                    {analysis.objectiveAssessment.selectedObjective}
                  </span>{' '}
                  · Recommended Primary Objective:{' '}
                  <span className="font-semibold text-blue-700">
                    {analysis.objectiveAssessment.recommendedObjective}
                  </span>
                </p>
              </div>
              <div
                className={`flex items-center gap-1.5 text-xs font-medium ${
                  analysis.objectiveAssessment.isTargetSuitable
                    ? 'text-emerald-700'
                    : 'text-amber-700'
                }`}
              >
                {analysis.objectiveAssessment.isTargetSuitable ? (
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                )}
                <span>
                  {analysis.objectiveAssessment.isTargetSuitable
                    ? 'Objective & target structure verified'
                    : 'Target / objective caution flagged'}
                </span>
              </div>
            </div>

            <p className="mt-4 text-sm leading-relaxed text-slate-700">
              {analysis.objectiveAssessment.targetSuitabilityExplanation}
            </p>

            {profile.tenureReferenceDate && (
              <p className="mt-2 font-mono text-xs text-blue-800">
                Derived feature active: employee_tenure_years (Reference Date:{' '}
                {profile.tenureReferenceDate})
              </p>
            )}

            <div className="mt-5 grid gap-6 md:grid-cols-3">
              <div>
                <h4 className="text-xs font-semibold text-slate-500">
                  Recommended Target Variable
                </h4>
                <p className="mt-1.5 font-mono text-sm font-semibold text-slate-900">
                  {analysis.objectiveAssessment.recommendedTargetVariable ??
                    'None (Unsupervised / Exploratory)'}
                </p>
              </div>

              <div>
                <h4 className="text-xs font-semibold text-slate-500">
                  Recommended Input Variables (
                  {analysis.objectiveAssessment.recommendedInputVariables.length})
                </h4>
                <p className="mt-1.5 font-mono text-xs leading-relaxed text-slate-800">
                  {analysis.objectiveAssessment.recommendedInputVariables.length > 0
                    ? analysis.objectiveAssessment.recommendedInputVariables.join(', ')
                    : 'None identified'}
                </p>
              </div>

              <div>
                <h4 className="text-xs font-semibold text-slate-500">
                  Excluded Columns ({analysis.objectiveAssessment.excludedVariables.length})
                </h4>
                {analysis.objectiveAssessment.excludedVariables.length > 0 ? (
                  <ul className="mt-1.5 space-y-1 text-xs text-slate-600">
                    {analysis.objectiveAssessment.excludedVariables.map((ex) => (
                      <li key={ex.column}>
                        <span className="font-mono font-medium text-slate-800">
                          {ex.column}
                        </span>
                        : {ex.reason}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-1.5 text-xs text-slate-600">No columns excluded.</p>
                )}
              </div>
            </div>
          </section>

          {/* Section I: Best Algorithm and Justification */}
          <section className="rounded-xl border border-blue-200 bg-white p-6">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#0B192C] text-white">
                  <Award className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <div className="text-xs font-medium text-blue-700">
                    Best Suited Algorithm · {analysis.bestAlgorithm.family}
                  </div>
                  <h3 className="font-display text-xl font-bold text-slate-900">
                    {analysis.bestAlgorithm.name}
                  </h3>
                </div>
              </div>

              <div className="text-right">
                <div className="text-xs text-slate-500">
                  Qualitative Suitability Score
                </div>
                <div className="font-mono text-2xl font-bold tabular-nums text-blue-700">
                  {analysis.bestAlgorithm.qualitativeSuitabilityScore}/100
                </div>
              </div>
            </div>

            <div className="mt-3 flex items-start gap-2 rounded-lg bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-600" aria-hidden="true" />
              <span>
                Note: Suitability scores are AI-generated qualitative assessments of architectural
                fit based on dataset characteristics—not measured model accuracy. No model has
                been trained.
              </span>
            </div>

            <div className="mt-4 space-y-3 text-sm leading-relaxed text-slate-700">
              <p>
                <span className="font-semibold text-slate-900">Reason for selection: </span>
                {analysis.bestAlgorithm.reasonForSelection}
              </p>
              <p>
                <span className="font-semibold text-slate-900">
                  Why suitable for this dataset:{' '}
                </span>
                {analysis.bestAlgorithm.whySuitableForDataset}
              </p>
            </div>

            <div className="mt-5 grid gap-5 border-t border-slate-200 pt-5 md:grid-cols-2 lg:grid-cols-4">
              <div>
                <h4 className="text-xs font-semibold text-emerald-700">Strengths</h4>
                <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-slate-700">
                  {analysis.bestAlgorithm.strengths.map((s, i) => (
                    <li key={i}>{s}</li>
                  ))}
                </ul>
              </div>
              <div>
                <h4 className="text-xs font-semibold text-amber-700">Weaknesses</h4>
                <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-slate-700">
                  {analysis.bestAlgorithm.weaknesses.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              </div>
              <div>
                <h4 className="text-xs font-semibold text-slate-800">
                  Data Requirements & Assumptions
                </h4>
                <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-slate-700">
                  {analysis.bestAlgorithm.dataRequirementsAndAssumptions.map((d, i) => (
                    <li key={i}>{d}</li>
                  ))}
                </ul>
              </div>
              <div>
                <h4 className="text-xs font-semibold text-slate-800">
                  Preprocessing & Limitations
                </h4>
                <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-slate-700">
                  {analysis.bestAlgorithm.preprocessingRequired.map((p, i) => (
                    <li key={`p-${i}`}>{p}</li>
                  ))}
                  {analysis.bestAlgorithm.limitations.map((l, i) => (
                    <li key={`l-${i}`} className="text-slate-500">
                      {l}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </section>

          {/* Section H: Ranked Machine Learning Algorithms & Comparison */}
          <section className="rounded-xl border border-slate-200 bg-white p-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900">
                  Ranked Algorithm Comparison
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Qualitative architectural suitability ranking across dynamically selected models for{' '}
                  {analysis.objectiveAssessment.selectedObjective}.
                </p>
              </div>
            </div>

            <div className="mt-5 grid gap-6 lg:grid-cols-3">
              <div className="h-64 lg:col-span-1" data-testid="algorithm-ranking-chart">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={analysis.rankedAlgorithms.map((a) => ({
                      name: a.name.length > 22 ? `${a.name.slice(0, 21)}…` : a.name,
                      score: a.qualitativeSuitabilityScore,
                    }))}
                    layout="vertical"
                    margin={{ top: 4, right: 16, left: 4, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis
                      type="number"
                      domain={[0, 100]}
                      tick={{ fontSize: 11, fill: '#475569' }}
                    />
                    <YAxis
                      type="category"
                      dataKey="name"
                      width={148}
                      tick={{ fontSize: 11, fill: '#0f172a' }}
                    />
                    <Tooltip
                      formatter={(val: unknown) => [
                        `${val}/100 (Qualitative Fit)`,
                        'Suitability Score',
                      ]}
                      contentStyle={{
                        fontSize: '12px',
                        borderRadius: '8px',
                        border: '1px solid #e2e8f0',
                      }}
                    />
                    <Bar
                      dataKey="score"
                      fill="#2563EB"
                      radius={[0, 4, 4, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <div className="overflow-x-auto rounded-lg border border-slate-200 lg:col-span-2">
                <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                  <thead className="bg-slate-50 text-slate-600">
                    <tr>
                      <th className="px-3 py-3 font-semibold">Rank</th>
                      <th className="px-3 py-3 font-semibold">Algorithm</th>
                      <th className="px-3 py-3 text-right font-semibold">
                        Qualitative Fit
                      </th>
                      <th className="px-3 py-3 font-semibold">Complexity</th>
                      <th className="px-3 py-3 font-semibold">Interpretability</th>
                      <th className="px-3 py-3 font-semibold">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {analysis.rankedAlgorithms.map((alg) => {
                      const isOpen = expandedRank === alg.rank;
                      return (
                        <tr key={alg.rank} className="hover:bg-slate-50/70">
                          <td className="px-3 py-2.5 font-mono font-semibold tabular-nums text-slate-900">
                            #{alg.rank}
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="font-semibold text-slate-900">{alg.name}</div>
                            <div className="text-[11px] text-slate-500">{alg.family}</div>
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono font-semibold tabular-nums text-blue-700">
                            {alg.qualitativeSuitabilityScore}/100
                          </td>
                          <td className="px-3 py-2.5 text-slate-700">{alg.complexity}</td>
                          <td className="px-3 py-2.5 text-slate-700">
                            {alg.interpretability}
                          </td>
                          <td className="px-3 py-2.5">
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedRank(isOpen ? null : alg.rank)
                              }
                              aria-expanded={isOpen}
                              className="inline-flex items-center gap-1 font-medium text-blue-700 hover:text-blue-900 whitespace-nowrap"
                            >
                              <span>{isOpen ? 'Hide' : 'Inspect'}</span>
                              {isOpen ? (
                                <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                              ) : (
                                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                              )}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {expandedRank !== null &&
              (() => {
                const alg = analysis.rankedAlgorithms.find(
                  (a) => a.rank === expandedRank
                );
                if (!alg) return null;
                return (
                  <div className="mt-5 border-t border-slate-200 pt-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="font-display text-sm font-semibold text-slate-900">
                        Rank #{alg.rank}: {alg.name} — Detailed Evaluation
                      </h4>
                      <span className="font-mono text-xs text-slate-500">
                        {alg.family} · Qualitative Score {alg.qualitativeSuitabilityScore}/100
                      </span>
                    </div>
                    <p className="mt-2 text-xs leading-relaxed text-slate-700">
                      <span className="font-semibold text-slate-900">Selection Rationale: </span>
                      {alg.reasonForSelection} {alg.whySuitableForDataset}
                    </p>
                    <div className="mt-4 grid gap-4 md:grid-cols-3 text-xs">
                      <div>
                        <span className="font-semibold text-slate-800">Strengths</span>
                        <ul className="mt-1 list-disc space-y-1 pl-4 text-slate-600">
                          {alg.strengths.map((s, idx) => (
                            <li key={idx}>{s}</li>
                          ))}
                        </ul>
                      </div>
                      <div>
                        <span className="font-semibold text-slate-800">Weaknesses</span>
                        <ul className="mt-1 list-disc space-y-1 pl-4 text-slate-600">
                          {alg.weaknesses.map((w, idx) => (
                            <li key={idx}>{w}</li>
                          ))}
                        </ul>
                      </div>
                      <div>
                        <span className="font-semibold text-slate-800">
                          Assumptions, Preprocessing & Limits
                        </span>
                        <p className="mt-1 text-slate-600">
                          {alg.dataRequirementsAndAssumptions}
                        </p>
                        <p className="mt-1 text-slate-600">
                          <span className="font-medium text-slate-800">Prep: </span>
                          {alg.preprocessingRequired.join('; ')}
                        </p>
                        <p className="mt-1 text-slate-500">
                          <span className="font-medium text-slate-700">Limitations: </span>
                          {alg.limitations}
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })()}
          </section>

          {/* Clustering & Mixed-Data Advisory */}
          {analysis.clusteringGuidance &&
            analysis.clusteringGuidance.recommendedClusteringMethods.length > 0 && (
              <section className="rounded-xl border border-slate-200 bg-white p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Layers className="h-4 w-4 text-blue-600" aria-hidden="true" />
                    <h3 className="font-display text-base font-semibold text-slate-900">
                      {['Clustering', 'Customer Segmentation'].includes(
                        analysis.objectiveAssessment.selectedObjective
                      )
                        ? 'Clustering Strategy, Mixed-Data Methods & Validation Plan'
                        : `Exploratory Clustering Reference (Separate from ${analysis.objectiveAssessment.selectedObjective})`}
                    </h3>
                  </div>
                  <span className="text-xs font-medium text-slate-500">
                    {analysis.clusteringGuidance.isApplicable
                      ? 'Optional unsupervised companion'
                      : 'Exploratory clustering reference'}
                  </span>
                </div>

                <p className="mt-2 text-xs leading-relaxed text-slate-700">
                  {analysis.clusteringGuidance.dataMixSummary}
                </p>

                <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
                  <span className="font-semibold">Descriptive Boundary: </span>
                  {analysis.clusteringGuidance.descriptiveVsPredictiveNote}
                </div>

                <div className="mt-4 overflow-x-auto rounded-lg border border-slate-200">
                  <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                    <thead className="bg-slate-50 text-slate-600">
                      <tr>
                        <th className="px-4 py-2.5 font-semibold">Clustering Method</th>
                        <th className="px-4 py-2.5 font-semibold">Suitability</th>
                        <th className="px-4 py-2.5 font-semibold">Rationale & Data Fit</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 bg-white">
                      {analysis.clusteringGuidance.recommendedClusteringMethods.map(
                        (m, idx) => (
                          <tr key={idx}>
                            <td className="px-4 py-2.5 font-semibold text-slate-900 whitespace-nowrap">
                              {m.method}
                            </td>
                            <td
                              className={`px-4 py-2.5 font-medium whitespace-nowrap ${
                                m.suitability === 'Primary'
                                  ? 'text-emerald-700'
                                  : m.suitability === 'Alternative'
                                  ? 'text-blue-700'
                                  : 'text-slate-500'
                              }`}
                            >
                              {m.suitability}
                            </td>
                            <td className="px-4 py-2.5 text-slate-600">{m.rationale}</td>
                          </tr>
                        )
                      )}
                    </tbody>
                  </table>
                </div>

                {analysis.clusteringGuidance.recommendedEvaluationTechniques.length > 0 && (
                  <div className="mt-4 border-t border-slate-200 pt-4">
                    <h4 className="text-xs font-semibold text-slate-800">
                      Recommended Clustering Validation & Dimensionality Techniques (Not Executed)
                    </h4>
                    <ul className="mt-2 divide-y divide-slate-100 text-xs">
                      {analysis.clusteringGuidance.recommendedEvaluationTechniques.map(
                        (t, idx) => (
                          <li
                            key={idx}
                            className="flex flex-wrap items-baseline justify-between gap-2 py-2 first:pt-0 last:pb-0"
                          >
                            <div>
                              <span className="font-semibold text-slate-900">
                                {t.technique}:{' '}
                              </span>
                              <span className="text-slate-600">{t.purpose}</span>
                            </div>
                            <span className="font-mono text-[11px] text-slate-500">
                              {t.executionStatus}
                            </span>
                          </li>
                        )
                      )}
                    </ul>
                  </div>
                )}
              </section>
            )}

          {/* Section J: Statistical & Analytical Techniques */}
          <section className="rounded-xl border border-slate-200 bg-white p-6">
            <h3 className="font-display text-base font-semibold text-slate-900">
              Recommended Statistical & Analytical Techniques
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Complementary statistical methods tailored to your columns, distinguishing observed
              association from causal proof.
            </p>

            <div className="mt-4 divide-y divide-slate-200">
              {analysis.statisticalTechniques.map((tech, idx) => (
                <article key={idx} className="py-4 first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h4 className="text-sm font-semibold text-slate-900">
                      {tech.name}
                    </h4>
                    <span className="text-xs font-medium text-blue-700">
                      {tech.category}
                    </span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-700">
                    <span className="font-semibold text-slate-900">Why appropriate: </span>
                    {tech.whyAppropriateForDataset}
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">
                    <span className="font-semibold text-slate-800">When to apply: </span>
                    {tech.whenToUse}
                  </p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                    <span>
                      Columns:{' '}
                      <span className="font-mono text-slate-700">
                        {tech.relevantColumns.join(', ') || 'Dataset-wide'}
                      </span>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{tech.correlationVsCausationNote}</span>
                  </div>
                </article>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
