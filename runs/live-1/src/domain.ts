import type { CliResult } from './protocol.js';
import * as fs from 'node:fs';

interface ParsedArgs {
  inputPath: string;
  minTotal: number;
}

function parseAndValidateArgs(args: string[]): ParsedArgs | null {
  if (args.length !== 2 && args.length !== 4) {
    return null;
  }
  if (args[0] !== 'report') {
    return null;
  }

  let inputPath: string | null = null;
  let minTotalStr: string | null = null;

  let i = 1;
  while (i < args.length) {
    const flag = args[i];
    const val = args[i + 1];
    if (val === undefined) {
      return null;
    }
    if (flag === '--input') {
      if (inputPath !== null) return null;
      if (val === '') return null;
      inputPath = val;
    } else if (flag === '--min-total') {
      if (minTotalStr !== null) return null;
      minTotalStr = val;
    } else {
      return null;
    }
    i += 2;
  }

  if (inputPath === null) {
    return null;
  }

  let minTotal = 0;
  if (minTotalStr !== null) {
    if (!/^(0|[1-9][0-9]*)$/.test(minTotalStr)) {
      return null;
    }
    const parsedNum = Number(minTotalStr);
    if (parsedNum > 1000000000) {
      return null;
    }
    minTotal = parsedNum;
  }

  return { inputPath, minTotal };
}

export function validateArgs(args: string[]): CliResult | null {
  const parsed = parseAndValidateArgs(args);
  if (parsed === null) {
    return {
      code: 2,
      stdout: '',
      stderr: JSON.stringify({ error: { code: 'USAGE' } }) + '\n'
    };
  }
  return null;
}

export async function execute(args: string[], _input: string): Promise<CliResult> {
  const parsed = parseAndValidateArgs(args);
  if (parsed === null) {
    return {
      code: 2,
      stdout: '',
      stderr: JSON.stringify({ error: { code: 'USAGE' } }) + '\n'
    };
  }

  let content = '';
  try {
    const stats = fs.statSync(parsed.inputPath);
    if (!stats.isFile()) {
      return {
        code: 4,
        stdout: '',
        stderr: JSON.stringify({ error: { code: 'IO_ERROR' } }) + '\n'
      };
    }
    content = fs.readFileSync(parsed.inputPath, 'utf8');
  } catch {
    return {
      code: 4,
      stdout: '',
      stderr: JSON.stringify({ error: { code: 'IO_ERROR' } }) + '\n'
    };
  }

  const rawLines = content.split(/\r?\n/);
  const lines: { physicalLine: number; text: string }[] = [];
  for (let idx = 0; idx < rawLines.length; idx++) {
    let line = rawLines[idx];
    if (line.endsWith('\r')) {
      line = line.slice(0, -1);
    }
    lines.push({ physicalLine: idx + 1, text: line });
  }

  const skuTotals = new Map<string, number>();
  let recordsCount = 0;

  for (const { physicalLine, text } of lines) {
    if (/^\s*$/.test(text)) {
      continue;
    }

    recordsCount++;

    let parsedObj: any;
    try {
      parsedObj = JSON.parse(text);
    } catch {
      return {
        code: 3,
        stdout: '',
        stderr: JSON.stringify({ error: { code: 'INVALID_RECORD', line: physicalLine } }) + '\n'
      };
    }

    if (
      parsedObj === null ||
      typeof parsedObj !== 'object' ||
      Array.isArray(parsedObj)
    ) {
      return {
        code: 3,
        stdout: '',
        stderr: JSON.stringify({ error: { code: 'INVALID_RECORD', line: physicalLine } }) + '\n'
      };
    }

    const keys = Object.keys(parsedObj);
    if (keys.length !== 2 || !Object.prototype.hasOwnProperty.call(parsedObj, 'sku') || !Object.prototype.hasOwnProperty.call(parsedObj, 'qty')) {
      return {
        code: 3,
        stdout: '',
        stderr: JSON.stringify({ error: { code: 'INVALID_RECORD', line: physicalLine } }) + '\n'
      };
    }

    const sku = parsedObj.sku;
    const qty = parsedObj.qty;

    if (typeof sku !== 'string' || !/^[A-Z][A-Z0-9_-]{0,15}$/.test(sku)) {
      return {
        code: 3,
        stdout: '',
        stderr: JSON.stringify({ error: { code: 'INVALID_RECORD', line: physicalLine } }) + '\n'
      };
    }

    if (typeof qty !== 'number' || !Number.isInteger(qty) || qty < -1000 || qty > 1000 || Object.is(qty, -0)) {
      return {
        code: 3,
        stdout: '',
        stderr: JSON.stringify({ error: { code: 'INVALID_RECORD', line: physicalLine } }) + '\n'
      };
    }

    const currentSum = skuTotals.get(sku) || 0;
    skuTotals.set(sku, currentSum + qty);
  }

  const rows: { sku: string; total: number }[] = [];
  for (const [sku, total] of skuTotals.entries()) {
    if (total >= parsed.minTotal) {
      rows.push({ sku, total });
    }
  }

  rows.sort((a, b) => {
    if (b.total !== a.total) {
      return b.total - a.total;
    }
    if (a.sku < b.sku) return -1;
    if (a.sku > b.sku) return 1;
    return 0;
  });

  const resultObj = {
    rows,
    records: recordsCount
  };

  return {
    code: 0,
    stdout: JSON.stringify(resultObj) + '\n',
    stderr: ''
  };
}
