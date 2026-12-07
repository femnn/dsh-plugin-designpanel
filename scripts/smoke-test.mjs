// Smoke test for dsh-plugin-designpanel (host half + web routes + client
// module shell). Runs entirely against stubs — no dsh host needed:
//
//   1. lib/index.js applies against a stub Cordis ctx (effect/provide/
//      tools/skills), registering the store service, the guide skill and
//      exactly the three designpanel_* tools.
//   2. The tools are invoked against the bundled seed: overview reflects
//      the sample project, search does exact-code and fuzzy-title lookup,
//      board resolves outgoing/incoming jumps.
//   3. lib/web.js's createHandler is driven with fake req/res through
//      the real routes: POST /api/import swaps in a small two-frame
//      project (one dangling link -> success + warning), the overview
//      tool then reflects the NEW project; structurally broken payloads
//      are rejected with 400 and a precise message, and the store is
//      left untouched; GET /api/export round-trips the imported project.
//   4. lib/client.js loads in a vm sandbox: module id, factory shape,
//      and apply() registering the main + sidebar.panellist slots.
//
// Usage: node scripts/smoke-test.mjs
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { Readable } from 'node:stream';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..');

let passed = 0;
const failures = [];
function assert(cond, msg) {
  if (cond) { passed++; console.log('  ok -', msg); }
  else { failures.push(msg); console.log('  FAIL -', msg); }
}

// Isolate the data file: a fresh DSH_HOME, so the run never touches a
// real install's data.json.
const tmpHome = mkdtempSync(path.join(os.tmpdir(), 'designpanel-smoke-'));
process.env.DSH_HOME = tmpHome;

// ---------- 1. host plugin apply against a stub ctx ----------
const tools = new Map();
const provided = new Map();
const registeredSkills = [];
const ctx = {
  effect: (fn) => fn(),
  provide: (name, svc) => provided.set(name, svc),
  tools: { register: (tool) => tools.set(tool.name, tool) },
  skills: { register: (skill) => registeredSkills.push(skill) },
};

const host = await import(path.join(root, 'lib', 'index.js'));
assert(host.name === 'designpanel', 'host plugin name is designpanel');
await host.apply(ctx, {});
assert(provided.has('designpanel'), 'store provided as the designpanel service');
assert(registeredSkills.length === 1 && registeredSkills[0].name === 'designpanel-guide', 'guide skill registered');
assert(
  [...tools.keys()].sort().join(',') === 'designpanel_board,designpanel_overview,designpanel_search',
  `exactly the three tools registered (got: ${[...tools.keys()].join(', ')})`,
);
const store = provided.get('designpanel');

async function callTool(name, args) {
  const tool = tools.get(name);
  if (!tool) throw new Error(`tool not registered: ${name}`);
  const value = await tool.execute(args ?? {});
  const rendered = tool.output.render(args ?? {}, value);
  if (!Array.isArray(rendered) || rendered[0]?.type !== 'text') throw new Error(`tool ${name} render shape`);
  return { value, text: rendered.map((p) => p.text).join('\n') };
}

// ---------- 2. tools against the seed ----------
const overview = await callTool('designpanel_overview');
assert(overview.value.name === '示例应用 · Demo', `overview: sample project name (got ${overview.value.name})`);
assert(overview.value.total_frames === 12, `overview: 12 frames (got ${overview.value.total_frames})`);
assert(overview.value.layers.map((l) => l.count).join(',') === '5,4,3', 'overview: layers 5/4/3');
assert(overview.value.codes.includes('s1-03') && overview.value.codes.includes('s3-03'), 'overview: code list spans s1-03..s3-03');

const byCode = await callTool('designpanel_search', { code: 'S2-02' });
assert(byCode.value.total === 1 && byCode.value.frames[0].title === '详情页', 'search: exact code S2-02 -> 详情页 (case-insensitive)');
const byKeyword = await callTool('designpanel_search', { keyword: '设置' });
assert(byKeyword.value.frames.some((f) => f.code === 's2-04'), 'search: keyword 设置 finds s2-04 设置');

const home = await callTool('designpanel_board', { code: 's1-03' });
assert(home.value.outgoing.some((o) => o.target_code === 's2-02'), 'board: s1-03 首页 outgoing includes -> s2-02');
const detail = await callTool('designpanel_board', { code: 's2-02' });
assert(detail.value.incoming.some((i) => i.from_code === 's1-03'), 'board: s2-02 详情页 incoming includes s1-03');
assert(detail.value.outgoing.some((o) => o.target_code === 's3-01'), 'board: s2-02 outgoing includes -> s3-01 播放页');
let boardMissThrew = false;
try { await callTool('designpanel_board', { code: 's9-99' }); } catch { boardMissThrew = true; }
assert(boardMissThrew, 'board: unknown code throws a clear error');

// ---------- 3. web routes: import / export / state ----------
const web = await import(path.join(root, 'lib', 'web.js'));
assert(web.name === 'designpanel-web' && web.PAGE_PATH === '/plugins/designpanel', 'web plugin name + page path');
const handler = web.createHandler(store);

function fakeReq(method, urlPath, body) {
  const req = Readable.from(body !== undefined ? [Buffer.from(body, 'utf8')] : []);
  req.method = method;
  req.url = urlPath;
  return req;
}
function fakeRes() {
  return {
    statusCode: 0, headers: {}, body: '',
    writeHead(status, headers) { this.statusCode = status; this.headers = headers; },
    end(body) { this.body = body ?? ''; },
  };
}
async function route(method, urlPath, body) {
  const res = fakeRes();
  await handler(fakeReq(method, urlPath, body), res);
  let json = null;
  try { json = JSON.parse(res.body); } catch { /* HTML page */ }
  return { status: res.statusCode, json, body: res.body };
}

const page = await route('GET', '/plugins/designpanel');
assert(page.status === 200 && page.body.includes('设计面板'), 'route: GET / serves the panel page');

const smallProject = {
  name: '冒烟测试项目',
  frames: [
    {
      id: 't-home', code: 's1-01', title: '测试首页', layer: 1, x: 0, y: 0, w: 360, h: 720,
      elements: [
        { id: 't-home-e1', label: '去详情', kind: 'button', x: 24, y: 500, w: 312, h: 48, link: 't-detail' },
        { id: 't-home-e2', label: '坏链接', kind: 'button', x: 24, y: 564, w: 312, h: 48, link: 't-missing' },
      ],
    },
    {
      id: 't-detail', code: 's2-01', title: '测试详情', layer: 2, x: 440, y: 0, w: 360, h: 720,
      elements: [
        { id: 't-detail-e1', label: '标题文本', kind: 'text', x: 16, y: 80, w: 328, h: 32 },
      ],
    },
  ],
};
const imported = await route('POST', '/plugins/designpanel/api/import', JSON.stringify(smallProject));
assert(imported.status === 200 && imported.json?.ok === true, `import: two-frame project accepted (status ${imported.status})`);
assert(imported.json?.frames === 2, 'import: response reports frames=2');
assert(
  Array.isArray(imported.json?.warnings) && imported.json.warnings.length === 1 && imported.json.warnings[0].includes('t-missing'),
  `import: dangling link reported as warning (got ${JSON.stringify(imported.json?.warnings)})`,
);

const after = await callTool('designpanel_overview');
assert(after.value.name === '冒烟测试项目' && after.value.total_frames === 2, 'import: overview tool now reflects the imported project');
const tBoard = await callTool('designpanel_board', { code: 's1-01' });
assert(tBoard.value.outgoing.length === 1 && tBoard.value.outgoing[0].target_code === 's2-01', 'import: dangling link dropped, good link kept');

const exported = await route('GET', '/plugins/designpanel/api/export');
assert(exported.status === 200 && exported.json?.name === '冒烟测试项目' && exported.json.frames.length === 2, 'export: round-trips the imported project');
const state = await route('GET', '/plugins/designpanel/api/state');
assert(state.status === 200 && state.json?.project?.name === '冒烟测试项目' && state.json?.overview?.total_frames === 2, 'state: serves the imported project + overview');

const broken1 = await route('POST', '/plugins/designpanel/api/import', JSON.stringify({ name: 'x', frames: 'nope' }));
assert(broken1.status === 400 && /frames/.test(broken1.json?.error ?? ''), `import: frames-not-array rejected with precise error (got ${broken1.json?.error})`);
const broken2 = await route('POST', '/plugins/designpanel/api/import', JSON.stringify({ frames: [{ id: 'a' }] }));
assert(broken2.status === 400 && /code/.test(broken2.json?.error ?? ''), `import: missing code rejected with precise error (got ${broken2.json?.error})`);
const broken3 = await route('POST', '/plugins/designpanel/api/import', '{not json');
assert(broken3.status === 400 && /JSON/.test(broken3.json?.error ?? ''), 'import: malformed JSON body rejected');
const stillThere = await callTool('designpanel_overview');
assert(stillThere.value.total_frames === 2 && stillThere.value.name === '冒烟测试项目', 'import: failed imports left the current project untouched');

// web apply() registers one prefix route.
const webRegs = [];
const webCtx = {
  designpanel: store,
  effect: (fn) => fn(),
  webServer: { register: (r) => webRegs.push(r) },
};
web.apply(webCtx);
assert(webRegs.length === 1 && webRegs[0].kind === 'prefix' && webRegs[0].path === '/plugins/designpanel', 'web apply: one prefix route registered');

// ---------- 4. client module shell ----------
const clientCode = readFileSync(path.join(root, 'lib', 'client.js'), 'utf8');
let captured = null;
const sandbox = {
  console,
  window: { __ModuleLoader__: { load: (m) => { captured = m; } } },
};
vm.createContext(sandbox);
vm.runInContext(clientCode, sandbox);
assert(captured && captured.id === 'dsh-plugin-designpanel', 'client: module id is the package name');
const ReactStub = {
  createElement: (type, props, ...children) => ({ type, props, children }),
  useState: (v) => [v, () => {}],
  useEffect: () => {},
  useRef: (v) => ({ current: v ?? null }),
  useCallback: (fn) => fn,
};
const clientMod = captured.factory((name) => {
  if (name === 'react') return ReactStub;
  throw new Error(`unexpected require: ${name}`);
});
assert(Array.isArray(clientMod.inject) && clientMod.inject.join(',') === 'slots,locale', 'client: factory returns inject [slots, locale]');
const slotRegs = [];
const clientCtx = {
  effect: (fn) => fn(),
  locale: { bind: () => (key) => key, register: () => {} },
  slots: {
    inject: (_name, cb) => cb(),
    register: (opts, comp) => slotRegs.push([opts, comp]),
  },
};
clientMod.apply(clientCtx);
const mainReg = slotRegs.find(([o]) => o.name === 'main');
const panelReg = slotRegs.find(([o]) => o.name === 'sidebar.panellist');
assert(mainReg && mainReg[0].key === 'designpanel' && typeof mainReg[1] === 'function', 'client: main slot registered with key designpanel');
assert(panelReg && panelReg[0].id === 'designpanel' && panelReg[0].order === 40 && typeof panelReg[0].label === 'function', 'client: sidebar.panellist row registered (id/order/label)');
const iconTree = panelReg[1]({ size: 18, active: false });
assert(iconTree && iconTree.type === 'svg', 'client: icon component renders an <svg>');

rmSync(tmpHome, { recursive: true, force: true });
console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) {
  console.log('FAILURES:\n- ' + failures.join('\n- '));
  process.exit(1);
}
