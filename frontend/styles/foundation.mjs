// Shared controls have one definition; page styles own their layout.
export const foundationCss = `
.wa-panel{color-scheme:light dark;height:100%;min-height:0;overflow:hidden;isolation:isolate;background:var(--wa-canvas);color:var(--wa-ink);font:13px/1.65 var(--wa-font-body);font-feature-settings:"cv02","cv03","cv04","cv11";-webkit-font-smoothing:antialiased;text-rendering:optimizeLegibility}
.wa-panel *,.wa-panel *::before,.wa-panel *::after{box-sizing:border-box}
.wa-panel [hidden]{display:none!important}
.wa-panel :is(button,input,textarea,select){font:inherit;color:inherit}
.wa-panel button{cursor:pointer}.wa-panel button:disabled{cursor:not-allowed;opacity:.45}
.wa-panel :is(button,input,textarea,select,summary,a,[tabindex]):focus-visible{outline:2px solid var(--wa-accent);outline-offset:2.5px}
.wa-panel :is(p,h1,h2,h3,h4,dl,dd){margin:0}
.wa-panel h1{font:650 24px/1.28 var(--wa-title-font);letter-spacing:-.55px}
.wa-panel h2{font-size:15px;line-height:1.48;font-weight:620;letter-spacing:-.2px}
.wa-panel h3{font-size:13px;line-height:1.58;font-weight:600;letter-spacing:-.1px}
.wa-panel a{color:var(--wa-accent);text-underline-offset:3px;transition:color var(--wa-t-fast) var(--wa-ease)}
.wa-panel a:hover{color:var(--wa-accent-hover)}
.wa-panel svg{display:block;flex-shrink:0}.wa-icon{width:18px;height:18px}.wa-icon-small{width:15px;height:15px}
.wa-panel img{max-width:100%}.wa-panel pre{overflow:auto;max-width:100%}
.wa-panel ::selection{background:color-mix(in srgb,var(--wa-accent) 20%,var(--wa-accent-soft));color:var(--wa-ink)}
.wa-panel ::-webkit-scrollbar{width:7px;height:7px}
.wa-panel ::-webkit-scrollbar-track{background:transparent}
.wa-panel ::-webkit-scrollbar-thumb{background:color-mix(in srgb,var(--wa-border) 85%,transparent);border-radius:99px;border:1.5px solid transparent;background-clip:padding-box}
.wa-panel ::-webkit-scrollbar-thumb:hover{background:color-mix(in srgb,var(--wa-muted) 55%,var(--wa-border));border:1.5px solid transparent;background-clip:padding-box}
.wa-panel :is(.wa-muted,.wa-help,.wa-wb-note){color:var(--wa-muted);font-size:12px;line-height:1.76;opacity:1}
.wa-panel .wa-help{margin-top:6px}.wa-panel .wa-small{font-size:12px}
.wa-panel :is(.wa-mono,.wa-path-value){font-family:var(--wa-font-mono);font-size:11px;overflow-wrap:anywhere}
.wa-panel .wa-path{white-space:pre-wrap;overflow-wrap:anywhere}
.wa-panel :is(.wa-row,.wa-wb-actions){display:flex;align-items:center;gap:8px;flex-wrap:wrap;min-width:0}
.wa-panel :is(.wa-between,.wa-wb-between){display:flex;align-items:center;justify-content:space-between;gap:16px;min-width:0}
.wa-panel .wa-stack{display:flex;flex-direction:column;gap:24px;min-width:0}
.wa-panel .wa-section-space{margin-top:20px}.wa-panel .wa-content-narrow{max-width:920px}
.wa-panel .wa-page-head{display:flex;align-items:flex-start;justify-content:space-between;gap:24px;margin:2px 0 28px}
.wa-panel .wa-page-heading-copy{min-width:0}
.wa-panel .wa-page-heading-copy h1{display:flex;align-items:center;gap:12px}
.wa-panel .wa-page-heading-copy h1>svg{width:32px;height:32px;padding:6px;border-radius:10px;border:1px solid color-mix(in srgb,var(--wa-accent) 20%,var(--wa-border-soft));background:linear-gradient(145deg,var(--wa-surface),var(--wa-accent-soft));color:var(--wa-accent);stroke-width:1.75;box-shadow:0 3px 10px -2px var(--wa-accent-glow),inset 0 1px var(--wa-glint);animation:wa-badge-pop var(--wa-t-mid) var(--wa-ease-spring) both}
.wa-panel .wa-page-head p{margin-top:7px;max-width:650px;line-height:1.8}
.wa-panel .wa-page-actions{display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding-top:2px;flex-shrink:0}
.wa-panel .wa-eyebrow{font-size:11px;font-weight:550;letter-spacing:.25px;color:var(--wa-muted);margin-bottom:8px}
.wa-panel .wa-back{display:inline-flex;align-items:center;gap:6px;padding:4px 9px 4px 5px;margin:0 0 14px -5px;border:1px solid transparent;border-radius:999px;background:transparent;color:var(--wa-muted);font-size:12px;font-weight:500;transition:color var(--wa-t-fast) var(--wa-ease),background var(--wa-t-fast) var(--wa-ease),border-color var(--wa-t-fast) var(--wa-ease)}
.wa-panel .wa-back svg{transition:transform var(--wa-t-fast) var(--wa-ease-spring)}
.wa-panel .wa-back:hover{color:var(--wa-accent);background:var(--wa-accent-soft);border-color:color-mix(in srgb,var(--wa-accent) 18%,transparent)}
.wa-panel .wa-back:hover svg{transform:translateX(-2.5px)}
.wa-panel .wa-chain-link{display:inline-flex;align-items:center;gap:6px;padding:4px 11px;min-height:29px;border:1px solid color-mix(in srgb,var(--wa-accent) 24%,var(--wa-border-soft));border-radius:999px;background:linear-gradient(125deg,color-mix(in srgb,var(--wa-accent-soft) 72%,var(--wa-surface)),var(--wa-surface));color:var(--wa-accent);font-size:11.5px;font-weight:560;box-shadow:var(--wa-shadow),inset 0 1px var(--wa-glint);transition:background var(--wa-t-fast) var(--wa-ease),border-color var(--wa-t-fast) var(--wa-ease),transform var(--wa-t-fast) var(--wa-ease-spring),box-shadow var(--wa-t-fast) var(--wa-ease)}
.wa-panel .wa-chain-link:hover:not(:disabled){background:var(--wa-accent-soft);border-color:color-mix(in srgb,var(--wa-accent) 46%,var(--wa-border));transform:translateY(-1px);box-shadow:var(--wa-shadow-card),0 0 0 3px color-mix(in srgb,var(--wa-accent) 10%,transparent)}
.wa-panel .wa-chain-link:active:not(:disabled){transform:translateY(0) scale(.985)}
.wa-panel .wa-chain-link .wa-chain-arrow{width:12px;height:12px;opacity:.78;transition:transform var(--wa-t-fast) var(--wa-ease-spring),opacity var(--wa-t-fast)}
.wa-panel .wa-chain-link:hover:not(:disabled) .wa-chain-arrow{transform:translateX(2.5px);opacity:1}

/* Schedule times and their live countdown stay together, wrapping as needed. */
.wa-panel .wa-schedule-time{display:flex;align-items:center;flex-wrap:wrap;gap:6px 10px}
.wa-panel .wa-countdown[data-state]{display:inline-flex;align-items:center;align-self:flex-start;gap:5px;max-width:100%;padding:3px 8px;border:1px solid color-mix(in srgb,var(--wa-accent) 20%,var(--wa-border-soft));border-radius:999px;background:var(--wa-accent-soft);color:var(--wa-accent);font:550 11px/1.5 var(--wa-font-body);vertical-align:middle;white-space:nowrap;box-shadow:inset 0 1px var(--wa-glint);transition:background var(--wa-t-fast),border-color var(--wa-t-fast),color var(--wa-t-fast),box-shadow var(--wa-t-fast)}
.wa-panel .wa-countdown-value{font:11px/1.5 var(--wa-font-mono);font-variant-numeric:tabular-nums}
.wa-panel .wa-countdown:is([data-state=paused],[data-state=disabled],[data-state=idle]){background:var(--wa-subtle);border-color:var(--wa-border-soft);color:var(--wa-muted);box-shadow:none}
.wa-panel .wa-countdown[data-state=running]{background:var(--wa-info-soft);border-color:color-mix(in srgb,var(--wa-info) 22%,var(--wa-border-soft));color:var(--wa-info)}
.wa-panel .wa-countdown[data-state=running] svg{animation:wa-pulse-soft 1.9s ease-in-out infinite}
.wa-panel .wa-countdown:is([data-state=due],[data-soon=true]){background:var(--wa-warning-soft);border-color:color-mix(in srgb,var(--wa-warning) 24%,var(--wa-border-soft));color:var(--wa-warning)}
.wa-panel .wa-countdown[data-soon=true]{box-shadow:0 0 0 2.5px color-mix(in srgb,var(--wa-warning) 12%,transparent)}

/* Buttons reserve solid fill for the main action with tactile optical bevels. */
.wa-panel .wa-button{position:relative;display:inline-flex;align-items:center;justify-content:center;gap:7px;min-height:34px;padding:6px 14px;border:1px solid var(--wa-border);border-radius:var(--wa-radius-sm);background:linear-gradient(180deg,var(--wa-surface),color-mix(in srgb,var(--wa-subtle) 42%,var(--wa-surface)));color:var(--wa-ink);font-size:12px;font-weight:560;line-height:1.6;text-align:center;white-space:normal;vertical-align:middle;box-shadow:var(--wa-shadow),inset 0 1px var(--wa-glint);transition:background var(--wa-t-fast) var(--wa-ease),border-color var(--wa-t-fast) var(--wa-ease),color var(--wa-t-fast) var(--wa-ease),transform var(--wa-t-micro) var(--wa-ease-spring),box-shadow var(--wa-t-fast) var(--wa-ease)}
.wa-panel .wa-button svg{transition:transform var(--wa-t-fast) var(--wa-ease-spring)}
.wa-panel .wa-button:hover:not(:disabled){background:var(--wa-surface);border-color:color-mix(in srgb,var(--wa-accent) 34%,var(--wa-border));box-shadow:var(--wa-shadow-card),inset 0 1px var(--wa-glint);transform:translateY(-1px)}
.wa-panel .wa-button:active:not(:disabled){background:var(--wa-hover);transform:translateY(.5px) scale(.985);box-shadow:var(--wa-shadow)}
.wa-panel .wa-button.wa-primary{background:linear-gradient(180deg,color-mix(in srgb,var(--wa-action) 86%,#4ee0a0),var(--wa-action));color:var(--wa-on-action);border-color:color-mix(in srgb,var(--wa-action) 88%,#063826);box-shadow:0 2px 8px -1px color-mix(in srgb,var(--wa-action) 34%,transparent),0 1px 2px color-mix(in srgb,var(--wa-action) 20%,transparent),inset 0 1px color-mix(in srgb,#ffffff 28%,transparent)}
.wa-panel .wa-button.wa-primary:hover:not(:disabled){background:linear-gradient(180deg,color-mix(in srgb,var(--wa-action-hover) 84%,#5ce8ab),var(--wa-action-hover));border-color:var(--wa-action-hover);box-shadow:0 6px 16px -2px color-mix(in srgb,var(--wa-action) 40%,transparent),inset 0 1px color-mix(in srgb,#ffffff 32%,transparent);transform:translateY(-1px)}
.wa-panel .wa-button.wa-primary:active:not(:disabled){transform:translateY(.5px) scale(.985);box-shadow:0 2px 5px color-mix(in srgb,var(--wa-action) 26%,transparent)}
.wa-panel .wa-button.wa-quiet{border-color:transparent;background:transparent;box-shadow:none;color:var(--wa-muted)}
.wa-panel .wa-button.wa-quiet:hover:not(:disabled){background:var(--wa-hover);color:var(--wa-ink);border-color:transparent;box-shadow:none;transform:translateY(-.5px)}
.wa-panel .wa-button.wa-danger{color:var(--wa-danger);background:var(--wa-surface);border-color:color-mix(in srgb,var(--wa-danger) 24%,var(--wa-border));box-shadow:var(--wa-shadow)}
.wa-panel .wa-button.wa-danger:hover:not(:disabled){background:var(--wa-danger-soft);border-color:color-mix(in srgb,var(--wa-danger) 42%,var(--wa-border));box-shadow:0 4px 12px -3px color-mix(in srgb,var(--wa-danger) 22%,transparent);transform:translateY(-1px)}
.wa-panel .wa-button[data-size=small]{min-height:28px;padding:3px 9px;font-size:11px;border-radius:var(--wa-radius-xs)}
.wa-panel .wa-icon-button{width:32px;min-width:32px;min-height:32px;padding:6px}
.wa-panel .wa-button[aria-busy=true] .wa-button-spinner{width:13px;height:13px;border:1.6px solid currentColor;border-right-color:transparent;border-radius:50%;animation:wa-spin .75s linear infinite}

/* Sections stay flat. Editors, selected rows and dialogs own their surfaces. */
.wa-panel :is(.wa-card,.wa-wb-card){min-width:0;padding:20px 0;border:0;border-top:1px solid var(--wa-border-soft);border-radius:0;background:transparent;box-shadow:none}
.wa-panel .wa-card-heading{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;margin-bottom:18px;min-width:0}
.wa-panel .wa-card-heading p{margin-top:4px;color:var(--wa-muted);font-size:12px}
.wa-panel .wa-card-icon{display:grid;place-items:center;width:36px;height:36px;flex-shrink:0;color:var(--wa-accent);border:1px solid color-mix(in srgb,var(--wa-accent) 20%,var(--wa-border-soft));background:linear-gradient(145deg,var(--wa-surface),var(--wa-accent-soft));border-radius:10px;box-shadow:0 2px 8px -2px var(--wa-accent-glow),inset 0 1px var(--wa-glint);transition:transform var(--wa-t-fast) var(--wa-ease-spring),box-shadow var(--wa-t-fast) var(--wa-ease)}
.wa-panel .wa-note-box{padding:13px 16px;border:1px solid var(--wa-border-soft);border-left:3px solid var(--wa-accent);border-radius:0 var(--wa-radius-sm) var(--wa-radius-sm) 0;background:linear-gradient(95deg,color-mix(in srgb,var(--wa-accent-soft) 38%,var(--wa-surface)),var(--wa-surface));box-shadow:var(--wa-shadow),inset 0 1px var(--wa-glint);font-size:12px;line-height:1.8}
.wa-panel .wa-note-box p+p{margin-top:5px}
.wa-panel .wa-path-value{padding:10px 13px;background:var(--wa-subtle);border:1px solid var(--wa-border-soft);border-radius:var(--wa-radius-sm);margin-top:8px;line-height:1.8;box-shadow:inset 0 1px 2px light-dark(#0e1f1706,#00000018)}

/* Fields keep quiet boundaries and luminous focus rings. */
.wa-panel .wa-field{display:block;min-width:0;margin-bottom:20px}.wa-panel .wa-field:last-child{margin-bottom:0}
.wa-panel :is(.wa-field-label,.wa-label){display:flex;align-items:center;justify-content:space-between;gap:12px;font-size:12px;font-weight:560;margin-bottom:7px}
.wa-panel .wa-field-count{font:11px var(--wa-font-mono);color:var(--wa-muted);font-weight:400;white-space:nowrap}
.wa-panel :is(.wa-input,.wa-textarea,.wa-select),.wa-panel .wa-wb-page :where(input:not([type=checkbox]):not([type=radio]):not([type=file]),textarea,select){display:block;width:100%;min-width:0;max-width:100%;border:1px solid var(--wa-border);border-radius:var(--wa-radius-sm);background:var(--wa-input-surface);color:var(--wa-ink);padding:8px 11px;font:13px/1.65 var(--wa-font-body);box-shadow:inset 0 1px 2px light-dark(#0f221908,#00000022);transition:border-color var(--wa-t-fast) var(--wa-ease),box-shadow var(--wa-t-fast) var(--wa-ease),background var(--wa-t-fast) var(--wa-ease)}
.wa-panel :is(.wa-input,.wa-textarea,.wa-select):hover:not(:disabled):not(:focus),.wa-panel .wa-wb-page :where(input:not([type=checkbox]):not([type=radio]):not([type=file]),textarea,select):hover:not(:disabled):not(:focus){border-color:color-mix(in srgb,var(--wa-accent) 32%,var(--wa-border))}
.wa-panel :is(.wa-input,.wa-select){min-height:36px}.wa-panel .wa-textarea{resize:vertical;min-height:100px;line-height:1.85}
.wa-panel :is(.wa-input,.wa-textarea,.wa-select)::placeholder{color:var(--wa-faint);opacity:.85}
.wa-panel :is(.wa-input,.wa-textarea,.wa-select):focus,.wa-panel .wa-wb-page :where(input:not([type=checkbox]):not([type=radio]):not([type=file]),textarea,select):focus{border-color:var(--wa-accent);box-shadow:0 0 0 3.5px color-mix(in srgb,var(--wa-accent) 15%,transparent);outline:none}
.wa-panel :is(.wa-input,.wa-textarea,.wa-select):disabled{background:var(--wa-subtle);color:var(--wa-muted);cursor:not-allowed;opacity:.65}
.wa-panel :is(.wa-input,.wa-textarea,.wa-select)[aria-invalid=true]{border-color:var(--wa-danger);box-shadow:0 0 0 3px color-mix(in srgb,var(--wa-danger) 12%,transparent)}
.wa-panel :is(.wa-input,.wa-textarea)[readonly]{background:var(--wa-subtle)}
.wa-panel select{cursor:pointer}.wa-panel :is(option,optgroup){background:var(--wa-surface);color:var(--wa-ink)}
.wa-panel input:is([type=checkbox],[type=radio]){accent-color:var(--wa-accent);width:15px;height:15px;flex-shrink:0;vertical-align:middle;cursor:pointer}
.wa-panel input[type=file]{max-width:100%;font:12px/1.7 var(--wa-font-body);color:var(--wa-muted)}
.wa-panel input[type=file]::file-selector-button{padding:6px 11px;margin-right:10px;border:1px solid var(--wa-border);border-radius:var(--wa-radius-xs);background:var(--wa-surface);color:var(--wa-ink);font:inherit;font-weight:550;cursor:pointer;box-shadow:var(--wa-shadow);transition:background var(--wa-t-fast),border-color var(--wa-t-fast)}
.wa-panel input[type=file]::file-selector-button:hover{background:var(--wa-subtle);border-color:color-mix(in srgb,var(--wa-accent) 30%,var(--wa-border))}
.wa-panel .wa-form-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:18px}
.wa-panel .wa-form-actions{display:flex;justify-content:space-between;align-items:center;gap:16px;flex-wrap:wrap;margin-top:24px;padding-top:16px;border-top:1px solid var(--wa-border-soft)}
.wa-panel .wa-form-actions>.wa-help{margin:0}.wa-panel .wa-dirty{display:inline-flex;align-items:center;gap:6px;color:var(--wa-warning);font-size:12px;font-weight:500}
.wa-panel .wa-dirty::before{content:'';width:6px;height:6px;border-radius:50%;background:currentColor;flex-shrink:0;animation:wa-pulse-soft 2s ease-in-out infinite}
.wa-panel :is(.wa-subsection,.wa-form-section,.wa-settings-form-section){padding-top:22px;margin-top:22px;border-top:1px solid var(--wa-border-soft);min-width:0}
.wa-panel :is(.wa-form-section,.wa-settings-form-section):first-child{margin-top:0;padding-top:0;border-top:0}
.wa-panel :is(.wa-form-section,.wa-settings-form-section)>h3{margin-bottom:16px}
.wa-panel .wa-toggle{display:inline-flex;align-items:center;gap:9px;cursor:pointer;font-size:12px;flex-shrink:0}
.wa-panel .wa-toggle input{appearance:none;width:34px;height:20px;border:1px solid var(--wa-border);border-radius:999px;background:color-mix(in srgb,var(--wa-border) 82%,var(--wa-subtle));position:relative;margin:0;cursor:pointer;box-shadow:inset 0 1px 2px #00000014;transition:background var(--wa-t-fast) var(--wa-ease),border-color var(--wa-t-fast) var(--wa-ease),box-shadow var(--wa-t-fast) var(--wa-ease)}
.wa-panel .wa-toggle input::before{content:'';width:14px;height:14px;position:absolute;top:2px;left:2px;border-radius:50%;background:var(--wa-surface);box-shadow:0 1px 3px #00000028;transition:transform .24s cubic-bezier(.34,1.56,.64,1),background var(--wa-t-fast)}
.wa-panel .wa-toggle input:checked{background:var(--wa-accent);border-color:var(--wa-accent);box-shadow:0 0 0 3px color-mix(in srgb,var(--wa-accent) 14%,transparent)}
.wa-panel .wa-toggle input:checked::before{transform:translateX(14px);background:var(--wa-on-accent)}
.wa-panel .wa-toggle input:disabled{opacity:.5;cursor:not-allowed}

/* Status always retains a text label. */
.wa-panel :is(.wa-badge,.wa-wb-tag,.wa-task-badge){display:inline-flex;align-items:center;gap:5px;max-width:100%;padding:2px 8px;border:1px solid var(--wa-border-soft);border-radius:999px;background:var(--wa-subtle);color:var(--wa-muted);font-size:11px;font-weight:500;line-height:1.55;white-space:nowrap;font-variant-numeric:tabular-nums;transition:background var(--wa-t-fast),color var(--wa-t-fast),border-color var(--wa-t-fast)}
.wa-panel :is(.wa-badge.is-success,.wa-task-badge.is-completed,.wa-task-badge.is-sent,.wa-wb-tag.is-passed,.wa-wb-tag.is-confirmed,.wa-wb-tag.is-sent,.wa-wb-tag.is-done){background:var(--wa-success-soft);color:var(--wa-success);border-color:color-mix(in srgb,var(--wa-success) 18%,transparent)}
.wa-panel :is(.wa-badge.is-warn,.wa-task-badge.is-unknown,.wa-task-badge.is-partial,.wa-task-badge.is-settling,.wa-wb-tag.is-unknown,.wa-wb-tag.is-partial,.wa-wb-tag.is-draft){background:var(--wa-warning-soft);color:var(--wa-warning);border-color:color-mix(in srgb,var(--wa-warning) 18%,transparent)}
.wa-panel :is(.wa-badge.is-error,.wa-task-badge.is-failed,.wa-wb-tag.is-failed){background:var(--wa-danger-soft);color:var(--wa-danger);border-color:color-mix(in srgb,var(--wa-danger) 18%,transparent)}
.wa-panel :is(.wa-badge.is-accent,.wa-task-badge.is-running,.wa-task-badge.is-queued,.wa-wb-tag.is-running,.wa-wb-tag.is-queued,.wa-wb-tag.is-sending){background:var(--wa-info-soft);color:var(--wa-info);border-color:color-mix(in srgb,var(--wa-info) 18%,transparent)}
.wa-panel :is(.wa-wb-tag.is-generating,.wa-wb-tag.is-submitting){background:var(--wa-info-soft);color:var(--wa-info);border-color:color-mix(in srgb,var(--wa-info) 18%,transparent)}
.wa-panel .wa-wb-tag.is-published{background:var(--wa-success-soft);color:var(--wa-success);border-color:color-mix(in srgb,var(--wa-success) 18%,transparent)}
.wa-panel .wa-wb-tag.is-interrupted{background:var(--wa-warning-soft);color:var(--wa-warning);border-color:color-mix(in srgb,var(--wa-warning) 18%,transparent)}
.wa-panel .wa-wb-tag.is-rejected{background:var(--wa-danger-soft);color:var(--wa-danger);border-color:color-mix(in srgb,var(--wa-danger) 18%,transparent)}
.wa-panel :is(.wa-badge-dot,.wa-status-dot){width:5.5px;height:5.5px;border-radius:50%;background:currentColor;flex-shrink:0}
.wa-panel .wa-status-dot{color:var(--wa-faint);transition:color var(--wa-t-mid)}.wa-panel .wa-status-dot.is-online{color:var(--wa-success);box-shadow:0 0 0 2px color-mix(in srgb,var(--wa-success) 18%,transparent);animation:wa-pulse-ring 2.6s ease-in-out infinite}
.wa-panel .wa-status-line{display:flex;align-items:center;gap:7px;font-size:12px}
.wa-panel .wa-alert{padding:12px 15px;margin-bottom:16px;border:1px solid color-mix(in srgb,var(--wa-warning) 24%,var(--wa-border-soft));border-left:3px solid var(--wa-warning);border-radius:var(--wa-radius-sm);background:linear-gradient(100deg,var(--wa-warning-soft),color-mix(in srgb,var(--wa-warning-soft) 72%,var(--wa-surface)));color:var(--wa-warning);font-size:12px;line-height:1.8;overflow-wrap:anywhere;box-shadow:var(--wa-shadow),inset 0 1px var(--wa-glint);animation:wa-reveal-down var(--wa-t-mid) var(--wa-ease-out) both}
.wa-panel .wa-alert.is-error{background:linear-gradient(100deg,var(--wa-danger-soft),color-mix(in srgb,var(--wa-danger-soft) 72%,var(--wa-surface)));color:var(--wa-danger);border-color:color-mix(in srgb,var(--wa-danger) 22%,var(--wa-border-soft));border-left-color:var(--wa-danger)}
.wa-panel .wa-alert.is-success{background:linear-gradient(100deg,var(--wa-success-soft),color-mix(in srgb,var(--wa-success-soft) 72%,var(--wa-surface)));color:var(--wa-success);border-color:color-mix(in srgb,var(--wa-success) 22%,var(--wa-border-soft));border-left-color:var(--wa-success)}
.wa-panel .wa-alert .wa-row{align-items:flex-start}.wa-panel .wa-alert svg{margin-top:3px}.wa-panel .wa-alert .wa-button{flex-shrink:0}
.wa-panel .wa-empty{min-height:220px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:11px;padding:42px 26px;text-align:center;background:radial-gradient(460px 200px at 50% 24%,color-mix(in srgb,var(--wa-accent) 7%,transparent),transparent 72%),linear-gradient(180deg,var(--wa-surface),color-mix(in srgb,var(--wa-subtle) 55%,var(--wa-surface)));border:1px solid var(--wa-border-soft);border-radius:var(--wa-radius-lg);box-shadow:var(--wa-shadow-card),inset 0 1px var(--wa-glint);animation:wa-panel-enter var(--wa-t-mid) var(--wa-ease-out) both}
.wa-panel .wa-empty-icon{display:grid;place-items:center;width:48px;height:48px;margin-bottom:3px;border-radius:14px;border:1px solid color-mix(in srgb,var(--wa-accent) 20%,var(--wa-border-soft));background:linear-gradient(145deg,var(--wa-surface),var(--wa-accent-soft));color:var(--wa-accent);box-shadow:0 0 0 6px color-mix(in srgb,var(--wa-accent) 6%,transparent),var(--wa-shadow);animation:wa-float-soft 3.6s ease-in-out infinite}
.wa-panel .wa-empty-icon svg{width:22px;height:22px;stroke-width:1.65}
.wa-panel .wa-empty h3{font-size:14.5px;font-weight:620;letter-spacing:-.15px}.wa-panel .wa-empty p{font-size:12px;color:var(--wa-muted);max-width:370px;line-height:1.85}
.wa-panel .wa-empty .wa-button{margin-top:8px}
.wa-panel .wa-loading-block{padding:28px 0;border-top:0}
.wa-panel .wa-skeleton{height:12px;width:60%;background:linear-gradient(90deg,var(--wa-subtle) 25%,var(--wa-hover) 42%,var(--wa-subtle) 65%);background-size:320% 100%;border-radius:6px;margin-bottom:16px;animation:wa-shimmer 1.6s var(--wa-ease) infinite}
.wa-panel .wa-loading-block .wa-skeleton:first-child{height:22px;margin-bottom:30px;border-radius:8px}

/* Search, filters and section tabs are distinct controls with spring indicators. */
.wa-panel .wa-toolbar{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:16px}
.wa-panel .wa-search{position:relative;flex:1;min-width:160px;max-width:420px}
.wa-panel .wa-search>svg{position:absolute;left:11px;top:50%;transform:translateY(-50%);color:var(--wa-faint);pointer-events:none;transition:color var(--wa-t-fast)}
.wa-panel .wa-search:focus-within>svg{color:var(--wa-accent)}
.wa-panel .wa-search .wa-input{padding-left:33px;padding-right:32px;min-height:35px;font-size:12px;border-radius:9px}
.wa-panel .wa-search-clear{position:absolute;right:6px;top:50%;transform:translateY(-50%);display:grid;place-items:center;width:23px;height:23px;padding:0;border:0;border-radius:5px;background:transparent;color:var(--wa-muted);transition:background var(--wa-t-fast),color var(--wa-t-fast)}
.wa-panel .wa-search-clear:hover{background:var(--wa-hover);color:var(--wa-ink)}
.wa-panel .wa-filters{display:inline-flex;align-items:center;gap:2px;padding:3px;border:1px solid var(--wa-border-soft);border-radius:10px;background:var(--wa-subtle);box-shadow:inset 0 1px 2px light-dark(#0e1f1706,#0000001e);max-width:100%}
.wa-panel .wa-filter{border:1px solid transparent;border-radius:7px;padding:4px 12px;background:transparent;color:var(--wa-muted);font-size:12px;white-space:nowrap;transition:background var(--wa-t-fast) var(--wa-ease),color var(--wa-t-fast) var(--wa-ease),box-shadow var(--wa-t-fast) var(--wa-ease),transform var(--wa-t-micro) var(--wa-ease-spring)}
.wa-panel .wa-filter:hover{color:var(--wa-ink)}.wa-panel .wa-filter[aria-pressed=true]{background:var(--wa-surface);border-color:var(--wa-border-soft);color:var(--wa-accent);font-weight:600;box-shadow:var(--wa-shadow),inset 0 1px var(--wa-glint)}
.wa-panel :is(.wa-tabs,.wa-wb-tabs,.wa-memory-tabs,.wa-task-tabs){display:flex;align-items:center;gap:22px;max-width:100%;overflow-x:auto;overflow-y:hidden;scrollbar-width:thin;border:0;border-bottom:1px solid var(--wa-border-soft);padding:0;margin:0 0 24px;background:transparent;border-radius:0}
.wa-panel :is(.wa-tab,.wa-wb-tabs>button,.wa-memory-tabs>button,.wa-task-tabs>button){display:inline-flex;align-items:center;justify-content:center;gap:6px;flex-shrink:0;position:relative;border:0;border-bottom:2px solid transparent;background:transparent;padding:9px 3px 11px;border-radius:6px 6px 0 0;color:var(--wa-muted);font-size:12.5px;white-space:nowrap;line-height:1.6;transition:color var(--wa-t-fast) var(--wa-ease),background var(--wa-t-fast) var(--wa-ease)}
.wa-panel :is(.wa-tab,.wa-wb-tabs>button,.wa-memory-tabs>button,.wa-task-tabs>button)::after{content:'';position:absolute;left:0;right:0;bottom:-2px;height:2px;border-radius:99px;background:var(--wa-accent);transform:scaleX(0);transform-origin:center;transition:transform var(--wa-t-mid) var(--wa-ease-spring),box-shadow var(--wa-t-mid) var(--wa-ease)}
.wa-panel :is(.wa-tab,.wa-wb-tabs>button,.wa-memory-tabs>button,.wa-task-tabs>button):hover{color:var(--wa-ink)}
.wa-panel :is(.wa-tab,.wa-wb-tabs>button,.wa-memory-tabs>button,.wa-task-tabs>button):is([aria-selected=true],[aria-pressed=true]){color:var(--wa-accent);font-weight:600}
.wa-panel :is(.wa-tab,.wa-wb-tabs>button,.wa-memory-tabs>button,.wa-task-tabs>button):is([aria-selected=true],[aria-pressed=true])::after{transform:scaleX(1);box-shadow:0 -2px 10px var(--wa-accent-glow)}
.wa-panel .wa-memory-tabs strong{font-weight:inherit}.wa-panel .wa-tab-count{padding:0 6px;background:var(--wa-subtle);border-radius:99px;color:var(--wa-muted);font-size:10px}
.wa-panel details{min-width:0}.wa-panel summary{cursor:pointer;font-size:12px;line-height:1.8;color:var(--wa-muted);transition:color var(--wa-t-fast)}.wa-panel summary:hover{color:var(--wa-ink)}
.wa-panel details[open]>summary{margin-bottom:12px}.wa-panel .wa-data-details{padding-top:12px;border-top:1px solid var(--wa-border-soft)}
.wa-panel [role=tabpanel]:not([hidden]){animation:wa-panel-enter var(--wa-t-mid) var(--wa-ease-out) both}
.wa-panel details[open]>:not(summary){animation:wa-reveal-down var(--wa-t-fast) var(--wa-ease-out) both}
.wa-panel .wa-footer{padding-top:16px;margin-top:26px;border-top:1px solid var(--wa-border-soft);font-size:10px;color:var(--wa-muted)}
@keyframes wa-spin{to{transform:rotate(360deg)}}
@keyframes wa-shimmer{0%{background-position:120% 0}100%{background-position:-120% 0}}
@keyframes wa-page-enter{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:translateY(0)}}
@keyframes wa-panel-enter{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:translateY(0)}}
@keyframes wa-card-rise{from{opacity:0;transform:translateY(8px) scale(.994)}to{opacity:1;transform:translateY(0) scale(1)}}
@keyframes wa-badge-pop{from{opacity:.7;transform:scale(.9)}to{opacity:1;transform:scale(1)}}
@keyframes wa-reveal-down{from{opacity:0;transform:translateY(-5px)}to{opacity:1;transform:translateY(0)}}
@keyframes wa-dialog-enter{from{opacity:0;transform:translateY(12px) scale(.975)}to{opacity:1;transform:translateY(0) scale(1)}}
@keyframes wa-backdrop-fade{from{opacity:0}to{opacity:1}}
@keyframes wa-msg-pop{from{opacity:0;transform:translateY(6px) scale(.985)}to{opacity:1;transform:translateY(0) scale(1)}}
@keyframes wa-pulse-ring{0%,100%{box-shadow:0 0 0 2px color-mix(in srgb,currentColor 18%,transparent)}50%{box-shadow:0 0 0 5px color-mix(in srgb,currentColor 4%,transparent)}}
@keyframes wa-pulse-soft{0%,100%{opacity:1;transform:scale(1)}50%{opacity:.66;transform:scale(.92)}}
@keyframes wa-float-soft{0%,100%{transform:translateY(0)}50%{transform:translateY(-3px)}}
@keyframes wa-chain-highlight{0%{box-shadow:0 0 0 0 color-mix(in srgb,var(--wa-accent) 42%,transparent);border-color:var(--wa-accent)}45%{box-shadow:0 0 0 5px color-mix(in srgb,var(--wa-accent) 16%,transparent);border-color:var(--wa-accent)}100%{box-shadow:var(--wa-shadow-card);border-color:var(--wa-border-soft)}}
@media(max-width:700px){.wa-panel .wa-page-head{gap:16px;flex-wrap:wrap;margin-bottom:22px}.wa-panel .wa-page-actions{padding-top:0;flex-shrink:1}.wa-panel .wa-form-grid{grid-template-columns:1fr}.wa-panel :is(.wa-between,.wa-wb-between){flex-wrap:wrap}}
@media(max-width:480px){.wa-panel h1{font-size:22px}.wa-panel .wa-page-heading-copy h1>svg{width:24px;height:24px;padding:4px}.wa-panel .wa-page-actions{gap:6px}.wa-panel .wa-button{min-height:36px}.wa-panel .wa-form-actions{gap:12px}.wa-panel .wa-form-actions>.wa-row{width:100%;justify-content:flex-end}.wa-panel .wa-search{min-width:140px}.wa-panel :is(.wa-tabs,.wa-wb-tabs,.wa-memory-tabs,.wa-task-tabs){gap:18px}.wa-panel .wa-alert .wa-between{gap:8px}}
@media(prefers-reduced-motion:reduce){.wa-panel *,.wa-panel *::before,.wa-panel *::after{animation:none!important;transition:none!important;scroll-behavior:auto!important}}
.wa-panel[data-motion=off] *,.wa-panel[data-motion=off] *::before,.wa-panel[data-motion=off] *::after{animation:none!important;transition:none!important;scroll-behavior:auto!important}
`;
