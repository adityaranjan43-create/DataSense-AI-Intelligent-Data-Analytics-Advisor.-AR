import { AlertTriangle, Briefcase, CheckCircle2, ShieldAlert } from 'lucide-react';
import type { DatasetProfile, GeminiAnalysisResult } from '../types/analytics';

interface InsightsViewProps {
  profile: DatasetProfile;
  analysis: GeminiAnalysisResult;
}

export function InsightsView({ profile, analysis }: InsightsViewProps) {
  return (
    <div className="space-y-6">
      {/* Section K: Business Applications & Expected Outcomes */}
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
          <div className="flex items-center gap-2.5">
            <Briefcase className="h-5 w-5 text-blue-600" aria-hidden="true" />
            <div>
              <h2 className="font-display text-lg font-semibold text-slate-900">
                Business Applications & Expected Outcomes
              </h2>
              <p className="text-xs text-slate-500">
                Industry domain: {analysis.detectedDomain} · Grounded in {profile.fileName}
                {profile.tenureReferenceDate
                  ? ` · Tenure Reference Date: ${profile.tenureReferenceDate}`
                  : ''}
              </p>
            </div>
          </div>
        </div>

        <div className="mt-5 divide-y divide-slate-200">
          {analysis.businessApplications.map((app, idx) => (
            <article key={idx} className="py-5 first:pt-0 last:pb-0">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="font-display text-base font-semibold text-slate-900">
                  {idx + 1}. {app.title}
                </h3>
                <span className="text-xs font-medium text-blue-700">
                  {app.analyticalNature ? `${app.analyticalNature} · ` : ''}
                  {app.industryContext}
                </span>
              </div>

              <div className="mt-3 grid gap-4 md:grid-cols-2 text-xs leading-relaxed">
                <div className="space-y-2">
                  <p className="text-slate-700">
                    <span className="font-semibold text-slate-900">
                      Business Problem Addressed:{' '}
                    </span>
                    {app.businessProblemAddressed}
                  </p>
                  <p className="text-slate-700">
                    <span className="font-semibold text-slate-900">
                      Analytical Technique Used:{' '}
                    </span>
                    {app.technicalRecommendationLink}
                  </p>
                  <p className="text-slate-700">
                    <span className="font-semibold text-slate-900">
                      Expected Outcome:{' '}
                    </span>
                    {app.expectedOutcome}
                  </p>
                </div>

                <div className="space-y-2">
                  <div>
                    <span className="font-semibold text-slate-900">
                      Decision-Making Benefits:
                    </span>
                    <ul className="mt-1 list-disc space-y-1 pl-4 text-slate-700">
                      {app.decisionMakingBenefits.map((b, bIdx) => (
                        <li key={bIdx}>{b}</li>
                      ))}
                    </ul>
                  </div>
                  <p className="text-slate-700">
                    <span className="font-semibold text-slate-900">
                      Practical Implementation:{' '}
                    </span>
                    {app.practicalImplementation}
                  </p>
                  <p className="text-amber-800">
                    <span className="font-semibold">Limitations & Risks: </span>
                    {app.limitationsAndRisks}
                  </p>
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* Section L & M: Limitations, Ethics, Reliability & Next Steps */}
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex items-center gap-2.5">
          <ShieldAlert className="h-5 w-5 text-amber-600" aria-hidden="true" />
          <h2 className="font-display text-lg font-semibold text-slate-900">
            Limitations, Ethics & Final Next Steps
          </h2>
        </div>

        <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-4 text-xs leading-relaxed text-amber-900">
          <div className="flex items-center gap-1.5 font-semibold">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
            <span>Descriptive vs. Predictive & Correlation Notice</span>
          </div>
          <p className="mt-1">
            {analysis.overallLimitationsAndNextSteps.correlationVsCausationWarning}
          </p>
        </div>

        {analysis.overallLimitationsAndNextSteps.ethicsAndFairnessNotes &&
          analysis.overallLimitationsAndNextSteps.ethicsAndFairnessNotes.length > 0 && (
            <div className="mt-4 rounded-lg border border-blue-200 bg-blue-50/60 p-4 text-xs leading-relaxed text-slate-800">
              <div className="font-semibold text-slate-900">
                Fairness & Sensitive-Attribute Safeguards
              </div>
              <ul className="mt-1.5 list-disc space-y-1 pl-4 text-slate-700">
                {analysis.overallLimitationsAndNextSteps.ethicsAndFairnessNotes.map(
                  (note, idx) => (
                    <li key={idx}>{note}</li>
                  )
                )}
              </ul>
            </div>
          )}

        <div className="mt-5 grid gap-6 md:grid-cols-3 text-xs leading-relaxed">
          <div>
            <h3 className="font-semibold text-slate-900">
              AI Recommendation Caveats
            </h3>
            <ul className="mt-2 list-disc space-y-1.5 pl-4 text-slate-600">
              {analysis.overallLimitationsAndNextSteps.aiRecommendationCaveats.map(
                (item, i) => (
                  <li key={i}>{item}</li>
                )
              )}
            </ul>
          </div>

          <div>
            <h3 className="font-semibold text-slate-900">Dataset Limitations</h3>
            <ul className="mt-2 list-disc space-y-1.5 pl-4 text-slate-600">
              {analysis.overallLimitationsAndNextSteps.dataLimitations.map((item, i) => (
                <li key={i}>{item}</li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className="flex items-center gap-1.5 font-semibold text-emerald-800">
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              <span>Recommended Next Steps</span>
            </h3>
            <ol className="mt-2 list-decimal space-y-1.5 pl-4 text-slate-700">
              {analysis.overallLimitationsAndNextSteps.recommendedNextSteps.map(
                (item, i) => (
                  <li key={i}>{item}</li>
                )
              )}
            </ol>
          </div>
        </div>
      </section>
    </div>
  );
}
