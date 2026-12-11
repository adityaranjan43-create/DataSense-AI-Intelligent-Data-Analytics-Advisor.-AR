import type {
  CategoricalSummary,
  ColumnProfile,
  ColumnSemanticType,
  CurrencyConversionReport,
  DatasetProfile,
  DateParseReport,
  DerivedFeatureInfo,
  NumericSummary,
  ObjectiveCandidate,
  PreprocessingSuggestion,
  QualityIssue,
} from '../types/analytics';

const MISSING_TOKENS = new Set([
  '',
  'na',
  'n/a',
  'nan',
  'null',
  'none',
  'nil',
  'undefined',
  '-',
  '--',
  '?',
  'missing',
  'tbd',
]);

const BOOLEAN_TRUE = new Set(['true', 't', 'yes', 'y', '1']);
const BOOLEAN_FALSE = new Set(['false', 'f', 'no', 'n', '0']);

const MONTH_MAP: Record<string, number> = {
  jan: 0,
  january: 0,
  feb: 1,
  february: 1,
  mar: 2,
  march: 2,
  apr: 3,
  april: 3,
  may: 4,
  jun: 5,
  june: 5,
  jul: 6,
  july: 6,
  aug: 7,
  august: 7,
  sep: 8,
  sept: 8,
  september: 8,
  oct: 9,
  october: 9,
  nov: 10,
  november: 10,
  dec: 11,
  december: 11,
};

const CURRENCY_CODE_OR_SYMBOL_REGEX =
  /([$€£¥₹₩]|\b(?:USD|EUR|GBP|INR|AUD|CAD|SGD|AED|CHF|JPY|CNY|RS\.?)\b)/gi;

function normalizeHeaderWords(colName: string): string {
  return colName.toLowerCase().replace(/[\s_-]+/g, ' ').trim();
}

export function isMissingValue(val: unknown): boolean {
  if (val === null || val === undefined) return true;
  if (typeof val === 'number') return Number.isNaN(val);
  if (typeof val === 'string') {
    const trimmed = val.trim().toLowerCase();
    return MISSING_TOKENS.has(trimmed);
  }
  return false;
}

export function extractCurrencySymbols(val: string): string[] {
  const matches = val.match(CURRENCY_CODE_OR_SYMBOL_REGEX);
  if (!matches) return [];
  return [...new Set(matches.map((m) => m.toUpperCase().replace(/\.$/, '')))];
}

export function parseNumericValue(val: unknown): number | null {
  if (typeof val === 'number') {
    return Number.isFinite(val) ? val : null;
  }
  if (typeof val === 'boolean') return null;
  if (typeof val === 'string') {
    let trimmed = val.trim();
    if (!trimmed || MISSING_TOKENS.has(trimmed.toLowerCase())) return null;

    let isAccountingNegative = false;
    if (/^\(.*\)$/.test(trimmed)) {
      isAccountingNegative = true;
      trimmed = trimmed.slice(1, -1).trim();
    }

    let cleaned = trimmed
      .replace(
        /^(?:[-+]?\s*)?(?:USD|EUR|GBP|INR|AUD|CAD|SGD|AED|CHF|JPY|CNY|RS\.?|[$€£¥₹₩])\s*/i,
        (m) => (m.trim().startsWith('-') ? '-' : m.trim().startsWith('+') ? '+' : '')
      )
      .replace(/\s*(?:USD|EUR|GBP|INR|AUD|CAD|SGD|AED|CHF|JPY|CNY|RS\.?|[$€£¥₹₩])$/i, '')
      .replace(/%$/, '')
      .trim();

    cleaned = cleaned.replace(/^([$€£¥₹₩])\s*/, '').trim();
    cleaned = cleaned.replace(/^([-+])\s+/, '$1');

    if (cleaned.includes(',')) {
      if (!/^[-+]?\d{1,3}(,\d{2,3})*(\.\d+)?$/.test(cleaned)) {
        return null;
      }
      cleaned = cleaned.replace(/,/g, '');
    }

    if (!/^[-+]?(\d+(\.\d+)?|\.\d+)([eE][-+]?\d+)?$/.test(cleaned)) {
      return null;
    }

    const parsed = Number(cleaned);
    if (!Number.isFinite(parsed)) return null;
    return isAccountingNegative ? -Math.abs(parsed) : parsed;
  }
  return null;
}

export function isFormattedNumericString(val: unknown): boolean {
  if (typeof val !== 'string') return false;
  const trimmed = val.trim();
  if (
    extractCurrencySymbols(trimmed).length > 0 ||
    /%$/.test(trimmed) ||
    /,/.test(trimmed) ||
    /^\(.*\)$/.test(trimmed)
  ) {
    return parseNumericValue(trimmed) !== null;
  }
  return false;
}

function expandTwoDigitYear(yy: number): number {
  if (yy >= 100) return yy;
  return yy >= 50 ? 1900 + yy : 2000 + yy;
}

function isValidCalendarYmd(year: number, monthIndexZero: number, day: number): boolean {
  if (year < 1900 || year > 2100) return false;
  if (monthIndexZero < 0 || monthIndexZero > 11) return false;
  if (day < 1 || day > 31) return false;
  const dt = new Date(Date.UTC(year, monthIndexZero, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === monthIndexZero &&
    dt.getUTCDate() === day
  );
}

export function excelSerialToDate(serial: number): Date | null {
  if (!Number.isFinite(serial) || serial < 20000 || serial > 75000) return null;
  // Excel 1900 epoch (adjusting for Excel 1900 leap-year bug where day 60 doesn't exist)
  const utcMs = Date.UTC(1899, 11, 30) + Math.round(serial) * 86_400_000;
  const dt = new Date(utcMs);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

export interface ParsedDateInfo {
  date: Date | null;
  format: string;
  isAmbiguous: boolean;
}

export function parseDateWithMetadata(
  val: unknown,
  options?: {
    allowExcelSerial?: boolean;
    preferredSlashOrder?: 'DMY' | 'MDY' | 'CONFLICT' | 'AMBIGUOUS';
  }
): ParsedDateInfo {
  if (val instanceof Date) {
    return !Number.isNaN(val.getTime())
      ? { date: val, format: 'Excel Date', isAmbiguous: false }
      : { date: null, format: 'Invalid Date', isAmbiguous: false };
  }

  if (typeof val === 'number' && options?.allowExcelSerial) {
    const dt = excelSerialToDate(val);
    return dt
      ? { date: dt, format: 'Excel Serial', isAmbiguous: false }
      : { date: null, format: 'Invalid Serial', isAmbiguous: false };
  }

  if (typeof val !== 'string') {
    return { date: null, format: 'Non-Date', isAmbiguous: false };
  }

  const s = val.trim();
  if (s.length < 5 || s.length > 44) {
    return { date: null, format: 'Non-Date', isAmbiguous: false };
  }

  // Excel serial encoded as plain numeric string ONLY when header explicitly indicates date
  if (/^\d{5}(\.\d+)?$/.test(s)) {
    if (options?.allowExcelSerial) {
      const dt = excelSerialToDate(Number(s));
      if (dt) return { date: dt, format: 'Excel Serial', isAmbiguous: false };
    }
    return { date: null, format: 'Plain Number', isAmbiguous: false };
  }

  if (/^\d+(\.\d+)?$/.test(s) || extractCurrencySymbols(s).length > 0) {
    return { date: null, format: 'Non-Date', isAmbiguous: false };
  }

  // 1. ISO YYYY-MM-DD or YYYY/MM/DD with optional time
  const isoMatch = s.match(
    /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s](\d{1,2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?)?$/
  );
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]) - 1;
    const day = Number(isoMatch[3]);
    if (isValidCalendarYmd(year, month, day)) {
      return {
        date: new Date(Date.UTC(year, month, day)),
        format: 'YYYY-MM-DD',
        isAmbiguous: false,
      };
    }
    return { date: null, format: 'Invalid ISO Date', isAmbiguous: false };
  }

  // 2. DD-MMM-YY / DD-MMM-YYYY / DD MMM YY / DD MMM YYYY (e.g. "19-Mar-23", "15-Mar-2023")
  const ddMmmYy = s.match(/^(\d{1,2})[-\s,/]+([A-Za-z]{3,9})[-\s,/]+(\d{2}|\d{4})$/);
  if (ddMmmYy) {
    const day = Number(ddMmmYy[1]);
    const month = MONTH_MAP[ddMmmYy[2].toLowerCase()];
    const rawYear = Number(ddMmmYy[3]);
    const year = ddMmmYy[3].length === 2 ? expandTwoDigitYear(rawYear) : rawYear;
    if (month !== undefined && isValidCalendarYmd(year, month, day)) {
      return {
        date: new Date(Date.UTC(year, month, day)),
        format: ddMmmYy[3].length === 2 ? 'DD-MMM-YY' : 'DD-MMM-YYYY',
        isAmbiguous: false,
      };
    }
    return { date: null, format: 'Invalid Named-Month Date', isAmbiguous: false };
  }

  // 3. MMM DD, YYYY / MMM DD YYYY / MMM-DD-YY
  const mmmDdYy = s.match(/^([A-Za-z]{3,9})[-\s]+(\d{1,2}),?\s+(\d{2}|\d{4})$/);
  if (mmmDdYy) {
    const month = MONTH_MAP[mmmDdYy[1].toLowerCase()];
    const day = Number(mmmDdYy[2]);
    const rawYear = Number(mmmDdYy[3]);
    const year = mmmDdYy[3].length === 2 ? expandTwoDigitYear(rawYear) : rawYear;
    if (month !== undefined && isValidCalendarYmd(year, month, day)) {
      return {
        date: new Date(Date.UTC(year, month, day)),
        format: 'MMM DD, YYYY',
        isAmbiguous: false,
      };
    }
    return { date: null, format: 'Invalid Date', isAmbiguous: false };
  }

  // 4. YYYY-MMM-DD
  const yyyyMmmDd = s.match(/^(\d{4})[-\s]([A-Za-z]{3,9})[-\s](\d{1,2})$/);
  if (yyyyMmmDd) {
    const year = Number(yyyyMmmDd[1]);
    const month = MONTH_MAP[yyyyMmmDd[2].toLowerCase()];
    const day = Number(yyyyMmmDd[3]);
    if (month !== undefined && isValidCalendarYmd(year, month, day)) {
      return {
        date: new Date(Date.UTC(year, month, day)),
        format: 'YYYY-MMM-DD',
        isAmbiguous: false,
      };
    }
    return { date: null, format: 'Invalid Date', isAmbiguous: false };
  }

  // 5. Numeric DD/MM/YYYY or MM/DD/YYYY (or 2-digit year)
  const numericSlash = s.match(
    /^(\d{1,2})([-/])(\d{1,2})\2(\d{2}|\d{4})(?:\s+\d{1,2}:\d{2}(?::\d{2})?(?:\s*[AP]M)?)?$/i
  );
  if (numericSlash) {
    const a = Number(numericSlash[1]);
    const sep = numericSlash[2];
    const b = Number(numericSlash[3]);
    const rawYear = Number(numericSlash[4]);
    const year = numericSlash[4].length === 2 ? expandTwoDigitYear(rawYear) : rawYear;

    // Disambiguated directly on this row
    if (a > 12 && b >= 1 && b <= 12 && isValidCalendarYmd(year, b - 1, a)) {
      return {
        date: new Date(Date.UTC(year, b - 1, a)),
        format: `DD${sep}MM${sep}${numericSlash[4].length === 2 ? 'YY' : 'YYYY'}`,
        isAmbiguous: options?.preferredSlashOrder === 'CONFLICT',
      };
    }
    if (b > 12 && a >= 1 && a <= 12 && isValidCalendarYmd(year, a - 1, b)) {
      return {
        date: new Date(Date.UTC(year, a - 1, b)),
        format: `MM${sep}DD${sep}${numericSlash[4].length === 2 ? 'YY' : 'YYYY'}`,
        isAmbiguous: options?.preferredSlashOrder === 'CONFLICT',
      };
    }

    // Both a and b <= 12
    if (a >= 1 && a <= 12 && b >= 1 && b <= 12) {
      if (a === b && isValidCalendarYmd(year, a - 1, b)) {
        return {
          date: new Date(Date.UTC(year, a - 1, b)),
          format: `DD${sep}MM${sep}${numericSlash[4].length === 2 ? 'YY' : 'YYYY'}`,
          isAmbiguous: false,
        };
      }
      if (options?.preferredSlashOrder === 'DMY' && isValidCalendarYmd(year, b - 1, a)) {
        return {
          date: new Date(Date.UTC(year, b - 1, a)),
          format: `DD${sep}MM${sep}${numericSlash[4].length === 2 ? 'YY' : 'YYYY'}`,
          isAmbiguous: false,
        };
      }
      if (options?.preferredSlashOrder === 'MDY' && isValidCalendarYmd(year, a - 1, b)) {
        return {
          date: new Date(Date.UTC(year, a - 1, b)),
          format: `MM${sep}DD${sep}${numericSlash[4].length === 2 ? 'YY' : 'YYYY'}`,
          isAmbiguous: false,
        };
      }
      // Ambiguous: cannot determine whether DD/MM or MM/DD without silent guessing!
      return {
        date: null,
        format: `Ambiguous (DD${sep}MM vs MM${sep}DD)`,
        isAmbiguous: true,
      };
    }
    return { date: null, format: 'Invalid Numeric Date', isAmbiguous: false };
  }

  // 6. Year-Month ("2024-03") or Month Year ("Mar 2023")
  const ym = s.match(/^(\d{4})[-/](\d{1,2})$/);
  if (ym) {
    const year = Number(ym[1]);
    const month = Number(ym[2]) - 1;
    if (isValidCalendarYmd(year, month, 1)) {
      return {
        date: new Date(Date.UTC(year, month, 1)),
        format: 'YYYY-MM',
        isAmbiguous: false,
      };
    }
    return { date: null, format: 'Invalid Year-Month', isAmbiguous: false };
  }

  const mmmYyyy = s.match(/^([A-Za-z]{3,9})[-\s]+(\d{4})$/);
  if (mmmYyyy) {
    const month = MONTH_MAP[mmmYyyy[1].toLowerCase()];
    const year = Number(mmmYyyy[2]);
    if (month !== undefined && isValidCalendarYmd(year, month, 1)) {
      return {
        date: new Date(Date.UTC(year, month, 1)),
        format: 'MMM YYYY',
        isAmbiguous: false,
      };
    }
  }

  return { date: null, format: 'Non-Date', isAmbiguous: false };
}

export function inferColumnSlashOrder(
  values: unknown[]
): 'DMY' | 'MDY' | 'CONFLICT' | 'AMBIGUOUS' | undefined {
  let sawDmyOnly = false;
  let sawMdyOnly = false;
  let sawNumericSlash = false;

  for (const val of values) {
    if (typeof val !== 'string') continue;
    const s = val.trim();
    const m = s.match(
      /^(\d{1,2})([-/])(\d{1,2})\2(\d{2}|\d{4})(?:\s+\d{1,2}:\d{2}(?::\d{2})?(?:\s*[AP]M)?)?$/i
    );
    if (!m) continue;
    sawNumericSlash = true;
    const a = Number(m[1]);
    const b = Number(m[3]);
    if (a > 12 && b >= 1 && b <= 12) sawDmyOnly = true;
    if (b > 12 && a >= 1 && a <= 12) sawMdyOnly = true;
  }

  if (!sawNumericSlash) return undefined;
  if (sawDmyOnly && sawMdyOnly) return 'CONFLICT';
  if (sawDmyOnly) return 'DMY';
  if (sawMdyOnly) return 'MDY';
  return 'AMBIGUOUS';
}

export function parseDateValue(
  val: unknown,
  options?: {
    allowExcelSerial?: boolean;
    preferredSlashOrder?: 'DMY' | 'MDY' | 'CONFLICT' | 'AMBIGUOUS';
  }
): Date | null {
  return parseDateWithMetadata(val, options).date;
}

export function isLikelyDateValue(
  val: unknown,
  options?: {
    allowExcelSerial?: boolean;
    preferredSlashOrder?: 'DMY' | 'MDY' | 'CONFLICT' | 'AMBIGUOUS';
  }
): boolean {
  const res = parseDateWithMetadata(val, options);
  return res.date !== null || res.isAmbiguous;
}

function quantile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  if (sorted.length === 1) return sorted[0];
  const pos = (sorted.length - 1) * p;
  const base = Math.floor(pos);
  const rest = pos - base;
  if (sorted[base + 1] !== undefined) {
    return sorted[base] + rest * (sorted[base + 1] - sorted[base]);
  }
  return sorted[base];
}

function computeNumericSummary(values: number[]): NumericSummary {
  const sorted = [...values].sort((a, b) => a - b);
  const n = sorted.length;
  const min = sorted[0];
  const max = sorted[n - 1];
  const sum = sorted.reduce((acc, v) => acc + v, 0);
  const mean = sum / n;
  const median = quantile(sorted, 0.5);
  const q1 = quantile(sorted, 0.25);
  const q3 = quantile(sorted, 0.75);
  const iqr = q3 - q1;

  const variance =
    n > 1
      ? sorted.reduce((acc, v) => acc + (v - mean) ** 2, 0) / (n - 1)
      : 0;
  const stdDev = Math.sqrt(variance);

  const lowerFence = q1 - 1.5 * iqr;
  const upperFence = q3 + 1.5 * iqr;
  const outlierCount =
    iqr === 0
      ? 0
      : sorted.filter((v) => v < lowerFence || v > upperFence).length;
  const outlierPercent = Number(((outlierCount / n) * 100).toFixed(2));

  const zScoreOutlierCount =
    stdDev === 0
      ? 0
      : sorted.filter((v) => Math.abs((v - mean) / stdDev) > 3).length;
  const zScoreOutlierPercent = Number(((zScoreOutlierCount / n) * 100).toFixed(2));

  const binCount = Math.min(8, Math.max(1, new Set(sorted).size));
  const histogram: Array<{ bin: string; count: number }> = [];
  if (min === max || binCount === 1) {
    histogram.push({ bin: formatCompactNumber(min), count: n });
  } else {
    const width = (max - min) / binCount;
    const counts = new Array(binCount).fill(0);
    for (const v of sorted) {
      let idx = Math.floor((v - min) / width);
      if (idx >= binCount) idx = binCount - 1;
      if (idx < 0) idx = 0;
      counts[idx]++;
    }
    for (let i = 0; i < binCount; i++) {
      const start = min + i * width;
      const end = min + (i + 1) * width;
      histogram.push({
        bin: `${formatCompactNumber(start)}–${formatCompactNumber(end)}`,
        count: counts[i],
      });
    }
  }

  return {
    mean: roundStat(mean),
    median: roundStat(median),
    min: roundStat(min),
    max: roundStat(max),
    stdDev: roundStat(stdDev),
    q1: roundStat(q1),
    q3: roundStat(q3),
    iqr: roundStat(iqr),
    outlierCount,
    outlierPercent,
    zScoreOutlierCount,
    zScoreOutlierPercent,
    lowerFence: roundStat(lowerFence),
    upperFence: roundStat(upperFence),
    histogram,
  };
}

function roundStat(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Number(n.toFixed(4));
}

function formatCompactNumber(n: number): string {
  if (Math.abs(n) >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (Math.abs(n) >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  if (Number.isInteger(n)) return String(n);
  return n.toFixed(1);
}

function computeCategoricalSummary(rawStrings: string[]): CategoricalSummary {
  const freqMap = new Map<string, number>();
  const lowerCaseGroups = new Map<string, Set<string>>();
  let whitespaceIssueCount = 0;

  for (const s of rawStrings) {
    if (s !== s.trim()) {
      whitespaceIssueCount++;
    }
    freqMap.set(s, (freqMap.get(s) ?? 0) + 1);
    const normalized = s.trim().toLowerCase();
    if (!lowerCaseGroups.has(normalized)) {
      lowerCaseGroups.set(normalized, new Set());
    }
    lowerCaseGroups.get(normalized)!.add(s);
  }

  let inconsistentCaseCount = 0;
  for (const variants of lowerCaseGroups.values()) {
    if (variants.size > 1) {
      inconsistentCaseCount++;
    }
  }

  const total = rawStrings.length || 1;
  const topValues = [...freqMap.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([value, count]) => ({
      value,
      count,
      percent: Number(((count / total) * 100).toFixed(2)),
    }));

  return {
    uniqueCount: freqMap.size,
    topValues,
    inconsistentCaseCount,
    whitespaceIssueCount,
  };
}

function looksLikeDateColumnName(colName: string): boolean {
  const words = normalizeHeaderWords(colName);
  return /\b(date|joining|join date|date of join|hire date|hired on|start date|employment date|onboard|dob|birth date|timestamp|created at|updated at)\b/.test(
    words
  );
}

export function looksLikeJoiningDateColumn(colName: string): boolean {
  const words = normalizeHeaderWords(colName);
  return /\b(date of join|joining date|join date|hire date|hired on|employment date|start date|onboarding date|date joined)\b|joining/.test(
    words
  );
}

export function looksLikeIdentifierName(colName: string): boolean {
  const words = normalizeHeaderWords(colName);
  return (
    words === 'id' ||
    /\b(id|uuid|guid|emp no|employee no|employee code|emp code|staff id|account number|order number|invoice no|record no|row num|serial|ssn|email|phone|mobile)\b/.test(
      words
    ) ||
    words.endsWith(' id')
  );
}

export function looksLikePersonNameColumn(colName: string): boolean {
  const words = normalizeHeaderWords(colName);
  return (
    words === 'name' ||
    /\b(full name|fullname|employee name|emp name|staff name|customer name|client name|first name|last name|user name|username|contact name|manager name)\b/.test(
      words
    )
  );
}

export function looksLikeCurrencyColumnName(colName: string): boolean {
  const words = normalizeHeaderWords(colName);
  return /\b(salary|annual salary|base salary|monthly salary|compensation|wage|pay|bonus|income|revenue|sales|price|cost|amount|budget|spend|profit|fee|ctc|tuition)\b/.test(
    words
  );
}

export function looksLikeTargetName(colName: string): boolean {
  const words = normalizeHeaderWords(colName);
  return /\b(churn|attrition|target|label|outcome|status|class|default|fraud|converted|survived|approved|risk|salary|annual salary|compensation|price|revenue|sales|profit|amount|spend|score|rating|demand|quantity)\b/.test(
    words
  );
}

export function looksLikeSensitiveAttributeName(colName: string): boolean {
  const words = normalizeHeaderWords(colName);
  return /\b(age|gender|sex|race|ethnicity|religion|marital|marital status|nationality|disability)\b/.test(
    words
  );
}

function isMonotonicSequence(nums: number[]): boolean {
  if (nums.length < 5) return false;
  let increasing = true;
  for (let i = 1; i < nums.length; i++) {
    if (nums[i] <= nums[i - 1]) {
      increasing = false;
      break;
    }
  }
  return increasing;
}

function profileSingleColumn(params: {
  header: string;
  rawValues: unknown[];
  totalRows: number;
  derivedMeta?: {
    sourceColumn: string;
    referenceDate: string;
  };
}): ColumnProfile {
  const { header, rawValues, totalRows, derivedMeta } = params;

  const nonMissingRaw = rawValues.filter((v) => !isMissingValue(v));
  const missingCount = totalRows - nonMissingRaw.length;
  const missingPercent =
    totalRows > 0 ? Number(((missingCount / totalRows) * 100).toFixed(2)) : 0;

  const stringValues = nonMissingRaw.map((v) =>
    v instanceof Date ? v.toISOString().slice(0, 10) : String(v)
  );
  const uniqueSet = new Set(stringValues.map((s) => s.trim()));
  const uniqueCount = uniqueSet.size;
  const nonMissingCount = nonMissingRaw.length;
  const cardinalityRatio =
    nonMissingCount > 0 ? Number((uniqueCount / nonMissingCount).toFixed(4)) : 0;

  const allowExcelSerial = looksLikeDateColumnName(header);
  const slashOrder = inferColumnSlashOrder(nonMissingRaw);

  const parsedNums: number[] = [];
  const convertedFormattedExamples: string[] = [];
  const nonNumericStrings: string[] = [];
  const detectedCurrencySymbols = new Set<string>();
  let formattedNumStrings = 0;
  let datePatternMatches = 0;
  let parsedDateCount = 0;
  let ambiguousDateCount = 0;
  const ambiguousDateExamples: string[] = [];
  const failedDateExamples: string[] = [];
  const detectedDateFormats = new Set<string>();
  const originalDateSamples: string[] = [];
  const normalizedDateSamples: string[] = [];
  const seenOrigFormatsForSample = new Set<string>();
  let boolMatches = 0;

  for (const v of nonMissingRaw) {
    if (typeof v === 'string') {
      for (const sym of extractCurrencySymbols(v)) {
        detectedCurrencySymbols.add(sym);
      }
    }
    const n = parseNumericValue(v);
    if (n !== null) {
      parsedNums.push(n);
      if (isFormattedNumericString(v)) {
        formattedNumStrings++;
        const sv = String(v).trim();
        if (
          convertedFormattedExamples.length < 4 &&
          !convertedFormattedExamples.includes(sv)
        ) {
          convertedFormattedExamples.push(sv);
        }
      }
    } else {
      nonNumericStrings.push(String(v));
    }

    const dInfo = parseDateWithMetadata(v, {
      allowExcelSerial,
      preferredSlashOrder: slashOrder,
    });
    if (dInfo.date !== null) {
      datePatternMatches++;
      parsedDateCount++;
      detectedDateFormats.add(dInfo.format);
      const rawText = v instanceof Date ? v.toISOString().slice(0, 10) : String(v).trim();
      const isoNorm = dInfo.date.toISOString().slice(0, 10);
      if (!seenOrigFormatsForSample.has(dInfo.format) && originalDateSamples.length < 4) {
        seenOrigFormatsForSample.add(dInfo.format);
        originalDateSamples.push(`${dInfo.format} (${rawText})`);
      }
      if (normalizedDateSamples.length < 4 && !normalizedDateSamples.includes(isoNorm)) {
        normalizedDateSamples.push(isoNorm);
      }
    } else if (dInfo.isAmbiguous) {
      datePatternMatches++;
      ambiguousDateCount++;
      detectedDateFormats.add(dInfo.format);
      if (ambiguousDateExamples.length < 4) {
        ambiguousDateExamples.push(String(v));
      }
    } else {
      if (failedDateExamples.length < 4) {
        failedDateExamples.push(String(v));
      }
    }

    const lower = String(v).trim().toLowerCase();
    if (typeof v === 'boolean' || BOOLEAN_TRUE.has(lower) || BOOLEAN_FALSE.has(lower)) {
      boolMatches++;
    }
  }

  const numericRatio = nonMissingCount > 0 ? parsedNums.length / nonMissingCount : 0;
  const dateRatio = nonMissingCount > 0 ? datePatternMatches / nonMissingCount : 0;
  const boolRatio = nonMissingCount > 0 ? boolMatches / nonMissingCount : 0;

  const hasCurrencySignals =
    detectedCurrencySymbols.size > 0 ||
    (formattedNumStrings > 0 && looksLikeCurrencyColumnName(header));

  const isConstant = nonMissingCount > 0 && uniqueCount <= 1;
  const isNameCol = looksLikePersonNameColumn(header);

  let inferredType: ColumnSemanticType = 'categorical';
  let inconsistentTypeCount = 0;
  let unusableCount = 0;
  let inconsistentValueExamples: string[] = [];
  let isUniqueName = false;
  let isJoiningDate = false;
  let conversionReport: CurrencyConversionReport | undefined;
  let dateParseReport: DateParseReport | undefined;

  if (nonMissingCount === 0) {
    inferredType = 'empty';
  } else if (isConstant && parsedNums.length === 0 && datePatternMatches === 0) {
    inferredType = 'constant';
  } else if (dateRatio >= 0.7) {
    inferredType = 'datetime';
    const hardFailedDates = nonMissingCount - datePatternMatches;
    unusableCount = hardFailedDates + ambiguousDateCount;
    inconsistentTypeCount = unusableCount;
    inconsistentValueExamples = [...failedDateExamples, ...ambiguousDateExamples].slice(0, 4);
    isJoiningDate = looksLikeJoiningDateColumn(header);
    dateParseReport = {
      detectedFormats: [...detectedDateFormats],
      originalSamples: originalDateSamples,
      normalizedFormat: parsedDateCount > 0 ? 'YYYY-MM-DD' : 'N/A',
      normalizedSamples: normalizedDateSamples,
      parsedCount: parsedDateCount,
      failedCount: hardFailedDates,
      failedExamples: failedDateExamples.slice(0, 4),
      ambiguousCount: ambiguousDateCount,
      ambiguousExamples: ambiguousDateExamples.slice(0, 4),
      hasAmbiguousFormats: ambiguousDateCount > 0 || slashOrder === 'CONFLICT',
    };
  } else if (
    boolRatio >= 0.95 &&
    uniqueCount <= 2 &&
    !looksLikeIdentifierName(header) &&
    !isNameCol
  ) {
    inferredType = 'boolean';
    inconsistentTypeCount = nonMissingCount - boolMatches;
  } else if (
    numericRatio >= 0.65 ||
    (hasCurrencySignals && parsedNums.length >= Math.max(2, Math.floor(nonMissingCount * 0.5)))
  ) {
    const allIntegers = parsedNums.every((n) => Number.isInteger(n));
    const isUniqueSequence =
      nonMissingCount >= 10 &&
      allIntegers &&
      !hasCurrencySignals &&
      !looksLikeCurrencyColumnName(header) &&
      ((looksLikeIdentifierName(header) && cardinalityRatio >= 0.9) ||
        (cardinalityRatio >= 0.98 && isMonotonicSequence(parsedNums)));

    if (isUniqueSequence) {
      inferredType = 'identifier';
    } else {
      inferredType = 'numeric';
    }

    unusableCount = nonNumericStrings.length;
    inconsistentTypeCount = nonNumericStrings.length;
    inconsistentValueExamples = nonNumericStrings.slice(0, 4);

    if (
      inferredType === 'numeric' &&
      (hasCurrencySignals || formattedNumStrings > 0 || unusableCount > 0)
    ) {
      conversionReport = {
        hasCurrencyFormatting: detectedCurrencySymbols.size > 0 || formattedNumStrings > 0,
        detectedSymbols: [...detectedCurrencySymbols],
        rawNonMissingCount: nonMissingCount,
        convertedCount: parsedNums.length,
        convertedExamples: convertedFormattedExamples,
        failedCount: unusableCount,
        failedExamples: nonNumericStrings.slice(0, 5),
      };
    }
  } else if (isConstant) {
    inferredType = 'constant';
  } else {
    const avgLength =
      stringValues.reduce((acc, s) => acc + s.length, 0) / nonMissingCount;
    const isUniquePersonName =
      nonMissingCount >= 5 &&
      ((isNameCol && cardinalityRatio >= 0.65) ||
        (cardinalityRatio >= 0.95 &&
          avgLength >= 6 &&
          avgLength <= 32 &&
          stringValues.every((s) => /^[A-Za-z.'\-\s]+$/.test(s.trim()) && s.trim().includes(' '))));

    const isIdByNameAndUniqueness =
      nonMissingCount >= 5 &&
      cardinalityRatio >= 0.85 &&
      (looksLikeIdentifierName(header) ||
        (cardinalityRatio === 1 && avgLength <= 36 && !stringValues.some((s) => s.includes(' '))));

    if (isUniquePersonName) {
      inferredType = 'identifier';
      isUniqueName = true;
    } else if (isIdByNameAndUniqueness) {
      inferredType = 'identifier';
    } else if (avgLength > 45 || (cardinalityRatio > 0.7 && avgLength > 25)) {
      inferredType = 'text';
    } else {
      inferredType = 'categorical';
    }
  }

  const isIdentifier = inferredType === 'identifier';
  const isHighCardinality =
    inferredType === 'categorical' &&
    nonMissingCount >= 15 &&
    (uniqueCount > 25 || cardinalityRatio > 0.5);

  const numericSummary =
    inferredType === 'numeric' && parsedNums.length > 0
      ? computeNumericSummary(parsedNums)
      : undefined;

  const categoricalSummary =
    inferredType === 'categorical' || inferredType === 'boolean'
      ? computeCategoricalSummary(stringValues)
      : undefined;

  const sampleValues = [...uniqueSet].slice(0, 4);

  return {
    name: header,
    inferredType,
    nonMissingCount,
    missingCount,
    missingPercent,
    unusableCount,
    uniqueCount,
    cardinalityRatio,
    isConstant,
    isIdentifier,
    isUniqueName,
    isJoiningDate,
    isDerivedFeature: Boolean(derivedMeta),
    derivedFromColumn: derivedMeta?.sourceColumn,
    referenceDate: derivedMeta?.referenceDate,
    isHighCardinality,
    inconsistentTypeCount,
    inconsistentValueExamples,
    sampleValues,
    conversionReport,
    dateParseReport,
    numericSummary,
    categoricalSummary,
  };
}

export function profileDataset(params: {
  rows: Array<Record<string, unknown>>;
  headers: string[];
  fileName: string;
  fileSizeBytes: number;
  fileType: 'csv' | 'xlsx' | 'xls';
  sheetName?: string;
  availableSheets?: string[];
  referenceDate?: string;
}): DatasetProfile {
  const {
    rows,
    headers,
    fileName,
    fileSizeBytes,
    fileType,
    sheetName,
    availableSheets,
    referenceDate,
  } = params;

  const resolvedReferenceDate =
    referenceDate && /^\d{4}-\d{2}-\d{2}$/.test(referenceDate)
      ? referenceDate
      : new Date().toISOString().slice(0, 10);
  const referenceTimestampMs = Date.parse(`${resolvedReferenceDate}T00:00:00Z`);

  const originalRows = rows;
  const originalColumnCount = headers.length;

  const baseColumns: ColumnProfile[] = headers.map((header) =>
    profileSingleColumn({
      header,
      rawValues: originalRows.map((r) => r[header]),
      totalRows: originalRows.length,
    })
  );

  const derivedFeatures: DerivedFeatureInfo[] = [];
  const enrichedHeaders = [...headers];
  let enrichedRows = originalRows.map((r) => ({ ...r }));
  const allColumns = [...baseColumns];

  const joiningDateCol = baseColumns.find(
    (c) => c.inferredType === 'datetime' && c.isJoiningDate
  );

  let tenureReferenceDate: string | undefined;

  if (joiningDateCol && !headers.includes('employee_tenure_years')) {
    tenureReferenceDate = resolvedReferenceDate;
    let computedCount = 0;
    let failedCount = 0;
    const msPerYear = 365.25 * 24 * 60 * 60 * 1000;
    const slashOrder = inferColumnSlashOrder(
      originalRows.map((r) => r[joiningDateCol.name])
    );

    enrichedRows = enrichedRows.map((row) => {
      const rawDate = row[joiningDateCol.name];
      if (isMissingValue(rawDate)) {
        return { ...row, employee_tenure_years: '' };
      }
      const parsedInfo = parseDateWithMetadata(rawDate, {
        allowExcelSerial: true,
        preferredSlashOrder: slashOrder,
      });
      if (!parsedInfo.date) {
        failedCount++;
        return { ...row, employee_tenure_years: '' };
      }
      const years = Math.max(
        0,
        (referenceTimestampMs - parsedInfo.date.getTime()) / msPerYear
      );
      computedCount++;
      return {
        ...row,
        employee_tenure_years: Number(years.toFixed(2)),
      };
    });

    if (computedCount > 0) {
      enrichedHeaders.push('employee_tenure_years');
      const tenureProfile = profileSingleColumn({
        header: 'employee_tenure_years',
        rawValues: enrichedRows.map((r) => r.employee_tenure_years),
        totalRows: enrichedRows.length,
        derivedMeta: {
          sourceColumn: joiningDateCol.name,
          referenceDate: resolvedReferenceDate,
        },
      });
      allColumns.push(tenureProfile);
      derivedFeatures.push({
        name: 'employee_tenure_years',
        sourceColumn: joiningDateCol.name,
        description: `Calculated from ${joiningDateCol.name} as completed years elapsed up to reference date ${resolvedReferenceDate}.`,
        referenceDate: resolvedReferenceDate,
        computedCount,
        failedCount,
      });
    } else {
      tenureReferenceDate = undefined;
    }
  }

  const totalRows = enrichedRows.length;
  const totalColumns = allColumns.length;

  const seenRowSignatures = new Set<string>();
  let duplicateRowCount = 0;
  for (const row of originalRows) {
    const sig = headers
      .map((h) => {
        const v = row[h];
        return isMissingValue(v) ? '__MISSING__' : String(v).trim();
      })
      .join('\u0001');
    if (seenRowSignatures.has(sig)) {
      duplicateRowCount++;
    } else {
      seenRowSignatures.add(sig);
    }
  }
  const duplicateRowPercent =
    totalRows > 0 ? Number(((duplicateRowCount / totalRows) * 100).toFixed(2)) : 0;

  const totalOriginalCells = totalRows * originalColumnCount;
  const totalMissingCells = baseColumns.reduce((sum, c) => sum + c.missingCount, 0);
  const failedConversionCellCount = baseColumns.reduce(
    (sum, c) => sum + c.unusableCount,
    0
  );

  const rawCompletenessPercent =
    totalOriginalCells > 0
      ? Number(
          (((totalOriginalCells - totalMissingCells) / totalOriginalCells) * 100).toFixed(2)
        )
      : 100;

  const usableCells = Math.max(
    0,
    totalOriginalCells - totalMissingCells - failedConversionCellCount
  );
  let completenessPercent =
    totalOriginalCells > 0
      ? Number(((usableCells / totalOriginalCells) * 100).toFixed(2))
      : 100;

  if ((totalMissingCells > 0 || failedConversionCellCount > 0) && completenessPercent >= 100) {
    completenessPercent = 99.99;
  }

  const numericColumns = allColumns
    .filter((c) => c.inferredType === 'numeric')
    .map((c) => c.name);
  const categoricalColumns = allColumns
    .filter((c) => c.inferredType === 'categorical' || c.inferredType === 'boolean')
    .map((c) => c.name);
  const datetimeColumns = allColumns
    .filter((c) => c.inferredType === 'datetime')
    .map((c) => c.name);
  const textColumns = allColumns
    .filter((c) => c.inferredType === 'text')
    .map((c) => c.name);
  const booleanColumns = allColumns
    .filter((c) => c.inferredType === 'boolean')
    .map((c) => c.name);
  const identifierColumns = allColumns
    .filter((c) => c.isIdentifier)
    .map((c) => c.name);
  const constantColumns = allColumns
    .filter((c) => c.isConstant || c.inferredType === 'empty')
    .map((c) => c.name);

  const hasInsufficientData = totalRows < 30 || originalColumnCount < 2;

  const qualityIssues = buildQualityIssues({
    totalRows,
    duplicateRowCount,
    duplicateRowPercent,
    failedConversionCellCount,
    columns: allColumns,
    hasInsufficientData,
  });

  const preprocessingSuggestions = buildPreprocessingSuggestions({
    columns: allColumns,
    duplicateRowCount,
    datetimeColumns,
  });

  const objectiveCandidates = identifyObjectiveCandidates({
    totalRows,
    columns: allColumns,
    numericColumns,
    categoricalColumns,
    datetimeColumns,
    textColumns,
    identifierColumns,
    constantColumns,
  });

  const previewRows = enrichedRows.slice(0, 10);
  const sampleForAi = enrichedRows.slice(0, 8).map((row) => {
    const clean: Record<string, unknown> = {};
    for (const h of enrichedHeaders.slice(0, 32)) {
      const val = row[h];
      if (typeof val === 'string' && val.length > 80) {
        clean[h] = `${val.slice(0, 80)}…`;
      } else {
        clean[h] = val;
      }
    }
    return clean;
  });

  return {
    fileName,
    fileSizeBytes,
    fileType,
    sheetName,
    availableSheets,
    totalRows,
    totalColumns,
    originalColumnCount,
    duplicateRowCount,
    duplicateRowPercent,
    completenessPercent,
    rawCompletenessPercent,
    failedConversionCellCount,
    numericColumns,
    categoricalColumns,
    datetimeColumns,
    textColumns,
    booleanColumns,
    identifierColumns,
    constantColumns,
    derivedFeatures,
    tenureReferenceDate,
    columns: allColumns,
    qualityIssues,
    preprocessingSuggestions,
    objectiveCandidates,
    previewRows,
    sampleForAi,
    hasInsufficientData,
    profiledAt: new Date().toISOString(),
  };
}

function buildQualityIssues(params: {
  totalRows: number;
  duplicateRowCount: number;
  duplicateRowPercent: number;
  failedConversionCellCount: number;
  columns: ColumnProfile[];
  hasInsufficientData: boolean;
}): QualityIssue[] {
  const issues: QualityIssue[] = [];
  const {
    totalRows,
    duplicateRowCount,
    duplicateRowPercent,
    failedConversionCellCount,
    columns,
    hasInsufficientData,
  } = params;

  if (hasInsufficientData) {
    issues.push({
      id: 'insufficient-data',
      category: 'insufficient_data',
      severity: 'high',
      title: 'Limited sample size for statistical modeling',
      affectedColumns: [],
      metricValue: `${totalRows} rows`,
      detail: `The dataset has ${totalRows} observations. Supervised ML models typically require at least 30–100+ rows to generalize reliably; exploratory statistics or simple models are safer.`,
    });
  }

  const ambiguousDateCols = columns.filter((c) => c.dateParseReport?.hasAmbiguousFormats);
  if (ambiguousDateCols.length > 0) {
    const totalAmb = ambiguousDateCols.reduce(
      (s, c) => s + (c.dateParseReport?.ambiguousCount ?? 0),
      0
    );
    issues.push({
      id: 'ambiguous-date-formats',
      category: 'ambiguous_date_format',
      severity: 'medium',
      title: 'Ambiguous slash/dash date ordering flagged (DD/MM vs. MM/DD)',
      affectedColumns: ambiguousDateCols.map((c) => c.name),
      metricValue: `${ambiguousDateCols.length} col(s) · ${totalAmb} date(s)`,
      detail: `Columns (${ambiguousDateCols
        .map(
          (c) =>
            `${c.name}: ${c.dateParseReport?.ambiguousCount} unverified dates [${c.dateParseReport?.ambiguousExamples.slice(0, 2).join(', ')}]`
        )
        .join('; ')}) cannot be distinguished between DD/MM and MM/DD without locale confirmation; not silently guessed.`,
    });
  }

  if (failedConversionCellCount > 0) {
    const failedCols = columns.filter((c) => c.unusableCount > 0);
    issues.push({
      id: 'conversion-failures',
      category: 'conversion_failures',
      severity: 'high',
      title: 'Unusable values from failed currency, numeric, or date conversions',
      affectedColumns: failedCols.map((c) => c.name),
      metricValue: `${failedConversionCellCount} failed cells`,
      detail: `Columns (${failedCols
        .map(
          (c) =>
            `${c.name}: ${c.unusableCount} unusable${
              c.conversionReport?.failedExamples.length
                ? ` [${c.conversionReport.failedExamples.slice(0, 2).join(', ')}]`
                : c.dateParseReport?.ambiguousExamples.length
                ? ` [${c.dateParseReport.ambiguousExamples.slice(0, 2).join(', ')}]`
                : ''
            }`
        )
        .join('; ')}) contain non-parseable or ambiguous tokens excluded from calculated statistics.`,
    });
  }

  const colsWithMissing = columns.filter((c) => c.missingCount > 0);
  if (colsWithMissing.length > 0) {
    const highMissing = colsWithMissing.filter((c) => c.missingPercent >= 20);
    const totalMissing = colsWithMissing.reduce((s, c) => s + c.missingCount, 0);
    issues.push({
      id: 'missing-values',
      category: 'missing_values',
      severity: highMissing.length > 0 ? 'high' : 'medium',
      title: 'Missing values detected across dataset columns',
      affectedColumns: colsWithMissing.map((c) => c.name),
      metricValue: `${colsWithMissing.length} col(s) · ${totalMissing} cells`,
      detail: `${colsWithMissing
        .slice(0, 4)
        .map((c) => `${c.name} (${c.missingPercent}%)`)
        .join(', ')}${colsWithMissing.length > 4 ? ' and more' : ''} contain missing values.`,
    });
  }

  if (duplicateRowCount > 0) {
    issues.push({
      id: 'duplicate-rows',
      category: 'duplicates',
      severity: duplicateRowPercent >= 5 ? 'high' : 'medium',
      title: 'Exact duplicate records present',
      affectedColumns: [],
      metricValue: `${duplicateRowCount} rows (${duplicateRowPercent}%)`,
      detail: `${duplicateRowCount} duplicate rows inflate sample weights and can cause train/test leakage if not removed before splitting.`,
    });
  }

  const outlierCols = columns.filter(
    (c) =>
      c.numericSummary &&
      (c.numericSummary.outlierCount > 0 || c.numericSummary.zScoreOutlierCount > 0)
  );
  if (outlierCols.length > 0) {
    const totalIqr = outlierCols.reduce(
      (s, c) => s + (c.numericSummary?.outlierCount ?? 0),
      0
    );
    const totalZ = outlierCols.reduce(
      (s, c) => s + (c.numericSummary?.zScoreOutlierCount ?? 0),
      0
    );
    issues.push({
      id: 'numeric-outliers',
      category: 'outliers',
      severity: outlierCols.some((c) => (c.numericSummary?.outlierPercent ?? 0) > 10)
        ? 'high'
        : 'medium',
      title: 'Outliers detected via IQR (1.5×) and Z-score (|z| > 3) rules',
      affectedColumns: outlierCols.map((c) => c.name),
      metricValue: `IQR: ${totalIqr} · Z-score: ${totalZ}`,
      detail: `Per-column extreme counts — ${outlierCols
        .slice(0, 4)
        .map(
          (c) =>
            `${c.name} (IQR ${c.numericSummary?.outlierCount}, Z ${c.numericSummary?.zScoreOutlierCount})`
        )
        .join(', ')}. IQR resists skewness while Z-score assumes approximate normality.`,
    });
  }

  const inconsistentCatCols = columns.filter(
    (c) =>
      c.categoricalSummary &&
      (c.categoricalSummary.inconsistentCaseCount > 0 ||
        c.categoricalSummary.whitespaceIssueCount > 0)
  );
  if (inconsistentCatCols.length > 0) {
    issues.push({
      id: 'inconsistent-categories',
      category: 'inconsistent_categories',
      severity: 'medium',
      title: 'Inconsistent category casing or trailing whitespace',
      affectedColumns: inconsistentCatCols.map((c) => c.name),
      metricValue: `${inconsistentCatCols.length} col(s)`,
      detail: `Columns (${inconsistentCatCols.map((c) => c.name).join(', ')}) contain values that differ only by capitalization or extra whitespace, splitting identical categories.`,
    });
  }

  const currencyFormattedCols = columns.filter(
    (c) => c.conversionReport?.hasCurrencyFormatting
  );
  if (currencyFormattedCols.length > 0) {
    issues.push({
      id: 'currency-normalization',
      category: 'incorrect_types',
      severity: 'medium',
      title: 'Currency-formatted text converted to numeric for analysis',
      affectedColumns: currencyFormattedCols.map((c) => c.name),
      metricValue: `${currencyFormattedCols.length} col(s)`,
      detail: `Columns (${currencyFormattedCols
        .map(
          (c) =>
            `${c.name}: ${c.conversionReport?.convertedCount}/${c.conversionReport?.rawNonMissingCount} parsed (${c.conversionReport?.detectedSymbols.join('/') || 'formatted'})`
        )
        .join(', ')}) required currency/comma stripping prior to computing statistics.`,
    });
  }

  const highCardCols = columns.filter((c) => c.isHighCardinality);
  if (highCardCols.length > 0) {
    issues.push({
      id: 'high-cardinality',
      category: 'high_cardinality',
      severity: 'medium',
      title: 'High-cardinality categorical features',
      affectedColumns: highCardCols.map((c) => c.name),
      metricValue: `${highCardCols.length} col(s)`,
      detail: `Columns (${highCardCols
        .map((c) => `${c.name}: ${c.uniqueCount} unique`)
        .join(', ')}) will explode feature dimensionality if one-hot encoded directly.`,
    });
  }

  const idCols = columns.filter((c) => c.isIdentifier);
  if (idCols.length > 0) {
    const nameCols = idCols.filter((c) => c.isUniqueName).map((c) => c.name);
    issues.push({
      id: 'identifier-columns',
      category: 'identifier_columns',
      severity: 'low',
      title: 'Identifiers and unique person/entity names must be excluded as predictors',
      affectedColumns: idCols.map((c) => c.name),
      metricValue: `${idCols.length} col(s)`,
      detail: `Columns (${idCols.map((c) => c.name).join(', ')}) serve as unique record keys${
        nameCols.length > 0 ? ` or person/entity names (${nameCols.join(', ')})` : ''
      } and carry memorization/overfitting risk if used as ML predictors.`,
    });
  }

  const constantCols = columns.filter(
    (c) => c.isConstant || c.inferredType === 'empty'
  );
  if (constantCols.length > 0) {
    issues.push({
      id: 'constant-columns',
      category: 'constant_columns',
      severity: 'medium',
      title: 'Zero-variance or completely empty columns',
      affectedColumns: constantCols.map((c) => c.name),
      metricValue: `${constantCols.length} col(s)`,
      detail: `Columns (${constantCols.map((c) => c.name).join(', ')}) contain only a single unique value or all nulls and add zero predictive information.`,
    });
  }

  const leakageSuspects = columns.filter((c) => {
    const lower = normalizeHeaderWords(c.name);
    return (
      !c.isIdentifier &&
      (lower.includes('churn date') ||
        lower.includes('cancel date') ||
        lower.includes('exit date') ||
        lower.includes('termination date') ||
        lower.includes('cancellation reason') ||
        lower.includes('refund') ||
        lower.startsWith('post ') ||
        lower.includes('actual outcome'))
    );
  });
  if (leakageSuspects.length > 0) {
    issues.push({
      id: 'potential-leakage',
      category: 'potential_leakage',
      severity: 'high',
      title: 'Potential target leakage columns detected',
      affectedColumns: leakageSuspects.map((c) => c.name),
      metricValue: `${leakageSuspects.length} col(s)`,
      detail: `Columns (${leakageSuspects.map((c) => c.name).join(', ')}) appear to capture post-event outcomes unavailable at prediction time.`,
    });
  }

  const sensitiveCols = columns.filter((c) => looksLikeSensitiveAttributeName(c.name));
  if (sensitiveCols.length > 0) {
    issues.push({
      id: 'sensitive-attributes',
      category: 'sensitive_attributes',
      severity: 'medium',
      title: 'Sensitive demographic attributes require fairness guardrails',
      affectedColumns: sensitiveCols.map((c) => c.name),
      metricValue: `${sensitiveCols.length} col(s)`,
      detail: `Columns (${sensitiveCols.map((c) => c.name).join(', ')}) represent demographic attributes. Exclude or audit for bias—for compensation/HR decisions, prioritize role, experience/tenure, skills, and equity rather than age or demographic traits.`,
    });
  }

  return issues;
}

function buildPreprocessingSuggestions(params: {
  columns: ColumnProfile[];
  duplicateRowCount: number;
  datetimeColumns: string[];
}): PreprocessingSuggestion[] {
  const { columns, duplicateRowCount, datetimeColumns } = params;
  const suggestions: PreprocessingSuggestion[] = [];

  if (duplicateRowCount > 0) {
    suggestions.push({
      id: 'prep-dedup',
      technique: 'Deduplication & Record Integrity Check',
      priority: 'high',
      affectedColumns: [],
      action: `Drop ${duplicateRowCount} exact duplicate row(s) prior to splitting training and validation sets.`,
      rationale:
        'Duplicate records bias summary statistics, overweight repeated observations, and leak identical rows across train/validation splits.',
    });
  }

  const mixedOrInconsistent = columns.filter(
    (c) =>
      c.inconsistentTypeCount > 0 ||
      c.unusableCount > 0 ||
      (c.categoricalSummary &&
        (c.categoricalSummary.inconsistentCaseCount > 0 ||
          c.categoricalSummary.whitespaceIssueCount > 0))
  );
  if (mixedOrInconsistent.length > 0) {
    suggestions.push({
      id: 'prep-cleaning',
      technique: 'Currency Normalization, Date Verification & String Standardization',
      priority: 'high',
      affectedColumns: mixedOrInconsistent.map((c) => c.name),
      action:
        'Strip currency symbols/codes and commas, convert accounting negatives, resolve or confirm ambiguous/unparseable dates, normalize casing, and trim whitespace.',
      rationale:
        'Dirty formatted strings or ambiguous date locales corrupt numeric/temporal parsing and depress true completeness.',
    });
  }

  const missingNumeric = columns.filter(
    (c) => c.inferredType === 'numeric' && (c.missingCount > 0 || c.unusableCount > 0)
  );
  const missingCat = columns.filter(
    (c) =>
      (c.inferredType === 'categorical' || c.inferredType === 'boolean') &&
      c.missingCount > 0
  );
  const dropMissing = columns.filter((c) => c.missingPercent >= 60);

  if (dropMissing.length > 0) {
    suggestions.push({
      id: 'prep-drop-sparse',
      technique: 'Feature Selection (Drop High-Missing Columns)',
      priority: 'high',
      affectedColumns: dropMissing.map((c) => c.name),
      action: `Drop or separately audit columns with >=60% missing values (${dropMissing.map((c) => c.name).join(', ')}).`,
      rationale:
        'Heavy imputation on sparsely populated columns introduces artificial variance and distorts model feature importance.',
    });
  }

  if (missingNumeric.length > 0) {
    suggestions.push({
      id: 'prep-impute-num',
      technique: 'Numeric Imputation (Median / Iterative KNN)',
      priority: 'high',
      affectedColumns: missingNumeric.map((c) => c.name),
      action:
        'Impute missing or failed-parse numeric values via group/global median (resistant to outliers) or KNN imputation paired with a binary missing-indicator column.',
      rationale:
        'Standard estimators reject NaNs; median imputation avoids distortion from skewed tails.',
    });
  }

  if (missingCat.length > 0) {
    suggestions.push({
      id: 'prep-impute-cat',
      technique: 'Categorical Imputation (Explicit Unknown / Mode)',
      priority: 'medium',
      affectedColumns: missingCat.map((c) => c.name),
      action:
        'Fill missing categories with an explicit "Unknown" token (when missingness >=2%) or the column mode.',
      rationale:
        'Preserving an explicit missing level avoids inflating the dominant category.',
    });
  }

  const catToEncode = columns.filter(
    (c) => c.inferredType === 'categorical' || c.inferredType === 'boolean'
  );
  if (catToEncode.length > 0) {
    const lowCard = catToEncode.filter((c) => !c.isHighCardinality).map((c) => c.name);
    const highCard = catToEncode.filter((c) => c.isHighCardinality).map((c) => c.name);
    suggestions.push({
      id: 'prep-encoding',
      technique: 'Categorical Variable Encoding (One-Hot / Frequency / Target)',
      priority: 'medium',
      affectedColumns: catToEncode.map((c) => c.name),
      action: `${lowCard.length > 0 ? `Use One-Hot or binary encoding on low-cardinality columns (${lowCard.slice(0, 4).join(', ')}). ` : ''}${highCard.length > 0 ? `Use out-of-fold target encoding or frequency encoding for high-cardinality columns (${highCard.join(', ')}), or K-Prototypes for mixed clustering.` : ''}`,
      rationale:
        'ML estimators require numeric representations; choosing encoding by cardinality avoids sparse explosion and preserves distance validity.',
    });
  }

  const numericCols = columns.filter((c) => c.inferredType === 'numeric');
  const outlierCols = numericCols.filter(
    (c) =>
      c.numericSummary &&
      (c.numericSummary.outlierCount > 0 || c.numericSummary.zScoreOutlierCount > 0)
  );
  if (outlierCols.length > 0) {
    suggestions.push({
      id: 'prep-outliers',
      technique: 'Outlier Treatment (Winsorization / Log1p / Robust Handling)',
      priority: 'medium',
      affectedColumns: outlierCols.map((c) => c.name),
      action:
        'Review IQR and Z-score extreme rows for data entry errors vs. valid heavy tails; apply 1st/99th percentile capping or log1p transforms before linear or centroid-based algorithms.',
      rationale:
        'Extreme values disproportionately pull linear coefficients, K-Means centroids, and Z-score standard scalers.',
    });
  }

  if (numericCols.length >= 2) {
    suggestions.push({
      id: 'prep-scaling',
      technique: 'Feature Scaling (RobustScaler / StandardScaler)',
      priority: outlierCols.length > 0 ? 'high' : 'medium',
      affectedColumns: numericCols.map((c) => c.name),
      action:
        outlierCols.length > 0
          ? 'Apply RobustScaler (median/IQR) or StandardScaler after outlier capping for distance-based methods (K-Means, KNN, DBSCAN, SVM, PCA, GMM).'
          : 'Apply StandardScaler or MinMaxScaler prior to distance-based, regularized linear, or dimensionality-reduction algorithms.',
      rationale:
        'Features with large magnitudes (e.g., currency salaries vs. tenure years) dominate Euclidean distance metrics unless normalized.',
    });
  }

  if (datetimeColumns.length > 0) {
    suggestions.push({
      id: 'prep-datetime',
      technique: 'Temporal & Tenure Feature Engineering',
      priority: 'medium',
      affectedColumns: datetimeColumns,
      action:
        'Extract calendar components (year, quarter, month) or elapsed duration features (such as derived employee_tenure_years anchored to an explicit reference date) rather than treating raw date strings as categories.',
      rationale:
        'Raw date strings cannot be modeled directly without losing chronological order and elapsed time relationships.',
    });
  }

  const dropFeatures = columns.filter(
    (c) => c.isIdentifier || c.isConstant || c.inferredType === 'empty'
  );
  if (dropFeatures.length > 0) {
    suggestions.push({
      id: 'prep-feature-selection',
      technique: 'Irrelevant Feature & Leakage Removal',
      priority: 'high',
      affectedColumns: dropFeatures.map((c) => c.name),
      action: `Exclude unique identifiers, person/entity names, and constant columns (${dropFeatures.map((c) => c.name).join(', ')}) from predictive/clustering feature matrices.`,
      rationale:
        'Identifiers and unique names cause memorization rather than generalizable learning.',
    });
  }

  return suggestions;
}

function identifyObjectiveCandidates(params: {
  totalRows: number;
  columns: ColumnProfile[];
  numericColumns: string[];
  categoricalColumns: string[];
  datetimeColumns: string[];
  textColumns: string[];
  identifierColumns: string[];
  constantColumns: string[];
}): ObjectiveCandidate[] {
  const {
    totalRows,
    columns,
    numericColumns,
    categoricalColumns,
    datetimeColumns,
    identifierColumns,
    constantColumns,
  } = params;

  const excluded = new Set([...identifierColumns, ...constantColumns]);
  const usableFeatures = columns
    .filter((c) => !excluded.has(c.name) && c.inferredType !== 'empty')
    .map((c) => c.name);

  const classificationTargets = columns
    .filter(
      (c) =>
        !excluded.has(c.name) &&
        (c.inferredType === 'boolean' ||
          (c.inferredType === 'categorical' &&
            c.uniqueCount >= 2 &&
            c.uniqueCount <= 15))
    )
    .sort((a, b) => Number(looksLikeTargetName(b.name)) - Number(looksLikeTargetName(a.name)))
    .map((c) => c.name);

  const regressionTargets = columns
    .filter(
      (c) =>
        !excluded.has(c.name) &&
        !c.isDerivedFeature &&
        c.inferredType === 'numeric' &&
        c.uniqueCount > 5
    )
    .sort((a, b) => Number(looksLikeTargetName(b.name)) - Number(looksLikeTargetName(a.name)))
    .map((c) => c.name);

  const candidates: ObjectiveCandidate[] = [];

  candidates.push({
    objective: 'Exploratory Data Analysis',
    suitability: totalRows < 30 ? 'Recommended' : 'Possible',
    reason:
      totalRows < 30
        ? `With ${totalRows} rows, descriptive EDA and visual profiling are safer and more reliable than complex predictive ML.`
        : 'Foundational descriptive profiling to inspect distributions, correlations, and subgroup differences without causal overclaiming.',
    candidateTargets: [],
    candidateFeatures: usableFeatures,
  });

  if (classificationTargets.length === 0) {
    candidates.push({
      objective: 'Classification',
      suitability: 'Unsuitable',
      reason:
        'No suitable categorical or binary target column (2–15 distinct classes) was detected in this dataset.',
      candidateTargets: [],
      candidateFeatures: usableFeatures,
    });
  } else if (totalRows < 25) {
    candidates.push({
      objective: 'Classification',
      suitability: 'Unsuitable',
      reason: `Dataset has only ${totalRows} observations, insufficient for reliable train/validation classification.`,
      candidateTargets: classificationTargets,
      candidateFeatures: usableFeatures,
    });
  } else {
    const hasExplicitTarget = classificationTargets.some((t) =>
      looksLikeTargetName(t)
    );
    candidates.push({
      objective: 'Classification',
      suitability: hasExplicitTarget ? 'Recommended' : 'Possible',
      reason: `Discrete target candidate(s) (${classificationTargets.slice(0, 3).join(', ')}) available across ${usableFeatures.length - 1} non-ID predictors.`,
      candidateTargets: classificationTargets,
      candidateFeatures: usableFeatures,
    });
  }

  if (regressionTargets.length === 0) {
    candidates.push({
      objective: 'Regression',
      suitability: 'Unsuitable',
      reason: 'No continuous numerical target column with sufficient variance was found.',
      candidateTargets: [],
      candidateFeatures: usableFeatures,
    });
  } else if (totalRows < 25 || usableFeatures.length < 2) {
    candidates.push({
      objective: 'Regression',
      suitability: 'Unsuitable',
      reason: `Insufficient observations (${totalRows} rows) or predictors (${usableFeatures.length}) for supervised regression.`,
      candidateTargets: regressionTargets,
      candidateFeatures: usableFeatures,
    });
  } else {
    const hasExplicitTarget = regressionTargets.some((t) => looksLikeTargetName(t));
    candidates.push({
      objective: 'Regression',
      suitability: hasExplicitTarget ? 'Recommended' : 'Possible',
      reason: `Continuous numerical candidate(s) (${regressionTargets.slice(0, 3).join(', ')}) enable supervised numeric prediction using cleaned predictors.`,
      candidateTargets: regressionTargets,
      candidateFeatures: usableFeatures,
    });
  }

  if (datetimeColumns.length === 0 || numericColumns.length === 0) {
    candidates.push({
      objective: 'Time-Series Forecasting',
      suitability: 'Unsuitable',
      reason:
        datetimeColumns.length === 0
          ? 'No date/time column was detected; sequential forecasting requires a temporal index.'
          : 'Requires at least one numerical metric alongside a date/time column.',
      candidateTargets: [],
      candidateFeatures: usableFeatures,
    });
  } else if (totalRows < 20) {
    candidates.push({
      objective: 'Time-Series Forecasting',
      suitability: 'Unsuitable',
      reason: `Only ${totalRows} rows found; reliable temporal trend and seasonality estimation requires longer historical series.`,
      candidateTargets: regressionTargets,
      candidateFeatures: [...datetimeColumns, ...usableFeatures],
    });
  } else {
    const onlyJoiningDates = columns
      .filter((c) => datetimeColumns.includes(c.name))
      .every((c) => c.isJoiningDate);
    candidates.push({
      objective: 'Time-Series Forecasting',
      suitability: onlyJoiningDates ? 'Possible' : 'Recommended',
      reason: onlyJoiningDates
        ? `Date column(s) (${datetimeColumns.join(', ')}) appear to track employee hire dates rather than periodic time-series intervals; better used to derive tenure unless forecasting cohort headcount.`
        : `Date column(s) (${datetimeColumns.join(', ')}) paired with numerical metrics (${numericColumns.slice(0, 3).join(', ')}) support temporal trend forecasting.`,
      candidateTargets: regressionTargets,
      candidateFeatures: usableFeatures,
    });
  }

  const hasCustomerOrEntitySignals = columns.some((c) =>
    /customer|client|user|member|buyer|segment|spend|rfm|purchase|tenure|employee|department|role/i.test(
      c.name
    )
  );
  const isMixedType = numericColumns.length >= 1 && categoricalColumns.length >= 1;
  if (numericColumns.length >= 2 && totalRows >= 20) {
    candidates.push({
      objective: 'Clustering',
      suitability: !classificationTargets.some((t) => looksLikeTargetName(t))
        ? 'Recommended'
        : 'Possible',
      reason: isMixedType
        ? `Mixed numeric (${numericColumns.length}) and categorical (${categoricalColumns.length}) features across ${totalRows} rows—favor mixed-data methods (e.g., K-Prototypes, Gower Hierarchical) or scaled numeric clustering; clustering describes segments and does not predict future events.`
        : `${numericColumns.length} numeric dimensions across ${totalRows} observations enable unsupervised descriptive grouping with proper feature scaling.`,
      candidateTargets: [],
      candidateFeatures: usableFeatures,
    });
    candidates.push({
      objective: 'Customer Segmentation',
      suitability: hasCustomerOrEntitySignals ? 'Recommended' : 'Possible',
      reason: hasCustomerOrEntitySignals
        ? 'Entity/behavioral attributes support descriptive cohort segmentation (using scaling and mixed-data encoding where appropriate).'
        : 'Possible if rows represent distinct customers, accounts, or behavioral entities.',
      candidateTargets: [],
      candidateFeatures: usableFeatures,
    });
  } else {
    candidates.push({
      objective: 'Clustering',
      suitability: 'Unsuitable',
      reason:
        'Requires at least 2 numerical features and >=20 observations to form meaningful clusters.',
      candidateTargets: [],
      candidateFeatures: usableFeatures,
    });
    candidates.push({
      objective: 'Customer Segmentation',
      suitability: 'Unsuitable',
      reason: 'Insufficient numeric/behavioral attributes or observations for segmentation.',
      candidateTargets: [],
      candidateFeatures: usableFeatures,
    });
  }

  if (numericColumns.length >= 1 && totalRows >= 25) {
    candidates.push({
      objective: 'Anomaly Detection',
      suitability: 'Possible',
      reason: `Can isolate unusual records across ${numericColumns.length} numeric feature(s) using Isolation Forest or density scoring.`,
      candidateTargets: [],
      candidateFeatures: usableFeatures,
    });
  } else {
    candidates.push({
      objective: 'Anomaly Detection',
      suitability: 'Unsuitable',
      reason: 'Needs numeric features and sufficient baseline rows (>=25).',
      candidateTargets: [],
      candidateFeatures: usableFeatures,
    });
  }

  if (
    categoricalColumns.length >= 1 &&
    (numericColumns.length >= 1 || categoricalColumns.length >= 2)
  ) {
    candidates.push({
      objective: 'Statistical Hypothesis Testing',
      suitability: 'Recommended',
      reason:
        'Combination of categorical grouping factors and numeric/categorical outcomes supports T-tests, ANOVA, Mann-Whitney U, and Chi-square tests.',
      candidateTargets: [...regressionTargets, ...classificationTargets].slice(0, 4),
      candidateFeatures: usableFeatures,
    });
  } else {
    candidates.push({
      objective: 'Statistical Hypothesis Testing',
      suitability: 'Possible',
      reason: 'Supports distributional normality, correlation, and single-sample statistical tests.',
      candidateTargets: [],
      candidateFeatures: usableFeatures,
    });
  }

  const hasBasketSignals =
    categoricalColumns.length >= 2 &&
    columns.some((c) => /item|product|sku|category|basket|order|cart/i.test(c.name));
  candidates.push({
    objective: 'Association Rule Mining',
    suitability: hasBasketSignals ? 'Possible' : 'Unsuitable',
    reason: hasBasketSignals
      ? 'Product/item and transaction grouping columns allow co-occurrence and market-basket rule discovery.'
      : 'Requires multi-item transaction/product basket structure rather than single-entity tabular metrics.',
    candidateTargets: [],
    candidateFeatures: categoricalColumns,
  });

  const hasRecSignals =
    identifierColumns.length >= 1 &&
    columns.some((c) => /item|product|movie|course|rating|click|view|purchase/i.test(c.name));
  candidates.push({
    objective: 'Recommendation Systems',
    suitability: hasRecSignals ? 'Possible' : 'Unsuitable',
    reason: hasRecSignals
      ? 'User/item identifiers and interaction signals could power collaborative or content-based filtering.'
      : 'Requires explicit user-item interaction logs or preference ratings.',
    candidateTargets: [],
    candidateFeatures: usableFeatures,
  });

  return candidates;
}
