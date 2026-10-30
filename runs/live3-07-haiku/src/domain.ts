'use strict';

import type { ApiRequest, ApiResult } from './protocol.js';

interface KvEntry {
  value: unknown;
  version: number;
}

const store = new Map<string, KvEntry>();
const keyPattern = /^[a-z][a-z0-9_-]{0,31}$/;

function isValidKey(key: string): boolean {
  return keyPattern.test(key);
}

function parseContentType(header: string | string[] | undefined): { type: string; params: Record<string, string> } {
  const headerStr = Array.isArray(header) ? header[0] : header || '';
  const parts = headerStr.split(';').map(p => p.trim());
  const type = parts[0].toLowerCase();
  const params: Record<string, string> = {};
  for (let i = 1; i < parts.length; i++) {
    const [key, value] = parts[i].split('=').map(p => p.trim());
    if (key) params[key.toLowerCase()] = value || '';
  }
  return { type, params };
}

function isApplicationJson(contentType: string): boolean {
  return contentType === 'application/json';
}

function parseJsonBody(body: string): unknown {
  if (body.length === 0) throw new Error('INVALID_JSON');
  try {
    return JSON.parse(body);
  } catch {
    throw new Error('INVALID_JSON');
  }
}

function validatePutInput(data: unknown): { value: unknown; expectedVersion: number } {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('INVALID_INPUT');
  }
  const obj = data as Record<string, unknown>;
  const keys = Object.keys(obj);
  if (keys.length !== 2 || !keys.includes('value') || !keys.includes('expectedVersion')) {
    throw new Error('INVALID_INPUT');
  }
  const { value, expectedVersion } = obj;
  if (typeof expectedVersion !== 'number' || !Number.isInteger(expectedVersion) || expectedVersion < 0 || expectedVersion > 1000000) {
    throw new Error('INVALID_INPUT');
  }
  return { value, expectedVersion };
}

function validateDeleteInput(data: unknown): { expectedVersion: number } {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('INVALID_INPUT');
  }
  const obj = data as Record<string, unknown>;
  const keys = Object.keys(obj);
  if (keys.length !== 1 || !keys.includes('expectedVersion')) {
    throw new Error('INVALID_INPUT');
  }
  const { expectedVersion } = obj;
  if (typeof expectedVersion !== 'number' || !Number.isInteger(expectedVersion) || expectedVersion < 1 || expectedVersion > 1000000) {
    throw new Error('INVALID_INPUT');
  }
  return { expectedVersion };
}

function extractPathAndKey(url: string): { path: string; key: string | null } {
  const urlWithoutQuery = url.split('?')[0];
  const match = urlWithoutQuery.match(/^\/kv\/([^\/]+)$/);
  if (match) {
    return { path: '/kv/:key', key: match[1] };
  }
  if (urlWithoutQuery === '/health') {
    return { path: '/health', key: null };
  }
  return { path: urlWithoutQuery, key: null };
}

export async function handle(req: ApiRequest): Promise<ApiResult> {
  const { path, key } = extractPathAndKey(req.url);
  const method = req.method.toUpperCase();

  // Health endpoint
  if (path === '/health' && method === 'GET') {
    return { status: 200, body: { ok: true } };
  }

  // KV GET
  if (path === '/kv/:key' && method === 'GET') {
    if (key === null || !isValidKey(key)) {
      return { status: 404, body: { error: { code: 'NOT_FOUND' } } };
    }
    const entry = store.get(key);
    if (!entry) {
      return { status: 404, body: { error: { code: 'NOT_FOUND' } } };
    }
    return {
      status: 200,
      body: { value: structuredClone(entry.value), version: entry.version },
    };
  }

  // KV PUT
  if (path === '/kv/:key' && method === 'PUT') {
    if (key === null || !isValidKey(key)) {
      return { status: 404, body: { error: { code: 'NOT_FOUND' } } };
    }

    const contentType = req.headers['content-type'];
    const { type: ctType } = parseContentType(contentType);
    if (!isApplicationJson(ctType)) {
      return { status: 415, body: { error: { code: 'UNSUPPORTED_MEDIA_TYPE' } } };
    }

    let input: { value: unknown; expectedVersion: number };
    try {
      const parsed = parseJsonBody(req.body);
      input = validatePutInput(parsed);
    } catch (e) {
      const msg = (e as Error).message;
      if (msg === 'INVALID_JSON') {
        return { status: 400, body: { error: { code: 'INVALID_JSON' } } };
      }
      return { status: 422, body: { error: { code: 'INVALID_INPUT' } } };
    }

    const entry = store.get(key);
    const currentVersion = entry ? entry.version : 0;

    if (input.expectedVersion !== currentVersion) {
      return { status: 409, body: { error: { code: 'VERSION_CONFLICT' } } };
    }

    const newVersion = currentVersion + 1;
    store.set(key, { value: structuredClone(input.value), version: newVersion });

    const statusCode = currentVersion === 0 ? 201 : 200;
    return {
      status: statusCode,
      body: { value: structuredClone(input.value), version: newVersion },
    };
  }

  // KV DELETE
  if (path === '/kv/:key' && method === 'DELETE') {
    if (key === null || !isValidKey(key)) {
      return { status: 404, body: { error: { code: 'NOT_FOUND' } } };
    }

    const contentType = req.headers['content-type'];
    const { type: ctType } = parseContentType(contentType);
    if (!isApplicationJson(ctType)) {
      return { status: 415, body: { error: { code: 'UNSUPPORTED_MEDIA_TYPE' } } };
    }

    let input: { expectedVersion: number };
    try {
      const parsed = parseJsonBody(req.body);
      input = validateDeleteInput(parsed);
    } catch (e) {
      const msg = (e as Error).message;
      if (msg === 'INVALID_JSON') {
        return { status: 400, body: { error: { code: 'INVALID_JSON' } } };
      }
      return { status: 422, body: { error: { code: 'INVALID_INPUT' } } };
    }

    const entry = store.get(key);
    if (!entry) {
      return { status: 404, body: { error: { code: 'NOT_FOUND' } } };
    }

    if (input.expectedVersion !== entry.version) {
      return { status: 409, body: { error: { code: 'VERSION_CONFLICT' } } };
    }

    store.delete(key);
    return { status: 200, body: { deleted: true } };
  }

  // Known routes with other methods
  if ((path === '/health' || path === '/kv/:key') && (method !== 'GET' && method !== 'PUT' && method !== 'DELETE')) {
    return { status: 405, body: { error: { code: 'METHOD_NOT_ALLOWED' } } };
  }

  // Unknown paths
  return { status: 404, body: { error: { code: 'NOT_FOUND' } } };
}