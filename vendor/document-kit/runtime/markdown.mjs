import{a as f,b as l,c as $}from"./chunk-MA4ZJC2C.mjs";import"./chunk-2UAQN5RW.mjs";import{c as m,d as g,f as r}from"./chunk-XUEP2PTJ.mjs";import"./chunk-KQ27DURO.mjs";var o=t=>t.replace(/([\\`*_[\]<>|~])/g,"\\$1"),a=t=>o(t).replace(/^(\s*)([#>+=-])/gm,"$1\\$2").replace(/^(\s*\d+)([.)])/gm,"$1\\$2");function d(t,e=!1,h=1,c=0){return t.map((s,u)=>{let i=g(s)?{content:s}:s,x=`${"  ".repeat(c)}${e?`${h+u}.`:"-"} `,y=m(i.content).map((n,j)=>{if(typeof n!="string"&&n.type==="checkbox"&&j===0&&!e)return n.checked?"[x] ":"[ ] ";let p=o(r(n)).replaceAll(`
`," ");return typeof n!="string"&&n.type==="text"&&n.bold&&p?`**${p}**`:p}).join(""),w=i.items?.length?`
${d(i.items,i.ordered??e,1,c+1)}`:"";return x+y+w}).join(`
`)}function M(t){return f(t).flatMap(e=>{switch(e.type){case"heading":return[`${"#".repeat(e.level)} ${o(r(e.content)).replaceAll(`
`," ")}`];case"paragraph":return[a(r(e.content))];case"list":return[d(e.items,e.ordered,e.start)];case"figure":return[e.image?`![${a(e.alt??"")}](${l(e.image)})`:a(r(e.placeholder)),a($(e)),a(r(e.note))];default:return[]}}).filter(Boolean).join(`

`)+`
`}export{M as writeMarkdown};
