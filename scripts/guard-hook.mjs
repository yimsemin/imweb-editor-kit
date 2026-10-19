// Claude Code PreToolUse 훅: 아임웹 '게시완료' 조작과 가드 우회 시도를 차단한다.
// 종료 코드 2 = 차단(사유는 stderr로 Claude에 전달된다).
let raw = '';
for await (const c of process.stdin) raw += c;
let input = {};
try { input = JSON.parse(raw); } catch {}
const tool = input.tool_name || '';
const args = input.tool_input || {};
const text = JSON.stringify(args);
const deny = (why) => { console.error(`차단: ${why} 게시완료는 사용자가 직접 누른다.`); process.exit(2); };

const PUBLISH = /게시\s*완료|publish[-_ ]?button|publishButton|\ud(?:[0-9a-f]{3})|게시\u/i;

if (tool === 'Bash' || tool === 'PowerShell') {
  const cmd = String(args.command || '');
  const pw = /playwright(-cli| cli)|@playwright\/cli/i.test(cmd);
  if (pw && PUBLISH.test(cmd)) deny('Playwright 명령에 게시완료/publish 대상이 포함되어 있다.');
  if (pw && /--config|PLAYWRIGHT_MCP_CONFIG|\battach\b|--cdp|--extension|--endpoint|--init-script|state-load|delete-data/.test(cmd))
    deny('가드(.playwright/cli.config.json) 우회 가능성이 있는 Playwright 옵션이다.');
  if (/게시\s*완료/.test(cmd) && /click|dispatchEvent|\.submit\(|press|mouse/i.test(cmd)) deny('게시완료 조작 시도.');
} else if (/^mcp__.*(chrome|browser|computer|remote-devices|play)/i.test(tool)) {
  if (PUBLISH.test(text)) deny('브라우저 도구 입력에 게시완료/publish 대상이 포함되어 있다.');
}
process.exit(0);
