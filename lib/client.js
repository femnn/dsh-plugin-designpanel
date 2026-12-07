// dsh-plugin-designpanel — client half (Web UI).
//
// Standard dsh panel plugin, following the slot model of dsh 0.2.x:
//
//   - `sidebar.panellist` (list slot): one panel row, id 'designpanel',
//     order 40. The sidebar owns the button; we only supply the icon
//     component and the `label` metadata.
//   - `main` (keyed slot): the panel page, key 'designpanel'. `main` is
//     dispatched by the sidebar's active panel id — with no panel
//     selected the host falls back to key 'conversation', so this page
//     and the conversation view are two keys of the same slot.
//
// The page is hand-written React on the `react` baseline only. No
// @deepseek-ai client package is required here: those drift between
// versions, and a throwing component blanks its slot. Data comes from
// the host companion plugin's same-origin JSON API (lib/web.js):
//
//   GET  /plugins/designpanel/api/state   full project + overview
//   GET  /plugins/designpanel/api/export  current project JSON
//   POST /plugins/designpanel/api/import  replace the project
//
// The page is a canvas viewer: drag to pan, wheel to zoom, frames are
// phone cards with the red #E60023 code badge, elements with a link are
// tap targets — clicking one jumps to (and centers) the target frame
// with a flash ring, a hint bar names the jump for 3 seconds, and the
// back button walks the jump stack back. The toolbar also carries
// search (filter by code/title), 导入数据 and 导出数据.
//
// The host route GET /plugins/designpanel (lib/panel.html) stays as a
// direct/fallback page for opening the panel outside the Web UI shell.
window.__ModuleLoader__.load({
  id: 'dsh-plugin-designpanel',
  factory(require) {
    const React = require('react');
    const h = React.createElement;

    const NS = 'designpanel';
    const PANEL_ID = 'designpanel';
    const API = '/plugins/designpanel';

    const zh = {
      panel: '设计面板',
      title: '设计面板',
      loading: '加载中…',
      loadFailed: '加载失败：{error}',
      retry: '重试',
      searchPlaceholder: '搜索编号 / 标题（如 s2-02）',
      back: '← 返回',
      fit: '适应画布',
      importData: '导入数据',
      exportData: '导出数据',
      meta: '项目「{name}」· {frames} 张画板 · {links} 条跳转',
      empty: '暂无画板。用「导入数据」导入一个项目 JSON。',
      layerBand: '第 {layer} 层',
      backTo: '← 返回 {code} · {title}',
      searchTo: '搜索定位 → {code} · {title}',
      importTitle: '导入设计数据',
      importHelp: '选择一个项目 JSON 文件，或把 JSON 直接粘贴到下方。格式：{ "name": "项目名", "frames": [ … ] }。导入会整项目替换当前数据；指向不存在画板的 link 会被忽略并在结果里列出。',
      pastePlaceholder: '把项目 JSON 粘贴到这里',
      doImport: '导入',
      cancel: '取消',
      importNeedInput: '请先选择一个 JSON 文件，或把 JSON 粘贴到文本框里。',
      importOk: '导入成功：{frames} 张画板。',
      importWarnings: '注意（以下链接已忽略）：',
      importFailed: '导入失败：{error}',
      exportFailed: '导出失败：{error}',
      fallbackHint: '页面版打不开时，可直接访问 /plugins/designpanel',
    };

    const en = {
      panel: 'Design Panel',
      title: 'Design Panel',
      loading: 'Loading…',
      loadFailed: 'Failed to load: {error}',
      retry: 'Retry',
      searchPlaceholder: 'Search code / title (e.g. s2-02)',
      back: '← Back',
      fit: 'Fit canvas',
      importData: 'Import data',
      exportData: 'Export data',
      meta: 'Project "{name}" · {frames} frames · {links} links',
      empty: 'No frames yet. Use Import data to load a project JSON.',
      layerBand: 'Layer {layer}',
      backTo: '← Back to {code} · {title}',
      searchTo: 'Search → {code} · {title}',
      importTitle: 'Import design data',
      importHelp: 'Pick a project JSON file, or paste JSON below. Shape: { "name": "Project", "frames": [ … ] }. Import replaces the whole project; links pointing at missing frames are dropped and listed in the result.',
      pastePlaceholder: 'Paste the project JSON here',
      doImport: 'Import',
      cancel: 'Cancel',
      importNeedInput: 'Pick a JSON file first, or paste JSON into the box.',
      importOk: 'Imported: {frames} frames.',
      importWarnings: 'Heads up (these links were dropped):',
      importFailed: 'Import failed: {error}',
      exportFailed: 'Export failed: {error}',
      fallbackHint: 'If this page fails, open the direct page at /plugins/designpanel',
    };

    function interpolate(text, params) {
      if (!params) return String(text);
      return String(text).replace(/\{(\w+)\}/g, (m, k) => (params[k] === undefined ? m : String(params[k])));
    }

    const styles = {
      root: { position: 'relative', height: '100%', display: 'flex', flexDirection: 'column', background: '#ececea', color: '#1c1c1a', fontFamily: 'system-ui, -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif' },
      header: { display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap', padding: '10px 16px', borderBottom: '1px solid rgba(128,128,128,.3)' },
      title: { fontSize: '17px', margin: 0, fontWeight: 700 },
      meta: { fontSize: '12px', opacity: 0.6 },
      spacer: { flex: 1 },
      search: { width: '240px', padding: '7px 10px', borderRadius: '8px', border: '1px solid rgba(128,128,128,.45)', background: 'transparent', color: 'inherit', fontSize: '13px' },
      btn: { border: '1px solid rgba(128,128,128,.45)', background: 'transparent', color: 'inherit', borderRadius: '8px', padding: '6px 12px', fontSize: '13px', cursor: 'pointer' },
      btnPrimary: { background: '#E60023', borderColor: '#E60023', color: '#fff', fontWeight: 600 },
      btnOff: { opacity: 0.4, cursor: 'default' },
      viewport: { position: 'relative', flex: 1, overflow: 'hidden', cursor: 'grab', touchAction: 'none' },
      world: { position: 'absolute', left: 0, top: 0, transformOrigin: '0 0' },
      band: { position: 'absolute', fontSize: '44px', fontWeight: 800, letterSpacing: '2px', opacity: 0.13, whiteSpace: 'nowrap', pointerEvents: 'none' },
      frame: { position: 'absolute', background: '#f4f4f2', color: '#1c1c1a', border: '1px solid rgba(0,0,0,.18)', borderRadius: '22px', boxShadow: '0 6px 24px rgba(0,0,0,.14)', overflow: 'hidden', transition: 'opacity .15s ease' },
      frameDim: { opacity: 0.25 },
      frameMatch: { outline: '3px solid #E60023', outlineOffset: '2px' },
      fhead: { position: 'absolute', left: '10px', top: '10px', right: '10px', display: 'flex', alignItems: 'center', gap: '8px', zIndex: 3, pointerEvents: 'none' },
      badge: { background: '#E60023', color: '#fff', fontWeight: 800, fontSize: '13px', padding: '3px 9px', borderRadius: '999px', boxShadow: '0 2px 6px rgba(0,0,0,.25)', letterSpacing: '.5px' },
      ftitle: { fontSize: '14px', fontWeight: 600, color: '#333' },
      el: { position: 'absolute', border: '1px solid rgba(0,0,0,.14)', borderRadius: '8px', background: 'rgba(0,0,0,.045)', color: '#444', fontSize: '12px', display: 'flex', alignItems: 'center', justifyContent: 'center', textAlign: 'center', padding: '2px 4px', overflow: 'hidden' },
      elLinked: { borderColor: '#E60023', borderWidth: '2px', color: '#b3001b', background: 'rgba(230,0,35,.06)', cursor: 'pointer', fontWeight: 600 },
      hint: { position: 'absolute', left: '50%', bottom: '22px', transform: 'translateX(-50%)', background: 'rgba(20,20,20,.92)', color: '#fff', borderRadius: '999px', padding: '9px 10px 9px 18px', fontSize: '14px', display: 'flex', alignItems: 'center', gap: '12px', zIndex: 20, maxWidth: '92%' },
      hintClose: { border: 'none', background: 'rgba(255,255,255,.16)', color: '#fff', width: '24px', height: '24px', borderRadius: '999px', cursor: 'pointer', fontSize: '13px', lineHeight: 1, flex: 'none' },
      note: { position: 'absolute', left: '50%', top: '42%', transform: 'translate(-50%,-50%)', fontSize: '14px', opacity: 0.55, pointerEvents: 'none' },
      stateBox: { padding: '44px 32px', fontSize: '14px', opacity: 0.7 },
      modalWrap: { position: 'absolute', inset: 0, background: 'rgba(0,0,0,.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 30 },
      modal: { width: 'min(620px, 92%)', maxHeight: '88%', overflow: 'auto', background: '#fff', color: '#1c1c1a', borderRadius: '14px', padding: '20px 22px' },
      modalTitle: { margin: '0 0 6px', fontSize: '16px' },
      modalHelp: { fontSize: '13px', opacity: 0.75, margin: '4px 0 10px', lineHeight: 1.6 },
      textarea: { width: '100%', minHeight: '150px', borderRadius: '8px', border: '1px solid rgba(128,128,128,.45)', background: 'transparent', color: 'inherit', fontSize: '12px', padding: '8px', fontFamily: 'ui-monospace, Menlo, monospace', boxSizing: 'border-box' },
      modalRow: { display: 'flex', gap: '8px', alignItems: 'center', marginTop: '12px', flexWrap: 'wrap' },
      result: { marginTop: '12px', fontSize: '13px', lineHeight: 1.6, whiteSpace: 'pre-wrap', wordBreak: 'break-word' },
      resultErr: { color: '#d61f2c' },
      resultWarn: { color: '#b97a06' },
    };

    const CSS = [
      '@keyframes dp-flashring { 0% { box-shadow: 0 0 0 0 rgba(230,0,35,.85); } 100% { box-shadow: 0 0 0 26px rgba(230,0,35,0); } }',
      '.dp-frame-flash { animation: dp-flashring .8s ease-out 2; outline: 3px solid #E60023; outline-offset: 3px; }',
      '.dp-el-linked:hover { background: rgba(230,0,35,.14) !important; }',
    ].join('\n');

    // Sidebar icon: stacked frames (a design canvas). The host passes
    // { size, active }; color comes from currentColor so both themes
    // work untouched.
    function DesignPanelIcon({ size = 18, active }) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        'aria-hidden': 'true', focusable: 'false', style: { display: 'block' },
      },
        h('rect', {
          x: 3, y: 3, width: 8.5, height: 13, rx: 2,
          stroke: 'currentColor', strokeWidth: 1.6,
          fill: active ? 'currentColor' : 'none', fillOpacity: active ? 0.16 : 0,
        }),
        h('rect', {
          x: 12.5, y: 8, width: 8.5, height: 13, rx: 2,
          stroke: 'currentColor', strokeWidth: 1.6,
          fill: active ? 'currentColor' : 'none', fillOpacity: active ? 0.16 : 0,
        }),
        h('circle', { cx: 7.25, cy: 6.5, r: 1.1, fill: '#E60023', stroke: 'none' }));
    }

    function DesignPanelPage({ t }) {
      const tr = typeof t === 'function' ? t : (key, params) => interpolate(zh[key] ?? key, params);
      const [status, setStatus] = React.useState('loading');
      const [project, setProject] = React.useState(null);
      const [overview, setOverview] = React.useState(null);
      const [error, setError] = React.useState('');
      const [attempt, setAttempt] = React.useState(0);
      const [view, setView] = React.useState({ scale: 0.4, tx: 40, ty: 40 });
      const [keyword, setKeyword] = React.useState('');
      const [backStack, setBackStack] = React.useState([]);
      const [flashId, setFlashId] = React.useState(null);
      const [hint, setHint] = React.useState('');
      const [importOpen, setImportOpen] = React.useState(false);
      const [importText, setImportText] = React.useState('');
      const [importResult, setImportResult] = React.useState(null); // { kind: 'ok'|'warn'|'err', text }
      const viewportRef = React.useRef(null);
      const dragRef = React.useRef(null);
      const fileRef = React.useRef(null);
      const hintTimerRef = React.useRef(null);
      const currentRef = React.useRef(null);

      const byId = React.useCallback((id) => (project ? project.frames.find((f) => f.id === id) : null), [project]);

      React.useEffect(() => {
        let alive = true;
        setStatus('loading');
        fetch(API + '/api/state')
          .then((r) => {
            if (!r.ok) throw new Error('HTTP ' + r.status);
            return r.json();
          })
          .then((json) => {
            if (!alive) return;
            setProject(json.project);
            setOverview(json.overview);
            setBackStack([]);
            currentRef.current = json.project.frames.length ? json.project.frames[0].id : null;
            setStatus('ready');
          })
          .catch((e) => {
            if (!alive) return;
            setError(String((e && e.message) || e));
            setStatus('error');
          });
        return () => { alive = false; };
      }, [attempt]);

      // Fit once the project first renders.
      const fittedFor = React.useRef(null);
      React.useEffect(() => {
        if (status !== 'ready' || !project || !project.frames.length) return;
        if (fittedFor.current === project) return;
        fittedFor.current = project;
        fitView();
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [status, project]);

      function bounds() {
        if (!project || !project.frames.length) return null;
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (const f of project.frames) {
          x0 = Math.min(x0, f.x); y0 = Math.min(y0, f.y - 70);
          x1 = Math.max(x1, f.x + f.w); y1 = Math.max(y1, f.y + f.h);
        }
        return { x0, y0, x1, y1 };
      }

      function fitView() {
        const vp = viewportRef.current;
        const b = bounds();
        if (!vp || !b) return;
        const vw = vp.clientWidth, vh = vp.clientHeight;
        const scale = Math.max(Math.min((vw - 48) / (b.x1 - b.x0), (vh - 48) / (b.y1 - b.y0), 1), 0.02);
        setView({
          scale,
          tx: (vw - (b.x1 - b.x0) * scale) / 2 - b.x0 * scale,
          ty: (vh - (b.y1 - b.y0) * scale) / 2 - b.y0 * scale,
        });
      }

      function centerOn(frame, baseView) {
        const vp = viewportRef.current;
        if (!vp || !frame) return;
        const v = baseView || view;
        const scale = v.scale < 0.22 ? 0.45 : v.scale;
        setView({
          scale,
          tx: vp.clientWidth / 2 - (frame.x + frame.w / 2) * scale,
          ty: vp.clientHeight / 2 - (frame.y + frame.h / 2) * scale,
        });
        currentRef.current = frame.id;
      }

      function showHint(text) {
        setHint(text);
        if (hintTimerRef.current) clearTimeout(hintTimerRef.current);
        hintTimerRef.current = setTimeout(() => setHint(''), 3000);
      }

      function flash(frame) {
        setFlashId(frame.id);
        setTimeout(() => setFlashId((cur) => (cur === frame.id ? null : cur)), 1700);
      }

      function jump(source, element, target) {
        if (source) setBackStack((s) => [...s, source.id]);
        centerOn(target);
        flash(target);
        showHint(`${element.label} → ${target.code} · ${target.title}`);
      }

      function goBack() {
        if (!backStack.length) return;
        const id = backStack[backStack.length - 1];
        setBackStack((s) => s.slice(0, -1));
        const frame = byId(id);
        if (frame) {
          centerOn(frame);
          flash(frame);
          showHint(tr('backTo', { code: frame.code, title: frame.title }));
        }
      }

      function onWheel(e) {
        e.preventDefault();
        const vp = viewportRef.current;
        if (!vp) return;
        const rect = vp.getBoundingClientRect();
        const cx = e.clientX - rect.left, cy = e.clientY - rect.top;
        setView((v) => {
          const factor = Math.exp(-e.deltaY * 0.0012);
          const next = Math.min(3, Math.max(0.03, v.scale * factor));
          const wx = (cx - v.tx) / v.scale, wy = (cy - v.ty) / v.scale;
          return { scale: next, tx: cx - wx * next, ty: cy - wy * next };
        });
      }

      function onPointerDown(e) {
        dragRef.current = { x: e.clientX, y: e.clientY, tx: view.tx, ty: view.ty, moved: false };
        if (viewportRef.current) viewportRef.current.setPointerCapture(e.pointerId);
      }

      function onPointerMove(e) {
        const d = dragRef.current;
        if (!d) return;
        const dx = e.clientX - d.x, dy = e.clientY - d.y;
        if (Math.abs(dx) + Math.abs(dy) > 5) d.moved = true;
        if (d.moved) setView((v) => ({ ...v, tx: d.tx + dx, ty: d.ty + dy }));
      }

      function onPointerUp(e) {
        const d = dragRef.current;
        dragRef.current = null;
        if (!d || d.moved) return;
        const node = e.target && e.target.closest ? e.target.closest('[data-dp-link]') : null;
        if (!node) return;
        const source = byId(node.getAttribute('data-dp-frame'));
        const target = byId(node.getAttribute('data-dp-link'));
        if (target) jump(source, { label: node.getAttribute('data-dp-label') || '' }, target);
      }

      function onSearchEnter() {
        if (!project) return;
        const kw = keyword.trim().toLowerCase();
        if (!kw) return;
        const first = project.frames.find((f) => f.code.toLowerCase().includes(kw) || f.title.toLowerCase().includes(kw));
        if (!first) return;
        const source = currentRef.current ? byId(currentRef.current) : null;
        if (source && source.id !== first.id) setBackStack((s) => [...s, source.id]);
        centerOn(first);
        flash(first);
        showHint(tr('searchTo', { code: first.code, title: first.title }));
      }

      async function doImport() {
        let text = importText.trim();
        const file = fileRef.current && fileRef.current.files ? fileRef.current.files[0] : null;
        if (file) text = await file.text();
        if (!text) {
          setImportResult({ kind: 'err', text: tr('importNeedInput') });
          return;
        }
        try {
          const r = await fetch(API + '/api/import', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: text,
          });
          const v = await r.json().catch(() => null);
          if (!r.ok || !v || !v.ok) {
            setImportResult({ kind: 'err', text: tr('importFailed', { error: (v && v.error) ? v.error : 'HTTP ' + r.status }) });
            return;
          }
          let msg = tr('importOk', { frames: v.frames });
          if (v.warnings && v.warnings.length) {
            msg += '\n' + tr('importWarnings') + '\n' + v.warnings.map((w) => '· ' + w).join('\n');
            setImportResult({ kind: 'warn', text: msg });
          } else {
            setImportResult({ kind: 'ok', text: msg });
          }
          fittedFor.current = null;
          setAttempt((a) => a + 1);
        } catch (err) {
          setImportResult({ kind: 'err', text: tr('importFailed', { error: String((err && err.message) || err) }) });
        }
      }

      async function doExport() {
        try {
          const r = await fetch(API + '/api/export');
          if (!r.ok) throw new Error('HTTP ' + r.status);
          const data = await r.json();
          const blob = new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' });
          const a = document.createElement('a');
          a.href = URL.createObjectURL(blob);
          a.download = (data.name || 'designpanel') + '.json';
          a.click();
          setTimeout(() => URL.revokeObjectURL(a.href), 4000);
        } catch (err) {
          showHint(tr('exportFailed', { error: String((err && err.message) || err) }));
        }
      }

      const header = h('header', { style: styles.header },
        h('h1', { style: styles.title }, tr('title')),
        status === 'ready' && overview
          ? h('span', { style: styles.meta }, tr('meta', { name: overview.name, frames: overview.total_frames, links: overview.total_links }))
          : null,
        h('span', { style: styles.spacer }),
        h('input', {
          type: 'search', style: styles.search, value: keyword,
          placeholder: tr('searchPlaceholder'),
          onChange: (e) => setKeyword(e.target.value),
          onKeyDown: (e) => { if (e.key === 'Enter') onSearchEnter(); },
        }),
        h('button', {
          type: 'button',
          style: { ...styles.btn, ...(backStack.length ? null : styles.btnOff) },
          disabled: !backStack.length,
          onClick: goBack,
        }, tr('back')),
        h('button', { type: 'button', style: styles.btn, onClick: fitView }, tr('fit')),
        h('button', {
          type: 'button', style: styles.btn,
          onClick: () => { setImportResult(null); setImportOpen(true); },
        }, tr('importData')),
        h('button', { type: 'button', style: styles.btn, onClick: doExport }, tr('exportData')));

      if (status === 'loading') {
        return h('div', { style: styles.root }, h('style', null, CSS), header,
          h('div', { style: styles.stateBox }, tr('loading')));
      }

      if (status === 'error') {
        return h('div', { style: styles.root }, h('style', null, CSS), header,
          h('div', { style: styles.stateBox },
            h('div', null, tr('loadFailed', { error })),
            h('div', { style: { marginTop: '12px' } },
              h('button', { type: 'button', style: styles.btn, onClick: () => setAttempt((a) => a + 1) }, tr('retry'))),
            h('div', { style: { marginTop: '10px', fontSize: '12px' } }, tr('fallbackHint'))));
      }

      const kw = keyword.trim().toLowerCase();
      const layers = new Map();
      for (const f of project.frames) {
        if (!layers.has(f.layer)) layers.set(f.layer, []);
        layers.get(f.layer).push(f);
      }
      const bands = [...layers.entries()].sort((a, b) => a[0] - b[0]).map(([layer, fs]) => {
        const minY = Math.min(...fs.map((f) => f.y));
        const minX = Math.min(...fs.map((f) => f.x));
        return h('div', {
          key: 'band-' + layer, style: { ...styles.band, left: minX + 'px', top: (minY - 64) + 'px' },
        }, tr('layerBand', { layer }));
      });
      const frameNodes = project.frames.map((f) => {
        const matched = kw ? (f.code.toLowerCase().includes(kw) || f.title.toLowerCase().includes(kw)) : null;
        return h('section', {
          key: f.id,
          className: flashId === f.id ? 'dp-frame-flash' : undefined,
          style: {
            ...styles.frame,
            left: f.x + 'px', top: f.y + 'px', width: f.w + 'px', height: f.h + 'px',
            ...(kw ? (matched ? styles.frameMatch : styles.frameDim) : null),
          },
        },
          h('div', { style: styles.fhead },
            h('span', { style: styles.badge }, f.code),
            h('span', { style: styles.ftitle }, f.title)),
          f.elements.map((el) => h('div', {
            key: el.id,
            className: el.link ? 'dp-el-linked' : undefined,
            ...(el.link ? { 'data-dp-link': el.link, 'data-dp-frame': f.id, 'data-dp-label': el.label } : null),
            style: {
              ...styles.el,
              ...(el.link ? styles.elLinked : null),
              left: el.x + 'px', top: el.y + 'px', width: el.w + 'px', height: el.h + 'px',
            },
          }, el.label)));
      });

      const importModal = importOpen
        ? h('div', { style: styles.modalWrap },
            h('div', { style: styles.modal },
              h('h2', { style: styles.modalTitle }, tr('importTitle')),
              h('p', { style: styles.modalHelp }, tr('importHelp')),
              h('input', { type: 'file', accept: '.json,application/json', ref: fileRef }),
              h('p', { style: styles.modalHelp }, 'JSON:'),
              h('textarea', {
                style: styles.textarea, value: importText,
                placeholder: tr('pastePlaceholder'),
                onChange: (e) => setImportText(e.target.value),
              }),
              h('div', { style: styles.modalRow },
                h('button', { type: 'button', style: { ...styles.btn, ...styles.btnPrimary }, onClick: doImport }, tr('doImport')),
                h('button', { type: 'button', style: styles.btn, onClick: () => setImportOpen(false) }, tr('cancel'))),
              importResult
                ? h('div', {
                    style: {
                      ...styles.result,
                      ...(importResult.kind === 'err' ? styles.resultErr : importResult.kind === 'warn' ? styles.resultWarn : null),
                    },
                  }, importResult.text)
                : null))
        : null;

      return h('div', { style: styles.root },
        h('style', null, CSS),
        header,
        h('div', {
          ref: viewportRef, style: styles.viewport,
          onWheel, onPointerDown, onPointerMove, onPointerUp,
        },
          h('div', {
            style: { ...styles.world, transform: `translate(${view.tx}px, ${view.ty}px) scale(${view.scale})` },
          }, bands, frameNodes),
          project.frames.length ? null : h('div', { style: styles.note }, tr('empty')),
          hint
            ? h('div', { style: styles.hint, role: 'status' },
                h('span', null, hint),
                h('button', {
                  type: 'button', style: styles.hintClose, 'aria-label': 'close',
                  onClick: () => { if (hintTimerRef.current) clearTimeout(hintTimerRef.current); setHint(''); },
                }, '×'))
            : null),
        importModal);
    }

    const inject = ['slots', 'locale'];

    function apply(ctx) {
      const t = ctx.locale.bind(NS);
      ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'designpanel: dictionaries');
      ctx.slots.inject('main', () => ctx.slots.register(
        { name: 'main', key: PANEL_ID, locale: NS }, DesignPanelPage));
      ctx.slots.inject('sidebar.panellist', () => ctx.slots.register(
        { name: 'sidebar.panellist', id: PANEL_ID, order: 40, locale: NS, label: () => t('panel') }, DesignPanelIcon));
    }

    return { inject, apply };
  },
});
