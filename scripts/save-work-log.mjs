// 사용: node scripts/save-work-log.mjs '<JSON>' [--dir=<저장소 밖 폴더>]
import { randomUUID } from 'node:crypto';
import { mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const repository = realpathSync(fileURLToPath(new URL('..', import.meta.url)));
const defaultDirectory = join(homedir(), 'imweb-edit-receipts');

function line(value, field, allowEmpty = false) {
  if (typeof value !== 'string' || (!allowEmpty && !value.trim())) {
    throw new Error(`${field}에 내용을 적어야 한다`);
  }
  return value.trim().replace(/\s+/g, ' ').replace(/[\\`*_[\]<>]/g, '\\$&');
}

function list(values, field) {
  if (!Array.isArray(values)) throw new Error(`${field}는 목록이어야 한다`);
  return values.map((value) => `- ${line(value, field)}`);
}

function render(entry, savedAt) {
  const { site, request, changes, verification, remaining = [] } = entry ?? {};
  if (typeof site !== 'string') throw new Error('site에 사이트 주소가 필요하다');
  const url = URL.parse(site);
  if (!url || !['http:', 'https:'].includes(url.protocol) || url.username || url.password ||
      url.pathname !== '/' || url.search || url.hash) {
    throw new Error('site에는 https://example.com 형식의 사이트 기본 주소를 적어야 한다');
  }
  if (!Array.isArray(changes) || !changes.length) throw new Error('changes에 완료한 변경이 하나 이상 필요하다');
  if (!Array.isArray(verification) || !verification.length) throw new Error('verification에 확인 결과가 하나 이상 필요하다');
  const remainingLines = list(remaining, 'remaining');
  const changeLines = changes.flatMap((change) => {
    const { target, before, after } = change ?? {};
    return [
      `- ${line(target, 'changes.target')}`,
      `  - 변경 전 · ${line(before, 'changes.before', true) || '(빈 값)'}`,
      `  - 변경 후 · ${line(after, 'changes.after', true) || '(빈 값)'}`,
    ];
  });
  return [
    '# 아임웹 편집 작업 기록', '',
    `- 사이트 · ${url.origin}`,
    `- 기록 저장 시각 · ${savedAt}`, '',
    '## 요청', '', line(request, 'request'), '',
    '## 변경 사항', '', ...changeLines, '',
    '## 확인 결과', '', ...list(verification, 'verification'), '',
    '## 남은 작업', '', ...(remainingLines.length ? remainingLines : ['- 없음']), '',
  ].join('\n');
}

function requireOutsideRepository(directory) {
  const fromRepository = relative(repository, directory);
  if (!fromRepository || (!isAbsolute(fromRepository) && fromRepository !== '..' && !fromRepository.startsWith(`..${sep}`))) {
    throw new Error('작업 기록은 이 저장소 밖에 저장해야 한다');
  }
}

try {
  const [json, option, ...extra] = process.argv.slice(2);
  if (!json || extra.length || (option !== undefined && !/^--dir=.+$/.test(option))) {
    throw new Error("사용법: node scripts/save-work-log.mjs '<JSON>' [--dir=<저장소 밖 폴더>]");
  }
  const savedAt = new Date().toISOString();
  const entry = render(JSON.parse(json), savedAt);
  const directory = resolve(option ? option.slice('--dir='.length) : defaultDirectory);
  requireOutsideRepository(directory);
  mkdirSync(directory, { recursive: true });
  const destination = realpathSync(directory);
  requireOutsideRepository(destination);
  const file = join(destination, `imweb-edit-${savedAt.replace(/[:.]/g, '-')}-${randomUUID()}.md`);
  writeFileSync(file, entry, { encoding: 'utf8', flag: 'wx', mode: 0o600 });
  console.log(JSON.stringify({ file }));
} catch (error) {
  console.error(error instanceof SyntaxError ? '작업 기록 입력을 올바른 JSON으로 제공해야 한다' : (error.code ? `작업 기록을 저장하지 못했다 (${error.code})` : error.message));
  process.exitCode = 1;
}
