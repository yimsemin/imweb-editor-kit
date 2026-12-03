import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmdirSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('./save-work-log.mjs', import.meta.url));
const directory = mkdtempSync(join(tmpdir(), 'imweb-work-log-'));
const entry = {
  site: 'https://example.com',
  request: '소개 금액을 수정한다',
  changes: [{ target: 'HOME 모바일', before: '418', after: '41.8' }],
  verification: ['모바일 미리보기에서 41.8 확인'],
  remaining: ['사용자가 게시하기'],
};
const run = (data, dir = directory) => spawnSync(process.execPath, [script, JSON.stringify(data), `--dir=${dir}`], { encoding: 'utf8' });

try {
  const first = run(entry);
  assert.equal(first.status, 0, first.stderr);
  const { file } = JSON.parse(first.stdout);
  const contents = readFileSync(file, 'utf8');
  assert.equal(dirname(file), directory);
  for (const text of [
    'https://example.com', entry.request, 'HOME 모바일', '변경 전 · 418', '변경 후 · 41.8',
    entry.verification[0], entry.remaining[0],
  ]) assert.ok(contents.includes(text), text);

  const second = run(entry);
  assert.equal(second.status, 0, second.stderr);
  assert.notEqual(JSON.parse(second.stdout).file, file);
  assert.equal(readFileSync(file, 'utf8'), contents);
  console.log('PASS 작업 기록: 변경 전후·검증·남은 작업을 UTF-8로 저장하고 기존 파일 보존');

  const internal = run(entry, dirname(script));
  assert.equal(internal.status, 1);
  assert.match(internal.stderr, /저장소 밖/);
  const wrong = run({ ...entry, site: 'https://example.com/?key=example' });
  assert.equal(wrong.status, 1);
  assert.match(wrong.stderr, /사이트 기본 주소/);
  const missing = run({ ...entry, changes: [] });
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /changes/);
  assert.equal(readdirSync(directory).length, 2);
  console.log('PASS 작업 기록: 저장소 내부 경로와 잘못된 입력 거부');
} finally {
  for (const name of readdirSync(directory)) unlinkSync(join(directory, name));
  rmdirSync(directory);
}
