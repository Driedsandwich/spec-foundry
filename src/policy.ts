import { SemanticEvent, type InferenceInput, type InferenceOutput, type InferenceRunner } from '@mozaik-ai/core';
import { roleConfig, type Config } from './config.js';
import { errorMessage, providerErrorDetails, Trace } from './trace.js';
import type { Task } from './types.js';

const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

// Slots are claimed synchronously. A timed-out provider retains its slot until it settles.
export class AdmissionGate {
  active = 0;
  peak = 0;
  private starts: number[] = [];
  constructor(readonly concurrency: number, readonly rpm: number, readonly windowMs = 60_000) {}
  async acquire(check: () => void): Promise<() => void> {
    for (;;) {
      check();
      const now = Date.now();
      this.starts = this.starts.filter(t => t > now - this.windowMs);
      if (this.active < this.concurrency && this.starts.length < this.rpm) {
        this.starts.push(now);
        this.active++;
        this.peak = Math.max(this.peak, this.active);
        return () => { this.active--; };
      }
      await sleep(Math.min(25, this.windowMs));
    }
  }
}

export class PolicyRunner implements InferenceRunner {
  readonly gate: AdmissionGate;
  calls = 0;
  spentUsd = 0;
  reservedUsd = 0;
  stopped?: string;
  readonly costs = new Map<string, { usd: number; unknown: boolean; input: number; output: number; total: number }>();
  constructor(private inner: InferenceRunner, readonly config: Config, private trace: Trace,
    private taskFor: (contextId: string) => Task | undefined) {
    this.gate = new AdmissionGate(config.concurrency, config.rpm);
  }
  stop(reason: string): void { this.stopped ??= reason; }
  private check(task?: Task): void {
    if (this.stopped) throw new Error(this.stopped);
    if (task && task.status !== 'running') throw new Error('Task is no longer running');
    if (this.calls >= this.config.maxCalls) throw new Error('Provider call budget exhausted');
  }
  async run(input: InferenceInput): Promise<InferenceOutput> {
    const task = this.taskFor(input.context.id);
    const rates = roleConfig(this.config, task?.role);
    const totals = this.costs.get(input.context.id) ?? { usd: 0, unknown: false, input: 0, output: 0, total: 0 };
    this.costs.set(input.context.id, totals);
    for (let attempt = 0; ; attempt++) {
      const release = await this.gate.acquire(() => this.check(task));
      // UTF-8 bytes are a conservative input allowance, not a tokenizer measurement.
      const inputAllowance = Buffer.byteLength(JSON.stringify(input.context.getItems()));
      const reserve = this.config.mode === 'mock' ? 0 :
        (inputAllowance * rates.inputRate + this.config.maxOutputTokens * rates.outputRate) / 1e6;
      try {
        this.check(task);
        if (this.spentUsd + this.reservedUsd + reserve > this.config.maxUsd) {
          throw new Error('Estimated USD budget exhausted before admission');
        }
        this.calls++;
        this.reservedUsd += reserve;
      } catch (error) { release(); throw error; }
      const startTime = new Date().toISOString();
      let timer: ReturnType<typeof setTimeout> | undefined;
      let usage: InferenceOutput['tokenUsage'];
      let cost: number | null = null;
      let failure: string | undefined;
      let httpStatus: number | null = null;
      let errorBody: string | null = null;
      let timedOut = false;
      try {
        const pending = Promise.resolve().then(() => this.inner.run(input)).finally(release);
        const output = await Promise.race([pending, new Promise<never>((_, reject) => {
          timer = setTimeout(() => {
            timedOut = true;
            this.stop('Provider timeout: stopped further admission; in-flight cost is unknown');
            reject(new Error(this.stopped));
          }, this.config.taskTimeoutMs);
        })]);
        usage = output.tokenUsage;
        // Mozaik maps Gemini's candidate and thought counts into separate fields.
        const billableOutput = usage ? usage.outputTokens + (this.config.provider === 'gemini' ? usage.outputTokenDetails.reasoning_tokens : 0) : 0;
        cost = this.config.mode === 'mock' ? 0 : usage ?
          (usage.inputTokens * rates.inputRate + billableOutput * rates.outputRate) / 1e6 : null;
        if (usage) {
          totals.input += usage.inputTokens;
          totals.output += usage.outputTokens;
          totals.total += usage.totalTokens;
        }
        if (cost === null) totals.unknown = true;
        else totals.usd += cost;
        // Unknown-usage attempts retain their allowance instead of silently costing zero.
        this.spentUsd += cost ?? reserve;
        if (this.spentUsd + this.reservedUsd - reserve >= this.config.maxUsd && this.config.mode === 'live') {
          this.stop('Estimated USD budget reached');
        }
        return output;
      } catch (error) {
        failure = errorMessage(error);
        ({ httpStatus, errorBody } = providerErrorDetails(error));
        totals.unknown = this.config.mode !== 'mock' || totals.unknown;
        this.spentUsd += reserve;
        if (timedOut || attempt >= this.config.retries ||
          !(httpStatus === 429 || (httpStatus !== null && httpStatus >= 500 && httpStatus <= 599))) throw error;
      } finally {
        clearTimeout(timer);
        this.reservedUsd -= reserve;
        this.trace.write('provider.attempt', {
          taskId: task?.id ?? input.context.id, agent: task?.role ?? 'unknown', loopId: task?.loopId ?? null,
          model: input.model, startTime, endTime: new Date().toISOString(), attempt: attempt + 1,
          usage: usage ?? null, estimatedCostUsd: this.config.mode === 'mock' ? 0 : cost,
          reservedCostUsd: reserve, error: failure, httpStatus, errorBody, timedOut,
        });
      }
      await sleep(Math.min(2000, 100 * 2 ** attempt));
    }
  }
  async *stream(input: InferenceInput): AsyncGenerator<SemanticEvent> {
    yield SemanticEvent.create('inference.output', input.model, await this.run(input));
  }
}
