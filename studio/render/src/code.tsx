/**
 * 积木「代码」（模板 code，2026-12-25，科技题材）：左边代码编辑器一个字一个字敲出代码，右边串口窗口跟着出结果。
 *
 * params（时间都是镜头的几分之几）：
 *   file = "main.ino"             编辑器标签页上的文件名
 *   lines = ["...", ...]          代码，一行一项（一屏最多 14 行、每行最多 44 个字符，build 检查）
 *   start = 0                     开镜时已经敲好的行数（接上一镜）
 *   typeFrom = 0.05 / typeTo = 0.8   这一镜要敲的字在这段时间里匀速敲完
 *   mark = []                     要高亮的行号（从 1 数），敲完后这几行底色亮一下
 *   serial = "串口监视器"            右边窗口标题；serial = false 不要右边窗口（编辑器占满）
 *   out = [{after = 3, text = "WiFi connected"}, ...]   右边窗口的输出：第几行敲完后出现（after = 0 开镜就有）
 *   lang = "cpp"                  语法颜色：cpp | python | shell
 */
import React from 'react';
import {AbsoluteFill, staticFile} from 'remotion';
import {loadFont} from '@remotion/fonts';
import {clamp01} from './three/kit';
import {FONT, SceneProps} from './theme';

loadFont({family: 'Noto Sans Mono', url: staticFile('fonts/NotoSansMono-Regular.ttf'), weight: '400'});
loadFont({family: 'Noto Sans Mono', url: staticFile('fonts/NotoSansMono-Bold.ttf'), weight: '700'});
export const MONO = '"Noto Sans Mono", "DejaVu Sans Mono", "Noto Sans SC", monospace';

const KW: Record<string, RegExp> = {
  cpp: /^(#include|#define|void|int|float|double|char|bool|const|if|else|while|for|return|true|false|auto|String)\b/,
  python: /^(import|from|def|return|if|else|elif|while|for|in|True|False|None|as|with|class)\b/,
  shell: /^(sudo|cd|ls|echo|export|pip|python3?|git|npm)\b/,
};
const COL = {kw: '#ff79c6', str: '#f1fa8c', num: '#bd93f9', com: '#6b7a99', fn: '#50fa7b', type: '#8be9fd', txt: '#e6edf7', punc: '#a9b7d0'};

/** Very small tokenizer: enough to colour short demo code. */
function tokens(line: string, lang: string): {s: string; c: string}[] {
  const out: {s: string; c: string}[] = [];
  const kw = KW[lang] ?? KW.cpp;
  const comment = lang === 'python' || lang === 'shell' ? '#' : '//';
  let i = 0;
  while (i < line.length) {
    const rest = line.slice(i);
    if (rest.startsWith(comment) && !(lang === 'cpp' && rest.startsWith('#'))) { out.push({s: rest, c: COL.com}); break; }
    let m = rest.match(/^"[^"]*"?|^'[^']*'?/);
    if (m) { out.push({s: m[0], c: COL.str}); i += m[0].length; continue; }
    m = rest.match(kw);
    if (m) { out.push({s: m[0], c: COL.kw}); i += m[0].length; continue; }
    m = rest.match(/^\d+(\.\d+)?/);
    if (m) { out.push({s: m[0], c: COL.num}); i += m[0].length; continue; }
    m = rest.match(/^[A-Za-z_][A-Za-z0-9_]*(?=\s*\()/);
    if (m) { out.push({s: m[0], c: COL.fn}); i += m[0].length; continue; }
    m = rest.match(/^[A-Z][A-Za-z0-9_]*/);
    if (m) { out.push({s: m[0], c: COL.type}); i += m[0].length; continue; }
    m = rest.match(/^[A-Za-z_][A-Za-z0-9_]*|^\s+/);
    if (m) { out.push({s: m[0], c: COL.txt}); i += m[0].length; continue; }
    out.push({s: rest[0], c: COL.punc});
    i += 1;
  }
  return out;
}

export const CodeScene: React.FC<SceneProps> = ({f, dur, params: P0}) => {
  const p = P0 ?? {};
  const t = Math.min(1, f / Math.max(1, dur - 1));
  const lines: string[] = Array.isArray(p.lines) ? p.lines : [];
  const start = Math.min(lines.length, Number(p.start) || 0);
  const lang = p.lang ?? 'cpp';
  const serialOn = p.serial !== false;
  const outs: {after: number; text: string}[] = Array.isArray(p.out) ? p.out : [];
  const marks: number[] = Array.isArray(p.mark) ? p.mark : [];

  // characters typed so far
  const pre = lines.slice(0, start).reduce((a, l) => a + l.length + 1, 0);
  const total = lines.reduce((a, l) => a + l.length + 1, 0);
  const a = p.typeFrom ?? 0.05, b = p.typeTo ?? 0.8;
  const typed = pre + Math.floor((total - pre) * clamp01((t - a) / Math.max(1e-4, b - a)));
  let left = typed, curLine = -1, curCol = 0;
  const shown = lines.map((l, i) => {
    if (left <= 0) return null;
    const n = Math.min(l.length, left);
    left -= l.length + 1;
    if (left < 0 || i === lines.length - 1) { curLine = i; curCol = n; }
    return l.slice(0, n);
  });
  const cum = (k: number) => lines.slice(0, k).reduce((x, l) => x + l.length + 1, 0);
  let doneLines = 0;   // how many lines are fully typed
  while (doneLines < lines.length && typed >= cum(doneLines + 1) - 1) doneLines++;
  const fps = 30;
  const blink = Math.floor(f / (fps / 2)) % 2 === 0;
  const finished = typed >= total - 1;

  // layout
  const X0 = 110, Y0 = 130, EW = serialOn ? 1060 : 1700, EH = 820, LH = 50, FS = 32;
  const SX = X0 + EW + 40, SW = 1810 - SX;
  const visible = outs.filter((o) => o.after <= doneLines);

  return (
    <AbsoluteFill style={{background: 'radial-gradient(ellipse at 30% 20%, #16213a 0%, #0a0f1c 60%, #05080f 100%)'}}>
      {/* editor */}
      <div style={{position: 'absolute', left: X0, top: Y0, width: EW, height: EH, borderRadius: 18, background: '#141a29', boxShadow: '0 30px 80px rgba(0,0,0,.55), 0 0 0 1px #26304a', overflow: 'hidden'}}>
        <div style={{height: 58, background: '#0f1422', display: 'flex', alignItems: 'center', paddingLeft: 24, gap: 12}}>
          {['#ff5f57', '#febc2e', '#28c840'].map((c) => <div key={c} style={{width: 16, height: 16, borderRadius: 8, background: c}} />)}
          <div style={{marginLeft: 26, height: 58, padding: '0 26px', display: 'flex', alignItems: 'center', background: '#141a29', color: '#d6e2f5', fontFamily: MONO, fontSize: 24, borderTop: '3px solid #38c8ff'}}>
            {p.file ?? 'main.ino'}
          </div>
        </div>
        <div style={{position: 'absolute', top: 58 + 28, left: 0, right: 0}}>
          {lines.map((_, i) => {
            const s = shown[i];
            const hl = marks.includes(i + 1) && i < doneLines;
            return (
              <div key={i} style={{height: LH, display: 'flex', alignItems: 'center', background: hl ? 'rgba(56,200,255,.14)' : i === curLine && !finished ? 'rgba(255,255,255,.04)' : 'transparent', borderLeft: hl ? '4px solid #38c8ff' : '4px solid transparent'}}>
                <div style={{width: 80, textAlign: 'right', paddingRight: 26, color: s === null ? '#2c3550' : '#56627e', fontFamily: MONO, fontSize: FS * 0.8}}>{i + 1}</div>
                <div style={{fontFamily: MONO, fontSize: FS, whiteSpace: 'pre', color: COL.txt}}>
                  {s !== null && tokens(s, lang).map((tk, j) => <span key={j} style={{color: tk.c}}>{tk.s}</span>)}
                  {i === curLine && (blink || !finished) && <span style={{display: 'inline-block', width: 3, height: FS * 1.1, background: '#38c8ff', verticalAlign: 'middle', marginLeft: 1}} />}
                </div>
              </div>
            );
          })}
        </div>
      </div>
      {/* serial monitor */}
      {serialOn && (
        <div style={{position: 'absolute', left: SX, top: Y0, width: SW, height: EH, borderRadius: 18, background: '#0a0e17', boxShadow: '0 30px 80px rgba(0,0,0,.55), 0 0 0 1px #1f3a2e', overflow: 'hidden'}}>
          <div style={{height: 58, background: '#0d1a14', display: 'flex', alignItems: 'center', padding: '0 24px', color: '#9fe7bd', fontFamily: FONT, fontSize: 26, fontWeight: 700, gap: 14}}>
            <div style={{width: 14, height: 14, borderRadius: 7, background: visible.length ? '#3bd16f' : '#2b4a39', boxShadow: visible.length ? '0 0 12px #3bd16f' : 'none'}} />
            {typeof p.serial === 'string' ? p.serial : '串口监视器'}
            <span style={{marginLeft: 'auto', fontFamily: MONO, fontSize: 20, color: '#4f7d63', fontWeight: 400}}>115200</span>
          </div>
          <div style={{padding: '26px 26px', fontFamily: MONO, fontSize: 30, lineHeight: '50px', color: '#7dffaf'}}>
            {visible.map((o, i) => {
              // each line slides in when it appears
              const doneAt = o.after <= start ? -1 : a + ((cum(o.after) - 1 - pre) / Math.max(1, total - pre)) * (b - a);
              const k = doneAt < 0 ? 1 : clamp01((t - doneAt - 0.01) / 0.04);
              return <div key={i} style={{opacity: k, transform: `translateX(${(1 - k) * 30}px)`, whiteSpace: 'pre'}}>{'> ' + o.text}</div>;
            })}
            <span style={{display: 'inline-block', width: 16, height: 30, background: blink ? '#7dffaf' : 'transparent', verticalAlign: 'middle'}} />
          </div>
        </div>
      )}
    </AbsoluteFill>
  );
};
