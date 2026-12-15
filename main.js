import * as THREE from 'three';
import { OrbitControls } from './vendor/OrbitControls.js';
import { buildWorld } from './js/scene.js';

const $ = id => document.getElementById(id);
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
let mobile = matchMedia('(max-width: 700px)').matches;
const phone = mobile || matchMedia('(pointer: coarse)').matches || /iPhone|iPad|Android/.test(navigator.userAgent);
const stageNames = ['外箱','監測裝置','固定與緩衝','PE 膜與防潮袋','乾燥劑與濕度卡','內層保護','設備本體'];
const descriptions = ['先記錄箱體全景，再檢查穿刺、水痕與搬運痕跡。','指示器提供運送線索，觸發不直接證明設備受損。','檢查固定與緩衝原位，先拍照，再進行處理。','逐層對照破口，確認袋體與熱封接縫的完整性。','搭配多項跡象判讀，濕度卡變色不等於進水。','檢查管路封帽、潔淨保護及機構運輸鎖。','外觀與功能分別確認，依原廠程序評估測試。'];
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
const scene = new THREE.Scene();scene.background = new THREE.Color('#18232d');scene.fog = new THREE.Fog('#18232d',16,45);
const camera = new THREE.PerspectiveCamera(mobile?43:39,innerWidth/innerHeight,.08,100);
let renderer,world,hotspots,byId,markers=[],cameraTween=null,layerTween=null,introStart=0,frame=0,autoTime=0;
const clock = new THREE.Clock();
try {
  renderer = new THREE.WebGLRenderer({antialias:true,alpha:false,powerPreference:'high-performance'});
  renderer.setPixelRatio(Math.min(devicePixelRatio,phone?1.5:2));renderer.setSize(innerWidth,innerHeight);
  renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.12;
  renderer.shadowMap.enabled=!phone;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
  $('viewport').appendChild(renderer.domElement);
} catch(error) {
  $('loading-status').textContent='無法建立三維畫面，請確認瀏覽器已啟用 WebGL。';throw error;
}
const controls = new OrbitControls(camera,renderer.domElement);
controls.enableDamping=true;controls.dampingFactor=.07;controls.enablePan=!phone;controls.minDistance=2.0;controls.maxDistance=mobile?24:16;controls.minPolarAngle=.15;controls.maxPolarAngle=Math.PI/2-.065;controls.target.set(0,1.25,0);
controls.addEventListener('start',()=>{cameraTween=null;if(state.intro)skipIntro();});

// Fit against actual UI bounds, including Safari safe areas and the current sheet height.
function syncLayout() {
  const dockHeight=$('stage-dock')?.getBoundingClientRect().height||128;
  document.documentElement.style.setProperty('--dock-height',`${dockHeight}px`);
  const toolbarBottom=$('guide-button').getBoundingClientRect().bottom;
  document.documentElement.style.setProperty('--toolbar-bottom',`${toolbarBottom}px`);
}
function frameRegion() {
  const width=innerWidth,height=innerHeight;
  const toolbarBottom=$('guide-button').getBoundingClientRect().bottom;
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
    const bounds=visibleBounds(world.root);
    if(state.scenario>=0)visibleBounds(world.scenarioGroup,bounds);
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
function poses(stage,closed=false) {
  const visible={base:true,equipment:true,accessory:true,inner:stage<=6,moisture:stage<=5,foil:stage<=4,outerPE:stage<=4,cushioning:stage<=3,bracing:stage<=3,monitors:stage<=2,crate:stage===1,straps:stage===1,tarp:stage===1};
  return Object.fromEntries(Object.keys(world.layers).map(name=>[name,{visible:visible[name],position:new THREE.Vector3(name==='equipment'&&state.damaged.C05!==false?.035:0,0,0),scale:new THREE.Vector3(1,1,1)}]).map(([name,p])=>{
    return [name,p];
  }));
}
function applyPoses(stage,instant=false,closed=false) {
  const to=poses(stage,closed);world.setTarpPose(closed);
  if(instant||reduced){layerTween=null;for(const [name,p] of Object.entries(to)){const g=world.layers[name];g.position.copy(p.position);g.scale.copy(p.scale);g.visible=p.visible;}world.updateHighlight();return;}
  const from={};
  for(const [name,p] of Object.entries(to)){
    const g=world.layers[name];from[name]={position:g.position.clone(),scale:g.scale.clone(),wasVisible:g.visible};
    if(!g.visible&&p.visible){g.position.copy(p.position).add(new THREE.Vector3(name==='crate'?1:0,.7,0));from[name].position.copy(g.position);}
    if(g.visible&&!p.visible)p.position.add(new THREE.Vector3(name==='crate'?2:0,name==='tarp'?2:1.4,name==='straps'?-1:0));
    g.visible=g.visible||p.visible;
  }
  layerTween={from,to,start:performance.now(),duration:650};
}
function updateStageUI() {
  world.setStageFocus([['crate','straps','tarp'],['monitors'],['bracing','cushioning'],['outerPE','foil'],['moisture'],['inner'],['equipment']][state.stage-1]);
  $('large-stage').textContent=String(state.stage).padStart(2,'0');$('stage-name').textContent=stageNames[state.stage-1];$('stage-description').textContent=descriptions[state.stage-1];
  const count=hotspots.filter(h=>h.stage===state.stage).length;
  $('mobile-stage-chip').textContent=`${String(state.stage).padStart(2,'0')} ${stageNames[state.stage-1]} ・ ${count} 個熱點`;
  $('stage-count').textContent=count;$('stage-indicator').textContent=`${state.stage} / 7 ${stageNames[state.stage-1]}`;
  $('prev-stage').disabled=state.stage===1;$('next-stage').disabled=state.stage===7;
  document.querySelectorAll('.stage-step').forEach((b,i)=>{if(i+1===state.stage)b.setAttribute('aria-current','step');else b.removeAttribute('aria-current');b.classList.toggle('past',i+1<state.stage);});
}
function endIntro(){if(world?.cratePanels)for(const g of Object.values(world.cratePanels)){g.position.copy(g.userData.home);g.rotation.set(0,0,0);}state.intro=false;introStart=0;document.body.classList.remove('intro');$('intro-controls').hidden=true;controls.autoRotate=false;world.root.rotation.y=0;}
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
  if(state.stage!==h.stage||state.closed){state.stage=h.stage;state.closed=false;applyPoses(h.stage,true);updateStageUI();}
  state.selected=id;world.select(id);$('info-panel').hidden=false;$('info-panel').classList.remove('collapsed');document.body.classList.add('panel-open');
  $('hotspot-id').textContent=`${id} ・ ${String(hotspots.indexOf(h)+1).padStart(2,'0')}`;$('hotspot-title').textContent=h.titleZh;$('hotspot-english').textContent=h.titleEn;
  $('severity').textContent=state.damaged[id]===false?'正常示意':'檢查異常';
  $('hotspot-content').replaceChildren();
  for(const [field,title] of [['appearance','異常外觀'],['cause','可能原因'],['risk','潛在風險'],['action','收貨當下怎麼做'],['evidence','應保存的證據']]){
    const section=document.createElement('section');section.className=`info-section ${field==='action'?'action':''}`;
    const heading=document.createElement('h3');heading.textContent=title;section.appendChild(heading);
    if(Array.isArray(h[field])){const ul=document.createElement('ul');h[field].forEach(t=>{const li=document.createElement('li');li.textContent=t;ul.appendChild(li);});section.appendChild(ul);}
    else{const p=document.createElement('p');p.textContent=h[field];section.appendChild(p);}$('hotspot-content').appendChild(section);
  }
  if(id==='B05'){
    const sim=document.createElement('div');sim.className='simulation';sim.innerHTML='<p class="graph-label">示例事件曲線 ・ 峰值 12.4 g</p><svg class="graph" viewBox="0 0 300 100" role="img" aria-label="教學示例衝擊曲線，峰值 12.4 g"><path d="M0 75H300M0 50H300M0 25H300" stroke="#344450" stroke-width=".6"/><path d="M0 77L25 75L40 77L70 75L95 77L112 72L120 80L128 15L136 88L145 56L154 79L170 74L195 76L230 74L270 77L300 75" stroke="#ff8a1f" stroke-width="2" fill="none"/><text x="142" y="22" fill="#e7a179" font-size="12">12.4 g</text></svg><small>數值、波形與門檻均為教學示例，實際依記錄器規格、原始資料及原廠允收標準。</small>';$('hotspot-content').prepend(sim);
  }
  if(id==='E04'){
    const sim=document.createElement('div');sim.className='simulation';sim.innerHTML='<label for="humidity-slider">濕度模擬 <output id="humidity-value">45%</output></label><div class="hic-swatch" id="hic-swatches"></div><input id="humidity-slider" type="range" min="0" max="80" value="45" step="1" aria-label="濕度 0% 到 80%"><small>0% 至 80% 示意模擬。濕度卡變色不等於進水，須搭配乾燥劑、凝結水與鏽蝕跡象判斷。實際變色規則依卡片規格。</small>';$('hotspot-content').prepend(sim);
    for(let i=10;i<=60;i+=10){const s=document.createElement('span');s.textContent=`${i}%`;$('hic-swatches').appendChild(s);}
    const update=()=>{const value=Number($('humidity-slider').value);$('humidity-value').textContent=`${value}%`;world.setHumidity(value);$('hic-swatches').querySelectorAll('span').forEach((s,i)=>{const t=THREE.MathUtils.clamp((value-(i+1)*10+7)/14,0,1);s.style.backgroundColor=`#${new THREE.Color('#6589c8').lerp(new THREE.Color('#d897af'),t).getHexString()}`;});render();};$('humidity-slider').addEventListener('input',()=>{if(state.damaged.E04===false)setDamaged('E04',true);update();});update();
  }
  $('related-hotspots').innerHTML='<p class="related-label">接著對照這些線索</p><div class="related-chips"></div>';
  h.related.forEach(other=>{const item=byId[other];if(!item)return;const b=document.createElement('button');b.textContent=`${item.id} ${item.titleZh}`;b.addEventListener('click',()=>openHotspot(other,false));$('related-hotspots').lastElementChild.appendChild(b);});
  updateStateToggle();$('panel-scroll').scrollTop=0;scene.updateMatrixWorld(true);const delta=pointFor(h).sub(vec(h.position));moveCamera(h.camera,instant,delta);updateMarkers();render();
}
function updateStateToggle(){const damaged=state.damaged[state.selected]!==false;$('normal-state').setAttribute('aria-pressed',String(!damaged));$('damaged-state').setAttribute('aria-pressed',String(damaged));$('severity').textContent=damaged?'檢查異常':'正常示意';}
function setDamaged(id,value){if(!byId[id])return;state.damaged[id]=Boolean(value);world.setDamage(id,Boolean(value));if(state.selected===id)updateStateToggle();render();}
function closePanel(reset=true){if(!world)return;const was=state.selected;state.selected=null;$('info-panel').hidden=true;document.body.classList.remove('panel-open');world.select(null);cameraOffset();if(reset&&was)moveCamera(defaults[state.stage-1],false);render();}
function setXray(value){state.xray=Boolean(value);world.setXray(state.xray);$('xray-button').setAttribute('aria-pressed',String(state.xray));render();}

function showModal(kind) {
  state.modal=kind;$('modal').hidden=!kind;if(!kind)return;
  $('modal-content').replaceChildren();$('modal-kicker').textContent=kind==='list'?'由線索開始，逐層追查':'先保存證據，再判斷風險';$('modal-title').textContent=kind==='list'?'熱點清單':'到貨檢查重點';
  if(kind==='list'){
    stageNames.forEach((title,i)=>{const g=document.createElement('section');g.className='hotspot-group';const h=document.createElement('h3');h.textContent=`${String(i+1).padStart(2,'0')} ${title}`;g.appendChild(h);hotspots.filter(x=>x.stage===i+1).forEach(x=>{const b=document.createElement('button');b.className='list-item';const number=document.createElement('span');number.className='list-number';number.textContent=hotspots.indexOf(x)+1;const id=document.createElement('small');id.textContent=x.id;const name=document.createElement('span');name.textContent=x.titleZh;const arrow=document.createElement('span');arrow.textContent='↗';b.append(number,id,name,arrow);b.addEventListener('click',()=>openHotspot(x.id,false));g.appendChild(b);});$('modal-content').appendChild(g);});
  } else {
    const lead=document.createElement('p');lead.className='guide-lead';lead.textContent='外箱完好不代表設備沒事，外箱破了也不代表設備一定壞。';$('modal-content').appendChild(lead);
    const tips=[
      ['先拍照，再處理','發現異常先拍全景、中距離、近照加比例尺及箱號標籤。不要先鎖回螺栓，不要丟棄包材、斷件或指示器。'],
      ['指示器是線索','ShockWatch／TiltWatch 為指示器類型示例。觸發只代表運送中曾發生超過設定值的衝擊或傾斜，不直接證明設備損壞；門檻值僅為示例，實際依標籤規格。'],
      ['檢查阻隔的完整性','鋁箔袋鬆弛不必然代表失去防潮功能，須確認是否有破孔或封口開裂。依拆包順序保留每層損傷的方向與相對位置。'],
      ['受潮須綜合判讀','濕度卡變色不等於進水，須搭配乾燥劑狀態、凝結水與鏽蝕跡象判斷。可能的成因與發生時間均須進一步確認。'],
      ['簽收具體註記，立即通知','在簽收單寫明孔洞、紅色指示器或水痕的位置與數量，不要只寫「外觀良好」或空白簽收。立即通知保險經紀人或保險公司，並在適用期限內以書面向運送人提出貨損通知以保留追償權，必要時會同公證人檢驗。'],
      ['不要急著通電','可能有冷凝水、腐蝕或隱藏損傷，先依原廠程序評估。是否受損、事故原因及後續處理均須依具體證據確認。']
    ];tips.forEach(([title,text],i)=>{const div=document.createElement('section');div.className='guide-item';const number=document.createElement('span');number.textContent=`0${i+1}`;const content=document.createElement('div');const h=document.createElement('h3');h.textContent=title;const p=document.createElement('p');p.textContent=text;content.append(h,p);div.append(number,content);$('modal-content').appendChild(div);});
    const p=document.createElement('p');p.className='disclaimer';p.textContent='教學示意，實際以原廠包裝規範與允收標準為準。';$('modal-content').appendChild(p);
  }
  $('modal-content').scrollTop=0;$('close-modal').focus({preventScroll:true});
}

const chain=['A01','C08','D01','D02','G01'];
const scenarioCaptions=[
  ['叉齒進入：沿固定高度觀察','此情境為教學假設。叉齒沿同一直線前進，先記錄高度、方向與箱體原位，須再比對現場證據。'],
  ['01 木箱側板被穿刺','A01：孔口與木纖維方向可能指出受力路徑。先保存原位全景與比例尺照片，須進一步確認。'],
  ['02 緩衝泡棉被壓扁撕裂','C08：對照外箱孔位與泡棉撕口，觀察是否同高且同向。不要先移動或丟棄泡棉。'],
  ['03 外層 PE 膜被撕裂','D01：沿路徑繼續檢查薄膜翻片與拉伸方向。薄膜破損本身不直接證明防潮袋失效。'],
  ['04 鋁箔防潮袋被穿孔','D02：確認袋體是否有對應破孔，並保留原位。後續受潮風險須搭配乾燥劑、濕度卡與凝結水判斷。'],
  ['05 設備外殼凹陷，對照完整路徑','G01：各層損傷應能沿同一高度與方向串連；若無法對齊，可能有不同成因，須進一步確認。凹陷也不直接證明功能失效，應依原廠程序檢驗。']
];
let beforeScenario=null;
function setScenario(step) {
  step=Math.max(-1,Math.min(5,Math.round(step)));
  if(step<0){exitScenario();return;}
  if(state.scenario<0){beforeScenario={stage:state.stage,xray:state.xray,closed:state.closed};endIntro();closePanel(false);showModal(null);}
  state.scenario=step;state.closed=false;state.playing=false;autoTime=0;document.body.classList.add('scenario');$('scenario-panel').hidden=false;
  layerTween=null;applyPoses(1,true,false);world.layers.tarp.visible=false;world.layers.straps.visible=false;world.layers.monitors.visible=false;
  chain.forEach(id=>setDamaged(id,true));setXray(true);world.setScenario(step);world.select(step?chain[step-1]:null);
  $('scenario-title').textContent=scenarioCaptions[step][0];$('scenario-caption').textContent=scenarioCaptions[step][1];$('scenario-prev').disabled=step===0;$('scenario-next').disabled=step===5;$('scenario-play').textContent='自動播放';$('scenario-play').setAttribute('aria-pressed','false');
  $('scenario-chain').replaceChildren();chain.forEach((id,i)=>{if(i){const a=document.createElement('i');a.textContent='›';$('scenario-chain').appendChild(a);}const s=document.createElement('span');s.classList.toggle('lit',i<step);s.textContent=id;$('scenario-chain').appendChild(s);});
  moveCamera({position:[-.92,3.0,8.0],target:[-.92,1.25,.25]},true);updateMarkers();render();
}
function exitScenario(restore=true){if(state.scenario<0)return;state.scenario=-1;state.playing=false;document.body.classList.remove('scenario');$('scenario-panel').hidden=true;world.setScenario(-1);world.select(null);setXray(beforeScenario?.xray||false);if(restore){state.stage=beforeScenario?.stage||1;state.closed=beforeScenario?.closed||false;applyPoses(state.stage,true,state.closed);updateStageUI();if(state.closed)closedUI();moveCamera(defaults[state.stage-1],true);}cameraOffset();updateMarkers();render();}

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
function render(){if(!world||!renderer)return;world.setScreenContext(state.stage,state.all,state.selected);world.updateHighlight();updateMarkers();renderer.render(scene,camera);}
function tick() {
  requestAnimationFrame(tick);const dt=Math.min(clock.getDelta(),.05),now=performance.now();frame++;
  if(cameraTween){const t=Math.min(1,(now-cameraTween.start)/cameraTween.duration),e=ease(t);camera.position.lerpVectors(cameraTween.from,cameraTween.to,e);controls.target.lerpVectors(cameraTween.targetFrom,cameraTween.targetTo,e);if(t===1)cameraTween=null;}
  if(layerTween){const t=Math.min(1,(now-layerTween.start)/layerTween.duration),e=ease(t);for(const [name,p] of Object.entries(layerTween.to)){const g=world.layers[name],from=layerTween.from[name];g.position.lerpVectors(from.position,p.position,e);g.scale.lerpVectors(from.scale,p.scale,e);if(t===1)g.visible=p.visible;}if(t===1)layerTween=null;}
  if(state.intro){const elapsed=(now-introStart)/1000;
    if(elapsed<4){if(!reduced)controls.autoRotate=true;controls.autoRotateSpeed=.65;}
    else{controls.autoRotate=false;const t=ease(Math.min(1,(elapsed-4)/4.5));world.layers.tarp.position.set(t*.5,t*3,-t*3);world.layers.straps.position.y=t*3.3;world.layers.crate.position.y=0;
      // Individual wall panels peel outward after the lid begins lifting.
      for(const [name,g] of Object.entries(world.cratePanels)){g.position.copy(g.userData.home);if(name==='top'){g.position.y+=t*2.4;g.position.z-=t;}else{const direction=new THREE.Vector3(g.position.x,0,g.position.z).normalize();g.position.addScaledVector(direction,t*2.3);g.rotation.x=t*(name==='front'?1.5:name==='back'?-1.5:0);g.rotation.z=t*(name==='left'?1.5:name==='right'?-1.5:0);}}
      if(t===1)skipIntro();
    }
  }
  if(state.playing&&state.scenario>=0){autoTime+=dt;if(state.scenario===0)world.tine.position.x=THREE.MathUtils.lerp(-2.55,-1.52,Math.min(1,autoTime/2));if(autoTime>3.8){const next=state.scenario<5?state.scenario+1:0;setScenario(next);state.playing=true;$('scenario-play').textContent='暫停播放';$('scenario-play').setAttribute('aria-pressed','true');}}
  controls.update();render();
}
function bindUI(){
  stageNames.forEach((name,i)=>{const b=document.createElement('button');b.className='stage-step';b.setAttribute('aria-label',`${i+1} ${name}`);const n=document.createElement('span');n.className='step-number';n.textContent=i+1;const label=document.createElement('span');label.textContent=name;b.append(n,label);b.addEventListener('click',()=>setStage(i+1,false));$('stage-steps').appendChild(b);});
  $('prev-stage').addEventListener('click',()=>setStage(state.stage-1,false));$('next-stage').addEventListener('click',()=>setStage(state.stage+1,false));
  $('skip-intro').addEventListener('click',skipIntro);$('reset-button').addEventListener('click',()=>{const h=byId[state.selected];moveCamera(h?h.camera:defaults[state.stage-1],false,h?pointFor(h).sub(vec(h.position)):new THREE.Vector3());});$('closed-button').addEventListener('click',reassemble);
  $('all-hotspots').addEventListener('change',e=>{state.all=e.target.checked;render();});$('list-button').addEventListener('click',()=>showModal('list'));$('guide-button').addEventListener('click',()=>showModal('guide'));$('close-modal').addEventListener('click',()=>showModal(null));$('modal').addEventListener('click',e=>{if(e.target===$('modal'))showModal(null);});
  $('xray-button').addEventListener('click',()=>{if(state.intro)skipIntro();setXray(!state.xray);});$('close-panel').addEventListener('click',()=>closePanel());
  $('normal-state').addEventListener('click',()=>setDamaged(state.selected,false));$('damaged-state').addEventListener('click',()=>setDamaged(state.selected,true));
  $('collapse-panel').addEventListener('click',()=>{$('info-panel').classList.toggle('collapsed');cameraOffset();render();});
  $('scenario-button').addEventListener('click',()=>{setScenario(0);if(!reduced){state.playing=true;autoTime=0;$('scenario-play').textContent='暫停播放';$('scenario-play').setAttribute('aria-pressed','true');}});$('exit-scenario').addEventListener('click',()=>exitScenario());$('scenario-prev').addEventListener('click',()=>setScenario(state.scenario-1));$('scenario-next').addEventListener('click',()=>setScenario(state.scenario+1));$('scenario-play').addEventListener('click',()=>{state.playing=!state.playing;autoTime=0;$('scenario-play').textContent=state.playing?'暫停播放':'自動播放';$('scenario-play').setAttribute('aria-pressed',String(state.playing));});
  document.addEventListener('keydown',e=>{if(e.key==='Escape'){if(state.modal)showModal(null);else if(state.scenario>=0)exitScenario();else closePanel();}});
  // Keyboard focus stays inside the modal; all model controls remain available after closing it.
  $('modal').addEventListener('keydown',e=>{if(e.key!=='Tab')return;const buttons=[...$('modal').querySelectorAll('button')];const first=buttons[0],last=buttons.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}});
}
window.addEventListener('resize',()=>{mobile=matchMedia('(max-width: 700px)').matches;camera.aspect=innerWidth/innerHeight;camera.fov=mobile?43:39;renderer.setSize(innerWidth,innerHeight);renderer.setPixelRatio(Math.min(devicePixelRatio,phone?1.5:2));controls.enablePan=!phone;if(world){if(state.scenario>=0)moveCamera({position:[-.92,3.0,8.0],target:[-.92,1.25,.25]},true);else{const h=byId[state.selected];moveCamera(h?h.camera:defaults[state.stage-1],true,h?pointFor(h).sub(vec(h.position)):new THREE.Vector3());}}});
async function start(){
  const response=await fetch('./data/hotspots.json');if(!response.ok)throw new Error('無法讀取熱點資料');hotspots=await response.json();byId=Object.fromEntries(hotspots.map(h=>[h.id,h]));
  world=buildWorld(scene,renderer,phone,hotspots);hotspots.forEach((h,i)=>{state.damaged[h.id]=true;const button=document.createElement('button');button.className='marker';button.setAttribute('data-id',h.id);button.setAttribute('aria-label',`${i+1} ${h.id} ${h.titleZh}`);const span=document.createElement('span');span.textContent=i+1;button.appendChild(span);button.addEventListener('click',()=>openHotspot(h.id,false));$('marker-layer').appendChild(button);markers.push({h,button});});
  for(const id of chain){const path=document.createElementNS('http://www.w3.org/2000/svg','path');path.id=`scenario-leader-${id}`;$('scenario-leaders').appendChild(path);}
  bindUI();showClosed();
  window.__app={skipIntro,showClosed,setStage:n=>setStage(n,true),openHotspot:id=>openHotspot(id,true),closePanel:()=>closePanel(false),setDamaged,setXray,scenario:setScenario,showList:bool=>showModal(bool?'list':null),showGuide:bool=>showModal(bool?'guide':null)};
  renderer.render(scene,camera);window.__ready=true;$('loading').classList.add('dismissed');
  if(reduced)skipIntro();else{state.intro=true;introStart=performance.now();}
  requestAnimationFrame(tick);
}
start().catch(error=>{$('loading-status').textContent='載入失敗，請使用本機 HTTP 伺服器開啟頁面，並確認資料檔案完整。';console.error(error);});
