// The editor (Monaco) and the players (Remotion + three.js) are big: load them only when a tab needs them,
// so the workbench itself shows up at once.
import React, {Suspense} from 'react';
import {tx} from './i18n';
import type {EpStatus} from './api';

// After the web page is rebuilt, a page that was already open asks for old chunk files (Assets-xxxx.js) that are gone:
// the tab then hangs on 「正在加载…」. Reload once to get the new page (guarded so it never loops).
const RK = 'chunk-reload-at';
function reloadOnce() {
  const last = Number(sessionStorage.getItem(RK) || 0);
  if (Date.now() - last > 30000) (sessionStorage.setItem(RK, String(Date.now())), location.reload());
}
if (typeof window !== 'undefined') window.addEventListener('vite:preloadError', (e) => (e.preventDefault(), reloadOnce()));
const retry = <T,>(f: () => Promise<T>): Promise<T> => f().catch((err) => {
  reloadOnce();
  throw err;
});
const wait = (what: string) => <div className="card dim">{tx('正在加载')}{what}…</div>;
const LShot = React.lazy(() => retry(() => import('./player').then((m) => ({default: m.ShotPlayer}))));
const LEp = React.lazy(() => retry(() => import('./player').then((m) => ({default: m.EpisodePlayer}))));
const LCode = React.lazy(() => retry(() => import('./monaco').then((m) => ({default: m.CodeEditor}))));

export const ShotPlayer = (p: React.ComponentProps<typeof LShot>) => <Suspense fallback={wait(tx('播放器'))}><LShot {...p} /></Suspense>;
export const EpisodePlayer = (p: React.ComponentProps<typeof LEp>) => <Suspense fallback={wait(tx('播放器'))}><LEp {...p} /></Suspense>;
export const CodeEditor = (p: React.ComponentProps<typeof LCode>) => <Suspense fallback={wait(tx('编辑器'))}><LCode {...p} /></Suspense>;
const LWb = React.lazy(() => retry(() => import('./proto/Workbench').then((m) => ({default: m.Workbench}))));
const LAssets = React.lazy(() => retry(() => import('./proto/Assets').then((m) => ({default: m.AssetsPanel}))));
export const Workbench = (p: React.ComponentProps<typeof LWb>) => <Suspense fallback={wait(tx('工作台'))}><LWb {...p} /></Suspense>;
export const AssetsPanel = () => <Suspense fallback={wait(tx('资产'))}><LAssets /></Suspense>;
const LAssetTab = React.lazy(() => retry(() => import('./proto/Assets').then((m) => ({default: m.AssetTab}))));
export const AssetTab = (p: React.ComponentProps<typeof LAssetTab>) => <Suspense fallback={wait(tx('资产'))}><LAssetTab {...p} /></Suspense>;
const LWs = React.lazy(() => retry(() => import('./proto/Workshop').then((m) => ({default: m.Workshop}))));
export const Workshop = (p: React.ComponentProps<typeof LWs>) => <Suspense fallback={wait(tx('角色工坊'))}><LWs {...p} /></Suspense>;
const LDiff = React.lazy(() => retry(() => import('./monaco').then((m) => ({default: m.DiffView}))));
export const DiffView = (p: React.ComponentProps<typeof LDiff>) => <Suspense fallback={wait(tx('对比'))}><LDiff {...p} /></Suspense>;

/** Over the preview while the export's sound is being mixed: what plays is close, but not the final sound. */
export const SoundNote: React.FC<{st: EpStatus | null | undefined}> = ({st}) => (st?.preview_audio && !st.preview_audio.url ? (
  <div className="pv-sound-note" title={tx('导出时整体响度拉到 -14 LUFS 并限幅；服务器正在按导出的方式重算这条声音，算好后预览自动换成它')}>
    <i className="codicon codicon-loading codicon-modifier-spin" /> {tx('声音不是最终效果，正在重算')}
  </div>) : null);

