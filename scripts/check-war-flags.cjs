const fs=require('node:fs');
function verify(source) {
 const assert=(v,m)=>{if(!v)throw Error(m)};
 const node=(tag)=>({tag,children:[],classList:{toggle(){}},append(...a){this.children.push(...a);for(const n of a)n.parent=this;},replaceChildren(...a){this.children=[];this.append(...a);},setAttribute(){},addEventListener(k,f){this[k]=f;},replaceWith(other){const i=this.parent.children.indexOf(this);this.parent.children[i]=other;}});
 const doc={createElement:node,createTextNode:text=>({textContent:text}),getElementById:()=>node('span')};
 let options;
 new Function('document','playAtlas',source.replace(/^import .*;\s*$/gm,''))(doc,o=>options=o);
 const host=node('div');
 const flags=['test.svg','test.png','test.gif','test.jpg','test.jpeg','test.webp',null,'../outside.svg','.svg','https://invalid.com/test.svg'];
 const large=Array.from({length:48},(_,i)=>({name:'Participant '+i,flag:flags[i%flags.length]}));
 options.drawMap(host,{century:'19th century',tile:[large,[{name:'Opponent',flag:'test.svg'}],[{name:'Third',flag:null}],[{name:'Fourth',flag:'test.png'}]]});
 assert(host.children[0].children.length===4,'All four sides retained');
 assert(host.children[0].children[0].children.length===49,'All 48 participants retained');
 const rows=host.children[0].children[0].children.slice(1);
 for(let i=0;i<10;i++)assert(rows[i].children[0].tag===(i<6?'img':'span'),'Flag handling '+i);
 const img=rows[2].children[0];assert(img.src.endsWith('/test.gif'),'GIF source');
 img.error();assert(rows[2].children[0].tag==='span','Broken image fallback');
 options.drawMap(host,{century:'19th century',tile:[[{name:'A',flag:'test.jpg'}],[{name:'B',flag:'test.webp'}]]},{status:'wrong'});
 assert(host.children[0].children[1].textContent==='VS','Two-side result');
 assert(host.children[0].children[2].children[1].children[0].src.endsWith('/test.webp'),'Result flags');
 return 'PASS: all legacy formats, invalid filenames, image failure, 48 participants, four sides and result card';
}
console.log(verify(fs.readFileSync(require('node:path').join(__dirname,'../play/guess-the-war/game.js'),'utf8')));
