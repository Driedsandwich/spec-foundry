import { RuntimeState } from '@mozaik-ai/core';

export type Kind = 'cli' | 'http';
export type Role = 'planner' | 'test-writer' | 'builder-domain' | 'builder-interface';
export interface Contract {
  kind: Kind; name: string; commands: string[]; flags: string[]; routes: string[];
  ports: string[]; exitCodes: string[]; formats: string[]; requirements: string[];
}
export interface Task {
  id: string; role: Role; round: number; prompt: string;
  status: 'queued' | 'running' | 'done' | 'failed';
  contextId?: string; loopId?: string; answer?: unknown; error?: string;
}
export class FactoryState extends RuntimeState {
  contract?: Contract;
  tasks = new Map<string, Task>();
  files: Record<string, string> = {};
  diagnostics: string[] = [];
  revision = 0;
}

const fields = ['commands', 'flags', 'routes', 'ports', 'exitCodes', 'formats', 'requirements'] as const;
export function validateContract(value: unknown): Contract {
  if (!value || typeof value !== 'object') throw new Error('Contract must be an object');
  const v = value as Record<string, unknown>;
  if (!['cli', 'http'].includes(String(v.kind)) || typeof v.name !== 'string' || !v.name.trim()) {
    throw new Error('Contract needs kind cli/http and name');
  }
  for (const field of fields) {
    if (!Array.isArray(v[field]) || !(v[field] as unknown[]).every(x => typeof x === 'string')) {
      throw new Error(`Contract ${field} must be a string array`);
    }
  }
  return v as unknown as Contract;
}

export function validateFiles(value: unknown, allowed: readonly string[]): Record<string, string> {
  if (!value || typeof value !== 'object' || !('files' in value) || !Array.isArray(value.files)) {
    throw new Error('Expected {files:[{path,content}]}');
  }
  const files: Record<string, string> = {};
  for (const file of value.files) {
    if (!file || typeof file.path !== 'string' || !allowed.includes(file.path) || file.path in files ||
        typeof file.content !== 'string' || !file.content.trim() || file.content.length > 200_000) {
      throw new Error(`Invalid, duplicate, oversized, or unowned artifact: ${file?.path}`);
    }
    files[file.path] = file.content;
  }
  if (allowed.some(path => !(path in files))) throw new Error(`Must return every owned file: ${allowed.join(', ')}`);
  return files;
}
