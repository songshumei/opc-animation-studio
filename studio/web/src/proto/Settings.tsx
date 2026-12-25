// 系列设置 inside the workbench: every field saves as soon as it changes (and can be undone like any other edit).
import React, {useEffect, useState} from 'react';
import {api} from '../api';
import {errToast} from '../ui';
import {EText, pushUndo, reloadNow, saveProject} from './edit';
import {Series} from './model';
import {tx} from '../i18n';


// one shared player for the 试听 buttons
let audio: HTMLAudioElement | null = null;
export function Listen({src, label = tx('试听')}: {src: () => Promise<string> | string; label?: string}) {
  const [state, setState] = useState<'idle' | 'loading' | 'playing'>('idle');
  useEffect(() => () => void (audio && state === 'playing' && audio.pause()), []);
  const click = async () => {
    if (state === 'playing') return void (audio?.pause(), setState('idle'));
    audio?.pause();
    setState('loading');
    try {
      const url = await src();
      audio = new Audio(url);
      audio.onended = audio.onpause = () => setState('idle');
      await audio.play();
      setState('playing');
    } catch (e) {
      setState('idle');
      errToast(e);
    }
  };
  return (
    <button type="button" className="btn secondary small" onClick={click} title={state === 'playing' ? tx('停止') : label}>
      <i className={`codicon ${state === 'playing' ? 'codicon-debug-stop' : state === 'loading' ? 'codicon-loading codicon-modifier-spin' : 'codicon-play'}`} />
      {state === 'playing' ? tx('停止') : label}
    </button>
  );
}

const Row = ({label, hint, children}: {label: string; hint?: string; children: React.ReactNode}) => (
  <div className="pw-set-row">
    <span className="pw-fk">{label}{hint && <span className="pw-set-hint">{hint}</span>}</span>
    <div className="pw-set-v">{children}</div>
  </div>
);

/** Episodes that set this themselves: the project setting above does not reach them. One click makes them follow it. */
function OwnSettings({S, keys}: {S: Series; keys: string[]}) {
  const show = (k: string, v: any) => k === 'bgm' ? (v ? String(v).replace(/^bgm\//, '') : tx('不要配乐')) : k === 'bgm_volume' ? `${Math.round(Number(v) * 100)}%` : String(v);
  const name: Record<string, string> = {voice: tx('配音'), rate: tx('语速'), bgm: tx('背景音乐'), bgm_volume: tx('音量')};
  const rows = Object.entries(S.ownSettings ?? {}).map(([e, o]) => [e, keys.filter((k) => k in o).map((k) => [k, o[k]])] as const).filter(([, ks]) => ks.length);
  const follow = async (e: string, ks: string[]) => {
    try {
      const r = await api.post(`/api/episodes/${S.id}/${e}/follow-defaults`, {keys: ks});
      pushUndo(r.undo, r.label);
    } catch (err) {
      errToast(err);
    }
    reloadNow();
  };
  return <>{rows.map(([e, ks]) => (
    <div key={e} className="pw-set-own">
      <i className="codicon codicon-warning" /> {tx('{0} 单独设置了', e)}{ks.map(([k, v]) => `${name[k]}「${show(k, v)}」`).join('、')}{tx('，上面的设置对它不起作用')}
      <button className="btn secondary" onClick={() => follow(e, ks.map(([k]) => k))}>{tx('改成跟随项目设置')}</button>
    </div>))}</>;
}

export function SeriesSettings({S}: {S: Series}) {
  const c = S.config, g = c.generate ?? {}, d = c.defaults ?? {}, o = S.options;
  const save = (k: string, v: any) => saveProject(S.id, null, {[k]: v}, tx('系列设置'));
  const Level = ({k, v}: {k: string; v: string}) => (
    <span className="seg-btns">{o.levels.map((l) => <button key={l} className={v === l ? 'on' : ''} onClick={() => v !== l && save(k, l)}>{tx(l)}</button>)}</span>
  );
  const gates: string[] = g.gates ?? [];
  return (
    <div className="pw-settings" onClick={(e) => e.stopPropagation()}>
      <div className="pw-set-sec">{tx('基本信息')}</div>
      <Row label={tx('题材')} hint={tx('决定每句多哪几栏、写稿和分镜读哪些参考、开哪些检查（library/genres）。可以勾几个叠加，先勾的优先')}>
        <span className="checks">
          {(o.genres ?? []).map(([k, l]) => {
            const cur: string[] = typeof c.genre === 'string' ? [c.genre] : (c.genre ?? ['history']);
            const on = cur.includes(k);
            return <label key={k} className="check"><input type="checkbox" checked={on} disabled={on && cur.length === 1}
              onChange={() => save('genre', on ? cur.filter((x) => x !== k) : [...cur, k])} />{tx(l)}{on && cur.length > 1 && <span className="dim"> {cur.indexOf(k) + 1}</span>}</label>;
          })}
        </span>
      </Row>
      <Row label={tx('目标观众')}><EText value={c.audience ?? ''} onSave={(v) => save('audience', v)} /></Row>
      <Row label={tx('主语言')} hint={tx('AI 用它写旁白、配音、出画面上的字')}>
        <select className="text" value={c.lang} onChange={(e) => save('lang', e.target.value)}>{o.langs.map(([k, l]) => <option key={k} value={k}>{tx(l)}</option>)}</select>
        <span className="pw-fk" style={{margin: '0 8px 0 16px'}}>{tx('其他语言版本')}</span>
        <span className="checks">
          {o.langs.filter(([k]) => k !== c.lang).map(([k, l]) => {
            const on = (c.langs ?? []).includes(k);
            return <label key={k} className="check" title={tx('每句用译文单独配音、按译文时长重排、画面文字按对照表替换，导出成单独的一版（每集那一行的「导出英文版」按钮）')}>
              <input type="checkbox" checked={on} onChange={() => save('langs', on ? c.langs.filter((x: string) => x !== k) : [...(c.langs ?? []), k])} />{tx(l)}</label>;
          })}
        </span>
        <span className="dim" style={{marginLeft: 16}}>{tx('编号')} {S.id}{tx('（文件夹名，不改）')}</span>
      </Row>
      <Row label={tx('计划集数')}>
        <EText value={String(c.episodes ?? '')} onSave={(v) => save('episodes', v)} render={(v) => tx('{0} 集', v)} />
        <span className="pw-fk" style={{marginLeft: 16}}>{tx('每集目标时长')}</span>
        <EText value={String(c.minutes ?? '')} onSave={(v) => save('minutes', v)} render={(v) => tx('{0} 分钟', v)} />
      </Row>

      <div className="pw-set-sec">{tx('给 AI 的写作要求')} <span className="dim">{tx('只给 AI 看：每次让 AI 写规划、旁白、分镜时都附在要求里。改了只影响以后生成的内容，不改已经写好的，也不影响渲染')}</span></div>
      <Row label={tx('口吻')}><EText value={g.tone ?? ''} onSave={(v) => save('generate.tone', v)} /></Row>
      <Row label={tx('幽默程度')}><Level k="generate.humor" v={g.humor} /><span className="pw-fk" style={{margin: '0 8px 0 16px'}}>{tx('网络梗密度')}</span><Level k="generate.memes" v={g.memes} /></Row>
      <Row label={tx('开头钩子')} hint={tx('工作台会检查每一集：第一场是不是「钩子」、时限内有没有抛出问题')}>
        <EText className="pw-num" value={String(g.hook_secs ?? '')} onSave={(v) => save('generate.hook_secs', v)} render={(v) => tx('{0} 秒内', v)} />
        <span className="pw-fk" style={{margin: '0 8px 0 16px'}}>{tx('类型')}</span>
        <span className="checks">
          {o.hook_kinds.map((k) => {
            const cur: string[] = g.hook_kinds ?? [];
            const on = cur.includes(k);
            return <label key={k} className="check"><input type="checkbox" checked={on} onChange={() => save('generate.hook_kinds', on ? cur.filter((x) => x !== k) : [...cur, k])} />{tx(k)}</label>;
          })}
        </span>
      </Row>
      <Row label={tx('钩子补充说明')} hint={tx('给 AI 看的文字')}><EText value={g.hook ?? ''} multiline placeholder={tx('例：开头先给结果，再倒回去讲')} onSave={(v) => save('generate.hook', v)} /></Row>
      <Row label={tx('其他要求')} hint={tx('禁忌、口吻、必须出现的内容')}><EText value={(g.notes ?? '').trim()} multiline onSave={(v) => save('generate.notes', v)} /></Row>
      <Row label={tx('人工把关')} hint={tx('AI 自动往下写时，做完勾选的这一步就停下，等你在工作台里看过、点确认再继续')}>
        <span className="checks">
          {o.gates.map(([k, label]) => (
            <label key={k} className="check">
              <input type="checkbox" checked={gates.includes(k)} onChange={() => save('generate.gates', gates.includes(k) ? gates.filter((x) => x !== k) : [...gates, k])} />{tx(label)}
            </label>
          ))}
        </span>
      </Row>

      <div className="pw-set-sec">{tx('配音与画面的默认值')} <span className="dim">{tx('剧集自己没设置时用这里的；改配音、语速会让各集重新配音')}</span></div>
      <Row label={tx('配音')}>
        <select className="text" value={d.voice} onChange={(e) => save('defaults.voice', e.target.value)}>
          {o.voices.filter(([id]) => id.split('-')[0] === (c.lang || 'zh')).map(([id, label]) => <option key={id} value={id}>{tx(label)}</option>)}
          {!o.voices.find(([id]) => id === d.voice) && <option value={d.voice}>{d.voice}</option>}
        </select>
        <span className="pw-fk" style={{margin: '0 6px 0 12px'}}>{tx('语速')}</span>
        <select className="text" value={d.rate} onChange={(e) => save('defaults.rate', e.target.value)}>
          {['-10%', '-5%', '+0%', '+5%', '+10%', '+15%', '+20%'].map((r) => <option key={r} value={r}>{r === '+0%' ? tx('正常') : r}</option>)}
        </select>
        <Listen key={`${d.voice}${d.rate}`} src={() => api.get(`/api/voice-sample?voice=${encodeURIComponent(d.voice)}&rate=${encodeURIComponent(d.rate)}`).then((r: any) => r.url)} />
        <OwnSettings S={S} keys={['voice', 'rate']} />
      </Row>
      {(c.langs ?? []).includes('en') && c.lang !== 'en' && (() => {
        const ve = d.voice_en || 'en-US-AndrewMultilingualNeural', re = d.rate_en || '+0%';
        return (
          <Row label={tx('英文版配音')} hint={tx('「导出英文版」用的旁白声音；角色台词用 Brian，观众用 Ava')}>
            <select className="text" value={ve} onChange={(e) => save('defaults.voice_en', e.target.value)}>
              {o.voices.filter(([id]) => id.startsWith('en-')).map(([id, label]) => <option key={id} value={id}>{tx(label)}</option>)}
            </select>
            <span className="pw-fk" style={{margin: '0 6px 0 12px'}}>{tx('语速')}</span>
            <select className="text" value={re} onChange={(e) => save('defaults.rate_en', e.target.value)}>
              {['-10%', '-5%', '+0%', '+5%', '+10%', '+15%', '+20%'].map((r) => <option key={r} value={r}>{r === '+0%' ? tx('正常') : r}</option>)}
            </select>
            <Listen key={`${ve}${re}`} src={() => api.get(`/api/voice-sample?voice=${encodeURIComponent(ve)}&rate=${encodeURIComponent(re)}`).then((r: any) => r.url)} />
          </Row>);
      })()}
      <Row label={tx('字幕')} hint={tx('整个系列的字幕字体和字号；也可以点时间轴上「旁白」两个字来改')}>
        <SubtitleLook font={d.sub_font ?? 'sans'} size={d.sub_size ?? 44} save={save} />
      </Row>
      <Row label={tx('隐藏水印')} hint={tx('申明版权：这行字会淡淡地藏在每个镜头里（位置随机、每 4 秒换一处），肉眼几乎看不见，把画面对比度拉高就能看出来。改了要重新渲染所有镜头')}>
        <input className="text" style={{width: 260}} defaultValue={d.watermark ?? ''} key={`wm${d.watermark ?? ''}`} placeholder={tx('例：©周朝八百年 · 某某出品')}
          onBlur={(e) => e.target.value.trim() !== (d.watermark ?? '') && save('defaults.watermark', e.target.value.trim())}
          onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
        <span className="pw-fk" style={{margin: '0 6px 0 12px'}}>{tx('强度')}</span>
        <select className="text" value={String(d.watermark_alpha ?? 0.03)} onChange={(e) => save('defaults.watermark_alpha', Number(e.target.value))}>
          {[[0.02, '很淡'], [0.03, '淡（推荐）'], [0.05, '稍明显']].map(([v, l]) => <option key={v} value={String(v)}>{tx(l as string)}</option>)}
        </select>
      </Row>
      <Row label={tx('进度条')} hint={tx('视频底部一条细进度条：大段之间用竖线分开，段名写在中间，随播放从左往右推进。预览马上生效；导出整集的带字幕版时叠加上去（无字幕版不加），导出要把画面重新压缩一遍，会慢一些（26 分钟一集在服务器上约多 20 分钟）。分段导出不加')}>
        <label style={{display: 'inline-flex', alignItems: 'center', gap: 6}}><input type="checkbox" checked={!!d.progress_bar} onChange={(e) => save('defaults.progress_bar', e.target.checked)} />{tx('显示进度条')}</label>
      </Row>
      <Row label={tx('统一画风')} hint={tx('资产库里的画风：角色、场景、道具和镜头画面都用它，所以前后一致')}>
        <ArtStyle value={d.art_style ?? ''} onSave={(v) => save('defaults.art_style', v)} />
      </Row>
    </div>
  );
}

export const SUB_FONT_NAMES: [string, string][] = [['sans', '黑体'], ['serif', '宋体'], ['kai', '楷体']];

/** 字幕字体、字号 (project [defaults] sub_font / sub_size): shared by 系列设置 and the timeline's 旁白 properties. */
export function SubtitleLook({font, size, save}: {font: string; size: number; save: (k: string, v: any) => any}) {
  return <>
    <span className="pw-fk" style={{margin: '0 6px 0 0'}}>{tx('字体')}</span>
    <select className="text" value={font} onChange={(e) => save('defaults.sub_font', e.target.value)}>
      {SUB_FONT_NAMES.map(([k, l]) => <option key={k} value={k}>{tx(l)}</option>)}
    </select>
    <span className="pw-fk" style={{margin: '0 6px 0 12px'}}>{tx('字号')}</span>
    <input className="text tl-num" type="number" min={24} max={96} step={2} defaultValue={size} key={`sz${size}`}
      onBlur={(e) => Number(e.target.value) !== size && save('defaults.sub_size', Number(e.target.value))}
      onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
    <span className="dim" style={{marginLeft: 6}}>{tx('默认 44（竖屏自动放大）')}</span>
  </>;
}

/** The project's art style: one of the asset library's styles (changing it switches every asset image the shots use). */
function ArtStyle({value, onSave}: {value: string; onSave: (v: string) => void}) {
  const [styles, setStyles] = useState<Record<string, {name: string; scene: string}>>({});
  useEffect(() => void api.get('/api/assets').then((r) => setStyles(r.styles)).catch(errToast), []);
  return (
    <div style={{display: 'flex', flexDirection: 'column', gap: 4, flex: 1}}>
      <select className="text" value={value} onChange={(e) => onSave(e.target.value)} style={{maxWidth: 360}}>
        {!value && <option value="">{tx('（没设：只用下面剧本里的画风文字）')}</option>}
        {Object.entries(styles).map(([k, v]) => <option key={k} value={k}>{v.name}{tx('（')}{k}{tx('）')}</option>)}
      </select>
      {value && styles[value] && <div className="dim" style={{fontSize: 12, whiteSpace: 'pre-wrap'}}>{styles[value].scene.trim()}</div>}
      <div className="dim" style={{fontSize: 11.5}}>{tx('换画风后，资产库里在新画风下还没有图的资产会标「缺」，要逐个生成（从旧画风的图改画，保持同一张脸）。')}</div>
    </div>
  );
}
