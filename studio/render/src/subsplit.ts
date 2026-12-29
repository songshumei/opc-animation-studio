/**
 * Subtitles are always ONE line: a long narration line is cut into pieces of at most SUB_MAX characters,
 * at punctuation where possible and never inside 【】《》“”「」（） or a run of letters and digits, and the pieces follow each other in time
 * in proportion to their length (plus a little for each pause mark), roughly matching the voice.
 */
export const SUB_MAX = 22;
const OPEN = '【《“「（(', CLOSE = '】》”」）)';
const PAUSE: Record<string, number> = {'，': 1.5, '、': 1, '：': 1.5, '；': 2, '。': 2.5, '！': 2.5, '？': 2.5, ',': 1.5, '.': 2.5, '!': 2.5, '?': 2.5, ';': 2};
const isMark = (c: string) => c === '【' || c === '】';
/** visible length: markup brackets don't count */
export const visLen = (s: string) => [...s].filter((c) => !isMark(c)).length;

/** depth[i] > 0 when position i (between chars i-1 and i) is inside a bracket pair */
const depths = (cs: string[]) => {
  const d: number[] = [0];
  let k = 0;
  for (const c of cs) {
    if (OPEN.includes(c)) k++;
    else if (CLOSE.includes(c)) k = Math.max(0, k - 1);
    d.push(k);
  }
  // nor inside a run of letters and digits (F-35A, GBU-39, 2.4G): a cut there splits one word across two subtitles
  for (let i = 1; i < cs.length; i++) if (WORD.test(cs[i - 1]) && WORD.test(cs[i])) d[i] = Math.max(d[i], 1);
  return d;
};
const WORD = /[A-Za-z0-9.\-]/;

/** Cut a clause with no usable punctuation into near-equal pieces, nudging cuts out of brackets. */
const cutEven = (s: string, max: number): string[] => {
  const cs = [...s];
  const n = Math.ceil(visLen(s) / max);
  if (n <= 1) return [s];
  const d = depths(cs);
  const out: string[] = [];
  let start = 0;
  for (let i = 1; i < n; i++) {
    const want = Math.round((cs.length * i) / n);
    let best = -1;
    for (let off = 0; off < cs.length; off++) {
      for (const p of [want - off, want + off]) {
        if (p > start && p < cs.length && d[p] === 0 && visLen(cs.slice(start, p).join('')) <= max) { best = p; break; }
      }
      if (best > 0) break;
    }
    if (best < 0) best = Math.min(cs.length - 1, start + max); // a bracket longer than a line: cut anyway
    out.push(cs.slice(start, best).join(''));
    start = best;
  }
  out.push(cs.slice(start).join(''));
  return out.filter(Boolean);
};

/** Text with no Chinese in it (an English series) is cut between words into lines of up to SUB_MAX_LATIN characters. */
export const SUB_MAX_LATIN = 42;
const CJK = /[㐀-鿿豈-﫿　-〿＀-￯]/;
/** English text: has letters and no Chinese (numbers alone keep the Chinese layout, so Chinese series render exactly as before) */
export const isLatin = (s: string) => /[A-Za-z]/.test(s) && !CJK.test(s.replace(/[【】]/g, ''));

const splitLatin = (text: string, MAXL = SUB_MAX_LATIN): string[] => {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const L = words.map((w) => visLen(w) + 1); // with the space after it
  const total = L.reduce((a, b) => a + b, 0) - 1;
  if (total <= MAXL) return [words.join(' ')];
  // never cut inside 【highlight】: open[i] = still inside after words[0..i)
  const open: boolean[] = [false];
  let k = 0;
  for (const w of words) { for (const c of w) k += c === '【' ? 1 : c === '】' ? -1 : 0; k = Math.max(0, k); open.push(k > 0); }
  const strong = (w: string) => /[.!?;]["'”’)\]】]?$/.test(w);
  const punct = (w: string) => /[,:—–]["'”’)\]】]?$/.test(w) || strong(w);
  const best = (n: number) => {
    const target = total / n;
    const cost: number[][] = Array.from({length: words.length + 1}, () => Array(n + 1).fill(Infinity));
    const from: number[][] = Array.from({length: words.length + 1}, () => Array(n + 1).fill(-1));
    cost[0][0] = 0;
    for (let i = 1; i <= words.length; i++) {
      if (i < words.length && open[i]) continue;
      for (let kk = 1; kk <= n; kk++)
        for (let j = i - 1, len = -1; j >= 0; j--) {
          len += L[j];
          if (len > MAXL && j < i - 1) break; // one word longer than a line still goes alone
          if (cost[j][kk - 1] === Infinity) continue;
          const end = words[i - 1];
          const c = cost[j][kk - 1] + (len - target) ** 2 / 4 + (len < 12 ? 60 : 0) +
            (i < words.length ? (strong(end) ? 0 : punct(end) ? 6 : 40) : 0);
          if (c < cost[i][kk]) { cost[i][kk] = c; from[i][kk] = j; }
        }
    }
    if (cost[words.length][n] === Infinity) return null;
    const score = cost[words.length][n] + n * 25;
    const out: string[] = [];
    for (let i = words.length, kk = n; kk > 0; kk--) { const j = from[i][kk]; out.unshift(words.slice(j, i).join(' ')); i = j; }
    return {out, score};
  };
  for (let n = Math.max(1, Math.ceil(total / MAXL)); n <= words.length; n++) {
    const r = best(n);
    if (!r) continue;
    const r2 = n + 1 <= words.length ? best(n + 1) : null;
    return r2 && r2.score < r.score ? r2.out : r.out;
  }
  return [words.join(' ')];
};

/** narrow: a 9:16 frame (1080 wide) takes shorter lines. */
export const splitSubtitle = (text: string, narrow = false): string[] => {
  if (isLatin(text)) return splitLatin(text, narrow ? 26 : SUB_MAX_LATIN);
  const SUB_MAX_ = narrow ? 13 : SUB_MAX;
  const cs = [...text.trim()];
  const d = depths(cs);
  // clauses end after a pause mark that is not inside brackets (a closing 】 right after it stays with it)
  const clauses: string[] = [];
  let cur = '';
  cs.forEach((c, i) => {
    cur += c;
    const next = cs[i + 1];
    if (PAUSE[c] && d[i + 1] === 0 && !(next && CLOSE.includes(next))) { clauses.push(cur); cur = ''; }
    else if (CLOSE.includes(c) && PAUSE[cs[i - 1]] && d[i + 1] === 0) { clauses.push(cur); cur = ''; }
  });
  if (cur) clauses.push(cur);
  // balanced: the fewest lines that fit, cut where the line lengths come out most even (full stops preferred)
  // long clauses may also be cut in the middle (costs more than a cut at punctuation)
  const units = clauses.flatMap((c) => cutEven(c, visLen(c) > 12 ? 10 : SUB_MAX_));
  const L = units.map(visLen);
  const total = L.reduce((a, b) => a + b, 0);
  const strong = (u: string) => /[。！？!?；;][】”」]?$/.test(u);
  const punct = (u: string) => /[，、：,:。！？!?；;][】”」]?$/.test(u);
  const best = (n: number) => {
    const target = total / n;
    // cost[i][k]: units[0..i) in k lines
    const cost: number[][] = Array.from({length: units.length + 1}, () => Array(n + 1).fill(Infinity));
    const from: number[][] = Array.from({length: units.length + 1}, () => Array(n + 1).fill(-1));
    cost[0][0] = 0;
    for (let i = 1; i <= units.length; i++)
      for (let k = 1; k <= n; k++)
        for (let j = i - 1, len = 0; j >= 0; j--) {
          len += L[j];
          if (len > SUB_MAX_) break;
          if (cost[j][k - 1] === Infinity) continue;
          const end = units[i - 1];
          const c = cost[j][k - 1] + (len - target) ** 2 + (len < 5 ? 60 : 0) +
            (i < units.length ? (strong(end) ? 0 : punct(end) ? 6 : 60) : 0);
          if (c < cost[i][k]) { cost[i][k] = c; from[i][k] = j; }
        }
    if (cost[units.length][n] === Infinity) return null;
    const score = cost[units.length][n] + n * 25; // each extra line costs a little
    const out: string[] = [];
    for (let i = units.length, k = n; k > 0; k--) { const j = from[i][k]; out.unshift(units.slice(j, i).join('')); i = j; }
    return {out, score};
  };
  for (let n = Math.max(1, Math.ceil(total / SUB_MAX_)); n <= units.length; n++) {
    const r = best(n);
    if (!r) continue;
    const r2 = n + 1 <= units.length ? best(n + 1) : null; // one more line, if that reads clearly better
    return r2 && r2.score < r.score ? r2.out : r.out;
  }
  return units;
};

/** weights for timing: characters spoken + pauses */
export const pieceWeight = (s: string) => [...s].reduce((w, c) => w + (PAUSE[c] ?? (isMark(c) ? 0 : 1)), 0);
