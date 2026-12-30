import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

test('snip config saves to the user home, including Windows without HOME', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'snip-config-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const home = join(cwd, 'profile');
  mkdirSync(home);
  const env: NodeJS.ProcessEnv = { ...process.env, USERPROFILE: home, HOME: home };
  if (process.platform === 'win32') delete env.HOME;

  const cli = join(__dirname, '../src/cli/index.ts');
  const apiUrl = 'https://example.invalid';
  const apiKey = 'dummy';
  execFileSync(
    process.execPath,
    [
      '--require',
      require.resolve('tsx/cjs'),
      cli,
      'config',
      '--api-url',
      apiUrl,
      '--api-key',
      apiKey,
    ],
    { cwd, env },
  );

  const file = join(home, '.sniprc');
  assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), { apiUrl, apiKey });
  if (process.platform !== 'win32') assert.equal(statSync(file).mode & 0o077, 0);
});
