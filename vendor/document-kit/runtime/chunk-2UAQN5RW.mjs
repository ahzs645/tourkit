import{l as g,o as b}from"./chunk-XUEP2PTJ.mjs";import{c as u,d as h}from"./chunk-KQ27DURO.mjs";var a=t=>`${Math.round(t*1e3)/1e3}pt`;function c(t){let o=typeof t=="string"?t.trim().replace(/^#/,""):"";if(/^[0-9a-fA-F]{6}$/.test(o))return`#${o.toLowerCase()}`;if(/^[0-9a-fA-F]{3}$/.test(o))return`#${[...o].map(e=>e+e).join("").toLowerCase()}`;throw new Error(`document-kit: ${JSON.stringify(t)} is not a hex colour; write it as #rrggbb or #rgb (the # is optional)`)}var w=t=>t.replace(/[&<>"']/g,o=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[o]),f=t=>`"${t.replace(/["\\\n\r<>]/g,o=>`\\${o.charCodeAt(0).toString(16)} `)}"`;function G(t){let o=typeof t=="string"?t:t.filter(Boolean).join(";");return o?` style="${w(o)}"`:""}var v={yellow:"#ffff00",green:"#00ff00",cyan:"#00ffff",magenta:"#ff00ff",blue:"#0000ff",red:"#ff0000",darkBlue:"#000080",darkCyan:"#008080",darkGreen:"#008000",darkMagenta:"#800080",darkRed:"#800000",darkYellow:"#808000",darkGray:"#808080",lightGray:"#c0c0c0",black:"#000000",white:"#ffffff"},y=[[/^calibri$/i,"Carlito"],[/^cambria$/i,"Caladea"],[/^(arial|helvetica)$/i,"Arimo"],[/^times new roman$/i,"Tinos"],[/^courier new$/i,"Cousine"]];function C(t){let o=y.find(([i])=>i.test(t.trim()))?.[1],e=/mono|courier|consol|code/i.test(t)?"monospace":/serif|times|roman|cambria|georgia|garamond|book|minion|caslon|caladea|tinos/i.test(t)&&!/sans/i.test(t)?"serif":"sans-serif";return[f(t.trim()),...o?[f(o)]:[],e].join(", ")}var k=1.2;function S(t){let o=g(t);return o.rule==="exact"?a(o.value):o.rule==="atLeast"?`max(${a(o.value)},${k}em)`:String(Math.round(o.value*k*1e3)/1e3)}function m(t){let o=[];t.font&&o.push(`font-family:${C(t.font)}`),t.size!==void 0&&o.push(`font-size:${a(t.size)}`),t.color&&o.push(`color:${c(t.color)}`),t.bold!==void 0&&o.push(`font-weight:${t.bold?700:400}`),t.italic!==void 0&&o.push(`font-style:${t.italic?"italic":"normal"}`),t.allCaps!==void 0&&o.push(`text-transform:${t.allCaps?"uppercase":"none"}`),t.smallCaps!==void 0&&o.push(`font-variant-caps:${t.smallCaps?"small-caps":"normal"}`),t.characterSpacing!==void 0&&o.push(`letter-spacing:${a(t.characterSpacing)}`),t.kern!==void 0&&o.push(`font-kerning:${b(t.kern,t.size)?"normal":"none"}`);let e=t,i=[e.underline?"underline":"",e.strike?"line-through":""].filter(Boolean);return i.length&&o.push(`text-decoration:${i.join(" ")}`),e.highlight&&o.push(`background-color:${v[e.highlight]??"transparent"}`),o}function j(t){let o=m(t);return t.align&&o.push(`text-align:${t.align}`),t.before!==void 0&&o.push(`margin-top:${a(t.before)}`),t.after!==void 0&&o.push(`margin-bottom:${a(t.after)}`),t.line!==void 0&&o.push(`line-height:${S(t.line)}`),t.keepWithNext&&o.push("break-after:avoid"),o}var A={single:"solid",double:"double",dashed:"dashed",dotted:"dotted",none:"none"};function L(t,o="currentColor"){if(!t)return;let e=A[t.style??"single"];if(e==="none")return"none";let i=Math.max(.25,t.width??.5);return`${a(e==="double"?Math.max(i,1.5):i)} ${e} ${t.color?c(t.color):o}`}function H(t){let o=[];for(let e of t.paragraph.values()){let i=j(e.text);if(e.indent){let{left:n=0,right:s=0,firstLine:r,hanging:l}=e.indent;n&&i.push(`margin-left:${a(n)}`),s&&i.push(`margin-right:${a(s)}`),l?i.push(`text-indent:${a(-l)}`):r&&i.push(`text-indent:${a(r)}`)}e.keepLinesTogether&&i.push("break-inside:avoid"),e.shading&&i.push(`background-color:${c(e.shading)}`);for(let n of["top","bottom","left","right"]){let s=e.borders?.[n],r=L(s);r&&i.push(`border-${n}:${r}`,`padding-${n}:${a(s?.space??0)}`)}o.push(`.dk-ps-${e.id}{${i.join(";")}}`)}for(let e of t.character.values())o.push(`.dk-cs-${e.id}{${m(e.text).join(";")}}`);return o.join(`
`)}function I(t){let o="ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/",e="",i=0;for(;i+2<t.length;i+=3){let n=t[i]<<16|t[i+1]<<8|t[i+2];e+=o[n>>18]+o[n>>12&63]+o[n>>6&63]+o[n&63]}if(i<t.length){let n=t[i]<<16|(t[i+1]??0)<<8;e+=o[n>>18]+o[n>>12&63],e+=i+1<t.length?`${o[n>>6&63]}=`:"=="}return e}function M(t){if(!t.length)return"";let o=h(t,"html"),{families:e}=u(t.filter((n,s)=>o[s].embedded)),i=[];for(let{family:n,faces:s}of e.values())for(let[r,l]of Object.entries(s)){if(!l)continue;let d=l.bytes instanceof Uint8Array?l.bytes:new Uint8Array(l.bytes),p=d[0]===79&&d[1]===84&&d[2]===84&&d[3]===79,$=r==="bold"||r==="boldItalic"?700:400,x=r==="italic"||r==="boldItalic";i.push(`@font-face{font-family:${f(n)};font-weight:${$};font-style:${x?"italic":"normal"};src:url(data:font/${p?"otf":"ttf"};base64,${I(d)}) format("${p?"opentype":"truetype"}");font-display:block}`)}return i.join(`
`)}var B=`*,*::before,*::after{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--dk-desk,#e5e7eb)}
.dk-sheet{position:relative;isolation:isolate;font-kerning:none;margin:16px auto;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.2);overflow:hidden;display:flex;flex-direction:column;break-after:page}
.dk-sheet:last-child{break-after:auto}
.dk-flow{display:flex;flex-direction:column;min-width:0}
.dk-body{flex:1 1 auto}
.dk-header,.dk-footer{position:absolute;display:flex;flex-direction:column}
.dk-foot{margin-top:auto;display:flex;flex-direction:column}
.dk-body>:first-child,.dk-frame>:first-child,.dk-header>:first-child{margin-top:0}
.dk-noteref>a{color:inherit;text-decoration:none}
.dk-p{margin:0;overflow-wrap:break-word}
.dk-p:empty::after{content:"\\200b"}
.dk-tabbed{position:relative}
.dk-tabbed>.dk-at{position:absolute;top:0;white-space:nowrap;text-indent:0}
.dk-tab{white-space:pre}
.dk-hang{display:inline-block;text-indent:0}
.dk-list{margin:0;padding:0 0 0 18pt;list-style:none}
.dk-list>li{padding-left:0;text-indent:-14pt}
.dk-list>li>.dk-p{display:block}
.dk-table{border-collapse:collapse;border-spacing:0}
.dk-table td,.dk-table th{font-weight:inherit;text-align:inherit;vertical-align:top}
.dk-table thead{display:table-header-group}
.dk-cell{display:flex;flex-direction:column}
.dk-crop{overflow:hidden;position:relative;display:inline-block;vertical-align:bottom}
.dk-crop>img{position:absolute;max-width:none}
.dk-placeholder{display:flex;align-items:center;justify-content:center;text-align:center;margin:0 auto}
.dk-grid{display:grid;gap:0}
.dk-blank{display:inline-block;border-bottom:.75pt solid currentColor;vertical-align:baseline}
.dk-box{font-family:"Segoe UI Symbol","MS Gothic","DejaVu Sans",sans-serif}
.dk-frame{position:absolute;display:flex;flex-direction:column}
.dk-float{position:absolute;display:block;max-width:none}
.dk-footnotes{margin-top:6pt}
.dk-footnotes::before{content:"";display:block;width:144pt;max-width:100%;border-top:.5pt solid currentColor;margin-bottom:3pt}
@media print{
body{background:none}
.dk-sheet{margin:0;box-shadow:none}
*{-webkit-print-color-adjust:exact;print-color-adjust:exact}
}`;export{a,c as b,w as c,G as d,C as e,S as f,m as g,j as h,L as i,H as j,I as k,M as l,B as m};
