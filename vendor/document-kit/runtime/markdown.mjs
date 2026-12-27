import{a as $,b as d,c as h,d as x}from"./chunk-VGZVCKWJ.mjs";import"./chunk-2UAQN5RW.mjs";import{c,d as f,f as n}from"./chunk-XUEP2PTJ.mjs";import"./chunk-KQ27DURO.mjs";var m=a=>a.replace(/([\\`*_[\]<>|~])/g,"\\$1"),i=a=>m(a).replace(/^(\s*)([#>+=-])/gm,"$1\\$2").replace(/^(\s*\d+)([.)])/gm,"$1\\$2");function u(a,e=!1,t=1,r=0){return a.map((s,l)=>{let o=f(s)?{content:s}:s,y=`${"  ".repeat(r)}${e?`${t+l}.`:"-"} `,j=c(o.content).map((p,R)=>{if(typeof p!="string"&&p.type==="checkbox"&&R===0&&!e)return p.checked?"[x] ":"[ ] ";let g=m(n(p)).replaceAll(`
`," ");return typeof p!="string"&&p.type==="text"&&p.bold&&g?`**${g}**`:g}).join(""),w=o.items?.length?`
${u(o.items,o.ordered??e,1,r+1)}`:"";return y+j+w}).join(`
`)}function C(a){return $(a).flatMap(e=>{switch(e.type){case"heading":return[`${"#".repeat(e.level)} ${m(n(e.content)).replaceAll(`
`," ")}`];case"paragraph":return[e.disclosure?`**${i(e.disclosure)}**`:"",c(e.content).some(t=>typeof t!="string"&&t.type==="text"&&t.link)?c(e.content).map(t=>{let r=i(n(t));return typeof t=="string"||t.type!=="text"||!t.link||!/^(https?:\/\/|#|\/(?![\/\\]))/i.test(t.link)?r:`[${r}](${t.link.replace(/[\s<>()\\]/g,s=>encodeURIComponent(s).replace("(","%28").replace(")","%29"))})`}).join(""):i(n(e.content))];case"table":{let t=d(e);e.rows[0]?.role!=="header"&&t.unshift(t[0].map(()=>""));let r=t.map(s=>"| "+s.map(l=>m(l.replace(/[\r\n]+/g," "))).join(" | ")+" |");return r.splice(1,0,"| "+t[0].map(()=>"---").join(" | ")+" |"),[i(n(e.caption?.text)),r.join(`
`),i(n(e.note))]}case"list":return[u(e.items,e.ordered,e.start)];case"figure":return[e.image?`![${i(e.alt??"")}](${h(e.image)})`:i(n(e.placeholder)),i(x(e)),i(n(e.note))];default:return[]}}).filter(Boolean).join(`

`)+`
`}export{C as writeMarkdown};
