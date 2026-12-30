// 镜头描述: what the user wants to see, in their own words, kept as written; under it the beats the AI made of it (skills/shot-description).
// A click on a beat goes there in the preview. When the description was changed after the beats were made, it says so.
import React, {useEffect, useState} from 'react';
import {api, Board} from '../api';
import {errToast, toast} from '../ui';
import {EText, playhead, saveShots, useUndo} from './edit';
import {tx} from '../i18n';

export function DescPanel({project, episode, shot, no, from, dur, board}: {project: string; episode: string; shot: string; no: string; from: number; dur: number; board: Board}) {
  const [own, setOwn] = useState<{text: string; step: number} | null>(null);   // just saved: shown until the episode has been read again, or it is undone
  const undo = useUndo(project);
  const [sent, setSent] = useState('');
  useEffect(() => setOwn(null), [board.desc, shot]);
  const desc = (own && undo.undo.length >= own.step ? own.text : null) ?? board.desc ?? '', beats = board.beats ?? [];
  const state = !desc.trim() ? '' : !beats.length ? tx('还没拆成动作') : desc.trim() !== (board.made_for ?? '').trim() ? tx('描述改过，动作还没跟上') : '';
  const save = async (v: string) => {
    await saveShots(project, episode, {[shot]: [{op: 'set', path: ['board', 'desc'], value: v.trim() || null}]}, tx('镜头 {0} {1}', no, tx('描述')));
    setOwn({text: v.trim(), step: undo.undo.length});
  };
  const send = async () => {
    try {
      await api.post('/api/chat', {text: tx('按描述做动作，镜头 {0}：{1}', no, desc), context: {project, episode, shot}});
      setSent(desc);
      toast(tx('已发到 AI 对话，做完会在那里回复'));
    } catch (e) { errToast(e); }
  };
  return (
    <div className="pp-card dp">
      <div className="pp-h"><b>{tx('镜头描述')}</b><span className="spacer" />{state && <span className="ct-draft">{state}</span>}</div>
      <EText className="dp-text" value={desc} multiline placeholder={tx('一两句话：谁，因为什么，做了什么，最后怎样')} onSave={save} />
      {state && <button className="pp-chip" disabled={sent === desc} onClick={() => void send()}>{sent === desc ? tx('已交给 AI') : tx('交给 AI 做动作')}</button>}
      {beats.map((b, i) => {
        const at = Number(b.at ?? 0), end = Number(beats[i + 1]?.at ?? dur / 30);
        return <button key={i} className="dp-beat" title={tx('点一下，预览跳到这里')} onClick={() => playhead.seek(from + Math.min(dur - 1, Math.round(at * 30)))}>
          <span className="dim">{at.toFixed(1)}–{end.toFixed(1)}</span><span>{b.see}</span></button>;
      })}
    </div>
  );
}
