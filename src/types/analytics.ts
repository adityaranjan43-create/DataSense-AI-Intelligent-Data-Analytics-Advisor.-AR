export type ColumnSemanticType =
  | 'numeric'
  | 'categorical'
  | 'datetime'
  | 'text'
  | 'boolean'
  | 'identifier'
  | 'constant'
  | 'empty';

export interface NumericSummary {
  mean: number;
  median: number;
  min: number;
  max: number;
  stdDev: number;
  q1: number;
  q3: number;
  iqr: number;
  outlierCount: number;
  outlierPercent: number;
  zScoreOutlierCount: number;
  zScoreOutlierPercent: number;
  lowerFence: number;
  upperFence: number;
  histogram: Array<{ bin: string; count: number }>;
}

export interface CategoryFrequency {
  value: string;
  count: number;
  percent: number;
}

export interface CategoricalSummary {
  uniqueCount: number;
  topValues: CategoryFrequency[];
  inconsistentCaseCount: number;
  whitespaceIssueCount: number;
}

export interface CurrencyConversionReport {
  hasCurrencyFormatting: boolean;
  detectedSymbols: string[];
  rawNonMissingCount: number;
  convertedCount: number;
  convertedExamples?: string[];
  failedCount: number;
  failedExamples: string[];
}

export interface DateParseReport {
  detectedFormats: string[];
  originalSamples?: string[];
  normalizedFormat?: string;
  normalizedSamples?: string[];
  parsedCount: number;
  failedCount: number;
  failedExamples: string[];
  ambiguousCount: number;
  ambiguousExamples: string[];
  hasAmbiguousFormats: boolean;
}

export interface ColumnProfile {
  name: string;
  inferredType: ColumnSemanticType;
  nonMissingCount: number;
  missingCount: number;
  missingPercent: number;
  unusableCount: number;
  uniqueCount: number;
  cardinalityRatio: number;
  isConstant: boolean;
  isIdentifier: boolean;
  isUniqueName?: boolean;
  isJoiningDate?: boolean;
  isDerivedFeature?: boolean;
  derivedFromColumn?: string;
  referenceDate?: string;
  isHighCardinality: boolean;
  inconsistentTypeCount: number;
  inconsistentValueExamples: string[];
  sampleValues: string[];
  conversionReport?: CurrencyConversionReport;
  dateParseReport?: DateParseReport;
  numericSummary?: NumericSummary;
  categoricalSummary?: CategoricalSummary;
}

export interface DerivedFeatureInfo {
  name: string;
  sourceColumn: string;
  description: string;
  referenceDate: string;
  computedCount: number;
  failedCount: number;
}

export type QualitySeverity = 'low' | 'medium' | 'high';

export interface QualityIssue {
  id: string;
  category:
    | 'missing_values'
    | 'duplicates'
    | 'outliers'
    | 'inconsistent_categories'
    | 'incorrect_types'
    | 'conversion_failures'
    | 'ambiguous_date_format'
    | 'high_cardinality'
    | 'potential_leakage'
    | 'identifier_columns'
    | 'constant_columns'
    | 'insufficient_data'
    | 'sensitive_attributes';
  severity: QualitySeverity;
  title: string;
  affectedColumns: string[];
  detail: string;
  metricValue: string;
}

export interface PreprocessingSuggestion {
  id: string;
  technique: string;
  priority: QualitySeverity;
  affectedColumns: string[];
  action: string;
  rationale: string;
}

export type AnalyticalObjectiveId =
  | 'auto'
  | 'Classification'
  | 'Regression'
  | 'Clustering'
  | 'Customer Segmentation'
  | 'Time-Series Forecasting'
  | 'Anomaly Detection'
  | 'Association Rule Mining'
  | 'Recommendation Systems'
  | 'Statistical Hypothesis Testing'
  | 'Exploratory Data Analysis';

export interface ObjectiveCandidate {
  objective: Exclude<AnalyticalObjectiveId, 'auto'>;
  suitability: 'Recommended' | 'Possible' | 'Unsuitable';
  reason: string;
  candidateTargets: string[];
  candidateFeatures: string[];
}

export interface DatasetProfile {
  fileName: string;
  fileSizeBytes: number;
  fileType: 'csv' | 'xlsx' | 'xls';
  sheetName?: string;
  availableSheets?: string[];
  totalRows: number;
  totalColumns: number;
  originalColumnCount: number;
  duplicateRowCount: number;
  duplicateRowPercent: number;
  completenessPercent: number;
  rawCompletenessPercent: number;
  failedConversionCellCount: number;
  numericColumns: string[];
  categoricalColumns: string[];
  datetimeColumns: string[];
  textColumns: string[];
  booleanColumns: string[];
  identifierColumns: string[];
  constantColumns: string[];
  derivedFeatures: DerivedFeatureInfo[];
  tenureReferenceDate?: string;
  columns: ColumnProfile[];
  qualityIssues: QualityIssue[];
  preprocessingSuggestions: PreprocessingSuggestion[];
  objectiveCandidates: ObjectiveCandidate[];
  previewRows: Array<Record<string, unknown>>;
  sampleForAi: Array<Record<string, unknown>>;
  hasInsufficientData: boolean;
  profiledAt: string;
}

export interface RankedAlgorithm {
  rank: number;
  name: string;
  family: string;
  qualitativeSuitabilityScore: number;
  reasonForSelection: string;
  whySuitableForDataset: string;
  strengths: string[];
  weaknesses: string[];
  dataRequirementsAndAssumptions: string;
  preprocessingRequired: string[];
  limitations: string;
  complexity: 'Low' | 'Medium' | 'High';
  interpretability: 'High' | 'Medium' | 'Low';
}

export interface ClusteringGuidance {
  isApplicable: boolean;
  dataMixSummary: string;
  recommendedClusteringMethods: Array<{
    method: string;
    suitability: 'Primary' | 'Alternative' | 'Not Recommended';
    rationale: string;
  }>;
  recommendedEvaluationTechniques: Array<{
    technique: string;
    purpose: string;
    executionStatus: 'Recommended (Not Executed)';
  }>;
  descriptiveVsPredictiveNote: string;
}

export interface StatisticalTechnique {
  name: string;
  category: string;
  whenToUse: string;
  whyAppropriateForDataset: string;
  relevantColumns: string[];
  correlationVsCausationNote: string;
}

export interface BusinessApplication {
  title: string;
  industryContext: string;
  analyticalNature: 'Descriptive' | 'Predictive' | 'Prescriptive' | 'Diagnostic';
  businessProblemAddressed: string;
  technicalRecommendationLink: string;
  expectedOutcome: string;
  decisionMakingBenefits: string[];
  practicalImplementation: string;
  limitationsAndRisks: string;
}

export interface GeminiAnalysisResult {
  detectedDomain: string;
  modelUsed?: string;
  executiveSummary: string;
  objectiveAssessment: {
    recommendedObjective: string;
    selectedObjective: string;
    isTargetSuitable: boolean;
    targetSuitabilityExplanation: string;
    recommendedTargetVariable: string | null;
    recommendedInputVariables: string[];
    excludedVariables: Array<{ column: string; reason: string }>;
    unsuitableObjectives: Array<{ objective: string; reason: string }>;
  };
  bestAlgorithm: {
    name: string;
    family: string;
    qualitativeSuitabilityScore: number;
    reasonForSelection: string;
    whySuitableForDataset: string;
    strengths: string[];
    weaknesses: string[];
    dataRequirementsAndAssumptions: string[];
    preprocessingRequired: string[];
    limitations: string[];
  };
  rankedAlgorithms: RankedAlgorithm[];
  clusteringGuidance?: ClusteringGuidance;
  statisticalTechniques: StatisticalTechnique[];
  businessApplications: BusinessApplication[];
  overallLimitationsAndNextSteps: {
    aiRecommendationCaveats: string[];
    dataLimitations: string[];
    ethicsAndFairnessNotes?: string[];
    correlationVsCausationWarning: string;
    recommendedNextSteps: string[];
  };
  generatedAt: string;
}

export type NavSection =
  | 'dashboard'
  | 'upload'
  | 'profile'
  | 'recommendations'
  | 'insights'
  | 'about';
