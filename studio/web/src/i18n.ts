// Interface language. Chinese is the source text; English comes from studio/i18n/en.json.
// tx('中文 {0}', x): the Chinese text is the key, {0} {1} … are filled from the arguments; missing English shows the Chinese.
// Text the server sends (flow, jobs, errors, QC) is translated where it is shown: tx(text) also matches the
// dictionary's templates, so "3 段 · 规划 1:20" finds "{0} 段 · 规划 {1}" (the server code keeps writing Chinese,
// which is also what the AI reads).
import en from '../../i18n/en.json';

export type Lang = 'zh-CN' | 'en';
const saved = (typeof localStorage !== 'undefined' && localStorage.getItem('lang')) as Lang | null;
export const LANG: Lang = saved || (typeof navigator !== 'undefined' && navigator.language.toLowerCase().startsWith('zh') ? 'zh-CN' : 'en');
if (typeof document !== 'undefined') document.documentElement.lang = LANG;

const dict: Record<string, string> = en as any;
const fill = (s: string, args: any[]) => s.replace(/\{(\d+)\}/g, (m, i) => (args[+i] === undefined ? m : String(args[+i])));
// English plurals: "1 episodes" → "1 episode" (the dictionary writes the plural form)
const SINGULAR = /(^|[^\d.,])1 (episode|segment|scene|line|shot|item|asset|change|job|frame|cue|variant|tab|pose|character|comment|question|minute|second|hour|thing)s\b/g;
const plural = (s: string) => (LANG === 'en' ? s.replace(SINGULAR, (_m, pre, w) => `${pre}1 ${w}`) : s);
// what the English interface showed untranslated (for finding gaps: window.__i18nMissing in the console)
const missing: Set<string> = ((globalThis as any).__i18nMissing ??= new Set<string>());
const CJK = /[\u4e00-\u9fff]/;

// templates, the most fixed text first (the most specific wins: "没有这个镜头：{0}" before "{0}：{1}{2}")
const esc = (s: string) => s.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/[{}]/g, (c) => '\\' + c);
const fixed = (k: string) => k.replace(/\{\d+\}/g, '').replace(/[\s：:，,·]/g, '').length;
const templates: [RegExp, string][] = Object.keys(dict)
  .filter((k) => /\{\d+\}/.test(k) && fixed(k) > 0)
  .sort((a, b) => fixed(b) - fixed(a) || b.length - a.length)
  .map((k) => {
    const order: number[] = [];
    const re = esc(k).replace(/\\\{(\d+)\\\}/g, (_, i) => (order.push(+i), '((?:(?! · )[\\s\\S])*?)'));
    return [new RegExp(`^${re}$`), JSON.stringify([k, order])];
  });
const cache = new Map<string, string>();

function byTemplate(s: string, depth: number): string | undefined {
  for (const [re, meta] of templates) {
    const m = re.exec(s);
    if (!m) continue;
    const [k, order] = JSON.parse(meta) as [string, number[]];
    const args: string[] = [];
    order.forEach((i, j) => (args[i] = translate(m[j + 1], depth + 1)));
    return fill(dict[k], args);
  }
}

// text the server glued together ("12 句 · 0:45 · 3 句缺镜头", "这些旁白还没有镜头：01-3"): translate the pieces
const SEP = /( · |：|；|，)/;
function byPieces(s: string, depth: number): string | undefined {
  const parts = s.split(SEP);
  if (parts.length < 3) return undefined;
  let changed = false;
  const out = parts.map((p, i) => {
    if (i % 2) return dict[p] ?? p;
    const t = translate(p, depth + 1);
    if (t !== p) changed = true;
    return t;
  });
  return changed ? out.join('') : undefined;
}

function translate(s: string, depth = 0): string {
  if (!s || !/[\u4e00-\u9fff]/.test(s)) return s;
  const hit = dict[s];
  if (hit !== undefined) return hit;
  if (depth > 2) return s;
  if (cache.has(s)) return cache.get(s)!;
  // several lines / sentences: translate each
  const parts = s.split(/(\n)/);
  const r = parts.length > 1 ? parts.map((p) => (p === '\n' ? p : translate(p, depth + 1))).join('') : byTemplate(s, depth) ?? byPieces(s, depth) ?? s;
  if (cache.size < 5000) cache.set(s, r);
  return r;
}

export function tx(zh: string, ...args: any[]): string {
  if (LANG !== 'en') return args.length ? fill(zh, args) : zh;
  const out = !args.length ? translate(zh) : fill(dict[zh] ?? (missing.add(zh), zh), args.map((a) => (typeof a === 'string' ? translate(a, 1) : a)));
  if (!args.length && !(zh in dict) && CJK.test(out) && missing.size < 2000) missing.add(zh);
  return plural(out);
}

/** Switch the interface language (reloads the page, so everything is drawn in the new language). */
export function setLang(l: Lang) {
  localStorage.setItem('lang', l);
  location.reload();
}
