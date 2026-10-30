import type { ApiRequest, ApiResult } from './protocol.js';
const fail = (status: number, code: string): ApiResult => ({ status, body: { error: { code } } });
export async function handle(req: ApiRequest): Promise<ApiResult> {
  const path = req.url.split('?')[0];
  if (path !== '/health' && path !== '/convert') return fail(404, 'NOT_FOUND');
  if ((path === '/health' && req.method !== 'GET') || (path === '/convert' && req.method !== 'POST')) {
    return fail(405, 'METHOD_NOT_ALLOWED');
  }
  if (path === '/health') return { status: 200, body: { ok: true } };
  if (String(req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase() !== 'application/json') {
    return fail(415, 'UNSUPPORTED_MEDIA_TYPE');
  }
  let v: any;
  try { v = JSON.parse(req.body); } catch { return fail(400, 'INVALID_JSON'); }
  if (!v || typeof v !== 'object' || Array.isArray(v) || Object.keys(v).sort().join(',') !== 'from,to,value' ||
    typeof v.value !== 'number' || !Number.isFinite(v.value) || Math.abs(v.value) > 1_000_000 ||
    !['C', 'F'].includes(v.from) || !['C', 'F'].includes(v.to)) return fail(422, 'INVALID_INPUT');
  const value = v.from === v.to ? v.value : v.from === 'C' ? v.value * 9 / 5 + 32 : (v.value - 32) * 5 / 9;
  return { status: 200, body: { value, unit: v.to } };
}
