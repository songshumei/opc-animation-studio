// Prototype: build the series → episode → segment → scene → line → shot tree from real files + mock scenes.
import {api, EpStatus} from '../api';
import {Role} from './mock';
import {tx} from '../i18n';

export type KItem = {id: string; title: string; ep: number | null; kind: 'event' | 'myth' | 'chain'; group: string; fields: Record<string, string>};
export type Line = {id: string; seg: string; text: string; speak: boolean; from: number; to: number; carryIn?: boolean; raw?: any; year?: number; pause?: number; hold?: number; refs: string[];
  opens: string[]; closes: string[]; quote?: [string, string]; shots: string[]; scene?: string; who?: string; en?: string};
export type Scene = {id: string; sid: string | null; no: number; seg: string; role: Role | '待分场'; point: string; visual: string; year: number | null;
  assets: string[]; lines: Line[]; from: number; to: number; refs: string[]; raw?: any};
export type SegPlan = {title: string; secs: number; fields: [string, string][]; ids: string[]; raw?: any};
export type Segment = {id: string; title: string; goal: string; scenes: Scene[]; from: number; to: number; plan?: SegPlan};
export type Episode = {id: string; title: string; total: number; target: number; st: EpStatus | null; doc: any; segments: Segment[]; scenes: Scene[];
  questions: Record<string, string>; planSecs?: number; version: string; hasEn?: boolean; genre?: Genre};
export type Series = {id: string; title: string; pitch: string; episodes: Episode[]; knowledge: KItem[]; minutes: number; projectVersion: string | null;
  story: {main: string; links: string; version: string | null; path: string | null}; config: any;
  knowledgeText: string; knowledgeVersion: string | null; flow: any; hint: string;
  options: {voices: [string, string][]; gates: [string, string][]; levels: string[]; bgms: string[]; hook_kinds: string[]; langs: [string, string][]; genres: [string, string][]; blocks?: Record<string, any>};
  genre: Genre;
  ownSettings: Record<string, Record<string, any>>};   // episode -> the voice / rate / music settings it sets itself

const epOf = (t: string, n: number): number | null => {
  const m = t.match(/ep(\d+)/);
  if (m) return +m[1];
  if (t.includes('上集')) return 1;
  if (t.includes('下集')) return n;
  return null;
};

/** Numbered items of the knowledge map (tables with 编号 + 秒 columns). */
export function parseKnowledge(text: string, nEps: number): KItem[] {
  const items: KItem[] = [];
  let header: string[] | null = null, ctx: number | null = null, label = '', h3 = '';
  for (const line of text.split('\n')) {
    if (line.startsWith('#')) {
      const e = epOf(line, nEps);
      ctx = e;
      label = '';
      h3 = line.replace(/^#+\s*/, '');
      header = null;
      continue;
    }
    if (!line.startsWith('|')) {
      header = null;
      const b = line.match(/^\*\*(.+)\*\*\s*$/);
      if (b) label = b[1];
      continue;
    }
    const cells = line.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
    if (!header) { header = cells; continue; }
    if (/^[-:\s]+$/.test(cells.join(''))) continue;
    if (!header.includes('编号')) continue;
    const row: Record<string, string> = {};
    header.forEach((h, i) => (row[h] = (cells[i] ?? '').replace(/\*\*/g, '')));
    const id = row['编号'];
    const kind = id.startsWith('神') ? 'myth' : /^[A-Za-z]+\d+$/.test(id) ? 'chain' : 'event';
    const ep = ['剧集', '集', '用在'].map((h) => row[h] && epOf(row[h], nEps)).find(Boolean) ?? ctx;
    const title = (header[1] === '年份' ? cells[2] : cells[1]).replace(/\*\*|▶\s*/g, '');
    const fields = Object.fromEntries(header.filter((h) => h !== '编号' && h !== '秒' && row[h]).map((h) => [h, row[h]]));
    items.push({id, title, ep: ep || null, kind, group: kind === 'chain' ? label || h3 : kind === 'myth' ? tx('神话轶闻') : tx('时间线'), fields});
  }
  return items;
}

/** The project's genres stacked (pipeline/genres.py merged): the extra line / scene columns and the rest of the packs. */
export type GenreField = {label: string; label_en?: string; kind: 'year' | 'date' | 'text' | 'source' | 'enum'; hud?: boolean; required?: boolean; hint?: string; values?: string[]};
export type Genre = {ids: string[]; name: string; fields: Record<string, GenreField>; scene_fields: Record<string, GenreField>;
  blocks: {prefer: string[]}; checks: {off: string[]; on: string[]}; workflow: Record<string, any>};

/** The picture-block catalog (library/blocks/), filled when a series loads: names, 2D/3D, genres, scope. */
export const BLOCKS: Record<string, {zh?: string; en?: string; dim?: string; genres?: string[]; scope?: string; project?: string;
  shelves?: string[]; layer?: string; what?: string; anchors?: string[]; stick_of?: string; preview?: string | null; params?: Record<string, string>; example?: string}> = {};
/** The block box's shelves (library/blocks/_shelves.toml), in order: what a shot is for. More will be added there. */
export const SHELVES: {id: string; zh: string; en: string; ask?: string; examples?: string}[] = [];

export async function loadSeries(p: string): Promise<Series> {
  const d = await api.get(`/api/wb/${p}`);
  const cfg = d.config;
  const eps: Episode[] = d.episodes.map((doc: any) => buildEpisode(doc.episode, doc, doc.status, (cfg.minutes || 10) * 60 * 30));
  // the English line under each line shows only when the series makes an English version (settings: other languages)
  const en = (cfg.langs ?? []).includes('en') && cfg.lang !== 'en';
  for (const e of eps) (e.hasEn = en), (e.genre = d.genre);
  Object.assign(BLOCKS, d.options?.blocks ?? {});
  SHELVES.splice(0, SHELVES.length, ...(d.options?.block_shelves ?? []));
  const knowledge = d.knowledge ? parseKnowledge(d.knowledge, cfg.episodes || eps.length) : [];
  return {id: p, title: cfg.title, pitch: cfg.pitch, episodes: eps, knowledge, minutes: cfg.minutes || 10,
    projectVersion: d.project_version, story: d.story, config: cfg, knowledgeText: d.knowledge ?? '', knowledgeVersion: d.knowledge_version ?? null, flow: d.flow, hint: d.hint, options: d.options, genre: d.genre, ownSettings: d.own_settings ?? {}};
}

const ID_RE2 = /[上下神]\d{2}|[A-H]\d+/g;
export const idsOf = (t: string) => [...new Set(t.match(ID_RE2) ?? [])];

function buildEpisode(id: string, doc: any, st: EpStatus | null, target: number): Episode {
  const tm = Object.fromEntries((st?.lines ?? []).map((l) => [l.id, l]));
  const lines: Line[] = doc.lines.map((l: any) => ({
    id: l.id, seg: l.seg, who: l.who, text: l.text ?? '', speak: l.speak !== false, from: tm[l.id]?.from ?? 0, to: tm[l.id]?.to ?? 0,
    year: l.year, pause: l.pause, hold: l.hold, refs: l.refs ?? [], opens: l.opens ?? [], closes: l.closes ?? [], quote: l.quote ? [l.quote, l.quote_src ?? ''] : undefined,
    shots: doc.shots.filter((s: any) => s.line === l.id).map((s: any) => s.id), scene: l.scene, en: l.en, raw: l,
    carryIn: (() => { const f = doc.shots.find((s: any) => s.line === l.id); return !!(f && f.carry > 0 && f.carry < 1); })(),
  }));
  const sdef = Object.fromEntries((doc.scenes ?? []).map((s: any) => [s.id, s]));
  const scenes: Scene[] = [];
  for (const ln of lines) {
    const last = scenes[scenes.length - 1];
    const key = ln.scene && sdef[ln.scene] ? ln.scene : null;
    if (!last || last.seg !== ln.seg || (last.sid ?? null) !== key) {
      const m = key ? sdef[key] : null;
      scenes.push({id: `${id}:${key ?? 'none-' + ln.id}`, sid: key, no: 0, seg: ln.seg, role: m?.role ?? '待分场',
        point: m?.point ?? '', visual: m?.visual ?? '', year: m?.year ?? ln.year ?? null,
        assets: m?.assets ?? [], lines: [], from: ln.from, to: ln.to, refs: [], raw: m ?? {}});
    }
    const sc = scenes[scenes.length - 1];
    sc.lines.push(ln);
    sc.to = Math.max(sc.to, ln.to);
    for (const r of ln.refs) if (!sc.refs.includes(r)) sc.refs.push(r);
  }
  // scenes planned before their narration (分场 comes before 旁白): place them by the order in [[scene]]
  const used = new Set(scenes.map((s) => s.sid));
  const order: string[] = (doc.scenes ?? []).map((s: any) => s.id);
  for (const m of doc.scenes ?? []) {
    if (used.has(m.id)) continue;
    const empty: Scene = {id: `${id}:${m.id}`, sid: m.id, no: 0, seg: m.seg, role: m.role ?? '解释', point: m.point ?? '', visual: m.visual ?? '',
      year: m.year ?? null, assets: m.assets ?? [], lines: [], from: 0, to: 0, refs: [], raw: m};
    const before = order.slice(0, order.indexOf(m.id)).reverse().find((x) => used.has(x) && scenes.find((s) => s.sid === x)?.seg === m.seg);
    let at = before ? scenes.findIndex((s) => s.sid === before) + 1 : scenes.findIndex((s) => s.seg >= m.seg);
    if (at < 0) at = scenes.length;
    if (at > 0 && scenes[at - 1].lines.length) empty.from = empty.to = scenes[at - 1].to;
    scenes.splice(at, 0, empty);
    used.add(m.id);
  }
  let n = 0;
  for (const s of scenes) if (s.sid) s.no = ++n;
  const plans = Object.fromEntries((doc.plans ?? []).map((x: any) => [x.id, x]));
  const segIds = [...new Set([...Object.keys(doc.segments ?? {}), ...Object.keys(plans), ...lines.map((l) => l.seg)])].sort();
  const segments: Segment[] = segIds.map((s) => {
    const sc = scenes.filter((x) => x.seg === s);
    const pl = plans[s];
    return {id: s, title: doc.segments?.[s] ?? s, goal: pl?.question ?? '', scenes: sc, from: sc[0]?.from ?? 0, to: sc[sc.length - 1]?.to ?? 0,
      plan: pl ? {title: doc.segments?.[s] ?? s, secs: pl.secs ?? 0, fields: [], ids: idsOf(pl.ids ?? ''), raw: pl} : undefined};
  });
  const planSecs = (doc.plans ?? []).reduce((a: number, x: any) => a + (x.secs ?? 0), 0);
  return {id, title: doc.meta?.title ?? id, total: lines.length ? st?.total ?? 0 : 0, target, st, doc, segments, scenes, questions: doc.questions ?? {},
    planSecs: planSecs || undefined, version: doc.script_version, hasEn: lines.some((l) => l.en)};
}

export const fmt = (frames: number) => {
  const s = Math.round(frames / 30);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
export const yearLabel = (y: number) => (y < 0 ? tx('前 {0}', -y) : `${y}`);
