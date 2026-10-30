import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export function analyzeTrace(rows) {
  const tasks = rows.filter(r => r.event === 'task.end');
  const overlaps = [];
  for (let a = 0; a < tasks.length; a++) for (let b = a + 1; b < tasks.length; b++) {
    const left = tasks[a], right = tasks[b];
    if (!left.loopId || !right.loopId || left.runId !== right.runId) continue;
    const ms = Math.min(Date.parse(left.endTime), Date.parse(right.endTime)) -
      Math.max(Date.parse(left.startTime), Date.parse(right.startTime));
    if (ms > 0) overlaps.push({ left: left.taskId, right: right.taskId, overlapMs: ms });
  }
  return { tasks, overlaps };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const file = process.argv[2];
  if (!file) { console.error('Usage: npm run trace -- <trace.jsonl>'); process.exitCode = 2; }
  else {
    const rows = readFileSync(file, 'utf8').trim().split('\n').map(line => JSON.parse(line));
    const { tasks, overlaps } = analyzeTrace(rows);
    console.log(rows[0]?.mock ? 'MOCK TRACE — synthetic usage, zero provider cost' : 'LIVE TRACE — estimates use configured rates; unknown is not zero');
    console.table(tasks.map(r => ({ task: r.taskId, agent: r.agent, loop: r.loopId,
      model: r.model, start: r.startTime, end: r.endTime,
      ms: Date.parse(r.endTime) - Date.parse(r.startTime),
      input: r.usage?.inputTokens ?? '?', output: r.usage?.outputTokens ?? '?',
      estimatedUSD: r.estimatedCostUsd === null ? 'unknown' : r.estimatedCostUsd.toFixed(6), status: r.status })));
    console.log('Overlapping agent loops:'); console.table(overlaps);
    console.log('Local integration tasks (no model cost):');
    console.table(rows.filter(r => r.event === 'command.end').map(r => ({ task: r.taskId,
      start: r.startTime, end: r.endTime, ms: Date.parse(r.endTime) - Date.parse(r.startTime),
      status: r.ok ? 'passed' : r.timedOut ? 'timeout' : 'failed', estimatedUSD: 0 })));
    console.log(`Tasks: ${tasks.length}; overlapping pairs: ${overlaps.length}`);
  }
}
