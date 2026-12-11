import { CheckCircle2, Cpu, Database, Lock, ShieldCheck } from 'lucide-react';

export function AboutView() {
  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <h2 className="font-display text-xl font-semibold text-slate-900">
          About DataSense AI – Intelligent Data Analytics Advisor
        </h2>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-slate-600">
          DataSense AI pairs deterministic, programmatic dataset profiling with Gemini
          AI reasoning to help analysts, data scientists, and business teams evaluate
          new tabular datasets quickly, avoid common modeling pitfalls, and select
          methodologies aligned with real data characteristics.
        </p>

        <div className="mt-6 grid gap-6 border-t border-slate-200 pt-6 md:grid-cols-2">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Database className="h-4 w-4 text-blue-600" aria-hidden="true" />
              <span>Programmatic Profiling First</span>
            </div>
            <p className="text-xs leading-relaxed text-slate-600">
              Every statistic—row counts, missing-value percentages, duplicates, means,
              medians, standard deviations, IQR outliers, and cardinality metrics—is
              computed deterministically from your uploaded CSV or Excel file using
              PapaParse and SheetJS. Gemini never invents column names or statistics.
            </p>
          </div>

          <div className="space-y-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Cpu className="h-4 w-4 text-blue-600" aria-hidden="true" />
              <span>Dynamic Gemini Advisory</span>
            </div>
            <p className="text-xs leading-relaxed text-slate-600">
              Computed schema metadata, quality warnings, and a compact representative
              sample are sent to our backend server, which invokes the Google Gen AI SDK
              to evaluate objectives, rank algorithms, suggest statistical tests, and
              map business applications to your dataset&apos;s domain.
            </p>
          </div>

          <div className="space-y-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <ShieldCheck className="h-4 w-4 text-blue-600" aria-hidden="true" />
              <span>Reliability & Epistemic Honesty</span>
            </div>
            <p className="text-xs leading-relaxed text-slate-600">
              Suitability scores represent qualitative architectural fit—never measured
              model accuracy. DataSense AI explicitly flags insufficient sample sizes,
              unsuitable targets, potential target leakage, and the boundary between
              statistical correlation and causal proof.
            </p>
          </div>

          <div className="space-y-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Lock className="h-4 w-4 text-blue-600" aria-hidden="true" />
              <span>Server-Side Credential Isolation</span>
            </div>
            <p className="text-xs leading-relaxed text-slate-600">
              All Gemini API calls execute strictly on the Node.js backend using
              environment secrets. API credentials are never bundled into or exposed
              to browser client code.
            </p>
          </div>
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <h3 className="font-display text-base font-semibold text-slate-900">
          Supported Analytical Workflow
        </h3>
        <ul className="mt-4 grid gap-3 text-xs text-slate-700 sm:grid-cols-2 lg:grid-cols-3">
          {[
            'CSV, XLSX, and XLS ingestion with multi-sheet selection',
            'Automated type inference (numeric, categorical, datetime, text, boolean, ID)',
            'Missing value, duplicate, outlier, and leakage diagnostics',
            'Manual objective and target variable override with regeneration',
            'Ranked ML algorithms and statistical testing roadmap',
            'One-click PDF executive advisory report export',
          ].map((item) => (
            <li key={item} className="flex items-start gap-2">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
