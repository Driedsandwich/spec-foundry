import { readFileSync } from 'node:fs';
import { statSync } from 'node:fs';
import type { CliResult } from './protocol.js';

interface ParsedArgs {
  inputPath: string;
  minTotal: number;
}

interface SalesRecord {
  sku: string;
  qty: number;
}

interface AggregatedRow {
  sku: string;
  total: number;
}

function parseArgs(args: string[]): ParsedArgs | null {
  if (args.length < 3) return null;
  if (args[0] !== 'report') return null;

  let inputPath: string | undefined;
  let minTotal = 0;
  let inputSeen = false;
  let minTotalSeen = false;
  let i = 1;

  while (i < args.length) {
    const arg = args[i];

    if (arg === '--input') {
      if (inputSeen) return null; // duplicate flag
      if (i + 1 >= args.length) return null; // missing value
      inputPath = args[i + 1];
      inputSeen = true;
      i += 2;
    } else if (arg === '--min-total') {
      if (minTotalSeen) return null; // duplicate flag
      if (i + 1 >= args.length) return null; // missing value
      const value = args[i + 1];
      if (!/^(0|[1-9][0-9]*)$/.test(value)) return null; // invalid format
      const num = BigInt(value);
      if (num > 1000000000n) return null; // exceeds max
      minTotal = Number(num);
      minTotalSeen = true;
      i += 2;
    } else if (arg.startsWith('-')) {
      return null; // unknown flag
    } else {
      return null; // extra positional
    }
  }

  if (!inputSeen) return null; // --input is required
  if (inputPath === undefined || inputPath === '') return null; // PATH must be non-empty

  return { inputPath, minTotal };
}

function validateSkuFormat(sku: unknown): sku is string {
  if (typeof sku !== 'string') return false;
  return /^[A-Z][A-Z0-9_-]{0,15}$/.test(sku);
}

function validateQtyValue(qty: unknown): qty is number {
  if (typeof qty !== 'number') return false;
  if (!Number.isInteger(qty)) return false;
  if (qty < -1000 || qty > 1000) return false;
  return true;
}

function validateRecord(obj: unknown): obj is SalesRecord {
  if (typeof obj !== 'object' || obj === null || Array.isArray(obj)) return false;
  const record = obj as Record<string, unknown>;
  const keys = Object.keys(record);
  if (keys.length !== 2) return false;
  if (!('sku' in record) || !('qty' in record)) return false;
  const sku = record.sku;
  const qty = record.qty;
  if (!validateSkuFormat(sku)) return false;
  if (!validateQtyValue(qty)) return false;
  return true;
}

function readAndParseFile(filePath: string): { records: SalesRecord[]; lineCount: number } | CliResult {
  let content: string;
  try {
    const stats = statSync(filePath);
    if (stats.isDirectory()) {
      return {
        code: 4,
        stdout: '',
        stderr: '{"error":{"code":"IO_ERROR"}}\n'
      };
    }
    content = readFileSync(filePath, 'utf-8');
  } catch (_err: unknown) {
    return {
      code: 4,
      stdout: '',
      stderr: '{"error":{"code":"IO_ERROR"}}\n'
    };
  }

  const lines = content.split('\n');
  const records: SalesRecord[] = [];
  let lineCount = 0;

  for (let i = 0; i < lines.length; i++) {
    let line = lines[i];
    // Remove one trailing CR if present
    if (line.endsWith('\r')) {
      line = line.slice(0, -1);
    }

    // Check if line is whitespace-only
    const trimmed = line.trim();
    if (trimmed === '') {
      continue;
    }

    lineCount++;

    // Reject if more than 10000 non-blank records
    if (lineCount > 10000) {
      return {
        code: 3,
        stdout: '',
        stderr: `{"error":{"code":"INVALID_RECORD","line":${i + 1}}}\n`
      };
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch (_err: unknown) {
      return {
        code: 3,
        stdout: '',
        stderr: `{"error":{"code":"INVALID_RECORD","line":${i + 1}}}\n`
      };
    }

    if (!validateRecord(parsed)) {
      return {
        code: 3,
        stdout: '',
        stderr: `{"error":{"code":"INVALID_RECORD","line":${i + 1}}}\n`
      };
    }

    records.push(parsed);
  }

  return { records, lineCount };
}

export function validateArgs(args: string[]): CliResult | null {
  const parsed = parseArgs(args);
  if (parsed === null) {
    return {
      code: 2,
      stdout: '',
      stderr: '{"error":{"code":"USAGE"}}\n'
    };
  }
  return null;
}

export async function execute(args: string[], _input: string): Promise<CliResult> {
  const parsed = parseArgs(args);
  if (parsed === null) {
    return {
      code: 2,
      stdout: '',
      stderr: '{"error":{"code":"USAGE"}}\n'
    };
  }

  const { inputPath, minTotal } = parsed;

  const fileResult = readAndParseFile(inputPath);
  if ('code' in fileResult) {
    return fileResult;
  }

  const { records, lineCount } = fileResult;

  // Aggregate quantities per SKU
  const aggregated = new Map<string, number>();
  for (const record of records) {
    const current = aggregated.get(record.sku) || 0;
    aggregated.set(record.sku, current + record.qty);
  }

  // Filter and sort
  const rows: AggregatedRow[] = Array.from(aggregated.entries())
    .filter(([_sku, total]) => total >= minTotal)
    .map(([sku, total]) => ({ sku, total }))
    .sort((a, b) => {
      if (a.total !== b.total) {
        return b.total - a.total; // descending by total
      }
      // Use ASCII order: compare using character codes directly
      for (let i = 0; i < Math.min(a.sku.length, b.sku.length); i++) {
        const ac = a.sku.charCodeAt(i);
        const bc = b.sku.charCodeAt(i);
        if (ac !== bc) return ac - bc;
      }
      return a.sku.length - b.sku.length;
    });

  const result = { rows, records: lineCount };
  const stdout = JSON.stringify(result) + '\n';

  return {
    code: 0,
    stdout,
    stderr: ''
  };
}
