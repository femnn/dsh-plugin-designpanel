// Agent tools for the design panel. All tools read through the shared
// DesignStore provided as the `designpanel` service, so they always see
// the current (possibly just-imported) project — never the static seed.
import { defineTool } from '@deepseek-ai/dsh-tools';

const JSON_OUT = { type: 'json' };

function text(value) {
  return [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, null, 1) }];
}

function frameLine(f) {
  return `${f.code} 《${f.title}》（第 ${f.layer} 层，${f.elements} 个元素，出边跳转 ${f.links_out} 条）`;
}

export function registerTools(ctx, store) {
  const register = (tool) => ctx.effect(() => ctx.tools.register(tool), `designpanel: tool ${tool.name}`);

  register(defineTool({
    name: 'designpanel_overview',
    description: 'Overview of the current design-panel project: project name, the layer division (层级）, how many frames （画板） each layer holds, and the full list of frame codes (s<layer>-<seq>, e.g. s1-01). Start here when the user asks about the panel structure.',
    parameters: {},
    output: {
      schema: JSON_OUT,
      render: (_args, v) => text([
        `项目「${v.name}」：共 ${v.total_frames} 张画板，${v.total_links} 条跳转链接。`,
        ...v.layers.map((l) => `第 ${l.layer} 层（${l.count} 张）：${l.frames.map((f) => `${f.code} ${f.title}`).join('、')}`),
      ].join('\n')),
    },
    execute: async () => store.overview(),
  }));

  register(defineTool({
    name: 'designpanel_search',
    description: 'Find frames （画板） in the design panel. Pass `code` for an exact code lookup (s<layer>-<seq>, case-insensitive), or `keyword` for a fuzzy title match. Returns matching frames with their layer, element count and outgoing-link count.',
    parameters: {
      code: { type: 'string', description: 'Exact frame code, e.g. s2-02. Takes precedence over keyword.' },
      keyword: { type: 'string', description: 'Keyword matched against frame titles (and codes).' },
    },
    output: {
      schema: JSON_OUT,
      render: (_args, v) => text(v.frames.length
        ? [`找到 ${v.total} 张画板：`, ...v.frames.map(frameLine)].join('\n')
        : '没有找到匹配的画板。'),
    },
    execute: async (args) => {
      const frames = store.search({ code: args.code, keyword: args.keyword });
      return { total: frames.length, frames };
    },
  }));

  register(defineTool({
    name: 'designpanel_board',
    description: 'Full detail of one frame （画板）: its elements, its outgoing jumps (which element taps through to which frame), and its incoming jumps (which frames link into it). Look the frame up by code (e.g. s1-03) or by frame id.',
    parameters: {
      code: { type: 'string', required: true, description: 'Frame code, e.g. s1-03 (a frame id also works).' },
    },
    output: {
      schema: JSON_OUT,
      render: (_args, v) => text([
        `${v.code} 《${v.title}》（第 ${v.layer} 层，${v.w}x${v.h}）`,
        `元素 ${v.elements.length} 个：`,
        ...v.elements.map((e) => `- ${e.label}（${e.kind}）${e.link ? ' → 可点击跳转' : ''}`),
        v.outgoing.length ? `出边跳转：${v.outgoing.map((o) => `「${o.element}」→ ${o.target_code} ${o.target_title}`).join('；')}` : '出边跳转：无',
        v.incoming.length ? `入边（跳进本页）：${v.incoming.map((i) => `${i.from_code} ${i.from_title} 的「${i.element}」`).join('；')}` : '入边：无',
      ].join('\n')),
    },
    execute: async (args) => {
      const board = store.board(args.code);
      if (!board) throw new Error(`找不到画板：${args.code}（先用 designpanel_overview 看全部编号）`);
      return board;
    },
  }));
}
