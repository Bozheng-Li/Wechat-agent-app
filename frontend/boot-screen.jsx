import React, { useEffect, useState } from 'react';

// The main window is shown before the data layer is ready, so this screen is what
// the person sees during startup. It mirrors the tray/app mark instead of a blank
// white window, adapts seamlessly to light/dark themes, and reports real boot stages.
const css = `
.wa-boot{color-scheme:light dark;position:fixed;inset:0;z-index:90;display:flex;flex-direction:column;align-items:center;justify-content:center;
  background:
    radial-gradient(640px 380px at 50% 34%,light-dark(rgba(15,123,85,.10),rgba(70,203,144,.12)),transparent 72%),
    radial-gradient(120% 95% at 50% 0%,light-dark(#fafcfa,#161b19) 0%,light-dark(#eef3f0,#121615) 58%,light-dark(#e4ece7,#0e1110) 100%);
  color:light-dark(#151b18,#edf2ef);
  font-family:"Segoe UI Variable Text","PingFang SC","HarmonyOS Sans SC","Microsoft YaHei",system-ui,sans-serif;
  user-select:none;-webkit-app-region:drag;transition:opacity .26s cubic-bezier(.16,1,.3,1),transform .26s cubic-bezier(.16,1,.3,1)}
.wa-boot[data-exiting="true"]{opacity:0;transform:scale(1.018);pointer-events:none}
.wa-boot *{-webkit-app-region:drag}
.wa-boot-emblem{position:relative;display:grid;place-items:center;width:104px;height:104px;margin-bottom:24px}
.wa-boot-halo{position:absolute;inset:0;border-radius:32px;border:1px solid light-dark(rgba(15,123,85,.16),rgba(70,203,144,.2));
  background:radial-gradient(circle,light-dark(rgba(15,123,85,.08),rgba(70,203,144,.1)),transparent 70%);
  animation:wa-boot-halo 3.2s ease-in-out infinite}
.wa-boot-mark{width:84px;height:84px;border-radius:24px;position:relative;display:grid;place-items:center;
  background:linear-gradient(155deg,#38d38e 0%,#0f7b55 100%);
  box-shadow:0 18px 38px -6px light-dark(rgba(15,123,85,.32),rgba(0,0,0,.65)),0 4px 12px rgba(15,123,85,.2),inset 0 1.5px 1px rgba(255,255,255,.42);
  animation:wa-boot-breathe 3s cubic-bezier(.36,0,.64,1) infinite}
.wa-boot-mark svg{width:44px;height:44px;filter:drop-shadow(0 2px 6px rgba(8,52,36,.22))}
@keyframes wa-boot-breathe{0%,100%{transform:translateY(0) scale(1)}50%{transform:translateY(-2.5px) scale(1.03)}}
@keyframes wa-boot-halo{0%,100%{transform:scale(.96);opacity:.55}50%{transform:scale(1.08);opacity:1}}
.wa-boot-title{font:650 23px/1.3 "Segoe UI Variable Display","PingFang SC","Microsoft YaHei",sans-serif;letter-spacing:-.2px}
.wa-boot-version{margin-top:7px;padding:2px 10px;border-radius:999px;border:1px solid light-dark(#d5ded9,#28302d);
  background:light-dark(rgba(255,255,255,.65),rgba(28,34,32,.72));font:500 11.5px/1.6 "Cascadia Code",Consolas,monospace;
  color:light-dark(#56615b,#9da7a2);letter-spacing:.2px}
.wa-boot-track{position:relative;width:min(340px,62vw);height:5px;border-radius:999px;
  background:light-dark(#d8e1dc,#242b28);box-shadow:inset 0 1px 2px rgba(0,0,0,.08);overflow:hidden;margin-top:34px}
.wa-boot-bar{position:relative;height:100%;border-radius:999px;background:linear-gradient(90deg,#38d38e,#0f7b55);
  box-shadow:0 0 12px rgba(56,211,142,.45);transition:width .48s cubic-bezier(.16,1,.3,1)}
.wa-boot-bar::after{content:"";position:absolute;inset:0;background:linear-gradient(90deg,transparent,rgba(255,255,255,.65),transparent);
  animation:wa-boot-shimmer 1.5s cubic-bezier(.4,0,.2,1) infinite}
@keyframes wa-boot-shimmer{0%{transform:translateX(-100%)}100%{transform:translateX(100%)}}
.wa-boot-stage{margin-top:18px;font-size:13px;font-weight:500;color:light-dark(#4e5b54,#a6b1ac);min-height:20px;
  animation:wa-boot-stage-fade .22s ease-out}
@keyframes wa-boot-stage-fade{from{opacity:.5;transform:translateY(2px)}to{opacity:1;transform:translateY(0)}}
.wa-boot-note{margin-top:10px;font-size:12px;color:light-dark(#76837c,#7d8883);max-width:420px;text-align:center;line-height:1.7}
@media (prefers-reduced-motion:reduce){.wa-boot,.wa-boot-halo,.wa-boot-mark,.wa-boot-bar::after,.wa-boot-stage{animation:none;transition:none}}
`;

export function BootScreen({ label = '正在启动…', percent = 8, version = '', note = '', exiting = false }) {
  return (
    <div className="wa-boot" data-exiting={exiting ? 'true' : undefined} role={exiting ? undefined : 'status'} aria-live={exiting ? undefined : 'polite'} aria-hidden={exiting || undefined}>
      <style>{css}</style>
      <div className="wa-boot-emblem" aria-hidden="true">
        <div className="wa-boot-halo" />
        <div className="wa-boot-mark">
          <svg viewBox="0 0 48 48" fill="none">
            <path d="M39 22.8c0 7.6-6.9 13.7-15.3 13.7-2.3 0-4.5-.44-6.48-1.25L9.8 37.6l1.92-7.12A12.2 12.2 0 0 1 9 22.8C9 15.2 15.8 9.1 24.1 9.1S39 15.2 39 22.8Z" fill="#fff" />
            <circle cx="18.2" cy="22.8" r="2.1" fill="#127a56" />
            <circle cx="24.1" cy="22.8" r="2.1" fill="#127a56" />
            <circle cx="30" cy="22.8" r="2.1" fill="#127a56" />
          </svg>
        </div>
      </div>
      <div className="wa-boot-title">微信 Agent</div>
      {version ? <div className="wa-boot-version">{version}</div> : null}
      <div className="wa-boot-track"><div className="wa-boot-bar" style={{ width: `${Math.max(4, Math.min(99, exiting ? 100 : percent))}%` }} /></div>
      <div className="wa-boot-stage" key={label}>{label}</div>
      {note ? <div className="wa-boot-note">{note}</div> : null}
    </div>
  );
}

const SLOW_NOTE = '首次启动需要整理历史数据，时间会稍长一些；完成后会自动进入。';

/** Holds the panel back until the backend says it is ready, so the first RPCs never race startup. */
export function useBootGate() {
  const api = typeof window === 'undefined' ? undefined : window.wechatApp?.boot;
  const [state, setState] = useState(() => api?.state?.() ?? { label: '正在启动…', percent: 8, version: '', ready: true });
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!api) return undefined;
    const offBoot = api.onBoot(value => setState(current => ({ ...current, ...value })));
    const offReady = api.onReady(value => setState(current => ({ ...current, ...value, ready: true })));
    return () => { offBoot?.(); offReady?.(); };
  }, [api]);
  useEffect(() => {
    if (state.ready) { setSlow(false); return undefined; }
    // A single stage can legitimately take a while on the first run; say so instead
    // of leaving a still bar with no explanation.
    const timer = setTimeout(() => setSlow(true), 12000);
    return () => clearTimeout(timer);
  }, [state.ready, state.label]);
  return { ready: state.ready, boot: { label: state.label, percent: state.percent, version: state.version, note: slow ? SLOW_NOTE : '' } };
}
