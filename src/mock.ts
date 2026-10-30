import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { ModelMessageItem, SemanticEvent, TokenUsage, InputTokenDetails, OutputTokenDetails,
  type InferenceInput, type InferenceOutput, type InferenceRunner } from '@mozaik-ai/core';
import { cliMain, httpMain } from './templates.js';
import type { Contract, Task } from './types.js';
import { failedTests } from './arbitration.js';

export class MockRunner implements InferenceRunner {
  active = 0;
  peak = 0;
  private failedOnce = false;
  constructor(private spec: string, private fault: string, private taskFor: (id: string) => Task | undefined) {}
  async run(input: InferenceInput): Promise<InferenceOutput> {
    this.peak = Math.max(this.peak, ++this.active);
    try {
      await new Promise(resolve => setTimeout(resolve, 50));
      const task = this.taskFor(input.context.id);
      if (!task) throw new Error('Mock task missing');
      if (this.fault === 'provider' && !this.failedOnce) {
        this.failedOnce = true; throw Object.assign(new Error('Injected mock 429'), { status: 429 });
      }
      let fixture: string | undefined;
      for (const name of ['number-stats', 'temperature-api']) {
        const original = await readFile(new URL(`../fixtures/mock/${name}/spec.md`, import.meta.url), 'utf8');
        const hash = (s: string) => createHash('sha256').update(s.trim().replace(/\r\n/g, '\n')).digest('hex');
        if (hash(original) === hash(this.spec)) fixture = name;
      }
      if (!fixture) throw new Error('Mock supports only the unchanged Number Stats and Temperature Converter demo specs; use live for unseen specs');
      const kind = fixture === 'number-stats' ? 'cli' : 'http';
      let answer: unknown;
      if (task.role === 'planner') {
        const contract: Contract = { kind, name: fixture,
          inputMode: kind === 'cli' ? 'stdin' : 'none',
          invocations: kind === 'cli' ? [{ args: ['stats'], input: '[1,2]', files: [], code: 0 }] : [],
          commands: kind === 'cli' ? ['stats reads UTF-8 stdin; validate arguments before stdin'] : [],
          flags: kind === 'cli' ? ['--pretty exactly once; no other arguments'] : [],
          routes: kind === 'http' ? ['GET /health', 'POST /convert', '405 known path wrong method; 404 unknown; ignore queries'] : [],
          ports: kind === 'http' ? ['PORT default 3000; 0 ephemeral; bind 127.0.0.1; JSON ready line'] : [],
          exitCodes: kind === 'cli' ? ['0 success', '2 USAGE', '3 INVALID_JSON or INVALID_INPUT'] : [],
          formats: ['JSON; exact fields and error codes from spec', 'No extra stdout diagnostics'],
          requirements: [this.spec] };
        answer = contract;
      } else if (task.role === 'arbiter') {
        answer = { decisions: failedTests(task.prompt.split('DIAGNOSTICS:\n')[1] ?? '').map(testName => ({
          testName, verdict: this.fault.startsWith('test-') ? 'test' : 'code',
          specQuote: kind === 'cli' ? '{"count":4,"sum":4,"min":-2,"max":3}' : 'POST /convert',
          reason: this.fault.startsWith('test-') ? 'Test expects sum 5; the spec example explicitly requires sum 4.' : 'The implementation disagrees with the specified result.',
          repair: this.fault.startsWith('test-') ? 'Change only the incorrect expected sum from 5 to 4.' : 'Restore the arithmetic required by the spec.',
        })) };
      } else {
        const path = task.role === 'test-writer' ? 'tests/acceptance.test.mjs' :
          task.role === 'builder-domain' ? 'src/domain.ts' : 'src/main.ts';
        let content = task.role === 'builder-interface' ? (kind === 'cli' ? cliMain : httpMain) :
          await readFile(new URL(`../fixtures/mock/${fixture}/${task.role === 'test-writer' ? 'acceptance.test.mjs' : 'domain.ts'}`, import.meta.url), 'utf8');
        if (task.role === 'builder-domain') {
          if (this.fault === 'permanent' || (this.fault === 'type' && task.round === 0)) content += '\nconst injectedFailure: number = "bad";\n';
          if (this.fault === 'behavior' && task.round === 0) {
            content = kind === 'cli' ? content.replace('a + b, 0)', 'a + b, 1)') : content.replace('* 9 / 5 + 32', '* 9 / 5 + 31');
          }
        }
        if (task.role === 'test-writer' && (this.fault === 'test-permanent' || this.fault === 'test-contradiction' && task.round === 0)) {
          content = content.replace('count:4,sum:4', 'count:4,sum:5');
        }
        answer = { files: [{ path, content }] };
      }
      const text = this.fault === 'malformed' && task.role === 'planner' && task.round === 0 ? '{broken' : JSON.stringify(answer);
      return { items: [ModelMessageItem.rehydrate({ text })],
        tokenUsage: new TokenUsage(100, 100, 200, new InputTokenDetails(0), new OutputTokenDetails(0)),
        rowResponse: { mock: true } };
    } finally { this.active--; }
  }
  async *stream(input: InferenceInput): AsyncGenerator<SemanticEvent> {
    yield SemanticEvent.create('inference.output', input.model, await this.run(input));
  }
}
