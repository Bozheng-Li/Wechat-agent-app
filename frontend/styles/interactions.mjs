export const interactionCss = `
.wa-panel .wa-interactions{container:wa-interactions / inline-size;min-width:0}
.wa-panel .wa-interaction-heading{display:flex;align-items:center;justify-content:space-between;gap:20px;padding:8px 0 24px;border-bottom:1px solid var(--wa-border-soft);margin-bottom:24px}
.wa-panel .wa-interaction-heading h2{font:600 22px/1.5 var(--wa-title-font);margin:0 0 6px;letter-spacing:-.3px}
.wa-panel .wa-interaction-heading p{font-size:12px;color:var(--wa-muted);margin:0;line-height:1.8}
.wa-panel .wa-interaction-limit{font-size:11px;color:var(--wa-muted);white-space:nowrap;padding:4px 10px;border:1px solid var(--wa-border-soft);border-radius:999px;background:var(--wa-surface)}
.wa-panel .wa-interaction-auto{padding:24px 26px;background:var(--wa-surface);border:1px solid var(--wa-border-soft);border-radius:var(--wa-radius);box-shadow:var(--wa-shadow-card);margin-bottom:34px;min-width:0}
.wa-panel .wa-interaction-auto-heading{display:flex;align-items:center;justify-content:space-between;gap:16px;margin-bottom:22px}
.wa-panel .wa-interaction-eyebrow{font-size:11px;color:var(--wa-accent);letter-spacing:1px}
.wa-panel .wa-interaction-auto-heading h3{font:600 17px/1.6 var(--wa-title-font);margin:6px 0}
.wa-panel .wa-interaction-auto-heading p,.wa-panel .wa-interaction-manual-heading p{font-size:12px;color:var(--wa-muted);line-height:1.8;margin:0}
.wa-panel .wa-interaction-auto-grid{display:grid;grid-template-columns:minmax(0,1fr) minmax(190px,240px);gap:32px;align-items:start}
.wa-panel .wa-interaction-auto-grid>div,.wa-panel .wa-interaction-auto-grid>aside{min-width:0}
.wa-panel .wa-interaction-auto fieldset{padding:0;margin:0;border:0;min-width:0}
.wa-panel .wa-interaction-auto legend{position:absolute;width:1px;height:1px;padding:0;overflow:hidden;clip-path:inset(50%);white-space:nowrap;border:0}
.wa-panel .wa-interaction-auto label small{font-weight:400;color:var(--wa-muted);font-size:11px;line-height:1.7}
.wa-panel .wa-interaction-auto-toggle{margin:0 0 20px!important;align-items:center}
.wa-panel .wa-interaction-auto-toggle small{display:block;margin-top:4px}
.wa-panel .wa-interaction-auto-fields{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px}
.wa-panel .wa-interaction-auto-fields input{font-size:17px;font-weight:500;font-variant-numeric:tabular-nums;background:var(--wa-surface)}
.wa-panel .wa-interaction-auto-skips{display:flex;gap:12px 24px;flex-wrap:wrap;margin-top:18px}
.wa-panel .wa-interaction-auto-skips label{margin:0}
.wa-panel .wa-interaction-auto-details{border-top:1px solid var(--wa-border-soft);margin:18px 0;padding-top:14px}
.wa-panel .wa-interaction-auto-details summary{font-size:12px;color:var(--wa-ink);cursor:pointer}
.wa-panel .wa-interaction-auto-status{padding:20px 24px;border:1px solid var(--wa-border-soft);border-radius:var(--wa-radius);background:linear-gradient(120deg,var(--wa-surface) 55%,color-mix(in srgb,var(--wa-accent-soft) 45%,var(--wa-surface)));box-shadow:var(--wa-shadow-card);margin-bottom:28px}
.wa-panel .wa-interaction-auto-status>div{margin-bottom:16px}
.wa-panel .wa-interaction-auto-status>div:last-of-type{margin-bottom:0}
.wa-panel .wa-interaction-auto-status>div>span{font-size:11px;color:var(--wa-muted)}
.wa-panel .wa-interaction-auto-status p{font-size:13px;line-height:1.8;margin:6px 0;overflow-wrap:anywhere}
.wa-panel .wa-interaction-auto-status small{font-size:11px;color:var(--wa-muted);line-height:1.85;display:block;overflow-wrap:anywhere}
.wa-panel .wa-interaction-auto-status>.wa-btn,.wa-panel .wa-interaction-auto-status>.wa-chain-link{margin:0 0 14px}
.wa-panel .wa-interaction-manual-heading{display:flex;align-items:center;justify-content:space-between;gap:18px;flex-wrap:wrap;margin:0 0 24px;padding-bottom:18px;border-bottom:1px solid var(--wa-border-soft)}
.wa-panel .wa-interaction-manual-heading h3{font-size:16px;margin:0 0 4px}
.wa-panel .wa-chain-stepper{display:flex;align-items:center;gap:0;list-style:none;margin:0;padding:6px 12px;border:1px solid var(--wa-border-soft);border-radius:999px;background:var(--wa-surface);box-shadow:var(--wa-shadow)}
.wa-panel .wa-chain-step-node{display:inline-flex;align-items:center;gap:7px;font-size:11.5px;color:var(--wa-muted);transition:color var(--wa-t-mid)}
.wa-panel .wa-chain-step-line{width:24px;height:1.5px;margin:0 10px;background:var(--wa-border);border-radius:99px;position:relative;overflow:hidden;transition:background var(--wa-t-mid)}
.wa-panel .wa-chain-step-line[data-filled=true]{background:var(--wa-accent)}
.wa-panel .wa-chain-step-badge{display:grid;place-items:center;width:20px;height:20px;border-radius:50%;font:600 10px/1 var(--wa-font-mono);background:var(--wa-subtle);color:var(--wa-muted);border:1px solid var(--wa-border-soft);transition:background var(--wa-t-mid),color var(--wa-t-mid),border-color var(--wa-t-mid),box-shadow var(--wa-t-mid)}
.wa-panel .wa-chain-step-node[data-state=active]{color:var(--wa-ink);font-weight:550}
.wa-panel .wa-chain-step-node[data-state=active] .wa-chain-step-badge{background:var(--wa-accent);color:var(--wa-on-accent);border-color:var(--wa-accent);box-shadow:0 0 0 3px color-mix(in srgb,var(--wa-accent) 16%,transparent)}
.wa-panel .wa-chain-step-node[data-state=done]{color:var(--wa-accent)}
.wa-panel .wa-chain-step-node[data-state=done] .wa-chain-step-badge{background:var(--wa-accent-soft);color:var(--wa-accent);border-color:color-mix(in srgb,var(--wa-accent) 28%,var(--wa-border-soft))}
.wa-panel .wa-chain-step-node[data-state=running]{color:var(--wa-info);font-weight:550}
.wa-panel .wa-chain-step-node[data-state=running] .wa-chain-step-badge{background:var(--wa-info);color:#fff;border-color:var(--wa-info);animation:wa-pulse-ring 2s ease-in-out infinite}
@container wa-interactions (max-width:1000px){.wa-panel .wa-interaction-auto-grid{grid-template-columns:minmax(0,1fr);gap:24px}.wa-panel .wa-interaction-auto-status{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px;padding:18px 20px}.wa-panel .wa-interaction-auto-status>div{margin:0}}
@container wa-interactions (max-width:680px){.wa-panel .wa-interaction-auto{padding:20px 16px}.wa-panel .wa-interaction-auto-heading{align-items:flex-start}.wa-panel .wa-interaction-auto-fields{grid-template-columns:repeat(2,minmax(0,1fr))}.wa-panel .wa-interaction-auto-status{grid-template-columns:minmax(0,1fr);gap:16px}.wa-panel .wa-interaction-auto-status>div{padding-bottom:12px;border-bottom:1px solid var(--wa-border-soft)}.wa-panel .wa-chain-stepper{width:100%;justify-content:space-between;border-radius:var(--wa-radius-sm)}.wa-panel .wa-chain-step-line{width:12px;margin:0 4px}}
.wa-panel .wa-interaction-workspace{display:grid;grid-template-columns:minmax(240px,290px) minmax(0,1fr);gap:28px;align-items:start}
.wa-panel .wa-interaction-setup{padding:20px;border:1px solid var(--wa-border-soft);border-radius:var(--wa-radius);background:var(--wa-surface);box-shadow:var(--wa-shadow-card);min-width:0}
.wa-panel .wa-interaction-step{display:flex;align-items:center;gap:10px;margin-bottom:18px}
.wa-panel .wa-interaction-step>span:first-child{font:600 10.5px/1 var(--wa-font-mono);color:var(--wa-accent);background:var(--wa-accent-soft);padding:4px 7px;border-radius:5px;border:1px solid color-mix(in srgb,var(--wa-accent) 18%,transparent)}
.wa-panel .wa-interaction-step h3{font-size:13.5px;font-weight:600;margin:0;flex:1}
.wa-panel .wa-interaction-setup fieldset{padding:0;margin:0;min-width:0;border:0}
.wa-panel .wa-interaction-setup legend{position:absolute;width:1px;height:1px;padding:0;overflow:hidden;clip-path:inset(50%);white-space:nowrap;border:0}
.wa-panel .wa-interaction-setup fieldset>label{margin:16px 0}
.wa-panel .wa-interaction-choice{display:flex;padding:3px;background:var(--wa-subtle);border:1px solid var(--wa-border-soft);border-radius:var(--wa-radius-sm);gap:2px;margin-bottom:18px}
.wa-panel .wa-interaction-choice button{flex:1;min-width:0;background:transparent;border:1px solid transparent;border-radius:6px;color:var(--wa-muted);font:500 12px/1.5 var(--wa-font-body);padding:7px 4px;cursor:pointer;transition:background var(--wa-t-fast),color var(--wa-t-fast),border-color var(--wa-t-fast),box-shadow var(--wa-t-fast)}
.wa-panel .wa-interaction-choice button:hover:not(:disabled){color:var(--wa-ink)}
.wa-panel .wa-interaction-choice button[aria-pressed=true]{background:var(--wa-surface);color:var(--wa-accent);font-weight:600;border-color:var(--wa-border-soft);box-shadow:var(--wa-shadow)}
.wa-panel .wa-interaction-choice button:disabled{cursor:default;opacity:.6}
.wa-panel .wa-interaction-fields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px;margin:18px 0}
.wa-panel .wa-interaction-comment-options{border-top:1px solid var(--wa-border-soft);padding-top:18px;margin-top:20px}
.wa-panel .wa-interaction-comment-options>label{margin-bottom:16px}
.wa-panel .wa-interaction-preview{min-width:0;padding:22px 24px;border:1px solid var(--wa-border-soft);border-radius:var(--wa-radius);background:var(--wa-surface);box-shadow:var(--wa-shadow-card)}
.wa-panel .wa-interaction-round-meta{display:flex;gap:12px;align-items:baseline;flex-wrap:wrap;font-size:12px}
.wa-panel .wa-interaction-round-meta>span{font-size:11px;color:var(--wa-muted)}
.wa-panel .wa-interaction-row{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,.95fr);gap:22px;padding:20px 14px;margin:0 -14px;border-bottom:1px solid var(--wa-border-soft);border-left:3px solid transparent;border-radius:var(--wa-radius-sm);opacity:.65;transition:opacity var(--wa-t-fast),background var(--wa-t-fast),border-color var(--wa-t-fast)}
.wa-panel .wa-interaction-row.is-selected{opacity:1;border-left-color:var(--wa-accent);background:color-mix(in srgb,var(--wa-accent-soft) 22%,transparent)}
.wa-panel .wa-interaction-original,.wa-panel .wa-interaction-response{min-width:0}
.wa-panel .wa-interaction-original header{display:flex;align-items:flex-start;justify-content:space-between;gap:8px}
.wa-panel .wa-interaction-original .wa-wb-check{margin:0}
.wa-panel .wa-interaction-original strong{font-size:13px;font-weight:600}
.wa-panel .wa-interaction-original time{display:block;font-size:11px;color:var(--wa-muted);margin-top:3px}
.wa-panel .wa-interaction-post-text,.wa-panel .wa-interaction-comment-text{font-size:13px;line-height:1.85;white-space:pre-wrap;overflow-wrap:anywhere;margin:14px 0}
.wa-panel .wa-interaction-original small{font-size:11px;color:var(--wa-muted);line-height:1.7;overflow-wrap:anywhere}
.wa-panel .wa-interaction-identity{font-size:11px;color:var(--wa-muted);margin-top:10px}
.wa-panel .wa-interaction-identity summary{cursor:pointer;margin-bottom:6px}
.wa-panel .wa-interaction-identity .wa-btn{display:block;margin-top:6px}
.wa-panel .wa-interaction-response textarea{min-height:96px;background:var(--wa-subtle);font-size:13px}
.wa-panel .wa-interaction-response>label{color:var(--wa-muted)}
.wa-panel .wa-interaction-comment-text{border-left:2px solid var(--wa-accent);padding-left:14px;margin-top:0}
.wa-panel .wa-interaction-receipts{display:flex;flex-wrap:wrap;gap:8px;animation:wa-reveal-down var(--wa-t-fast) var(--wa-ease-out) both}
.wa-panel .wa-interaction-receipt{font-size:11px;padding:5px 9px;border-radius:6px;background:var(--wa-subtle);color:var(--wa-muted);overflow-wrap:anywhere;border:1px solid var(--wa-border-soft)}
.wa-panel .wa-interaction-receipt:is(.is-succeeded,.is-existing){background:var(--wa-success-soft);color:var(--wa-success);border-color:color-mix(in srgb,var(--wa-success) 18%,transparent)}
.wa-panel .wa-interaction-receipt:is(.is-unknown,.is-rejected){background:var(--wa-warning-soft);color:var(--wa-warning);border-color:color-mix(in srgb,var(--wa-warning) 18%,transparent)}
.wa-panel .wa-interaction-execute{border-top:1px solid var(--wa-border-soft);margin-top:24px;padding:22px 0 0}
.wa-panel .wa-interaction-execute .wa-interaction-step{margin-bottom:10px}
.wa-panel .wa-interaction-counts{font-size:12px;line-height:2;color:var(--wa-muted)}
.wa-panel .wa-interaction-counts strong{font-variant-numeric:tabular-nums;color:var(--wa-ink)}
.wa-panel .wa-interaction-history{margin-top:36px;padding-top:22px;border-top:1px solid var(--wa-border-soft)}
.wa-panel .wa-interaction-history-row{position:relative;display:grid;grid-template-columns:155px minmax(140px,1fr) 80px 95px 160px;width:100%;align-items:center;gap:14px;padding:14px 16px;text-align:left;background:transparent;border:0;border-bottom:1px solid var(--wa-border-soft);border-radius:var(--wa-radius-sm);color:var(--wa-ink);font:12px/1.7 var(--wa-font-body);cursor:pointer;transition:background var(--wa-t-fast)}
.wa-panel .wa-interaction-history-row:hover{background:var(--wa-subtle)}
.wa-panel .wa-interaction-history-row.is-selected{background:var(--wa-accent-soft);box-shadow:inset 3px 0 var(--wa-accent)}
.wa-panel .wa-interaction-history-row time,.wa-panel .wa-interaction-history-row>span,.wa-panel .wa-interaction-history-row small{font-size:11px;color:var(--wa-muted)}
@container wa-interactions (max-width:1000px){.wa-panel .wa-interaction-workspace{gap:22px;grid-template-columns:250px minmax(0,1fr)}.wa-panel .wa-interaction-row{grid-template-columns:minmax(0,1fr);gap:16px}.wa-panel .wa-interaction-history-row{grid-template-columns:135px minmax(100px,1fr) 85px}.wa-panel .wa-interaction-history-row>span:not(.wa-wb-tag),.wa-panel .wa-interaction-history-row>small{display:none}}
@container wa-interactions (max-width:680px){.wa-panel .wa-interaction-workspace{grid-template-columns:minmax(0,1fr);gap:24px}.wa-panel .wa-interaction-setup{padding:18px 16px}.wa-panel .wa-interaction-preview{padding:18px 16px}.wa-panel .wa-interaction-heading{align-items:flex-start;gap:12px}.wa-panel .wa-interaction-heading h2{font-size:20px}.wa-panel .wa-interaction-limit{max-width:80px;white-space:normal;text-align:right;line-height:1.5}.wa-panel .wa-interaction-history-row{grid-template-columns:minmax(0,1fr) auto;gap:6px 14px}.wa-panel .wa-interaction-history-row time{grid-column:1/-1}.wa-panel .wa-interaction-history-row>small{display:none}}
`;
