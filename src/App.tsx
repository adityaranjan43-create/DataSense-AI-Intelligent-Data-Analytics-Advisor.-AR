import { useCallback, useState } from 'react';
import { AlertCircle } from 'lucide-react';
import { AboutView } from './components/AboutView';
import { DashboardSummaryView } from './components/DashboardSummaryView';
import { DataProfileView } from './components/DataProfileView';
import { InsightsView } from './components/InsightsView';
import { RecommendationsView } from './components/RecommendationsView';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { UploadView } from './components/UploadView';
import type {
  AnalyticalObjectiveId,
  DatasetProfile,
  GeminiAnalysisResult,
  NavSection,
} from './types/analytics';
import { parseDatasetFile, type ParsedWorkbook } from './utils/fileParser';
import { exportAnalysisReportPdf } from './utils/pdfExport';
import { profileDataset } from './utils/profiler';

export default function App() {
  const [activeSection, setActiveSection] = useState<NavSection>('upload');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [workbook, setWorkbook] = useState<ParsedWorkbook | null>(null);
  const [selectedSheet, setSelectedSheet] = useState<string>('');
  const [profile, setProfile] = useState<DatasetProfile | null>(null);
  const [analysis, setAnalysis] = useState<GeminiAnalysisResult | null>(null);

  const [selectedObjective, setSelectedObjective] =
    useState<AnalyticalObjectiveId>('auto');
  const [selectedTarget, setSelectedTarget] = useState<string>('');
  const [tenureReferenceDate, setTenureReferenceDate] = useState<string>(() =>
    new Date().toISOString().slice(0, 10)
  );

  const [isParsing, setIsParsing] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [pdfError, setPdfError] = useState<string | null>(null);

  const buildProfileFromWorkbook = useCallback(
    (
      wb: ParsedWorkbook,
      sheetName: string,
      refDate: string,
      preserveSelection = false
    ) => {
      const { headers, rows } = wb.getSheetData(sheetName);
      const computed = profileDataset({
        rows,
        headers,
        fileName: wb.fileName,
        fileSizeBytes: wb.fileSizeBytes,
        fileType: wb.fileType,
        sheetName: wb.fileType === 'csv' ? undefined : sheetName,
        availableSheets: wb.fileType === 'csv' ? undefined : wb.sheetNames,
        referenceDate: refDate,
      });
      setProfile(computed);
      setAnalysis(null);
      setAnalysisError(null);
      setPdfError(null);
      if (!preserveSelection) {
        setSelectedObjective('auto');
        setSelectedTarget('');
      }
    },
    []
  );

  const handleFileSelected = useCallback(
    async (file: File) => {
      setIsParsing(true);
      setUploadError(null);
      setAnalysisError(null);
      setPdfError(null);
      try {
        const parsedWb = await parseDatasetFile(file);
        const firstSheet = parsedWb.sheetNames[0];
        setWorkbook(parsedWb);
        setSelectedSheet(firstSheet);
        buildProfileFromWorkbook(parsedWb, firstSheet, tenureReferenceDate, false);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Unable to parse the selected file.';
        setUploadError(msg);
      } finally {
        setIsParsing(false);
      }
    },
    [buildProfileFromWorkbook, tenureReferenceDate]
  );

  const handleSheetChange = useCallback(
    (sheetName: string) => {
      if (!workbook) return;
      setUploadError(null);
      try {
        setSelectedSheet(sheetName);
        buildProfileFromWorkbook(workbook, sheetName, tenureReferenceDate, false);
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : `Unable to load sheet "${sheetName}".`;
        setUploadError(msg);
      }
    },
    [workbook, buildProfileFromWorkbook, tenureReferenceDate]
  );

  const handleReferenceDateChange = useCallback(
    (nextDate: string) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(nextDate)) return;
      setTenureReferenceDate(nextDate);
      if (workbook && selectedSheet) {
        buildProfileFromWorkbook(workbook, selectedSheet, nextDate, true);
      }
    },
    [workbook, selectedSheet, buildProfileFromWorkbook]
  );

  const handleRunAnalysis = useCallback(async () => {
    if (!profile) return;
    setIsAnalyzing(true);
    setAnalysisError(null);
    setPdfError(null);
    try {
      const response = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          profile,
          selectedObjective,
          selectedTarget: selectedTarget || null,
        }),
      });

      const payload = (await response.json()) as GeminiAnalysisResult & {
        error?: string;
      };

      if (!response.ok) {
        throw new Error(
          payload.error || `Server returned status ${response.status}`
        );
      }

      setAnalysis(payload);
      if (activeSection === 'upload') {
        setActiveSection('recommendations');
      }
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Failed to generate AI recommendations.';
      setAnalysisError(msg);
    } finally {
      setIsAnalyzing(false);
    }
  }, [profile, selectedObjective, selectedTarget, activeSection]);

  const handleReset = useCallback(() => {
    setWorkbook(null);
    setSelectedSheet('');
    setProfile(null);
    setAnalysis(null);
    setSelectedObjective('auto');
    setSelectedTarget('');
    setUploadError(null);
    setAnalysisError(null);
    setPdfError(null);
    setActiveSection('upload');
  }, []);

  const handleDownloadPdf = useCallback(() => {
    if (!profile || !analysis) return;
    try {
      setPdfError(null);
      exportAnalysisReportPdf(profile, analysis);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Unable to export PDF report due to validation failure.';
      setPdfError(msg);
    }
  }, [profile, analysis]);

  const renderEmptyDependencyNotice = (needsAnalysis: boolean) => (
    <div className="rounded-xl border border-slate-200 bg-white p-8 text-center">
      <h2 className="font-display text-lg font-semibold text-slate-900">
        {!profile
          ? 'No Dataset Uploaded Yet'
          : needsAnalysis
          ? 'AI Analysis Not Yet Generated'
          : 'Upload a Dataset'}
      </h2>
      <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-slate-600">
        {!profile
          ? 'Upload a CSV or Excel dataset first to compute column statistics, detect quality issues, and generate tailored recommendations.'
          : 'Your dataset is profiled. Run Gemini AI analysis to unlock ranked ML algorithms and industry-specific business insights.'}
      </p>
      <div className="mt-5 flex justify-center gap-3">
        {!profile ? (
          <button
            type="button"
            onClick={() => setActiveSection('upload')}
            className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
          >
            Go to Upload Dataset
          </button>
        ) : (
          <button
            type="button"
            disabled={isAnalyzing}
            onClick={() => void handleRunAnalysis()}
            className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
          >
            {isAnalyzing ? 'Analyzing...' : 'Generate AI Recommendations'}
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      <Sidebar
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        profile={profile}
        analysis={analysis}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar
          activeSection={activeSection}
          profile={profile}
          analysis={analysis}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onDownloadPdf={handleDownloadPdf}
          onReset={handleReset}
        />

        <main className="mx-auto w-full max-w-[1320px] flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {pdfError && (
            <div
              role="alert"
              className="mb-5 flex items-start justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle
                  className="mt-0.5 h-4 w-4 shrink-0 text-red-600"
                  aria-hidden="true"
                />
                <span>{pdfError}</span>
              </div>
              <button
                type="button"
                onClick={() => setPdfError(null)}
                className="text-xs font-semibold text-red-700 hover:underline shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          {activeSection === 'dashboard' && (
            <DashboardSummaryView
              profile={profile}
              analysis={analysis}
              onNavigate={setActiveSection}
              onRunAnalysis={handleRunAnalysis}
              isAnalyzing={isAnalyzing}
            />
          )}

          {activeSection === 'upload' && (
            <UploadView
              profile={profile}
              availableSheets={workbook?.sheetNames ?? []}
              selectedSheet={selectedSheet}
              onFileSelected={handleFileSelected}
              onSheetChange={handleSheetChange}
              selectedObjective={selectedObjective}
              onObjectiveChange={setSelectedObjective}
              selectedTarget={selectedTarget}
              onTargetChange={setSelectedTarget}
              tenureReferenceDate={tenureReferenceDate}
              onReferenceDateChange={handleReferenceDateChange}
              onRunAnalysis={handleRunAnalysis}
              isParsing={isParsing}
              isAnalyzing={isAnalyzing}
              uploadError={uploadError}
              analysisError={analysisError}
            />
          )}

          {activeSection === 'profile' &&
            (profile ? (
              <DataProfileView
                profile={profile}
                tenureReferenceDate={tenureReferenceDate}
                onReferenceDateChange={handleReferenceDateChange}
                onGoUpload={() => setActiveSection('upload')}
              />
            ) : (
              renderEmptyDependencyNotice(false)
            ))}

          {activeSection === 'recommendations' &&
            (profile ? (
              <RecommendationsView
                profile={profile}
                analysis={analysis}
                selectedObjective={selectedObjective}
                onObjectiveChange={setSelectedObjective}
                selectedTarget={selectedTarget}
                onTargetChange={setSelectedTarget}
                onRegenerate={handleRunAnalysis}
                isAnalyzing={isAnalyzing}
                analysisError={analysisError}
              />
            ) : (
              renderEmptyDependencyNotice(false)
            ))}

          {activeSection === 'insights' &&
            (profile && analysis ? (
              <InsightsView profile={profile} analysis={analysis} />
            ) : (
              renderEmptyDependencyNotice(Boolean(profile))
            ))}

          {activeSection === 'about' && <AboutView />}
        </main>
      </div>
    </div>
  );
}
