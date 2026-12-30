import {tx} from './i18n';
// Server API + live events + a tiny shared store.

export class ApiError extends Error {
  status: number;
  data: any;
  constructor(status: number, data: any) {
    super(data?.error || data?.detail || `HTTP ${status}`);
    this.status = status;
    this.data = data;
  }
}

async function call(method: string, url: string, body?: any) {
  const r = await fetch(url, {
    method,
    headers: body !== undefined ? {'Content-Type': 'application/json', 'X-Studio-Via': 'web'} : {'X-Studio-Via': 'web'},
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (r.status === 401) {
    location.href = '/login';
    throw new ApiError(401, {error: tx('请先登录')});
  }
  const data = r.headers.get('content-type')?.includes('json') ? await r.json() : await r.text();
  if (!r.ok) throw new ApiError(r.status, data);
  return data;
}

export const api = {
  get: (u: string) => call('GET', u),
  post: (u: string, b: any = {}) => call('POST', u, b),
  put: (u: string, b: any) => call('PUT', u, b),
  patch: (u: string, b: any) => call('PATCH', u, b),
  del: (u: string) => call('DELETE', u),
};

export type Project = {id: string; title: string; episodes: {id: string; title: string}[]; ver?: string; vnum?: number; dirty?: boolean};  // ver: 内容指纹（导入时核对用）; vnum: 版本号 v1, v2 …; dirty: 有未提交的改动
/** 分镜: how the shot is planned (shot file [board] table). */
export type Board = {
  status?: '保留' | '修改' | '新做'; size?: string; move?: string; picture?: string; action?: string; screen?: string; sound?: string; asset?: string;
  desc?: string; made_for?: string; beats?: {at?: number; see?: string; who?: string[]; key?: number}[];   // 镜头描述 and what was made of it (skills/shot-description)
  agreed?: boolean; agreed_by?: string; comment?: string; comment_state?: '待处理' | '已处理' | '';
};
export type ShotStatus = {
  id: string; line: string; template: string; render_template: string; from: number; dur: number; lint: string; notes: string[];
  image: string | null; draft: 'fresh' | 'stale'; full: 'fresh' | 'stale'; approved: boolean; approved_by: string | null;
  approved_stale: boolean; fp: string; spec: any; draft_url: string | null; full_url: string | null;
  board: Board; note: string;
  raw?: {sfx: {name: string; at?: number; volume?: number}[]; overlays: any[]; weight: number};
};
export type EpStatus = {
  project: string; episode: string; total: number; fps: number; shots: ShotStatus[];
  lines: {id: string; from: number; to: number; speech: number; audio: string | null; text: string; seg: string}[];
  missing_lines: string[]; sfx: {name: string; from: number; volume: number; url: string}[]; ducks?: [number, number][];
  /** the export's own sound (same mix, loudness, limiter); url null while the server mixes it; pre = cover frames it starts with */
  preview_audio?: {key: string; url: string | null; pre: number} | null;
  music?: MusicClip[]; beats?: {beats: number[]; bars: number[]}; beat_sync?: boolean; sub_font?: string; sub_size?: number; cover?: {url: string; frames: number} | null;
  /** 进度条 (系列设置): segments in episode frames; null when the series has it off */
  progress?: {segs: {name: string; a: number; b: number}[]} | null;
  ep_draft_url: string | null; ep_full_url: string | null; pending?: boolean;
};
/** A clip on a music track (frames at 30 fps). i: its index in the script's [[music]] (null: the old single-music
 *  setting shown as one clip, legacy); in: seconds into the track; len: the track's length (it loops); gain: final level. */
export type MusicClip = {
  i: number | null; track: number; file: string; url: string; from: number; to: number; in: number; volume: number; gain: number;
  len: number; fade_in: number; fade_out: number; start: {line: string; off: number}; end: {line: string; off: number} | null;
  legacy: boolean; broken: boolean; bpm?: number | null; muted?: boolean;
};
export type EpDoc = {
  project: string; episode: string; meta: any; segments: Record<string, string>; questions: Record<string, string>;
  lines: any[]; shots: {id: string; line: string; template: string; version: string; path: string; prompt: string}[];
  script_version: string; script_path: string; status: EpStatus | null;
};
/** i of n shots finished; done/total frames of the current shot; phase 渲染 / 拼接 (exports) */
export type Plan = {concurrency: number; cores: number; mem_gb: number; full: boolean; gl: string; shots?: number; per_shot?: number};
export type Prog = {shot: string; done: number; total: number; i?: number; n?: number; phase?: string; plan?: Plan | null; reused?: number;
  active?: [string, number, number][]};   // every shot rendering right now: [id, frames done, frames]

/** Share of the whole job done: finished shots plus the parts of the ones rendering now. */
export function progFrac(p: Prog): number {
  if (!p.n) return 0;
  const part = p.active ? p.active.reduce((a, [, d, t]) => a + (t ? d / t : 0), 0) : (p.total ? p.done / p.total : 0);
  return Math.min(1, ((p.i ?? 0) + part) / p.n);
}

/** Share of the whole episode: shots reused from earlier renders count as done (2026-12-14, 用户：按全片算). */
export function wholeFrac(p: Prog): number {
  const r = p.reused ?? 0;
  return p.n ? Math.min(1, (r + progFrac(p) * p.n) / (r + p.n)) : 0;
}

/** How the renderer uses this computer: "渲染用 4 / 8 核（留一半给别的程序）· CPU 画画面". */
export function planText(p: Plan): string {
  return tx('渲染用 {0} / {1} 核', p.concurrency, p.cores) + (p.shots && p.shots > 1 ? tx('：同时 {0} 个镜头', p.shots) : '') + (p.full ? tx('（全速）') : tx('（留一半给别的程序）')) +
    (p.gl === 'angle' ? tx(' · GPU 画画面') : tx(' · CPU 画画面'));
}

/** Whole-job progress text: "第 3/43 镜 · 共 7% · 约剩 1 小时 10 分" (or "拼接中"). */
export function progText(j: {started: number | null}, p: Prog | null | undefined): string {
  if (!p) return '';
  if (p.phase === '拼接') return tx('正在拼接视频和配音');
  const shot = p.total ? p.done / p.total : 0;
  if (!p.n) return p.shot ? `${p.shot} ${Math.round(100 * shot)}%` : '';
  const f = progFrac(p);
  const r = p.reused ?? 0;
  let s = tx('已完成 {0}/{1} 镜 · 共 {2}%', (p.i ?? 0) + r, p.n + r, Math.round(100 * wholeFrac(p)));
  const el = j.started ? Date.now() / 1000 - j.started : 0;
  if (f > 0.02 && el > 30) {
    const m = Math.round((el / f - el) / 60);
    s += tx(' · 约剩 {0}', m >= 60 ? `${Math.floor(m / 60)} 小时 ${m % 60} 分` : `${Math.max(1, m)} 分`);
  }
  return s;
}

/** A running job's progress: the live one, or (right after the page opens) the last one the server saved. */
export function jobProg(j: Job): Prog | null {
  if (j.state !== 'running') return null;
  const live = store.progress[`${j.project}/${j.episode}`];
  if (live) return live;
  try { return typeof j.progress === 'string' ? JSON.parse(j.progress) : j.progress || null; } catch { return null; }
}

export type Job = {
  id: number; kind: string; project: string; episode: string; args: any; priority: number; state: string; actor: string;
  created: number; started: number | null; finished: number | null; progress: any; error: string | null;
};

// ---------------- store ----------------
type Listener = () => void;
const listeners = new Set<Listener>();
export const store = {
  me: null as null | {name: string; display: string; role: string},
  projects: [] as Project[],
  jobs: [] as Job[],
  progress: {} as Record<string, Prog>, // key: project/episode
  episodes: {} as Record<string, EpDoc>,        // key: project/episode
  connected: false,
  historyTick: 0,
  fsTick: 0,
  chatTick: 0,
  statusTick: 0,
  projTick: {} as Record<string, number>,   // project -> changes seen ('*': something every project uses)
  assetsTick: 0,
};
/** The asset library changed here: reload it now (don't rely on the server's push arriving). */
export function assetsChanged() {
  store.assetsTick++;
  emit();
}

export function emit() {
  listeners.forEach((l) => l());
}
export function subscribe(l: Listener) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export async function loadProjects() {
  store.projects = await api.get('/api/projects');
  emit();
}
export async function loadJobs() {
  store.jobs = await api.get('/api/jobs');
  emit();
}
function bumpProject(p: string) {
  store.projTick[p] = (store.projTick[p] ?? 0) + 1;
}
/** changes seen for one project (its own files and status, plus anything every project uses) */
export const projTick = (p: string) => (store.projTick[p] ?? 0) + (store.projTick['*'] ?? 0);

export async function loadEpisode(p: string, e: string) {
  store.episodes[`${p}/${e}`] = await api.get(`/api/episodes/${p}/${e}`);
  emit();
  return store.episodes[`${p}/${e}`];
}
export async function loadStatus(p: string, e: string) {
  const st = await api.get(`/api/episodes/${p}/${e}/status`);
  const key = `${p}/${e}`;
  if (store.episodes[key] && !st.pending) {
    store.episodes[key] = {...store.episodes[key], status: st};
    emit();
  }
}

// ---------------- live events ----------------
export function connect() {
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  const ws = new WebSocket(`${proto}://${location.host}/api/ws`);
  let ping: any;
  ws.onopen = () => {
    store.connected = true;
    emit();
    ping = setInterval(() => ws.readyState === 1 && ws.send('ping'), 25000);
    loadJobs();
  };
  ws.onclose = () => {
    store.connected = false;
    emit();
    clearInterval(ping);
    setTimeout(connect, 2000);
  };
  ws.onmessage = (m) => {
    const ev = JSON.parse(m.data);
    if (ev.type === 'jobs') loadJobs();
    else if (ev.type === 'status') {
      store.statusTick++;
      bumpProject(ev.project);
      delete store.progress[`${ev.project}/${ev.episode}`];
      if (store.episodes[`${ev.project}/${ev.episode}`]) loadEpisode(ev.project, ev.episode);
      emit();
    } else if (ev.type === 'progress' && (ev.shot || ev.phase)) {
      const k = `${ev.project}/${ev.episode}`, old = store.progress[k];
      store.progress[k] = {shot: ev.shot || old?.shot || '', done: ev.shot ? ev.done : 0, total: ev.shot ? ev.total : 0, i: ev.i ?? 0, n: ev.n ?? 0, phase: ev.phase ?? '',
        plan: ev.plan ?? old?.plan ?? null, active: ev.active ?? undefined};
      emit();
    } else if (ev.type === 'chat' || ev.type === 'chat_agent') {
      store.chatTick++;
      emit();
    } else if (ev.type === 'assets') {
      store.assetsTick++;
      emit();
    } else if (ev.type === 'history') {
      store.historyTick++;
      emit();
    } else if (ev.type === 'fs') {
      store.fsTick++;
      if (!ev.own)   // (a save from this app: the page that saved has reloaded already)
        for (const x of ev.paths as string[]) bumpProject(/projects\/([^/]+)\//.exec(x)?.[1] ?? '*');
      for (const key of Object.keys(store.episodes)) {
        const [p, e] = key.split('/');
        if (ev.paths.some((x: string) => x.includes(`projects/${p}/episodes/${e}/`))) loadEpisode(p, e);
      }
      loadProjects();
      emit();
    }
  };
}

export const fmtSec = (frames: number, fps = 30) => `${(frames / fps).toFixed(1)}s`;
