import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { DatasetProfile, GeminiAnalysisResult } from '../types/analytics';
import { formatFileSize } from './fileParser';
import {
  looksLikeCurrencyColumnName,
  looksLikeSensitiveAttributeName,
  parseNumericValue,
} from './profiler';

const CLUSTERING_ONLY_PATTERN =
  /\b(k-?means|k-?prototypes|dbscan|hdbscan|agglomerative|hierarchical clustering|gaussian mixture|gmm)\b/i;

export interface ReportValidationResult {
  valid: boolean;
  errors: string[];
}

export function validateReportConsistency(
  profile: DatasetProfile,
  analysis: GeminiAnalysisResult
): ReportValidationResult {
  const errors: string[] = [];

  // 1. Structural count invariant
  const expectedTotalCols =
    profile.originalColumnCount + profile.derivedFeatures.length;
  if (profile.totalColumns !== expectedTotalCols) {
    errors.push(
      `Column count mismatch: expected ${expectedTotalCols} (${profile.originalColumnCount} uploaded + ${profile.derivedFeatures.length} derived) but found ${profile.totalColumns}.`
    );
  }

  // 2. Joining dates parse coverage & programmatic tenure check
  const joiningCols = profile.columns.filter((c) => c.isJoiningDate);
  for (const jc of joiningCols) {
    if (jc.inferredType !== 'datetime') {
      errors.push(
        `Joining date column "${jc.name}" is classified as "${jc.inferredType}" instead of "datetime".`
      );
      continue;
    }
    if (!jc.dateParseReport) {
      errors.push(
        `Joining date column "${jc.name}" is missing an explicit dateParseReport.`
      );
      continue;
    }
    const accounted =
      jc.dateParseReport.parsedCount +
      jc.dateParseReport.failedCount +
      jc.dateParseReport.ambiguousCount;
    if (accounted !== jc.nonMissingCount) {
      errors.push(
        `Date parse audit mismatch on "${jc.name}": accounted ${accounted} of ${jc.nonMissingCount} non-missing values.`
      );
    }

    if (jc.dateParseReport.parsedCount > 0) {
      const tenureDerived = profile.derivedFeatures.find(
        (d) => d.name === 'employee_tenure_years'
      );
      const tenureCol = profile.columns.find(
        (c) => c.name === 'employee_tenure_years'
      );
      if (
        !tenureDerived ||
        !tenureCol ||
        !tenureCol.isDerivedFeature ||
        !tenureCol.numericSummary
      ) {
        errors.push(
          `Valid dates (${jc.dateParseReport.parsedCount}) were parsed in "${jc.name}", but derived "employee_tenure_years" was not computed.`
        );
      } else {
        if (
          !profile.tenureReferenceDate ||
          !/^\d{4}-\d{2}-\d{2}$/.test(profile.tenureReferenceDate)
        ) {
          errors.push(
            'Derived employee tenure requires an explicit YYYY-MM-DD reference date.'
          );
        } else if (
          tenureDerived.referenceDate !== profile.tenureReferenceDate ||
          tenureCol.referenceDate !== profile.tenureReferenceDate
        ) {
          errors.push(
            `Reference date contradiction across profile (${profile.tenureReferenceDate}), derived feature (${tenureDerived.referenceDate}), and column metadata (${tenureCol.referenceDate}).`
          );
        }
      }
    }
  }

  // 3. Derived feature existence check
  for (const df of profile.derivedFeatures) {
    const col = profile.columns.find((c) => c.name === df.name);
    if (!col || !col.isDerivedFeature || col.derivedFromColumn !== df.sourceColumn) {
      errors.push(
        `Derived feature "${df.name}" metadata is inconsistent with profiled columns.`
      );
    }
  }

  // 4. Target / Input / Excluded non-contradiction
  const {
    selectedObjective,
    recommendedTargetVariable,
    recommendedInputVariables,
    excludedVariables,
  } = analysis.objectiveAssessment;

  const excludedSet = new Set(excludedVariables.map((e) => e.column));
  const inputSet = new Set(recommendedInputVariables);

  if (recommendedTargetVariable) {
    if (inputSet.has(recommendedTargetVariable)) {
      errors.push(
        `Target variable "${recommendedTargetVariable}" cannot also appear in recommended input variables.`
      );
    }
    if (excludedSet.has(recommendedTargetVariable)) {
      errors.push(
        `Target variable "${recommendedTargetVariable}" cannot also appear in excluded variables.`
      );
    }
  }

  for (const inp of recommendedInputVariables) {
    if (excludedSet.has(inp)) {
      errors.push(
        `Variable "${inp}" appears in both recommended inputs and excluded variables.`
      );
    }
    if (profile.identifierColumns.includes(inp)) {
      errors.push(
        `Identifier or unique name "${inp}" cannot be included as a model input.`
      );
    }
    if (profile.constantColumns.includes(inp)) {
      errors.push(`Constant column "${inp}" cannot be included as a model input.`);
    }
  }

  if (profile.derivedFeatures.some((d) => d.name === 'employee_tenure_years')) {
    for (const jc of joiningCols) {
      if (inputSet.has(jc.name) && selectedObjective !== 'Time-Series Forecasting') {
        errors.push(
          `Raw joining date "${jc.name}" should be excluded in favor of derived "employee_tenure_years".`
        );
      }
    }
  }

  if (
    recommendedTargetVariable &&
    looksLikeCurrencyColumnName(recommendedTargetVariable)
  ) {
    for (const inp of recommendedInputVariables) {
      if (looksLikeSensitiveAttributeName(inp)) {
        errors.push(
          `Sensitive demographic column "${inp}" cannot be recommended as a predictor for compensation target "${recommendedTargetVariable}".`
        );
      }
    }
  }

  // 5. Supervised Regression/Classification vs Clustering separation
  if (selectedObjective === 'Regression' || selectedObjective === 'Classification') {
    if (CLUSTERING_ONLY_PATTERN.test(analysis.bestAlgorithm.name)) {
      errors.push(
        `Best algorithm "${analysis.bestAlgorithm.name}" is a clustering method and contradicts selected supervised objective "${selectedObjective}".`
      );
    }
    for (const alg of analysis.rankedAlgorithms) {
      if (CLUSTERING_ONLY_PATTERN.test(alg.name)) {
        errors.push(
          `Ranked algorithm "${alg.name}" is an unsupervised clustering algorithm and must remain separate from "${selectedObjective}" recommendations.`
        );
      }
    }
  }

  // 6. Algorithm ranking descending order & bestAlgorithm synchronization
  for (let i = 0; i < analysis.rankedAlgorithms.length; i++) {
    const alg = analysis.rankedAlgorithms[i];
    if (alg.rank !== i + 1) {
      errors.push(
        `Ranked algorithm "${alg.name}" has rank #${alg.rank} instead of sequential #${i + 1}.`
      );
    }
    if (
      i > 0 &&
      alg.qualitativeSuitabilityScore >
        analysis.rankedAlgorithms[i - 1].qualitativeSuitabilityScore
    ) {
      errors.push(
        `Algorithm ranking order contradiction: "#${alg.rank} ${alg.name}" (${alg.qualitativeSuitabilityScore}/100) outscores "#${analysis.rankedAlgorithms[i - 1].rank} ${analysis.rankedAlgorithms[i - 1].name}" (${analysis.rankedAlgorithms[i - 1].qualitativeSuitabilityScore}/100).`
      );
    }
  }
  if (analysis.rankedAlgorithms.length > 0) {
    const topRanked = analysis.rankedAlgorithms[0];
    if (
      analysis.bestAlgorithm.name.trim().toLowerCase() !==
      topRanked.name.trim().toLowerCase()
    ) {
      errors.push(
        `Best Algorithm "${analysis.bestAlgorithm.name}" does not match #1 ranked algorithm "${topRanked.name}".`
      );
    }
    if (
      analysis.bestAlgorithm.qualitativeSuitabilityScore !==
      topRanked.qualitativeSuitabilityScore
    ) {
      errors.push(
        `Best Algorithm suitability score (${analysis.bestAlgorithm.qualitativeSuitabilityScore}/100) does not match #1 ranked algorithm score (${topRanked.qualitativeSuitabilityScore}/100).`
      );
    }
  }

  // 7. Clustering consistency across Clustering Guidance, Statistical Techniques, and Business Applications
  const approvedNumeric = profile.numericColumns.filter((c) => inputSet.has(c));
  const approvedCategorical = profile.categoricalColumns.filter((c) => inputSet.has(c));
  const hasMixedApprovedData =
    approvedNumeric.length > 0 && approvedCategorical.length > 0;
  const kPrototypesPrimary = Boolean(
    analysis.clusteringGuidance?.recommendedClusteringMethods.some(
      (m) => /\bk-?prototypes\b/i.test(m.method) && m.suitability === 'Primary'
    )
  );
  if (hasMixedApprovedData && analysis.clusteringGuidance) {
    const kMeansPrimary = analysis.clusteringGuidance.recommendedClusteringMethods.find(
      (m) => /\bk-?means\b/i.test(m.method) && m.suitability === 'Primary'
    );
    if (kMeansPrimary) {
      errors.push(
        'K-Means cannot be marked "Primary" when mixed numerical and categorical predictors are present; use K-Prototypes as Primary and keep K-Means only as a conditional alternative.'
      );
    }
  }

  if (hasMixedApprovedData || kPrototypesPrimary) {
    for (const tech of analysis.statisticalTechniques) {
      if (/\bk-?means\b/i.test(tech.name) && !/\bk-?prototypes\b/i.test(tech.name)) {
        errors.push(
          `Statistical technique "${tech.name}" recommends K-Means on mixed data, contradicting K-Prototypes primary clustering guidance.`
        );
      }
    }
    for (const app of analysis.businessApplications) {
      if (
        /\bk-?means\b/i.test(app.technicalRecommendationLink) &&
        !/\bk-?prototypes\b/i.test(app.technicalRecommendationLink)
      ) {
        errors.push(
          `Business application "${app.title}" recommends standalone K-Means on mixed data instead of K-Prototypes.`
        );
      }
    }
  }

  // 8. Currency Conversion Log & Date Parsing Log integrity
  for (const col of profile.columns) {
    if (col.conversionReport) {
      const cr = col.conversionReport;
      if (cr.convertedCount + cr.failedCount !== cr.rawNonMissingCount) {
        errors.push(
          `Currency conversion count mismatch on "${col.name}": ${cr.convertedCount} + ${cr.failedCount} !== ${cr.rawNonMissingCount}.`
        );
      }
      if (cr.failedCount === 0 && cr.failedExamples.length > 0) {
        errors.push(
          `Column "${col.name}" has 0 failed conversions but still lists Unparseable Samples (${cr.failedExamples.join(', ')}).`
        );
      }
      for (const tok of cr.failedExamples) {
        if (parseNumericValue(tok) !== null) {
          errors.push(
            `Validly convertible value "${tok}" on column "${col.name}" was mistakenly placed in Unparseable Samples.`
          );
        }
      }
    }
    if (col.dateParseReport && col.dateParseReport.parsedCount > 0) {
      if (col.dateParseReport.detectedFormats.length === 0) {
        errors.push(
          `Date column "${col.name}" parsed ${col.dateParseReport.parsedCount} value(s) without recording original detected formats.`
        );
      }
      if (col.dateParseReport.normalizedFormat !== 'YYYY-MM-DD') {
        errors.push(
          `Date column "${col.name}" parsed valid dates without setting Normalized Format to "YYYY-MM-DD".`
        );
      }
    }
  }

  return { valid: errors.length === 0, errors };
}

export function buildPdfReportDocument(
  profile: DatasetProfile,
  analysis: GeminiAnalysisResult
): jsPDF {
  const validation = validateReportConsistency(profile, analysis);
  if (!validation.valid) {
    throw new Error(
      `PDF report consistency check failed:\n• ${validation.errors.join('\n• ')}`
    );
  }

  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 40;
  let y = 44;

  const updateYFromTable = (pad = 18) => {
    const lastY = (doc as unknown as { lastAutoTable?: { finalY: number } })
      .lastAutoTable?.finalY;
    if (typeof lastY === 'number') {
      y = lastY + pad;
    }
  };

  const ensureSpace = (needed: number) => {
    const pageHeight = doc.internal.pageSize.getHeight();
    if (y + needed > pageHeight - 48) {
      doc.addPage();
      y = 44;
    }
  };

  const addSectionTitle = (title: string) => {
    ensureSpace(44);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12.5);
    doc.setTextColor(11, 25, 44);
    doc.text(title, margin, y);
    y += 5;
    doc.setDrawColor(203, 213, 225);
    doc.line(margin, y, pageWidth - margin, y);
    y += 14;
  };

  const addWrappedParagraph = (text: string, fontSize = 9.5, isBold = false) => {
    if (!text) return;
    doc.setFont('helvetica', isBold ? 'bold' : 'normal');
    doc.setFontSize(fontSize);
    doc.setTextColor(isBold ? 15 : 51, isBold ? 23 : 65, isBold ? 42 : 85);
    const lines = doc.splitTextToSize(text, pageWidth - margin * 2);
    ensureSpace(lines.length * (fontSize + 4) + 8);
    doc.text(lines, margin, y);
    y += lines.length * (fontSize + 4) + 6;
  };

  // Title Banner
  doc.setFillColor(11, 25, 44);
  doc.rect(0, 0, pageWidth, 92, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.setTextColor(255, 255, 255);
  doc.text('DataSense AI – Analytics Advisory Report', margin, 34);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(203, 213, 225);
  doc.text(
    `Dataset: ${profile.fileName}${profile.sheetName ? ` (${profile.sheetName})` : ''}  |  Generated: ${new Date(analysis.generatedAt).toLocaleString()}`,
    margin,
    54
  );
  doc.text(
    `Domain: ${analysis.detectedDomain}${analysis.modelUsed ? `  |  Verified AI Model: ${analysis.modelUsed}` : ''}${profile.tenureReferenceDate ? `  |  Tenure Ref Date: ${profile.tenureReferenceDate}` : ''}`,
    margin,
    72
  );
  y = 112;

  // A. Executive Summary
  addSectionTitle('A. Executive Summary');
  addWrappedParagraph(analysis.executiveSummary);
  if (profile.tenureReferenceDate) {
    addWrappedParagraph(
      `Employee Tenure Reference Date: All derived employee_tenure_years metrics are computed from detected joining/hire dates anchored to reference date ${profile.tenureReferenceDate}.`,
      9,
      true
    );
  }

  // B. Dataset Overview
  addSectionTitle('B. Dataset Overview');
  const overviewRows: Array<[string, string]> = [
    ['File Name & Format', `${profile.fileName} (${formatFileSize(profile.fileSizeBytes)} · ${profile.fileType.toUpperCase()})`],
    ['Observations (Rows)', profile.totalRows.toLocaleString()],
    [
      'Features (Columns)',
      `${profile.originalColumnCount} uploaded${
        profile.derivedFeatures.length > 0
          ? ` + ${profile.derivedFeatures.length} derived = ${profile.totalColumns} total`
          : ''
      }`,
    ],
    ['Raw Completeness (Blank Check)', `${profile.rawCompletenessPercent}%`],
    [
      'Effective Completeness (Usable Cells)',
      `${profile.completenessPercent}% (${profile.failedConversionCellCount} failed conversion cell(s))`,
    ],
    ['Duplicate Rows', `${profile.duplicateRowCount} (${profile.duplicateRowPercent}%)`],
    ['Column Mix', `${profile.numericColumns.length} numeric · ${profile.categoricalColumns.length} categorical · ${profile.datetimeColumns.length} date · ${profile.identifierColumns.length} ID/name`],
  ];
  if (profile.tenureReferenceDate) {
    overviewRows.push([
      'Derived Employee Tenure Reference Date',
      `${profile.tenureReferenceDate} (source: ${profile.derivedFeatures.map((d) => d.sourceColumn).join(', ')})`,
    ]);
  }
  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    head: [['Dataset Metric', 'Observed Value']],
    body: overviewRows,
    theme: 'grid',
    headStyles: { fillColor: [11, 25, 44], textColor: 255, fontSize: 9 },
    styles: { fontSize: 8.5, cellPadding: 4.5 },
  });
  updateYFromTable();

  // C. Column and Data Type Analysis
  addSectionTitle('C. Column and Data Type Analysis');
  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    head: [['Column', 'Type', 'Role / Derived Meta', 'Missing / Err', 'Unique', 'Summary']],
    body: profile.columns.map((c) => {
      const roles: string[] = [];
      if (c.isUniqueName) roles.push('Unique name (exclude)');
      else if (c.isIdentifier) roles.push('ID (exclude)');
      if (c.isJoiningDate) roles.push('Joining date');
      if (c.isDerivedFeature)
        roles.push(`Derived (ref ${c.referenceDate ?? profile.tenureReferenceDate})`);
      if (c.isConstant) roles.push('Constant');
      if (c.isHighCardinality) roles.push('High cardinality');
      if (roles.length === 0) roles.push('Standard feature');

      return [
        c.name,
        c.inferredType,
        roles.join('; '),
        `${c.missingCount} (${c.missingPercent}%)${c.unusableCount > 0 ? ` / ${c.unusableCount} err` : ''}`,
        String(c.uniqueCount),
        c.numericSummary
          ? `Mean ${c.numericSummary.mean}, Range [${c.numericSummary.min}, ${c.numericSummary.max}]`
          : c.categoricalSummary?.topValues[0]
          ? `Top: ${c.categoricalSummary.topValues[0].value} (${c.categoricalSummary.topValues[0].percent}%)`
          : c.sampleValues[0] ?? '—',
      ];
    }),
    theme: 'striped',
    headStyles: { fillColor: [11, 25, 44], textColor: 255, fontSize: 8 },
    styles: { fontSize: 7.5, cellPadding: 3.5 },
  });
  updateYFromTable();

  // D. Data Quality Assessment (Issues + Date Parse Audit + Currency Conversion Log + Dual IQR vs Z-score Outliers)
  addSectionTitle('D. Data Quality Assessment');
  if (profile.qualityIssues.length === 0) {
    addWrappedParagraph('No major structural data quality issues were flagged.');
  } else {
    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      head: [['Severity', 'Quality Finding', 'Metric', 'Detail']],
      body: profile.qualityIssues.map((q) => [
        q.severity.toUpperCase(),
        q.title,
        q.metricValue,
        q.detail,
      ]),
      theme: 'grid',
      headStyles: { fillColor: [11, 25, 44], textColor: 255, fontSize: 8.5 },
      styles: { fontSize: 7.5, cellPadding: 4 },
    });
    updateYFromTable(14);
  }

  const dateCols = profile.columns.filter((c) => c.dateParseReport);
  if (dateCols.length > 0) {
    addWrappedParagraph('Date Format & Ambiguity Parsing Log:', 9.5, true);
    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      head: [['Date Column', 'Original Format(s)', 'Normalized Format', 'Parsed', 'Ambiguous', 'Failed', 'Flagged Samples']],
      body: dateCols.map((c) => {
        const dr = c.dateParseReport!;
        const flagged = [...dr.ambiguousExamples, ...dr.failedExamples].slice(0, 4);
        const origText =
          dr.originalSamples && dr.originalSamples.length > 0
            ? dr.originalSamples.join(', ')
            : dr.detectedFormats.join(', ') || 'Date';
        const normText =
          dr.parsedCount > 0
            ? dr.normalizedSamples && dr.normalizedSamples.length > 0
              ? `${dr.normalizedFormat ?? 'YYYY-MM-DD'} (${dr.normalizedSamples[0]})`
              : dr.normalizedFormat ?? 'YYYY-MM-DD'
            : 'None';
        return [
          c.name,
          origText,
          normText,
          String(dr.parsedCount),
          String(dr.ambiguousCount),
          String(dr.failedCount),
          flagged.join(', ') || 'None (unambiguous)',
        ];
      }),
      theme: 'striped',
      headStyles: { fillColor: [30, 41, 59], textColor: 255, fontSize: 7.5 },
      styles: { fontSize: 7, cellPadding: 3.5 },
    });
    updateYFromTable(14);
  }

  const conversionCols = profile.columns.filter(
    (c) => c.conversionReport || (c.unusableCount > 0 && c.inferredType !== 'datetime')
  );
  if (conversionCols.length > 0) {
    addWrappedParagraph('Currency & Numeric Conversion Log:', 9.5, true);
    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      head: [['Column', 'Format / Symbols', 'Converted', 'Failed', 'Original Formatted Samples', 'Unparseable Samples']],
      body: conversionCols.map((c) => {
        const convertedSamples =
          c.conversionReport?.convertedExamples &&
          c.conversionReport.convertedExamples.length > 0
            ? c.conversionReport.convertedExamples.join(', ')
            : c.conversionReport && c.conversionReport.convertedCount > 0
            ? 'Standard numeric'
            : 'None';
        const unparseableSamples =
          c.unusableCount > 0
            ? c.conversionReport?.failedExamples.join(', ') ||
              c.inconsistentValueExamples.join(', ') ||
              `${c.unusableCount} unparseable`
            : 'None (0 failed)';
        return [
          c.name,
          c.conversionReport?.detectedSymbols.join(', ') || 'Formatted numeric',
          String(
            c.conversionReport
              ? c.conversionReport.convertedCount
              : c.nonMissingCount - c.unusableCount
          ),
          String(c.unusableCount),
          convertedSamples,
          unparseableSamples,
        ];
      }),
      theme: 'striped',
      headStyles: { fillColor: [30, 41, 59], textColor: 255, fontSize: 7.5 },
      styles: { fontSize: 7, cellPadding: 3.5 },
    });
    updateYFromTable(14);
  }

  const numericCols = profile.columns.filter(
    (c) => c.inferredType === 'numeric' && c.numericSummary
  );
  if (numericCols.length > 0) {
    addWrappedParagraph(
      'Side-by-Side Outlier Comparison (IQR 1.5x vs. Z-Score |z|>3): IQR uses non-parametric quartiles resistant to skew, whereas Z-score measures standard deviations assuming approximate normality.',
      9,
      false
    );
    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      head: [['Numeric Column', 'IQR Outliers', 'Z-Score Outliers (|z|>3)', 'IQR Fences', 'Mean / Std Dev']],
      body: numericCols.map((c) => [
        c.name,
        `${c.numericSummary!.outlierCount} (${c.numericSummary!.outlierPercent}%)`,
        `${c.numericSummary!.zScoreOutlierCount} (${c.numericSummary!.zScoreOutlierPercent}%)`,
        `[${c.numericSummary!.lowerFence}, ${c.numericSummary!.upperFence}]`,
        `${c.numericSummary!.mean} / ${c.numericSummary!.stdDev}`,
      ]),
      theme: 'grid',
      headStyles: { fillColor: [30, 41, 59], textColor: 255, fontSize: 8 },
      styles: { fontSize: 7.5, cellPadding: 3.5 },
    });
    updateYFromTable();
  }

  // E. Preprocessing Recommendations
  addSectionTitle('E. Preprocessing Recommendations');
  if (profile.preprocessingSuggestions.length === 0) {
    addWrappedParagraph('Minimal preprocessing required beyond standard train/validation splitting.');
  } else {
    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      head: [['Priority', 'Technique', 'Action & Rationale', 'Columns']],
      body: profile.preprocessingSuggestions.map((s) => [
        s.priority.toUpperCase(),
        s.technique,
        `${s.action} Rationale: ${s.rationale}`,
        s.affectedColumns.length > 0 ? s.affectedColumns.join(', ') : 'Dataset-wide',
      ]),
      theme: 'striped',
      headStyles: { fillColor: [11, 25, 44], textColor: 255, fontSize: 8 },
      styles: { fontSize: 7.5, cellPadding: 3.5 },
    });
    updateYFromTable();
  }

  // F. Possible Analytical Objectives
  addSectionTitle('F. Possible Analytical Objectives');
  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    head: [['Objective', 'Suitability', 'Candidate Targets', 'Assessment Rationale']],
    body: profile.objectiveCandidates.map((o) => [
      o.objective,
      o.suitability,
      o.candidateTargets.length > 0 ? o.candidateTargets.slice(0, 3).join(', ') : 'Unsupervised / N/A',
      o.reason,
    ]),
    theme: 'grid',
    headStyles: { fillColor: [11, 25, 44], textColor: 255, fontSize: 8 },
    styles: { fontSize: 7.5, cellPadding: 3.5 },
  });
  updateYFromTable();

  // G. Target and Input Variable Identification
  addSectionTitle('G. Target and Input Variable Identification');
  addWrappedParagraph(
    `Selected Objective: ${analysis.objectiveAssessment.selectedObjective}  |  Recommended Objective: ${analysis.objectiveAssessment.recommendedObjective}  |  Target: ${analysis.objectiveAssessment.recommendedTargetVariable ?? 'None (Unsupervised)'}${profile.tenureReferenceDate ? `  |  Tenure Reference Date: ${profile.tenureReferenceDate}` : ''}`,
    9.5,
    true
  );
  addWrappedParagraph(analysis.objectiveAssessment.targetSuitabilityExplanation);
  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    head: [['Variable Role', 'Columns & Reasoning']],
    body: [
      [
        'Recommended Inputs',
        analysis.objectiveAssessment.recommendedInputVariables.join(', ') || 'None specified',
      ],
      [
        'Excluded Variables',
        analysis.objectiveAssessment.excludedVariables.length > 0
          ? analysis.objectiveAssessment.excludedVariables
              .map((ex) => `${ex.column} (${ex.reason})`)
              .join('; ')
          : 'None excluded',
      ],
    ],
    theme: 'grid',
    headStyles: { fillColor: [11, 25, 44], textColor: 255, fontSize: 8.5 },
    styles: { fontSize: 8, cellPadding: 4 },
  });
  updateYFromTable();

  // H. Ranked Algorithm Recommendations
  addSectionTitle(
    `H. Ranked Algorithm Recommendations (${analysis.objectiveAssessment.selectedObjective})`
  );
  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    head: [['Rank', 'Algorithm', 'Fit Score', 'Why Suitable & Preprocessing']],
    body: analysis.rankedAlgorithms.map((a) => [
      `#${a.rank}`,
      `${a.name} (${a.family})\n${a.complexity} comp · ${a.interpretability} interp`,
      `${a.qualitativeSuitabilityScore}/100`,
      `${a.whySuitableForDataset} Prep: ${a.preprocessingRequired.join('; ')} Limits: ${a.limitations}`,
    ]),
    theme: 'striped',
    headStyles: { fillColor: [37, 99, 235], textColor: 255, fontSize: 8 },
    styles: { fontSize: 7.5, cellPadding: 4 },
  });
  updateYFromTable(14);

  if (
    analysis.clusteringGuidance &&
    analysis.clusteringGuidance.recommendedClusteringMethods.length > 0
  ) {
    const isSupervised = ['Regression', 'Classification'].includes(
      analysis.objectiveAssessment.selectedObjective
    );
    addWrappedParagraph(
      `${
        isSupervised
          ? `Exploratory Clustering Reference (Strictly Separate from ${analysis.objectiveAssessment.selectedObjective})`
          : 'Clustering Strategy & Mixed-Data Assessment'
      }: ${analysis.clusteringGuidance.dataMixSummary} (${analysis.clusteringGuidance.descriptiveVsPredictiveNote})`,
      9,
      true
    );
    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      head: [['Clustering / Validation Method', 'Role / Status', 'Rationale']],
      body: [
        ...analysis.clusteringGuidance.recommendedClusteringMethods.map((m) => [
          m.method,
          m.suitability,
          m.rationale,
        ]),
        ...analysis.clusteringGuidance.recommendedEvaluationTechniques.map((t) => [
          t.technique,
          t.executionStatus,
          t.purpose,
        ]),
      ],
      theme: 'grid',
      headStyles: { fillColor: [30, 41, 59], textColor: 255, fontSize: 8 },
      styles: { fontSize: 7.5, cellPadding: 3.5 },
    });
    updateYFromTable();
  }

  // I. Best Algorithm and Justification
  addSectionTitle('I. Best Algorithm and Justification');
  addWrappedParagraph(
    `${analysis.bestAlgorithm.name} (${analysis.bestAlgorithm.family}) — Qualitative Suitability: ${analysis.bestAlgorithm.qualitativeSuitabilityScore}/100 (architectural fit assessment, not measured accuracy).`,
    9.5,
    true
  );
  addWrappedParagraph(
    `${analysis.bestAlgorithm.reasonForSelection} ${analysis.bestAlgorithm.whySuitableForDataset}`
  );
  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    head: [['Aspect', 'Details']],
    body: [
      ['Strengths', analysis.bestAlgorithm.strengths.join('; ')],
      ['Weaknesses', analysis.bestAlgorithm.weaknesses.join('; ')],
      [
        'Assumptions & Requirements',
        analysis.bestAlgorithm.dataRequirementsAndAssumptions.join('; '),
      ],
      [
        'Required Preprocessing',
        analysis.bestAlgorithm.preprocessingRequired.join('; '),
      ],
      ['Key Limitations', analysis.bestAlgorithm.limitations.join('; ')],
    ],
    theme: 'grid',
    headStyles: { fillColor: [11, 25, 44], textColor: 255, fontSize: 8.5 },
    styles: { fontSize: 8, cellPadding: 4 },
  });
  updateYFromTable();

  // J. Statistical and Analytical Techniques
  addSectionTitle('J. Statistical and Analytical Techniques');
  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    head: [['Technique', 'Category', 'Columns', 'Appropriate Usage & Causation Note']],
    body: analysis.statisticalTechniques.map((t) => [
      t.name,
      t.category,
      t.relevantColumns.join(', ') || 'Dataset-wide',
      `${t.whyAppropriateForDataset} (${t.whenToUse}) Note: ${t.correlationVsCausationNote}`,
    ]),
    theme: 'striped',
    headStyles: { fillColor: [11, 25, 44], textColor: 255, fontSize: 8 },
    styles: { fontSize: 7.5, cellPadding: 3.5 },
  });
  updateYFromTable();

  // K. Business Applications and Expected Outcomes
  addSectionTitle('K. Business Applications and Expected Outcomes');
  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    head: [['Application & Type', 'Problem & Technique', 'Expected Outcome & Benefits', 'Risks']],
    body: analysis.businessApplications.map((app) => [
      `${app.title}\n(${app.analyticalNature ?? 'Advisory'} · ${app.industryContext})`,
      `${app.businessProblemAddressed}\nMethod: ${app.technicalRecommendationLink}`,
      `${app.expectedOutcome}\nBenefits: ${app.decisionMakingBenefits.join('; ')}`,
      app.limitationsAndRisks,
    ]),
    theme: 'grid',
    headStyles: { fillColor: [11, 25, 44], textColor: 255, fontSize: 8 },
    styles: { fontSize: 7.5, cellPadding: 3.5 },
  });
  updateYFromTable();

  // L. Limitations and Risks
  addSectionTitle('L. Limitations and Risks');
  addWrappedParagraph(
    `Correlation vs. Causation & Descriptive Boundaries: ${analysis.overallLimitationsAndNextSteps.correlationVsCausationWarning}`,
    9.5
  );
  if (analysis.overallLimitationsAndNextSteps.dataLimitations.length > 0) {
    addWrappedParagraph(
      `Data Limitations: ${analysis.overallLimitationsAndNextSteps.dataLimitations.join(' | ')}`,
      9
    );
  }
  if (analysis.overallLimitationsAndNextSteps.aiRecommendationCaveats.length > 0) {
    addWrappedParagraph(
      `AI Advisory Caveats: ${analysis.overallLimitationsAndNextSteps.aiRecommendationCaveats.join(' | ')}`,
      9
    );
  }
  if (
    analysis.overallLimitationsAndNextSteps.ethicsAndFairnessNotes &&
    analysis.overallLimitationsAndNextSteps.ethicsAndFairnessNotes.length > 0
  ) {
    addWrappedParagraph(
      `Fairness & Sensitive-Attribute Safeguards: ${analysis.overallLimitationsAndNextSteps.ethicsAndFairnessNotes.join(' | ')}`,
      9,
      true
    );
  }

  // M. Final Recommendations
  addSectionTitle('M. Final Recommendations');
  if (analysis.overallLimitationsAndNextSteps.recommendedNextSteps.length > 0) {
    analysis.overallLimitationsAndNextSteps.recommendedNextSteps.forEach((step, idx) => {
      addWrappedParagraph(`${idx + 1}. ${step}`, 9.5);
    });
  } else {
    addWrappedParagraph(
      'Validate preprocessing steps, split data without leakage, and benchmark top ranked algorithms empirically.',
      9.5
    );
  }

  return doc;
}

export function exportAnalysisReportPdf(
  profile: DatasetProfile,
  analysis: GeminiAnalysisResult
): void {
  const doc = buildPdfReportDocument(profile, analysis);
  const safeBaseName = profile.fileName.replace(/\.[^/.]+$/, '');
  doc.save(`DataSense_AI_Report_${safeBaseName}.pdf`);
}
