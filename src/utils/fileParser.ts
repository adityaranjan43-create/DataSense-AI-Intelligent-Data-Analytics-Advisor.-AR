import Papa from 'papaparse';
import * as XLSX from 'xlsx';

export interface ParsedWorkbook {
  fileName: string;
  fileSizeBytes: number;
  fileType: 'csv' | 'xlsx' | 'xls';
  sheetNames: string[];
  getSheetData: (sheetName: string) => {
    headers: string[];
    rows: Array<Record<string, unknown>>;
  };
}

const MAX_FILE_SIZE_BYTES = 25 * 1024 * 1024; // 25 MB safety limit

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function sanitizeHeaders(rawHeaders: unknown[]): string[] {
  const seen = new Map<string, number>();
  return rawHeaders.map((h, idx) => {
    const base = String(h ?? '').trim() || `Column_${idx + 1}`;
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    return count === 0 ? base : `${base}_${count + 1}`;
  });
}

function normalizeGridToRows(grid: unknown[][]): {
  headers: string[];
  rows: Array<Record<string, unknown>>;
} {
  const nonEmptyRows = grid.filter(
    (row) =>
      Array.isArray(row) &&
      row.some((cell) => cell !== null && cell !== undefined && String(cell).trim() !== '')
  );

  if (nonEmptyRows.length === 0) {
    throw new Error('The selected file or sheet is empty and contains no readable rows.');
  }
  if (nonEmptyRows.length < 2) {
    throw new Error(
      'The file only contains a header row with zero data observations. Please upload a dataset with at least 1 data row.'
    );
  }

  const rawHeaderRow = nonEmptyRows[0];
  let lastNonEmptyCol = rawHeaderRow.length - 1;
  while (
    lastNonEmptyCol >= 0 &&
    (rawHeaderRow[lastNonEmptyCol] === null ||
      rawHeaderRow[lastNonEmptyCol] === undefined ||
      String(rawHeaderRow[lastNonEmptyCol]).trim() === '')
  ) {
    lastNonEmptyCol--;
  }

  if (lastNonEmptyCol < 0) {
    throw new Error('No valid column headers were found in the first row.');
  }

  const headers = sanitizeHeaders(rawHeaderRow.slice(0, lastNonEmptyCol + 1));
  const rows: Array<Record<string, unknown>> = [];

  for (let i = 1; i < nonEmptyRows.length; i++) {
    const rawRow = nonEmptyRows[i];
    const record: Record<string, unknown> = {};
    let hasAnyValue = false;

    for (let c = 0; c < headers.length; c++) {
      const val = c < rawRow.length ? rawRow[c] : '';
      if (val !== null && val !== undefined && String(val).trim() !== '') {
        hasAnyValue = true;
      }
      record[headers[c]] = val ?? '';
    }

    if (hasAnyValue) {
      rows.push(record);
    }
  }

  if (rows.length === 0) {
    throw new Error('No non-empty data rows were found below the header row.');
  }

  return { headers, rows };
}

function formatUtcDateIso(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function extractExcelGridPreservingDates(sheet: XLSX.WorkSheet): unknown[][] {
  const formattedGrid = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: '',
    raw: false,
  });

  const rawGrid = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: '',
    raw: true,
  });

  const unambiguousFormattedDatePattern =
    /^(?:\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-\s,/]+[A-Za-z]{3,9}[-\s,/]+(?:\d{2}|\d{4})|[A-Za-z]{3,9}[-\s]+\d{1,2},?\s+(?:\d{2}|\d{4}))$/;

  // Preserve formatted text/currency strings from raw:false, and preserve unambiguous named-month/ISO date displays while converting ambiguous Excel Date cells to YYYY-MM-DD
  return formattedGrid.map((row, rIdx) => {
    const rawRow = rawGrid[rIdx] ?? [];
    return row.map((formattedVal, cIdx) => {
      const rawVal = rawRow[cIdx];
      if (rawVal instanceof Date && !Number.isNaN(rawVal.getTime())) {
        const displayStr = String(formattedVal ?? '').trim();
        if (unambiguousFormattedDatePattern.test(displayStr)) {
          return displayStr;
        }
        // SheetJS cellDates shifts UTC slightly around midnight in some timezones; add +12h before extracting UTC Y-M-D to preserve exact calendar date
        const corrected = new Date(rawVal.getTime() + 12 * 60 * 60 * 1000);
        return formatUtcDateIso(corrected);
      }
      return formattedVal;
    });
  });
}

export async function parseDatasetFile(file: File): Promise<ParsedWorkbook> {
  if (!file) {
    throw new Error('No file was provided.');
  }
  if (file.size === 0) {
    throw new Error('The uploaded file is empty (0 bytes).');
  }
  if (file.size > MAX_FILE_SIZE_BYTES) {
    throw new Error(
      `File size (${formatFileSize(file.size)}) exceeds the 25 MB browser processing limit.`
    );
  }

  const lowerName = file.name.toLowerCase();
  if (lowerName.endsWith('.csv')) {
    const text = await file.text();
    if (!text.trim()) {
      throw new Error('The CSV file is empty.');
    }

    const parsed = Papa.parse<unknown[]>(text, {
      header: false,
      skipEmptyLines: 'greedy',
      dynamicTyping: false,
    });

    if (parsed.errors.length > 0 && parsed.data.length === 0) {
      throw new Error(`Unable to parse CSV: ${parsed.errors[0].message}`);
    }

    const { headers, rows } = normalizeGridToRows(parsed.data);

    return {
      fileName: file.name,
      fileSizeBytes: file.size,
      fileType: 'csv',
      sheetNames: ['CSV Data'],
      getSheetData: () => ({ headers, rows }),
    };
  }

  if (lowerName.endsWith('.xlsx') || lowerName.endsWith('.xls')) {
    const fileType = lowerName.endsWith('.xlsx') ? 'xlsx' : 'xls';
    const buffer = await file.arrayBuffer();
    let workbook: XLSX.WorkBook;
    try {
      workbook = XLSX.read(buffer, { type: 'array', cellDates: true });
    } catch {
      throw new Error(
        'Unable to read the Excel workbook. Ensure the file is a valid, unencrypted .xlsx or .xls file.'
      );
    }

    if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
      throw new Error('The Excel workbook contains no sheets.');
    }

    const sheetNames = [...workbook.SheetNames];

    return {
      fileName: file.name,
      fileSizeBytes: file.size,
      fileType,
      sheetNames,
      getSheetData: (sheetName: string) => {
        const target = workbook.Sheets[sheetName];
        if (!target) {
          throw new Error(`Sheet "${sheetName}" was not found in the workbook.`);
        }
        const grid = extractExcelGridPreservingDates(target);
        return normalizeGridToRows(grid);
      },
    };
  }

  throw new Error(
    `Unsupported file format for "${file.name}". Please upload a .csv, .xlsx, or .xls file.`
  );
}
