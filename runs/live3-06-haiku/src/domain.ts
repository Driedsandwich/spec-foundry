'use strict';
import type { ApiRequest, ApiResult } from './protocol.js';

interface Task {
  id: number;
  title: string;
}

let nextId = 1;
const tasks: Map<number, Task> = new Map();

function parseUrl(url: string): { pathname: string; query: string } {
  const hashIndex = url.indexOf('#');
  const cleanUrl = hashIndex === -1 ? url : url.slice(0, hashIndex);
  const queryIndex = cleanUrl.indexOf('?');
  if (queryIndex === -1) {
    return { pathname: cleanUrl, query: '' };
  }
  return {
    pathname: cleanUrl.slice(0, queryIndex),
    query: cleanUrl.slice(queryIndex + 1),
  };
}

function parseQueryParams(
  queryString: string
): { limit?: number; after?: number; error?: string } {
  if (!queryString) {
    return {};
  }

  const params: Record<string, string[]> = {};
  const pairs = queryString.split('&');

  for (const pair of pairs) {
    if (!pair) continue;
    const eqIndex = pair.indexOf('=');
    const key = eqIndex === -1 ? decodeURIComponent(pair) : decodeURIComponent(pair.slice(0, eqIndex));
    const value = eqIndex === -1 ? '' : decodeURIComponent(pair.slice(eqIndex + 1));

    if (!params[key]) {
      params[key] = [];
    }
    params[key].push(value);
  }

  const validKeys = new Set(['limit', 'after']);
  for (const key of Object.keys(params)) {
    if (!validKeys.has(key)) {
      return { error: 'INVALID_QUERY' };
    }
    if (params[key].length > 1) {
      return { error: 'INVALID_QUERY' };
    }
  }

  const result: { limit?: number; after?: number } = {};

  if (params['limit']) {
    const limitStr = params['limit'][0];
    if (!/^(0|[1-9]\d*)$/.test(limitStr)) {
      return { error: 'INVALID_QUERY' };
    }
    const limitNum = Number(limitStr);
    if (!Number.isSafeInteger(limitNum) || limitNum < 1 || limitNum > 5) {
      return { error: 'INVALID_QUERY' };
    }
    result.limit = limitNum;
  }

  if (params['after']) {
    const afterStr = params['after'][0];
    if (!/^(0|[1-9]\d*)$/.test(afterStr)) {
      return { error: 'INVALID_QUERY' };
    }
    const afterNum = Number(afterStr);
    if (!Number.isSafeInteger(afterNum) || afterNum < 0 || afterNum > 9007199254740991) {
      return { error: 'INVALID_QUERY' };
    }
    result.after = afterNum;
  }

  return result;
}

function getContentType(headers: Record<string, string | string[] | undefined>): string {
  const contentType = headers['content-type'];
  if (typeof contentType === 'string') {
    return contentType.toLowerCase();
  }
  if (Array.isArray(contentType) && contentType.length > 0) {
    return contentType[0].toLowerCase();
  }
  return '';
}

function validateTitle(title: unknown): { valid: false } | { valid: true; trimmed: string } {
  if (typeof title !== 'string') {
    return { valid: false };
  }

  const trimmed = title
    .replace(/^[\x00-\x20\x7f-\xa0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]+/, '')
    .replace(/[\x00-\x20\x7f-\xa0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]+$/, '');

  if (trimmed.length === 0) {
    return { valid: false };
  }

  let utf16Length = 0;
  for (const char of trimmed) {
    const code = char.charCodeAt(0);
    utf16Length += code >= 0xd800 && code <= 0xdbff ? 2 : 1;
  }

  if (utf16Length < 1 || utf16Length > 80) {
    return { valid: false };
  }

  return { valid: true, trimmed };
}

function parseTaskInput(body: string): { error?: string; title?: string } {
  if (!body) {
    return { error: 'INVALID_JSON' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return { error: 'INVALID_JSON' };
  }

  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return { error: 'INVALID_JSON' };
  }

  const obj = parsed as Record<string, unknown>;
  const keys = Object.keys(obj);

  if (keys.length !== 1 || !keys.includes('title')) {
    return { error: 'INVALID_INPUT' };
  }

  const titleValidation = validateTitle(obj['title']);
  if (!titleValidation.valid) {
    return { error: 'INVALID_INPUT' };
  }

  return { title: titleValidation.trimmed };
}

function matchRoute(
  pathname: string
): { type: 'health' } | { type: 'tasks' } | { type: 'taskById'; id: string } | null {
  if (pathname === '/health') {
    return { type: 'health' };
  }

  if (pathname === '/tasks') {
    return { type: 'tasks' };
  }

  if (pathname.startsWith('/tasks/') && pathname.length > 7) {
    const id = pathname.slice(7);
    if (/^[1-9]\d*$/.test(id)) {
      const idNum = Number(id);
      if (Number.isSafeInteger(idNum)) {
        return { type: 'taskById', id };
      }
    }
    return null;
  }

  return null;
}

export async function handle(req: ApiRequest): Promise<ApiResult> {
  const { pathname, query } = parseUrl(req.url);
  const route = matchRoute(pathname);

  if (!route) {
    return { status: 404, body: { error: { code: 'NOT_FOUND' } } };
  }

  if (route.type === 'health') {
    if (req.method !== 'GET') {
      return { status: 405, body: { error: { code: 'METHOD_NOT_ALLOWED' } } };
    }
    return { status: 200, body: { ok: true } };
  }

  if (route.type === 'tasks') {
    if (req.method === 'GET') {
      const queryResult = parseQueryParams(query);
      if (queryResult.error) {
        return { status: 400, body: { error: { code: queryResult.error } } };
      }

      const limit = queryResult.limit ?? 2;
      const after = queryResult.after ?? 0;

      const items: Task[] = [];
      const sortedIds = Array.from(tasks.keys()).sort((a, b) => a - b);

      for (const id of sortedIds) {
        if (id > after) {
          items.push(tasks.get(id)!);
          if (items.length >= limit) {
            break;
          }
        }
      }

      let nextAfter: number | null = null;
      if (items.length > 0) {
        const lastId = items[items.length - 1].id;
        const hasMore = sortedIds.some((id) => id > lastId);
        if (hasMore) {
          nextAfter = lastId;
        }
      }

      return { status: 200, body: { items, nextAfter } };
    }

    if (req.method === 'POST') {
      const contentType = getContentType(req.headers);
      if (!contentType.startsWith('application/json')) {
        return { status: 415, body: { error: { code: 'UNSUPPORTED_MEDIA_TYPE' } } };
      }

      const taskResult = parseTaskInput(req.body);
      if (taskResult.error) {
        const status = taskResult.error === 'INVALID_JSON' ? 400 : 422;
        return { status, body: { error: { code: taskResult.error } } };
      }

      const id = nextId++;
      const task: Task = { id, title: taskResult.title! };
      tasks.set(id, task);

      return { status: 201, body: { id: task.id, title: task.title } };
    }

    return { status: 405, body: { error: { code: 'METHOD_NOT_ALLOWED' } } };
  }

  if (route.type === 'taskById') {
    if (req.method !== 'GET') {
      return { status: 405, body: { error: { code: 'METHOD_NOT_ALLOWED' } } };
    }

    const id = Number(route.id);
    const task = tasks.get(id);

    if (!task) {
      return { status: 404, body: { error: { code: 'NOT_FOUND' } } };
    }

    return { status: 200, body: { id: task.id, title: task.title } };
  }

  return { status: 404, body: { error: { code: 'NOT_FOUND' } } };
}