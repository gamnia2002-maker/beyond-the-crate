import * as THREE from 'three';
import { OrbitControls } from './vendor/OrbitControls.js';
import { createQuiz } from './js/quiz.js';
import { createPod } from './js/pod.js';
import { createCompactDisclaimer, createEvidence } from './js/evidence.js';
import { createReport } from './js/report.js';
import { buildWorld } from './js/scene.js';
import { t, getLang, setLanguage, applyStaticText } from './js/i18n.js';

setLanguage(getLang());

const $ = id => document.getElementById(id);
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
let mobile = matchMedia('(max-width: 700px)').matches;
const phone = mobile || matchMedia('(pointer: coarse)').matches || /iPhone|iPad|Android/.test(navigator.userAgent);
const stageNames = t('stageNames').slice();
const descriptions = t('descriptions').slice();
const defaults = [
  {position:[-4.8,3.7,5.6],target:[0,1.25,0]},
  {position:[3.8,2.8,5.5],target:[.1,1.25,0]},
  {position:[-4.6,3.7,5.1],target:[0,1.25,0]},
  {position:[-4.6,3.0,5.4],target:[0,1.35,0]},
  {position:[-3.3,2.8,4.6],target:[0,1.3,0]},
  {position:[-4.2,3.2,4.6],target:[0,1.3,0]},
  {position:[-4.0,3.1,4.8],target:[0,1.3,0]}
];
const vec = a => new THREE.Vector3(...a);
const smallDamageIds=new Set(['A01','A02','A09','B01','B02','B03','B05','C01','F04','F06','G05','E04']);
const ease = t => t < .5 ? 4*t*t*t : 1-Math.pow(-2*t+2,3)/2;
const state = {stage:1,selected:null,damaged:{},xray:false,all:false,intro:false,closed:false,scenario:-1,playing:false,modal:null};
const scene = new THREE.Scene();scene.background = new THREE.Color('#18232d');scene.fog = new THREE.Fog('#18232d',14,38);
const camera = new THREE.PerspectiveCamera(mobile?43:39,innerWidth/innerHeight,.08,100);
let renderer,world,hotspots,hotspotsEn,byId,markers=[],cameraTween=null,layerTween=null,introStart=0,frame=0,autoTime=0;
const clock = new THREE.Clock();
let quiz, pod, quizData, evidence, report, compactDisclaimer, activeTool = null;
// A tier only sets the pixel ratio cap, shadow resolution, hall trim and debris count.
const qualityTiers = {
  auto: { pixelRatioCap: phone ? 1.5 : 2, shadowMapSize: 1024, detail: true, particles: phone ? 16 : 28 },
  high: { pixelRatioCap: phone ? 2 : 2.5, shadowMapSize: 2048, detail: true, particles: 36 },
  smooth: { pixelRatioCap: 1, shadowMapSize: 512, detail: false, particles: 0 }
};
let quality = 'auto', autoCap = qualityTiers.auto.pixelRatioCap, slowFrames = 0;
try {
  const stored = localStorage.getItem('btc-quality');
  if (Object.hasOwn(qualityTiers, stored)) quality = stored;
} catch { /* Storage may be unavailable. */ }
const pixelRatioCap = () => quality === 'auto' ? autoCap : qualityTiers[quality].pixelRatioCap;
const pixelRatio = () => Math.min(devicePixelRatio, pixelRatioCap());
try {
  renderer = new THREE.WebGLRenderer({antialias:true,alpha:false,powerPreference:'high-performance'});
  renderer.setPixelRatio(pixelRatio());renderer.setSize(innerWidth,innerHeight);
  renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.12;
  renderer.shadowMap.enabled=!phone;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
  $('viewport').appendChild(renderer.domElement);
} catch(error) {
  $('loading-status').dataset.i18n='webglError';$('loading-status').textContent=t('webglError');throw error;
}
const controls = new OrbitControls(camera,renderer.domElement);
controls.enableDamping=true;controls.dampingFactor=.07;controls.enablePan=!phone;controls.minDistance=2.0;controls.maxDistance=mobile?24:16;controls.minPolarAngle=.15;controls.maxPolarAngle=Math.PI/2-.065;controls.target.set(0,1.25,0);
// A thumb sweeps further than a mouse, so the same gesture turns the cargo less on touch screens.
if(phone)controls.rotateSpeed=.72;
let controlsChanged = false;
controls.addEventListener('change', () => { controlsChanged = true; });
controls.addEventListener('start',()=>{cameraTween=null;if(state.intro)skipIntro();});

// Fit against actual UI bounds, including Safari safe areas and the current sheet height.
function syncLayout() {
  const dockHeight=$('stage-dock')?.getBoundingClientRect().height||128;
  document.documentElement.style.setProperty('--footer-space',`${Math.ceil($('scene-footer').getBoundingClientRect().height) + 8}px`);
  document.documentElement.style.setProperty('--dock-height',`${dockHeight}px`);
  const toolbarBottom=$('pod-open').parentNode.getBoundingClientRect().bottom;
  document.documentElement.style.setProperty('--toolbar-bottom',`${toolbarBottom}px`);
}
function frameRegion() {
  const width=innerWidth,height=innerHeight;
  const toolbarBottom=$('pod-open').parentNode.getBoundingClientRect().bottom;
  if(state.scenario>=0)return {left:mobile?26:64,right:width-(mobile?26:64),top:Math.max(mobile?170:155,toolbarBottom+20),bottom:$('scenario-panel').getBoundingClientRect().top-24};
  if(state.selected){
    if(mobile)return {left:24,right:width-24,top:toolbarBottom+18,bottom:$('info-panel').getBoundingClientRect().top-18};
    return {left:32,right:$('info-panel').getBoundingClientRect().left-24,top:150,bottom:$('stage-dock').getBoundingClientRect().top-20};
  }
  if(mobile)return {left:26,right:width-26,top:toolbarBottom+76,bottom:$('stage-card').getBoundingClientRect().top-26};
  return {left:0,right:width,top:0,bottom:height};
}
function cameraOffset() {
  const region=frameRegion();
  camera.clearViewOffset();
  if(mobile||state.selected||state.scenario>=0)camera.setViewOffset(innerWidth,innerHeight,innerWidth/2-(region.left+region.right)/2,innerHeight/2-(region.top+region.bottom)/2,innerWidth,innerHeight);
  camera.updateProjectionMatrix();
}
function visibleBounds(object,bounds=new THREE.Box3()) {
  if(!object.visible)return bounds;
  if(object.isMesh){object.geometry.computeBoundingBox();bounds.union(object.geometry.boundingBox.clone().applyMatrix4(object.matrixWorld));}
  for(const child of object.children)visibleBounds(child,bounds);
  return bounds;
}
// Frame the scene as it will stand after the current transition, not the layers still in motion.
function settledBounds() {
  if(!layerTween)return visibleBounds(world.root);
  const {moves}=layerTween;
  for(const {name,to} of moves){world.setRemoval(name,0);world.layers[name].visible=to===0;}
  scene.updateMatrixWorld(true);
  const bounds=visibleBounds(world.root);
  for(const {name,to,done} of moves){world.setRemoval(name,done?0:removed[name]);world.layers[name].visible=!(done&&to===1);}
  scene.updateMatrixWorld(true);
  return bounds;
}
function fittingDistance(bounds,target,direction,region) {
  const right=new THREE.Vector3().crossVectors(new THREE.Vector3(0,1,0),direction).normalize();
  const up=new THREE.Vector3().crossVectors(direction,right).normalize();
  const focal=innerHeight/(2*Math.tan(THREE.MathUtils.degToRad(camera.fov/2)));
  const halfWidth=Math.max(35,(region.right-region.left)/2),halfHeight=Math.max(40,(region.bottom-region.top)/2);
  let distance=2;
  for(const x of [bounds.min.x,bounds.max.x])for(const y of [bounds.min.y,bounds.max.y])for(const z of [bounds.min.z,bounds.max.z]){
    const d=new THREE.Vector3(x,y,z).sub(target),depth=d.dot(direction);
    distance=Math.max(distance,depth+Math.abs(d.dot(right))*focal/halfWidth,depth+Math.abs(d.dot(up))*focal/halfHeight);
  }
  return distance*1.04;
}
// Cap the focus distance using the projected damage, rather than the whole supporting panel.
function detailFocusDistance(bounds,target,direction,currentDistance) {
  const right=new THREE.Vector3().crossVectors(new THREE.Vector3(0,1,0),direction).normalize();
  const up=new THREE.Vector3().crossVectors(direction,right).normalize();
  const focal=innerHeight/(2*Math.tan(THREE.MathUtils.degToRad(camera.fov/2)));
  const points=[];
  for(const x of [bounds.min.x,bounds.max.x])for(const y of [bounds.min.y,bounds.max.y])for(const z of [bounds.min.z,bounds.max.z]){
    const d=new THREE.Vector3(x,y,z).sub(target);points.push({x:d.dot(right),y:d.dot(up),depth:d.dot(direction)});
  }
  const span=distance=>{
    const xs=points.map(p=>p.x*focal/(distance-p.depth)),ys=points.map(p=>p.y*focal/(distance-p.depth));
    return Math.max(Math.max(...xs)-Math.min(...xs),Math.max(...ys)-Math.min(...ys));
  };
  const pixels=mobile?72:96;
  if(span(currentDistance)>=pixels)return currentDistance;
  let low=Math.max(.35,...points.map(p=>p.depth+.18)),high=currentDistance;
  for(let i=0;i<24;i++){const mid=(low+high)/2;if(span(mid)>=pixels)low=mid;else high=mid;}
  return low;
}
function moveCamera(view,instant=false,delta=new THREE.Vector3()) {
  syncLayout();scene.updateMatrixWorld(true);
  let target=vec(view.target).add(delta),position=vec(view.position).add(delta);
  const direction=position.clone().sub(target).normalize(),region=frameRegion();
  if(state.scenario>=0||(!state.selected&&mobile)){
    const bounds=settledBounds();
    // The first tine position is always included, so all script steps share one framing.
    if(state.scenario>=0)visibleBounds(world.scenarioGroup,bounds).expandByPoint(new THREE.Vector3(-3.34,1.12,.34));
    target=bounds.getCenter(new THREE.Vector3());
    position=target.clone().addScaledVector(direction,fittingDistance(bounds,target,direction,region));
  }else if(state.selected){
    const v=world.variants[state.selected],bounds=new THREE.Box3().setFromObject(v.state?v.damaged:v.normal);
    const up=new THREE.Vector3().crossVectors(direction,new THREE.Vector3().crossVectors(new THREE.Vector3(0,1,0),direction).normalize()).normalize();
    const size=bounds.isEmpty()?new THREE.Vector3(.3,.3,.3):bounds.getSize(new THREE.Vector3());
    const extent=THREE.MathUtils.clamp(Math.abs(up.x)*size.x+Math.abs(up.y)*size.y+Math.abs(up.z)*size.z,.28,.65);
    const focal=innerHeight/(2*Math.tan(THREE.MathUtils.degToRad(camera.fov/2)));
    const contextDistance=extent*focal/(Math.max(100,region.bottom-region.top)*.40);
    const distance=Math.max(position.distanceTo(target)*(mobile?1.65:1.4),mobile?contextDistance:0);
    position=target.clone().addScaledVector(direction,distance);
  }
  controls.minDistance=state.selected&&smallDamageIds.has(state.selected)?.35:2;
  if(state.selected&&smallDamageIds.has(state.selected)){
    const detailBounds=world.focusDetailBounds(state.selected);
    if(!detailBounds.isEmpty())position=target.clone().addScaledVector(direction,detailFocusDistance(detailBounds,target,direction,position.distanceTo(target)));
  }
  controls.autoRotate=false;cameraOffset();
  if(instant||reduced){cameraTween=null;const damping=controls.enableDamping;controls.enableDamping=false;controls.update();camera.position.copy(position);controls.target.copy(target);controls.update();controls.enableDamping=damping;render();}
  else cameraTween={from:camera.position.clone(),to:position,targetFrom:controls.target.clone(),targetTo:target,start:performance.now(),duration:950};
}
// How far each layer has left the scene: 0 is packed, 1 is gone. Values in between can be reversed.
const removed={};
function layerVisibility(stage) {
  return {base:true,equipment:true,accessory:true,inner:stage<=6,moisture:stage<=5,foil:stage<=4,outerPE:stage<=4,cushioning:stage<=3,bracing:stage<=3,monitors:stage<=2,crate:stage===1,straps:stage===1,tarp:stage===1};
}
function applyPoses(stage,instant=false,closed=false) {
  const visible=layerVisibility(stage);
  world.setTarpPose(closed);world.layers.equipment.position.x=state.damaged.C05!==false?.035:0;
  if(instant||reduced){
    layerTween=null;
    for(const [name,shown] of Object.entries(visible)){removed[name]=shown?0:1;world.setRemoval(name,0);world.layers[name].visible=shown;}
    world.updateHighlight();return;
  }
  const changes=[];
  world.unpackOrder.forEach((group,index)=>{
    const end=Math.max(...Object.values(group).map(([delay,duration])=>delay+duration));
    for(const [name,[delay,duration]] of Object.entries(group)){
      const from=removed[name]??0,to=visible[name]?0:1;
      if(from!==to)changes.push({name,index,from,to,delay,duration,end,done:false});
    }
  });
  if(!changes.length){layerTween=null;return;}
  const first=Math.min(...changes.map(c=>c.index)),last=Math.max(...changes.map(c=>c.index));
  // Layers leave from the outside inward and return in the opposite order, slightly faster.
  const moves=changes.map(c=>{
    const leaving=c.to===1,share=Math.max(.2,Math.abs(c.to-c.from));
    return {...c,
      delay:leaving?(c.index-first)*.3+c.delay*share:(last-c.index)*.24+(c.end-c.delay-c.duration)*.8*share,
      duration:c.duration*share*(leaving?1:.8)};
  });
  for(const {name,from} of moves){world.setRemoval(name,from);world.layers[name].visible=true;}
  layerTween={moves,start:performance.now()};
}
function stepLayers(now) {
  const elapsed=(now-layerTween.start)/1000;
  for(const move of layerTween.moves){
    if(move.done)continue;
    const t=THREE.MathUtils.clamp((elapsed-move.delay)/move.duration,0,1),{name,from,to}=move;
    removed[name]=THREE.MathUtils.lerp(from,to,t);
    if(t<1){world.setRemoval(name,removed[name]);continue;}
    // A hidden layer goes back to its packed pose, so hotspot anchors keep their coordinates.
    removed[name]=to;move.done=true;world.setRemoval(name,0);world.layers[name].visible=to===0;
  }
  if(layerTween.moves.every(move=>move.done))layerTween=null;
}
function updateStageUI() {
  updateStageText();
  world.setStageFocus([['crate','straps','tarp'],['monitors'],['bracing','cushioning'],['outerPE','foil'],['moisture'],['inner'],['equipment']][state.stage-1]);
  $('prev-stage').disabled=state.stage===1;$('next-stage').disabled=state.stage===7;
  document.querySelectorAll('.stage-step').forEach((b,i)=>{if(i+1===state.stage)b.setAttribute('aria-current','step');else b.removeAttribute('aria-current');b.classList.toggle('past',i+1<state.stage);});
}
function updateStageText() {
  $('large-stage').textContent=String(state.stage).padStart(2,'0');
  $('stage-name').textContent=stageNames[state.stage-1];
  $('stage-description').textContent=descriptions[state.stage-1];
  const count=hotspots.filter(h=>h.stage===state.stage).length;
  $('mobile-stage-chip').textContent=`${String(state.stage).padStart(2,'0')} ${stageNames[state.stage-1]} ・ ${count} ${t('chipCount')}`;
  $('stage-count').textContent=count;
  $('stage-indicator').textContent=`${state.stage} / 7 ${stageNames[state.stage-1]}`;
  document.querySelectorAll('.stage-step').forEach((button,i)=>{
    button.setAttribute('aria-label',`${i+1} ${stageNames[i]}`);
    button.lastElementChild.textContent=stageNames[i];
  });
}
const hotspotTitle = h => getLang()==='en' ? hotspotsEn[h.id].title : h.titleZh;
const hotspotCopy = h => getLang()==='en' ? hotspotsEn[h.id] : h;
function updateHotspotText() {
  if(!state.selected)return;
  const h=byId[state.selected],copy=hotspotCopy(h);
  $('hotspot-title').textContent=hotspotTitle(h);
  $('hotspot-english').textContent=getLang()==='zh'?h.titleEn:'';
  $('hotspot-english').hidden=getLang()==='en';
  $('hotspot-content').querySelectorAll('[data-field]').forEach(section=>{
    const field=section.dataset.field;
    section.querySelector('h3').textContent=t(field);
    if(Array.isArray(copy[field]))section.querySelectorAll('li').forEach((li,i)=>li.textContent=copy[field][i]);
    else section.querySelector('p').textContent=copy[field];
  });
  $('related-hotspots').querySelectorAll('[data-hotspot]').forEach(b=>b.textContent=`${b.dataset.hotspot} ${hotspotTitle(byId[b.dataset.hotspot])}`);
  const note = $('hotspot-content').querySelector('.simulation-note');
  if (note) note.textContent = `${t('fictionalData')} · ${quizData.simulationNotes[h.id][getLang()]}`;
  evidence.renderHotspot(h.id);
  updateStateToggle();
}
function updateScenarioText() {
  if(state.scenario<0)return;
  const captions=t('scenarioCaptions')[state.scenario];
  $('scenario-title').textContent=captions[0];$('scenario-caption').textContent=captions[1];
  $('scenario-play').textContent=t(state.playing?'pause':'play');
}
function updateModalText() {
  if(!state.modal)return;
  $('modal-kicker').textContent=t(state.modal==='list'?'listKicker':'guideKicker');
  $('modal-title').textContent=t(state.modal==='list'?'list':'guide');
  if(state.modal==='list'){
    document.querySelectorAll('.hotspot-group h3').forEach((h,i)=>h.textContent=`${String(i+1).padStart(2,'0')} ${stageNames[i]}`);
    document.querySelectorAll('.list-item').forEach(b=>b.children[2].textContent=hotspotTitle(byId[b.dataset.hotspot]));
  }else{
    document.querySelector('.guide-lead').textContent=t('guideLead');
    document.querySelectorAll('.guide-item').forEach((item,i)=>{
      item.querySelector('h3').textContent=t('guideTips')[i][0];
      item.querySelector('p').textContent=t('guideTips')[i][1];
    });
  }
}
// No navigation, panel rebuilding, world setters or camera changes on language switching.
function setLang(lang) {
  if(lang===getLang()||!setLanguage(lang))return getLang();
  stageNames.splice(0,stageNames.length,...t('stageNames'));
  descriptions.splice(0,descriptions.length,...t('descriptions'));
  if(world){
    updateStageText();updateHotspotText();updateScenarioText();updateModalText();
    markers.forEach(({h,button},i)=>button.setAttribute('aria-label',`${i+1} ${h.id} ${hotspotTitle(h)}`));
    quiz.render();pod.render();evidence.render();report.render();compactDisclaimer.render();
    world.refreshLanguage();syncLayout();render();
  }
  return getLang();
}
window.__app={setLang,getLang};

const introLayers=['tarp','straps','crate'];
function endIntro(){if(state.intro)for(const name of introLayers)world.setRemoval(name,0);state.intro=false;introStart=0;document.body.classList.remove('intro');$('intro-controls').hidden=true;controls.autoRotate=false;world.root.rotation.y=0;}
function skipIntro(){endIntro();setStage(1,true);}
function setStage(n,instant=true) {
  n=THREE.MathUtils.clamp(Math.round(Number(n)||1),1,7);if(!world)return;
  if(state.scenario>=0)exitScenario(false);endIntro();state.closed=false;closePanel(false);state.stage=n;applyPoses(n,instant);updateStageUI();moveCamera(defaults[n-1],instant);updateMarkers();render();
}
function closedUI(){document.body.classList.add('intro');$('intro-controls').hidden=false;world.setStageFocus([]);}
function showClosed(){endIntro();if(state.scenario>=0)exitScenario(false);showModal(null);closePanel(false);state.closed=true;state.stage=1;applyPoses(1,true,true);updateStageUI();setXray(false);closedUI();moveCamera(defaults[0],true);updateMarkers();render();}
function reassemble(){endIntro();if(state.scenario>=0)exitScenario(false);closePanel(false);state.stage=1;state.closed=true;applyPoses(1,false,true);updateStageUI();setXray(false);closedUI();moveCamera(defaults[0],false);}
function pointFor(h) {
  const part=world.parts[h.part];if(!part)return vec(h.position);return part.localToWorld(vec(h.position));
}
function openHotspot(id,instant=true) {
  const h=byId[id];if(!h)return;showModal(null);if(state.scenario>=0)exitScenario(false);endIntro();
  if(layerTween)applyPoses(state.stage,true,state.closed);
  if(state.stage!==h.stage||state.closed){state.stage=h.stage;state.closed=false;applyPoses(h.stage,true);updateStageUI();}
  state.selected=id;world.select(id);$('info-panel').hidden=false;$('info-panel').classList.remove('collapsed');document.body.classList.add('panel-open');
  $('hotspot-id').textContent=`${id} ・ ${String(hotspots.indexOf(h)+1).padStart(2,'0')}`;$('hotspot-title').textContent=hotspotTitle(h);$('hotspot-english').textContent=h.titleEn;
  $('severity').textContent=t(state.damaged[id]===false?'normalExample':'exception');
  $('hotspot-content').replaceChildren();
  const copy=hotspotCopy(h);
  for(const field of ['appearance','cause','risk','action','evidence']){
    const section=document.createElement('section');section.dataset.field=field;section.className=`info-section ${field==='action'?'action':''}`;
    const heading=document.createElement('h3');heading.textContent=t(field);section.appendChild(heading);
    if(Array.isArray(copy[field])){const ul=document.createElement('ul');copy[field].forEach(t=>{const li=document.createElement('li');li.textContent=t;ul.appendChild(li);});section.appendChild(ul);}
    else{const p=document.createElement('p');p.textContent=copy[field];section.appendChild(p);}$('hotspot-content').appendChild(section);
  }
  if(id==='B05'){
    const sim=document.createElement('div');sim.className='simulation';sim.innerHTML='<p class="graph-label" data-i18n="graphLabel"></p><svg class="graph" viewBox="0 0 300 100" role="img" data-i18n-aria-label="graphAria"><path d="M0 75H300M0 50H300M0 25H300" stroke="#344450" stroke-width=".6"/><path d="M0 77L25 75L40 77L70 75L95 77L112 72L120 80L128 15L136 88L145 56L154 79L170 74L195 76L230 74L270 77L300 75" stroke="#ff8a1f" stroke-width="2" fill="none"/><text x="142" y="22" fill="#e7a179" font-size="12">12.4 g</text></svg><small data-i18n="graphNote"></small><p class="simulation-note"></p>';$('hotspot-content').prepend(sim);
  }
  if(id==='E04'){
    const sim=document.createElement('div');sim.className='simulation';sim.innerHTML='<label for="humidity-slider"><span data-i18n="humidity"></span> <output id="humidity-value">45%</output></label><div class="hic-swatch" id="hic-swatches"></div><input id="humidity-slider" type="range" min="0" max="80" value="45" step="1" data-i18n-aria-label="humidityAria"><small data-i18n="humidityNote"></small><p class="simulation-note"></p>';$('hotspot-content').prepend(sim);
    for(let i=10;i<=60;i+=10){const s=document.createElement('span');s.textContent=`${i}%`;$('hic-swatches').appendChild(s);}
    const update=()=>{const value=Number($('humidity-slider').value);$('humidity-value').textContent=`${value}%`;world.setHumidity(value);$('hic-swatches').querySelectorAll('span').forEach((s,i)=>{const t=THREE.MathUtils.clamp((value-(i+1)*10+7)/14,0,1);s.style.backgroundColor=`#${new THREE.Color('#6589c8').lerp(new THREE.Color('#d897af'),t).getHexString()}`;});render();};$('humidity-slider').addEventListener('input',()=>{if(state.damaged.E04===false)setDamaged('E04',true);update();});update();
  }
  $('related-hotspots').innerHTML='<p class="related-label" data-i18n="related"></p><div class="related-chips"></div>';
  h.related.forEach(other=>{const item=byId[other];if(!item)return;const b=document.createElement('button');b.dataset.hotspot=item.id;b.textContent=`${item.id} ${hotspotTitle(item)}`;b.addEventListener('click',()=>openHotspot(other,false));$('related-hotspots').lastElementChild.appendChild(b);});
  applyStaticText($('info-panel'));updateHotspotText();$('panel-scroll').scrollTop=0;scene.updateMatrixWorld(true);const delta=pointFor(h).sub(vec(h.position));moveCamera(h.camera,instant,delta);updateMarkers();render();
}
// The exterior indicators also open from the model itself, not only from their markers.
const indicatorIds=['B01','B02','B03'],raycaster=new THREE.Raycaster();
let pressedAt=null;
function pickIndicator(event) {
  if(!world||!pressedAt||state.stage!==1||state.closed||state.intro||state.scenario>=0)return;
  if(Math.hypot(event.clientX-pressedAt[0],event.clientY-pressedAt[1])>6)return;
  scene.updateMatrixWorld(true);
  raycaster.setFromCamera(new THREE.Vector2(event.clientX/innerWidth*2-1,1-event.clientY/innerHeight*2),camera);
  const shown=object=>{for(let o=object;o;o=o.parent)if(!o.visible)return false;return true;};
  const {crate,straps,tarp}=world.layers;
  const hit=raycaster.intersectObjects([crate,straps,tarp],true).find(({object})=>shown(object));
  for(let o=hit?.object;o;o=o.parent){
    const id=indicatorIds.find(id=>world.variants[id].host===o);
    if(id){openHotspot(id,false);return;}
  }
}
renderer.domElement.addEventListener('pointerdown',event=>{pressedAt=[event.clientX,event.clientY];});
renderer.domElement.addEventListener('click',pickIndicator);
function updateStateToggle(){const damaged=state.damaged[state.selected]!==false;$('normal-state').setAttribute('aria-pressed',String(!damaged));$('damaged-state').setAttribute('aria-pressed',String(damaged));$('severity').textContent=t(damaged?'exception':'normalExample');}
function setDamaged(id,value){
  if(!byId[id])return;
  const changed=state.damaged[id]!==Boolean(value);
  state.damaged[id]=Boolean(value);world.setDamage(id,Boolean(value));if(state.selected===id)updateStateToggle();
  // Film, foil and foam give a short elastic answer while the two conditions are compared.
  if(changed&&!reduced&&state.scenario<0&&world.responseOf[id])response={kind:world.responseOf[id],start:performance.now()};
  render();
}
let response=null,impact=null;
function stepResponse(now){
  const t=(now-response.start)/1000;
  if(t>=1){world.setResponse(null,0);response=null;}
  else world.setResponse(response.kind,Math.exp(-4.5*t)*Math.cos(16*t)*(1-t));
}
// The tine gathers speed, touches the next layer, then the whole load rocks and settles.
const impactTravel=.62;
function strike(step){impact.struck=true;world.setDamage(chain[step-1],true);world.select(chain[step-1]);}
function finishImpact(){
  if(!impact)return;
  if(!impact.struck)strike(impact.step);
  world.tine.position.x=impact.to;world.setImpact(impact.step,null);impact=null;
}
function stepImpact(now){
  const t=(now-impact.start)/1000;
  world.tine.position.x=THREE.MathUtils.lerp(impact.from,impact.to,Math.min(1,t/impactTravel)**2.2);
  if(t<impactTravel)return;
  if(!impact.struck)strike(impact.step);
  if(t>impactTravel+1.6)finishImpact();else world.setImpact(impact.step,t-impactTravel);
}
function applyQuality(){
  renderer.setPixelRatio(pixelRatio());
  if(world){world.setQuality(qualityTiers[quality]);render();}
}
function setQuality(tier){
  if(!Object.hasOwn(qualityTiers,tier))return quality;
  quality=tier;autoCap=qualityTiers.auto.pixelRatioCap;slowFrames=0;$('quality-select').value=tier;
  try{localStorage.setItem('btc-quality',tier);}catch{/* Storage may be unavailable. */}
  applyQuality();
  return quality;
}
const qualityState=()=>({tier:quality,tiers:Object.keys(qualityTiers),pixelRatioCap:pixelRatioCap(),pixelRatio:pixelRatio(),
  shadowMapSize:qualityTiers[quality].shadowMapSize,detail:qualityTiers[quality].detail,particles:qualityTiers[quality].particles});
// Auto lowers only the pixel ratio, one notch at a time, when moving frames stay slow.
function watchFrameTime(seconds){
  if(quality!=='auto'||reduced||seconds>.25)return;
  slowFrames=seconds>.042?slowFrames+1:Math.max(0,slowFrames-1);
  if(slowFrames<16||autoCap<=1)return;
  slowFrames=0;autoCap=Math.max(1,Math.min(autoCap,devicePixelRatio)-.25);applyQuality();
}
function closePanel(reset=true){if(!world)return;const was=state.selected;state.selected=null;$('info-panel').hidden=true;document.body.classList.remove('panel-open');world.select(null);cameraOffset();if(reset&&was)moveCamera(defaults[state.stage-1],false);render();}
function setXray(value){state.xray=Boolean(value);world.setXray(state.xray);$('xray-button').setAttribute('aria-pressed',String(state.xray));render();}

function showModal(kind) {
  state.modal=kind;$('modal').hidden=!kind;if(!kind)return;
  $('modal-content').replaceChildren();$('modal-kicker').textContent=t(kind==='list'?'listKicker':'guideKicker');$('modal-title').textContent=t(kind==='list'?'list':'guide');
  if(kind==='list'){
    stageNames.forEach((title,i)=>{const g=document.createElement('section');g.className='hotspot-group';const h=document.createElement('h3');h.textContent=`${String(i+1).padStart(2,'0')} ${title}`;g.appendChild(h);hotspots.filter(x=>x.stage===i+1).forEach(x=>{const b=document.createElement('button');b.className='list-item';b.dataset.hotspot=x.id;const number=document.createElement('span');number.className='list-number';number.textContent=hotspots.indexOf(x)+1;const id=document.createElement('small');id.textContent=x.id;const name=document.createElement('span');name.textContent=hotspotTitle(x);const arrow=document.createElement('span');arrow.textContent='↗';b.append(number,id,name,arrow);b.addEventListener('click',()=>openHotspot(x.id,false));g.appendChild(b);});$('modal-content').appendChild(g);});
  } else {
    const lead=document.createElement('p');lead.className='guide-lead';lead.textContent=t('guideLead');$('modal-content').appendChild(lead);
    const tips=t('guideTips');tips.forEach(([title,text],i)=>{const div=document.createElement('section');div.className='guide-item';const number=document.createElement('span');number.textContent=`0${i+1}`;const content=document.createElement('div');const h=document.createElement('h3');h.textContent=title;const p=document.createElement('p');p.textContent=text;content.append(h,p);div.append(number,content);$('modal-content').appendChild(div);});
    const label=document.createElement('h3');label.className='eyebrow accent guide-disclaimer-heading';label.dataset.i18n='educationalOnly';label.textContent=t('educationalOnly');$('modal-content').appendChild(label);
    const disclaimer=document.createElement('p');disclaimer.className='disclaimer';disclaimer.dataset.i18n='simulationDisclaimer';disclaimer.textContent=t('simulationDisclaimer');$('modal-content').appendChild(disclaimer);
    const p=document.createElement('p');p.className='disclaimer';p.dataset.i18n='smallDisclaimer';p.textContent=t('smallDisclaimer');$('modal-content').appendChild(p);
  }
  $('modal-content').scrollTop=0;$('close-modal').focus({preventScroll:true});
}

const chain=['A01','C08','D01','D02','G01'];
let beforeScenario=null;
function setScenario(step) {
  step=Math.max(-1,Math.min(5,Math.round(step)));
  if(step<0){exitScenario();return;}
  finishImpact();
  const previous=state.scenario,entering=previous<0,tineFrom=world.tine.position.x;
  if(entering){beforeScenario={stage:state.stage,xray:state.xray,closed:state.closed};endIntro();closePanel(false);showModal(null);}
  const approaching=!reduced&&!entering&&step===previous+1;
  state.scenario=step;state.closed=false;state.playing=false;autoTime=0;document.body.classList.add('scenario');$('scenario-panel').hidden=false;
  layerTween=null;applyPoses(1,true,false);world.layers.tarp.visible=false;world.layers.straps.visible=false;world.layers.monitors.visible=false;
  // The script shows each recorded condition from the step that explains it. The next one appears on contact.
  const shown=approaching?step-1:step;
  chain.forEach((id,i)=>{state.damaged[id]=true;world.setDamage(id,i<shown);});
  setXray(true);world.setScenario(step);world.select(shown===step&&step?chain[step-1]:null);
  updateScenarioText();$('scenario-prev').disabled=step===0;$('scenario-next').disabled=step===5;$('scenario-play').textContent=t('play');$('scenario-play').setAttribute('aria-pressed','false');
  $('scenario-chain').replaceChildren();chain.forEach((id,i)=>{if(i){const a=document.createElement('i');a.textContent='›';$('scenario-chain').appendChild(a);}const s=document.createElement('span');s.classList.toggle('lit',i<step);s.textContent=id;$('scenario-chain').appendChild(s);});
  moveCamera({position:[-.92,3.0,8.0],target:[-.92,1.25,.25]},entering);
  if(approaching){impact={step,from:tineFrom,to:world.tineStops[step],start:performance.now(),struck:false};world.tine.position.x=tineFrom;}
  render();
}
function exitScenario(restore=true){if(state.scenario<0)return;finishImpact();state.scenario=-1;state.playing=false;chain.forEach(id=>world.setDamage(id,true));document.body.classList.remove('scenario');$('scenario-panel').hidden=true;world.setScenario(-1);world.select(null);setXray(beforeScenario?.xray||false);if(restore){state.stage=beforeScenario?.stage||1;state.closed=beforeScenario?.closed||false;applyPoses(state.stage,true,state.closed);updateStageUI();if(state.closed)closedUI();moveCamera(defaults[state.stage-1],true);}else applyPoses(state.stage,true,state.closed);cameraOffset();render();}

function updateMarkers() {
  if(!world)return;scene.updateMatrixWorld(true);camera.updateMatrixWorld(true);
  const projectedPoints=new Map();
  for(const {h} of markers){const p=pointFor(h),v=p.clone().project(camera);projectedPoints.set(h.id,{world:p,x:(v.x*.5+.5)*innerWidth,y:(-v.y*.5+.5)*innerHeight,z:v.z});}
  let scenarioRow=null;
  if(state.scenario>=0){
    const points=chain.map(id=>projectedPoints.get(id));
    const pitch=mobile?Math.min(62,(innerWidth-76)/4):72;
    const centre=THREE.MathUtils.clamp(points.reduce((n,p)=>n+p.x,0)/5,38+2*pitch,innerWidth-38-2*pitch);
    scenarioRow={start:centre-2*pitch,pitch,y:Math.max(frameRegion().top+40,Math.min(...points.map(p=>p.y))-64)};
    $('scenario-leaders').setAttribute('viewBox',`0 0 ${innerWidth} ${innerHeight}`);
  }
  const region=state.selected?frameRegion():null;
  markers.forEach(({h,button})=>{
    const show=!state.intro&&!state.closed&&(state.scenario>=0?chain.includes(h.id):(state.all||h.stage===state.stage));
    if(!show){button.hidden=true;button.style.display='none';return;}
    const p=projectedPoints.get(h.id),index=chain.indexOf(h.id);
    let x=p.x,y=p.y;
    if(scenarioRow){x=scenarioRow.start+index*scenarioRow.pitch;y=scenarioRow.y;const leader=$(`scenario-leader-${h.id}`);leader.setAttribute('d',`M ${p.x} ${p.y} L ${p.x} ${p.y-12} L ${x} ${y+18}`);}
    const onScreen=p.z>-1&&p.z<1&&x>=0&&x<=innerWidth&&y>=0&&y<=innerHeight&&(!region||(x>=region.left&&x<=region.right&&y>=region.top&&y<=region.bottom));
    button.hidden=!onScreen;button.style.display=onScreen?'grid':'none';if(!onScreen)return;
    button.style.transform=`translate(${x-22}px,${y-22}px)`;
    const current=state.scenario>0&&chain[state.scenario-1]===h.id;
    button.classList.toggle('active',state.selected===h.id||current);button.classList.toggle('scenario-current',current);
    const facing=(Math.abs(h.position[0])>1.3?new THREE.Vector3(Math.sign(h.position[0]),0,0):h.position[2]<-.5?new THREE.Vector3(0,0,-1):new THREE.Vector3(0,0,1));
    const occluded=state.scenario<0&&facing.dot(camera.position.clone().sub(p.world))<-.15;button.classList.toggle('occluded',occluded);button.style.zIndex=state.selected===h.id||current?'5':occluded?'2':'3';
  });
}
// State and markers update at once. The WebGL draw waits for the next frame, so several calls in one
// action (stage, selection, camera, language) cost a single draw.
let drawPending=false;
function render(){if(!world||!renderer)return;world.setScreenContext(state.stage,state.all,state.selected);world.updateHighlight();updateMarkers();drawPending=true;}
function draw(){drawPending=false;renderer.render(scene,camera);}
function tick() {
  requestAnimationFrame(tick);const passed=clock.getDelta(),dt=Math.min(passed,.05),now=performance.now();frame++;
  const animating = cameraTween || layerTween || state.intro || state.playing || response || impact;
  if(animating)watchFrameTime(passed);
  if(cameraTween){const t=Math.min(1,(now-cameraTween.start)/cameraTween.duration),e=ease(t);camera.position.lerpVectors(cameraTween.from,cameraTween.to,e);controls.target.lerpVectors(cameraTween.targetFrom,cameraTween.targetTo,e);if(t===1)cameraTween=null;}
  if(layerTween)stepLayers(now);
  if(response)stepResponse(now);
  if(impact)stepImpact(now);
  if(state.intro){const elapsed=(now-introStart)/1000;
    if(elapsed<4){if(!reduced)controls.autoRotate=true;controls.autoRotateSpeed=.65;}
    else{controls.autoRotate=false;const t=Math.min(1,(elapsed-4)/4.6);
      // The opening uses the same unpacking motion as the layer controls, at a slower pace.
      [[0,.48],[.18,.44],[.3,1]].forEach(([from,to],i)=>world.setRemoval(introLayers[i],(t-from)/(to-from)));
      if(t===1)skipIntro();
    }
  }
  if(state.playing&&state.scenario>=0){autoTime+=dt;if(state.scenario===0)world.tine.position.x=world.tineStops[0]+.30*ease(Math.min(1,autoTime/2.4));if(autoTime>3.8){const next=state.scenario<5?state.scenario+1:0;setScenario(next);state.playing=true;$('scenario-play').textContent=t('pause');$('scenario-play').setAttribute('aria-pressed','true');}}
  controls.update();
  if (controlsChanged || animating) render();
  controlsChanged = false;
  if (drawPending) draw();
}
function showTool(kind, open) {
  if (open) compactDisclaimer.close();
  if (!open && activeTool !== kind) return;
  const previousTool = activeTool;
  if (activeTool) $(`${activeTool}-overlay`).hidden = true;
  activeTool = open ? kind : null;
  document.body.classList.toggle('tool-open', open);
  document.querySelectorAll('.toolbar, .scene-tools, #intro-controls, #stage-dock, #marker-layer, #info-panel, #scenario-panel').forEach(element => {
    element.inert = open;
  });
  if (open) {
    showModal(null);
    const overlay = $(`${kind}-overlay`);
    overlay.hidden = false;
    if (kind === 'report' && previousTool !== kind) report.open();
    overlay.querySelector('[data-tool-close]').focus({ preventScroll: true });
  } else $(`${kind}-open`).focus({ preventScroll: true });
}

function bindUI(){
  document.querySelectorAll('[data-lang]').forEach(button=>button.addEventListener('click',()=>setLang(button.dataset.lang)));
  stageNames.forEach((name,i)=>{const b=document.createElement('button');b.className='stage-step';b.setAttribute('aria-label',`${i+1} ${name}`);const n=document.createElement('span');n.className='step-number';n.textContent=i+1;const label=document.createElement('span');label.textContent=name;b.append(n,label);b.addEventListener('click',()=>setStage(i+1,false));$('stage-steps').appendChild(b);});
  $('prev-stage').addEventListener('click',()=>setStage(state.stage-1,false));$('next-stage').addEventListener('click',()=>setStage(state.stage+1,false));
  $('skip-intro').addEventListener('click',skipIntro);$('reset-button').addEventListener('click',()=>{const h=byId[state.selected];moveCamera(h?h.camera:defaults[state.stage-1],false,h?pointFor(h).sub(vec(h.position)):new THREE.Vector3());});$('closed-button').addEventListener('click',reassemble);
  $('all-hotspots').addEventListener('change',e=>{state.all=e.target.checked;render();});$('list-button').addEventListener('click',()=>showModal('list'));$('guide-button').addEventListener('click',()=>showModal('guide'));$('close-modal').addEventListener('click',()=>showModal(null));$('modal').addEventListener('click',e=>{if(e.target===$('modal'))showModal(null);});
  $('xray-button').addEventListener('click',()=>{if(state.intro)skipIntro();setXray(!state.xray);});$('close-panel').addEventListener('click',()=>closePanel());
  $('normal-state').addEventListener('click',()=>setDamaged(state.selected,false));$('damaged-state').addEventListener('click',()=>setDamaged(state.selected,true));
  $('quality-select').value=quality;$('quality-select').addEventListener('change',event=>setQuality(event.target.value));
  $('collapse-panel').addEventListener('click',()=>{$('info-panel').classList.toggle('collapsed');cameraOffset();render();});
  $('scenario-button').addEventListener('click',()=>{setScenario(0);if(!reduced){state.playing=true;autoTime=0;$('scenario-play').textContent=t('pause');$('scenario-play').setAttribute('aria-pressed','true');}});$('exit-scenario').addEventListener('click',()=>exitScenario());$('scenario-prev').addEventListener('click',()=>setScenario(state.scenario-1));$('scenario-next').addEventListener('click',()=>setScenario(state.scenario+1));$('scenario-play').addEventListener('click',()=>{state.playing=!state.playing;autoTime=0;$('scenario-play').textContent=t(state.playing?'pause':'play');$('scenario-play').setAttribute('aria-pressed',String(state.playing));});
  for (const kind of ['quiz', 'pod', 'evidence', 'report']) {
    const overlay = $(`${kind}-overlay`);
    $(`${kind}-open`).addEventListener('click', () => showTool(kind, true));
    overlay.querySelectorAll('[data-tool-close]').forEach(button => {
      button.addEventListener('click', () => showTool(kind, false));
    });
    overlay.addEventListener('click', event => {
      if (event.target === overlay) showTool(kind, false);
    });
  }
  document.addEventListener('keydown',e=>{if(e.key==='Escape'){if(compactDisclaimer.close())return;if(activeTool)showTool(activeTool,false);else if(state.modal)showModal(null);else if(state.scenario>=0)exitScenario();else closePanel();}});
  // Keyboard focus stays inside the modal; all model controls remain available after closing it.
  $('modal').addEventListener('keydown',e=>{if(e.key!=='Tab')return;const buttons=[...$('modal').querySelectorAll('button')];const first=buttons[0],last=buttons.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}});
}
window.addEventListener('resize',()=>{mobile=matchMedia('(max-width: 700px)').matches;camera.aspect=innerWidth/innerHeight;camera.fov=mobile?43:39;renderer.setSize(innerWidth,innerHeight);renderer.setPixelRatio(pixelRatio());controls.enablePan=!phone;if(world){if(state.scenario>=0)moveCamera({position:[-.92,3.0,8.0],target:[-.92,1.25,.25]},true);else{const h=byId[state.selected];moveCamera(h?h.camera:defaults[state.stage-1],true,h?pointFor(h).sub(vec(h.position)):new THREE.Vector3());}}});
async function start(){
  const responses = await Promise.all(['hotspots', 'hotspots.en', 'quiz', 'pod', 'evidence'].map(name => fetch(`./data/${name}.json`)));
  if (responses.some(response => !response.ok)) throw new Error(t('dataError'));
  let podData, evidenceData;
  [hotspots, hotspotsEn, quizData, podData, evidenceData] = await Promise.all(responses.map(response => response.json()));
  byId = Object.fromEntries(hotspots.map(h => [h.id, h]));
  quiz = createQuiz(quizData);
  pod = createPod(podData);
  const showEvidence = open => showTool('evidence', open);
  const showReport = open => showTool('report', open);
  evidence = createEvidence(evidenceData, showEvidence, showReport);
  report = createReport(evidenceData, evidence, pod, phone);
  compactDisclaimer = createCompactDisclaimer(evidenceData.ui);
  world=buildWorld(scene,renderer,phone,hotspots);hotspots.forEach((h,i)=>{state.damaged[h.id]=true;const button=document.createElement('button');button.className='marker';button.setAttribute('data-id',h.id);button.setAttribute('aria-label',`${i+1} ${h.id} ${hotspotTitle(h)}`);const span=document.createElement('span');span.textContent=i+1;button.appendChild(span);button.addEventListener('click',()=>openHotspot(h.id,false));$('marker-layer').appendChild(button);markers.push({h,button});});
  for(const id of chain){const path=document.createElementNS('http://www.w3.org/2000/svg','path');path.id=`scenario-leader-${id}`;$('scenario-leaders').appendChild(path);}
  world.setQuality(qualityTiers[quality]);bindUI();showClosed();
  window.__app={setLang,getLang,skipIntro,showClosed,setStage:n=>setStage(n,true),openHotspot:id=>openHotspot(id,true),closePanel:()=>closePanel(false),setDamaged,setXray,scenario:setScenario,showList:bool=>showModal(bool?'list':null),showGuide:bool=>showModal(bool?'guide':null),
    showQuiz:bool=>showTool('quiz',bool),showPod:bool=>showTool('pod',bool),quizState:quiz.state,podState:pod.state,
    showEvidence,showReport,evidenceState:evidence.state,reportText:report.text,setEvidenceStatus:evidence.setStatus,
    setQuality,qualityState,
    setCamera(position,target){
      cameraTween=null;camera.clearViewOffset();camera.updateProjectionMatrix();
      controls.autoRotate=false;controls.minDistance=.35;
      camera.position.copy(vec(position));controls.target.copy(vec(target));controls.update();render();draw();
    }};
  draw();window.__ready=true;$('loading').classList.add('dismissed');
  if(reduced)skipIntro();else{state.intro=true;introStart=performance.now();}
  requestAnimationFrame(tick);
}
start().catch(error=>{$('loading-status').dataset.i18n='loadError';$('loading-status').textContent=t('loadError');console.error(error);});
