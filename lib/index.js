// dsh-plugin-designpanel — host (Node) half.
//
// Provides:
// - the `designpanel` service: a DesignStore over a JSON data file,
//   seeded on first run from seed/designpanel-seed.json (a generic
//   sample project — the published package carries no real design
//   data; users import their own project through POST /api/import);
// - the designpanel_* agent tools (overview / search / board);
// - the `designpanel-guide` skill carrying the numbering convention.
//
// The panel web page lives in the companion plugin `./web`
// (dsh-plugin-designpanel/web), which depends on this service and on
// webServer.
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import z from '@deepseek-ai/schemastery';
import { DesignStore } from './store.js';
import { registerTools } from './tools.js';
import { SKILL } from './skill.js';

export const name = 'designpanel';
export const inject = ['tools', 'skills'];

export const Config = z.object({
  // Directory holding the mutable data.json. Default:
  // $DSH_HOME/plugins/designpanel (or ~/.dsh/plugins/designpanel).
  dataDir: z.string(),
});

const here = path.dirname(fileURLToPath(import.meta.url));

export function resolveDataFile(config = {}) {
  if (config.dataDir) return path.join(config.dataDir, 'data.json');
  const dshHome = process.env.DSH_HOME ?? path.join(os.homedir(), '.dsh');
  return path.join(dshHome, 'plugins', 'designpanel', 'data.json');
}

export async function apply(ctx, config) {
  const store = await new DesignStore(
    resolveDataFile(config),
    path.join(here, '..', 'seed', 'designpanel-seed.json'),
  ).init();
  ctx.effect(() => ctx.provide('designpanel', store), 'designpanel: store service');
  registerTools(ctx, store);
  ctx.effect(() => ctx.skills.register(SKILL), 'designpanel: guide skill');
  const o = store.overview();
  console.log(`[designpanel] ready: project "${o.name}", ${o.total_frames} frames, ${o.total_links} links, data at ${store.dataFile}`);
}
