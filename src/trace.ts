import { appendFileSync } from 'node:fs';
import type { InferenceOutput } from '@mozaik-ai/core';

export type Usage = Pick<NonNullable<InferenceOutput['tokenUsage']>, 'inputTokens' | 'outputTokens' | 'totalTokens'> | null;
export interface Span {
  taskId: string; agent: string; loopId: string | null; model: string;
  startTime: string; endTime: string | null; usage: Usage; estimatedCostUsd: number | null;
}
export class Trace {
  constructor(readonly path: string, readonly runId: string, readonly mock: boolean) {}
  write(event: string, fields: Partial<Span> & Record<string, unknown> = {}): void {
    appendFileSync(this.path, JSON.stringify({
      runId: this.runId, taskId: 'run', agent: 'integrator', loopId: null,
      model: 'local', startTime: new Date().toISOString(), endTime: null,
      usage: null, estimatedCostUsd: 0, mock: this.mock, event, ...fields,
    }) + '\n');
  }
}
export function errorMessage(error: unknown): string {
  return sanitizeText(error instanceof Error ? error.message : String(error)).slice(0, 2000);
}

function sanitizeText(value: string): string {
  let message = value;
  for (const [key, value] of Object.entries(process.env)) {
    if (/(KEY|TOKEN|SECRET|PASSWORD|COOKIE|AUTHORIZATION)/i.test(key) && value && value.length >= 6) {
      message = message.split(value).join('[redacted]');
    }
  }
  return message
    .replace(/\bBearer\s+[^\s,"']+/gi, 'Bearer [redacted]')
    .replace(/\bsk-[a-zA-Z0-9_-]+/g, '[redacted]')
    .replace(/((?:api[_-]?key|token|secret|password|authorization|cookie)["']?\s*[:=]\s*["']?)[^\s,"';}]+/gi, '$1[redacted]');
}

function sanitizedBody(value: unknown): string {
  const seen = new Set<object>();
  const visit = (item: unknown, depth: number): unknown => {
    if (typeof item === 'string') return sanitizeText(item).slice(0, 4000);
    if (item === null || typeof item === 'number' || typeof item === 'boolean') return item;
    if (typeof item !== 'object') return String(item);
    if (seen.has(item)) return '[circular]';
    if (depth >= 6) return '[truncated]';
    seen.add(item);
    if (Array.isArray(item)) return item.slice(0, 40).map(v => visit(v, depth + 1));
    return Object.fromEntries(Object.entries(item).slice(0, 40).map(([key, v]) => [key,
      /key|token|secret|password|authorization|cookie/i.test(key) ? '[redacted]' : visit(v, depth + 1)]));
  };
  const body = visit(value, 0);
  return sanitizeText(typeof body === 'string' ? body : JSON.stringify(body)).slice(0, 4000);
}

// SDKs may wrap their HTTP errors in causes. Do not serialize the error itself:
// it can contain request headers, credentials, and the full input prompt.
export function providerErrorDetails(error: unknown): { httpStatus: number | null; errorBody: string | null } {
  const seen = new Set<object>();
  let current = error;
  let httpStatus: number | null = null;
  let errorBody: string | null = null;
  let messageBody: string | null = null;
  for (let depth = 0; depth < 8 && current && typeof current === 'object' && !seen.has(current); depth++) {
    seen.add(current);
    const item = current as Record<string, unknown>;
    const response = item.response && typeof item.response === 'object' ? item.response as Record<string, unknown> : undefined;
    const rawStatus = item.status ?? item.statusCode ?? response?.status ?? item.code;
    const status = typeof rawStatus === 'number' ? rawStatus :
      typeof rawStatus === 'string' && /^\d{3}$/.test(rawStatus) ? Number(rawStatus) : null;
    if (status !== null && Number.isInteger(status) && status >= 100 && status <= 599) {
      httpStatus ??= status;
      // Google GenAI's ApiError keeps the response JSON in message, not body.
      if (messageBody === null && typeof item.message === 'string') {
        let message: unknown = item.message;
        try { message = JSON.parse(item.message); } catch { /* Plain-text HTTP error. */ }
        messageBody = sanitizedBody(message);
      }
    }
    const body = item.error ?? item.errorBody ?? item.body ?? response?.data ?? response?.body;
    if (body !== undefined && body !== null && errorBody === null) errorBody = sanitizedBody(body);
    current = item.cause;
  }
  return { httpStatus, errorBody: errorBody ?? messageBody };
}
