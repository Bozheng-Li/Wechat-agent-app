import { useEffect, useState, useSyncExternalStore } from 'react';
import { busyStore } from '../busy.mjs';

// Two shapes of feedback: a thin luminous window-level bar while any request is in flight,
// and an in-page placeholder for a region that has nothing to show yet.
const css = `
.wa-topbar{position:fixed;left:0;right:0;top:0;height:2.5px;z-index:60;opacity:0;transition:opacity .24s ease;pointer-events:none;overflow:hidden}
.wa-topbar[data-active="true"]{opacity:1}
.wa-topbar-fill{height:100%;width:36%;border-radius:0 99px 99px 0;background:linear-gradient(90deg,transparent,light-dark(#34cf8a,#64daa5),light-dark(#0f7b55,#46cb90));box-shadow:0 0 10px light-dark(rgba(15,123,85,.45),rgba(70,203,144,.5));animation:wa-topbar-slide 1.15s cubic-bezier(.4,0,.2,1) infinite}
@keyframes wa-topbar-slide{0%{transform:translateX(-105%)}100%{transform:translateX(315%)}}
.wa-loading{display:flex;flex-direction:column;gap:10px;padding:10px 0}
.wa-loading-head{display:flex;align-items:center;gap:8px;font-size:12.5px;font-weight:500;color:var(--wa-muted,light-dark(#56615b,#9da7a2))}
.wa-loading-spinner{width:13px;height:13px;border-radius:50%;border:1.8px solid var(--wa-border,light-dark(#d5ded9,#2d3431));border-top-color:var(--wa-accent,light-dark(#0f7b55,#46cb90));animation:wa-spin .78s linear infinite}
.wa-loading-track{height:3px;border-radius:999px;background:var(--wa-border-soft,light-dark(#e5ebe7,#232927));overflow:hidden}
.wa-loading-fill{height:100%;width:38%;border-radius:999px;background:linear-gradient(90deg,#38d38e,var(--wa-accent,#0f7b55));animation:wa-loading-slide 1.3s cubic-bezier(.4,0,.2,1) infinite}
.wa-loading-skeleton{display:flex;flex-direction:column;gap:9px;margin-top:3px}
.wa-loading-skeleton i{display:block;height:11px;border-radius:6px;background:linear-gradient(90deg,var(--wa-subtle,light-dark(#eef3f0,#1d2220)) 25%,var(--wa-hover,light-dark(#e3ebe6,#262d2a)) 42%,var(--wa-subtle,light-dark(#eef3f0,#1d2220)) 65%);background-size:320% 100%;animation:wa-shimmer 1.55s ease infinite}
.wa-loading-skeleton i:nth-child(2){width:86%;animation-delay:.08s}
.wa-loading-skeleton i:nth-child(3){width:62%;animation-delay:.16s}
@keyframes wa-spin{to{transform:rotate(360deg)}}
@keyframes wa-loading-slide{0%{transform:translateX(-110%)}100%{transform:translateX(265%)}}
@keyframes wa-shimmer{0%{background-position:115% 0}100%{background-position:-115% 0}}
@media (prefers-reduced-motion:reduce){.wa-topbar-fill,.wa-loading-fill,.wa-loading-skeleton i,.wa-loading-spinner{animation:none}}
`;

/** True once `active` has lasted `delay`, so a 20 ms request never flashes a bar. */
function useSettled(active, delay = 180) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!active) { setShown(false); return undefined; }
    const timer = setTimeout(() => setShown(true), delay);
    return () => clearTimeout(timer);
  }, [active, delay]);
  return shown;
}

export function TopProgress() {
  const active = useSyncExternalStore(busyStore.subscribe, busyStore.getSnapshot, busyStore.getSnapshot);
  const shown = useSettled(active > 0);
  return <div className="wa-topbar" data-active={shown ? 'true' : 'false'} role="progressbar" aria-label="正在加载数据">
    <style>{css}</style>
    <div className="wa-topbar-fill" />
  </div>;
}

/** In-page placeholder: a labelled bar plus skeleton lines, for regions still loading. */
export function LoadingBar({ label = '正在加载…', rows = 3 }) {
  return <div className="wa-loading" role="status" aria-live="polite">
    <style>{css}</style>
    <div className="wa-loading-head"><span className="wa-loading-spinner" aria-hidden="true" /><span>{label}</span></div>
    <div className="wa-loading-track"><div className="wa-loading-fill" /></div>
    {rows > 0 && <div className="wa-loading-skeleton" aria-hidden="true">{Array.from({ length: rows }, (_, index) => <i key={index} />)}</div>}
  </div>;
}
