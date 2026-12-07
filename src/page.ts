// Page shell + stylesheet. Follows the T3 html_render contract: no page
// background, no outer card/padding/banner, theme variables only, fluid width,
// fixed chart heights, no vh units.

import { esc } from "./format.ts";

export const CSS = `
html,body{margin:0}
.tv{font-family:var(--font-sans,system-ui,sans-serif);color:var(--foreground);font-size:13px;line-height:18px;font-variant-numeric:tabular-nums;-webkit-font-smoothing:antialiased}
.tv *{box-sizing:border-box}
.tv-c1{--c:var(--chart-1)}.tv-c2{--c:var(--chart-2)}.tv-c3{--c:var(--chart-3)}.tv-c4{--c:var(--chart-4)}.tv-c5{--c:var(--chart-5)}.tv-c6{--c:var(--chart-6)}
.tv-fade{opacity:.35}
.tv-note{margin-top:10px;font-size:12px;line-height:16px;color:var(--muted-foreground)}
.tv-legend{display:flex;flex-wrap:wrap;gap:4px 16px;margin-bottom:10px;font-size:12px;line-height:16px;color:var(--muted-foreground)}
.tv-sw{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:6px;vertical-align:-1px;background:var(--c)}
.tv-hbar{display:grid;grid-template-columns:fit-content(38%) minmax(0,1fr) max-content;column-gap:10px;row-gap:8px;align-items:center}
.tv-hl{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.tv-on{font-weight:600}
.tv-off{color:var(--muted-foreground)}
.tv-ht{position:relative;display:flex;flex-direction:column;gap:2px}
.tv-lane{position:relative;height:var(--lane)}
.tv-bar{position:absolute;top:0;bottom:0;border-radius:3px;background:var(--c)}
.tv-dim{background:color-mix(in srgb,var(--muted-foreground) 28%,transparent)}
.tv-zero{position:absolute;top:-4px;bottom:-4px;width:1px;background:var(--border)}
.tv-hv{display:flex;flex-direction:column;gap:2px;text-align:right;white-space:nowrap}
.tv-hv>span{height:var(--lane);line-height:var(--lane)}
.tv-multi .tv-hv{font-size:11px}
.tv-vbar{display:grid;column-gap:6px;align-items:end;border-bottom:1px solid var(--border)}
.tv-vcol{display:flex;flex-direction:column;align-items:center;justify-content:flex-end;height:100%;min-width:0}
.tv-vval{font-size:12px;line-height:16px;margin-bottom:4px;white-space:nowrap}
.tv-vb{width:min(72%,56px);border-radius:3px 3px 0 0;background:var(--c)}
.tv-vb.tv-dim{background:color-mix(in srgb,var(--muted-foreground) 28%,transparent)}
.tv-vx{display:grid;column-gap:6px;margin-top:6px;font-size:12px;line-height:16px;color:var(--muted-foreground)}
.tv-vx>span{text-align:center;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.tv-vx>.tv-on{color:var(--foreground)}
.tv-line{display:grid;grid-template-columns:auto minmax(0,1fr) auto;column-gap:10px;padding-top:6px}
.tv-ya,.tv-plot,.tv-ends{position:relative}
.tv-ya{font-size:11px}
.tv-ya>span{position:absolute;right:0;transform:translateY(-50%);line-height:14px;color:var(--muted-foreground);white-space:nowrap}
.tv-plot svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
.tv-grid{stroke:var(--border);stroke-width:1;vector-effect:non-scaling-stroke}
.tv-grid0{stroke:var(--muted-foreground)}
.tv-ln{fill:none;stroke:var(--c);stroke-width:2;vector-effect:non-scaling-stroke;stroke-linejoin:round;stroke-linecap:round}
.tv-ln.tv-bold{stroke-width:3}
.tv-area{fill:var(--c);opacity:.12;stroke:none}
.tv-dot{position:absolute;width:16px;height:16px;margin:-8px 0 0 -8px;border-radius:50%;background:radial-gradient(circle,var(--c) 0 3.5px,var(--tv-bg,var(--background)) 3.6px 5.5px,transparent 5.6px)}
.tv-dot.tv-quiet{background:none}
.tv-dot:hover{z-index:5;background:radial-gradient(circle,var(--c) 0 5px,var(--tv-bg,var(--background)) 5.1px 7px,transparent 7.1px)}
[data-tip]:hover::after{content:attr(data-tip);position:absolute;left:50%;bottom:calc(100% + 2px);transform:translateX(-50%);z-index:10;pointer-events:none;white-space:nowrap;font:500 12px/16px var(--font-sans,system-ui,sans-serif);color:var(--popover-foreground,var(--foreground));background:var(--popover,var(--card));border:1px solid var(--border);border-radius:6px;padding:4px 8px;box-shadow:0 4px 14px color-mix(in srgb,var(--foreground) 14%,transparent)}
.tv-tipdown:hover::after{bottom:auto;top:calc(100% + 2px)}
.tv-tipr:hover::after{left:0;transform:none}
.tv-tipl:hover::after{left:auto;right:0;transform:none}
.tv-toggles label{cursor:pointer;user-select:none;display:inline-flex;align-items:center;border-radius:4px;padding:0 2px}
.tv-toggles input{position:absolute;opacity:0;pointer-events:none}
.tv-toggles label:has(input:not(:checked)){opacity:.4;text-decoration:line-through}
.tv-toggles label:has(input:focus-visible){outline:2px solid var(--ring);outline-offset:1px}
.tv-lc:has(.tv-tg1:not(:checked)) .tv-sr1,.tv-lc:has(.tv-tg2:not(:checked)) .tv-sr2,.tv-lc:has(.tv-tg3:not(:checked)) .tv-sr3,.tv-lc:has(.tv-tg4:not(:checked)) .tv-sr4,.tv-lc:has(.tv-tg5:not(:checked)) .tv-sr5,.tv-lc:has(.tv-tg6:not(:checked)) .tv-sr6{display:none}
.tv-ends{font-size:12px}
.tv-ends>span{position:absolute;left:0;transform:translateY(-50%);line-height:14px;white-space:nowrap;color:var(--c)}
.tv-ends b{font-weight:600;color:var(--foreground)}
.tv-ends>.tv-fade{opacity:1;color:var(--muted-foreground)}
.tv-ends>.tv-fade b{font-weight:500;color:var(--muted-foreground)}
.tv-legend>.tv-fade{opacity:.55}
.tv-xa{position:relative;height:16px;margin-top:6px}
.tv-xa>span{position:absolute;top:0;font-size:11px;line-height:16px;color:var(--muted-foreground);white-space:nowrap}
.tv-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px}
.tv-stat{background:var(--card);color:var(--card-foreground,var(--foreground));border:1px solid var(--border);border-radius:var(--radius);padding:16px;min-width:0}
.tv-sl{font-size:12px;line-height:16px;color:var(--muted-foreground);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.tv-sv{font-size:24px;line-height:30px;font-weight:600;margin-top:4px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;letter-spacing:-.01em}
.tv-sd{font-size:12px;line-height:16px;margin-top:2px;color:var(--muted-foreground);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tv-good{color:var(--success)}.tv-bad{color:var(--destructive)}
.tv-tw{overflow-x:auto}
.tv-t{width:100%;border-collapse:collapse}
.tv-t th{font-weight:500;font-size:12px;color:var(--muted-foreground);text-align:left;padding:6px 10px;border-bottom:1px solid var(--border);white-space:nowrap}
.tv-t td{padding:6px 10px;border-bottom:1px solid color-mix(in srgb,var(--border) 60%,transparent);white-space:nowrap;max-width:280px;overflow:hidden;text-overflow:ellipsis}
.tv-t th:first-child,.tv-t td:first-child{padding-left:2px}
.tv-t .tv-num{text-align:right}
.tv-t th.tv-sortable{cursor:pointer;user-select:none}
.tv-t th.tv-sortable:hover{color:var(--foreground)}
.tv-t th.tv-sortable:focus-visible{outline:2px solid var(--ring);outline-offset:-2px}
.tv-t th[data-dir=asc]::after{content:" ▲";font-size:9px}
.tv-t th[data-dir=desc]::after{content:" ▼";font-size:9px}
.tv-qbar{display:flex;align-items:center;gap:10px;height:30px;margin-bottom:10px}
.tv-q{width:100%;max-width:260px;height:30px;padding:0 10px;border:1px solid var(--border);border-radius:calc(var(--radius) - 2px);background:transparent;color:var(--foreground);font:inherit;outline:none}
.tv-q:focus{border-color:var(--ring)}
.tv-qn{font-size:12px;color:var(--muted-foreground)}
.tv-text{font-size:14px;line-height:22px}
.tv-text p,.tv-text ul{margin:0 0 8px}
.tv-text ul{padding-left:20px}
.tv-text h4{margin:0 0 8px;font-size:13px;line-height:20px;font-weight:600}
.tv-text>:last-child{margin-bottom:0}
.tv-text code{font-family:var(--font-mono,ui-monospace,monospace);font-size:12.5px;background:var(--code-background,var(--muted));padding:1px 5px;border-radius:4px}
.tv-tabs{position:relative}
.tv-tr{position:absolute;opacity:0;pointer-events:none}
.tv-tl{display:inline-flex;gap:2px;padding:3px;height:30px;margin-bottom:12px;border-radius:calc(var(--radius) - 2px);background:var(--muted)}
.tv-tl label{display:inline-flex;align-items:center;padding:0 12px;border-radius:calc(var(--radius) - 4px);font-size:12px;font-weight:500;color:var(--muted-foreground);cursor:pointer;user-select:none;white-space:nowrap}
.tv-tp{display:none;min-width:0}
.tv-tr:nth-of-type(1):checked~.tv-tps>.tv-tp:nth-child(1),.tv-tr:nth-of-type(2):checked~.tv-tps>.tv-tp:nth-child(2),.tv-tr:nth-of-type(3):checked~.tv-tps>.tv-tp:nth-child(3),.tv-tr:nth-of-type(4):checked~.tv-tps>.tv-tp:nth-child(4),.tv-tr:nth-of-type(5):checked~.tv-tps>.tv-tp:nth-child(5),.tv-tr:nth-of-type(6):checked~.tv-tps>.tv-tp:nth-child(6){display:block}
.tv-tr:nth-of-type(1):checked~.tv-tl>label:nth-child(1),.tv-tr:nth-of-type(2):checked~.tv-tl>label:nth-child(2),.tv-tr:nth-of-type(3):checked~.tv-tl>label:nth-child(3),.tv-tr:nth-of-type(4):checked~.tv-tl>label:nth-child(4),.tv-tr:nth-of-type(5):checked~.tv-tl>label:nth-child(5),.tv-tr:nth-of-type(6):checked~.tv-tl>label:nth-child(6){background:var(--background);color:var(--foreground);box-shadow:0 1px 2px color-mix(in srgb,var(--foreground) 12%,transparent)}
.tv-tr:nth-of-type(1):focus-visible~.tv-tl>label:nth-child(1),.tv-tr:nth-of-type(2):focus-visible~.tv-tl>label:nth-child(2),.tv-tr:nth-of-type(3):focus-visible~.tv-tl>label:nth-child(3),.tv-tr:nth-of-type(4):focus-visible~.tv-tl>label:nth-child(4),.tv-tr:nth-of-type(5):focus-visible~.tv-tl>label:nth-child(5),.tv-tr:nth-of-type(6):focus-visible~.tv-tl>label:nth-child(6){outline:2px solid var(--ring)}
.tv-report{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:20px 16px;align-items:stretch}
.tv-blk{min-width:0}
.tv-sp6{grid-column:span 6}.tv-sp4{grid-column:span 4}.tv-sp3{grid-column:span 3}.tv-sp2{grid-column:span 2}.tv-sp5{grid-column:span 5}.tv-sp1{grid-column:span 1}
.tv-card{--tv-bg:var(--card);background:var(--card);color:var(--card-foreground,var(--foreground));border:1px solid var(--border);border-radius:var(--radius);padding:16px}
.tv-card .tv-stat{background:var(--background)}
.tv-bt{margin:0 0 10px;font-size:13px;line-height:18px;font-weight:600}
@media (max-width:560px){.tv-report>.tv-blk{grid-column:1/-1}}
.tv-t tr.tv-on td{background:color-mix(in srgb,var(--primary) 12%,transparent);font-weight:600}
.tv-flow{display:block;max-width:100%;height:auto;overflow:visible}
.tv-e{fill:none;stroke:var(--muted-foreground);stroke-width:1.5}
.tv-e.tv-back{stroke-dasharray:4 4}
.tv-ah{fill:var(--muted-foreground)}
.tv-n rect{fill:var(--card);stroke:var(--border);stroke-width:1}
.tv-n text{fill:var(--card-foreground,var(--foreground));font-size:13px;font-family:var(--font-sans,system-ui,sans-serif);text-anchor:middle;dominant-baseline:central}
.tv-n-primary rect{stroke:var(--primary);fill:color-mix(in srgb,var(--primary) 14%,var(--card))}
.tv-n-success rect{stroke:var(--success);fill:color-mix(in srgb,var(--success) 14%,var(--card))}
.tv-n-warning rect{stroke:var(--warning);fill:color-mix(in srgb,var(--warning) 14%,var(--card))}
.tv-n-destructive rect{stroke:var(--destructive);fill:color-mix(in srgb,var(--destructive) 14%,var(--card))}
.tv-n-muted rect{fill:none;stroke:var(--muted-foreground);stroke-dasharray:4 3}
.tv-n-muted text{fill:var(--muted-foreground)}
.tv-cx{--c:color-mix(in srgb,var(--muted-foreground) 55%,transparent)}
.tv-muted{color:var(--muted-foreground)}
.tv-fr{display:grid;grid-template-columns:auto minmax(0,1fr);column-gap:10px}
.tv-fr>.tv-ya,.tv-fr>.tv-plot{position:relative}
.tv-xt{font-size:11px;line-height:16px;margin-top:2px;color:var(--muted-foreground);text-align:right;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tv-col{position:absolute;background:var(--c)}
.tv-col.tv-top{border-radius:3px 3px 0 0}
.tv-col.tv-neg{border-radius:0 0 3px 3px}
.tv-col.tv-dim{background:color-mix(in srgb,var(--muted-foreground) 28%,transparent)}
.tv-col:hover,.tv-seg:hover,.tv-hc:hover{filter:brightness(1.12);z-index:4}
.tv-hb{box-shadow:inset -1px 0 0 var(--tv-bg,var(--background))}
.tv-col.tv-over{background:color-mix(in srgb,var(--c) 55%,transparent)}
.tv-cv{position:absolute;transform:translateX(-50%);font-size:12px;line-height:16px;white-space:nowrap;pointer-events:none}
.tv-cvs{font-size:11px;color:var(--muted-foreground)}
.tv-seg{border-radius:0}
.tv-seg:first-child{border-radius:3px 0 0 3px}
.tv-seg.tv-segl{border-radius:0 3px 3px 0}
.tv-seg:first-child.tv-segl{border-radius:3px}
.tv-mkv{position:absolute;top:-4px;bottom:-4px;width:0;border-left:1.5px dashed var(--muted-foreground);z-index:2;pointer-events:none}
.tv-lmk{display:inline-flex;align-items:center}
.tv-swm{display:inline-block;width:0;height:12px;border-left:1.5px dashed var(--muted-foreground);margin:0 7px 0 4px}
.tv-mky{position:absolute;left:0;right:0;height:0;border-top:1.5px dashed var(--muted-foreground);pointer-events:none;z-index:2}
.tv-mky>span{position:absolute;right:0;bottom:2px;font-size:11px;line-height:14px;color:var(--muted-foreground);background:var(--tv-bg,var(--background));padding:0 4px;border-radius:3px;white-space:nowrap}
.tv-mkx{position:absolute;top:0;bottom:0;width:0;border-left:1.5px dashed var(--muted-foreground);pointer-events:none;z-index:2}
.tv-band{position:absolute;top:0;bottom:0;background:color-mix(in srgb,var(--muted-foreground) 13%,transparent);pointer-events:none}
.tv-mkh{position:relative}
.tv-mkh>span{position:absolute;font-size:11px;line-height:14px;color:var(--muted-foreground);white-space:nowrap;padding-left:4px;border-left:1.5px dashed var(--muted-foreground)}
.tv-mkh>span.tv-mkr{padding:0 4px 0 0;border-left:0;border-right:1.5px dashed var(--muted-foreground)}
.tv-mkh>.tv-yt{left:0;top:0;border:0;padding:0}
.tv-sarea{fill:var(--c);opacity:.82;stroke:none}
.tv-ln.tv-lnthin{stroke-width:1.25}
.tv-pt{position:absolute;width:14px;height:14px;margin:-7px 0 0 -7px;border-radius:50%;background:radial-gradient(circle,var(--c) 0 4px,transparent 4.6px);opacity:.9}
.tv-pt.tv-ptsm{background:radial-gradient(circle,var(--c) 0 2.6px,transparent 3.2px);opacity:.65}
.tv-pt.tv-pton{background:radial-gradient(circle,var(--c) 0 5.5px,var(--tv-bg,var(--background)) 5.6px 7px,transparent 7.1px);opacity:1;z-index:3}
.tv-pt:hover{z-index:5;opacity:1;background:radial-gradient(circle,var(--c) 0 5px,var(--tv-bg,var(--background)) 5.1px 7px,transparent 7.1px)}
.tv-ptl{position:absolute;transform:translate(7px,-50%);font-size:11px;line-height:14px;white-space:nowrap;color:var(--muted-foreground);pointer-events:none}
.tv-ptl.tv-ptl-l{transform:translate(calc(-100% - 7px),-50%)}
.tv-ptl.tv-on{color:var(--foreground)}
.tv-hm{display:grid;gap:2px;align-items:center}
.tv-hmc{font-size:11px;color:var(--muted-foreground);overflow:hidden;white-space:nowrap;text-overflow:ellipsis;height:18px;line-height:18px}
.tv-hmh{font-size:11px;line-height:18px;height:18px;color:var(--muted-foreground);white-space:nowrap;overflow:visible;text-align:left}
.tv-hml{font-size:12px;line-height:16px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;padding-right:8px}
.tv-hc{position:relative;display:block;height:var(--ch);border-radius:3px;font-style:normal;font-size:11px;line-height:var(--ch);text-align:center;color:var(--foreground);background:color-mix(in srgb,var(--chart-1) var(--t),var(--tv-bg,var(--background)))}
.tv-hc.tv-hneg{background:color-mix(in srgb,var(--chart-2) var(--t),var(--tv-bg,var(--background)))}
.tv-hc.tv-hhi{color:var(--tv-bg,var(--background))}
.tv-hc.tv-hnull{background:repeating-linear-gradient(45deg,transparent 0 3px,color-mix(in srgb,var(--border) 70%,transparent) 3px 4px)}
.tv-hk{display:flex;align-items:center;gap:8px;margin-top:10px;font-size:11px;line-height:16px;color:var(--muted-foreground)}
.tv-hk>i{display:block;width:140px;height:8px;border-radius:4px}
.tv-hks{background:linear-gradient(to right,color-mix(in srgb,var(--chart-1) 8%,var(--tv-bg,var(--background))),var(--chart-1))}
.tv-hkd{background:linear-gradient(to right,var(--chart-2),color-mix(in srgb,var(--chart-2) 8%,var(--tv-bg,var(--background))),color-mix(in srgb,var(--chart-1) 8%,var(--tv-bg,var(--background))),var(--chart-1))}
.tv-img{position:relative;margin:0;max-width:100%;overflow:hidden;border-radius:var(--radius);background:var(--muted)}
.tv-img.tv-sq{border-radius:0}.tv-img.tv-circ{border-radius:50%}
.tv-img img,.tv-img canvas{display:block;width:100%;height:100%;object-fit:cover}
.tv-img canvas{position:absolute;inset:0;display:none;image-rendering:pixelated}
.tv-img.tv-pxon canvas{display:block}.tv-img.tv-pxon img{visibility:hidden}
.tv-img img.tv-imf{position:absolute;max-width:none;object-fit:fill}
.tv-ring::after{content:"";position:absolute;inset:0;border-radius:inherit;box-shadow:inset 0 0 0 2px var(--rc);pointer-events:none}
.tv-duo{background:var(--chart-1)}
.tv-duo img,.tv-duo canvas{filter:grayscale(1) contrast(1.08);mix-blend-mode:luminosity}
.tv-el{font-size:11px;fill:var(--muted-foreground);text-anchor:middle;dominant-baseline:central;paint-order:stroke;stroke:var(--tv-bg,var(--background));stroke-width:4px;stroke-linejoin:round}
`
  .trim()
  .replace(/\n/g, "");

/** Fixed, tested runtime for sortable/filterable tables. The model never writes JS. */
export const RUNTIME = `(()=>{for(const f of document.querySelectorAll(".tv-px")){const im=f.querySelector("img"),cv=f.querySelector("canvas");if(!im||!cv)continue;const go=()=>{const iw=im.naturalWidth,ih=im.naturalHeight;if(!iw||!ih)return;const ar=+f.dataset.ar||iw/ih,n=+f.dataset.px||48;cv.width=n;cv.height=Math.max(1,Math.round(n/ar));let sw=iw,sh=ih;if(iw/ih>ar)sw=ih*ar;else sh=iw/ar;let sx=(iw-sw)/2,sy=(ih-sh)/2;const cr=(f.dataset.crop||"").split(",").map(Number);if(cr.length===4&&cr.every(isFinite)){sx=cr[0]*iw;sy=cr[1]*ih;sw=cr[2]*iw;sh=cr[3]*ih}const x=cv.getContext("2d");x.imageSmoothingEnabled=true;x.imageSmoothingQuality="high";x.drawImage(im,sx,sy,sw,sh,0,0,cv.width,cv.height);f.classList.add("tv-pxon")};im.complete?go():im.addEventListener("load",go)}for(const t of document.querySelectorAll(".tv-t[data-sort]")){const b=t.tBodies[0],hs=[...t.querySelectorAll("th")];hs.forEach((th,j)=>{const go=()=>{const d=th.dataset.dir==="asc"?"desc":"asc";for(const h of hs){delete h.dataset.dir;h.removeAttribute("aria-sort")}th.dataset.dir=d;th.setAttribute("aria-sort",d==="asc"?"ascending":"descending");const k=r=>{const c=r.cells[j];return c&&c.dataset.n!==undefined?+c.dataset.n:(c?c.textContent:"")};const rows=[...b.rows].sort((x,y)=>{const a=k(x),z=k(y);const v=typeof a==="number"&&typeof z==="number"?a-z:String(a).localeCompare(String(z),undefined,{numeric:true});return d==="asc"?v:-v});for(const r of rows)b.appendChild(r)};th.addEventListener("click",go);th.addEventListener("keydown",e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();go()}})})}for(const q of document.querySelectorAll(".tv-q")){const box=q.closest(".tv-qbar").nextElementSibling,t=box&&box.querySelector(".tv-t"),n=q.parentElement.querySelector(".tv-qn");if(!t)continue;q.addEventListener("input",()=>{const s=q.value.trim().toLowerCase();let k=0;for(const r of t.tBodies[0].rows){const hit=!s||r.textContent.toLowerCase().includes(s);r.hidden=!hit;k+=hit}n.textContent=s?k+" of "+t.tBodies[0].rows.length:""})}})();`;

/** Wrap a rendered body into a standalone page for html_render. */
export function page(title: string, body: string): string {
  const needsJs = body.includes("data-sort") || body.includes("tv-q") || body.includes("tv-px");
  return (
    `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">` +
    `<title>${esc(title)}</title><style>${CSS}</style></head><body>` +
    `<div class="tv">${body}</div>` +
    (needsJs ? `<script>${RUNTIME}</script>` : "") +
    `</body></html>`
  );
}
