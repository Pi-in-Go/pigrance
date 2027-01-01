export const LUMON_CSS = `
.b2 {
  --paper:#faf9f2; --ink:#163c36; --teal:#206055; --line:#c5cfc4; --muted:#526962;
  --shadow:0 2px 5px #10291f14,0 9px 27px #10291f18;
  color-scheme:light;color:var(--ink);background:var(--paper);font:14px/1.45 -apple-system,BlinkMacSystemFont,'Helvetica Neue',sans-serif;
}
.b2 * {box-sizing:border-box}
.b2 [hidden],.b2[hidden],.b2-grid[hidden]{display:none!important}
.b2 button {appearance:none;display:inline-flex;justify-content:center;align-items:center;gap:8px;border:1px solid var(--line);border-radius:5px;padding:7px 12px;min-height:34px;cursor:pointer;color:var(--ink);background:transparent;font-family:inherit;font-size:13px;font-weight:550;line-height:1.15;white-space:nowrap;transition:background .14s,color .14s}
.b2 button:hover:not(:disabled){background:#e3ebdf;color:#123a33}
.b2 button.primary,.b2 button.primary:hover:not(:disabled){background:var(--ink);border-color:var(--ink);color:#fffef2}
.b2 button.primary:hover:not(:disabled){background:var(--teal)}
.b2 button:focus-visible,.b2 input:focus,.b2 textarea:focus,.b2 select:focus{outline:2px solid #378178;outline-offset:2px}
.b2 button:disabled{opacity:.45;cursor:default}
.b2 button[aria-pressed=true]{background:#dce9df;color:#123a33}
.b2 button svg {width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}
.b2 kbd {display:inline-block;padding:2px 4px;min-width:18px;font:10px/1.2 ui-monospace,monospace;color:inherit;border:1px solid currentColor;opacity:.55;border-radius:3px;background:transparent;box-shadow:none}
.b2-header {height:52px;display:flex;align-items:center;gap:4px;padding:0 22px;border-bottom:1px solid var(--line)}
.b2-header button {border:0;min-height:30px;color:var(--muted)}
.b2-brand {display:flex;align-items:center;gap:8px;margin-right:auto;color:var(--ink);--text:#163c36;--accent:#206055}
.b2-floor {width:100%;height:calc(100dvh - 52px);overflow:hidden}
.b2-floor {position:relative;isolation:isolate;background:#d1d9c9;container-type:inline-size}
.b2-canvas {display:block;width:100%;height:100%;cursor:default;touch-action:none;outline:none}
.b2-canvas:not(.b2-look) ~ :is(.b2-reticle,.b2-target) {display:none}
.b2-floor:has(.b2-canvas.b2-look) {cursor:none}
.b2-floor:has(.b2-canvas.b2-look) .b2-canvas {cursor:none}
.b2-floor:has(.b2-canvas.b2-look) :is(.b2-actions,.b2-dock,.b2-directory,.b2-location,.b2-bar,.b2-target){pointer-events:none}
.b2-location,.b2-actions,.b2-dock,.b2-directory,.b2-hint,.b2-reticle,.b2-target,.b2-toast,.b2-failure {position:absolute;align-items:center;display:flex}
.b2-location,.b2-actions,.b2-directory,.b2-dock {background:#faf9f2f5;box-shadow:var(--shadow);border:1px solid #fffefa99;border-radius:8px;padding:5px;gap:3px}
.b2-location {top:20px;left:22px;padding:6px 14px 6px 6px;gap:12px;max-width:46%}
.b2-number {display:grid;place-items:center;background:var(--ink);color:#f4f2dc;border-radius:4px;width:39px;flex:none;height:32px;font:20px Georgia,serif}
.b2-location strong {overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:15px;letter-spacing:-.015em}
.b2-location span {border-left:1px solid var(--line);padding-left:12px;color:var(--muted);white-space:nowrap;font-size:12px}
.b2-actions {top:20px;right:22px}
.b2-actions button,.b2-dock button,.b2-directory button,.b2-tabs button {border:none}
.b2-actions button:nth-child(2) span {display:none}
.b2-dock {bottom:23px;right:22px;padding:7px;gap:6px}
.b2-dock button {min-height:38px;padding:8px 14px}
.b2-dock button[aria-pressed=true] {background:#f4dfbb;color:#854412}
.b2-hint {bottom:9px;left:50%;transform:translateX(-50%);white-space:pre;font:11px ui-monospace,monospace;color:#fffef1;text-shadow:0 1px 3px #0a342c;background:#123931b8;border-radius:4px;padding:3px 9px;pointer-events:none}
.b2-bar {position:absolute;z-index:3;left:50%;bottom:42px;transform:translateX(-50%);width:min(540px,42%);display:grid;gap:8px}
.b2-bar .b2-row {flex-wrap:nowrap;padding:6px;border-radius:12px;background:#faf9f2f5;box-shadow:var(--shadow);border:1px solid #fffefa99}
.b2-bar input {border:0;background:transparent;font-size:15px;min-width:0}
.b2 .b2-bar input:focus {outline:none}
.b2-bar .b2-row:focus-within {outline:2px solid #378178}
.b2 button.b2-mic {flex:none;height:40px;padding:0 12px;border:0;border-radius:8px;background:var(--ink);color:#fffef2}
.b2 button.b2-mic:hover:not(:disabled) {background:var(--teal);color:#fffef2}
.b2 button.b2-mic[data-state=listening] {background:#b23b2c;box-shadow:0 0 0 calc(3px + 14px*var(--level,0)) #b23b2c44}
.b2 button.b2-mic:is([data-state=starting],[data-state=thinking]) {opacity:.6}
.b2 button.b2-icon {flex:none;border:0;padding:0;width:36px}
.b2-caption {justify-self:center;max-width:100%;max-height:30vh;overflow:auto;padding:10px 15px;border-radius:10px;background:#103b32f0;color:#fffef2;box-shadow:var(--shadow);font-size:15px;text-align:center}
.b2-caption .b2-you-said {color:#b9d6c4;font-size:13px}
.b2-caption .b2-you-said + p {margin-top:4px}
.b2-directory {left:22px;bottom:23px;max-width:calc(29% - 34px);overflow:auto;scrollbar-width:thin}
.b2-transfers {position:absolute;left:22px;top:84px;max-width:calc(50% - 80px);max-height:38%;overflow:auto;display:grid;gap:6px}
.b2-transfers .b2-row {border-radius:6px;background:#faf9f2f5;box-shadow:var(--shadow);padding:6px 8px 6px 13px;flex-wrap:nowrap;justify-content:space-between;font-size:13px}
.b2-transfers span {white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.b2-transfers button {min-height:30px;padding:5px 9px}
.b2-floor:has(.b2-canvas.b2-look) .b2-transfers {pointer-events:none}
.b2-directory:empty,.b2-toast:empty,.b2-target:empty {display:none}
.b2 button.b2-person {gap:10px;justify-content:flex-start;padding:5px 10px 5px 5px;text-align:left;min-width:0}
.b2-directory button.b2-person {flex-shrink:0;max-width:142px}
.b2-person>span:not(.b2-photo) {min-width:0;display:grid;gap:2px;line-height:1.15}
.b2-person strong,.b2-person small {text-overflow:ellipsis;overflow:hidden;white-space:nowrap}
.b2 small {font-size:11px;font-weight:450;color:var(--muted);white-space:nowrap}
.b2-person[data-status=Approval],.b2-person[data-status=Blocked],.b2-warning {background:#f6e8c8}
.b2-person[data-status=Running] small {color:#087458;font-weight:650}
.b2-photo {background:#e3e7d9;border-radius:4px;display:grid;place-items:center;width:34px;aspect-ratio:1;flex:none;overflow:hidden}
.b2-photo canvas {width:100%;image-rendering:pixelated}
.b2-reticle,.b2-target,.b2-failure,.b2-toast {pointer-events:none;left:50%;top:50%;transform:translate(-50%,-50%)}
.b2-reticle {width:7px;height:7px;border-radius:50%;border:1px solid #17312980;box-shadow:0 1px 3px #12372d73;background:#fffef1de}
.b2-target,.b2-toast,.b2-failure {border-radius:5px;color:var(--paper);background:#103b32e8;box-shadow:var(--shadow);padding:9px 15px;font-weight:500;font-size:13px;text-align:center}
.b2-target {top:calc(50% + 33px);max-width:60%;text-wrap:balance}
.b2-floor:has(.b2-drawer:not([hidden])) :is(.b2-target,.b2-reticle){display:none}
.b2-people + .b2-row button{flex:1;padding-inline:8px}
.b2-modal .b2-row button.b2-close{flex:none}
.b2-modal .cast-picker {flex:none}
.b2-modal .cast-picker button[aria-pressed=true] {border-color:var(--ink)}
.b2-modal .cast-suits button {height:24px;min-height:0;padding:0;border:0}
.b2-modal .cast-suits button:hover:not(:disabled) {outline:1px solid var(--ink);outline-offset:1px}
.b2-modal .cast-heads button {display:grid;justify-items:center;gap:4px;padding:7px 0;font-size:12px}
@media(max-height:800px){.b2 .b2-modal[open]{gap:10px;padding:14px 22px}.b2 .b2-modal textarea{height:48px}.b2 .cast-picker{gap:6px}.b2 .cast-heads canvas{width:46px}}
.b2-toast {top:104px;z-index:4;max-width:80%;overflow-wrap:anywhere}
.b2-modal,.b2-drawer {color:var(--ink);background:var(--paper);border:1px solid #c8d1c4;border-radius:10px;box-shadow:0 26px 90px #0b211d38,0 3px 10px #163c362b;overflow:auto;text-align:left}
.b2-modal[open] {display:flex;flex-direction:column;gap:16px;position:fixed;inset:0;margin:auto;padding:22px 26px 26px;max-height:calc(100dvh - 40px);width:min(490px,94vw);height:fit-content}
.b2-modal::backdrop {background:#102c2866;backdrop-filter:blur(5px)}
.b2 h2 {font:normal 31px/1.05 Georgia,serif;letter-spacing:-.035em;margin:0;color:var(--ink);overflow-wrap:anywhere}
.b2 p {margin:0;line-height:1.55;white-space:pre-wrap;overflow-wrap:anywhere}
.b2-code,.b2 label {font:600 10px/1.5 ui-monospace,monospace;color:var(--muted);letter-spacing:.115em;text-transform:uppercase}
.b2 label {display:grid;gap:6px;min-width:0}
.b2 input,.b2 textarea,.b2 select {appearance:auto;width:100%;border:1px solid #b9c7bb;border-radius:4px;background:#fffef8;color:var(--ink);padding:9px 10px;font:14px/1.4 system-ui;letter-spacing:normal;outline:none;resize:vertical}
.b2 input::placeholder,.b2 textarea::placeholder {color:#687a73}
.b2-modal>.primary {min-height:40px}
.b2-fields,.b2-people {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.b2-people {max-height:40vh;overflow:auto;flex:none}
.b2-row {display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.b2 button.b2-close {margin-left:auto;border:0;padding:0;width:30px;min-height:30px;font:22px/1 system-ui;color:var(--muted)}
.b2-drawer {display:flex;flex-direction:column;position:absolute;right:20px;top:82px;bottom:96px;width:min(410px,calc(100% - 40px));z-index:2;padding:20px;gap:14px;min-height:260px}
.b2-profile {gap:14px;flex-wrap:nowrap}
.b2-profile .b2-photo {width:58px}
.b2-profile>div {min-width:0;flex:1}
.b2-profile h2 {font-size:25px}
.b2-profile small {font-size:13px;white-space:normal;overflow-wrap:anywhere}
.b2-tabs {border-block:1px solid var(--line);padding:7px 0;gap:4px}
.b2-tabs button:last-child {margin-left:auto}
.b2-history {flex:1;overflow:auto;min-height:60px;font-size:13px;scrollbar-width:thin}
.b2-history section {margin:0 0 12px}
.b2-empty {text-align:center;padding:32px 0;color:var(--muted)}
.b2-warning {padding:10px;border-radius:4px;margin-bottom:12px}
.b2 pre {margin:6px 0;padding:10px;background:#e7ece3;color:var(--ink);font:12px/1.5 ui-monospace,monospace;white-space:pre-wrap;overflow:auto;overflow-wrap:anywhere;max-height:36vh}
.b2 .b2-stage{min-height:30px;padding:5px 11px;font-size:12px;background:#dcebe0;border:0}
.b2 .b2-stage[data-status=paused]{background:#f6e8c8}
.b2 .b2-stage[data-status=ready]{background:var(--ink);color:#fffef2}
.b2 button.b2-you{padding:5px 12px;background:#dcebe0}
.b2-models{display:grid;gap:6px;max-height:44vh;overflow:auto}
.b2-settings,.b2-list{display:grid;grid-template-columns:minmax(0,1fr);gap:12px;min-width:0}
.b2-list{gap:4px}
.b2-list .b2-row{justify-content:space-between;flex-wrap:nowrap;min-height:40px;border-bottom:1px solid var(--line)}
.b2-list .b2-row>span{display:grid;min-width:0}
.b2-settings .b2-tabs button:last-child{margin-left:0}
.b2-settings .b2-person{display:flex;align-items:center;gap:10px;min-width:0}
.b2-settings .b2-person button{margin-left:auto;flex:none}
.b2-settings .b2-people{max-height:none}
.b2 .b2-list small,.b2 .cast-picker>small{overflow-wrap:anywhere;white-space:normal}
.b2-list summary{cursor:pointer;padding:6px 0}
.b2-row>label{flex:1;min-width:0}
.b2-settings a,.b2-said a{color:var(--teal);overflow-wrap:anywhere}
.b2-said{min-height:60px;user-select:text}
.b2-modal>.b2-tabs button:last-child{margin-left:0}
.b2-models summary{display:flex;align-items:center;gap:8px;padding:6px 2px;cursor:pointer;font-weight:600}
.b2-models summary small{margin-left:auto}
.b2-models summary input{width:15px;height:15px;margin:0;accent-color:var(--ink)}
.b2 .b2-models label.cast-check{padding:4px 0 4px 23px}
.b2 .b2-rooms{min-width:0;border:none;padding:4px 2px}
.b2 .b2-rooms span{padding:0;border:0}
.b2-rooms-list{display:grid;gap:8px;overflow:auto;max-height:29vh;flex:none}
.b2 .b2-rooms-list button {justify-content:flex-start;white-space:normal;text-align:left;overflow-wrap:anywhere}
.b2-modal:has(.b2-games)[open] {width:min(860px,94vw)}
.b2-modal:has(.b2-settings)[open] {width:min(640px,94vw)}
.b2-games {display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:14px;overflow:auto;max-height:60vh}
.b2-game {display:grid;gap:6px;align-content:start;min-width:0}
.b2-game strong {font-size:15px;overflow-wrap:anywhere}
.b2-poster {display:block;width:100%;aspect-ratio:16/9;border-radius:6px;background:#123b33}
.b2-team {display:grid;gap:6px;overflow:auto;max-height:34vh}
.b2 .b2-team small {white-space:normal}
.b2-modal:has(.b2-found)[open] {width:min(680px,94vw)}
.b2-found {display:grid;gap:18px;overflow:auto;max-height:56vh}
.b2-found section {display:grid;gap:6px;padding-bottom:14px;border-bottom:1px solid var(--line)}
.b2-found .b2-row {flex-wrap:nowrap;padding:6px 0}
.b2-found .b2-row>span {display:grid;flex:1;min-width:0}
.b2-found small {white-space:normal;overflow-wrap:anywhere}
.b2-found a {color:var(--teal);font-size:13px;flex:none}
.b2-staff {display:grid;gap:12px;min-width:0}
.b2-modal:has(.b2-staff)[open] {width:min(820px,94vw)}
.b2-staff .b2-games {grid-template-columns:repeat(auto-fit,minmax(200px,1fr));max-height:none}
.b2-staff .b2-game p {font-size:13px;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:6;overflow:hidden}
.b2-ask {justify-content:space-between}
.b2-about {display:grid;gap:8px;max-height:45%;overflow:auto;flex:none;font-size:13px}
.b2-list .b2-row {flex-wrap:nowrap}
.b2-list .b2-row>span {flex:1}
.b2-list .b2-row>a {flex:none;font-size:13px}
.b2 .b2-state {color:#7a4b12}
.b2-settings progress {width:100%;accent-color:var(--teal)}
.b2 .b2-tabs button{font-size:12px;padding-inline:8px}
.b2-play {background:var(--ink);color:var(--paper);padding:10px;text-align:center;border-radius:4px}
.b2-warning{overflow-wrap:anywhere}
.b2 .b2-modal[open]>* {flex-shrink:0}
@container (max-width:1190px){.b2-actions button:not(.primary) span{display:none}}
@container (max-width:1000px){.b2-hint,.b2-location>span{display:none}.b2-bar{bottom:86px;width:min(540px,calc(100% - 24px))}.b2-directory{max-width:calc(100% - 200px)}.b2-drawer{bottom:150px}.b2-dock button :is(span,kbd){display:none}}
@container (max-width:770px){.b2 button kbd,.b2-location>span,.b2-actions button span{display:none}.b2-location,.b2-directory{left:10px}.b2-actions,.b2-dock{right:10px}.b2-location{max-width:46%}.b2-transfers{max-width:calc(100% - 44px)}}
@media(max-width:640px){.b2-header{padding:0 8px}.b2-modal[open]{padding:14px;gap:10px}.b2-profile{gap:7px}.b2-drawer{padding:12px}.b2-tabs button{padding:6px}}
`;
