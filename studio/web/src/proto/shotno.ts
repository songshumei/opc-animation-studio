// 镜头编号 (shot numbers people use): 段号-段内序号, e.g. "2-05" = segment ② , its 5th shot, counted in story order
// (segment → scene → line → that line's shots). Worked out every time from the order, never stored, so it is always
// gapless; inserting a shot renumbers only its own segment. The shot's id (file name) stays the internal key: it never
// changes, but it is not an order and is shown only in small print.
import type {Episode} from './model';

const cache = new WeakMap<object, {no: Map<string, string>; byNo: Map<string, string>}>();

function build(e: Episode) {
  const no = new Map<string, string>(), byNo = new Map<string, string>();
  for (const g of e.segments) {
    const seg = String(parseInt(g.id, 10) || g.id);
    let n = 0;
    for (const sc of g.scenes) for (const l of sc.lines) for (const id of l.shots ?? []) {
      if (no.has(id)) continue;
      const k = `${seg}-${String(++n).padStart(2, '0')}`;
      no.set(id, k);
      byNo.set(k, id);
    }
  }
  return {no, byNo};
}
const get = (e: Episode) => {
  const key = e.segments as unknown as object;
  let c = cache.get(key);
  if (!c) cache.set(key, (c = build(e)));
  return c;
};

/** The shot's number ("2-05"), or its id when it is not in the story (no line). */
export const shotNo = (e: Episode | null | undefined, id: string) => (e ? get(e).no.get(id) : undefined) ?? id;

/** The shot id for what someone typed: a number ("2-5", "2-05", "2.5", "②-5") or a shot id. */
export function findShot(e: Episode, q: string): string | null {
  const s = q.trim().replace(/[①-⑳]/g, (c) => String(c.charCodeAt(0) - 0x245f)).replace(/[.．·、\s—–]+/g, '-');
  const m = s.match(/^(\d+)-(\d+)$/);
  const {byNo} = get(e);
  if (m) {
    const k = `${parseInt(m[1], 10)}-${String(parseInt(m[2], 10)).padStart(2, '0')}`;
    if (byNo.has(k)) return byNo.get(k)!;
  }
  return (e.st?.shots ?? []).some((x) => x.id === q.trim()) ? q.trim() : null;
}
