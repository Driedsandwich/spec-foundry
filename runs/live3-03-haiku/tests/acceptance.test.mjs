import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cli} from './helpers.mjs';
import {mkdtemp, writeFile, readFile, rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';

test('merge with valid base and patch', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'cfg-'));
  try {
    const basePath = join(dir, 'base.json');
    const patchPath = join(dir, 'patch.json');
    const outPath = join(dir, 'out.json');
    await writeFile(basePath, '{"a":1,"b":{"x":1},"c":3}');
    await writeFile(patchPath, '{"b":{"y":2},"c":null}');
    const result = await cli(['merge', '--base', basePath, '--patch', patchPath, '--out', outPath]);
    assert.equal(result.code, 0);
    assert.equal(result.stderr, '');
    assert.equal(result.stdout, '{"written":true}\n');
    const output = await readFile(outPath, 'utf-8');
    assert.equal(output, '{"a":1,"b":{"y":2}}\n');
  } finally {
    await rm(dir, {recursive: true});
  }
});

test('merge with flags in different order', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'cfg-'));
  try {
    const basePath = join(dir, 'base.json');
    const patchPath = join(dir, 'patch.json');
    const outPath = join(dir, 'out.json');
    await writeFile(basePath, '{"x":1}');
    await writeFile(patchPath, '{"y":2}');
    const result = await cli(['merge', '--out', outPath, '--base', basePath, '--patch', patchPath]);
    assert.equal(result.code, 0);
    assert.equal(result.stderr, '');
    assert.equal(result.stdout, '{"written":true}\n');
    const output = await readFile(outPath, 'utf-8');
    assert.equal(output, '{"x":1,"y":2}\n');
  } finally {
    await rm(dir, {recursive: true});
  }
});

test('merge with path containing spaces', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'cfg-'));
  try {
    const basePath = join(dir, 'my base.json');
    const patchPath = join(dir, 'my patch.json');
    const outPath = join(dir, 'my out.json');
    await writeFile(basePath, '{"a":1}');
    await writeFile(patchPath, '{"b":2}');
    const result = await cli(['merge', '--base', basePath, '--patch', patchPath, '--out', outPath]);
    assert.equal(result.code, 0);
    assert.equal(result.stdout, '{"written":true}\n');
    const output = await readFile(outPath, 'utf-8');
    assert.deepEqual(JSON.parse(output), {a: 1, b: 2});
  } finally {
    await rm(dir, {recursive: true});
  }
});

test('merge replaces base value wholesale', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'cfg-'));
  try {
    const basePath = join(dir, 'base.json');
    const patchPath = join(dir, 'patch.json');
    const outPath = join(dir, 'out.json');
    await writeFile(basePath, '{"a":{"x":1,"y":2}}');
    await writeFile(patchPath, '{"a":{"z":3}}');
    const result = await cli(['merge', '--base', basePath, '--patch', patchPath, '--out', outPath]);
    assert.equal(result.code, 0);
    const output = await readFile(outPath, 'utf-8');
    assert.equal(output, '{"a":{"z":3}}\n');
  } finally {
    await rm(dir, {recursive: true});
  }
});

test('merge null value deletes key', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'cfg-'));
  try {
    const basePath = join(dir, 'base.json');
    const patchPath = join(dir, 'patch.json');
    const outPath = join(dir, 'out.json');
    await writeFile(basePath, '{"a":1,"b":2,"c":3}');
    await writeFile(patchPath, '{"b":null}');
    const result = await cli(['merge', '--base', basePath, '--patch', patchPath, '--out', outPath]);
    assert.equal(result.code, 0);
    const output = await readFile(outPath, 'utf-8');
    assert.equal(output, '{"a":1,"c":3}\n');
  } finally {
    await rm(dir, {recursive: true});
  }
});

test('merge with empty patch', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'cfg-'));
  try {
    const basePath = join(dir, 'base.json');
    const patchPath = join(dir, 'patch.json');
    const outPath = join(dir, 'out.json');
    await writeFile(basePath, '{"a":1,"b":2}');
    await writeFile(patchPath, '{}');
    const result = await cli(['merge', '--base', basePath, '--patch', patchPath, '--out', outPath]);
    assert.equal(result.code, 0);
    const output = await readFile(outPath, 'utf-8');
    assert.equal(output, '{"a":1,"b":2}\n');
  } finally {
    await rm(dir, {recursive: true});
  }
});

test('merge deletes missing key is no-op', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'cfg-'));
  try {
    const basePath = join(dir, 'base.json');
    const patchPath = join(dir, 'patch.json');
    const outPath = join(dir, 'out.json');
    await writeFile(basePath, '{"a":1}');
    await writeFile(patchPath, '{"b":null}');
    const result = await cli(['merge', '--base', basePath, '--patch', patchPath, '--out', outPath]);
    assert.equal(result.code, 0);
    const output = await readFile(outPath, 'utf-8');
    assert.equal(output, '{"a":1}\n');
  } finally {
    await rm(dir, {recursive: true});
  }
});

test('merge sorts output keys lexicographically', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'cfg-'));
  try {
    const basePath = join(dir, 'base.json');
    const patchPath = join(dir, 'patch.json');
    const outPath = join(dir, 'out.json');
    await writeFile(basePath, '{"z":1,"a":2,"m":3}');
    await writeFile(patchPath, '{"b":4}');
    const result = await cli(['merge', '--base', basePath, '--patch', patchPath, '--out', outPath]);
    assert.equal(result.code, 0);
    const output = await readFile(outPath, 'utf-8');
    assert.equal(output, '{"a":2,"b":4,"m":3,"z":1}\n');
  } finally {
    await rm(dir, {recursive: true});
  }
});

test('merge special keys as ordinary data', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'cfg-'));
  try {
    const basePath = join(dir, 'base.json');
    const patchPath = join(dir, 'patch.json');
    const outPath = join(dir, 'out.json');
    await writeFile(basePath, '{"__proto__":1,"constructor":2,"toString":3}');
    await writeFile(patchPath, '{"__proto__":10,"constructor":null}');
    const result = await cli(['merge', '--base', basePath, '--patch', patchPath, '--out', outPath]);
    assert.equal(result.code, 0);
    const output = await readFile(outPath, 'utf-8');
    assert.deepEqual(JSON.parse(output), {__proto__: 10, toString: 3});
  } finally {
    await rm(dir, {recursive: true});
  }
});

test('merge replaces existing output file', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'cfg-'));
  try {
    const basePath = join(dir, 'base.json');
    const patchPath = join(dir, 'patch.json');
    const outPath = join(dir, 'out.json');
    await writeFile(basePath, '{"a":1}');
    await writeFile(patchPath, '{"b":2}');
    await writeFile(outPath, '{"old":"data"}');
    const result = await cli(['merge', '--base', basePath, '--patch', patchPath, '--out', outPath]);
    assert.equal(result.code, 0);
    const output = await readFile(outPath, 'utf-8');
    assert.equal(output, '{"a":1,"b":2}\n');
  } finally {
    await rm(dir, {recursive: true});
  }
});

test('merge missing base flag', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'cfg-'));
  try {
    const patchPath = join(dir, 'patch.json');
    const outPath = join(dir, 'out.json');
    await writeFile(patchPath, '{}');
    const result = await cli(['merge', '--patch', patchPath, '--out', outPath]);
    assert.equal(result.code, 2);
    assert.equal(result.stdout, '');
    assert.deepEqual(JSON.parse(result.stderr), {error: {code: 'USAGE'}});
  } finally {
    await rm(dir, {recursive: true});
  }
});

test('merge missing patch flag', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'cfg-'));
  try {
    const basePath = join(dir, 'base.json');
    const outPath = join(dir, 'out.json');
    await writeFile(basePath, '{}');
    const result = await cli(['merge', '--base', basePath, '--out', outPath]);
    assert.equal(result.code, 2);
    assert.equal(result.stdout, '');
    assert.deepEqual(JSON.parse(result.stderr), {error: {code: 'USAGE'}});
  } finally {
    await rm(dir, {recursive: true});
  }
});

test('merge missing out flag', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'cfg-'));
  try {
    const basePath = join(dir, 'base.json');
    const patchPath = join(dir, 'patch.json');
    await writeFile(basePath, '{}');
    await writeFile(patchPath, '{}');
    const result = await cli(['merge', '--base', basePath, '--patch', patchPath]);
    assert.equal(result.code, 2);
    assert.equal(result.stdout, '');
    assert.deepEqual(JSON.parse(result.stderr), {error: {code: 'USAGE'}});
  } finally {
    await rm(dir, {recursive: true});
  }
});

test('merge repeated base flag', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'cfg-'));
  try {
    const basePath = join(dir, 'base.json');
    const patchPath = join(dir, 'patch.json');
    const outPath = join(dir, 'out.json');
    await writeFile(basePath, '{}');
    await writeFile(patchPath, '{}');
    const result = await cli(['merge', '--base', basePath, '--base', basePath, '--patch', patchPath, '--out', outPath]);
    assert.equal(result.code, 2);
    assert.equal(result.stdout, '');
    assert.deepEqual(JSON.parse(result.stderr), {error: {code: 'USAGE'}});
  } finally {
    await rm(dir, {recursive: true});
  }
});

test('merge repeated patch flag', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'cfg-'));
  try {
    const basePath = join(dir, 'base.json');
    const patchPath = join(dir, 'patch.json');
    const outPath = join(dir, 'out.json');
    await writeFile(basePath, '{}');
    await writeFile(patchPath, '{}');
    const result = await cli(['merge', '--base', basePath, '--patch', patchPath, '--patch', patchPath, '--out', outPath]);
    assert.equal(result.code, 2);
    assert.equal(result.stdout, '');
    assert.deepEqual(JSON.parse(result.stderr), {error: {code: 'USAGE'}});
  } finally {
    await rm(dir, {recursive: true});
  }
});

test('merge repeated out flag', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'cfg-'));
  try {
    const basePath = join(dir, 'base.json');
    const patchPath = join(dir, 'patch.json');
    const outPath = join(dir, 'out.json');
    await writeFile(basePath, '{}');
    await writeFile(patchPath, '{}');
    const result = await cli(['merge', '--base', basePath, '--patch', patchPath, '--out', outPath, '--out', outPath]);
    assert.equal(result.code, 2);
    assert.equal(result.stdout, '');
    assert.deepEqual(JSON.parse(result.stderr), {error: {code: 'USAGE'}});
  } finally {
    await rm(dir, {recursive: true});
  }
});

test('merge missing value for flag', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'cfg-'));
  try {
    const patchPath = join(dir, 'patch.json');
    const outPath = join(dir, 'out.json');
    await writeFile(patchPath, '{}');
    const result = await cli(['merge', '--base', '--patch', patchPath, '--out', outPath]);
    assert.equal(result.code, 2);
    assert.equal(result.stdout, '');
    assert.deepEqual(JSON.parse(result.stderr), {error: {code: 'USAGE'}});
  } finally {
    await rm(dir, {recursive: true});
  }
});

test('merge extra positional argument', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'cfg-'));
  try {
    const basePath = join(dir, 'base.json');
    const patchPath = join(dir, 'patch.json');
    const outPath = join(dir, 'out.json');
    await writeFile(basePath, '{}');
    await writeFile(patchPath, '{}');
    const result = await cli(['merge', '--base', basePath, '--patch', patchPath, '--out', outPath, 'extra']);
    assert.equal(result.code, 2);
    assert.equal(result.stdout, '');
    assert.deepEqual(JSON.parse(result.stderr), {error: {code: 'USAGE'}});
  } finally {
    await rm(dir, {recursive: true});
  }
});

test('merge base and patch same path', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'cfg-'));
  try {
    const basePath = join(dir, 'same.json');
    const outPath = join(dir, 'out.json');
    await writeFile(basePath, '{}');
    const result = await cli(['merge', '--base', basePath, '--patch', basePath, '--out', outPath]);
    assert.equal(result.code, 2);
    assert.equal(result.stdout, '');
    assert.deepEqual(JSON.parse(result.stderr), {error: {code: 'USAGE'}});
  } finally {
    await rm(dir, {recursive: true});
  }
});

test('merge base and out same path', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'cfg-'));
  try {
    const basePath = join(dir, 'same.json');
    const patchPath = join(dir, 'patch.json');
    await writeFile(basePath, '{}');
    await writeFile(patchPath, '{}');
    const result = await cli(['merge', '--base', basePath, '--patch', patchPath, '--out', basePath]);
    assert.equal(result.code, 2);
    assert.equal(result.stdout, '');
    assert.deepEqual(JSON.parse(result.stderr), {error: {code: 'USAGE'}});
  } finally {
    await rm(dir, {recursive: true});
  }
});

test('merge patch and out same path', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'cfg-'));
  try {
    const basePath = join(dir, 'base.json');
    const patchPath = join(dir, 'same.json');
    await writeFile(basePath, '{}');
    await writeFile(patchPath, '{}');
    const result = await cli(['merge', '--base', basePath, '--patch', patchPath, '--out', patchPath]);
    assert.equal(result.code, 2);
    assert.equal(result.stdout, '');
    assert.deepEqual(JSON.parse(result.stderr), {error: {code: 'USAGE'}});
  } finally {
    await rm(dir, {recursive: true});
  }
});

test('merge base with dot dot path', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'cfg-'));
  try {
    const basePath = join(dir, '..', 'base.json');
    const patchPath = join(dir, 'patch.json');
    const outPath = join(dir, 'out.json');
    await writeFile(patchPath, '{}');
    const result = await cli(['merge', '--base', basePath, '--patch', patchPath, '--out', outPath]);
    assert.equal(result.code, 2);
    assert.equal(result.stdout, '');
    assert.deepEqual(JSON.parse(result.stderr), {error: {code: 'USAGE'}});
  } finally {
    await rm(dir, {recursive: true});
  }
});

test('merge patch with dot path', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'cfg-'));
  try {
    const basePath = join(dir, 'base.json');
    const patchPath = '.';
    const outPath = join(dir, 'out.json');
    await writeFile(basePath, '{}');
    const result = await cli(['merge', '--base', basePath, '--patch', patchPath, '--out', outPath]);
    assert.equal(result.code, 2);
    assert.equal(result.stdout, '');
    assert.deepEqual(JSON.parse(result.stderr), {error: {code: 'USAGE'}});
  } finally {
    await rm(dir, {recursive: true});
  }
});

test('merge base file not found', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'cfg-'));
  try {
    const basePath = join(dir, 'missing.json');
    const patchPath = join(dir, 'patch.json');
    const outPath = join(dir, 'out.json');
    await writeFile(patchPath, '{}');
    const result = await cli(['merge', '--base', basePath, '--patch', patchPath, '--out', outPath]);
    assert.equal(result.code, 4);
    assert.equal(result.stdout, '');
    assert.deepEqual(JSON.parse(result.stderr), {error: {code: 'IO_ERROR'}});
  } finally {
    await rm(dir, {recursive: true});
  }
});

test('merge patch file not found', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'cfg-'));
  try {
    const basePath = join(dir, 'base.json');
    const patchPath = join(dir, 'missing.json');
    const outPath = join(dir, 'out.json');
    await writeFile(basePath, '{}');
    const result = await cli(['merge', '--base', basePath, '--patch', patchPath, '--out', outPath]);
    assert.equal(result.code, 4);
    assert.equal(result.stdout, '');
    assert.deepEqual(JSON.parse(result.stderr), {error: {code: 'IO_ERROR'}});
  } finally {
    await rm(dir, {recursive: true});
  }
});

test('merge out parent directory missing', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'cfg-'));
  try {
    const basePath = join(dir, 'base.json');
    const patchPath = join(dir, 'patch.json');
    const outPath = join(dir, 'missing', 'out.json');
    await writeFile(basePath, '{}');
    await writeFile(patchPath, '{}');
    const result = await cli(['merge', '--base', basePath, '--patch', patchPath, '--out', outPath]);
    assert.equal(result.code, 4);
    assert.equal(result.stdout, '');
    assert.deepEqual(JSON.parse(result.stderr), {error: {code: 'IO_ERROR'}});
  } finally {
    await rm(dir, {recursive: true});
  }
});

test('merge base is directory', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'cfg-'));
  try {
    const baseDir = join(dir, 'basedir');
    const patchPath = join(dir, 'patch.json');
    const outPath = join(dir, 'out.json');
    await writeFile(join(baseDir, 'dummy'), '');
    await writeFile(patchPath, '{}');
    const result = await cli(['merge', '--base', baseDir, '--patch', patchPath, '--out', outPath]);
    assert.equal(result.code, 4);
    assert.equal(result.stdout, '');
    assert.deepEqual(JSON.parse(result.stderr), {error: {code: 'IO_ERROR'}});
  } finally {
    await rm(dir, {recursive: true});
  }
});

test('merge invalid json in base', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'cfg-'));
  try {
    const basePath = join(dir, 'base.json');
    const patchPath = join(dir, 'patch.json');
    const outPath = join(dir, 'out.json');
    await writeFile(basePath, '{invalid json}');
    await writeFile(patchPath, '{}');
    const result = await cli(['merge', '--base', basePath, '--patch', patchPath, '--out', outPath]);
    assert.equal(result.code, 3);
    assert.equal(result.stdout, '');
    assert.deepEqual(JSON.parse(result.stderr), {error: {code: 'INVALID_JSON'}});
  } finally {
    await rm(dir, {recursive: true});
  }
});

test('merge invalid json in patch', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'cfg-'));
  try {
    const basePath = join(dir, 'base.json');
    const patchPath = join(dir, 'patch.json');
    const outPath = join(dir, 'out.json');
    await writeFile(basePath, '{}');
    await writeFile(patchPath, '{broken');
    const result = await cli(['merge', '--base', basePath, '--patch', patchPath, '--out', outPath]);
    assert.equal(result.code, 3);
    assert.equal(result.stdout, '');
    assert.deepEqual(JSON.parse(result.stderr), {error: {code: 'INVALID_JSON'}});
  } finally {
    await rm(dir, {recursive: true});
  }
});

test('merge base json is array not object', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'cfg-'));
  try {
    const basePath = join(dir, 'base.json');
    const patchPath = join(dir, 'patch.json');
    const outPath = join(dir, 'out.json');
    await writeFile(basePath, '[]');
    await writeFile(patchPath, '{}');
    const result = await cli(['merge', '--base', basePath, '--patch', patchPath, '--out', outPath]);
    assert.equal(result.code, 3);
    assert.equal(result.stdout, '');
    assert.deepEqual(JSON.parse(result.stderr), {error: {code: 'INVALID_INPUT'}});
  } finally {
    await rm(dir, {recursive: true});
  }
});

test('merge base json is null', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'cfg-'));
  try {
    const basePath = join(dir, 'base.json');
    const patchPath = join(dir, 'patch.json');
    const outPath = join(dir, 'out.json');
    await writeFile(basePath, 'null');
    await writeFile(patchPath, '{}');
    const result = await cli(['merge', '--base', basePath, '--patch', patchPath, '--out', outPath]);
    assert.equal(result.code, 3);
    assert.equal(result.stdout, '');
    assert.deepEqual(JSON.parse(result.stderr), {error: {code: 'INVALID_INPUT'}});
  } finally {
    await rm(dir, {recursive: true});
  }
});

test('merge patch json is array not object', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'cfg-'));
  try {
    const basePath = join(dir, 'base.json');
    const patchPath = join(dir, 'patch.json');
    const outPath = join(dir, 'out.json');
    await writeFile(basePath, '{}');
    await writeFile(patchPath, '[]');
    const result = await cli(['merge', '--base', basePath, '--patch', patchPath, '--out', outPath]);
    assert.equal(result.code, 3);
    assert.equal(result.stdout, '');
    assert.deepEqual(JSON.parse(result.stderr), {error: {code: 'INVALID_INPUT'}});
  } finally {
    await rm(dir, {recursive: true});
  }
});

test('merge patch json is string not object', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'cfg-'));
  try {
    const basePath = join(dir, 'base.json');
    const patchPath = join(dir, 'patch.json');
    const outPath = join(dir, 'out.json');
    await writeFile(basePath, '{}');
    await writeFile(patchPath, '"string"');
    const result = await cli(['merge', '--base', basePath, '--patch', patchPath, '--out', outPath]);
    assert.equal(result.code, 3);
    assert.equal(result.stdout, '');
    assert.deepEqual(JSON.parse(result.stderr), {error: {code: 'INVALID_INPUT'}});
  } finally {
    await rm(dir, {recursive: true});
  }
});

test('merge base and patch both invalid json base error first', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'cfg-'));
  try {
    const basePath = join(dir, 'base.json');
    const patchPath = join(dir, 'patch.json');
    const outPath = join(dir, 'out.json');
    await writeFile(basePath, '{bad');
    await writeFile(patchPath, '{bad');
    const result = await cli(['merge', '--base', basePath, '--patch', patchPath, '--out', outPath]);
    assert.equal(result.code, 3);
    assert.equal(result.stdout, '');
    assert.deepEqual(JSON.parse(result.stderr), {error: {code: 'INVALID_JSON'}});
  } finally {
    await rm(dir, {recursive: true});
  }
});

test('merge does not modify existing output on usage error', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'cfg-'));
  try {
    const basePath = join(dir, 'base.json');
    const patchPath = join(dir, 'patch.json');
    const outPath = join(dir, 'out.json');
    const oldContent = '{"old":"data"}\n';
    await writeFile(basePath, '{}');
    await writeFile(patchPath, '{}');
    await writeFile(outPath, oldContent);
    const result = await cli(['merge', '--base', basePath, '--patch', patchPath, '--out', outPath, 'extra']);
    assert.equal(result.code, 2);
    const content = await readFile(outPath, 'utf-8');
    assert.equal(content, oldContent);
  } finally {
    await rm(dir, {recursive: true});
  }
});

test('merge does not modify output on io error', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'cfg-'));
  try {
    const basePath = join(dir, 'missing.json');
    const patchPath = join(dir, 'patch.json');
    const outPath = join(dir, 'out.json');
    const oldContent = '{"old":"data"}\n';
    await writeFile(patchPath, '{}');
    await writeFile(outPath, oldContent);
    const result = await cli(['merge', '--base', basePath, '--patch', patchPath, '--out', outPath]);
    assert.equal(result.code, 4);
    const content = await readFile(outPath, 'utf-8');
    assert.equal(content, oldContent);
  } finally {
    await rm(dir, {recursive: true});
  }
});

test('merge does not modify output on invalid json error', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'cfg-'));
  try {
    const basePath = join(dir, 'base.json');
    const patchPath = join(dir, 'patch.json');
    const outPath = join(dir, 'out.json');
    const oldContent = '{"old":"data"}\n';
    await writeFile(basePath, '{bad');
    await writeFile(patchPath, '{}');
    await writeFile(outPath, oldContent);
    const result = await cli(['merge', '--base', basePath, '--patch', patchPath, '--out', outPath]);
    assert.equal(result.code, 3);
    const content = await readFile(outPath, 'utf-8');
    assert.equal(content, oldContent);
  } finally {
    await rm(dir, {recursive: true});
  }
});

test('merge compact json no extra whitespace', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'cfg-'));
  try {
    const basePath = join(dir, 'base.json');
    const patchPath = join(dir, 'patch.json');
    const outPath = join(dir, 'out.json');
    await writeFile(basePath, '{"a": 1}');
    await writeFile(patchPath, '{"b":  2}');
    const result = await cli(['merge', '--base', basePath, '--patch', patchPath, '--out', outPath]);
    assert.equal(result.code, 0);
    const output = await readFile(outPath, 'utf-8');
    assert.equal(output, '{"a":1,"b":2}\n');
    assert.equal(output.includes(' '), false);
  } finally {
    await rm(dir, {recursive: true});
  }
});

test('merge nested object order unconstrained', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'cfg-'));
  try {
    const basePath = join(dir, 'base.json');
    const patchPath = join(dir, 'patch.json');
    const outPath = join(dir, 'out.json');
    await writeFile(basePath, '{"outer":{"z":1,"a":2}}');
    await writeFile(patchPath, '{}');
    const result = await cli(['merge', '--base', basePath, '--patch', patchPath, '--out', outPath]);
    assert.equal(result.code, 0);
    const output = JSON.parse(await readFile(outPath, 'utf-8'));
    assert.deepEqual(output, {outer: {z: 1, a: 2}});
  } finally {
    await rm(dir, {recursive: true});
  }
});
