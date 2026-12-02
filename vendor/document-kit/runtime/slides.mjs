import{a as F,b as S,c as j}from"./chunk-MA4ZJC2C.mjs";import"./chunk-2UAQN5RW.mjs";import{d as b,f as d,j as k}from"./chunk-XUEP2PTJ.mjs";import"./chunk-KQ27DURO.mjs";import B from"pptxgenjs";function I(o){return o.split(`
`).flatMap(l=>{let e=[],n="";for(let f of l.split(/\s+/).filter(Boolean)){n&&[...`${n} ${f}`].length>62&&(e.push(n),n="");for(let m of(n?" ":"")+f)[...n].length===62&&(e.push(n),n=""),n+=m}return[...e,n]})}function $(o){return o.map(l=>{let e=b(l)?{content:l}:l;return`\u2022 ${d(e.content)}${e.items?.length?`
${$(e.items)}`:""}`}).join(`
`)}async function E(o,l={}){let e=new B;e.layout="LAYOUT_WIDE",e.title=o.metadata?.title??"",e.subject=o.metadata?.description??o.metadata?.subject??"",e.author=o.metadata?.author??l.creator??"document-kit",e.theme={headFontFace:"Arial",bodyFontFace:"Arial"};let n=(o.theme?.link?.color??"2563EB").replace(/^#/,""),f=()=>{let t=e.addSlide();return t.background={color:"F3F6FA"},t},m=(t,c,i)=>{let s=I(c);for(let a=0;a<s.length;a+=10){let r=f();r.addText(i,{x:.7,y:.35,w:12,h:.4,color:n,fontSize:13,margin:0}),r.addText(t+(a?" (continued)":""),{x:.7,y:.95,w:12,h:1.3,fontSize:28,bold:!0,color:"172238",margin:0,fit:"shrink"}),r.addText(s.slice(a,a+10).join(`
`),{x:.7,y:2.5,w:12,h:4.35,fontSize:22,color:"172238",margin:0,valign:"top",fit:"shrink"}),r.addNotes(`${t}

${c}`)}},z=(t,c,i)=>{if(!i.image){m(t,d(i.placeholder),"Figure");return}let s=f();s.addText(t,{x:.6,y:.25,w:12.1,h:.7,fontSize:24,bold:!0,color:"172238",fit:"shrink"});let a=[j(i),d(i.note)].filter(Boolean).join(`
`),{width:r,height:T}=k(i.image),x=Math.min(12.1/r,(a?5.05:5.8)/T);s.addImage({data:S(i.image),x:(13.333-r*x)/2,y:1.2,w:r*x,h:T*x,...i.alt?{altText:i.alt}:{}}),a&&s.addText(a,{x:.6,y:6.35,w:12.1,h:.7,fontSize:12,color:"516077",fit:"shrink"}),s.addNotes([c,a].filter(Boolean).join(`

`))},h="",g=l.introLabel??"",y="",p=[],u=[],w=()=>{if(!h&&!p.length&&!u.length)return;let t=p.join(`

`);m(h||e.title,t,g);for(let c of u)z(h||e.title,t,c);p=[],u=[]};for(let t of F(o))t.type==="heading"?(w(),h=d(t.content),t.level===2?(y=h,g="Chapter"):t.level>2&&(g=y)):t.type==="paragraph"?p.push(d(t.content)):t.type==="figure"?u.push(t):t.type==="list"&&p.push($(t.items));w();let A=await e.write({outputType:"arraybuffer",compression:!0});return new Uint8Array(A)}export{E as writeSlides};
