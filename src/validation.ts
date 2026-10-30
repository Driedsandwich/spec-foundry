import ts from 'typescript';
import type { Contract } from './types.js';

// Check harness usage before freezing assertions. These diagnostics never need
// implementation source or test outcomes, so repairs remain spec-only.
export function testArtifactIssues(source: string): string[] {
  const file = ts.createSourceFile('acceptance.test.mjs', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const helpers = new Set<string>();
  const namespaces = new Set<string>();
  const tests = new Set<string>();
  const testNamespaces = new Set<string>();
  for (const statement of file.statements) {
    if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier)) continue;
    const bindings = statement.importClause?.namedBindings;
    if (statement.moduleSpecifier.text === 'node:test') {
      if (statement.importClause?.name) tests.add(statement.importClause.name.text);
      if (bindings && ts.isNamedImports(bindings)) {
        for (const binding of bindings.elements) {
          if (['test', 'it'].includes(binding.propertyName?.text ?? binding.name.text)) tests.add(binding.name.text);
        }
      } else if (bindings && ts.isNamespaceImport(bindings)) testNamespaces.add(bindings.name.text);
      continue;
    }
    if (statement.moduleSpecifier.text !== './helpers.mjs') continue;
    if (bindings && ts.isNamedImports(bindings)) {
      for (const binding of bindings.elements) {
        if (['cli', 'api'].includes(binding.propertyName?.text ?? binding.name.text)) helpers.add(binding.name.text);
      }
    } else if (bindings && ts.isNamespaceImport(bindings)) namespaces.add(bindings.name.text);
  }
  const issues: string[] = [];
  let registrations = 0;
  const visit = (node: ts.Node): void => {
    if (ts.isCallExpression(node)) {
      const expr = node.expression;
      if (ts.isIdentifier(expr) && tests.has(expr.text) || ts.isPropertyAccessExpression(expr) &&
          ts.isIdentifier(expr.expression) && testNamespaces.has(expr.expression.text) && ['test', 'it'].includes(expr.name.text)) {
        registrations++;
        if (node.arguments.some(arg => ts.isObjectLiteralExpression(arg) && arg.properties.some(p =>
          ts.isPropertyAssignment(p) && ['skip', 'todo', 'only'].includes(p.name.getText(file))))) {
          issues.push('Test options skip/todo/only are not allowed; run every acceptance assertion.');
        }
      }
      if (ts.isPropertyAccessExpression(expr) && ts.isIdentifier(expr.expression) && tests.has(expr.expression.text) &&
          ['skip', 'todo', 'only'].includes(expr.name.text)) issues.push('Test skip/todo/only modifiers are not allowed.');
      const helper = ts.isIdentifier(expr) && helpers.has(expr.text) ||
        ts.isPropertyAccessExpression(expr) && ts.isIdentifier(expr.expression) && namespaces.has(expr.expression.text) &&
        ['cli', 'api'].includes(expr.name.text);
      if (helper && !ts.isAwaitExpression(node.parent)) {
        const line = file.getLineAndCharacterOfPosition(node.getStart()).line + 1;
        issues.push(`Line ${line}: ${expr.getText(file)} returns a Promise. Use await in an async test callback before accessing its result.`);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  if (!registrations) issues.push('No executable node:test cases found. Import test (or it) from node:test and register acceptance assertions.');
  return issues;
}

export function passedTestRun(ok: boolean, output: string): boolean {
  const count = (label: string) => Number(output.match(new RegExp(`^# ${label} (\\d+)$`, 'm'))?.[1] ?? 0);
  return ok && count('tests') > 0 && count('pass') === count('tests') &&
    count('fail') === 0 && count('skipped') === 0 && count('todo') === 0 && count('cancelled') === 0;
}

// A separate, immutable smoke suite catches interface mistakes even when the
// independent test writer omits a happy path. It never imports prep tests.
export function contractTests(contract: Contract): string {
  if (contract.kind !== 'cli') return '';
  return `import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { cli } from './helpers.mjs';
const examples = ${JSON.stringify(contract.invocations)};
for (const [index, example] of examples.entries()) {
  test('contract invocation ' + index + ': ' + JSON.stringify(example.args), async t => {
    const cwd = await mkdtemp(join(tmpdir(), 'factory invocation '));
    t.after(() => rm(cwd, { recursive: true, force: true }));
    for (const file of example.files) {
      await mkdir(dirname(join(cwd, file.path)), { recursive: true });
      await writeFile(join(cwd, file.path), file.content);
    }
    const result = await cli(example.args, example.input, { cwd, keepStdinOpen: ${contract.inputMode !== 'stdin'} });
    assert.equal(result.signal, null);
    assert.equal(result.code, example.code, result.stderr);
  });
}
`;
}
