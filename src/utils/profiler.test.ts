import test from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import {
  excelSerialToDate,
  inferColumnSlashOrder,
  isLikelyDateValue,
  isMissingValue,
  parseDateWithMetadata,
  parseNumericValue,
  profileDataset,
} from './profiler';
import { extractExcelGridPreservingDates } from './fileParser';
import {
  buildPdfReportDocument,
  validateReportConsistency,
} from './pdfExport';

test('parseNumericValue handles multi-currency formats, accounting negatives, percentages, and failed tokens', () => {
  assert.equal(parseNumericValue('$1,250.50'), 1250.5);
  assert.equal(parseNumericValue('€2,400'), 2400);
  assert.equal(parseNumericValue('£ 950.25'), 950.25);
  assert.equal(parseNumericValue('INR 85,000'), 85000);
  assert.equal(parseNumericValue('Rs. 45,500'), 45500);
  assert.equal(parseNumericValue('₹ 1,25,000'), 125000);
  assert.equal(parseNumericValue('($1,250.00)'), -1250);
  assert.equal(parseNumericValue('-$500'), -500);
  assert.equal(parseNumericValue('42.5%'), 42.5);
  assert.equal(parseNumericValue(100), 100);
  assert.equal(parseNumericValue('N/A'), null);
  assert.equal(parseNumericValue('$TBD'), null);
  assert.equal(parseNumericValue('abc'), null);
  assert.equal(isMissingValue('n/a'), true);
  assert.equal(isMissingValue(null), true);
  assert.equal(isMissingValue(0), false);
});

test('date detection supports DD-MMM-YY, DD/MM/YYYY, MM/DD/YYYY, YYYY-MM-DD, Excel serials, Excel Date cells, and flags ambiguous dates', () => {
  const d1 = parseDateWithMetadata('19-Mar-23');
  assert.equal(d1.format, 'DD-MMM-YY');
  assert.equal(d1.date?.toISOString().slice(0, 10), '2023-03-19');
  assert.equal(d1.isAmbiguous, false);

  const d2 = parseDateWithMetadata('23/08/2021');
  assert.equal(d2.format, 'DD/MM/YYYY');
  assert.equal(d2.date?.toISOString().slice(0, 10), '2021-08-23');

  const d3 = parseDateWithMetadata('08/23/2021');
  assert.equal(d3.format, 'MM/DD/YYYY');
  assert.equal(d3.date?.toISOString().slice(0, 10), '2021-08-23');

  const d4 = parseDateWithMetadata('2022-11-05');
  assert.equal(d4.format, 'YYYY-MM-DD');
  assert.equal(d4.date?.toISOString().slice(0, 10), '2022-11-05');

  const excelDt = excelSerialToDate(45004);
  assert.equal(excelDt?.toISOString().slice(0, 10), '2023-03-19');
  const serialParsed = parseDateWithMetadata(45004, { allowExcelSerial: true });
  assert.equal(serialParsed.date?.toISOString().slice(0, 10), '2023-03-19');

  // Ambiguous slash dates (both parts <= 12) must be flagged rather than guessed
  const slashOrder = inferColumnSlashOrder(['03/04/2023', '05/06/2023', '07/08/2022']);
  assert.equal(slashOrder, 'AMBIGUOUS');
  const amb = parseDateWithMetadata('03/04/2023', { preferredSlashOrder: slashOrder });
  assert.equal(amb.date, null);
  assert.equal(amb.isAmbiguous, true);

  assert.equal(isLikelyDateValue('19-Mar-23'), true);
  assert.equal(isLikelyDateValue('12345'), false);
  assert.equal(isLikelyDateValue('$1,250.00'), false);
});

test('extractExcelGridPreservingDates keeps currency strings while extracting real Excel Date cells cleanly', () => {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(
    [
      ['Employee Name', 'Date of Join', 'Salary'],
      ['Aarav Sharma', '19-Mar-23', '$85,000'],
      ['Neha Patel', new Date(Date.UTC(2021, 5, 14)), '$92,500'],
    ],
    { cellDates: true }
  );
  // Apply DD-MMM-YY display formatting on Date cell and currency formatting on Salary cells
  ws['B3'].z = 'dd-mmm-yy';
  ws['B3'].w = '14-Jun-21';
  ws['C2'].z = '$#,##0';
  ws['C3'].z = '$#,##0';
  XLSX.utils.book_append_sheet(wb, ws, 'HRData');

  const grid = extractExcelGridPreservingDates(wb.Sheets.HRData);
  assert.equal(grid[1][1], '19-Mar-23');
  assert.equal(grid[2][1], '14-Jun-21');
  assert.equal(grid[1][2], '$85,000');
});

test('profileDataset classifies Date of Join (19-Mar-23) as datetime not categorical and recalculates employee_tenure_years when referenceDate changes', () => {
  const rows = [
    {
      'Employee ID': 'EMP-001',
      'Employee Name': 'Alice Morgan',
      'Date of Join': '19-Mar-23',
      Department: 'Engineering',
      'Job Role': 'Staff Engineer',
      Age: 34,
      Gender: 'Female',
      Salary: '$142,000',
    },
    {
      'Employee ID': 'EMP-002',
      'Employee Name': 'Brandon Lee',
      'Date of Join': '14-Jun-21',
      Department: 'Product',
      'Job Role': 'PM',
      Age: 31,
      Gender: 'Male',
      Salary: '$118,000',
    },
    {
      'Employee ID': 'EMP-003',
      'Employee Name': 'Clara Diaz',
      'Date of Join': '02-Jan-20',
      Department: 'Sales',
      'Job Role': 'Account Exec',
      Age: 29,
      Gender: 'Female',
      Salary: '$96,000',
    },
    {
      'Employee ID': 'EMP-004',
      'Employee Name': 'Devon Brooks',
      'Date of Join': '25-Nov-19',
      Department: 'Engineering',
      'Job Role': 'Engineer',
      Age: 38,
      Gender: 'Male',
      Salary: '$125,000',
    },
    {
      'Employee ID': 'EMP-005',
      'Employee Name': 'Elena Rostova',
      'Date of Join': '10-Aug-22',
      Department: 'Operations',
      'Job Role': 'Analyst',
      Age: 27,
      Gender: 'Female',
      Salary: '$84,000',
    },
  ];
  const headers = Object.keys(rows[0]);

  const prof2026 = profileDataset({
    rows,
    headers,
    fileName: 'hr-data-analysis.xlsx',
    fileSizeBytes: 5120,
    fileType: 'xlsx',
    referenceDate: '2026-12-11',
  });

  const dojCol = prof2026.columns.find((c) => c.name === 'Date of Join');
  assert.equal(dojCol?.inferredType, 'datetime');
  assert.equal(dojCol?.isHighCardinality, false);
  assert.equal(dojCol?.isJoiningDate, true);
  assert.deepEqual(dojCol?.dateParseReport?.detectedFormats, ['DD-MMM-YY']);
  assert.ok(dojCol?.dateParseReport?.originalSamples?.includes('DD-MMM-YY (19-Mar-23)'));
  assert.equal(dojCol?.dateParseReport?.normalizedFormat, 'YYYY-MM-DD');
  assert.ok(dojCol?.dateParseReport?.normalizedSamples?.includes('2023-03-19'));
  assert.ok(prof2026.datetimeColumns.includes('Date of Join'));
  assert.ok(!prof2026.categoricalColumns.includes('Date of Join'));
  assert.equal(prof2026.tenureReferenceDate, '2026-12-11');
  assert.ok(prof2026.numericColumns.includes('employee_tenure_years'));

  // Currency salary column with zero failures must have Original Formatted Samples and NO Unparseable Samples
  const salaryCol = prof2026.columns.find((c) => c.name === 'Salary');
  assert.equal(salaryCol?.conversionReport?.convertedCount, 5);
  assert.equal(salaryCol?.conversionReport?.failedCount, 0);
  assert.ok(salaryCol?.conversionReport?.convertedExamples?.includes('$142,000'));
  assert.deepEqual(salaryCol?.conversionReport?.failedExamples, []);
  assert.deepEqual(salaryCol?.inconsistentValueExamples, []);

  // 2023-03-19 to 2026-12-11 is ~3.73 years
  const tenure2026 = Number(prof2026.previewRows[0].employee_tenure_years);
  assert.ok(tenure2026 > 3.7 && tenure2026 < 3.8, `Expected ~3.73 got ${tenure2026}`);

  // Changing reference date to 2025-12-11 must recalculate tenure dynamically by ~1.00 year
  const prof2025 = profileDataset({
    rows,
    headers,
    fileName: 'hr-data-analysis.xlsx',
    fileSizeBytes: 5120,
    fileType: 'xlsx',
    referenceDate: '2025-12-11',
  });
  const tenure2025 = Number(prof2025.previewRows[0].employee_tenure_years);
  assert.ok(tenure2025 > 2.7 && tenure2025 < 2.8, `Expected ~2.73 got ${tenure2025}`);
  assert.equal(prof2025.tenureReferenceDate, '2025-12-11');
});

test('profileDataset flags ambiguous slash dates without guessing silently', () => {
  const rows = [
    { emp_id: 'E1', join_date: '03/04/2023', pay: 70000 },
    { emp_id: 'E2', join_date: '05/06/2022', pay: 75000 },
    { emp_id: 'E3', join_date: '07/08/2021', pay: 80000 },
    { emp_id: 'E4', join_date: '09/10/2020', pay: 85000 },
    { emp_id: 'E5', join_date: '11/12/2019', pay: 90000 },
  ];
  const prof = profileDataset({
    rows,
    headers: ['emp_id', 'join_date', 'pay'],
    fileName: 'ambiguous_dates.csv',
    fileSizeBytes: 512,
    fileType: 'csv',
    referenceDate: '2026-12-11',
  });

  const joinCol = prof.columns.find((c) => c.name === 'join_date');
  assert.equal(joinCol?.inferredType, 'datetime');
  assert.equal(joinCol?.dateParseReport?.hasAmbiguousFormats, true);
  assert.equal(joinCol?.dateParseReport?.ambiguousCount, 5);
  assert.ok(prof.qualityIssues.some((q) => q.category === 'ambiguous_date_format'));
  assert.equal(prof.derivedFeatures.length, 0);
  assert.ok(prof.completenessPercent < 100);
});

test('profileDataset cleans currency columns, lowers completeness on failed conversions, derives employee tenure with reference date, excludes unique names, and computes IQR + Z-score outliers', () => {
  const rows: Array<Record<string, unknown>> = [];
  for (let i = 1; i <= 32; i++) {
    const joinYear = 2016 + (i % 8);
    rows.push({
      employee_id: `EMP-${100 + i}`,
      employee_name: `Employee Person_${i}`,
      department: i % 3 === 0 ? 'Engineering' : i % 2 === 0 ? 'Sales' : 'Operations',
      job_role: i % 2 === 0 ? 'Senior Analyst' : 'Specialist',
      age: 25 + (i % 25),
      joining_date: `15-Mar-${joinYear}`,
      annual_salary: i === 32 ? '$450,000' : i === 15 ? '$TBD' : `$${(60000 + i * 1500).toLocaleString()}`,
    });
  }

  const profile = profileDataset({
    rows,
    headers: [
      'employee_id',
      'employee_name',
      'department',
      'job_role',
      'age',
      'joining_date',
      'annual_salary',
    ],
    fileName: 'hr_compensation.csv',
    fileSizeBytes: 4096,
    fileType: 'csv',
    referenceDate: '2026-12-11',
  });

  // Never claim 100% completeness when "$TBD" fails currency parsing
  assert.ok(profile.failedConversionCellCount >= 1);
  assert.ok(profile.completenessPercent < 100);
  assert.equal(profile.rawCompletenessPercent, 100);

  // Names & IDs must be identified and excluded from predictors
  assert.ok(profile.identifierColumns.includes('employee_id'));
  assert.ok(profile.identifierColumns.includes('employee_name'));
  const nameCol = profile.columns.find((c) => c.name === 'employee_name');
  assert.equal(nameCol?.isUniqueName, true);

  // Joining date detected as datetime, and employee_tenure_years derived with referenceDate
  assert.ok(profile.datetimeColumns.includes('joining_date'));
  assert.ok(profile.numericColumns.includes('employee_tenure_years'));
  assert.equal(profile.tenureReferenceDate, '2026-12-11');
  assert.equal(profile.derivedFeatures.length, 1);
  assert.equal(profile.derivedFeatures[0].referenceDate, '2026-12-11');
  assert.ok(typeof profile.previewRows[0].employee_tenure_years === 'number');

  // Currency salary column recalculated stats & conversion report + dual IQR and Z-score outliers
  const salaryCol = profile.columns.find((c) => c.name === 'annual_salary');
  assert.equal(salaryCol?.inferredType, 'numeric');
  assert.equal(salaryCol?.conversionReport?.convertedCount, 31);
  assert.equal(salaryCol?.conversionReport?.failedCount, 1);
  assert.ok(salaryCol?.conversionReport?.failedExamples.includes('$TBD'));
  assert.ok(salaryCol?.numericSummary);
  assert.equal(salaryCol.numericSummary.max, 450000);
  assert.ok(salaryCol.numericSummary.outlierCount >= 1);
  assert.ok(salaryCol.numericSummary.zScoreOutlierCount >= 1);

  // Sensitive attribute warning flagged for age
  assert.ok(profile.qualityIssues.some((q) => q.category === 'sensitive_attributes'));
});

test('profileDataset flags insufficient observations and missing target suitability', () => {
  const rows = [
    { id: 1, metric_a: 10, metric_b: 20 },
    { id: 2, metric_a: 15, metric_b: 25 },
    { id: 3, metric_a: 12, metric_b: 22 },
  ];
  const profile = profileDataset({
    rows,
    headers: ['id', 'metric_a', 'metric_b'],
    fileName: 'tiny.csv',
    fileSizeBytes: 128,
    fileType: 'csv',
  });

  assert.equal(profile.hasInsufficientData, true);
  const ts = profile.objectiveCandidates.find(
    (o) => o.objective === 'Time-Series Forecasting'
  );
  assert.equal(ts?.suitability, 'Unsuitable');
  const cls = profile.objectiveCandidates.find(
    (o) => o.objective === 'Classification'
  );
  assert.equal(cls?.suitability, 'Unsuitable');
});

test('validateReportConsistency passes consistent reports and catches variable/algorithm contradictions', () => {
  const rows: Array<Record<string, unknown>> = [];
  for (let i = 1; i <= 30; i++) {
    rows.push({
      employee_id: `E-${i}`,
      full_name: `Person ${i}`,
      'Date of Join': `${String((i % 20) + 1).padStart(2, '0')}-Mar-22`,
      role: i % 2 === 0 ? 'Engineer' : 'Analyst',
      age: 26 + (i % 15),
      annual_salary: i === 5 ? '$TBD' : `$${80000 + i * 1000}`,
    });
  }
  const profile = profileDataset({
    rows,
    headers: ['employee_id', 'full_name', 'Date of Join', 'role', 'age', 'annual_salary'],
    fileName: 'hr-data-analysis.xlsx',
    fileSizeBytes: 2048,
    fileType: 'xlsx',
    referenceDate: '2026-12-11',
  });

  const validAnalysis = {
    detectedDomain: 'Human Resources',
    modelUsed: 'gemini-3.5-flash-lite',
    executiveSummary: 'HR dataset audited with reference date 2026-12-11.',
    objectiveAssessment: {
      recommendedObjective: 'Regression',
      selectedObjective: 'Regression',
      isTargetSuitable: true,
      targetSuitabilityExplanation: 'Salary prediction using tenure and role.',
      recommendedTargetVariable: 'annual_salary',
      recommendedInputVariables: ['role', 'employee_tenure_years'],
      excludedVariables: [
        { column: 'employee_id', reason: 'Unique identifier' },
        { column: 'full_name', reason: 'Unique person name' },
        { column: 'Date of Join', reason: 'Replaced by employee_tenure_years' },
        { column: 'age', reason: 'Sensitive demographic excluded for pay fairness' },
      ],
      unsuitableObjectives: [],
    },
    bestAlgorithm: {
      name: 'Ridge Regression',
      family: 'Regularized Linear',
      qualitativeSuitabilityScore: 84,
      reasonForSelection: 'Handles small sample size with interpretability.',
      whySuitableForDataset: 'Works with role encoding and scaled tenure.',
      strengths: ['Interpretable coefficients'],
      weaknesses: ['Assumes linear additivity'],
      dataRequirementsAndAssumptions: ['One-hot encoding and StandardScaler'],
      preprocessingRequired: ['StandardScaler on numeric predictors'],
      limitations: ['Small sample variance'],
    },
    rankedAlgorithms: [
      {
        rank: 1,
        name: 'Ridge Regression',
        family: 'Linear',
        qualitativeSuitabilityScore: 84,
        reasonForSelection: 'Interpretable fit.',
        whySuitableForDataset: 'Small row count fit.',
        strengths: ['Stable'],
        weaknesses: ['Linear'],
        dataRequirementsAndAssumptions: 'Feature scaling required',
        preprocessingRequired: ['StandardScaler'],
        limitations: 'Assumes linearity',
        complexity: 'Low' as const,
        interpretability: 'High' as const,
      },
    ],
    clusteringGuidance: {
      isApplicable: true,
      dataMixSummary: 'Mixed numeric and categorical columns.',
      recommendedClusteringMethods: [
        {
          method: 'K-Prototypes (Mixed Data)' as const,
          suitability: 'Primary' as const,
          rationale: 'Handles mixed numeric tenure and role categories.',
        },
        {
          method: 'K-Means' as const,
          suitability: 'Alternative' as const,
          rationale: 'Requires strictly numeric scaled features or encoding.',
        },
      ],
      recommendedEvaluationTechniques: [
        {
          technique: 'Silhouette Score' as const,
          purpose: 'Assess cluster cohesion',
          executionStatus: 'Recommended (Not Executed)' as const,
        },
      ],
      descriptiveVsPredictiveNote: 'Clustering is descriptive and never predicts future events.',
    },
    statisticalTechniques: [
      {
        name: 'Kruskal-Wallis / ANOVA',
        category: 'Group Comparison',
        whenToUse: 'Compare compensation across roles.',
        whyAppropriateForDataset: 'Tests role group differences.',
        relevantColumns: ['role', 'annual_salary'],
        correlationVsCausationNote: 'Association only.',
      },
    ],
    businessApplications: [
      {
        title: 'Compensation Equity Audit',
        industryContext: 'Human Resources',
        analyticalNature: 'Descriptive' as const,
        businessProblemAddressed: 'Verify pay bands by role and tenure.',
        technicalRecommendationLink: 'Group comparison and regression residuals',
        expectedOutcome: 'Identify pay disparities fairly.',
        decisionMakingBenefits: ['Role & tenure anchored benchmarks'],
        practicalImplementation: 'Review role-adjusted bands.',
        limitationsAndRisks: 'Do not use age for pay decisions.',
      },
    ],
    overallLimitationsAndNextSteps: {
      aiRecommendationCaveats: ['Qualitative architectural fit only.'],
      dataLimitations: ['One failed currency parse ($TBD).'],
      ethicsAndFairnessNotes: ['Prioritize role, experience, skills, and equity over age.'],
      correlationVsCausationWarning: 'Observed correlations do not prove causality.',
      recommendedNextSteps: ['Fix $TBD token and run out-of-fold validation.'],
    },
    generatedAt: '2026-12-11T11:00:00.000Z',
  };

  assert.equal(validateReportConsistency(profile, validAnalysis).valid, true);

  const doc = buildPdfReportDocument(profile, validAnalysis);
  const pdfBytes = Buffer.from(doc.output('arraybuffer')).toString('latin1');
  for (const heading of [
    'A. Executive Summary',
    'B. Dataset Overview',
    'C. Column and Data Type Analysis',
    'D. Data Quality Assessment',
    'E. Preprocessing Recommendations',
    'F. Possible Analytical Objectives',
    'G. Target and Input Variable Identification',
    'H. Ranked Algorithm Recommendations',
    'I. Best Algorithm and Justification',
    'J. Statistical and Analytical Techniques',
    'K. Business Applications and Expected Outcomes',
    'L. Limitations and Risks',
    'M. Final Recommendations',
    '2026-12-11',
  ]) {
    assert.ok(pdfBytes.includes(heading), `Expected PDF to include "${heading}"`);
  }

  // Contradiction check 1: sensitive attribute leaked into salary predictors + clustering inside regression
  const contradictory = {
    ...validAnalysis,
    objectiveAssessment: {
      ...validAnalysis.objectiveAssessment,
      recommendedInputVariables: ['role', 'employee_tenure_years', 'age', 'Date of Join'],
    },
    rankedAlgorithms: [
      ...validAnalysis.rankedAlgorithms,
      {
        ...validAnalysis.rankedAlgorithms[0],
        rank: 2,
        name: 'K-Means Clustering',
        family: 'Clustering',
        qualitativeSuitabilityScore: 80,
      },
    ],
  };
  const check = validateReportConsistency(profile, contradictory);
  assert.equal(check.valid, false);
  assert.ok(check.errors.some((e) => e.includes('Sensitive demographic column "age"')));
  assert.ok(check.errors.some((e) => e.includes('Raw joining date "Date of Join"')));
  assert.ok(check.errors.some((e) => e.includes('K-Means Clustering')));
  assert.throws(() => buildPdfReportDocument(profile, contradictory));

  // Contradiction check 2: non-descending suitability scores (#1 90 < #2 92), bestAlgorithm mismatch, & standalone K-Means in statisticalTechniques
  const rankingAndClusteringMismatch = {
    ...validAnalysis,
    bestAlgorithm: {
      ...validAnalysis.bestAlgorithm,
      name: 'Gradient Boosting',
      qualitativeSuitabilityScore: 92,
    },
    rankedAlgorithms: [
      {
        ...validAnalysis.rankedAlgorithms[0],
        rank: 1,
        name: 'Random Forest',
        qualitativeSuitabilityScore: 90,
      },
      {
        ...validAnalysis.rankedAlgorithms[0],
        rank: 2,
        name: 'Gradient Boosting',
        qualitativeSuitabilityScore: 92,
      },
    ],
    statisticalTechniques: [
      ...validAnalysis.statisticalTechniques,
      {
        name: 'K-Means Clustering',
        category: 'Segmentation',
        whenToUse: 'Cluster employees.',
        whyAppropriateForDataset: 'Clusters data.',
        relevantColumns: ['role', 'employee_tenure_years'],
        correlationVsCausationNote: 'Descriptive.',
      },
    ],
  };
  const check2 = validateReportConsistency(profile, rankingAndClusteringMismatch);
  assert.equal(check2.valid, false);
  assert.ok(check2.errors.some((e) => e.includes('Algorithm ranking order contradiction')));
  assert.ok(check2.errors.some((e) => e.includes('does not match #1 ranked algorithm')));
  assert.ok(check2.errors.some((e) => e.includes('contradicting K-Prototypes primary clustering guidance')));
});
