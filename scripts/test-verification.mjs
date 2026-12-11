// 반복 검증과 DB 사용처 조회의 CLI 실행을 가상 편집기 응답으로 검증한다.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';

const root = fileURLToPath(new URL('..', import.meta.url));

function mockEditor(scenario, childProcess, syncBuiltinESMExports) {
  const response = (data) => ({ status: 0, stdout: JSON.stringify(data), stderr: '' });
  const ok = (data = {}) => response({ ok: true, ...data });
  let mode;
  const originalSettings = { page_title: '원래 제목', description: '' };
  let settings = originalSettings;
  let pageReads = 0;
  let deleted = false;
  const blockScenario = scenario.startsWith('b7-');
  const sectionScenarios = ['missing-section', 'b5-only', 'mobile-restore-failed'];
  const bodySections = [{ id: 's-test', kind: 'pc', widgets: [{ id: 'w-test' }], mobileHidden: true }];
  let addedInfoFailed = false;
  let mobileHeight = '480';
  const galleryName = '!POC-갤러리';
  const originalGallery = { id: 'g-existing', title: '기존 제목', body: '기존 설명', image: 'original.png' };
  const images = [{ ...originalGallery }];
  let galleryReadback = false;
  const boardName = '!POC-게시판';
  const originalPost = { idx: '20', title: '기존 글' };
  const posts = [{ ...originalPost }];
  let savedPost;

  Atomics.wait = () => 'timed-out';
  childProcess.spawnSync = (_executable, [script, command, input]) => {
    assert.notEqual(scenario, 'gallery-unapproved', `삭제 승인 없이 실행한 명령: ${command}`);
    if (command === '--raw' && script.endsWith('playwright-cli.js')) {
      if (mode === 'mobile') return { status: null, stdout: null, stderr: null };
      return response([
        { id: 'w-board', kind: 'board', mobileOnly: false },
        { id: 'w-form', kind: 'form', mobileOnly: false },
      ]);
    }
    const args = JSON.parse(input);
    switch (command) {
      case 'goto-page': return ok();
      case 'current-page':
        pageReads++;
        return ok({ title: scenario === 'wrong-page' && pageReads > 1 ? '다른 페이지' : '!POC-테스트' });
      case 'page-settings': {
        if (scenario !== 'page-only' && scenario !== 'not-persisted') break;
        const before = settings;
        if (args.set && scenario !== 'not-persisted') settings = args.set;
        return ok(args.set ? { before, after: args.set } : { before });
      }
      case 'device':
        if (scenario === 'page-only' || scenario === 'not-persisted' || scenario === 'wrong-page') break;
        if (scenario === 'b5-only') assert.equal(args.mode, 'pc');
        mode = args.mode;
        return ok({ device: mode });
      case 'device-info':
        if (scenario === 'b7-add-read-interrupted' && bodySections[0].widgets.length === 2 && !addedInfoFailed) {
          addedInfoFailed = true;
          return response({ ok: false });
        }
        if (scenario === 'missing-section') return ok({ device: 'pc', sections: [] });
        if (blockScenario || sectionScenarios.includes(scenario)) {
          return ok({ device: mode, sections: bodySections });
        }
        break;
      case 'add-widget':
        if ((!blockScenario && !sectionScenarios.includes(scenario)) || args.type !== 'text') break;
        assert.equal(deleted, false);
        return ok({ created: 'w-test' });
      case 'add-block':
        assert.ok(blockScenario);
        assert.deepEqual(args, { tab: '슬라이드', card: '풀 배너 슬라이드', near: 'w-test' });
        bodySections[0].widgets.push({ id: 'w-block' });
        if (scenario === 'b7-missing-id-ambiguous') bodySections[0].widgets.push({ id: 'w-other' });
        if (scenario === 'b7-wrong-id') return ok({ created: 'w-unrelated', section: 's-test' });
        if (scenario.startsWith('b7-missing-id')) return ok({ section: 's-test' });
        return ok({ created: 'w-block', section: 's-test' });
      case 'widget-field': {
        assert.ok(blockScenario);
        assert.ok(bodySections[0].widgets.some(({ id }) => id === args.id && id === 'w-block'));
        const label = '모바일 높이';
        if (args.read) {
          assert.deepEqual(args.fields, [{ label }]);
          return ok({ id: args.id, read: [{ label, value: mobileHeight }] });
        }
        assert.deepEqual(args.fields, [{ label, value: '560' }]);
        if (scenario !== 'b7-not-persisted') mobileHeight = args.fields[0].value;
        return ok({ id: args.id, set: [label] });
      }
      case 'widget-clip':
        assert.equal(scenario, 'b5-only');
        assert.deepEqual(args, { id: 'w-test', action: 'copy' });
        return ok();
      case 'mobile-hide':
        assert.equal(scenario, 'mobile-restore-failed');
        assert.equal(mode, 'mobile');
        assert.equal(args.id, 's-test');
        return args.hide ? response({ ok: false }) : ok({ mobileHidden: false });
      case 'section-menu':
        if (scenario === 'mobile-restore-failed') {
          assert.equal(mode, 'mobile');
          if (args.action === 'mobile-add' && args.id === 's-test') {
            bodySections.push({ id: 's-mobile', kind: 'mobile-only', widgets: [] });
            return ok({ added: ['s-mobile'] });
          }
          assert.deepEqual(args, { id: 's-mobile', action: 'delete' });
          bodySections.pop();
          return ok({ removed: ['s-mobile'] });
        }
        assert.equal(scenario, 'b5-only');
        if (args.action === 'widget-paste' && args.id === 's-created') {
          bodySections.find((s) => s.id === args.id).widgets.push({ id: 'w-source', type: 'text' });
          return ok({ widgetsAdded: ['w-source'] });
        }
        if (args.action === 'copy' && args.id === 's-created') return ok();
        if (args.action === 'empty' || args.action === 'paste') {
          assert.equal(args.id, args.action === 'empty' ? 's-test' : 's-created');
          const id = args.action === 'empty' ? 's-created' : 's-copy';
          const widgets = args.action === 'paste' ? [{ id: 'w-copy', type: 'text' }] : [];
          bodySections.push({ id, kind: 'pc', widgets });
          return ok({ added: [id] });
        }
        if (args.action === 'up' && args.id === 's-copy') {
          bodySections.splice(1, 0, bodySections.pop());
          return ok();
        }
        if (args.action === 'delete' && ['s-created', 's-copy'].includes(args.id)) {
          bodySections.splice(bodySections.findIndex((s) => s.id === args.id), 1);
          return ok({ removed: [args.id] });
        }
        break;
      case 'delete':
        if (blockScenario && args.id === 'w-block') {
          if (scenario !== 'b7-not-deleted') bodySections[0].widgets.pop();
          return ok({ deleted: args.id });
        }
        assert.ok(blockScenario || sectionScenarios.includes(scenario));
        assert.equal(mode, 'pc');
        assert.equal(args.id, 'w-test');
        deleted = true;
        return ok();
      case 'widget-probe':
        assert.equal(scenario, 'db-partial');
        return args.id === 'w-board' ? ok({ fields: ['_post_list(select)='] }) : ok({ fields: null });
      case 'gallery-info': {
        assert.ok(scenario.startsWith('gallery-'));
        if (galleryReadback && !args.details && scenario === 'gallery-missing') images.shift();
        if (args.details && images.length === 3) galleryReadback = true;
        const entries = args.details ? images : images.map(({ id, image }) => ({ id, image }));
        return ok({ name: galleryName, items: entries.length, entries });
      }
      case 'gallery-add':
        assert.equal(args.expectedDb, galleryName);
        images.unshift({ id: `g-test-${images.length}`, title: '', body: '', image: args.file });
        return ok({ items: images.length });
      case 'gallery-move': {
        assert.equal(args.expectedDb, galleryName);
        assert.deepEqual(args.expectedIds, [images[args.from].id, images[args.to].id]);
        images.splice(args.to, 0, ...images.splice(args.from, 1));
        return ok({ moved: true });
      }
      case 'gallery-set': {
        assert.equal(args.expectedDb, galleryName);
        if (args.remove) {
          assert.equal(scenario, 'gallery-ok');
          assert.deepEqual(args.deleteApproval, { db: galleryName, ids: ['g-test-2', 'g-test-1'] });
          assert.deepEqual(args.remove.map((index) => images[index].id), args.deleteApproval.ids);
          images.splice(0, 2);
          return ok({ removed: 2 });
        }
        const image = images[args.index ?? 0];
        assert.equal(image.id, args.expectedItemId);
        if (args.replace) {
          image.image = args.replace[0].file;
          return ok({ replaced: 1 });
        }
        Object.assign(image, { title: args.title, body: args.body });
        return ok();
      }
      case 'board-info':
        assert.ok(['board-ok', 'board-stale-image'].includes(scenario));
        if (args.idx) {
          assert.equal(args.idx, '21');
          assert.equal(args.expectedDb, boardName);
          return ok({ board: boardName, post: savedPost });
        }
        return ok({ board: boardName, posts });
      case 'board-write':
        assert.equal(args.expectedDb, boardName);
        posts.unshift({ idx: '21', title: args.subject });
        savedPost = { idx: '21', body: args.body, images: [args.image] };
        return ok({ idx: '21', imgs: 1 });
      case 'board-edit':
        assert.equal(args.expectedDb, boardName);
        assert.equal(args.idx, '21');
        assert.equal(args.replaceImage, true);
        posts[0].title = args.subject;
        savedPost.body += args.body;
        if (scenario !== 'board-stale-image') savedPost.images = [args.image];
        return ok({ idx: '21', imgs: 1 });
      case 'board-delete':
        assert.equal(args.expectedDb, boardName);
        assert.equal(args.idx, '21');
        assert.deepEqual(args.deleteApproval, { db: boardName, ids: ['21'] });
        posts.shift();
        return ok({ deleted: '21' });
    }
    throw new Error(`예상하지 않은 동작: ${command}`);
  };
  process.on('exit', () => {
    if (scenario === 'page-only') assert.deepEqual(settings, originalSettings);
    if (sectionScenarios.includes(scenario)) assert.equal(deleted, true);
    if (scenario === 'db-partial') assert.equal(mode, 'pc');
    if (scenario === 'gallery-ok') assert.deepEqual(images, [originalGallery]);
    if (['board-ok', 'board-stale-image'].includes(scenario)) assert.deepEqual(posts, [originalPost]);
  });
  syncBuiltinESMExports();
}

function mockBoardDelete(rejection, childProcess, syncBuiltinESMExports) {
  const steps = [
    ['tab-new', ''],
    ['tab-list', '- 0: 편집기\n- 1: 게시판'],
    ['eval', ''],
    ['run-code', rejection ? `### Result\n${JSON.stringify(rejection, null, 2)}` : '### Modal state\n- ["confirm" dialog] 게시글을 지우시겠습니까?'],
  ];
  if (!rejection) {
    steps.push(
      ['dialog-accept', ''],
      ['goto', ''],
      ['eval', '', /"name":"board-info"/],
      ['run-code', '### Result\n{ "ok": true, "board": "!POC-게시판", "posts": [{ "idx": "20" }] }\n### Snapshot'],
    );
  }
  steps.push(['tab-close', ''], ['tab-select', '']);
  const commands = [];
  childProcess.spawnSync = (_executable, [_script, command, input]) => {
    const [, stdout = '', expectedInput] = steps[commands.length] || [];
    commands.push(command);
    if (expectedInput) assert.match(input, expectedInput);
    return { status: 0, stdout, stderr: '' };
  };
  process.on('exit', () => assert.deepEqual(commands, steps.map(([command]) => command)));
  syncBuiltinESMExports();
}

const run = (script, scenario, args, expectedStatus, { mock = mockEditor, expectedError } = {}) => {
  const fixture = `
    import childProcess from 'node:child_process';
    import assert from 'node:assert/strict';
    import { syncBuiltinESMExports } from 'node:module';
    (${mock.toString()})(${JSON.stringify(scenario)}, childProcess, syncBuiltinESMExports);
  `;
  const preload = `data:text/javascript;base64,${Buffer.from(fixture).toString('base64')}`;
  const result = spawnSync(process.execPath, ['--import', preload, script, ...args], {
    cwd: root, encoding: 'utf8', timeout: 10000,
  });
  assert.equal(result.status, expectedStatus, result.stderr || result.stdout || String(result.error));
  if (expectedError) assert.match(result.stderr, expectedError);
  else assert.equal(result.stderr, '');
  return result.stdout;
};

const page = '--page=!POC-테스트';
const pageOnly = run('scripts/verify.mjs', 'page-only', [page, '--only=page'], 0);
assert.match(pageOnly, /PASS \[A2\] page-settings\(원복값 재조회\)/);
console.log('PASS 반복 검증: 기존 page 선택으로 제목·설명 변경 후 원복 확인');

const notPersisted = run('scripts/verify.mjs', 'not-persisted', [page, '--only=A2'], 1);
assert.match(notPersisted, /PASS \[A2\] page-settings\(쓰기\)/);
assert.match(notPersisted, /FAIL \[A2\] page-settings\(변경값 재조회\)/);
assert.match(notPersisted, /PASS \[A2\] page-settings\(원복값 재조회\)/);
console.log('PASS 반복 검증: 설정창에서 성공으로 보여도 저장되지 않으면 실패 집계');

const sectionOnly = run('scripts/verify.mjs', 'b5-only', [page, '--only=B5'], 0);
assert.match(sectionOnly, /PASS \[B5\] device-info\(이동한 순서 재조회\)/);
assert.match(sectionOnly, /PASS \[B5\] device-info\(PC 순서 원복 재조회\)/);
assert.doesNotMatch(sectionOnly, /\[B6\]/);
console.log('PASS 반복 검증: B5만 선택하면 모바일 검사를 실행하지 않음');

const layout = run('scripts/verify.mjs', 'missing-section', [page, '--only=layout'], 1);
assert.match(layout, /\[B5\] PASS 0 \/ FAIL 1/);
assert.match(layout, /\[B6\] PASS 0 \/ FAIL 1/);
assert.match(layout, /PASS \[준비\] delete\(기준 위젯\)/);
console.log('PASS 반복 검증: 대상 섹션 누락을 실패로 집계하고 기준 위젯 삭제');

const mobile = run('scripts/verify.mjs', 'mobile-restore-failed', [page, '--only=B6', '--repeat=2'], 1);
assert.match(mobile, /PASS \[B6\] mobile-hide\(변경\)/);
assert.match(mobile, /PASS \[B6\] device-info\(모바일 전용 섹션 배치 재조회\)/);
assert.match(mobile, /FAIL \[B6\] mobile-hide\(되돌림\)/);
assert.match(mobile, /PASS \[준비\] delete\(기준 위젯\)/);
assert.doesNotMatch(mobile, /반복 2\/2/);
console.log('PASS 반복 검증: 모바일 원복 실패 후 기준 위젯을 정리하고 중단');

const blockArgs = [page, '--only=B7'];
const blockOnly = run('scripts/verify.mjs', 'b7-ok', blockArgs, 0);
assert.match(blockOnly, /PASS \[B7\] widget-field\(모바일 높이 재조회\)/);
assert.match(blockOnly, /PASS \[B7\] device-info\(블록 정리 재조회\)/);
const staleBlock = run('scripts/verify.mjs', 'b7-not-persisted', blockArgs, 1);
assert.match(staleBlock, /PASS \[B7\] widget-field\(모바일 높이 변경\)/);
assert.match(staleBlock, /FAIL \[B7\] widget-field\(모바일 높이 재조회\)/);
assert.match(staleBlock, /PASS \[B7\] device-info\(블록 정리 재조회\)/);
const missingBlockId = run('scripts/verify.mjs', 'b7-missing-id', blockArgs, 1);
assert.match(missingBlockId, /FAIL \[B7\] 풀 배너 슬라이드 추가 확인/);
assert.doesNotMatch(missingBlockId, /\[B7\] widget-field/);
assert.match(missingBlockId, /PASS \[B7\] delete\(시험 블록\)/);
assert.match(missingBlockId, /PASS \[B7\] device-info\(블록 정리 재조회\)/);
const ambiguousBlocks = run('scripts/verify.mjs', 'b7-missing-id-ambiguous', [...blockArgs, '--repeat=2'], 1);
assert.doesNotMatch(ambiguousBlocks, /\[B7\] delete\(시험 블록\)/);
assert.match(ambiguousBlocks, /FAIL \[B7\] device-info\(블록 정리 재조회\)/);
assert.doesNotMatch(ambiguousBlocks, /반복 2\/2/);
console.log('PASS 반복 검증: B7 추가 응답에 ID가 없을 때 단일 블록만 정리하고 대상이 불명확하면 중단');
for (const scenario of ['b7-wrong-id', 'b7-add-read-interrupted']) {
  const result = run('scripts/verify.mjs', scenario, blockArgs, 1);
  assert.match(result, /PASS \[B7\] delete\(시험 블록\)/);
  assert.match(result, /PASS \[B7\] device-info\(블록 정리 재조회\)/);
  if (scenario === 'b7-wrong-id') assert.doesNotMatch(result, /\[B7\] widget-field/);
  else assert.match(result, /PASS \[B7\] device-info\(블록 추가 후 재시도\)/);
}
console.log('PASS 반복 검증: B7 응답 ID 불일치 또는 첫 배치 조회 실패 뒤 시험 블록 정리');
const leftoverBlock = run('scripts/verify.mjs', 'b7-not-deleted', [...blockArgs, '--repeat=2'], 1);
assert.match(leftoverBlock, /FAIL \[B7\] device-info\(블록 정리 재조회\)/);
assert.doesNotMatch(leftoverBlock, /반복 2\/2/);
console.log('PASS 반복 검증: B7 블록의 저장값과 정리를 확인하고 불일치를 실패로 집계');

const wrongPage = run('scripts/verify.mjs', 'wrong-page', [page, '--only=page', '--other=다른 페이지'], 1);
assert.match(wrongPage, /FAIL \[A1\] current-page/);
assert.match(wrongPage, /FAIL \[A2\] 미실행/);
console.log('PASS 반복 검증: 왕복 후 테스트 페이지에 돌아오지 않으면 중단');

const galleryTarget = [page, '--only=C1', '--gallery=w-test'];
const unapprovedDb = run('scripts/verify.mjs', 'gallery-unapproved', galleryTarget, 2, { expectedError: /--approve-db-cleanup/ });
assert.equal(unapprovedDb, '');
console.log('PASS 반복 검증: DB 삭제 승인 옵션이 없으면 실행 전 중단');

const galleryArgs = [...galleryTarget, '--approve-db-cleanup'];
const gallery = run('scripts/verify.mjs', 'gallery-ok', galleryArgs, 0);
assert.match(gallery, /PASS \[C1\] gallery-info\(시험 항목 제목·설명·순서 재조회\)/);
assert.match(gallery, /PASS \[C1\] gallery-info\(기존 항목 내용·순서 유지\)/);
console.log('PASS 반복 검증: 갤러리 시험 항목 저장값과 승인된 삭제 및 기존 항목 보존 확인');

const missingTrial = run('scripts/verify.mjs', 'gallery-missing', galleryArgs, 1);
assert.match(missingTrial, /FAIL \[C1\] gallery-info\(삭제 대상 확인\)/);
assert.doesNotMatch(missingTrial, /gallery-set\(시험 항목 삭제\)/);
console.log('PASS 반복 검증: 갤러리 시험 항목이 달라지면 삭제 중단');

const boardUrl = 'https://example.test/board';
const boardArgs = [page, '--only=C3', `--board-url=${boardUrl}`, '--approve-db-cleanup'];
const board = run('scripts/verify.mjs', 'board-ok', boardArgs, 0);
assert.match(board, /PASS \[C3\] board-info\(저장된 추가 본문·교체 이미지\)/);
assert.match(board, /PASS \[C3\] board-info\(수정된 글 재조회\)/);
assert.match(board, /PASS \[C3\] board-info\(기존 글 목록 유지\)/);
console.log('PASS 반복 검증: 게시글 수정 재조회와 승인된 글만 삭제 후 기존 목록 확인');

const staleImage = run('scripts/verify.mjs', 'board-stale-image', boardArgs, 1);
assert.match(staleImage, /FAIL \[C3\] board-info\(저장된 추가 본문·교체 이미지\)/);
assert.match(staleImage, /PASS \[C3\] board-delete/);
console.log('PASS 반복 검증: 저장 이미지가 바뀌지 않으면 실패를 기록하고 시험 글 정리');

const deleteArgs = { url: boardUrl, idx: '21', deleteApproval: { db: '!POC-게시판', ids: ['21'] } };
const boardScript = runInNewContext(readFileSync(new URL('imweb-board.js', import.meta.url), 'utf8'), { URL });
const pageValues = [{ name: 'board-delete', ...deleteArgs }, []];
const blocked = await boardScript({
  content: async () => '',
  evaluate: async () => pageValues.shift(),
});
assert.equal(blocked.ok, false);
assert.equal(blocked.code, 'DELETE_BLOCKED');
assert.match(blocked.message, /게시판을 하나로 정할 수 없다/);
const denialArgs = ['board-delete', JSON.stringify(deleteArgs)];
const denial = run('scripts/imweb.mjs', { ...blocked, message: '게시판을 확인해 주세요.' }, denialArgs, 1, { mock: mockBoardDelete });
assert.match(denial, /게시판을 확인해 주세요\./);
console.log('PASS 게시글 삭제: 고정 오류 코드로 거부 사유를 표시하고 확인창과 목록 재조회를 건너뜀');

const confirmed = run('scripts/imweb.mjs', null, denialArgs, 0, { mock: mockBoardDelete });
assert.deepEqual(JSON.parse(confirmed), { ok: true, deleted: '21' });
console.log('PASS 게시글 삭제: 확인창 수락 뒤 목록을 재조회해 삭제 확인');

const db = run('scripts/db-usage.mjs', 'db-partial', ['["!POC-테스트"]'], 1).trim().split('\n').map(JSON.parse);
assert.equal(db[0].db, null);
assert.equal(db[1].code, 'widget_failed');
assert.equal(db[2].code, 'scan_failed');
assert.deepEqual(db[3], { status: 'partial', scanned: 1, errors: 2 });
console.log('PASS DB 조회: 미연동과 위젯·페이지 조회 실패를 구분하고 PC 화면으로 복귀');
