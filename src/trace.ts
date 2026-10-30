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
  let message = error instanceof Error ? error.message : String(error);
  for (const [key, value] of Object.entries(process.env)) {
    if (/(KEY|TOKEN|SECRET|PASSWORD)/.test(key) && value && value.length >= 6) {
      message = message.split(value).join('[redacted]');
    }
  }
  return message.slice(0, 2000);
}
