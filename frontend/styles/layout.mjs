export const layoutCss = `
.wa-panel .wa-shell{height:100%;min-height:0;display:grid;grid-template-columns:204px minmax(0,1fr)}
.wa-panel .wa-nav{min-width:0;min-height:0;display:flex;flex-direction:column;padding:22px 12px 16px;border-right:1px solid var(--wa-border-soft);background:linear-gradient(180deg,var(--wa-nav-surface),color-mix(in srgb,var(--wa-nav-surface) 75%,var(--wa-canvas)));overflow-y:auto}
.wa-panel .wa-brand{display:flex;align-items:center;gap:10px;padding:0 7px;margin-bottom:26px}
.wa-panel .wa-brand-mark{display:grid;place-items:center;width:30px;height:30px;border:0;border-radius:9px;background:linear-gradient(155deg,#2fb87f 0%,var(--wa-accent) 100%);color:var(--wa-on-accent);box-shadow:0 4px 10px color-mix(in srgb,var(--wa-accent) 28%,transparent)}
.wa-panel .wa-brand-mark svg{width:17px;height:17px;stroke-width:1.9}.wa-panel .wa-brand strong{display:block;font-size:13.5px;font-weight:650;letter-spacing:-.15px}
.wa-panel .wa-brand small{display:block;font-size:10px;color:var(--wa-muted);margin-top:1px}
.wa-panel .wa-nav-list{display:flex;flex-direction:column;gap:20px}.wa-panel .wa-nav-group{display:flex;flex-direction:column;gap:3px}
.wa-panel .wa-nav-mobile{display:none}
.wa-panel .wa-nav-label{font-size:10px;font-weight:600;letter-spacing:.3px;color:var(--wa-faint);padding:0 10px 5px}
.wa-panel .wa-nav-button{position:relative;display:flex;align-items:center;gap:10px;width:100%;min-height:35px;padding:7px 10px;border:0;border-radius:var(--wa-radius-sm);background:transparent;color:var(--wa-muted);text-align:left;font-size:12.5px;line-height:1.65;transition:background var(--wa-t-fast) var(--wa-ease),color var(--wa-t-fast) var(--wa-ease),transform var(--wa-t-fast) var(--wa-ease)}
.wa-panel .wa-nav-button svg{width:16px;height:16px;stroke-width:1.65;transition:color var(--wa-t-fast) var(--wa-ease),transform var(--wa-t-fast) var(--wa-ease-out)}.wa-panel .wa-nav-button:hover{background:var(--wa-hover);color:var(--wa-ink)}
.wa-panel .wa-nav-button:active{transform:scale(.985)}
.wa-panel .wa-nav-button[aria-current=page]{background:var(--wa-surface);color:var(--wa-accent);font-weight:600;box-shadow:var(--wa-shadow)}
.wa-panel .wa-nav-button[aria-current=page]::before{content:'';position:absolute;left:0;top:8px;bottom:8px;width:3px;border-radius:0 3px 3px 0;background:var(--wa-accent);animation:wa-reveal-down var(--wa-t-fast) var(--wa-ease-out) both}
.wa-panel .wa-nav-button[aria-current=page] svg{color:var(--wa-accent)}
.wa-panel .wa-nav-footer{display:flex;flex-direction:column;gap:5px;margin-top:auto;padding:14px 10px 4px;border-top:1px solid var(--wa-border-soft);color:var(--wa-muted)}
.wa-panel .wa-nav-footer .wa-status-line{font-size:11px}.wa-panel .wa-nav-footer>span{padding-left:12px;font:10px var(--wa-font-mono);color:var(--wa-faint)}
.wa-panel .wa-workspace{min-width:0;min-height:0;width:100%;height:100%;overflow:auto;padding:0 36px 40px;scrollbar-gutter:stable;scroll-behavior:auto;background:radial-gradient(900px 360px at 82% -60px,color-mix(in srgb,var(--wa-accent) 4%,transparent),transparent 70%)}
.wa-panel .wa-page-stage{min-width:0;animation:wa-page-enter var(--wa-t-fast) var(--wa-ease-out) both}
.wa-panel .wa-workspace-chrome{position:sticky;top:0;z-index:10;min-height:52px;display:flex;align-items:center;justify-content:space-between;gap:14px;margin:0 -36px 22px;padding:0 36px;border-bottom:1px solid var(--wa-border-soft);background:color-mix(in srgb,var(--wa-canvas) 84%,transparent);backdrop-filter:blur(10px)}
.wa-panel .wa-breadcrumb{display:flex;align-items:center;gap:8px;min-width:0;flex-wrap:wrap;color:var(--wa-muted);font-size:11px}
.wa-panel .wa-breadcrumb>span:last-child{color:var(--wa-ink);font-weight:550}.wa-panel .wa-breadcrumb-divider{color:var(--wa-faint);opacity:.6}
.wa-panel .wa-breadcrumb-link{display:inline-flex;align-items:center;gap:4px;border:0;background:transparent;padding:2px 6px;margin:-2px -4px;border-radius:5px;color:var(--wa-muted);font:inherit;cursor:pointer;transition:color var(--wa-t-fast),background var(--wa-t-fast)}
.wa-panel .wa-breadcrumb-link:hover{color:var(--wa-accent);background:var(--wa-accent-soft)}
.wa-panel .wa-local-preview{font-size:10px;color:var(--wa-muted)}.wa-panel .wa-chrome-status{display:flex;align-items:center;gap:6px;font-size:11px;color:var(--wa-muted)}
.wa-panel .wa-overview-stack{gap:24px;max-width:1120px}
.wa-panel .wa-account-card{padding:22px 24px;border:1px solid var(--wa-border-soft);border-radius:var(--wa-radius);background:linear-gradient(125deg,var(--wa-surface) 45%,color-mix(in srgb,var(--wa-accent-soft) 55%,var(--wa-surface)));box-shadow:var(--wa-shadow-card);transition:border-color var(--wa-t-mid),box-shadow var(--wa-t-mid)}
.wa-panel .wa-account-card[data-connected=true]{border-color:color-mix(in srgb,var(--wa-accent) 26%,var(--wa-border-soft))}
.wa-panel .wa-account-main{display:flex;align-items:center;justify-content:space-between;gap:20px;min-width:0}
.wa-panel .wa-account-top{display:flex;align-items:center;gap:14px;min-width:0}.wa-panel .wa-account-top>div:last-child{min-width:0}
.wa-panel .wa-account-avatar{display:grid;place-items:center;width:44px;height:44px;flex-shrink:0;border:1px solid color-mix(in srgb,var(--wa-accent) 18%,var(--wa-border-soft));border-radius:12px;background:var(--wa-accent-soft);color:var(--wa-accent)}
.wa-panel .wa-account-name{font-size:16px;font-weight:650;overflow-wrap:anywhere}.wa-panel .wa-account-top .wa-mono{font-size:10px;margin-top:3px}
.wa-panel .wa-account-actions{justify-content:flex-end;flex-shrink:0}.wa-panel .wa-login-state{font-size:11px;color:var(--wa-muted)}
.wa-panel .wa-account-detail{display:flex;align-items:flex-start;justify-content:space-between;gap:20px;margin:15px 0 0 58px}
.wa-panel .wa-account-options{font-size:11px;min-width:0;text-align:right}.wa-panel .wa-account-options>summary{font-size:11px}.wa-panel .wa-account-options>p{max-width:340px}.wa-panel .wa-account-options>.wa-button{margin-top:9px}
.wa-panel .wa-qr{display:block;width:192px;height:192px;object-fit:contain;background:white;padding:10px;border-radius:var(--wa-radius);border:1px solid var(--wa-border);box-shadow:var(--wa-shadow-card);margin:22px auto 0;animation:wa-dialog-enter var(--wa-t-mid) var(--wa-ease-out) both}
.wa-panel .wa-qr-caption{text-align:center;margin-top:10px}
.wa-panel .wa-overview-body{display:grid;grid-template-columns:minmax(0,1.35fr) minmax(260px,.85fr);gap:24px;align-items:stretch}
.wa-panel .wa-overview-status{min-width:0;display:flex;flex-direction:column;padding:22px 24px;border:1px solid var(--wa-border-soft);border-radius:var(--wa-radius);background:var(--wa-surface);box-shadow:var(--wa-shadow-card)}.wa-panel .wa-overview-status .wa-card-heading{align-items:center;margin-bottom:18px}
.wa-panel .wa-overview-status h2,.wa-panel .wa-overview-summary h2{font-size:13.5px}
.wa-panel .wa-stat-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;padding:4px 0 20px}
.wa-panel .wa-stat{min-width:0;padding:14px 16px;border:1px solid var(--wa-border-soft);border-radius:var(--wa-radius-sm);background:var(--wa-subtle);transition:border-color var(--wa-t-fast),background var(--wa-t-fast),transform var(--wa-t-fast) var(--wa-ease-out)}
.wa-panel .wa-stat:hover{border-color:var(--wa-border)}
.wa-panel .wa-stat-label{font-size:11px;color:var(--wa-muted);margin-bottom:10px}.wa-panel .wa-stat-number{font:600 28px/1.15 var(--wa-title-font);font-variant-numeric:tabular-nums;letter-spacing:-1px}
.wa-panel .wa-stat-detail{font-size:10.5px;color:var(--wa-muted);margin-top:7px}.wa-panel .wa-stat[data-active=true]{position:relative;background:var(--wa-info-soft);border-color:color-mix(in srgb,var(--wa-info) 28%,var(--wa-border-soft));box-shadow:0 0 0 3px color-mix(in srgb,var(--wa-info) 8%,transparent)}.wa-panel .wa-stat[data-active=true] .wa-stat-number{color:var(--wa-info)}
.wa-panel .wa-stat[data-active=true]::after{content:'';position:absolute;top:14px;right:14px;width:7px;height:7px;border-radius:50%;background:var(--wa-info);color:var(--wa-info);animation:wa-pulse-ring 2.2s ease-in-out infinite}
.wa-panel .wa-overview-status-footer{display:flex;align-items:center;justify-content:space-between;gap:14px;border-top:1px solid var(--wa-border-soft);padding-top:14px;margin-top:auto}.wa-panel .wa-overview-status-footer>.wa-help{margin:0;max-width:300px}
.wa-panel .wa-overview-summary{padding:22px 24px;border:1px solid var(--wa-border-soft);border-radius:var(--wa-radius);background:var(--wa-surface);box-shadow:var(--wa-shadow-card);min-width:0}.wa-panel .wa-overview-summary .wa-card-heading{margin-bottom:10px}
.wa-panel .wa-overview-config-grid{display:flex;flex-direction:column}
.wa-panel .wa-summary-item{display:grid;grid-template-columns:17px minmax(0,1fr) 13px;align-items:center;gap:11px;min-width:0;width:100%;padding:13px 8px;border:0;border-bottom:1px solid var(--wa-border-soft);border-radius:var(--wa-radius-sm);background:transparent;color:var(--wa-ink);text-align:left;transition:background var(--wa-t-fast) var(--wa-ease)}
.wa-panel .wa-summary-item:hover{background:var(--wa-subtle)}
.wa-panel .wa-summary-item:last-child{border-bottom:0}.wa-panel .wa-summary-item>svg{color:var(--wa-faint);width:16px;height:16px;transition:color var(--wa-t-fast),transform var(--wa-t-fast) var(--wa-ease-out)}.wa-panel .wa-summary-item>div{min-width:0}
.wa-panel .wa-summary-item .wa-help{font-size:10.5px;margin:0}.wa-panel .wa-summary-value{margin-top:3px;font-size:12.5px;font-weight:550;overflow-wrap:anywhere;transition:color var(--wa-t-fast)}.wa-panel .wa-summary-value.wa-path{font-size:10.5px;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;white-space:normal;font-weight:400}
.wa-panel .wa-summary-item:hover .wa-summary-value{color:var(--wa-accent)}.wa-panel .wa-summary-item>.wa-summary-arrow{width:12px;height:12px}
.wa-panel .wa-summary-item:hover>.wa-summary-arrow{color:var(--wa-accent);transform:translateX(2.5px)}
.wa-panel .wa-overview-destinations{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;padding-top:4px;border-top:0}
.wa-panel .wa-destination{display:flex;align-items:center;gap:12px;min-width:0;padding:16px 18px;background:var(--wa-surface);border:1px solid var(--wa-border-soft);border-radius:var(--wa-radius);box-shadow:var(--wa-shadow);text-align:left;color:var(--wa-ink);transition:border-color var(--wa-t-fast),box-shadow var(--wa-t-fast),transform var(--wa-t-fast) var(--wa-ease-out)}
.wa-panel .wa-destination:hover{border-color:color-mix(in srgb,var(--wa-accent) 32%,var(--wa-border));box-shadow:var(--wa-shadow-card);transform:translateY(-1.5px)}
.wa-panel .wa-destination>span:nth-child(2){min-width:0;flex:1}.wa-panel .wa-destination strong{display:block;font-size:12.5px;font-weight:600;transition:color var(--wa-t-fast)}.wa-panel .wa-destination small{display:block;color:var(--wa-muted);font-size:11px;margin-top:3px;line-height:1.65}.wa-panel .wa-destination>svg{color:var(--wa-faint);width:14px;height:14px;transition:color var(--wa-t-fast),transform var(--wa-t-fast) var(--wa-ease-out)}.wa-panel .wa-destination:hover strong{color:var(--wa-accent)}.wa-panel .wa-destination:hover>svg{color:var(--wa-accent);transform:translateX(3px)}
@media(min-width:1500px){.wa-panel .wa-workspace{padding-right:48px;padding-left:48px}.wa-panel .wa-workspace-chrome{margin-right:-48px;margin-left:-48px;padding-right:48px;padding-left:48px}}
@media(max-width:1050px){.wa-panel .wa-overview-body{grid-template-columns:1fr;gap:22px}.wa-panel .wa-overview-config-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px}.wa-panel .wa-summary-item{border:0;align-items:start}.wa-panel .wa-summary-item>svg{margin-top:3px}.wa-panel .wa-summary-item>.wa-summary-arrow{display:none}}
@media(max-width:800px){
 .wa-panel .wa-shell{grid-template-columns:1fr;grid-template-rows:auto minmax(0,1fr)}
 .wa-panel .wa-nav{position:relative;z-index:30;flex-direction:row;align-items:center;justify-content:space-between;gap:14px;padding:10px 16px;border-right:0;border-bottom:1px solid var(--wa-border-soft);overflow:visible}
 .wa-panel .wa-brand{margin:0;padding:0;flex-shrink:0}.wa-panel .wa-brand small,.wa-panel .wa-nav-footer{display:none}
 .wa-panel .wa-nav-mobile{display:inline-flex;align-items:center;gap:14px;border:1px solid var(--wa-border);border-radius:6px;background:var(--wa-surface);padding:5px 9px;font-size:12px;min-height:32px}
 .wa-panel .wa-nav-mobile>svg{width:15px;height:15px;color:var(--wa-muted)}
 .wa-panel .wa-nav-list{display:none;position:absolute;top:calc(100% + 4px);right:12px;width:min(310px,calc(100vw - 24px));max-height:calc(100vh - 85px);overflow:auto;padding:13px;background:var(--wa-surface);border:1px solid var(--wa-border);border-radius:9px;box-shadow:var(--wa-shadow-raised);gap:15px}
 .wa-panel .wa-nav[data-expanded=true] .wa-nav-list{display:flex}.wa-panel .wa-nav-label{padding-top:2px;padding-bottom:3px}
 .wa-panel .wa-nav-button{min-height:38px;padding:8px 10px}.wa-panel .wa-nav-button svg{width:16px;height:16px}
 .wa-panel .wa-workspace{padding:0 24px 30px}.wa-panel .wa-workspace-chrome{min-height:47px;margin:0 -24px 22px;padding:0 24px}
}
@media(max-width:560px){.wa-panel .wa-workspace{padding:0 16px 28px}.wa-panel .wa-nav{gap:10px;padding:9px 12px}.wa-panel .wa-brand-mark{width:26px;height:26px}.wa-panel .wa-nav-button{font-size:11px}.wa-panel .wa-workspace-chrome{min-height:43px;margin:0 -16px 19px;padding:0 16px}.wa-panel .wa-account-card{padding:16px}.wa-panel .wa-account-main{flex-wrap:wrap;gap:14px}.wa-panel .wa-account-actions{justify-content:flex-start}.wa-panel .wa-account-detail{margin-left:0;flex-direction:column;gap:8px}.wa-panel .wa-account-options{text-align:left}.wa-panel .wa-account-name{font-size:15px}.wa-panel .wa-overview-stack{gap:20px}.wa-panel .wa-overview-status,.wa-panel .wa-overview-summary{padding:16px}.wa-panel .wa-stat-grid{grid-template-columns:1fr;gap:10px;padding:4px 0 16px}.wa-panel .wa-stat{padding:12px 14px}.wa-panel .wa-stat-number{font-size:25px}.wa-panel .wa-stat-label,.wa-panel .wa-stat-detail{font-size:10px}.wa-panel .wa-overview-status-footer{flex-wrap:wrap;gap:9px}.wa-panel .wa-overview-config-grid{display:flex;gap:0}.wa-panel .wa-summary-item{border-bottom:1px solid var(--wa-border-soft)}.wa-panel .wa-summary-item>.wa-summary-arrow{display:block}.wa-panel .wa-overview-destinations{grid-template-columns:1fr;gap:10px;padding-top:4px}.wa-panel .wa-destination{padding:14px 16px}}
`;
