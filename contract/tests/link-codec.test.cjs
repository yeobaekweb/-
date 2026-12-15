const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = readFileSync(path.join(__dirname, '../index.html'), 'utf8');
function section(start, end) {
  const from = html.indexOf(start);
  const to = html.indexOf(end, from);
  assert.ok(from >= 0 && to > from, start);
  return html.slice(from, to);
}

const source = section('const LINK_KEY=', 'function isFileUrl(')
  + section('let LINK_ERROR=', 'function isKakaoInApp(');
const base = 'https://example.invalid/contract/';
const state = {
  c_name: '가상 업체', w_site: '가상 홈페이지', m_total: '300000',
  w_special: '~~~???', clientMode: true, finalized: false,
};

function page(url = base) {
  const moves = [];
  const location = new URL(url);
  location.replace = target => moves.push(target);
  const context = vm.createContext({
    location, document: { querySelectorAll: () => [] },
    atob, btoa, TextEncoder, TextDecoder,
  });
  vm.runInContext(source, context);
  return { context, moves };
}

const token = page().context.encodeState(state);
const link = base + '?c=' + token;

function checkPaste(text) {
  const { context, moves } = page();
  assert.equal(context.reopenFromText(text), true);
  assert.deepEqual(moves, [link]);
  assert.deepEqual({ ...page(moves[0]).context.readLinkState() }, state);
}

test('Markdown 계약서 링크 붙여넣기', () => {
  checkPaste(`[계약서](${link})`);
});

const standard = Buffer.from(token, 'base64url').toString('base64');
const escaped = token.replaceAll('-', '%2D').replaceAll('_', '%5F');

test('가상 데이터가 두 Base64 형식의 특수 문자와 패딩을 포함함', () => {
  assert.ok(token.includes('-') && token.includes('_'));
  assert.ok(standard.includes('+') && standard.includes('/') && standard.endsWith('='));
});

for (const [name, suffix] of [
  ['Base64url', '?c=' + token],
  ['표준 Base64', '?c=' + standard],
  ['퍼센트 인코딩된 표준 Base64', '?c=' + encodeURIComponent(standard)],
  ['퍼센트 인코딩', '?c=' + escaped],
  ['이중 퍼센트 인코딩', '?c=' + encodeURIComponent(escaped)],
  ['기존 프래그먼트', '#c=' + token],
  ['앞뒤 추가 쿼리', '?a=1&c=' + token + '&b=2'],
]) {
  const url = base + suffix;
  test(name + ' 직접 열기', () => {
    assert.deepEqual({ ...page(url).context.readLinkState() }, state);
  });
  test(name + ' 전체 URL 붙여넣기', () => checkPaste(url));
}

test('일반 메시지 붙여넣기', () => {
  checkPaste(`가상 계약서를 확인해 주세요.\n${link}\n감사합니다.`);
});

for (const [name, value, error] of [
  ['빈 값', '', 'missing'],
  ['잘못된 Base64', 'abcde', 'unreadable'],
  ['잘못된 퍼센트 인코딩', token + '%ZZ', 'unreadable'],
  ['유효한 토큰 뒤 손상된 값', token + '!bad', 'unreadable'],
  ['첫 하이픈 앞에서 잘린 값', token.slice(0, token.indexOf('-')), 'unreadable'],
]) {
  test(name + ' 읽기 및 붙여넣기 거부', () => {
    const url = base + '?c=' + value;
    const { context, moves } = page(url);
    assert.equal(context.readLinkState(), null);
    assert.equal(vm.runInContext('LINK_ERROR', context), error);
    assert.equal(context.reopenFromText(url), false);
    assert.deepEqual(moves, []);
  });
}
