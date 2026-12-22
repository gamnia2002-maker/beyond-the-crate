// State regression checks using real Three.js geometry and a small DOM/renderer substitute.
// This does not verify browser layout, WebGL rendering or actual font metrics.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
const root=fileURLToPath(new URL('../',import.meta.url));
const scratch=path.join(root,'test-results');
fs.mkdirSync(scratch,{recursive:true});
const temp=fs.mkdtempSync(path.join(scratch,'btc-v11-'));
process.on('exit',()=>fs.rmSync(temp,{recursive:true,force:true}));
const url=name=>pathToFileURL(path.join(temp,name)).href;
const width=Number(process.argv[2]||390);
const elements=new Map(), canvases=[];
const dataName=k=>'data-'+k.replace(/[A-Z]/g,c=>'-'+c.toLowerCase());
class Element {
  constructor(tag='div') {
    this.tagName=tag;this.content=[];this.attrs={};this.style={setProperty(k,v){this[k]=v;}};
    this.parentNode=null;this.listeners={};this.value='';this.scrollTop=0;
    const set=new Set();
    this.classList={add:(...a)=>a.forEach(x=>set.add(x)),remove:(...a)=>a.forEach(x=>set.delete(x)),contains:x=>set.has(x),toggle:(x,b)=>{b??=!set.has(x);b?set.add(x):set.delete(x);return b;},set};
    this.dataset=new Proxy({}, {get:(_,k)=>this.attrs[dataName(k)],set:(_,k,v)=>{this.attrs[dataName(k)]=String(v);return true;}});
  }
  get children(){return this.content.filter(x=>x instanceof Element);}
  set id(v){this.attrs.id=v;elements.set(v,this);}get id(){return this.attrs.id;}
  set className(v){this.classList.set.clear();v.split(/\s+/).filter(Boolean).forEach(x=>this.classList.add(x));}get className(){return [...this.classList.set].join(' ');}
  set hidden(v){v?this.attrs.hidden='':delete this.attrs.hidden;}get hidden(){return 'hidden' in this.attrs;}
  setAttribute(k,v){this.attrs[k]=String(v);if(k==='id')this.id=v;if(k==='class')this.className=v;if(k==='value')this.value=v;}
  getAttribute(k){return this.attrs[k]??null;}removeAttribute(k){delete this.attrs[k];}
  appendChild(n){this.content.push(n);if(n instanceof Element)n.parentNode=this;return n;}
  append(...n){n.forEach(x=>this.appendChild(x));}prepend(n){this.content.unshift(n);n.parentNode=this;}
  replaceChildren(...n){this.content=[];this.append(...n);}
  get lastElementChild(){return this.children.at(-1);}
  set textContent(v){this.content=[String(v)];}get textContent(){return this.content.map(n=>n instanceof Element?n.textContent:n).join('');}
  set innerHTML(html){
    this.content=[];const stack=[this];
    for(const token of html.match(/<[^>]+>|[^<]+/g)||[]){
      if(token.startsWith('<!'))continue;
      if(token.startsWith('</')){stack.pop();continue;}
      if(!token.startsWith('<')){stack.at(-1)?.appendChild(token);continue;}
      const m=token.match(/^<([\w-]+)(.*)>$/s);if(!m)continue;
      const n=new Element(m[1]);
      for(const a of m[2].matchAll(/([\w-]+)(?:="([^"]*)"|='([^']*)')?/g))n.setAttribute(a[1],a[2]??a[3]??'');
      stack.at(-1)?.appendChild(n);
      if(!['input','br','meta','link','path'].includes(n.tagName)&&!token.endsWith('/>'))stack.push(n);
    }
  }
  matches(selector){
    if(selector.startsWith('.'))return this.classList.contains(selector.slice(1));
    if(selector.startsWith('[')){const m=selector.match(/^\[([^=\]]+)(?:=["']?([^"'\]]+)["']?)?\]$/);return m&&m[1] in this.attrs&&(m[2]===undefined||this.attrs[m[1]]===m[2]);}
    return this.tagName===selector;
  }
  querySelectorAll(selector){
    const parts=selector.split(/\s+/),found=[];
    const matches=n=>{if(!n.matches(parts.at(-1)))return false;let p=n.parentNode;for(let i=parts.length-2;i>=0;i--){while(p&&!p.matches(parts[i]))p=p.parentNode;if(!p)return false;p=p.parentNode;}return true;};
    const visit=n=>n.children.forEach(c=>{if(matches(c))found.push(c);visit(c);});visit(this);return found;
  }
  querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
  addEventListener(type,fn){(this.listeners[type]??=[]).push(fn);}focus(){document.activeElement=this;}
  fire(type,event={}){this.listeners[type]?.forEach(fn=>fn({target:this,...event}));}
  getBoundingClientRect(){
    const phone=innerWidth<701;
    const r=(top,bottom,left=0,right=innerWidth)=>({top,bottom,left,right,width:right-left,height:bottom-top});
    if(this.id==='guide-button')return phone?r(132,180,285,376):r(29,73,1150,1270);
    if(this.id==='stage-dock')return r(innerHeight-(phone?220:170),innerHeight-(phone?90:44),14,innerWidth-14);
    if(this.id==='stage-card')return r(innerHeight-276,innerHeight-232,14,274);
    if(this.id==='info-panel')return phone?r(innerHeight*.5-90,innerHeight-90,10,innerWidth-10):r(112,innerHeight-183,innerWidth-394,innerWidth-24);
    if(this.id==='scenario-panel')return r(innerHeight*.69-90,innerHeight-90,10,innerWidth-10);
    return r(0,innerHeight);
  }
}
const dom=new Element();dom.innerHTML=fs.readFileSync(path.join(root,'index.html'),'utf8');
const makeCanvas=()=>{
  const node=new Element('canvas'),text=[];
  const ctx=new Proxy({fillText:s=>text.push(s),clearRect:()=>{text.length=0;},measureText:s=>({width:String(s).length*30})},{get:(o,k)=>k in o?o[k]:k.startsWith('create')?()=>({addColorStop(){}}):()=>{}});
  node.getContext=()=>ctx;node.drawnText=text;canvases.push(node);return node;
};
globalThis.document={documentElement:dom.querySelector('html'),body:dom.querySelector('body'),createElement:tag=>tag==='canvas'?makeCanvas():new Element(tag),createElementNS:(_,tag)=>new Element(tag),getElementById:id=>elements.get(id),querySelectorAll:q=>dom.querySelectorAll(q),querySelector:q=>dom.querySelector(q),addEventListener(){}};
globalThis.window=globalThis;globalThis.innerWidth=width;globalThis.innerHeight=width===390?844:900;globalThis.devicePixelRatio=1;
globalThis.location={search:process.argv[3]||''};
const stored=new Map(process.argv[4]?[['btc-lang',process.argv[4]]]:[]);
globalThis.localStorage={getItem:k=>stored.get(k)??null,setItem:(k,v)=>stored.set(k,v)};
if(process.argv[5]==='blocked')globalThis.localStorage={getItem(){throw Error('unavailable');},setItem(){throw Error('unavailable');}};
globalThis.matchMedia=q=>({addEventListener(){},matches:q.includes('reduce')||(q.includes('max-width')||q.includes('coarse'))&&innerWidth<701});
globalThis.addEventListener=()=>{};globalThis.requestAnimationFrame=()=>{};
globalThis.fetch=async name=>({ok:true,json:async()=>JSON.parse(fs.readFileSync(path.join(root,name),'utf8'))});
const threeURL=pathToFileURL(path.join(root,'vendor/three.module.js')).href;
for(const name of ['i18n','quiz','pod','evidence','report']){
  const code=fs.readFileSync(path.join(root,`js/${name}.js`),'utf8').replace(/from '\.\/(i18n|evidence|pod)\.js'/g,(_,module)=>`from './${module}.mjs'`);
  fs.writeFileSync(path.join(temp,`${name}.mjs`),code);
}
const realismCode=fs.readFileSync(path.join(root,'js/realism-utils.js'),'utf8').replace("from 'three'",`from '${threeURL}'`);
fs.writeFileSync(path.join(temp,'realism-utils.mjs'),realismCode);
const sceneCode=fs.readFileSync(path.join(root,'js/scene.js'),'utf8').replace("from 'three'",`from '${threeURL}'`).replace("from './i18n.js'",`from '${url('i18n.mjs')}'`).replace("from './realism-utils.js'",`from '${url('realism-utils.mjs')}'`);
fs.writeFileSync(path.join(temp,'scene.mjs'),sceneCode);
const rendererStub=`import * as REAL from '${threeURL}';
const THREE={...REAL,WebGLRenderer:class{constructor(){this.domElement=document.createElement('canvas');this.shadowMap={};this.capabilities={getMaxAnisotropy:()=>4};}setPixelRatio(){}setSize(){}render(scene,camera){scene.updateMatrixWorld(true);camera.updateMatrixWorld(true);}}};`;
let mainCode=fs.readFileSync(path.join(root,'main.js'),'utf8').replace("import * as THREE from 'three';",rendererStub).replace("import { OrbitControls } from './vendor/OrbitControls.js';",'class OrbitControls{constructor(camera){this.camera=camera;this.target=new THREE.Vector3();}addEventListener(){}update(){this.camera.lookAt(this.target);}}').replace("from './js/scene.js'",`from '${url('scene.mjs')}'`).replace("from './js/i18n.js'",`from '${url('i18n.mjs')}'`);
mainCode=mainCode.replace(/from '\.\/js\/(quiz|pod|evidence|report)\.js'/g,(_,name)=>`from '${url(name+'.mjs')}'`);
mainCode+='\nwindow.__qa={get world(){return world;},camera,controls,state,get cameraTween(){return cameraTween;},get layerTween(){return layerTween;},get autoTime(){return autoTime;},tick};';
fs.writeFileSync(path.join(temp,'main.mjs'),mainCode);
await import(url('main.mjs'));
await new Promise(resolve=>setTimeout(resolve,100));
assert.equal(window.__ready,true,'Existing ready hook');
const app=window.__app,qa=window.__qa,$=id=>elements.get(id);
const base=JSON.parse(fs.readFileSync(path.join(root,'data/hotspots.json'),'utf8'));
const english=JSON.parse(fs.readFileSync(path.join(root,'data/hotspots.en.json'),'utf8'));
const {dictionary}=await import(url('i18n.mjs'));
const param=new URLSearchParams(location.search).get('lang');
const initial=['zh','en'].includes(param)?param:process.argv[5]==='blocked'?'zh':['zh','en'].includes(process.argv[4])?process.argv[4]:'zh';
assert.equal(app.getLang(),initial,'URL overrides stored language, default Chinese');
function snapshot(){
  const nodes=[],hash=createHash('sha256');qa.world.root.traverse(n=>{
    nodes.push([n.uuid,n.visible,n.position.toArray(),n.quaternion.toArray(),n.scale.toArray()]);
    if(n.geometry){hash.update(n.geometry.uuid);for(const a of Object.values(n.geometry.attributes))hash.update(Buffer.from(a.array.buffer));}
  });
  return JSON.stringify({state:qa.state,nodes,geometry:hash.digest('hex'),camera:qa.camera.toJSON(),target:qa.controls.target.toArray(),autoTime:qa.autoTime});
}
let switches=0;
function swap(lang){
  const before=snapshot(),cameraTween=qa.cameraTween,layerTween=qa.layerTween,slider=$('humidity-slider'),scroll=$('panel-scroll').scrollTop,modalScroll=$('modal-content').scrollTop;
  app.setLang(lang);switches++;
  assert.equal(snapshot(),before,'Language change must preserve state, camera and every mesh');
  assert.equal(qa.cameraTween,cameraTween);assert.equal(qa.layerTween,layerTween);
  assert.equal($('humidity-slider'),slider,'Slider identity');assert.equal($('panel-scroll').scrollTop,scroll);assert.equal($('modal-content').scrollTop,modalScroll);
  assert.equal(document.documentElement.lang,lang==='en'?'en':'zh-Hant-TW');
  assert.equal($('bottom-disclaimer').textContent,dictionary[lang].bottomDisclaimer);
  if(lang==='en'){
    for(const el of dom.querySelectorAll('[data-i18n]'))assert(!/[\p{Script=Han}]/u.test(el.textContent),'Untranslated copy: '+el.dataset.i18n);
    assert(canvases.flatMap(c=>c.drawnText).every(s=>!/[\p{Script=Han}]/u.test(s)),'English canvas text');
  }
}
swap('en');swap('zh');
// Both languages at every stage and every hotspot, including normal appearance.
for(let stage=1;stage<=7;stage++){app.setStage(stage);swap('en');assert.equal($('stage-name').textContent,dictionary.en.stageNames[stage-1]);swap('zh');}
for(const h of base){
  app.openHotspot(h.id);app.setDamaged(h.id,false);app.setXray(true);$('panel-scroll').scrollTop=81;
  swap('en');assert.equal($('hotspot-title').textContent,english[h.id].title);assert.equal($('hotspot-english').hidden,true);assert.equal($('severity').textContent,'Normal example');
  for(const section of $('hotspot-content').querySelectorAll('[data-field]')){
    const field=section.dataset.field;
    assert.equal(field==='evidence'?section.querySelectorAll('li').map(li=>li.textContent).join('|'):section.querySelector('p').textContent,field==='evidence'?english[h.id][field].join('|'):english[h.id][field]);
  }
  swap('zh');assert.equal($('hotspot-title').textContent,h.titleZh);assert.equal($('hotspot-english').textContent,h.titleEn);
  for(const section of $('hotspot-content').querySelectorAll('[data-field]')){
    const field=section.dataset.field;
    assert.equal(field==='evidence'?section.querySelectorAll('li').map(li=>li.textContent).join('|'):section.querySelector('p').textContent,field==='evidence'?h[field].join('|'):h[field]);
  }
  app.setDamaged(h.id,true);app.closePanel();
}
app.openHotspot('E04');$('humidity-slider').value='73';$('humidity-slider').fire('input');$('collapse-panel').fire('click');swap('en');swap('zh');assert.equal($('humidity-slider').value,'73');assert($('info-panel').classList.contains('collapsed'));
for(const kind of ['List','Guide']){
  app['show'+kind](true);$('modal-content').scrollTop=123;const nodes=$('modal-content').children.slice();swap('en');swap('zh');assert.deepEqual($('modal-content').children,nodes,'Open modal nodes retained');
  if(kind==='List')assert.equal($('modal-content').querySelectorAll('.list-item').length,31);else assert.equal($('modal-content').querySelectorAll('.guide-item').length,6);
  app['show'+kind](false);
}
for(let step=0;step<=5;step++){
  app.scenario(step);$('scenario-play').fire('click');swap('en');assert.equal($('scenario-play').textContent,'Pause');assert.equal($('scenario-title').textContent,dictionary.en.scenarioCaptions[step][0]);swap('zh');assert.equal($('scenario-play').textContent,'暫停播放');
}
app.scenario(-1);app.showClosed();swap('en');swap('zh');assert(qa.state.closed);
app.skipIntro();assert(!qa.state.closed);
app.setLang('invalid');assert.equal(app.getLang(),'zh');
if(process.argv[5]!=='blocked')assert.equal(localStorage.getItem('btc-lang'),'zh');
assert.deepEqual(Object.keys(dictionary.zh).sort(),Object.keys(dictionary.en).sort());
assert.equal(Object.keys(english).length,31);
assert.equal(canvases.filter(c=>c.drawnText.includes('此面朝上')).length,1);
console.log(JSON.stringify({viewport:[innerWidth,innerHeight],initial,hotspots:31,stages:7,scenarioSteps:6,languageSwitches:switches,ready:true,result:'PASS',limitation:'DOM and renderer substitute, not browser layout verification'}));
