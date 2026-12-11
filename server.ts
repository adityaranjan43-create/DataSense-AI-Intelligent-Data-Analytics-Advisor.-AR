import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import type {
  BusinessApplication,
  ClusteringGuidance,
  DatasetProfile,
  GeminiAnalysisResult,
  RankedAlgorithm,
  StatisticalTechnique,
} from './src/types/analytics';
import {
  looksLikeCurrencyColumnName,
  looksLikeJoiningDateColumn,
  looksLikeSensitiveAttributeName,
} from './src/utils/profiler';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = 3000;

const PRIMARY_GEMINI_MODEL = 'gemini-4-hydrogen';
const FALLBACK_GEMINI_MODEL = 'gemini-3.5-flash-lite';

app.use(express.json({ limit: '6mb' }));

function createGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

let cachedCatalog: { fetchedAt: number; modelIds: Set<string> } | null = null;
const CATALOG_TTL_MS = 5 * 60 * 1000;

async function getVerifiedModelCatalog(ai: GoogleGenAI): Promise<Set<string>> {
  if (cachedCatalog && Date.now() - cachedCatalog.fetchedAt < CATALOG_TTL_MS) {
    return cachedCatalog.modelIds;
  }
  const modelIds = new Set<string>();
  const pager = await ai.models.list({ config: { pageSize: 100 } });
  for await (const m of pager) {
    if (m.name) {
      modelIds.add(m.name.replace(/^models\//, ''));
    }
  }
  cachedCatalog = { fetchedAt: Date.now(), modelIds };
  return modelIds;
}

function buildCompactContext(
  profile: DatasetProfile,
  selectedObjective: string,
  selectedTarget: string | null
): string {
  const compactColumns = profile.columns.map((c) => ({
    name: c.name,
    type: c.inferredType,
    missing: c.missingCount,
    missingPct: c.missingPercent,
    unusable: c.unusableCount,
    unique: c.uniqueCount,
    isConstant: c.isConstant,
    isIdentifier: c.isIdentifier,
    isUniqueName: c.isUniqueName ?? false,
    isJoiningDate: c.isJoiningDate ?? false,
    isDerivedFeature: c.isDerivedFeature ?? false,
    derivedFromColumn: c.derivedFromColumn,
    referenceDate: c.referenceDate,
    isHighCardinality: c.isHighCardinality,
    dateReport: c.dateParseReport
      ? {
          formats: c.dateParseReport.detectedFormats,
          parsed: c.dateParseReport.parsedCount,
          failed: c.dateParseReport.failedCount,
          ambiguous: c.dateParseReport.ambiguousCount,
          hasAmbiguous: c.dateParseReport.hasAmbiguousFormats,
        }
      : undefined,
    currencyReport: c.conversionReport
      ? {
          symbols: c.conversionReport.detectedSymbols,
          converted: c.conversionReport.convertedCount,
          failed: c.conversionReport.failedCount,
          failedExamples: c.conversionReport.failedExamples.slice(0, 3),
        }
      : undefined,
    stats: c.numericSummary
      ? {
          mean: c.numericSummary.mean,
          median: c.numericSummary.median,
          min: c.numericSummary.min,
          max: c.numericSummary.max,
          stdDev: c.numericSummary.stdDev,
          iqrOutliers: c.numericSummary.outlierCount,
          iqrOutlierPct: c.numericSummary.outlierPercent,
          zScoreOutliers: c.numericSummary.zScoreOutlierCount,
          zScoreOutlierPct: c.numericSummary.zScoreOutlierPercent,
        }
      : undefined,
    topCats: c.categoricalSummary?.topValues
      .slice(0, 3)
      .map((v) => `${v.value}(${v.count})`),
  }));

  return JSON.stringify({
    file: profile.fileName,
    sheet: profile.sheetName,
    rows: profile.totalRows,
    cols: profile.totalColumns,
    originalCols: profile.originalColumnCount,
    duplicates: profile.duplicateRowCount,
    completenessPct: profile.completenessPercent,
    rawCompletenessPct: profile.rawCompletenessPercent,
    failedConversionCells: profile.failedConversionCellCount,
    tenureReferenceDate: profile.tenureReferenceDate ?? null,
    derivedFeatures: profile.derivedFeatures,
    featureMix: {
      numericCount: profile.numericColumns.length,
      categoricalCount: profile.categoricalColumns.length,
      datetimeCount: profile.datetimeColumns.length,
      identifierOrNameCount: profile.identifierColumns.length,
      isMixedNumericAndCategorical:
        profile.numericColumns.length > 0 && profile.categoricalColumns.length > 0,
    },
    hasInsufficientData: profile.hasInsufficientData,
    columns: compactColumns,
    issues: profile.qualityIssues.map(
      (q) => `${q.severity}:${q.category}:${q.title}(${q.metricValue})`
    ),
    candidates: profile.objectiveCandidates.map((o) => ({
      obj: o.objective,
      fit: o.suitability,
      targets: o.candidateTargets.slice(0, 3),
    })),
    requestedObjective: selectedObjective || 'auto',
    requestedTarget: selectedTarget || null,
    sampleRows: profile.sampleForAi.slice(0, 3),
  });
}

const UNSUPERVISED_OBJECTIVES = new Set([
  'Clustering',
  'Customer Segmentation',
  'Anomaly Detection',
  'Exploratory Data Analysis',
  'Association Rule Mining',
]);

const CLUSTERING_ONLY_MODEL_PATTERN =
  /\b(k-?means|k-?prototypes|dbscan|hdbscan|agglomerative|hierarchical clustering|gaussian mixture|gmm)\b/i;

function resolveCanonicalVariableRoles(params: {
  profile: DatasetProfile;
  detectedDomain: string;
  rawAssessment: Partial<GeminiAnalysisResult['objectiveAssessment']> | undefined;
  selectedObjective: string;
  selectedTarget: string | null;
}): GeminiAnalysisResult['objectiveAssessment'] {
  const {
    profile,
    detectedDomain,
    rawAssessment,
    selectedObjective,
    selectedTarget,
  } = params;

  const validColumnNames = new Set(profile.columns.map((c) => c.name));
  const recommendedObjective =
    rawAssessment?.recommendedObjective ||
    profile.objectiveCandidates.find((o) => o.suitability === 'Recommended')
      ?.objective ||
    'Exploratory Data Analysis';

  const activeObjective =
    selectedObjective && selectedObjective !== 'auto'
      ? selectedObjective
      : recommendedObjective;

  let resolvedTarget: string | null = null;
  if (selectedTarget && validColumnNames.has(selectedTarget)) {
    resolvedTarget = selectedTarget;
  } else if (!UNSUPERVISED_OBJECTIVES.has(activeObjective)) {
    const candidate = rawAssessment?.recommendedTargetVariable;
    if (
      candidate &&
      candidate.toLowerCase() !== 'none' &&
      candidate.toLowerCase() !== 'null' &&
      validColumnNames.has(candidate)
    ) {
      resolvedTarget = candidate;
    }
  }

  const isCompensationContext =
    Boolean(resolvedTarget && looksLikeCurrencyColumnName(resolvedTarget)) ||
    profile.columns.some((c) => c.isJoiningDate) ||
    /hr|human resource|compensation|payroll|workforce|employee/i.test(
      detectedDomain
    );

  const hasDerivedTenure = profile.derivedFeatures.some(
    (d) => d.name === 'employee_tenure_years'
  );

  const excludedMap = new Map<string, string>();
  const addExclusion = (col: string, reason: string) => {
    if (!col || col === resolvedTarget || !validColumnNames.has(col)) return;
    if (!excludedMap.has(col)) {
      excludedMap.set(col, reason);
    }
  };

  for (const col of profile.columns) {
    if (col.name === resolvedTarget) continue;
    if (col.isUniqueName) {
      addExclusion(
        col.name,
        'Unique person/entity name excluded to prevent memorization and bias.'
      );
    } else if (col.isIdentifier) {
      addExclusion(
        col.name,
        'Unique identifier key excluded (no predictive or structural value).'
      );
    } else if (col.isConstant || col.inferredType === 'empty') {
      addExclusion(col.name, 'Zero-variance or completely empty column.');
    } else if (
      (col.isJoiningDate || looksLikeJoiningDateColumn(col.name)) &&
      hasDerivedTenure &&
      activeObjective !== 'Time-Series Forecasting'
    ) {
      addExclusion(
        col.name,
        `Raw joining date replaced by programmatic employee_tenure_years (Reference Date: ${profile.tenureReferenceDate ?? 'N/A'}).`
      );
    } else if (
      col.inferredType === 'datetime' &&
      activeObjective !== 'Time-Series Forecasting'
    ) {
      addExclusion(
        col.name,
        'Raw date column requires temporal decomposition rather than direct raw encoding.'
      );
    } else if (
      isCompensationContext &&
      looksLikeSensitiveAttributeName(col.name)
    ) {
      addExclusion(
        col.name,
        'Sensitive demographic attribute excluded from predictive inputs for fairness compliance.'
      );
    }
  }

  for (const ex of rawAssessment?.excludedVariables ?? []) {
    if (
      ex?.column &&
      ex.column !== resolvedTarget &&
      ex.column !== 'employee_tenure_years' &&
      validColumnNames.has(ex.column)
    ) {
      addExclusion(ex.column, ex.reason || 'Excluded during feature screening.');
    }
  }

  const aiInputs = (rawAssessment?.recommendedInputVariables ?? []).filter(
    (col) =>
      validColumnNames.has(col) &&
      col !== resolvedTarget &&
      !excludedMap.has(col)
  );

  const canonicalInputs =
    aiInputs.length > 0
      ? [...new Set(aiInputs)]
      : profile.columns
          .filter(
            (c) =>
              c.name !== resolvedTarget &&
              !excludedMap.has(c.name) &&
              c.inferredType !== 'text'
          )
          .map((c) => c.name);

  if (
    hasDerivedTenure &&
    resolvedTarget !== 'employee_tenure_years' &&
    !excludedMap.has('employee_tenure_years') &&
    !canonicalInputs.includes('employee_tenure_years')
  ) {
    canonicalInputs.push('employee_tenure_years');
  }

  return {
    recommendedObjective,
    selectedObjective: activeObjective,
    isTargetSuitable: rawAssessment?.isTargetSuitable ?? true,
    targetSuitabilityExplanation:
      rawAssessment?.targetSuitabilityExplanation ||
      (resolvedTarget
        ? `Target "${resolvedTarget}" modeled using ${canonicalInputs.length} approved predictor(s).`
        : `Unsupervised structure evaluated across ${canonicalInputs.length} approved feature(s).`),
    recommendedTargetVariable: resolvedTarget,
    recommendedInputVariables: canonicalInputs,
    excludedVariables: [...excludedMap.entries()].map(([column, reason]) => ({
      column,
      reason,
    })),
    unsuitableObjectives: rawAssessment?.unsuitableObjectives ?? [],
  };
}

let hydrogenDailyQuotaExhaustedAt = 0;

async function callGeminiJson<T>(
  ai: GoogleGenAI,
  availableModels: Set<string>,
  systemInstruction: string,
  contents: string
): Promise<{ data: T; modelUsed: string }> {
  const skipHydrogen =
    !availableModels.has(PRIMARY_GEMINI_MODEL) ||
    (hydrogenDailyQuotaExhaustedAt > 0 &&
      Date.now() - hydrogenDailyQuotaExhaustedAt < 60_000);

  const hasFallback = availableModels.has(FALLBACK_GEMINI_MODEL);

  if (skipHydrogen && !hasFallback) {
    throw new Error(
      `Neither ${PRIMARY_GEMINI_MODEL} nor ${FALLBACK_GEMINI_MODEL} is currently accessible in your Google Gen AI API catalog.`
    );
  }

  const attempts: Array<{ model: string; useThinking: boolean; delayMs: number }> = [
    ...(skipHydrogen
      ? []
      : [{ model: PRIMARY_GEMINI_MODEL, useThinking: true, delayMs: 0 }]),
    ...(hasFallback
      ? [
          { model: FALLBACK_GEMINI_MODEL, useThinking: false, delayMs: 0 },
          { model: FALLBACK_GEMINI_MODEL, useThinking: false, delayMs: 350 },
          { model: FALLBACK_GEMINI_MODEL, useThinking: false, delayMs: 700 },
          { model: FALLBACK_GEMINI_MODEL, useThinking: false, delayMs: 1100 },
          { model: FALLBACK_GEMINI_MODEL, useThinking: false, delayMs: 1600 },
        ]
      : []),
  ];

  let lastError: unknown = null;
  for (const step of attempts) {
    if (step.delayMs > 0) {
      await new Promise((r) => setTimeout(r, step.delayMs));
    }
    try {
      const response = await ai.models.generateContent({
        model: step.model,
        contents,
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          ...(step.useThinking
            ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
            : {}),
        },
      });
      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        throw new Error(`Model ${step.model} returned an empty response.`);
      }
      const cleaned = rawText
        .replace(/^```json\s*/i, '')
        .replace(/^```\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim();
      return { data: JSON.parse(cleaned) as T, modelUsed: step.model };
    } catch (err) {
      lastError = err;
      const errText = err instanceof Error ? err.message : String(err);
      if (step.model === PRIMARY_GEMINI_MODEL && errText.includes('PerDay')) {
        hydrogenDailyQuotaExhaustedAt = Date.now();
      }
      console.warn(`[DataSense AI] ${step.model} attempt failed:`, errText.slice(0, 200));
      const isTransient =
        errText.includes('503') ||
        errText.includes('UNAVAILABLE') ||
        errText.includes('high demand') ||
        errText.includes('429') ||
        errText.includes('RESOURCE_EXHAUSTED') ||
        err instanceof SyntaxError;
      if (!isTransient) {
        throw err;
      }
    }
  }
  throw lastError;
}

function normalizeAlgorithms(
  list: unknown,
  activeObjective: string
): RankedAlgorithm[] {
  if (!Array.isArray(list)) return [];
  const isSupervisedObjective =
    activeObjective === 'Regression' || activeObjective === 'Classification';
  const filtered = list.filter((item) => {
    const a = (item ?? {}) as Record<string, unknown>;
    const name = String(a.name ?? '');
    if (isSupervisedObjective && CLUSTERING_ONLY_MODEL_PATTERN.test(name)) {
      return false;
    }
    return true;
  });
  return filtered
    .map((item, idx) => {
      const a = (item ?? {}) as Record<string, unknown>;
      const comp = String(a.complexity ?? 'Medium');
      const interp = String(a.interpretability ?? 'Medium');
      return {
        rank: Number(a.rank ?? idx + 1),
        name: String(a.name ?? 'Algorithm'),
        family: String(a.family ?? 'Machine Learning'),
        qualitativeSuitabilityScore: Math.min(
          100,
          Math.max(1, Math.round(Number(a.qualitativeSuitabilityScore ?? 75)))
        ),
        reasonForSelection: String(a.reasonForSelection ?? ''),
        whySuitableForDataset: String(a.whySuitableForDataset ?? ''),
        strengths: Array.isArray(a.strengths) ? a.strengths.map(String) : [],
        weaknesses: Array.isArray(a.weaknesses) ? a.weaknesses.map(String) : [],
        dataRequirementsAndAssumptions: String(a.dataRequirementsAndAssumptions ?? ''),
        preprocessingRequired: Array.isArray(a.preprocessingRequired)
          ? a.preprocessingRequired.map(String)
          : [],
        limitations: String(a.limitations ?? ''),
        complexity: (['Low', 'Medium', 'High'].includes(comp) ? comp : 'Medium') as
          | 'Low'
          | 'Medium'
          | 'High',
        interpretability: (['Low', 'Medium', 'High'].includes(interp)
          ? interp
          : 'Medium') as 'Low' | 'Medium' | 'High',
      };
    })
    .sort((a, b) => {
      if (b.qualitativeSuitabilityScore !== a.qualitativeSuitabilityScore) {
        return b.qualitativeSuitabilityScore - a.qualitativeSuitabilityScore;
      }
      return a.rank - b.rank;
    })
    .map((a, idx) => ({ ...a, rank: idx + 1 }));
}

function synchronizeBestWithRanked(
  rawBest: GeminiAnalysisResult['bestAlgorithm'] | undefined,
  ranked: RankedAlgorithm[],
  activeObjective: string
): GeminiAnalysisResult['bestAlgorithm'] {
  const isSupervisedObjective =
    activeObjective === 'Regression' || activeObjective === 'Classification';
  const top = ranked[0];
  if (top) {
    if (
      rawBest &&
      rawBest.name.trim().toLowerCase() === top.name.trim().toLowerCase() &&
      !(isSupervisedObjective && CLUSTERING_ONLY_MODEL_PATTERN.test(rawBest.name))
    ) {
      return {
        ...rawBest,
        name: top.name,
        family: rawBest.family || top.family,
        qualitativeSuitabilityScore: top.qualitativeSuitabilityScore,
      };
    }
    return {
      name: top.name,
      family: top.family,
      qualitativeSuitabilityScore: top.qualitativeSuitabilityScore,
      reasonForSelection: top.reasonForSelection,
      whySuitableForDataset: top.whySuitableForDataset,
      strengths: top.strengths,
      weaknesses: top.weaknesses,
      dataRequirementsAndAssumptions: [top.dataRequirementsAndAssumptions].filter(Boolean),
      preprocessingRequired: top.preprocessingRequired,
      limitations: [top.limitations].filter(Boolean),
    };
  }
  return (
    rawBest ?? {
      name: isSupervisedObjective ? 'Ridge Regression' : 'Exploratory Analysis',
      family: isSupervisedObjective ? 'Regularized Linear' : 'Statistical',
      qualitativeSuitabilityScore: 80,
      reasonForSelection: 'Selected dynamically from dataset structure.',
      whySuitableForDataset: 'Aligned to profiled features and sample count.',
      strengths: ['Interpretable baseline'],
      weaknesses: ['Requires validation'],
      dataRequirementsAndAssumptions: ['Complete cleaned features'],
      preprocessingRequired: ['StandardScaler and category encoding'],
      limitations: ['Not yet trained or evaluated on holdout data'],
    }
  );
}

function normalizeClusteringGuidance(
  raw: ClusteringGuidance | undefined,
  profile: DatasetProfile,
  canonicalInputs: string[]
): ClusteringGuidance | undefined {
  if (!raw) return undefined;

  const approvedSet = new Set(canonicalInputs);
  const approvedNumeric = profile.numericColumns.filter((c) => approvedSet.has(c));
  const approvedCategorical = profile.categoricalColumns.filter((c) =>
    approvedSet.has(c)
  );
  const hasMixed = approvedNumeric.length > 0 && approvedCategorical.length > 0;

  let methods = (Array.isArray(raw.recommendedClusteringMethods)
    ? raw.recommendedClusteringMethods
    : []
  ).map((m) => {
    let suitability = m.suitability;
    let rationale = String(m.rationale ?? '');
    if (hasMixed) {
      if (/\bk-?prototypes\b/i.test(m.method)) {
        suitability = 'Primary';
        if (!/mixed|numeric.*categorical|categorical.*numeric/i.test(rationale)) {
          rationale = `Primary recommendation for mixed data: natively handles scaled numeric (${approvedNumeric.join(', ')}) and categorical (${approvedCategorical.join(', ')}) predictors without dummy-variable distortion. ${rationale}`;
        }
      } else if (/\bk-?means\b/i.test(m.method)) {
        suitability = 'Alternative';
        rationale = `Conditional alternative only if categorical features (${approvedCategorical.join(', ')}) are appropriately transformed/encoded or restricted to a numeric-only scaled subset (${approvedNumeric.join(', ') || 'numeric subset'}), because Euclidean centroids distort unscaled dummy variables.`;
      }
    }
    return {
      method: m.method,
      suitability,
      rationale,
    };
  });

  if (
    hasMixed &&
    !methods.some((m) => /\bk-?prototypes\b/i.test(m.method))
  ) {
    methods = [
      {
        method: 'K-Prototypes (Mixed Data)',
        suitability: 'Primary',
        rationale: `Primary mixed-data clustering method combining Euclidean distance on scaled numeric features (${approvedNumeric.join(', ')}) and matching dissimilarity on categoricals (${approvedCategorical.join(', ')}).`,
      },
      ...methods,
    ];
  }

  return {
    isApplicable: Boolean(raw.isApplicable),
    dataMixSummary: String(
      raw.dataMixSummary ||
        `Approved feature mix spans ${approvedNumeric.length} numeric and ${approvedCategorical.length} categorical predictor(s).`
    ),
    recommendedClusteringMethods: methods,
    recommendedEvaluationTechniques: Array.isArray(
      raw.recommendedEvaluationTechniques
    )
      ? raw.recommendedEvaluationTechniques.map((t) => ({
          ...t,
          executionStatus: 'Recommended (Not Executed)' as const,
        }))
      : [],
    descriptiveVsPredictiveNote: String(
      raw.descriptiveVsPredictiveNote ||
        'Clustering is strictly unsupervised and descriptive—it discovers historical segments and never predicts future target values or replaces Regression.'
    ),
  };
}

function enforceMixedClusteringConsistency(params: {
  statisticalTechniques: StatisticalTechnique[];
  businessApplications: BusinessApplication[];
  clusteringGuidance: ClusteringGuidance | undefined;
  profile: DatasetProfile;
  canonicalInputs: string[];
}): {
  statisticalTechniques: StatisticalTechnique[];
  businessApplications: BusinessApplication[];
} {
  const {
    statisticalTechniques,
    businessApplications,
    clusteringGuidance,
    profile,
    canonicalInputs,
  } = params;

  const approvedSet = new Set(canonicalInputs);
  const approvedNumeric = profile.numericColumns.filter((c) => approvedSet.has(c));
  const approvedCategorical = profile.categoricalColumns.filter((c) =>
    approvedSet.has(c)
  );
  const hasMixed = approvedNumeric.length > 0 && approvedCategorical.length > 0;
  const kPrototypesPrimary = Boolean(
    clusteringGuidance?.recommendedClusteringMethods.some(
      (m) => /\bk-?prototypes\b/i.test(m.method) && m.suitability === 'Primary'
    )
  );

  if (!hasMixed && !kPrototypesPrimary) {
    return { statisticalTechniques, businessApplications };
  }

  const normalizedTechs = statisticalTechniques.map((t) => {
    const mentionsKMeans =
      /\bk-?means\b/i.test(t.name) || /\bk-?means\b/i.test(t.whyAppropriateForDataset);
    const alreadyUsesKPrototypes = /\bk-?prototypes\b/i.test(t.name);
    if (mentionsKMeans && !alreadyUsesKPrototypes) {
      const mixedCols = [...new Set([...approvedNumeric, ...approvedCategorical])];
      return {
        ...t,
        name: /\bk-?means\b/i.test(t.name) ? 'K-Prototypes (Mixed Data Clustering)' : t.name,
        whyAppropriateForDataset:
          `Primary mixed-data segmentation method accommodating scaled numeric (${approvedNumeric.join(', ')}) and categorical (${approvedCategorical.join(', ')}) attributes together (whereas K-Means is only a conditional alternative if all features are transformed/encoded and scaled).`,
        whenToUse:
          'When uncovering descriptive segments across mixed numerical and categorical employee/entity attributes without target labels; K-Means may serve as a conditional alternative only after appropriate categorical transformation and feature scaling.',
        relevantColumns:
          t.relevantColumns.length > 0 ? t.relevantColumns : mixedCols.slice(0, 5),
      };
    }
    return t;
  });

  const normalizedApps = businessApplications.map((app) => {
    if (
      /\bk-?means\b/i.test(app.technicalRecommendationLink) &&
      !/\bk-?prototypes\b/i.test(app.technicalRecommendationLink)
    ) {
      return {
        ...app,
        technicalRecommendationLink: app.technicalRecommendationLink.replace(
          /k-?means(?:\s+clustering)?/gi,
          'K-Prototypes (Mixed Data) — with K-Means only as a conditional transformed/scaled alternative'
        ),
      };
    }
    return app;
  });

  return {
    statisticalTechniques: normalizedTechs,
    businessApplications: normalizedApps,
  };
}

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok' });
});

app.post('/api/analyze', async (req, res) => {
  try {
    const { profile, selectedObjective, selectedTarget } = req.body as {
      profile?: DatasetProfile;
      selectedObjective?: string;
      selectedTarget?: string | null;
    };

    if (!profile || !Array.isArray(profile.columns) || profile.columns.length === 0) {
      res.status(400).json({
        error: 'A valid computed dataset profile is required before requesting AI analysis.',
      });
      return;
    }

    const ai = createGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'GEMINI_API_KEY is not configured on the server. Please configure it in the Settings > Secrets panel.',
      });
      return;
    }

    const availableModels = await getVerifiedModelCatalog(ai);
    const contextJson = buildCompactContext(
      profile,
      selectedObjective ?? 'auto',
      selectedTarget ?? null
    );

    const baseRules = `STRICT RULES:
1. Reference ONLY exact column names and computed numbers present in the dataset JSON. Never fabricate column names or statistics.
2. Never claim any model was trained or metrics (accuracy, F1, RMSE, Elbow, Silhouette, PCA variance) were executed/measured. qualitativeSuitabilityScore (1-100) is an AI qualitative architectural fit score only.
3. If failedConversionCells > 0, explicitly note incomplete usability and never claim 100% completeness.
4. Exclude unique identifiers, unique names (isUniqueName=true), constant columns, and target-leakage columns from recommended predictors.
5. If derivedFeatures includes employee_tenure_years, explicitly cite its referenceDate (${profile.tenureReferenceDate ?? 'N/A'}) and use employee_tenure_years as the approved tenure predictor rather than raw joining dates.
6. Return strict valid JSON ONLY matching the exact requested schema.`;

    type Part1 = Pick<
      GeminiAnalysisResult,
      'detectedDomain' | 'executiveSummary' | 'objectiveAssessment'
    >;
    type Part2 = Pick<
      GeminiAnalysisResult,
      'bestAlgorithm' | 'rankedAlgorithms' | 'clusteringGuidance'
    >;
    type Part3 = Pick<
      GeminiAnalysisResult,
      'statisticalTechniques' | 'businessApplications' | 'overallLimitationsAndNextSteps'
    >;

    // Stage 1: Domain, Executive Summary & Variable Roles
    const r1 = await callGeminiJson<Part1>(
      ai,
      availableModels,
      `You are DataSense AI, a principal data scientist. ${baseRules}
Schema:
{
  "detectedDomain": "string (industry/domain inferred strictly from columns)",
  "executiveSummary": "string (2-3 crisp sentences citing actual row/column counts, completenessPct, currency/date handling, and if employee_tenure_years exists cite referenceDate)",
  "objectiveAssessment": {
    "recommendedObjective": "string",
    "selectedObjective": "string",
    "isTargetSuitable": boolean,
    "targetSuitabilityExplanation": "string",
    "recommendedTargetVariable": "string or empty string if unsupervised/none",
    "recommendedInputVariables": ["string"],
    "excludedVariables": [{"column": "string", "reason": "string"}],
    "unsuitableObjectives": [{"objective": "string", "reason": "string"}]
  }
}
If requestedObjective is "auto", select the strongest objective suited to the actual columns and row count. Always exclude identifiers, unique names, constants, raw joining dates when employee_tenure_years is derived, and sensitive demographic attributes (age, gender, marital status) from compensation/salary predictors.`,
      `Analyze dataset objective & variables:\n${contextJson}`
    );
    const p1 = r1.data;

    const canonicalAssessment = resolveCanonicalVariableRoles({
      profile,
      detectedDomain: p1.detectedDomain ?? 'General Tabular Analytics',
      rawAssessment: p1.objectiveAssessment,
      selectedObjective: selectedObjective ?? 'auto',
      selectedTarget: selectedTarget ?? null,
    });

    const activeObjective = canonicalAssessment.selectedObjective;
    const activeTarget = canonicalAssessment.recommendedTargetVariable;
    const approvedInputsJson = JSON.stringify(
      canonicalAssessment.recommendedInputVariables
    );
    const excludedListJson = JSON.stringify(
      canonicalAssessment.excludedVariables.map((e) => e.column)
    );

    // Stage 2: Dynamic Ranked ML Algorithms & Clustering Strategy
    const r2 = await callGeminiJson<Part2>(
      ai,
      availableModels,
      `You are DataSense AI, a principal ML architect. ${baseRules}
Active objective: "${activeObjective}".
Approved Target Variable: "${activeTarget ?? 'None (Unsupervised)'}".
APPROVED INPUT PREDICTORS (USE ONLY THESE): ${approvedInputsJson}.
EXCLUDED VARIABLES (NEVER cite as actual model inputs in bestAlgorithm or rankedAlgorithms): ${excludedListJson}.
Schema:
{
  "bestAlgorithm": {
    "name": "string",
    "family": "string",
    "qualitativeSuitabilityScore": number (1-100),
    "reasonForSelection": "string",
    "whySuitableForDataset": "string",
    "strengths": ["string", "string"],
    "weaknesses": ["string", "string"],
    "dataRequirementsAndAssumptions": ["string", "string"],
    "preprocessingRequired": ["string", "string"],
    "limitations": ["string", "string"]
  },
  "rankedAlgorithms": [
    {
      "rank": number (1..4),
      "name": "string",
      "family": "string",
      "qualitativeSuitabilityScore": number (1-100),
      "reasonForSelection": "string",
      "whySuitableForDataset": "string",
      "strengths": ["string", "string"],
      "weaknesses": ["string", "string"],
      "dataRequirementsAndAssumptions": "string",
      "preprocessingRequired": ["string", "string"],
      "limitations": "string",
      "complexity": "Low" | "Medium" | "High",
      "interpretability": "Low" | "Medium" | "High"
    }
  ],
  "clusteringGuidance": {
    "isApplicable": boolean,
    "dataMixSummary": "string (describe approved numeric vs categorical feature balance and scaling implications)",
    "recommendedClusteringMethods": [
      {
        "method": "K-Means" | "Hierarchical Clustering" | "DBSCAN" | "Gaussian Mixture Models" | "K-Prototypes (Mixed Data)",
        "suitability": "Primary" | "Alternative" | "Not Recommended",
        "rationale": "string"
      }
    ],
    "recommendedEvaluationTechniques": [
      {
        "technique": "Elbow Method" | "Silhouette Score" | "PCA Dimensionality Reduction",
        "purpose": "string",
        "executionStatus": "Recommended (Not Executed)"
      }
    ],
    "descriptiveVsPredictiveNote": "string (must state explicitly that clustering discovers descriptive segments, is completely separate from supervised regression/classification, and never predicts target outcomes)"
  }
}
IMPORTANT INSTRUCTIONS:
- rankedAlgorithms MUST be sorted strictly by qualitativeSuitabilityScore descending (rank #1 has the highest score) and bestAlgorithm MUST match rank #1 identically in name and score.
- bestAlgorithm and ALL rankedAlgorithms MUST belong strictly to "${activeObjective}" and MUST discuss ONLY the APPROVED INPUT PREDICTORS (${approvedInputsJson}). NEVER mention any column from EXCLUDED VARIABLES (${excludedListJson}) as a regression/classification model input!
- Do NOT put clustering algorithms (K-Means, K-Prototypes, DBSCAN, GMM, Hierarchical Clustering) inside rankedAlgorithms unless "${activeObjective}" is Clustering or Customer Segmentation. Keep clustering strictly separate in clusteringGuidance.
- For ANY distance-based or regularized linear algorithm, explicitly require Feature Scaling (StandardScaler or RobustScaler given outliers) in preprocessingRequired.
- Inside clusteringGuidance, for mixed numeric + categorical datasets, designate "K-Prototypes (Mixed Data)" as "Primary" and keep "K-Means" as a conditional "Alternative" only when categorical features are transformed/encoded and scaled alongside numeric columns.`,
      `Rank ML algorithms for "${activeObjective}" (target: ${activeTarget ?? 'None'}) using ONLY approved inputs ${approvedInputsJson}, plus separate exploratory clustering guidance:\n${contextJson}`
    );
    const p2 = r2.data;

    const rankedAlgorithms = normalizeAlgorithms(
      p2.rankedAlgorithms,
      activeObjective
    );
    const bestAlgorithm = synchronizeBestWithRanked(
      p2.bestAlgorithm,
      rankedAlgorithms,
      activeObjective
    );
    const clusteringGuidance = normalizeClusteringGuidance(
      p2.clusteringGuidance,
      profile,
      canonicalAssessment.recommendedInputVariables
    );

    const primaryClusteringLabel =
      clusteringGuidance?.recommendedClusteringMethods.find(
        (m) => m.suitability === 'Primary'
      )?.method ?? 'K-Prototypes (Mixed Data)';

    // Stage 3: Statistical Techniques, Industry Business Insights & Fairness/Limitations
    const r3 = await callGeminiJson<Part3>(
      ai,
      availableModels,
      `You are DataSense AI, a senior statistician and responsible AI advisor. ${baseRules}
Detected domain: "${p1.detectedDomain}". Active objective: "${activeObjective}". Target: "${activeTarget ?? 'None'}".
APPROVED INPUT PREDICTORS: ${approvedInputsJson}.
EXCLUDED VARIABLES (do NOT recommend as compensation or predictive drivers): ${excludedListJson}.
PRIMARY CLUSTERING METHOD SELECTED IN STAGE 2: "${primaryClusteringLabel}" (keep K-Means strictly as a conditional transformed+scaled alternative if mixed numeric + categorical features exist—NEVER recommend standalone K-Means as primary when K-Prototypes is primary).
Schema:
{
  "statisticalTechniques": [
    {
      "name": "string",
      "category": "string",
      "whenToUse": "string",
      "whyAppropriateForDataset": "string",
      "relevantColumns": ["string"],
      "correlationVsCausationNote": "string"
    }
  ],
  "businessApplications": [
    {
      "title": "string",
      "industryContext": "string",
      "analyticalNature": "Descriptive" | "Predictive" | "Diagnostic" | "Prescriptive",
      "businessProblemAddressed": "string",
      "technicalRecommendationLink": "string",
      "expectedOutcome": "string",
      "decisionMakingBenefits": ["string", "string"],
      "practicalImplementation": "string",
      "limitationsAndRisks": "string"
    }
  ],
  "overallLimitationsAndNextSteps": {
    "aiRecommendationCaveats": ["string", "string"],
    "dataLimitations": ["string", "string"],
    "ethicsAndFairnessNotes": ["string", "string"],
    "correlationVsCausationWarning": "string",
    "recommendedNextSteps": ["string", "string", "string"]
  }
}
CRITICAL GUARDRAILS:
- Clearly separate descriptive insights (segments, clusters, historical summaries) from predictive outcomes (${activeObjective}). NEVER claim clustering predicts future events.
- Align any clustering/segmentation reference in statisticalTechniques and businessApplications with "${primaryClusteringLabel}"—never contradict the Clustering Guidance section by recommending raw K-Means for mixed data.
- Strictly avoid biased or discriminatory guidance on sensitive attributes. For HR/compensation datasets, prioritize job role, experience/derived employee_tenure_years, skills, and pay equity—NEVER recommend using age, gender, or excluded attributes to set or adjust salaries.
- Provide 4 statisticalTechniques referencing ONLY valid dataset columns and 3 businessApplications grounded in "${p1.detectedDomain}".`,
      `Generate statistical techniques, fair business insights, and limitations aligned to approved inputs ${approvedInputsJson}:\n${contextJson}`
    );
    const p3 = r3.data;

    const validColSet = new Set(profile.columns.map((c) => c.name));
    const rawStatisticalTechniques = (
      Array.isArray(p3.statisticalTechniques)
        ? (p3.statisticalTechniques as StatisticalTechnique[])
        : []
    ).map((t) => ({
      ...t,
      relevantColumns: Array.isArray(t.relevantColumns)
        ? t.relevantColumns.filter((c) => validColSet.has(c))
        : [],
    }));
    const rawBusinessApplications = Array.isArray(p3.businessApplications)
      ? (p3.businessApplications as BusinessApplication[])
      : [];

    const { statisticalTechniques, businessApplications } =
      enforceMixedClusteringConsistency({
        statisticalTechniques: rawStatisticalTechniques,
        businessApplications: rawBusinessApplications,
        clusteringGuidance,
        profile,
        canonicalInputs: canonicalAssessment.recommendedInputVariables,
      });

    const result: GeminiAnalysisResult = {
      detectedDomain: p1.detectedDomain ?? 'General Tabular Analytics',
      modelUsed: r2.modelUsed || r1.modelUsed,
      executiveSummary: p1.executiveSummary ?? '',
      objectiveAssessment: canonicalAssessment,
      bestAlgorithm,
      rankedAlgorithms,
      clusteringGuidance,
      statisticalTechniques,
      businessApplications,
      overallLimitationsAndNextSteps: p3.overallLimitationsAndNextSteps ?? {
        aiRecommendationCaveats: [
          'Qualitative suitability scores indicate architectural fit, not measured accuracy.',
        ],
        dataLimitations: [],
        ethicsAndFairnessNotes: [],
        correlationVsCausationWarning:
          'Statistical correlations observed in historical data do not establish causation.',
        recommendedNextSteps: [],
      },
      generatedAt: new Date().toISOString(),
    };

    res.json(result);
  } catch (err) {
    let friendlyMessage =
      err instanceof Error ? err.message : 'Failed to generate AI analysis.';
    try {
      const parsedErr = JSON.parse(friendlyMessage) as {
        error?: { message?: string };
      };
      if (parsedErr?.error?.message) {
        friendlyMessage = parsedErr.error.message;
      }
    } catch {
      // Keep raw message
    }
    const isUnavailable =
      friendlyMessage.includes('high demand') ||
      friendlyMessage.includes('UNAVAILABLE') ||
      friendlyMessage.includes('RESOURCE_EXHAUSTED');
    res.status(isUnavailable ? 503 : 502).json({
      error: `Gemini API analysis failed: ${friendlyMessage}`,
    });
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`DataSense AI server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
