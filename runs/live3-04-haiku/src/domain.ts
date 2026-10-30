import { readFileSync, writeFileSync } from 'node:fs';
import type { CliResult } from './protocol.js';

interface Operation {
  sku: string;
  delta: number;
  quantity: number;
}

interface StorageFormat {
  operations: Record<string, Operation>;
  items: Record<string, number>;
}

function isValidSku(sku: string): boolean {
  return /^[A-Z][A-Z0-9_-]{0,15}$/.test(sku);
}

function isValidKey(key: string): boolean {
  return /^[A-Za-z0-9_-]{1,32}$/.test(key);
}

function isValidDelta(delta: string): boolean {
  if (delta === '0' || delta === '-0') return false;
  if (!/-?[1-9][0-9]*$/.test(delta)) return false;
  const num = parseInt(delta, 10);
  return Math.abs(num) <= 1000;
}

function error(code: string): CliResult {
  return {
    code: code === 'USAGE' ? 2 : code === 'CORRUPT_STORE' ? 3 : code === 'IO_ERROR' ? 4 : 5,
    stdout: '',
    stderr: JSON.stringify({ error: { code } }) + '\n'
  };
}

export function validateArgs(args: string[]): CliResult | null {
  if (args.length < 4) return error('USAGE');
  if (args[0] !== 'stock') return error('USAGE');
  if (args[1] !== '--file') return error('USAGE');
  
  const filePath = args[2];
  if (!filePath || filePath.length === 0) return error('USAGE');
  
  const command = args[3];
  if (command === 'list') {
    if (args.length !== 4) return error('USAGE');
  } else if (command === 'adjust') {
    if (args.length !== 8) return error('USAGE');
    const sku = args[4];
    const delta = args[5];
    const flagKey = args[6];
    const key = args[7];
    
    if (!isValidSku(sku)) return error('USAGE');
    if (!isValidDelta(delta)) return error('USAGE');
    if (flagKey !== '--key') return error('USAGE');
    if (!isValidKey(key)) return error('USAGE');
  } else {
    return error('USAGE');
  }
  
  return null;
}

export async function execute(args: string[], _input: string): Promise<CliResult> {
  const filePath = args[2];
  const command = args[3];
  
  let storage: StorageFormat;
  try {
    const content = readFileSync(filePath, 'utf8');
    try {
      storage = JSON.parse(content);
      if (!storage || typeof storage !== 'object' || !('operations' in storage) || !('items' in storage)) {
        return error('CORRUPT_STORE');
      }
      if (typeof storage.operations !== 'object' || storage.operations === null) {
        return error('CORRUPT_STORE');
      }
      if (typeof storage.items !== 'object' || storage.items === null) {
        return error('CORRUPT_STORE');
      }
    } catch {
      return error('CORRUPT_STORE');
    }
  } catch (err: unknown) {
    const e = err as NodeJS.ErrnoException;
    if (e.code === 'ENOENT') {
      storage = { operations: {}, items: {} };
    } else if (e.code === 'EISDIR' || e.code === 'ENOTDIR' || e.code === 'EACCES' || e.code === 'EIO') {
      return error('IO_ERROR');
    } else {
      return error('IO_ERROR');
    }
  }
  
  if (command === 'list') {
    const skus = Object.keys(storage.items).sort();
    const items = skus.map(sku => ({
      sku,
      quantity: storage.items[sku]
    }));
    return {
      code: 0,
      stdout: JSON.stringify({ items }) + '\n',
      stderr: ''
    };
  }
  
  if (command === 'adjust') {
    const sku = args[4];
    const delta = parseInt(args[5], 10);
    const key = args[7];
    
    if (key in storage.operations) {
      const op = storage.operations[key];
      if (op.sku !== sku || op.delta !== delta) {
        return error('IDEMPOTENCY_CONFLICT');
      }
      return {
        code: 0,
        stdout: JSON.stringify({ sku, quantity: op.quantity, replayed: true }) + '\n',
        stderr: ''
      };
    }
    
    const currentQuantity = storage.items[sku] ?? 0;
    const newQuantity = currentQuantity + delta;
    
    if (newQuantity < 0 || newQuantity > 10000) {
      return error('OUT_OF_RANGE');
    }
    
    storage.items[sku] = newQuantity;
    storage.operations[key] = { sku, delta, quantity: newQuantity };
    
    try {
      writeFileSync(filePath, JSON.stringify(storage));
    } catch (err: unknown) {
      return error('IO_ERROR');
    }
    
    return {
      code: 0,
      stdout: JSON.stringify({ sku, quantity: newQuantity, replayed: false }) + '\n',
      stderr: ''
    };
  }
  
  return error('USAGE');
}