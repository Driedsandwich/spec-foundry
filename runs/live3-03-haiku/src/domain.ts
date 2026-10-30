import { readFileSync, writeFileSync, renameSync, statSync } from 'node:fs';
import { resolve, normalize } from 'node:path';
import type { CliResult } from './protocol.js';

function usageError(): CliResult {
  return {
    code: 2,
    stdout: '',
    stderr: JSON.stringify({ error: { code: 'USAGE' } }) + '\n'
  };
}

function ioError(): CliResult {
  return {
    code: 4,
    stdout: '',
    stderr: JSON.stringify({ error: { code: 'IO_ERROR' } }) + '\n'
  };
}

function invalidJson(): CliResult {
  return {
    code: 3,
    stdout: '',
    stderr: JSON.stringify({ error: { code: 'INVALID_JSON' } }) + '\n'
  };
}

function invalidInput(): CliResult {
  return {
    code: 3,
    stdout: '',
    stderr: JSON.stringify({ error: { code: 'INVALID_INPUT' } }) + '\n'
  };
}

function success(): CliResult {
  return {
    code: 0,
    stdout: JSON.stringify({ written: true }) + '\n',
    stderr: ''
  };
}

export function validateArgs(args: string[]): CliResult | null {
  if (args.length < 1 || args[0] !== 'merge') {
    return usageError();
  }

  const remaining = args.slice(1);
  const seen: { [key: string]: boolean } = {};
  let i = 0;

  while (i < remaining.length) {
    const arg = remaining[i];
    if (arg === '--base' || arg === '--patch' || arg === '--out') {
      if (seen[arg]) {
        return usageError();
      }
      seen[arg] = true;
      i++;
      if (i >= remaining.length) {
        return usageError();
      }
      const value = remaining[i];
      if (!value) {
        return usageError();
      }
      i++;
    } else if (arg.startsWith('--')) {
      return usageError();
    } else {
      return usageError();
    }
  }

  if (!seen['--base'] || !seen['--patch'] || !seen['--out']) {
    return usageError();
  }

  return null;
}

export async function execute(args: string[], _input: string): Promise<CliResult> {
  const remaining = args.slice(1);
  const flagValues: { [key: string]: string } = {};
  let i = 0;

  while (i < remaining.length) {
    const arg = remaining[i];
    if (arg === '--base' || arg === '--patch' || arg === '--out') {
      flagValues[arg] = remaining[i + 1];
      i += 2;
    } else {
      i++;
    }
  }

  const basePath = flagValues['--base'];
  const patchPath = flagValues['--patch'];
  const outPath = flagValues['--out'];

  if (!basePath || !patchPath || !outPath) {
    return usageError();
  }

  // Normalize paths to check for . and .. usage
  const baseNormalized = normalize(basePath);
  const patchNormalized = normalize(patchPath);
  const outNormalized = normalize(outPath);

  // Reject if normalized path is . or contains ..
  if (baseNormalized === '.' || baseNormalized.includes('..')) {
    return usageError();
  }

  if (patchNormalized === '.' || patchNormalized.includes('..')) {
    return usageError();
  }

  if (outNormalized === '.' || outNormalized.includes('..')) {
    return usageError();
  }

  // Resolve to absolute paths
  const baseResolved = resolve(basePath);
  const patchResolved = resolve(patchPath);
  const outResolved = resolve(outPath);

  // Check for path aliases after resolution
  if (baseResolved === patchResolved || baseResolved === outResolved || patchResolved === outResolved) {
    return usageError();
  }

  // Read and validate base file
  let baseContent: string;
  try {
    baseContent = readFileSync(baseResolved, 'utf-8');
  } catch {
    return ioError();
  }

  let baseObj: unknown;
  try {
    baseObj = JSON.parse(baseContent);
  } catch {
    return invalidJson();
  }

  if (typeof baseObj !== 'object' || baseObj === null || Array.isArray(baseObj)) {
    return invalidInput();
  }

  // Read and validate patch file
  let patchContent: string;
  try {
    patchContent = readFileSync(patchResolved, 'utf-8');
  } catch {
    return ioError();
  }

  let patchObj: unknown;
  try {
    patchObj = JSON.parse(patchContent);
  } catch {
    return invalidJson();
  }

  if (typeof patchObj !== 'object' || patchObj === null || Array.isArray(patchObj)) {
    return invalidInput();
  }

  const baseRecord = baseObj as Record<string, unknown>;
  const patchRecord = patchObj as Record<string, unknown>;

  // Perform shallow merge
  const result: Record<string, unknown> = {};

  // Copy all base keys
  for (const key in baseRecord) {
    if (Object.prototype.hasOwnProperty.call(baseRecord, key)) {
      result[key] = baseRecord[key];
    }
  }

  // Apply patch: null deletes, other values replace
  for (const key in patchRecord) {
    if (Object.prototype.hasOwnProperty.call(patchRecord, key)) {
      const patchValue = patchRecord[key];
      if (patchValue === null) {
        delete result[key];
      } else {
        result[key] = patchValue;
      }
    }
  }

  // Sort top-level keys lexicographically
  const sortedKeys = Object.keys(result).sort();
  const sortedResult: Record<string, unknown> = {};
  for (const key of sortedKeys) {
    sortedResult[key] = result[key];
  }

  // Generate compact JSON
  const outputJson = JSON.stringify(sortedResult) + '\n';

  // Write atomically using temp file and rename
  const tempPath = outResolved + '.tmp';
  try {
    writeFileSync(tempPath, outputJson, 'utf-8');
    renameSync(tempPath, outResolved);
  } catch {
    // Clean up temp file on failure
    try {
      statSync(tempPath);
      const fsSync = require('node:fs');
      fsSync.unlinkSync(tempPath);
    } catch {
      // Ignore if temp file doesn't exist
    }
    return ioError();
  }

  return success();
}
