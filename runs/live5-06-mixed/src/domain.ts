import type { ApiRequest, ApiResult } from './protocol.js';

interface Task {
  id: number;
  title: string;
}

let nextId = 1;
const tasks = new Map<number, Task>();

function parseUrl(url: string): { pathname: string; queryString: string } {
  const hashIdx = url.indexOf('#');
  const cleanUrl = hashIdx !== -1 ? url.slice(0, hashIdx) : url;
  const qIdx = cleanUrl.indexOf('?');
  if (qIdx === -1) {
    return { pathname: cleanUrl, queryString: '' };
  }
  return { pathname: cleanUrl.slice(0, qIdx), queryString: cleanUrl.slice(qIdx + 1) };
}

function parseQueryParams(queryString: string): { params: Map<string, string>; error: string | null } {
  if (!queryString) return { params: new Map(), error: null };
  const params = new Map<string, string>();
  const pairs = queryString.split('&');
  for (const pair of pairs) {
    if (!pair) continue;
    const eqIdx = pair.indexOf('=');
    const key = eqIdx === -1 ? decodeURIComponent(pair) : decodeURIComponent(pair.slice(0, eqIdx));
    const value = eqIdx === -1 ? '' : decodeURIComponent(pair.slice(eqIdx + 1));
    if (params.has(key)) {
      return { params: new Map(), error: 'INVALID_QUERY' };
    }
    params.set(key, value);
  }
  return { params, error: null };
}

function isCanonicalUnsignedDecimal(s: string): boolean {
  if (!s) return false;
  if (s[0] === '0') return s.length === 1;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c < 48 || c > 57) return false;
  }
  return true;
}

function isSafeInteger(n: number): boolean {
  return Number.isSafeInteger(n);
}

function validateTaskId(idStr: string): { id: number | null; error: string | null } {
  if (!idStr) return { id: null, error: 'NOT_FOUND' };
  if (idStr[0] === '0') return { id: null, error: 'NOT_FOUND' };
  if (idStr[0] === '+' || idStr[0] === '-') return { id: null, error: 'NOT_FOUND' };
  for (let i = 0; i < idStr.length; i++) {
    const c = idStr.charCodeAt(i);
    if (c < 48 || c > 57) return { id: null, error: 'NOT_FOUND' };
  }
  const id = Number(idStr);
  if (!isSafeInteger(id)) return { id: null, error: 'NOT_FOUND' };
  return { id, error: null };
}

function getContentType(headers: Record<string, string | string[] | undefined>): string | null {
  const ct = headers['content-type'];
  if (!ct) return null;
  const ctStr = Array.isArray(ct) ? ct[0] : ct;
  if (!ctStr) return null;
  const semiIdx = ctStr.indexOf(';');
  const mediaType = semiIdx === -1 ? ctStr : ctStr.slice(0, semiIdx);
  return mediaType.trim().toLowerCase();
}

function matchesRoute(pathname: string): { route: string | null; params: Record<string, string> } {
  if (pathname === '/health') return { route: 'health', params: {} };
  if (pathname === '/tasks') return { route: 'tasks', params: {} };
  if (pathname.startsWith('/tasks/')) {
    const rest = pathname.slice(7);
    if (rest && !rest.includes('/')) {
      return { route: 'tasks-by-id', params: { id: rest } };
    }
  }
  return { route: null, params: {} };
}

export async function handle(req: ApiRequest): Promise<ApiResult> {
  const { pathname, queryString } = parseUrl(req.url);
  const { route, params } = matchesRoute(pathname);
  const method = req.method.toUpperCase();

  if (!route) {
    return { status: 404, body: { error: { code: 'NOT_FOUND' } } };
  }

  if (route === 'health') {
    if (method !== 'GET') {
      return { status: 405, body: { error: { code: 'METHOD_NOT_ALLOWED' } } };
    }
    return { status: 200, body: { ok: true } };
  }

  if (route === 'tasks') {
    if (method === 'GET') {
      const { params: queryParams, error: queryError } = parseQueryParams(queryString);
      if (queryError) {
        return { status: 400, body: { error: { code: 'INVALID_QUERY' } } };
      }

      const unknownKeys = Array.from(queryParams.keys()).filter(k => k !== 'limit' && k !== 'after');
      if (unknownKeys.length > 0) {
        return { status: 400, body: { error: { code: 'INVALID_QUERY' } } };
      }

      let limit = 2;
      if (queryParams.has('limit')) {
        const limitStr = queryParams.get('limit')!;
        if (!isCanonicalUnsignedDecimal(limitStr)) {
          return { status: 400, body: { error: { code: 'INVALID_QUERY' } } };
        }
        limit = Number(limitStr);
        if (limit < 1 || limit > 5) {
          return { status: 400, body: { error: { code: 'INVALID_QUERY' } } };
        }
      }

      let after = 0;
      if (queryParams.has('after')) {
        const afterStr = queryParams.get('after')!;
        if (!isCanonicalUnsignedDecimal(afterStr)) {
          return { status: 400, body: { error: { code: 'INVALID_QUERY' } } };
        }
        after = Number(afterStr);
        if (!isSafeInteger(after)) {
          return { status: 400, body: { error: { code: 'INVALID_QUERY' } } };
        }
      }

      const sortedIds = Array.from(tasks.keys()).sort((a, b) => a - b);
      const eligible = sortedIds.filter(id => id > after);
      const returned = eligible.slice(0, limit);
      const items = returned.map(id => tasks.get(id)!).filter((t): t is Task => t !== undefined);
      const nextAfter = returned.length === limit && eligible.length > limit ? returned[returned.length - 1] : null;

      return { status: 200, body: { items, nextAfter } };
    } else if (method === 'POST') {
      const contentType = getContentType(req.headers);
      if (contentType !== 'application/json') {
        return { status: 415, body: { error: { code: 'UNSUPPORTED_MEDIA_TYPE' } } };
      }

      let parsed: unknown;
      try {
        if (!req.body) throw new Error('empty');
        parsed = JSON.parse(req.body);
      } catch {
        return { status: 400, body: { error: { code: 'INVALID_JSON' } } };
      }

      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
        return { status: 422, body: { error: { code: 'INVALID_INPUT' } } };
      }

      const obj = parsed as Record<string, unknown>;
      const keys = Object.keys(obj);
      if (keys.length !== 1 || !keys.includes('title')) {
        return { status: 422, body: { error: { code: 'INVALID_INPUT' } } };
      }

      const title = obj.title;
      if (typeof title !== 'string') {
        return { status: 422, body: { error: { code: 'INVALID_INPUT' } } };
      }

      const trimmed = title.trim();
      if (trimmed.length === 0 || trimmed.length > 80) {
        return { status: 422, body: { error: { code: 'INVALID_INPUT' } } };
      }

      const id = nextId++;
      tasks.set(id, { id, title: trimmed });
      return { status: 201, body: { id, title: trimmed } };
    } else {
      return { status: 405, body: { error: { code: 'METHOD_NOT_ALLOWED' } } };
    }
  }

  if (route === 'tasks-by-id') {
    if (method !== 'GET') {
      return { status: 405, body: { error: { code: 'METHOD_NOT_ALLOWED' } } };
    }

    const { id, error } = validateTaskId(params.id);
    if (error) {
      return { status: 404, body: { error: { code: 'NOT_FOUND' } } };
    }

    const task = tasks.get(id!);
    if (!task) {
      return { status: 404, body: { error: { code: 'NOT_FOUND' } } };
    }

    return { status: 200, body: { id: task.id, title: task.title } };
  }

  return { status: 404, body: { error: { code: 'NOT_FOUND' } } };
}
