export const layoutCss = `
.wa-panel .wa-shell{height:100%;min-height:0;display:grid;grid-template-columns:212px minmax(0,1fr)}
.wa-panel .wa-nav{min-width:0;min-height:0;display:flex;flex-direction:column;padding:22px 13px 16px;border-right:1px solid var(--wa-border-soft);background:radial-gradient(240px 180px at 18% 0%,color-mix(in srgb,var(--wa-accent) 7%,transparent),transparent 76%),linear-gradient(180deg,var(--wa-nav-surface),color-mix(in srgb,var(--wa-nav-surface) 78%,var(--wa-canvas)));overflow-y:auto}
.wa-panel .wa-brand{display:flex;align-items:center;gap:11px;padding:2px 7px;margin-bottom:26px}
.wa-panel .wa-brand-mark{position:relative;display:grid;place-items:center;width:32px;height:32px;border:0;border-radius:10px;background:linear-gradient(150deg,#38d38e 0%,var(--wa-accent) 100%);color:var(--wa-on-accent);box-shadow:0 5px 14px -2px color-mix(in srgb,var(--wa-accent) 36%,transparent),inset 0 1px 1px rgba(255,255,255,.4);transition:transform var(--wa-t-fast) var(--wa-ease-spring),box-shadow var(--wa-t-fast) var(--wa-ease)}
.wa-panel .wa-brand:hover .wa-brand-mark{transform:translateY(-1px) rotate(-2deg);box-shadow:0 7px 18px -2px color-mix(in srgb,var(--wa-accent) 44%,transparent),inset 0 1px 1px rgba(255,255,255,.45)}
.wa-panel .wa-brand-mark svg{width:17px;height:17px;stroke-width:1.95}
.wa-panel .wa-brand strong{display:block;font:650 14px/1.25 var(--wa-title-font);letter-spacing:-.2px}
.wa-panel .wa-brand small{display:block;font-size:10px;color:var(--wa-muted);margin-top:2px;letter-spacing:.2px}
.wa-panel .wa-nav-list{display:flex;flex-direction:column;gap:20px}.wa-panel .wa-nav-group{display:flex;flex-direction:column;gap:3px}
.wa-panel .wa-nav-mobile{display:none}
.wa-panel .wa-nav-label{font-size:10px;font-weight:620;letter-spacing:.45px;color:var(--wa-faint);padding:0 10px 5px}
.wa-panel .wa-nav-button{position:relative;display:flex;align-items:center;gap:10px;width:100%;min-height:36px;padding:7px 11px;border:1px solid transparent;border-radius:9px;background:transparent;color:var(--wa-muted);text-align:left;font-size:12.5px;line-height:1.6;transition:background var(--wa-t-fast) var(--wa-ease),color var(--wa-t-fast) var(--wa-ease),border-color var(--wa-t-fast) var(--wa-ease),transform var(--wa-t-micro) var(--wa-ease-spring),box-shadow var(--wa-t-fast) var(--wa-ease)}
.wa-panel .wa-nav-button svg{width:16px;height:16px;stroke-width:1.68;transition:color var(--wa-t-fast) var(--wa-ease),transform var(--wa-t-fast) var(--wa-ease-spring)}
.wa-panel .wa-nav-button:hover{background:color-mix(in srgb,var(--wa-hover) 72%,transparent);color:var(--wa-ink)}
.wa-panel .wa-nav-button:hover svg{transform:translateX(1px) scale(1.05);color:var(--wa-ink)}
.wa-panel .wa-nav-button:active{transform:scale(.982)}
.wa-panel .wa-nav-button[aria-current=page]{background:var(--wa-surface);border-color:color-mix(in srgb,var(--wa-accent) 16%,var(--wa-border-soft));color:var(--wa-accent);font-weight:620;box-shadow:var(--wa-shadow-card),inset 0 1px var(--wa-glint)}
.wa-panel .wa-nav-button[aria-current=page]::before{content:'';position:absolute;left:-1px;top:8px;bottom:8px;width:3px;border-radius:0 4px 4px 0;background:linear-gradient(180deg,#38d38e,var(--wa-accent));box-shadow:0 0 8px var(--wa-accent-glow);animation:wa-nav-pill-in var(--wa-t-mid) var(--wa-ease-spring) both}
.wa-panel .wa-nav-button[aria-current=page] svg{color:var(--wa-accent);transform:scale(1.04)}
@keyframes wa-nav-pill-in{from{opacity:0;transform:scaleY(.35)}to{opacity:1;transform:scaleY(1)}}
.wa-panel .wa-nav-footer{display:flex;flex-direction:column;gap:4px;margin-top:auto;padding:11px 12px;border:1px solid var(--wa-border-soft);border-radius:10px;background:color-mix(in srgb,var(--wa-surface) 76%,var(--wa-nav-surface));box-shadow:var(--wa-shadow),inset 0 1px var(--wa-glint);color:var(--wa-muted)}
.wa-panel .wa-nav-footer .wa-status-line{font-size:11.5px;font-weight:500;color:var(--wa-ink)}
.wa-panel .wa-nav-footer>span{padding-left:13px;font:10px/1.4 var(--wa-font-mono);color:var(--wa-faint)}
.wa-panel .wa-workspace{min-width:0;min-height:0;width:100%;height:100%;overflow:auto;padding:0 38px 44px;scrollbar-gutter:stable;scroll-behavior:auto;background:radial-gradient(960px 380px at 84% -70px,color-mix(in srgb,var(--wa-accent) 5.5%,transparent),transparent 72%),radial-gradient(680px 300px at 14% -90px,color-mix(in srgb,var(--wa-info) 3.2%,transparent),transparent 70%)}
.wa-panel .wa-page-stage{min-width:0;animation:wa-page-enter var(--wa-t-mid) var(--wa-ease-out) both}
.wa-panel .wa-workspace-chrome{position:sticky;top:0;z-index:10;min-height:52px;display:flex;align-items:center;justify-content:space-between;gap:14px;margin:0 -38px 24px;padding:0 38px;border-bottom:1px solid color-mix(in srgb,var(--wa-border-soft) 88%,transparent);background:color-mix(in srgb,var(--wa-canvas) 82%,transparent);backdrop-filter:blur(16px) saturate(1.35);box-shadow:0 1px 0 var(--wa-glint)}
.wa-panel .wa-breadcrumb{display:flex;align-items:center;gap:8px;min-width:0;flex-wrap:wrap;color:var(--wa-muted);font-size:11.5px}
.wa-panel .wa-breadcrumb>span:last-child{color:var(--wa-ink);font-weight:580}.wa-panel .wa-breadcrumb-divider{color:var(--wa-faint);opacity:.55}
.wa-panel .wa-breadcrumb-link{display:inline-flex;align-items:center;gap:4px;border:1px solid transparent;background:transparent;padding:2px 7px;margin:-2px -5px;border-radius:6px;color:var(--wa-muted);font:inherit;cursor:pointer;transition:color var(--wa-t-fast) var(--wa-ease),background var(--wa-t-fast) var(--wa-ease),border-color var(--wa-t-fast) var(--wa-ease)}
.wa-panel .wa-breadcrumb-link:hover{color:var(--wa-accent);background:var(--wa-accent-soft);border-color:color-mix(in srgb,var(--wa-accent) 18%,transparent)}
.wa-panel .wa-local-preview{padding:2px 8px;border-radius:999px;border:1px solid var(--wa-border-soft);background:var(--wa-surface);font-size:10px;color:var(--wa-muted);box-shadow:var(--wa-shadow)}
.wa-panel .wa-chrome-status{display:flex;align-items:center;gap:6px;font-size:11px;color:var(--wa-muted)}
.wa-panel .wa-overview-stack{gap:24px;max-width:1120px}
.wa-panel .wa-overview-stack>*{animation:wa-card-rise var(--wa-t-mid) var(--wa-ease-out) both}
.wa-panel .wa-overview-stack>*:nth-child(2){animation-delay:40ms}
.wa-panel .wa-overview-stack>*:nth-child(3){animation-delay:80ms}
.wa-panel .wa-account-card{position:relative;overflow:hidden;padding:24px 26px;border:1px solid var(--wa-border-soft);border-radius:var(--wa-radius-lg);background:radial-gradient(480px 220px at 96% -20%,color-mix(in srgb,var(--wa-accent) 10%,transparent),transparent 72%),linear-gradient(128deg,var(--wa-surface) 48%,color-mix(in srgb,var(--wa-accent-soft) 52%,var(--wa-surface)));box-shadow:var(--wa-shadow-card),inset 0 1px var(--wa-glint);transition:border-color var(--wa-t-mid) var(--wa-ease),box-shadow var(--wa-t-mid) var(--wa-ease)}
.wa-panel .wa-account-card[data-connected=true]{border-color:color-mix(in srgb,var(--wa-accent) 30%,var(--wa-border-soft));box-shadow:var(--wa-shadow-card),0 0 0 1px color-mix(in srgb,var(--wa-accent) 8%,transparent),inset 0 1px var(--wa-glint)}
.wa-panel .wa-account-main{display:flex;align-items:center;justify-content:space-between;gap:20px;min-width:0}
.wa-panel .wa-account-top{display:flex;align-items:center;gap:15px;min-width:0}.wa-panel .wa-account-top>div:last-child{min-width:0}
.wa-panel .wa-account-avatar{display:grid;place-items:center;width:46px;height:46px;flex-shrink:0;border:1px solid color-mix(in srgb,var(--wa-accent) 24%,var(--wa-border-soft));border-radius:14px;background:linear-gradient(145deg,var(--wa-surface),var(--wa-accent-soft));color:var(--wa-accent);box-shadow:0 4px 12px -2px var(--wa-accent-glow),inset 0 1px var(--wa-glint);transition:transform var(--wa-t-fast) var(--wa-ease-spring)}
.wa-panel .wa-account-card[data-connected=true] .wa-account-avatar{box-shadow:0 0 0 4px color-mix(in srgb,var(--wa-accent) 10%,transparent),0 4px 12px -2px var(--wa-accent-glow),inset 0 1px var(--wa-glint)}
.wa-panel .wa-account-name{font:650 16.5px/1.35 var(--wa-title-font);letter-spacing:-.2px;overflow-wrap:anywhere}.wa-panel .wa-account-top .wa-mono{font-size:10.5px;margin-top:3px}
.wa-panel .wa-account-actions{justify-content:flex-end;flex-shrink:0}.wa-panel .wa-login-state{font-size:11.5px;color:var(--wa-muted)}
.wa-panel .wa-account-detail{display:flex;align-items:flex-start;justify-content:space-between;gap:20px;margin:16px 0 0 61px}
.wa-panel .wa-account-options{font-size:11px;min-width:0;text-align:right}.wa-panel .wa-account-options>summary{font-size:11px}.wa-panel .wa-account-options>p{max-width:340px}.wa-panel .wa-account-options>.wa-button{margin-top:9px}
.wa-panel .wa-qr{display:block;width:196px;height:196px;object-fit:contain;background:#ffffff;padding:12px;border-radius:var(--wa-radius-lg);border:1px solid color-mix(in srgb,var(--wa-accent) 26%,var(--wa-border));box-shadow:var(--wa-shadow-hover),0 0 0 6px color-mix(in srgb,var(--wa-accent) 7%,transparent);margin:24px auto 0;animation:wa-dialog-enter var(--wa-t-mid) var(--wa-ease-spring) both}
.wa-panel .wa-qr-caption{text-align:center;margin-top:11px}
.wa-panel .wa-overview-body{display:grid;grid-template-columns:minmax(0,1.35fr) minmax(260px,.85fr);gap:24px;align-items:stretch}
.wa-panel .wa-overview-status{min-width:0;display:flex;flex-direction:column;padding:24px 26px;border:1px solid var(--wa-border-soft);border-radius:var(--wa-radius-lg);background:var(--wa-surface);box-shadow:var(--wa-shadow-card),inset 0 1px var(--wa-glint)}.wa-panel .wa-overview-status .wa-card-heading{align-items:center;margin-bottom:18px}
.wa-panel .wa-overview-status h2,.wa-panel .wa-overview-summary h2{font-size:14px;letter-spacing:-.15px}
.wa-panel .wa-stat-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;padding:4px 0 20px}
.wa-panel .wa-stat{min-width:0;padding:15px 16px;border:1px solid var(--wa-border-soft);border-radius:10px;background:linear-gradient(180deg,color-mix(in srgb,var(--wa-subtle) 72%,var(--wa-surface)),var(--wa-subtle));box-shadow:inset 0 1px var(--wa-glint);transition:border-color var(--wa-t-fast) var(--wa-ease),background var(--wa-t-fast) var(--wa-ease),transform var(--wa-t-fast) var(--wa-ease-spring),box-shadow var(--wa-t-fast) var(--wa-ease)}
.wa-panel .wa-stat:hover{border-color:color-mix(in srgb,var(--wa-accent) 26%,var(--wa-border));transform:translateY(-2px);box-shadow:var(--wa-shadow-card),inset 0 1px var(--wa-glint)}
.wa-panel .wa-stat-label{font-size:11px;font-weight:500;color:var(--wa-muted);margin-bottom:10px}
.wa-panel .wa-stat-number{font:650 30px/1.12 var(--wa-title-font);font-variant-numeric:tabular-nums;letter-spacing:-1.1px}
.wa-panel .wa-stat-detail{font-size:10.5px;color:var(--wa-muted);margin-top:7px}
.wa-panel .wa-stat[data-active=true]{position:relative;background:linear-gradient(145deg,var(--wa-surface),var(--wa-info-soft));border-color:color-mix(in srgb,var(--wa-info) 32%,var(--wa-border-soft));box-shadow:0 0 0 3px color-mix(in srgb,var(--wa-info) 9%,transparent),var(--wa-shadow-card)}
.wa-panel .wa-stat[data-active=true] .wa-stat-number{color:var(--wa-info)}
.wa-panel .wa-stat[data-active=true]::after{content:'';position:absolute;top:14px;right:14px;width:7px;height:7px;border-radius:50%;background:var(--wa-info);color:var(--wa-info);animation:wa-pulse-ring 2.2s ease-in-out infinite}
.wa-panel .wa-overview-status-footer{display:flex;align-items:center;justify-content:space-between;gap:14px;border-top:1px solid var(--wa-border-soft);padding-top:14px;margin-top:auto}.wa-panel .wa-overview-status-footer>.wa-help{margin:0;max-width:300px}
.wa-panel .wa-overview-summary{padding:24px 26px;border:1px solid var(--wa-border-soft);border-radius:var(--wa-radius-lg);background:var(--wa-surface);box-shadow:var(--wa-shadow-card),inset 0 1px var(--wa-glint);min-width:0}.wa-panel .wa-overview-summary .wa-card-heading{margin-bottom:10px}
.wa-panel .wa-overview-config-grid{display:flex;flex-direction:column}
.wa-panel .wa-summary-item{display:grid;grid-template-columns:28px minmax(0,1fr) 13px;align-items:center;gap:11px;min-width:0;width:100%;padding:12px 9px;border:0;border-bottom:1px solid var(--wa-border-soft);border-radius:var(--wa-radius-sm);background:transparent;color:var(--wa-ink);text-align:left;transition:background var(--wa-t-fast) var(--wa-ease),transform var(--wa-t-micro) var(--wa-ease-spring)}
.wa-panel .wa-summary-item:hover{background:var(--wa-subtle)}
.wa-panel .wa-summary-item:active{transform:scale(.992)}
.wa-panel .wa-summary-item:last-child{border-bottom:0}
.wa-panel .wa-summary-item>svg:first-child{color:var(--wa-muted);width:26px;height:26px;padding:5px;border-radius:7px;background:var(--wa-subtle);transition:color var(--wa-t-fast),background var(--wa-t-fast),transform var(--wa-t-fast) var(--wa-ease-spring)}
.wa-panel .wa-summary-item:hover>svg:first-child{color:var(--wa-accent);background:var(--wa-accent-soft);transform:scale(1.05)}
.wa-panel .wa-summary-item>div{min-width:0}
.wa-panel .wa-summary-item .wa-help{font-size:10.5px;margin:0}.wa-panel .wa-summary-value{margin-top:2px;font-size:12.5px;font-weight:580;overflow-wrap:anywhere;transition:color var(--wa-t-fast)}.wa-panel .wa-summary-value.wa-path{font-size:10.5px;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;white-space:normal;font-weight:400}
.wa-panel .wa-summary-item:hover .wa-summary-value{color:var(--wa-accent)}.wa-panel .wa-summary-item>.wa-summary-arrow{width:12px;height:12px;color:var(--wa-faint);transition:color var(--wa-t-fast),transform var(--wa-t-fast) var(--wa-ease-spring)}
.wa-panel .wa-summary-item:hover>.wa-summary-arrow{color:var(--wa-accent);transform:translateX(3px)}
.wa-panel .wa-overview-destinations{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;padding-top:4px;border-top:0}
.wa-panel .wa-destination{display:flex;align-items:center;gap:14px;min-width:0;padding:17px 20px;background:linear-gradient(145deg,var(--wa-surface) 60%,color-mix(in srgb,var(--wa-subtle) 45%,var(--wa-surface)));border:1px solid var(--wa-border-soft);border-radius:var(--wa-radius-lg);box-shadow:var(--wa-shadow-card),inset 0 1px var(--wa-glint);text-align:left;color:var(--wa-ink);transition:border-color var(--wa-t-fast) var(--wa-ease),box-shadow var(--wa-t-fast) var(--wa-ease),transform var(--wa-t-fast) var(--wa-ease-spring)}
.wa-panel .wa-destination:hover{border-color:color-mix(in srgb,var(--wa-accent) 36%,var(--wa-border));box-shadow:var(--wa-shadow-hover),inset 0 1px var(--wa-glint);transform:translateY(-2px)}
.wa-panel .wa-destination:hover .wa-card-icon{transform:scale(1.06);box-shadow:0 4px 12px -2px var(--wa-accent-glow),inset 0 1px var(--wa-glint)}
.wa-panel .wa-destination:active{transform:translateY(0) scale(.992)}
.wa-panel .wa-destination>span:nth-child(2){min-width:0;flex:1}.wa-panel .wa-destination strong{display:block;font-size:13px;font-weight:620;transition:color var(--wa-t-fast)}.wa-panel .wa-destination small{display:block;color:var(--wa-muted);font-size:11.5px;margin-top:3px;line-height:1.65}.wa-panel .wa-destination>svg{color:var(--wa-faint);width:14px;height:14px;transition:color var(--wa-t-fast),transform var(--wa-t-fast) var(--wa-ease-spring)}.wa-panel .wa-destination:hover strong{color:var(--wa-accent)}.wa-panel .wa-destination:hover>svg{color:var(--wa-accent);transform:translateX(3.5px)}
@media(min-width:1500px){.wa-panel .wa-workspace{padding-right:48px;padding-left:48px}.wa-panel .wa-workspace-chrome{margin-right:-48px;margin-left:-48px;padding-right:48px;padding-left:48px}}
@media(max-width:1050px){.wa-panel .wa-overview-body{grid-template-columns:1fr;gap:22px}.wa-panel .wa-overview-config-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px}.wa-panel .wa-summary-item{border:0;align-items:start}.wa-panel .wa-summary-item>svg:first-child{margin-top:2px}.wa-panel .wa-summary-item>.wa-summary-arrow{display:none}}
@media(max-width:800px){
 .wa-panel .wa-shell{grid-template-columns:1fr;grid-template-rows:auto minmax(0,1fr)}
 .wa-panel .wa-nav{position:relative;z-index:30;flex-direction:row;align-items:center;justify-content:space-between;gap:14px;padding:10px 16px;border-right:0;border-bottom:1px solid var(--wa-border-soft);overflow:visible}
 .wa-panel .wa-brand{margin:0;padding:0;flex-shrink:0}.wa-panel .wa-brand small,.wa-panel .wa-nav-footer{display:none}
 .wa-panel .wa-nav-mobile{display:inline-flex;align-items:center;gap:14px;border:1px solid var(--wa-border);border-radius:8px;background:var(--wa-surface);padding:5px 10px;font-size:12px;font-weight:550;min-height:33px;box-shadow:var(--wa-shadow)}
 .wa-panel .wa-nav-mobile>svg{width:15px;height:15px;color:var(--wa-muted)}
 .wa-panel .wa-nav-list{display:none;position:absolute;top:calc(100% + 6px);right:12px;width:min(310px,calc(100vw - 24px));max-height:calc(100vh - 85px);overflow:auto;padding:13px;background:var(--wa-surface-raised);border:1px solid var(--wa-border);border-radius:12px;box-shadow:var(--wa-shadow-raised);gap:15px}
 .wa-panel .wa-nav[data-expanded=true] .wa-nav-list{display:flex;animation:wa-reveal-down var(--wa-t-fast) var(--wa-ease-out) both}.wa-panel .wa-nav-label{padding-top:2px;padding-bottom:3px}
 .wa-panel .wa-nav-button{min-height:38px;padding:8px 10px}.wa-panel .wa-nav-button svg{width:16px;height:16px}
 .wa-panel .wa-workspace{padding:0 24px 30px}.wa-panel .wa-workspace-chrome{min-height:47px;margin:0 -24px 22px;padding:0 24px}
}
@media(max-width:560px){.wa-panel .wa-workspace{padding:0 16px 28px}.wa-panel .wa-nav{gap:10px;padding:9px 12px}.wa-panel .wa-brand-mark{width:28px;height:28px}.wa-panel .wa-nav-button{font-size:11px}.wa-panel .wa-workspace-chrome{min-height:43px;margin:0 -16px 19px;padding:0 16px}.wa-panel .wa-account-card{padding:16px}.wa-panel .wa-account-main{flex-wrap:wrap;gap:14px}.wa-panel .wa-account-actions{justify-content:flex-start}.wa-panel .wa-account-detail{margin-left:0;flex-direction:column;gap:8px}.wa-panel .wa-account-options{text-align:left}.wa-panel .wa-account-name{font-size:15px}.wa-panel .wa-overview-stack{gap:20px}.wa-panel .wa-overview-status,.wa-panel .wa-overview-summary{padding:16px}.wa-panel .wa-stat-grid{grid-template-columns:1fr;gap:10px;padding:4px 0 16px}.wa-panel .wa-stat{padding:12px 14px}.wa-panel .wa-stat-number{font-size:25px}.wa-panel .wa-stat-label,.wa-panel .wa-stat-detail{font-size:10px}.wa-panel .wa-overview-status-footer{flex-wrap:wrap;gap:9px}.wa-panel .wa-overview-config-grid{display:flex;gap:0}.wa-panel .wa-summary-item{border-bottom:1px solid var(--wa-border-soft)}.wa-panel .wa-summary-item>.wa-summary-arrow{display:block}.wa-panel .wa-overview-destinations{grid-template-columns:1fr;gap:10px;padding-top:4px}.wa-panel .wa-destination{padding:14px 16px}}
`;
