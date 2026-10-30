import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';

const cell = value => String(value ?? 'unknown').replace(/[\r\n]+/g, ' ').replace(/\|/g, '\\|').replace(/</g, '&lt;');
const seconds = (start, end) => {
  const duration = Date.parse(end) - Date.parse(start);
  return Number.isFinite(duration) && duration >= 0 ? (duration / 1000).toFixed(3) : 'unknown';
};
const cost = value => typeof value === 'number' && Number.isFinite(value) && value >= 0 ? `$${value.toFixed(6)}` : 'unknown';
const check = value => value === true ? 'passed' : value === false ? 'not passed' : 'unknown';

async function readRows(path, warnings, label) {
  try {
    const rows = [];
    for (const line of (await readFile(path, 'utf8')).split('\n').filter(line => line.trim())) {
      try {
        const row = JSON.parse(line);
        if (!row || typeof row !== 'object' || Array.isArray(row)) throw new Error('Invalid row');
        rows.push(row);
      } catch { warnings.push(`${label}: unreadable record; valid records retained.`); }
    }
    return rows;
  } catch (error) {
    warnings.push(`${label}: ${error.code === 'ENOENT' ? 'not recorded' : 'unavailable'}.`);
    return [];
  }
}

// Summarize only recorded evidence. A zero wrapper exit alone is not a test pass.
export async function writeHiddenSummary({ cwd, spec, outdir, invocationId, exitCode }) {
  const warnings = [];
  const trace = await readRows(join(outdir, '.factory/trace.jsonl'), warnings, 'Trace');
  const traceIncomplete = warnings.length > 0;
  const wrapper = (await readRows(join(cwd, 'HUMAN_STEPS.jsonl'), warnings, 'Wrapper log'))
    .filter(row => row.invocationId === invocationId);
  const human = await readRows(join(outdir, '.factory/human-steps.jsonl'), warnings, 'Factory human-step log');
  const end = traceIncomplete ? undefined : trace.findLast(row => row.event === 'run.end');
  const exclusions = Array.isArray(end?.excludedTests) ? end.excludedTests : undefined;
  const start = trace.find(row => row.event === 'run.start');
  const tasks = new Map();
  for (const row of trace) {
    if (row.event === 'task.start' || row.event === 'task.end') tasks.set(row.taskId, row);
  }
  const lines = [
    `## Hidden task: ${cell(basename(spec))}`, '',
    `- Factory process exit: ${exitCode}. Recorded outcome: ${cell(end?.status)}.`,
    `- Final build: ${check(end?.buildable)}. Generated checks${exclusions?.length ? ' after exclusions' : ''}: ${check(end?.testsPassed)} (acceptance tests and any planner-derived contract examples).`,
    `- Excluded generated tests: ${exclusions?.length ?? 'unknown (not recorded)'}.${exclusions?.length ? ' A pass applies only to remaining checks, not all original assertions.' : ''}`,
    '- Organizer hidden tests: unknown; not run by this command.',
    `- Factory elapsed time: ${seconds(start?.startTime, end?.endTime)} seconds.`,
    `- Estimated run cost: ${cost(end?.estimatedSpentUsd)}. Includes retained allowances for unknown attempts; not a billing total.`,
    `- Mode: ${start?.mock === true ? 'mock; synthetic usage, zero provider cost' : start?.mock === false ? 'live; configured-rate estimates, not billing totals' : 'unknown'}.`,
    '- Unknown task cost is not zero. Task times can overlap; do not sum them as wall time.',
  ];
  if (exclusions?.length) {
    lines.push('', '### Excluded generated tests', '',
      'Recorded arbiter decisions are retained in `.factory/adjudications.json`; the original excluded tests remain in the output.', '',
      '| Test | Reason | Spec evidence |', '| --- | --- | --- |');
    for (const decision of exclusions) lines.push(`| ${cell(decision?.testName)} | ${cell(decision?.reason)} | ${cell(decision?.specQuote)} |`);
  }
  lines.push('', '### Task cost and time', '',
    '| Task | Agent | Model | Status | Seconds | Estimated USD |',
    '| --- | --- | --- | --- | ---: | ---: |',
  );
  for (const row of tasks.values()) {
    const finished = row.event === 'task.end';
    lines.push(`| ${cell(row.taskId)} | ${cell(row.agent)} | ${cell(row.model)} | ${cell(finished ? row.status : 'incomplete')} | ${seconds(row.startTime, finished ? row.endTime : undefined)} | ${finished ? cost(row.estimatedCostUsd) : 'unknown'} |`);
  }
  if (!tasks.size) lines.push('| No task records | unknown | unknown | unknown | unknown | unknown |');
  lines.push('', '### Local command outcomes (exit status only)', '',
    '| Command task | Outcome | Seconds |', '| --- | --- | ---: |');
  const commands = trace.filter(row => row.event === 'command.end');
  for (const row of commands) lines.push(`| ${cell(row.taskId)} | ${row.timedOut ? 'timeout' : check(row.ok)} | ${seconds(row.startTime, row.endTime)} |`);
  if (!commands.length) lines.push('| No command records | unknown | unknown |');
  lines.push('', '### Logged human and automation steps', '',
    'Wrapper lifecycle and factory invocation records may describe the same operator command; they are not separate human interventions. Only logged activity is shown.', '',
    '| Source | Time | Actor | Action | Note |', '| --- | --- | --- | --- | --- |');
  for (const [source, rows] of [['wrapper', wrapper], ['factory', human]]) {
    for (const row of rows) lines.push(`| ${source} | ${cell(row.time)} | ${cell(row.actor)} | ${cell(row.action)} | ${cell(row.note ?? '')} |`);
  }
  if (!wrapper.length && !human.length) lines.push('| No step records | unknown | unknown | unknown | |');
  if (warnings.length) lines.push('', ...[...new Set(warnings)].map(warning => `- Evidence warning: ${warning}`));
  lines.push('', 'Evidence: `.factory/trace.jsonl`, `.factory/human-steps.jsonl`, and invocation-scoped entries in root `HUMAN_STEPS.jsonl`.', '');
  const markdown = lines.join('\n');
  await mkdir(join(outdir, '.factory'), { recursive: true });
  await writeFile(join(outdir, '.factory/hidden-summary.md'), markdown, { flag: 'wx' });
  return markdown;
}
