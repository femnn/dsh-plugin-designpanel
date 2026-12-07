// Design panel data store: a single JSON document on disk.
//
// The store owns the whole working state — one design project
// ({ id, name, frames: [...] }). It is deliberately boring: load once,
// mutate in memory, persist atomically (tmp file + rename) after every
// mutation. First run seeds the data file from the bundled generic
// sample project (seed/designpanel-seed.json). The bundled seed is a
// neutral demo only — real projects arrive through importProject()
// (POST /api/import) and replace the current project wholesale.
import { promises as fs } from 'node:fs';
import path from 'node:path';

function isNum(v) {
  return typeof v === 'number' && Number.isFinite(v);
}

function isId(v) {
  return (typeof v === 'string' && v !== '') || isNum(v);
}

function frameLabel(raw, i) {
  return `frames[${i}]${raw && typeof raw.code === 'string' && raw.code ? ` (${raw.code})` : ''}`;
}

/**
 * Validate an import payload and normalize it into a project object.
 *
 * Structural problems throw an Error with a precise, field-level
 * message — the web layer turns it into a 400, and nothing is imported
 * (no silent failures, no half-written state). A dangling element.link
 * (its target frame id is not in the payload) does NOT fail the import:
 * the link is dropped and a warning string is collected instead, so one
 * stale tap target cannot block a whole project.
 */
export function validateProject(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('导入数据必须是 JSON 对象：{ name, frames: [...] }');
  }
  if (!Array.isArray(payload.frames)) {
    throw new Error('缺少 frames 数组：项目数据必须是 { name, frames: [...] }');
  }
  const warnings = [];
  const ids = new Set();
  const frames = payload.frames.map((raw, i) => {
    const at = frameLabel(raw, i);
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error(`${at} 不是对象`);
    if (!isId(raw.id)) throw new Error(`${at} 缺少 id`);
    if (typeof raw.code !== 'string' || raw.code === '') throw new Error(`${at} 缺少 code（画板编号，如 s1-01）`);
    if (typeof raw.title !== 'string') throw new Error(`${at} 缺少 title`);
    if (!isNum(raw.layer)) throw new Error(`${at} 的 layer 必须是数字（层级）`);
    for (const f of ['x', 'y', 'w', 'h']) {
      if (!isNum(raw[f])) throw new Error(`${at} 的 ${f} 必须是数字`);
    }
    if (!Array.isArray(raw.elements)) throw new Error(`${at} 缺少 elements 数组`);
    const id = String(raw.id);
    if (ids.has(id)) throw new Error(`${at} 的 id 与其他画板重复：${id}`);
    ids.add(id);
    const elements = raw.elements.map((eraw, j) => {
      const eat = `${at} 的 elements[${j}]${eraw && typeof eraw.label === 'string' && eraw.label ? `（${eraw.label}）` : ''}`;
      if (!eraw || typeof eraw !== 'object' || Array.isArray(eraw)) throw new Error(`${eat} 不是对象`);
      if (!isId(eraw.id)) throw new Error(`${eat} 缺少 id`);
      if (typeof eraw.label !== 'string') throw new Error(`${eat} 缺少 label`);
      if (typeof eraw.kind !== 'string' || eraw.kind === '') throw new Error(`${eat} 缺少 kind`);
      for (const f of ['x', 'y', 'w', 'h']) {
        if (!isNum(eraw[f])) throw new Error(`${eat} 的 ${f} 必须是数字`);
      }
      const el = { id: String(eraw.id), label: eraw.label, kind: eraw.kind, x: eraw.x, y: eraw.y, w: eraw.w, h: eraw.h };
      if (eraw.link !== undefined && eraw.link !== null && eraw.link !== '') el.link = String(eraw.link);
      return el;
    });
    return { id, code: raw.code, title: raw.title, layer: raw.layer, x: raw.x, y: raw.y, w: raw.w, h: raw.h, elements };
  });
  // Second pass: drop dangling links, with warnings (never fatal).
  for (const frame of frames) {
    for (const el of frame.elements) {
      if (el.link && !ids.has(el.link)) {
        warnings.push(`画板 ${frame.code} 的元素「${el.label}」的 link 指向不存在的画板 ${el.link}，已忽略该链接`);
        delete el.link;
      }
    }
  }
  const project = {
    id: isId(payload.id) ? String(payload.id) : `project-${Date.now()}`,
    name: typeof payload.name === 'string' && payload.name !== '' ? payload.name : '未命名项目',
    frames,
  };
  return { project, warnings };
}

export class DesignStore {
  /**
   * @param {string} dataFile - absolute path of the mutable data JSON.
   * @param {string} seedFile - absolute path of the bundled seed JSON.
   */
  constructor(dataFile, seedFile) {
    this.dataFile = dataFile;
    this.seedFile = seedFile;
    this.data = null;
  }

  async init() {
    try {
      this.data = JSON.parse(await fs.readFile(this.dataFile, 'utf8'));
    } catch {
      this.data = null;
    }
    if (!this.data || !this.data.project || !Array.isArray(this.data.project.frames)) {
      const seed = JSON.parse(await fs.readFile(this.seedFile, 'utf8'));
      const { project } = validateProject(seed.project ?? seed);
      this.data = { project };
      await this.save();
    }
    return this;
  }

  async save() {
    await fs.mkdir(path.dirname(this.dataFile), { recursive: true });
    const tmp = `${this.dataFile}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(this.data, null, 1), 'utf8');
    await fs.rename(tmp, this.dataFile);
  }

  get project() {
    return this.data.project;
  }

  frames() {
    return this.data.project.frames;
  }

  /** Find a frame by code (case-insensitive) first, then by id. */
  findFrame(codeOrId) {
    if (codeOrId === undefined || codeOrId === null || codeOrId === '') return null;
    const key = String(codeOrId);
    return this.frames().find((f) => f.code.toLowerCase() === key.toLowerCase())
      ?? this.frames().find((f) => f.id === key)
      ?? null;
  }

  /** Project overview: layers, per-layer counts, the full code list. */
  overview() {
    const frames = this.frames();
    const byLayer = new Map();
    for (const f of frames) {
      if (!byLayer.has(f.layer)) byLayer.set(f.layer, []);
      byLayer.get(f.layer).push(f);
    }
    const layers = [...byLayer.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([layer, fs]) => ({
        layer,
        count: fs.length,
        codes: fs.map((f) => f.code),
        frames: fs.map((f) => ({ code: f.code, title: f.title })),
      }));
    return {
      id: this.project.id,
      name: this.project.name,
      total_frames: frames.length,
      total_links: frames.reduce((n, f) => n + f.elements.filter((e) => e.link).length, 0),
      layers,
      codes: frames.map((f) => f.code),
    };
  }

  /** Exact match on code, or fuzzy match on title (and code substring). */
  search({ code, keyword } = {}) {
    let out = this.frames();
    if (code) {
      const c = String(code).toLowerCase();
      out = out.filter((f) => f.code.toLowerCase() === c);
    } else if (keyword) {
      const k = String(keyword).toLowerCase();
      out = out.filter((f) => f.title.toLowerCase().includes(k) || f.code.toLowerCase().includes(k));
    }
    return out.map((f) => ({
      id: f.id,
      code: f.code,
      title: f.title,
      layer: f.layer,
      elements: f.elements.length,
      links_out: f.elements.filter((e) => e.link).length,
    }));
  }

  /**
   * One frame in full: its elements, its outgoing jumps (element ->
   * target frame, resolved to code/title), and its incoming jumps
   * (which frames' elements point here).
   */
  board(codeOrId) {
    const frame = this.findFrame(codeOrId);
    if (!frame) return null;
    const byId = new Map(this.frames().map((f) => [f.id, f]));
    const outgoing = [];
    for (const el of frame.elements) {
      if (!el.link) continue;
      const target = byId.get(el.link);
      outgoing.push({
        element_id: el.id,
        element: el.label,
        target_id: el.link,
        target_code: target ? target.code : null,
        target_title: target ? target.title : null,
      });
    }
    const incoming = [];
    for (const f of this.frames()) {
      for (const el of f.elements) {
        if (el.link === frame.id) incoming.push({ from_code: f.code, from_title: f.title, element: el.label });
      }
    }
    return { ...frame, outgoing, incoming };
  }

  /**
   * Replace the current project with an imported one. Validation runs
   * first (validateProject throws on structural errors, before any
   * state changes), then the new project is swapped in and persisted.
   * Returns { frames, warnings }.
   */
  async importProject(payload) {
    const { project, warnings } = validateProject(payload);
    this.data = { project };
    await this.save();
    return { frames: project.frames.length, warnings };
  }

  /** The current project, complete (backup / round-trip). */
  exportProject() {
    return this.data.project;
  }
}
