// 句号 / 镜头编号 (the numbers people use) — lines and shots alike: 段号-段内序号, e.g. "2-05" = segment ② , its 5th shot, counted in story order
// (segment → scene → line → that line's shots). Worked out every time from the order, never stored, so it is always
// gapless; inserting a shot renumbers only its own segment. The shot's id (file name) stays the internal key: it never
// changes, but it is not an order and is shown only in small print.
import type {Episode} from './model';

// Lines get the same kind of number (句 2-05 = segment ② , its 5th line); in text say 句 / 镜头 in front, the two look alike.
const cache = new WeakMap<object, {no: Map<string, string>; byNo: Map<string, string>; lno: Map<string, string>; byLno: Map<string, string>}>();

function build(e: Episode) {
  const no = new Map<string, string>(), byNo = new Map<string, string>(), lno = new Map<string, string>(), byLno = new Map<string, string>();
  for (const g of e.segments) {
    const seg = String(parseInt(g.id, 10) || g.id);
    let n = 0, m = 0;
    for (const sc of g.scenes) for (const l of sc.lines) {
      if (!lno.has(l.id)) { const k = `${seg}-${String(++m).padStart(2, '0')}`; lno.set(l.id, k); byLno.set(k, l.id); }
    }
    for (const sc of g.scenes) for (const l of sc.lines) for (const id of l.shots ?? []) {
      if (no.has(id)) continue;
      const k = `${seg}-${String(++n).padStart(2, '0')}`;
      no.set(id, k);
      byNo.set(k, id);
    }
  }
  return {no, byNo, lno, byLno};
}
const get = (e: Episode) => {
  const key = e.segments as unknown as object;
  let c = cache.get(key);
  if (!c) cache.set(key, (c = build(e)));
  return c;
};

/** The shot's number ("2-05"), or its id when it is not in the story (no line). */
export const shotNo = (e: Episode | null | undefined, id: string) => (e ? get(e).no.get(id) : undefined) ?? id;

/** The line's number ("2-05"), or its id when it is in no segment. */
export const lineNo = (e: Episode | null | undefined, id: string) => (e ? get(e).lno.get(id) : undefined) ?? id;

const norm = (q: string) => q.trim().replace(/[①-⑳]/g, (c) => String(c.charCodeAt(0) - 0x245f)).replace(/[.．·、\s—–]+/g, '-');
const key = (m: RegExpMatchArray) => `${parseInt(m[1], 10)}-${String(parseInt(m[2], 10)).padStart(2, '0')}`;

/** The line id for "句 2-5" / "2-05" (a number) or a line id. */
export function findLine(e: Episode, q: string): string | null {
  const m = norm(q).match(/^(\d+)-(\d+)$/);
  if (m && get(e).byLno.has(key(m))) return get(e).byLno.get(key(m))!;
  return e.scenes.some((sc) => sc.lines.some((l) => l.id === q.trim())) ? q.trim() : null;
}

/** The shot id for what someone typed: a number ("2-5", "2-05", "2.5", "②-5") or a shot id. */
export function findShot(e: Episode, q: string): string | null {
  const m = norm(q).match(/^(\d+)-(\d+)$/);
  const {byNo} = get(e);
  if (m && byNo.has(key(m))) return byNo.get(key(m))!;
  return (e.st?.shots ?? []).some((x) => x.id === q.trim()) ? q.trim() : null;
}
