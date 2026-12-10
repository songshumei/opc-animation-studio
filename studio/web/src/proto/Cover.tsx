// 封面设置 of an episode: 横屏 16:9 and 竖屏 9:16 pictures (uploaded: made outside with the prompts below, or anywhere),
// the title text to put on them, and the image prompts. Stored in episodes/<e>/cover.toml and episodes/<e>/cover/{h,v}.<ext>.
import React, {useEffect, useRef, useState} from 'react';
import {api, store} from '../api';
import {confirmBox, copyText, errToast, toast, useStore} from '../ui';
import {EText, pushUndo} from './edit';
import {tx} from '../i18n';

type Img = {url: string; file: string; size: [number, number] | null; kb: number; warn: string | null} | null;
type Cover = {fields: Record<string, string>; images: Record<'h' | 'v', Img>; kinds: Record<'h' | 'v', {name: string; ratio: string; size: [number, number]}>};

const base = (p: string, e: string) => `/api/episodes/${encodeURIComponent(p)}/${encodeURIComponent(e)}/cover`;

export function CoverSettings({p, e}: {p: string; e: string}) {
  const s = useStore();
  const [c, setC] = useState<Cover | null>(null);
  const load = () => api.get(base(p, e)).then(setC).catch(errToast);
  useEffect(() => void load(), [p, e, s.fsTick]);
  if (!c) return <div className="pw-settings dim">{tx('正在读取封面…')}</div>;
  const save = (k: string, v: string) => api.patch(base(p, e), {fields: {[k]: v}}).then((r: any) => (pushUndo(r.undo, r.label), load())).catch(errToast);
  const copy = (t: string) => copyText(t);
  const F = c.fields;
  const askAI = async () => {
    const has = !!(F.prompt_h || F.prompt_v);
    if (has && !(await confirmBox(tx('让 AI 写封面提示词'), tx('这一集已经有提示词了。AI 会写一版新的，把现在的替换掉（可以 Ctrl+Z 撤销，或在「版本」里找回）。'), tx('写新的')))) return;
    const text = tx('给 {0} 写封面：先通读这一集的剧本，抓住全集最有冲突、最能概括主题的一个画面。', e) +
      tx('写进 episodes/{0}/cover.toml：title 主标题、subtitle 副标题（一句话钩子，15 字以内）、badge 角标、', e) +
      tx('prompt_h 横屏 16:9 出图提示词、prompt_v 竖屏 9:16 出图提示词、negative 负面提示词。') +
      tx('要求：画风和这一集的镜头一致；提示词里写清人物、动作、表情、背景、构图，并给标题留出干净的空白（竖屏底部 12% 也空着，避开平台按钮）；') +
      tx('画面里不要出现任何文字（标题字后期加）；中文写，另在 notes 里附一版英文。只写提示词，不要调用出图接口。');
    try {
      await api.post('/api/chat', {text, context: {project: p, episode: e}});
      toast(tx('已发到 AI 对话，写好会自动填进这里'));
    } catch (err) {
      errToast(err);
    }
  };
  return (
    <div className="pw-settings pw-cover" onClick={(ev) => ev.stopPropagation()}>
      <div className="pw-set-sec">{tx('封面图')} <span className="dim">{tx('拿下面的提示词去外面出图，再传上来；点框或把图片拖进框里都行（PNG / JPG / WebP，20 MB 以内）')}</span></div>
      <div className="pw-cover-pics">
        {(['h', 'v'] as const).map((k) => <Pic key={k} p={p} e={e} k={k} img={c.images[k]} kind={c.kinds[k]} title={F.title} subtitle={F.subtitle} badge={F.badge} reload={load} />)}
      </div>

      <div className="pw-set-sec">{tx('标题字')} <span className="dim">{tx('后期加在图上（AI 写中文字常出错，所以出图时不让它写字）；这里记下来，方便统一')}</span></div>
      <Row label={tx('主标题')}><EText value={F.title} placeholder={tx('例：周朝八百年')} onSave={(v) => save('title', v)} /></Row>
      <Row label={tx('副标题')}><EText value={F.subtitle} placeholder={tx('例：靠亲戚坐稳天下，又被亲戚掀翻')} onSave={(v) => save('subtitle', v)} /></Row>
      <Row label={tx('角标')}><EText value={F.badge} placeholder={tx('例：前 1046 — 前 256')} onSave={(v) => save('badge', v)} /></Row>

      <div className="pw-set-sec">{tx('出图提示词')} <span className="dim">{tx('复制出去用；点文字可以改')}</span>
        <button className="btn secondary small" style={{marginLeft: 10}} onClick={askAI} title={tx('发到 AI 对话：通读这一集，写标题字和横竖屏提示词，填进这里（不调用出图接口，不花钱）')}>
          <i className="codicon codicon-sparkle" />{tx('让 AI 写提示词')}</button>
      </div>
      {([['prompt_h', tx('横屏 16:9')], ['prompt_v', tx('竖屏 9:16')], ['negative', tx('负面提示词')]] as const).map(([k, l]) => (
        <Row key={k} label={l}>
          <div className="pw-cover-prompt">
            <EText value={F[k]} multiline placeholder={tx('还没写')} onSave={(v) => save(k, v)} />
            {F[k] && <button className="btn secondary small" onClick={() => copy(F[k])}><i className="codicon codicon-copy" />{tx('复制')}</button>}
          </div>
        </Row>
      ))}
      <Row label={tx('备注')}><EText value={F.notes} multiline placeholder={tx('例：用的哪个出图工具、种子、要改的地方')} onSave={(v) => save('notes', v)} /></Row>
    </div>
  );
}

const Row = ({label, children}: {label: string; children: React.ReactNode}) => (
  <div className="pw-set-row"><span className="pw-fk">{label}</span><div className="pw-set-v">{children}</div></div>
);

function Pic({p, e, k, img, kind, title, subtitle, badge, reload}: {p: string; e: string; k: 'h' | 'v'; img: Img; kind: Cover['kinds']['h'];
  title: string; subtitle: string; badge: string; reload: () => void}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const [text, setText] = useState(false);   // show the title text over the picture (a mock-up, not burnt into the file)
  const send = async (f: File | undefined) => {
    if (!f) return;
    if (!/^image\/(png|jpeg|webp)$/.test(f.type)) return toast(tx('只收 PNG、JPG、WebP 图片'));
    if (img && !(await confirmBox(tx('换{0}封面', kind.name), tx('用「{0}」替换现在的{1}封面？\n旧图在「版本」里还能找回（提交过的话）。', f.name, kind.name), tx('替换')))) return;
    setBusy(true);
    try {
      const r = await fetch(`${base(p, e)}/${k}`, {method: 'POST', headers: {'Content-Type': f.type, 'X-Studio-Via': 'web'}, body: f});
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.detail || d.error || `HTTP ${r.status}`);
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
    <div className={`pw-cover-pic k-${k}`}>
      <div className="pw-cover-head"><b>{kind.name} {kind.ratio}</b><span className="dim">{tx('建议')} {kind.size[0]}×{kind.size[1]}</span></div>
      <div className={`pw-cover-frame ${over ? 'over' : ''}`} style={{aspectRatio: `${kind.size[0]} / ${kind.size[1]}`}}
        onClick={() => !busy && input.current?.click()} title={img ? tx('点击或拖入图片：换一张') : tx('点击或拖入图片上传')}
        onDragOver={(ev) => (ev.preventDefault(), setOver(true))} onDragLeave={() => setOver(false)}
        onDrop={(ev) => (ev.preventDefault(), setOver(false), send(ev.dataTransfer.files[0]))}>
        {img ? <img src={img.url} /> : <div className="pw-cover-empty"><i className="codicon codicon-cloud-upload" /><div>{tx('点击或拖入图片上传')}</div></div>}
        {img && text && (title || subtitle || badge) && (
          <div className="pw-cover-text">
            {badge && <span className="b">{badge}</span>}
            {title && <div className="t">{title}</div>}
            {subtitle && <div className="s">{subtitle}</div>}
          </div>
        )}
        {busy && <div className="pw-cover-busy"><i className="codicon codicon-loading codicon-modifier-spin" /> {tx('上传中…')}</div>}
      </div>
      <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(ev) => (send(ev.target.files?.[0]), (ev.target.value = ''))} />
      {img && (
        <div className="pw-cover-meta">
          <span className="dim">{img.size ? `${img.size[0]}×${img.size[1]}` : ''} · {img.kb} KB</span>
          {img.warn && <span className="warn" title={img.warn}><i className="codicon codicon-warning" /> {img.warn}</span>}
          <span className="spacer" />
          <label className="check" title={tx('把上面写的标题字叠在图上看效果（只是预览，不会写进图片文件）')}><input type="checkbox" checked={text} onChange={() => setText(!text)} />{tx('叠标题看看')}</label>
          <a className="btn secondary small" href={`${base(p, e)}/${k}?download=1`}><i className="codicon codicon-cloud-download" />{tx('下载')}</a>
          <button className="btn secondary small" onClick={del}><i className="codicon codicon-trash" />{tx('删除')}</button>
        </div>
      )}
    </div>
  );
}
