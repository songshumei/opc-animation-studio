// 封面设置 of an episode. The cover is made of four objects: a 背景图 and a 内容图 (made outside with the two prompts below
// and uploaded; the 内容图's white background is cleared on the server), the 主标题 and the 副标题 (drawn here, in the
// series' one title style: docs/封面规格.md). The 封面编辑器 places them on each finished cover - YouTube 横版 (cover/h, the
// export opens on it), 抖音横版 (dh) and 抖音竖版 (v), whose platforms crop to 4:3 / 3:4 - and exports each as a JPG.
// Stored in episodes/<e>/cover.toml (texts, prompts, [layout.<kind>]) and episodes/<e>/cover/.
// 编号印章 (user 2026-12-17): 抖音 gets one cover per segment, the same cover with the segment's number in a red seal
// (Arabic, counted on through the series: cover/seg/<段>-dh.jpg / -v.jpg, made with the big one); the big cover carries
// the episode's number in Chinese (一、二) only when the series has more than one episode.
import React, {useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {api} from '../api';
import {confirmBox, copyText, errToast, toast, useStore} from '../ui';
import {EText, pushUndo} from './edit';
import {tx} from '../i18n';

type K = 'h' | 'dh' | 'v';
type Obj = 'bg' | 'fg' | 'title' | 'sub' | 'no';
type Img = {url: string; file: string; size: [number, number] | null; kb: number; warn: string | null} | null;
type Src = {url: string; size: [number, number] | null; src_url: string | null} | null;
type Kind = {name: string; ratio: string; size: [number, number]; crop: [number, number] | null};
type L = {x: number; y: number; w?: number; size?: number; brk?: string; lock?: boolean};
type Layout = Partial<Record<Obj, L>>;
type Seg = {id: string; n: number; title: string};
type Cover = {fields: Record<string, string>; images: Record<K, Img>; sources: Record<'bg' | 'fg', Src>; layout: Partial<Record<K, Layout>>;
  kinds: Record<K, Kind>; font: {url: string; name: string; ok: boolean};
  numbers: {ep: string | null; segs: Seg[]}; seg_images: Record<string, Partial<Record<K, string | null>>>};

const KS: K[] = ['h', 'dh', 'v'];
const OBJS: Obj[] = ['bg', 'fg', 'sub', 'title', 'no'];   // drawing order, bottom to top
const ONAME: Record<Obj, string> = {bg: '背景图', fg: '内容图', title: '主标题', sub: '副标题', no: '编号印章'};
const SEG_KS: K[] = ['dh', 'v'];   // the kinds that get per-segment covers (抖音)
const base = (p: string, e: string) => `/api/episodes/${encodeURIComponent(p)}/${encodeURIComponent(e)}/cover`;

export function CoverSettings({p, e}: {p: string; e: string}) {
  const s = useStore();
  const [c, setC] = useState<Cover | null>(null);
  const [ed, setEd] = useState<K | null>(null);   // the editor is open on this cover
  const load = () => api.get(base(p, e)).then(setC).catch(errToast);
  useEffect(() => void load(), [p, e, s.fsTick]);
  if (!c) return <div className="pw-settings dim">{tx('正在读取封面…')}</div>;
  const save = (k: string, v: string) => api.patch(base(p, e), {fields: {[k]: v}}).then((r: any) => (pushUndo(r.undo, r.label), load())).catch(errToast);
  const F = c.fields;
  const askAI = async () => {
    const has = !!(F.prompt_bg || F.prompt_fg);
    if (has && !(await confirmBox(tx('让 AI 写封面提示词'), tx('这一集已经有提示词了。AI 会写一版新的，把现在的替换掉（可以 Ctrl+Z 撤销，或在「版本」里找回）。'), tx('写新的')))) return;
    const text = tx('给 {0} 写封面：先通读这一集的剧本，抓住全集最有冲突、最能概括主题的一个画面。', e) +
      tx('写进 episodes/{0}/cover.toml：title 主标题（短，像「周朝八百年」）、subtitle 副标题（一句话钩子，15 字以内）、', e) +
      tx('prompt_bg 背景提示词（只画场景，不画人物、不画字；2048×2048 方图，横竖版都从里面裁）、') +
      tx('prompt_fg 内容提示词（主角、配角和关键道具，一次出齐；纯白背景、粗黑描边，方便抠图；不画字；光线方向和背景一致）、negative 负面提示词。') +
      tx('要求：画风和这一集的镜头一致；标题字由封面编辑器加，出图时不让 AI 写字；中文写，另在 notes 里附一版英文。只写提示词，不要调用出图接口。');
    try {
      await api.post('/api/chat', {text, context: {project: p, episode: e}});
      toast(tx('已发到 AI 对话，写好会自动填进这里'));
    } catch (err) {
      errToast(err);
    }
  };
  const prompt = (k: string, l: string) => (
    <Row key={k} label={l}>
      <div className="pw-cover-prompt">
        <EText value={F[k]} multiline placeholder={tx('还没写')} onSave={(v) => save(k, v)} />
        {F[k] && <button className="btn secondary small" onClick={() => copyText(F[k])}><i className="codicon codicon-copy" />{tx('复制')}</button>}
      </div>
    </Row>
  );
  return (
    <div className="pw-settings pw-cover" onClick={(ev) => ev.stopPropagation()}>
      <div className="pw-set-sec">{tx('成品封面')} <span className="dim">{tx('YouTube 和抖音分开做：内容一样，排版不同（抖音会把横版裁成 4:3、竖版裁成 3:4）')}</span>
        <button className="btn small" style={{marginLeft: 10}} onClick={() => setEd('h')}><i className="codicon codicon-edit" />{tx('打开封面编辑器')}</button>
      </div>
      <div className="pw-cover-pics">
        {KS.map((k) => <Pic key={k} p={p} e={e} k={k} img={c.images[k]} kind={c.kinds[k]} reload={load} onEdit={() => setEd(k)}
          segs={SEG_KS.includes(k) ? c.numbers.segs.map((g) => ({...g, url: c.seg_images[g.id]?.[k] ?? null})) : null} />)}
      </div>

      <div className="pw-set-sec">{tx('素材')} <span className="dim">{tx('拿下面的提示词去外面出图再传上来；内容图用纯白背景出，传上来会自动抠掉白底')}</span></div>
      <div className="pw-cover-pics">
        {(['bg', 'fg'] as const).map((k) => <SrcPic key={k} p={p} e={e} k={k} src={c.sources[k]} reload={load} />)}
      </div>

      <div className="pw-set-sec">{tx('标题字')} <span className="dim">{tx('由封面编辑器写在图上，字体、颜色、字号全系列统一（AI 写中文字常出错，所以出图时不让它写字）')}</span></div>
      <Row label={tx('主标题')}><EText value={F.title} placeholder={tx('例：周朝八百年')} onSave={(v) => save('title', v)} /></Row>
      <Row label={tx('副标题')}><EText value={F.subtitle} placeholder={tx('例：靠亲戚坐稳天下，又被亲戚掀翻')} onSave={(v) => save('subtitle', v)} /></Row>
      <Row label={tx('角标')}><EText value={F.badge} placeholder={tx('例：前 1046 — 前 256')} onSave={(v) => save('badge', v)} /></Row>

      <div className="pw-set-sec">{tx('出图提示词')} <span className="dim">{tx('复制出去用；点文字可以改')}</span>
        <button className="btn secondary small" style={{marginLeft: 10}} onClick={askAI} title={tx('发到 AI 对话：通读这一集，写标题字、背景和内容提示词，填进这里（不调用出图接口，不花钱）')}>
          <i className="codicon codicon-sparkle" />{tx('让 AI 写提示词')}</button>
      </div>
      {prompt('prompt_bg', tx('背景提示词'))}
      {prompt('prompt_fg', tx('内容提示词'))}
      {prompt('negative', tx('负面提示词'))}
      {(F.prompt_h || F.prompt_v) && (
        <details className="pw-cover-old">
          <summary>{tx('以前的横屏、竖屏整图提示词')}</summary>
          {prompt('prompt_h', tx('横屏 16:9'))}
          {prompt('prompt_v', tx('竖屏 9:16'))}
        </details>
      )}
      <Row label={tx('备注')}><EText value={F.notes} multiline placeholder={tx('例：用的哪个出图工具、种子、要改的地方')} onSave={(v) => save('notes', v)} /></Row>
      {ed && createPortal(<CoverEditor p={p} e={e} c={c} k0={ed} reload={load} onClose={() => setEd(null)} />, document.body)}
    </div>
  );
}

const Row = ({label, children}: {label: string; children: React.ReactNode}) => (
  <div className="pw-set-row"><span className="pw-fk">{label}</span><div className="pw-set-v">{children}</div></div>
);

async function upload(url: string, f: Blob, type: string) {
  const r = await fetch(url, {method: 'POST', headers: {'Content-Type': type, 'X-Studio-Via': 'web'}, body: f});
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.detail || d.error || `HTTP ${r.status}`);
  return d;
}

/** A drop zone: click or drag a picture in. */
function Drop({busy, has, ratio, onFile, children, title}: {busy: boolean; has: boolean; ratio: string; onFile: (f: File) => void; children: React.ReactNode; title?: string}) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  return (
    <>
      <div className={`pw-cover-frame ${over ? 'over' : ''}`} style={{aspectRatio: ratio}} onClick={() => !busy && input.current?.click()}
        title={title ?? (has ? tx('点击或拖入图片：换一张') : tx('点击或拖入图片上传'))}
        onDragOver={(ev) => (ev.preventDefault(), setOver(true))} onDragLeave={() => setOver(false)}
        onDrop={(ev) => (ev.preventDefault(), setOver(false), ev.dataTransfer.files[0] && onFile(ev.dataTransfer.files[0]))}>
        {children}
        {!has && <div className="pw-cover-empty"><i className="codicon codicon-cloud-upload" /><div>{tx('点击或拖入图片上传')}</div></div>}
        {busy && <div className="pw-cover-busy"><i className="codicon codicon-loading codicon-modifier-spin" /> {tx('上传中…')}</div>}
      </div>
      <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(ev) => (ev.target.files?.[0] && onFile(ev.target.files[0]), (ev.target.value = ''))} />
    </>
  );
}

function Pic({p, e, k, img, kind, reload, onEdit, segs}: {p: string; e: string; k: K; img: Img; kind: Kind; reload: () => void; onEdit: () => void;
  segs: (Seg & {url: string | null})[] | null}) {
  const [busy, setBusy] = useState(false);
  const send = async (f: File) => {
    if (!/^image\/(png|jpeg|webp)$/.test(f.type)) return toast(tx('只收 PNG、JPG、WebP 图片'));
    if (img && !(await confirmBox(tx('换{0}封面', kind.name), tx('用「{0}」替换现在的{1}封面？\n旧图在「版本」里还能找回（提交过的话）。', f.name, kind.name), tx('替换')))) return;
    setBusy(true);
    try {
      const d = await upload(`${base(p, e)}/${k}`, f, f.type);
      toast(tx('{0}封面已上传{1}', kind.name, d.size ? `（${d.size[0]}×${d.size[1]}）` : ''));
      reload();
    } catch (err) {
      errToast(err);
    } finally {
      setBusy(false);
    }
  };
  const del = async () => {
    if (!(await confirmBox(tx('删掉{0}封面', kind.name), tx('删掉{0}封面图？', kind.name), tx('删除'), true))) return;
    api.del(`${base(p, e)}/${k}`).then(reload).catch(errToast);
  };
  return (
    <div className={`pw-cover-pic k-${k === 'v' ? 'v' : 'h'}`}>
      <div className="pw-cover-head"><b>{tx(kind.name)} {kind.ratio}</b>
        <span className="dim">{kind.size[0]}×{kind.size[1]}{kind.crop ? tx('，平台裁成 {0}', kind.crop.join(':')) : ''}</span></div>
      <Drop busy={busy} has={!!img} ratio={`${kind.size[0]} / ${kind.size[1]}`} onFile={send}
        title={tx('点击或拖入图片：直接上传做好的封面（一般用封面编辑器导出）')}>
        {img && <img src={img.url} />}
      </Drop>
      <div className="pw-cover-meta">
        {img && <span className="dim">{img.size ? `${img.size[0]}×${img.size[1]}` : ''} · {img.kb} KB</span>}
        {img?.warn && <span className="warn" title={img.warn}><i className="codicon codicon-warning" /> {tx(img.warn)}</span>}
        <span className="spacer" />
        <button className="btn secondary small" onClick={onEdit}><i className="codicon codicon-edit" />{tx('排版')}</button>
        {img && <a className="btn secondary small" href={`${base(p, e)}/${k}?download=1`}><i className="codicon codicon-cloud-download" />{tx('下载')}</a>}
        {img && <button className="btn secondary small" onClick={del}><i className="codicon codicon-trash" />{tx('删除')}</button>}
      </div>
      {segs && segs.length > 0 && (
        <div className="pw-cover-meta">
          <span className="dim" title={tx('在封面编辑器里导出这张封面时一起生成：同一张图，印章里写段号（全系列接着编号）。分段视频开头用它的抖音横版')}>
            {tx('分段封面')}：</span>
          {segs.map((g) => g.url
            ? <a key={g.id} className="pw-cover-seg" href={g.url.replace(/\?.*$/, '') + '?download=1'} title={tx('下载第 {0} 段「{1}」的{2}封面', g.n, g.title, tx(kind.name))}>{g.n}</a>
            : <span key={g.id} className="pw-cover-seg none" title={tx('第 {0} 段还没生成：在封面编辑器里导出一次', g.n)}>{g.n}</span>)}
        </div>
      )}
    </div>
  );
}

function SrcPic({p, e, k, src, reload}: {p: string; e: string; k: 'bg' | 'fg'; src: Src; reload: () => void}) {
  const [busy, setBusy] = useState(false);
  const [raw, setRaw] = useState(false);   // 内容图: show the upload as it was, not the cut
  const name = tx(ONAME[k]);
  const send = async (f: File) => {
    if (!/^image\/(png|jpeg|webp)$/.test(f.type)) return toast(tx('只收 PNG、JPG、WebP 图片'));
    if (src && !(await confirmBox(tx('换{0}', name), tx('用「{0}」替换现在的{1}？三个封面的排版都会用新图。', f.name, name), tx('替换')))) return;
    setBusy(true);
    try {
      const d = await upload(`${base(p, e)}/${k}`, f, f.type);
      toast(k === 'fg' ? tx('内容图已上传，白底已抠掉（看看边上有没有漏抠的白边）') : tx('{0}已上传{1}', name, d.size ? `（${d.size[0]}×${d.size[1]}）` : ''));
      reload();
    } catch (err) {
      errToast(err);
    } finally {
      setBusy(false);
    }
  };
  const recut = async (holes: boolean) => {
    setBusy(true);
    try {
      await api.post(`${base(p, e)}/fg/cut`, {holes});
      toast(holes ? tx('重新抠好了：人物和身体之间圈住的白底也抠掉了') : tx('重新抠好了'));
      reload();
    } catch (err) {
      errToast(err);
    } finally {
      setBusy(false);
    }
  };
  const del = async () => {
    if (!(await confirmBox(tx('删掉{0}', name), tx('删掉{0}？', name), tx('删除'), true))) return;
    api.del(`${base(p, e)}/${k}`).then(reload).catch(errToast);
  };
  const ratio = src?.size ? `${src.size[0]} / ${src.size[1]}` : '1 / 1';
  return (
    <div className={`pw-cover-pic k-src ${k === 'fg' ? 'checker' : ''}`}>
      <div className="pw-cover-head"><b>{name}</b>
        <span className="dim">{k === 'bg' ? tx('只有场景，不画人和字；建议 2048×2048') : tx('人物和道具，纯白背景出图；格子底 = 已抠掉')}</span></div>
      <Drop busy={busy} has={!!src} ratio={ratio} onFile={send}>
        {src && <img src={raw && src.src_url ? src.src_url : src.url} style={{objectFit: 'contain'}} />}
      </Drop>
      {src && (
        <div className="pw-cover-meta">
          <span className="dim">{src.size ? `${src.size[0]}×${src.size[1]}` : ''}</span>
          <span className="spacer" />
          {k === 'fg' && src.src_url && <label className="check"><input type="checkbox" checked={raw} onChange={() => setRaw(!raw)} />{tx('看原图')}</label>}
          {k === 'fg' && <button className="btn secondary small" disabled={busy} onClick={() => recut(false)} title={tx('按默认方法重新抠：只抠和图片边缘连着的白底')}>{tx('重新抠图')}</button>}
          {k === 'fg' && <button className="btn secondary small" disabled={busy} onClick={() => recut(true)}
            title={tx('胳膊和身体之间这类被圈住的白底也抠掉（和背景一样白的地方都会透明，白脸也可能被抠，抠完看一眼）')}>{tx('连圈住的白底一起抠')}</button>}
          <button className="btn secondary small" onClick={del}><i className="codicon codicon-trash" />{tx('删除')}</button>
        </div>
      )}
    </div>
  );
}

// ---------------- drawing (the same code for the editor and the exported JPG) ----------------

const FAMILY = 'StudioCoverTitle';
let fontUrl = '', fontFace: FontFace | null = null, fontP: Promise<void> = Promise.resolve();
function loadFont(url: string) {
  if (url !== fontUrl) {
    fontUrl = url;
    fontP = new FontFace(FAMILY, `url(${url})`, {weight: '100 900'}).load().then((f) => {
      if (fontFace) document.fonts.delete(fontFace);
      fontFace = f;
      document.fonts.add(f);
    }).catch(() => toast(tx('封面字体没读到，先用系统字体显示'), 'error'));
  }
  return fontP;
}
const font = (size: number, weight = 900) => `${weight} ${size}px ${FAMILY}, "Noto Sans SC", sans-serif`;

function useImage(url: string | null | undefined) {
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  useEffect(() => {
    if (!url) return setImg(null);
    let live = true;
    const i = new Image();
    i.onload = () => live && setImg(i);
    i.onerror = () => live && setImg(null);
    i.src = url;
    return () => void (live = false);
  }, [url]);
  return img;
}

/** The series' standard sizes (docs/封面规格.md): YouTube 横版 300 px title, 抖音横版 240 (its 4:3 crop is narrower), 竖版 230. */
const std = (kind: Kind) => (kind.size[0] >= kind.size[1] ? {title: kind.crop ? 240 : 300, sub: 75} : {title: 230, sub: 58});
/** The platform's crop, centred (抖音: 4:3 of a 横版, 3:4 of a 竖版); null = none. */
function safeRect(kind: Kind) {
  const [W, H] = kind.size;
  if (!kind.crop) return null;
  const r = kind.crop[0] / kind.crop[1];
  const w = W / H > r ? H * r : W, h = W / H > r ? H : W / r;
  return {x: (W - w) / 2, y: (H - h) / 2, w, h};
}
const linesOf = (text: string, brk?: string) => (brk && brk.replace(/\//g, '') === text ? brk.split('/').filter(Boolean) : [text]);
type Box = {x: number; y: number; w: number; h: number};
type Scene = {kind: Kind; lay: Layout; bg: HTMLImageElement | null; fg: HTMLImageElement | null; fgInk: Box | null;
  title: string; sub: string; no: string | null;   // no = the number in the seal (null: none on this cover)
  ghost?: string | null};   // the editor only: where the segment covers' seal goes, shown faint on a big cover without one (never exported)

/** Where each object is, in the cover's pixels (text boxes include outline and shadow). */
function boxes(ctx: CanvasRenderingContext2D, s: Scene): Partial<Record<Obj, Box>> {
  const out: Partial<Record<Obj, Box>> = {};
  for (const o of ['bg', 'fg'] as const) {
    const im = s[o], l = s.lay[o];
    if (im && l?.w) out[o] = {x: l.x, y: l.y, w: l.w, h: l.w * im.naturalHeight / im.naturalWidth};
  }
  for (const o of ['title', 'sub'] as const) {
    const t = o === 'title' ? s.title : s.sub, l = s.lay[o];
    if (!t || !l?.size) continue;
    const m = textMetrics(ctx, o, t, l);
    out[o] = {x: l.x, y: l.y, w: m.w, h: m.h};
  }
  const l = s.lay.no;
  if ((s.no || s.ghost) && l?.size) out.no = {x: l.x, y: l.y, w: l.size, h: l.size};
  return out;
}

/** The numeral as its ink only (the font's box is no use for centring: it put 一 well above the middle), cached. */
const inkCache = new Map<string, HTMLCanvasElement>();
function numeralInk(text: string, px: number): HTMLCanvasElement {
  const key = `${text}|${Math.round(px)}|${fontFace ? fontUrl : ''}`;
  let c = inkCache.get(key);
  if (c) return c;
  const W = Math.ceil(px * (text.length + 1)), H = Math.ceil(px * 2);
  const t = document.createElement('canvas');
  t.width = W;
  t.height = H;
  const x = t.getContext('2d')!;
  x.font = font(px, 900);
  x.fillStyle = '#fff';
  x.textBaseline = 'middle';
  x.fillText(text, px * 0.5, H / 2);
  const d = x.getImageData(0, 0, W, H).data;
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y++) for (let i = 0; i < W; i++) if (d[(y * W + i) * 4 + 3] > 8) {
    x0 = Math.min(x0, i); x1 = Math.max(x1, i); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  c = document.createElement('canvas');
  c.width = Math.max(1, x1 - x0 + 1);
  c.height = Math.max(1, y1 - y0 + 1);
  if (x1 >= 0) c.getContext('2d')!.drawImage(t, x0, y0, c.width, c.height, 0, 0, c.width, c.height);
  if (inkCache.size > 200) inkCache.clear();
  inkCache.set(key, c);
  return c;
}

/** The 编号印章: a vermilion round seal (dark rim, light inner ring), the number in white, its ink centred both ways. */
function drawSeal(ctx: CanvasRenderingContext2D, x: number, y: number, d: number, text: string) {
  const r = d / 2, cx = x + r, cy = y + r, sc = ctx.getTransform().a;   // shadows are not scaled by the transform
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,.45)';
  ctx.shadowBlur = d * 0.06 * sc;
  ctx.shadowOffsetX = d * 0.025 * sc;
  ctx.shadowOffsetY = d * 0.045 * sc;
  ctx.fillStyle = '#c8281e';
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  ctx.lineWidth = Math.max(2, d * 0.025);
  ctx.strokeStyle = '#1a0a08';
  ctx.beginPath();
  ctx.arc(cx, cy, r - ctx.lineWidth / 2, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = Math.max(1.5, d * 0.02);
  ctx.strokeStyle = 'rgba(255,235,220,.95)';
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.82, 0, Math.PI * 2);
  ctx.stroke();
  // fit the ink into a square of 56% of the seal: 一 by its width, 1 by its height, 12 by its width
  const probe = numeralInk(text, d);
  const px = d * Math.min((d * 0.56) / probe.width, (d * 0.56) / probe.height);
  const ink = numeralInk(text, px);
  ctx.drawImage(ink, cx - ink.width / 2, cy - ink.height / 2);
}

function textMetrics(ctx: CanvasRenderingContext2D, o: 'title' | 'sub', text: string, l: L) {
  const fs = l.size!, ls = linesOf(text, l.brk);
  ctx.font = font(fs, o === 'title' ? 900 : 800);
  const lw = ls.map((x) => ctx.measureText(x).width);
  if (o === 'title') {
    const pad = fs * 0.1, lh = fs * 1.07;
    return {ls, lw, fs, lh, pad, padX: pad, w: Math.max(...lw) + pad * 2, h: fs + (ls.length - 1) * lh + pad * 2};
  }
  const padX = fs * 0.55, pad = fs * 0.28, lh = fs * 1.3;
  return {ls, lw, fs, lh, pad, padX, w: Math.max(...lw) + padX * 2, h: fs + (ls.length - 1) * lh + pad * 2};
}

function drawScene(ctx: CanvasRenderingContext2D, s: Scene) {
  const [W, H] = s.kind.size;
  const center = W < H;   // 竖版: lines centred; 横版: left-aligned like the 周朝 cover
  ctx.fillStyle = '#20242c';
  ctx.fillRect(0, 0, W, H);
  for (const o of OBJS) {
    const l = s.lay[o];
    if (!l) continue;
    if (o === 'bg' || o === 'fg') {
      const im = s[o];
      if (im && l.w) ctx.drawImage(im, l.x, l.y, l.w, l.w * im.naturalHeight / im.naturalWidth);
      continue;
    }
    if (o === 'no') {
      if (s.no && l.size) drawSeal(ctx, l.x, l.y, l.size, s.no);
      continue;
    }
    const text = o === 'title' ? s.title : s.sub;
    if (!text || !l.size) continue;
    const m = textMetrics(ctx, o, text, l);
    ctx.textBaseline = 'top';
    ctx.lineJoin = 'round';
    if (o === 'sub') {
      ctx.fillStyle = 'rgba(16,16,20,.92)';
      ctx.beginPath();
      ctx.roundRect(l.x, l.y, m.w, m.h, Math.min(m.h / 2, m.fs * 0.7));
      ctx.fill();
    }
    m.ls.forEach((line, i) => {
      const lx = l.x + m.padX + (center || o === 'sub' ? (m.w - m.padX * 2 - m.lw[i]) / 2 : 0), ly = l.y + m.pad + i * m.lh;
      if (o === 'sub') {
        ctx.fillStyle = '#fff';
        ctx.fillText(line, lx, ly);
        return;
      }
      const fs = m.fs;
      ctx.lineWidth = fs * 0.09;
      ctx.strokeStyle = ctx.fillStyle = '#7a2e00';   // the shadow: down and right
      ctx.strokeText(line, lx + fs * 0.045, ly + fs * 0.05);
      ctx.fillText(line, lx + fs * 0.045, ly + fs * 0.05);
      ctx.strokeStyle = '#111';
      ctx.strokeText(line, lx, ly);
      const g = ctx.createLinearGradient(0, ly, 0, ly + fs);
      g.addColorStop(0, '#fff7b0');
      g.addColorStop(0.45, '#ffd83a');
      g.addColorStop(1, '#ff9d00');
      ctx.fillStyle = g;
      ctx.fillText(line, lx, ly);
    });
  }
}

/** The opaque part of the cut 内容图, as shares of its size (the safe-frame check uses it, not the empty margin). */
function inkBox(im: HTMLImageElement): Box {
  const n = 256, sc = n / Math.max(im.naturalWidth, im.naturalHeight);
  const w = Math.max(1, Math.round(im.naturalWidth * sc)), h = Math.max(1, Math.round(im.naturalHeight * sc));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const x = c.getContext('2d')!;
  x.drawImage(im, 0, 0, w, h);
  const d = x.getImageData(0, 0, w, h).data;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let i = 0; i < w; i++) if (d[(y * w + i) * 4 + 3] > 40) {
    x0 = Math.min(x0, i); x1 = Math.max(x1, i); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  return x1 < 0 ? {x: 0, y: 0, w: 1, h: 1} : {x: x0 / w, y: y0 / h, w: (x1 + 1 - x0) / w, h: (y1 + 1 - y0) / h};
}

/** What you see of an object: the content picture's ink (not its transparent margin), else its box. */
const visBox = (o: Obj, b: Box | undefined, ink: Box | null): Box | undefined =>
  b && o === 'fg' && ink ? {x: b.x + ink.x * b.w, y: b.y + ink.y * b.h, w: ink.w * b.w, h: ink.h * b.h} : b;

/** 编号印章 where it goes by default: just right of the title's first line, centred on it. */
function sealAt(ctx: CanvasRenderingContext2D, kind: Kind, title: string, tb: L): L {
  const d = Math.round(std(kind).title * 0.9), vert = kind.size[0] < kind.size[1];
  const m2 = textMetrics(ctx, 'title', title, tb), first = m2.lw[0];
  const lx = tb.x + m2.padX + (vert ? (m2.w - m2.padX * 2 - first) / 2 : 0);
  return {x: Math.round(lx + first + m2.fs * 0.1), y: Math.round(tb.y + m2.pad + m2.fs / 2 - d / 2), size: d};
}

/** Where things go when the cover has no layout of its own yet. */
function defaults(ctx: CanvasRenderingContext2D, kind: Kind, bg: HTMLImageElement | null, fg: HTMLImageElement | null, title: string, sub: string): Layout {
  const [W, H] = kind.size, S = std(kind), safe = safeRect(kind) ?? {x: 0, y: 0, w: W, h: H}, vert = W < H, m = 30;
  const lay: Layout = {};
  if (bg) {
    const sc = Math.max(W / bg.naturalWidth, H / bg.naturalHeight), w = bg.naturalWidth * sc;
    lay.bg = {x: (W - w) / 2, y: (H - bg.naturalHeight * sc) / 2, w};
  }
  const tb: L = {x: 0, y: 0, size: S.title, lock: true, brk: defBreak(title, vert)};
  const sb: L = {x: 0, y: 0, size: S.sub, lock: true, brk: ''};
  const tm = title ? textMetrics(ctx, 'title', title, tb) : {w: 0, h: 0};
  let sm = sub ? textMetrics(ctx, 'sub', sub, sb) : {w: 0, h: 0};
  // a long subtitle goes on two lines at its comma (it would run under the picture or out of the safe frame)
  const ci = sub.search(/[，,]/);
  if (sub && ci > 0 && ci < sub.length - 1 && sm.w > (vert ? safe.w - 2 * m : safe.w * 0.45)) {
    sb.brk = sub.slice(0, ci + 1) + '/' + sub.slice(ci + 1);
    sm = textMetrics(ctx, 'sub', sub, sb);
  }
  if (vert) {
    tb.x = (W - tm.w) / 2;
    tb.y = Math.max(safe.y + m, H * 0.15);
    sb.x = (W - sm.w) / 2;
    sb.y = tb.y + tm.h + 24;
  } else {
    tb.x = kind.crop ? safe.x + m : W * 0.08;
    tb.y = H * 0.13;
    sb.x = tb.x;
    sb.y = tb.y + tm.h + 24;
  }
  lay.title = tb;
  lay.sub = sb;
  lay.no = title ? sealAt(ctx, kind, title, tb) : {x: Math.round(safe.x + m), y: Math.round(safe.y + m), size: Math.round(S.title * 0.9)};
  if (fg) {
    // fit into the free part of the safe frame: right of the title (横版) or under the subtitle (竖版)
    const area = vert ? {x: safe.x + m, y: sb.y + sm.h + 30, w: safe.w - 2 * m, h: safe.y + safe.h - m - (sb.y + sm.h + 30)}
      : {x: Math.max(tb.x + tm.w, sb.x + sm.w) + 20, y: safe.y + m, w: 0, h: safe.h - 2 * m};
    if (!vert) area.w = safe.x + safe.w - m - area.x;
    const a = fg.naturalWidth / fg.naturalHeight;
    let w = Math.max(area.w, 100), h = w / a;
    if (h > area.h) (h = Math.max(area.h, 100)), (w = h * a);
    lay.fg = {x: area.x + (area.w - w) / 2, y: area.y + area.h - h, w};
  }
  return lay;
}
function defBreak(t: string, vert: boolean) {
  const n = [...t].length;
  if (!vert && n === 2) return [...t].join('/');   // 「魏/国」 stacked on a 横版
  if (n === 5) return t.slice(0, 2) + '/' + t.slice(2);   // 周朝/八百年
  if (n >= 6 || (!vert && n === 4)) return t.slice(0, Math.ceil(n / 2)) + '/' + t.slice(Math.ceil(n / 2));
  return '';
}

/** The layout actually used: what was saved over the defaults; a locked text has the standard size. */
function effective(saved: Layout | undefined, def: Layout, kind: Kind): Layout {
  const S = std(kind), out: Layout = {};
  for (const o of OBJS) {
    const v = saved?.[o] || def[o] ? {...def[o], ...saved?.[o]} as L : undefined;
    if (!v) continue;
    if (o === 'title' || o === 'sub') {
      if (v.lock !== false) v.size = S[o];
      if (v.brk === undefined) v.brk = def[o]?.brk ?? '';
    }
    out[o] = v;
  }
  return out;
}

type Issue = {level: 'err' | 'warn'; text: string; obj?: Obj};
function check(s: Scene, bx: Partial<Record<Obj, Box>>): Issue[] {
  const [W, H] = s.kind.size, safe = safeRect(s.kind), out: Issue[] = [];
  const inside = (b: Box, r: Box) => b.x >= r.x - 0.5 && b.y >= r.y - 0.5 && b.x + b.w <= r.x + r.w + 0.5 && b.y + b.h <= r.y + r.h + 0.5;
  const overlap = (b: Box, r: Box) => b.x < r.x + r.w && b.x + b.w > r.x && b.y < r.y + r.h && b.y + b.h > r.y;
  const frame = {x: 0, y: 0, w: W, h: H};
  if (!s.bg) out.push({level: 'warn', text: '还没有背景图'});
  else if (bx.bg && !inside(frame, bx.bg)) out.push({level: 'warn', text: '背景没铺满画面，边上会空出来', obj: 'bg'});
  if (!s.fg) out.push({level: 'warn', text: '还没有内容图'});
  if (!s.title) out.push({level: 'warn', text: '主标题是空的（在「标题字」里写）'});
  const fgInk = bx.fg && s.fgInk ? {x: bx.fg.x + s.fgInk.x * bx.fg.w, y: bx.fg.y + s.fgInk.y * bx.fg.h, w: s.fgInk.w * bx.fg.w, h: s.fgInk.h * bx.fg.h} : null;
  for (const [o, b] of [['title', bx.title], ['sub', bx.sub], ['no', bx.no], ['fg', fgInk]] as [Obj, Box | null | undefined][]) {
    if (!b) continue;
    if (o !== 'fg' && !inside(b, frame)) out.push({level: 'err', text: `${ONAME[o]}超出了画面`, obj: o});
    else if (safe && !inside(b, safe)) out.push({level: 'err', text: `${ONAME[o]}出了安全框，平台会裁掉`, obj: o});
  }
  const S = std(s.kind);
  for (const o of ['title', 'sub'] as const) {
    const l = s.lay[o];
    if (l?.size && Math.abs(l.size / S[o] - 1) > 0.1) out.push({level: 'warn', text: `${ONAME[o]}字号 ${Math.round(l.size)}，不是全系列统一的 ${S[o]}`, obj: o});
  }
  // what the platform puts on top: YouTube's duration badge; 抖音's buttons and caption
  const zones: [Box, string][] = s.kind.crop === null ? [[{x: W * 0.75, y: H * 0.85, w: W * 0.25, h: H * 0.15}, 'YouTube 时长角标']]
    : W < H ? [[{x: W * 0.85, y: H * 0.5, w: W * 0.15, h: H * 0.5}, '抖音的点赞评论按钮'], [{x: 0, y: H * 0.8, w: W, h: H * 0.2}, '抖音的标题栏']] : [];
  for (const o of ['title', 'sub', 'no'] as const)
    for (const [z, n] of zones) if (bx[o] && overlap(bx[o]!, z)) out.push({level: 'warn', text: `${ONAME[o]}压在${n}的位置`, obj: o});
  return out;
}

// ---------------- the editor ----------------

function CoverEditor({p, e, c, k0, reload, onClose}: {p: string; e: string; c: Cover; k0: K; reload: () => void; onClose: () => void}) {
  const [k, setK] = useState<K>(k0);
  const [sel, setSel] = useState<Obj | null>(null);
  const [lays, setLays] = useState<Partial<Record<K, Layout>>>(c.layout);
  const [fontOk, setFontOk] = useState(false);
  const [busy, setBusy] = useState(false);
  const drag = useRef(false);
  const bg = useImage(c.sources.bg?.url), fg = useImage(c.sources.fg?.url);
  const fgInk = useMemo(() => (fg ? inkBox(fg) : null), [fg]);
  useEffect(() => void loadFont(c.font.url).then(() => setFontOk(true)), [c.font.url]);
  // the server's layout (after a reload) wins only when none of our own saves is waiting or on its way:
  // otherwise a reload caused by an earlier save would undo what was just changed
  const saving = useRef(0), latest = useRef(c.layout);
  latest.current = c.layout;
  useEffect(() => void (!drag.current && !saving.current && setLays(c.layout)), [c.layout]);
  useEffect(() => {
    const key = (ev: KeyboardEvent) => ev.key === 'Escape' && !drag.current && onClose();
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);
  const kind = c.kinds[k], [W, H] = kind.size, S = std(kind);
  const title = c.fields.title, sub = c.fields.subtitle;
  // what the editor shows: the big cover, or one segment's (抖音 only); the number in the seal follows
  const segs = SEG_KS.includes(k) ? c.numbers.segs : [];
  const [pv, setPv] = useState<string>('big');
  const pvSeg = segs.find((g) => g.id === pv) ?? null;
  const no = pvSeg ? String(pvSeg.n) : c.numbers.ep;
  const mctx = useMemo(() => document.createElement('canvas').getContext('2d')!, []);
  const def = useMemo(() => defaults(mctx, kind, bg, fg, title, sub), [kind, bg, fg, title, sub, fontOk]);
  // a seal never placed by hand stays beside the title where the title is now (not where the title would be by default)
  const eff = (saved: Layout | undefined, d: Layout, kd: Kind) => {
    const out = effective(saved, d, kd);
    if (!saved?.no && out.title && title) out.no = sealAt(mctx, kd, title, out.title);
    return out;
  };
  // what gets saved: a seal never placed by hand is left out, so it keeps following the title
  const toSave = (out: Layout, saved: Layout | undefined, o?: Obj): Layout => {
    if (o === 'no' || saved?.no) return out;
    const {no: _no, ...rest} = out;
    return rest;
  };
  const lay = eff(lays[k], def, kind);
  // the big cover of a one-episode series has no seal, but its 抖音 segment covers do: show where (faint) so it can be dragged here too
  const ghost = !pvSeg && !no && segs.length ? String(segs[0].n) : null;
  const scene: Scene = {kind, lay, bg, fg, fgInk, title, sub, no, ghost};
  const bx = boxes(mctx, scene);
  const issues = check(scene, bx);

  const saveT = useRef<number | undefined>(undefined);
  const persist = (next: Layout) => {
    if (saveT.current === undefined) saving.current++;
    window.clearTimeout(saveT.current);
    saveT.current = window.setTimeout(() => {
      saveT.current = undefined;
      api.patch(base(p, e), {layout: {[k]: next}}).then((r: any) => pushUndo(r.undo, r.label)).catch(errToast)
        .finally(() => {
          const seen = latest.current;   // the server's layout as this save landed
          window.setTimeout(() => {   // (the file watcher's reload comes a little later, sometimes later than this)
            // take the server's layout only if a reload has come since: an older one would put moved objects back
            if (--saving.current === 0 && !drag.current && latest.current !== seen) setLays(latest.current);
          }, 1500);
        });
    }, 350);
  };
  // change one object; `done` = the gesture ended (then it is saved)
  const setObj = (o: Obj, v: Partial<L>, done = true) => {
    const cur = eff(lays[k], def, kind);
    const next = toSave({...cur, [o]: {...cur[o], ...v}}, lays[k], o);
    setLays((x) => ({...x, [k]: next}));
    if (done) persist(next);
  };
  // put an object in the middle of the picture, across or up and down (the content picture by what you see of it)
  const center = (o: Obj, ax: 'x' | 'y') => {
    const b = visBox(o, bx[o], fgInk), l = lay[o];
    if (!b || !l) return;
    const d = ax === 'x' ? W / 2 - (b.x + b.w / 2) : H / 2 - (b.y + b.h / 2);
    setObj(o, {[ax]: Math.round(l[ax] + d)});
  };
  const resetAll = async () => {
    if (!(await confirmBox(tx('放回默认位置'), tx('{0}的所有对象都放回默认位置和统一字号？', tx(kind.name)), tx('放回')))) return;
    const d0 = toSave(def, undefined);
    setLays((x) => ({...x, [k]: d0}));
    persist(d0);
  };
  const copyFrom = (from: K) => {
    const src = toSave(eff(lays[from], defaults(mctx, c.kinds[from], bg, fg, title, sub), c.kinds[from]), lays[from]);
    setLays((x) => ({...x, [k]: src}));
    persist(src);
    toast(tx('已复制{0}的排版，再按安全框调一调', tx(c.kinds[from].name)));
  };

  const exportJpg = async () => {
    const errs = issues.filter((i) => i.level === 'err');
    if (errs.length && !(await confirmBox(tx('有问题'), tx('{0}\n\n还要导出吗？', errs.map((i) => tx(i.text)).join('\n')), tx('照样导出')))) return;
    const segNote = segs.length ? tx('\n同时生成 {0} 张分段封面（印章 {1}–{2}），替换现在的。', segs.length, segs[0].n, segs[segs.length - 1].n) : '';
    if ((c.images[k] || segs.length) && !(await confirmBox(tx('导出{0}', tx(kind.name)), tx('导出的图会替换现在的{0}封面（旧图在「版本」里能找回，提交过的话）。', tx(kind.name)) + segNote, tx('导出')))) return;
    setBusy(true);
    try {
      await loadFont(c.font.url);
      const cv = document.createElement('canvas');
      cv.width = W;
      cv.height = H;
      const jpg = async (n: string | null) => {
        drawScene(cv.getContext('2d')!, {...scene, no: n});
        let q = 0.9, blob: Blob | null = null;
        for (;;) {   // YouTube takes 2 MB at most
          blob = await new Promise<Blob | null>((r) => cv.toBlob(r, 'image/jpeg', q));
          if (!blob || k !== 'h' || blob.size <= 1.95 * 1024 * 1024 || q <= 0.6) break;
          q -= 0.05;
        }
        if (!blob) throw new Error(tx('浏览器没能生成图片'));
        return blob;
      };
      const blob = await jpg(c.numbers.ep);   // the big cover: the episode's number only (none in a one-episode series)
      await upload(`${base(p, e)}/${k}`, blob, 'image/jpeg');
      if (segs.length) {
        const images: Record<string, string> = {};
        for (const g of segs) {
          const b = await jpg(String(g.n));
          images[g.id] = await new Promise<string>((r, j) => {
            const fr = new FileReader();
            fr.onload = () => r(String(fr.result));
            fr.onerror = () => j(fr.error);
            fr.readAsDataURL(b);
          });
        }
        await api.post(`${base(p, e)}/${k}/segs`, {images});
      }
      toast(tx('{0}已导出：{1}×{2}，{3} KB', tx(kind.name), W, H, Math.round(blob.size / 1024)) + (segs.length ? tx('；分段封面 {0} 张', segs.length) : ''));
      reload();
    } catch (err) {
      errToast(err);
    } finally {
      setBusy(false);
    }
  };

  const same = KS.filter((x) => x !== k && (c.kinds[x].size[0] >= c.kinds[x].size[1]) === (W >= H));
  return (
    <div className="cv-ed" onClick={(ev) => ev.stopPropagation()}>
      <div className="cv-top">
        <b>{tx('封面编辑器')}</b><span className="dim">{e}</span>
        <div className="cv-tabs">
          {KS.map((x) => <button key={x} className={`cv-tab ${x === k ? 'on' : ''}`} onClick={() => (setK(x), setSel(null))}>
            {tx(c.kinds[x].name)} <span className="dim">{c.kinds[x].ratio}</span>{c.images[x] ? <i className="codicon codicon-check" title={tx('已导出过')} /> : null}</button>)}
        </div>
        {segs.length > 0 && (
          <label className="cv-pv" title={tx('抖音每段一个视频，封面同一张图，印章里写段号（全系列接着编号）；大集{0}', c.numbers.ep ? tx('印章写集号「{0}」', c.numbers.ep) : tx('不加编号'))}>
            {tx('看')}
            <select value={pvSeg ? pv : 'big'} onChange={(ev) => (setPv(ev.target.value), setSel(null))}>
              <option value="big">{tx('大集')}{c.numbers.ep ? `（${c.numbers.ep}）` : tx('（无编号）')}</option>
              {segs.map((g) => <option key={g.id} value={g.id}>{tx('第 {0} 段', g.n)} · {g.title.replace(/^[\u2460-\u2473\d\s.、]+/, '').split(/[：:]/)[0]}</option>)}
            </select>
          </label>
        )}
        <span className="spacer" />
        <span className={c.font.ok ? 'dim' : 'warn'} title={c.font.ok ? '' : tx('从阿里巴巴字体官网下载阿里妈妈方圆体（AlimamaFangYuanTiVF-Thin），放进 workspace/media/fonts/')}>
          {tx('字体')}：{tx(c.font.name)}</span>
        <button className="btn secondary small" onClick={onClose}><i className="codicon codicon-close" />{tx('关闭')}</button>
      </div>
      <div className="cv-body">
        <Stage scene={scene} bx={bx} issues={issues} sel={sel} setSel={setSel} setObj={setObj} drag={drag} />
        <div className="cv-side">
          <div className="cv-sec">{tx('对象')} <span className="dim">{tx('在图上拖动；拉右下角的点缩放；方向键微调（按住 Shift 一次 10 像素）；拖到画面中线或别的对象的中线、左边会自动吸住（按住 Alt 不吸）')}</span></div>
          {[...OBJS].reverse().map((o) => {
            const l = lay[o], has = o === 'bg' ? !!bg : o === 'fg' ? !!fg : o === 'no' ? !!(no || ghost) : !!(o === 'title' ? title : sub);
            const text = o === 'title' ? title : sub;
            return (
              <div key={o} className={`cv-obj ${sel === o ? 'on' : ''} ${has ? '' : 'none'}`} onClick={() => has && setSel(o)}>
                <div className="cv-obj-h"><b>{tx(ONAME[o])}</b>
                  {!has && <span className="dim">{o === 'bg' || o === 'fg' ? tx('还没上传') : o === 'no' ? (segs.length ? tx('大集不加；上面切到某一段看') : tx('这张不加编号')) : tx('还没写')}</span>}
                  {has && l && o === 'no' && <span className="dim">{pvSeg ? tx('第 {0} 段', pvSeg.n) : no ? tx('集号 {0}', no) : tx('分段封面用，大集不加')} · {tx('直径')} {Math.round(l.size!)}</span>}
                  {has && l && (o === 'title' || o === 'sub') && <>
                    <span className={l.lock !== false ? 'dim' : 'warn'}>{tx('字号')} {Math.round(l.size!)}{l.lock !== false ? tx('（统一）') : ''}</span>
                    <span className="spacer" />
                    <button className="icon-btn" title={l.lock !== false ? tx('字号锁在全系列统一的大小；点一下解锁，就能拉角缩放') : tx('点一下锁回统一字号')}
                      onClick={(ev) => (ev.stopPropagation(), setObj(o, l.lock !== false ? {lock: false, size: S[o]} : {lock: true}))}>
                      <i className={`codicon codicon-${l.lock !== false ? 'lock' : 'unlock'}`} /></button>
                  </>}
                  {has && l && o === 'bg' && <><span className="spacer" />
                    <button className="btn secondary small" title={tx('等比放大到刚好铺满画面，居中')} onClick={(ev) => (ev.stopPropagation(), setObj('bg', def.bg!))}>{tx('铺满')}</button></>}
                </div>
                {has && l && sel === o && (
                  <div className="cv-align" onClick={(ev) => ev.stopPropagation()}>
                    <button className="btn secondary small" title={tx('放到画面左右的正中间（内容图按看得见的部分算）')} onClick={() => center(o, 'x')}>
                      <i className="codicon codicon-arrow-both" />{tx('左右居中')}</button>
                    <button className="btn secondary small" title={tx('放到画面上下的正中间（内容图按看得见的部分算）')} onClick={() => center(o, 'y')}>
                      <i className="codicon codicon-arrow-both" style={{transform: 'rotate(90deg)'}} />{tx('上下居中')}</button>
                  </div>
                )}
                {has && l && (o === 'title' || o === 'sub') && (
                  <label className="cv-brk" onClick={(ev) => ev.stopPropagation()}>{tx('分行')}
                    <input key={`${k}-${o}-${text}-${l.brk}`} defaultValue={l.brk || text} placeholder={text}
                      title={tx('在要换行的地方打一个 /，比如「周朝/八百年」；只改分行，字要在「标题字」里改')}
                      onBlur={(ev) => {
                        const v = ev.target.value.trim();
                        if (v.replace(/\//g, '') !== text) return (toast(tx('分行只能加 /，字要在「标题字」里改')), (ev.target.value = l.brk || text));
                        if (v !== (l.brk || text)) setObj(o, {brk: v.includes('/') ? v : ''});
                      }} onKeyDown={(ev) => ev.key === 'Enter' && (ev.target as HTMLInputElement).blur()} />
                  </label>
                )}
              </div>
            );
          })}
          <div className="cv-row">
            {same.map((x) => <button key={x} className="btn secondary small" onClick={() => copyFrom(x)}>{tx('复制{0}的排版', tx(c.kinds[x].name))}</button>)}
            <button className="btn secondary small" onClick={resetAll}>{tx('全部放回默认')}</button>
          </div>
          <div className="cv-sec">{tx('检查')}</div>
          {issues.length ? issues.map((i, n) => (
            <div key={n} className={`cv-issue ${i.level}`} onClick={() => i.obj && setSel(i.obj)}>
              <i className={`codicon codicon-${i.level === 'err' ? 'error' : 'warning'}`} /> {tx(i.text)}</div>
          )) : <div className="cv-issue ok"><i className="codicon codicon-pass" /> {kind.crop ? tx('都在安全框里，字号统一') : tx('都在画面里，字号统一')}</div>}
          <div className="cv-legend dim">
            <div><span className="sw frame" /> {tx('外边框：成图的范围（框外变暗，导出时不要）')}</div>
            {kind.crop && <div><span className="sw safe" /> {tx('安全框：平台裁成 {0} 后剩下的部分，内容和字都要在里面', kind.crop.join(':'))}</div>}
          </div>
          <button className="btn cv-export" disabled={busy} onClick={exportJpg}>
            <i className={`codicon codicon-${busy ? 'loading codicon-modifier-spin' : 'export'}`} />{tx('导出 JPG，存为{0}封面', tx(kind.name))}{segs.length ? tx('（连 {0} 张分段封面）', segs.length) : ''}</button>
          {c.images[k] && <div className="dim cv-now">{tx('现在的：{0}×{1}，{2} KB', c.images[k]!.size?.[0] ?? '?', c.images[k]!.size?.[1] ?? '?', c.images[k]!.kb)}</div>}
        </div>
      </div>
    </div>
  );
}

/** The canvas with the cover and a margin around it (dimmed: outside the picture), plus a handle box per object. */
function Stage({scene, bx, issues, sel, setSel, setObj, drag}: {scene: Scene; bx: Partial<Record<Obj, Box>>; issues: Issue[]; sel: Obj | null;
  setSel: (o: Obj | null) => void; setObj: (o: Obj, v: Partial<L>, done?: boolean) => void; drag: React.MutableRefObject<boolean>}) {
  const wrap = useRef<HTMLDivElement>(null), cv = useRef<HTMLCanvasElement>(null), stage = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<[number, number]>([800, 600]);
  const [guides, setGuides] = useState<{x?: number; y?: number}>({});   // the snap lines shown while dragging
  const [W, H] = scene.kind.size, M = Math.round(Math.max(W, H) * 0.1), TW = W + 2 * M, TH = H + 2 * M;
  const k = Math.max(0.05, Math.min(box[0] / TW, box[1] / TH));
  useLayoutEffect(() => {
    const el = wrap.current!;
    const ro = new ResizeObserver(() => setBox([el.clientWidth, el.clientHeight]));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const bad = new Set(issues.filter((i) => i.level === 'err' && i.obj).map((i) => i.obj));
  useEffect(() => {
    const c = cv.current!, dpr = window.devicePixelRatio || 1;
    c.width = Math.round(TW * k * dpr);
    c.height = Math.round(TH * k * dpr);
    const ctx = c.getContext('2d')!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.setTransform(k * dpr, 0, 0, k * dpr, M * k * dpr, M * k * dpr);
    drawScene(ctx, scene);
    if (scene.ghost && scene.lay.no?.size) {   // (the editor only: drawScene, which also makes the JPG, never draws it)
      const l = scene.lay.no;
      ctx.save();
      ctx.globalAlpha = 0.45;
      drawSeal(ctx, l.x, l.y, l.size!, scene.ghost);
      ctx.restore();
    }
    ctx.setTransform(k * dpr, 0, 0, k * dpr, 0, 0);
    ctx.fillStyle = 'rgba(12,12,16,.66)';   // outside the picture
    ctx.beginPath();
    ctx.rect(0, 0, TW, TH);
    ctx.rect(M, M, W, H);
    ctx.fill('evenodd');
    ctx.lineWidth = 2 / k;
    ctx.strokeStyle = '#2ec4ff';
    ctx.strokeRect(M, M, W, H);
    const safe = safeRect(scene.kind);
    if (safe) {
      ctx.setLineDash([14 / k, 9 / k]);
      ctx.strokeStyle = '#ffd400';
      ctx.strokeRect(M + safe.x, M + safe.y, safe.w, safe.h);
      ctx.setLineDash([]);
    }
  });
  const nudge = (ev: React.KeyboardEvent) => {
    if (!sel || !scene.lay[sel]) return;
    const d = ev.shiftKey ? 10 : 1, dx = ev.key === 'ArrowLeft' ? -d : ev.key === 'ArrowRight' ? d : 0, dy = ev.key === 'ArrowUp' ? -d : ev.key === 'ArrowDown' ? d : 0;
    if (!dx && !dy) return;
    ev.preventDefault();
    const l = scene.lay[sel]!;
    setObj(sel, {x: Math.round(l.x + dx), y: Math.round(l.y + dy)});
  };
  // drag (move) or the corner handle (resize: pictures keep their shape; a text only when unlocked)
  const start = (o: Obj, mode: 'move' | 'size') => (ev: React.PointerEvent) => {
    ev.stopPropagation();
    ev.preventDefault();
    setSel(o);
    stage.current?.focus();
    const l0 = {...scene.lay[o]!}, b0 = bx[o]!, x0 = ev.clientX, y0 = ev.clientY, el = ev.currentTarget as HTMLElement;
    try {
      el.setPointerCapture(ev.pointerId);
    } catch {
      /* no live pointer (a synthetic event) */
    }
    drag.current = true;
    let last: Partial<L> = {};
    // snapping: this object's centre to the picture's centre lines (= the safe frame's) and to the other objects' centres;
    // its left edge to theirs (横版 titles are left-aligned). Within 8 screen pixels; Alt held = no snapping.
    const me0 = visBox(o, b0, scene.fgInk)!, thr = 8 / k;
    const others = OBJS.filter((x) => x !== o && x !== 'bg').map((x) => visBox(x, bx[x], scene.fgInk)).filter((b): b is Box => !!b);
    const move = (e2: PointerEvent) => {
      const dx = (e2.clientX - x0) / k, dy = (e2.clientY - y0) / k;
      if (mode === 'move') {
        let sx = dx, sy = dy, gx: number | undefined, gy: number | undefined;
        if (!e2.altKey) {
          const cx = me0.x + me0.w / 2 + dx, cy = me0.y + me0.h / 2 + dy, lx = me0.x + dx;
          let best = thr;
          const tryX = (at: number, to: number) => { if (Math.abs(to - at) < best) (best = Math.abs(to - at)), (sx = dx + to - at), (gx = to); };
          tryX(cx, W / 2);
          for (const b of others) (tryX(cx, b.x + b.w / 2), tryX(lx, b.x));
          best = thr;
          const tryY = (at: number, to: number) => { if (Math.abs(to - at) < best) (best = Math.abs(to - at)), (sy = dy + to - at), (gy = to); };
          tryY(cy, H / 2);
          for (const b of others) tryY(cy, b.y + b.h / 2);
        }
        setGuides({x: gx, y: gy});
        last = {x: Math.round(l0.x + sx), y: Math.round(l0.y + sy)};
      } else {
        const f = Math.max(0.05, ((b0.w + dx) / b0.w + (b0.h + dy) / b0.h) / 2);
        last = o === 'bg' || o === 'fg' ? {w: Math.round(l0.w! * f)} : {size: Math.max(8, Math.round(l0.size! * f))};
      }
      setObj(o, last, false);
    };
    const up = () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      drag.current = false;
      setGuides({});
      if (Object.keys(last).length) setObj(o, last, true);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  };
  return (
    <div className={`cv-stage-wrap ${W >= H ? 'hz' : 'vt'}`} ref={wrap}>
      <div className="cv-stage" ref={stage} style={{width: TW * k, height: TH * k}} tabIndex={0} onKeyDown={nudge} onPointerDown={() => setSel(null)}>
        <canvas ref={cv} style={{width: TW * k, height: TH * k}} />
        {OBJS.map((o) => {
          const b = bx[o];
          if (!b) return null;
          const l = scene.lay[o]!, sizable = o === 'bg' || o === 'fg' || o === 'no' || l.lock === false;
          return (
            <div key={o} className={`cv-box o-${o} ${sel === o ? 'on' : ''} ${bad.has(o) ? 'bad' : ''} ${o === 'no' && scene.ghost ? 'ghost' : ''}`}
              title={o === 'no' && scene.ghost ? tx('分段封面的段号：大集不加，抖音每段的封面印在这里；拖它就是调分段封面') : tx(ONAME[o])}
              style={{left: (M + b.x) * k, top: (M + b.y) * k, width: b.w * k, height: b.h * k}} onPointerDown={start(o, 'move')}>
              {(sel === o || (o === 'no' && scene.ghost)) && <span className="cv-tag">{o === 'no' && scene.ghost ? tx('分段封面的段号') : tx(ONAME[o])}{(o === 'title' || o === 'sub') && l.lock !== false ? ' 🔒' : ''}</span>}
              {sel === o && sizable && <span className="cv-handle" onPointerDown={start(o, 'size')} />}
            </div>
          );
        })}
        {guides.x !== undefined && <div className="cv-guide v" style={{left: (M + guides.x) * k, top: 0, height: TH * k}} />}
        {guides.y !== undefined && <div className="cv-guide h" style={{top: (M + guides.y) * k, left: 0, width: TW * k}} />}
      </div>
    </div>
  );
}
