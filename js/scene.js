import * as THREE from 'three';
import { t, getLang } from './i18n.js';
import {
  createWoodPBRSet, createBrushedMetalPBRSet, createPowderCoatPBRSet, createVacuumFoilPBRSet,
  createBeveledBoxGeometry, createIndustrialIBL, createContactShadow
} from './realism-utils.js';

const V = (a) => new THREE.Vector3(...a);
let seed = 6157;
const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const clamp = THREE.MathUtils.clamp;

export function buildWorld(scene, renderer, mobile, hotspots) {
  const layers = {}, parts = {}, variants = {}, textureCache = new Map(), localizedTextures = [];
  const root = new THREE.Group(); scene.add(root);
  const makeLayer = name => { const g = new THREE.Group(); g.name = name; root.add(g); layers[name] = g; return g; };
  ['base','equipment','inner','moisture','foil','outerPE','cushioning','bracing','monitors','crate','straps','tarp','accessory'].forEach(makeLayer);
  function canvasTexture(name, draw, localized = false) {
    if (textureCache.has(name)) return textureCache.get(name);
    const c = document.createElement('canvas'); c.width = c.height = 512;
    draw(c.getContext('2d'),512); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = Math.min(4,renderer.capabilities.getMaxAnisotropy()); textureCache.set(name,t);
    if(localized)localizedTextures.push(()=>{const context=c.getContext('2d');context.clearRect(0,0,512,512);draw(context,512);t.needsUpdate=true;});
    return t;
  }
  const woodTex = canvasTexture('pine',(c,s) => {
    c.fillStyle='#b99a65'; c.fillRect(0,0,s,s);
    for(let i=0;i<2000;i++){const y=rand()*s; c.strokeStyle=`rgba(${rand()>.5?'65,39,13':'240,216,167'},${.04+rand()*.13})`;c.lineWidth=.4+rand()*1.4;c.beginPath();c.moveTo(0,y);c.bezierCurveTo(120,y+rand()*9,350,y-rand()*9,s,y+rand()*5);c.stroke();}
    for(let n=0;n<6;n++){const x=rand()*s,y=rand()*s;for(let i=0;i<9;i++){c.strokeStyle=`rgba(72,43,16,${.12-i*.009})`;c.lineWidth=1;c.beginPath();c.ellipse(x,y,7+i*5,2+i*1.9,.02,0,Math.PI*2);c.stroke();}}
    c.fillStyle='#503b2322';for(let y=0;y<s;y+=85){c.fillRect(0,y,s,2);}
  });
  const wood = new THREE.MeshStandardMaterial({map:woodTex,roughness:.88,color:'#c7ad83'});
  const freshWood = new THREE.MeshStandardMaterial({map:woodTex,roughness:1,color:'#d9c08d'});
  const steel = new THREE.MeshStandardMaterial({color:'#9daab4',metalness:.85,roughness:.38});
  const darkSteel = new THREE.MeshStandardMaterial({color:'#3a4650',metalness:.75,roughness:.48});
  const painted = new THREE.MeshStandardMaterial({color:'#c5cdd0',metalness:.3,roughness:.4});
  const graphite = new THREE.MeshStandardMaterial({color:'#39434a',metalness:.4,roughness:.48});
  const rubber = new THREE.MeshStandardMaterial({color:'#24292d',roughness:.92});
  const orange = new THREE.MeshStandardMaterial({color:'#ff8a1f',roughness:.55});
  const yellow = new THREE.MeshStandardMaterial({color:'#efbd32',metalness:.25,roughness:.45});
  const red = new THREE.MeshStandardMaterial({color:'#e5322d',roughness:.5});
  const foam = new THREE.MeshStandardMaterial({color:'#d3b5ba',roughness:1});
  const tarp = new THREE.MeshStandardMaterial({color:'#354a40',roughness:.91,side:THREE.DoubleSide});
  const pe = new THREE.MeshStandardMaterial({color:'#b6d6dc',transparent:true,opacity:.13,roughness:.35,metalness:.05,side:THREE.DoubleSide,depthWrite:false});
  const esd = new THREE.MeshStandardMaterial({color:'#d49eb7',transparent:true,opacity:.29,roughness:.5,side:THREE.DoubleSide,depthWrite:false});
  const geometries = {box:new THREE.BoxGeometry(1,1,1),cyl:new THREE.CylinderGeometry(1,1,1,24),ball:new THREE.SphereGeometry(1,10,7)};
  function mesh(geo,mat,pos,parent=layers.equipment,scale) {
    const m=new THREE.Mesh(geo,mat);m.position.fromArray(pos);if(scale)m.scale.fromArray(scale);parent.add(m);m.castShadow=!mobile;m.receiveShadow=!mobile;return m;
  }
  const detail = m => {m.userData.focusDetail=true;return m;};
  function box(pos,size,mat=painted,parent=layers.equipment){return mesh(geometries.box,mat,pos,parent,size);}
  function cyl(pos,r,h,mat=steel,parent=layers.equipment,axis='y') {const m=mesh(geometries.cyl,mat,pos,parent,[r,h,r]);if(axis==='z')m.rotation.x=Math.PI/2;if(axis==='x')m.rotation.z=Math.PI/2;return m;}
  function ball(pos,r,mat,parent){return mesh(geometries.ball,mat,pos,parent,[r,r,r]);}
  function path(points,r,mat,parent=layers.equipment){const curve=new THREE.CatmullRomCurve3(points.map(V));return mesh(new THREE.TubeGeometry(curve,Math.max(6,points.length*5),r,7,false),mat,[0,0,0],parent);}
  function link(a,b,r,mat,parent){const av=V(a),bv=V(b);const m=cyl(av.clone().add(bv).multiplyScalar(.5).toArray(),r,av.distanceTo(bv),mat,parent);m.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),bv.sub(av).normalize());return m;}
  function decal(texture,pos,size,parent,axis='z',opacity=1){const mat=new THREE.MeshStandardMaterial({map:texture,transparent:true,opacity,roughness:.95,side:THREE.DoubleSide,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2});const m=mesh(new THREE.PlaneGeometry(...size),mat,pos,parent);if(axis==='x')m.rotation.y=Math.PI/2;if(axis==='nx')m.rotation.y=-Math.PI/2;return m;}
  function labelTexture(key,bg='#e2dfce',color='#252d2d') {
    return canvasTexture(key,c=>{
      const copy=t('canvas')[key];
      c.fillStyle=bg;c.fillRect(0,0,512,512);c.strokeStyle=color;c.lineWidth=8;c.strokeRect(15,15,482,482);c.fillStyle=color;c.textAlign='center';
      copy.forEach((text,i)=>{
        const weight=i===0?'bold ':'';let size=copy.length>4?46:60;
        c.font=`${weight}${size}px sans-serif`;
        if(c.measureText(text).width>460){size*=460/c.measureText(text).width;c.font=`${weight}${size}px sans-serif`;}
        c.fillText(text,256,95+i*(340/Math.max(1,copy.length-1)));
      });
    },true);
  }
  const byId=Object.fromEntries(hotspots.map(h=>[h.id,h]));
  function variant(id,layer,create) {
    const host=new THREE.Group(),normal=new THREE.Group(),damaged=new THREE.Group();layers[layer].add(host);host.add(normal,damaged);create(normal,false,byId[id].position);create(damaged,true,byId[id].position);
    normal.visible=false;damaged.traverse(o=>{if(o.isMesh){o.userData.damage=id;if(['A01','A02','A04','D01','D02'].includes(id)&&['BoxGeometry','PlaneGeometry'].includes(o.geometry.type)){o.geometry.computeBoundingBox();const size=o.geometry.boundingBox.getSize(new THREE.Vector3()).multiply(o.scale);o.userData.damageEnvelope=Math.max(size.x,size.y,size.z)>.7;}}});parts[byId[id].part]=host;variants[id]={host,normal,damaged,state:true,layer};host.name=byId[id].part;return host;
  }
  function splinter(pos,parent,axis='x',count=12,spread=.22,material=freshWood) {
    for(let i=0;i<count;i++){
      const a=rand()*Math.PI*2;const p=[...pos];p[1]+=Math.sin(a)*spread;p[axis==='x'?2:0]+=Math.cos(a)*spread;
      const m=box(p,[.02,.02,.1+rand()*.12],material,parent);if(axis==='z')m.rotation.y=Math.PI/2;m.rotation.x=a;m.rotation.z=(rand()-.5)*1.5;
    }
  }
  function holedWall(parent,pos,width,height,depth,mat,axis='x',holeW=.27,holeH=.16) {
    const [x,y,z]=pos;
    const rect=(u,v,w,h)=>axis==='x'?box([x,y+v,z+u],[depth,h,w],mat,parent):box([x+u,y+v,z],[w,h,depth],mat,parent);
    rect(0,(height+holeH)/4,width,(height-holeH)/2);rect(0,-(height+holeH)/4,width,(height-holeH)/2);
    rect((width+holeW)/4,0,(width-holeW)/2,holeH);rect(-(width+holeW)/4,0,(width-holeW)/2,holeH);
  }
  function noisyBox(pos,size,mat,parent,amount=.01){const geo=new THREE.BoxGeometry(...size,14,14,14);const a=geo.attributes.position;for(let i=0;i<a.count;i++){const x=a.getX(i),y=a.getY(i),z=a.getZ(i);a.setXYZ(i,x+(rand()-.5)*amount,y+(rand()-.5)*amount,z+(rand()-.5)*amount);}geo.computeVertexNormals();return mesh(geo,mat,pos,parent);}
  const ibl = createIndustrialIBL(renderer, scene, mobile);
  renderer.toneMappingExposure = 1.02;
  scene.add(new THREE.HemisphereLight('#edf1f4','#3b444d',.95));
  const key=new THREE.DirectionalLight('#fff6eb',2.35);key.position.set(-3,7,5);key.castShadow=!mobile;key.shadow.mapSize.set(1024,1024);key.shadow.camera.left=-5;key.shadow.camera.right=5;key.shadow.camera.top=5;key.shadow.camera.bottom=-5;key.shadow.normalBias=.025;scene.add(key);
  const rim=new THREE.DirectionalLight('#e1e9f2',1.3);rim.position.set(4,4,-5);scene.add(rim);
  const floor=mesh(new THREE.PlaneGeometry(200,200),new THREE.MeshStandardMaterial({color:'#1d2933',roughness:.94,metalness:.15}),[0,-.025,0],scene);floor.rotation.x=-Math.PI/2;floor.castShadow=false;
  const grid=new THREE.GridHelper(30,60,'#34414c','#293640');grid.position.y=-.019;grid.material.transparent=true;grid.material.opacity=.32;scene.add(grid);
  createContactShadow(scene);
  function chamferedBox(pos, size, bevel, material, parent) {
    return mesh(createBeveledBoxGeometry(...size, bevel, mobile), material, pos, parent);
  }
  // The vendored Three.js version controls scene environment intensity per material.
  function pbrMaterial({ map, roughnessMap, normalMap }, metalness, envMapIntensity, normalStrength = 1, includeNormal = true) {
    const maps = { map, roughnessMap };
    if (includeNormal && normalMap) maps.normalMap = normalMap;
    for (const map of Object.values(maps)) map.anisotropy = Math.min(mobile ? 2 : 4, renderer.capabilities.getMaxAnisotropy());
    return new THREE.MeshStandardMaterial({
      ...maps, metalness, envMapIntensity, roughness: 1,
      normalScale: new THREE.Vector2(normalStrength, normalStrength)
    });
  }
  const hexHead = new THREE.CylinderGeometry(1, 1, 1, 6);
  const washer = new THREE.CylinderGeometry(1, 1, 1, 10);
  function hardware(geometry, pos, radius, thickness, material, parent, axis) {
    const head = mesh(geometry, material, pos, parent, [radius, thickness, radius]);
    if (axis === 'x') head.rotation.z = Math.PI / 2;
    if (axis === 'z') head.rotation.x = Math.PI / 2;
    return head;
  }
  const recessMetal = new THREE.MeshStandardMaterial({ color:'#2c3540', metalness:.36, roughness:.52 });
  const screwMetal = new THREE.MeshStandardMaterial({ color:'#929ba2', metalness:.72, roughness:.36 });
  function faceFastener(face, axis, sign, radius, parent, material = screwMetal) {
    const i = axis === 'x' ? 0 : axis === 'y' ? 1 : 2;
    const ring = [...face], head = [...face];
    ring[i] += sign * .0008;
    head[i] += sign * .0023;
    hardware(washer, ring, radius, .0018, recessMetal, parent, axis);
    hardware(hexHead, head, radius * .67, .003, material, parent, axis);
  }
  const crateWood = pbrMaterial(createWoodPBRSet({ mobile }), 0, .66, .8);
  const battenWood = pbrMaterial(createWoodPBRSet({ mobile, hero:false, orientation:'vertical' }), 0, .66, .8);
  const alternatePlank = crateWood.clone();
  alternatePlank.color.set('#f7f3ec');
  const cutWood = crateWood.clone();
  cutWood.color.set('#fff5de');
  const seamWood = new THREE.MeshStandardMaterial({ color:'#69553d', roughness:.91 });
  const cornerSteel = new THREE.MeshStandardMaterial({ color:'#7b7e78', metalness:.68, roughness:.55 });
  const graphiteCoat = pbrMaterial(createPowderCoatPBRSet({ mobile, hero:false, graphite:true }), .34, .84, .7, !mobile);
  const brushedMetal = pbrMaterial(createBrushedMetalPBRSet({ mobile }), .87, 1.16, .82);
  const machinedMetal = brushedMetal.clone();
  machinedMetal.color.set('#e7ebef');
  machinedMetal.metalness = .84;

  // Skid, open fork pockets and floating isolation deck.
  const palletWood = crateWood.clone();
  palletWood.color.set('#f1f3f3');
  const blockWood = battenWood.clone();
  blockWood.color.copy(palletWood.color);
  const skid = layers.base;
  for(const z of [-.88,0,.88])for(const x of [-1.05,0,1.05]){
    chamferedBox([x,.105,z],[.42,.21,.25],.011,blockWood,skid);
  }
  // Keep the texture's local U axis running along the length of each board.
  for(const x of [-1.1,0,1.1]){
    chamferedBox([x,.275,0],[2.08,.10,.25],.008,palletWood,skid).rotation.y=Math.PI/2;
  }
  for(let i=0;i<8;i++){
    chamferedBox([-1.22+i*.35,.335,0],[2.08,.065,.33],.005,palletWood,skid).rotation.y=Math.PI/2;
  }
  const boltSeat = new THREE.RingGeometry(.67,1,12).rotateX(-Math.PI/2);
  const boltFace = new THREE.CircleGeometry(1,6).rotateX(-Math.PI/2);
  for(const x of [-1.1,0,1.1])for(const z of [-.92,-.43,.43,.92]){
    // The middle stringer is visible through the existing central deck seam.
    const y = x === 0 ? .325 : .3675;
    mesh(boltSeat,recessMetal,[x,y+.001,z],skid,[.019,1,.019]);
    mesh(boltFace,screwMetal,[x,y+.0005,z],skid,[.013,1,.013]);
  }
  for(const x of [-.83,.83])for(const z of [-.55,.55]){
    cyl([x,.408,z],.105,.085,rubber,skid);
    hardware(washer,[x,.405,z],.119,.026,rubber,skid,'y');
    cyl([x,.448,z],.09,.018,steel,skid);
  }
  chamferedBox([0,.454,0],[2.12,.065,1.52],.012,graphiteCoat,skid);
  variant('A11','base',(g,d)=>{
    if(!d)box([-.68,.19,.88],[.7,.17,.25],palletWood,g);
    else{
      box([-.91,.18,.88],[.3,.17,.25],palletWood,g).rotation.z=.09;
      box([-.45,.14,.88],[.35,.17,.25],palletWood,g).rotation.z=-.16;
      splinter([-.68,.2,.88],g,'z',10,.07,cutWood);
    }
  });
  variant('A12','base',(g,d)=>{
    if(!d)box([-1.44,.32,.72],[.07,.09,.31],palletWood,g);
    else{
      box([-1.44,.32,.61],[.07,.09,.08],palletWood,g);
      box([-1.44,.32,.84],[.07,.09,.08],palletWood,g);
      splinter([-1.44,.32,.72],g,'x',9,.11,cutWood);
    }
  });

  const boardUVs = [geometries.box, ...[1,2,3].map(mask => {
    const geometry = geometries.box.clone();
    const uv = geometry.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      if (mask & 1) uv.setX(i, 1 - uv.getX(i));
      if (mask & 2) uv.setY(i, 1 - uv.getY(i));
    }
    return geometry;
  })];
  // Wall boards retain the original band sizes and the open fork path on the left.
  for(let j=0;j<7;j++){
    const y=.54+j*.34;
    mesh(boardUVs[j%4],j%3===1?alternatePlank:crateWood,[1.43,y,0],layers.crate,[.085,.326,2.12]);
    if(j!==2)mesh(boardUVs[(j+1)%4],j%3===0?alternatePlank:crateWood,[-1.43,y,0],layers.crate,[.085,.326,2.12]);
    if(j!==3)mesh(boardUVs[(j+2)%4],j%3===0?alternatePlank:crateWood,[0,y,1.08],layers.crate,[2.84,.326,.085]);
    mesh(boardUVs[(j+3)%4],j%3===2?alternatePlank:crateWood,[0,y,-1.08],layers.crate,[2.84,.326,.085]);
    if (j < 6) {
      for (const side of [-1, 1]) {
        box([0,y+.17,side*1.107],[2.84,.014,.016],seamWood,layers.crate);
        if (j !== 1 || side > 0) box([side*1.455,y+.17,0],[.014,.014,2.12],seamWood,layers.crate);
      }
    }
  }
  // Fill the puncture band to its exact edges around the fork path.
  variant('A01','crate',(g,d)=>{
    const p=[-1.43,1.12,.34];
    if(d){
      holedWall(g,p,1.44,.526,.085,crateWood,'x',.22,.12);
      // Close the entire remaining plank span, including the former bright vertical gap.
      box([-1.43,1.12,-.72],[.085,.526,.68],crateWood,g);
      const rawWood=crateWood.clone();rawWood.color.set('#a68965');rawWood.side=THREE.DoubleSide;
      const fibreWood=new THREE.MeshStandardMaterial({ color:'#c7a677', roughness:.9, side:THREE.DoubleSide });
      const darkFibre=new THREE.MeshStandardMaterial({ color:'#826648', roughness:.9, side:THREE.DoubleSide });
      for(const y of [1.058,1.182])detail(box([-1.43,y,.34],[.087,.005,.228],rawWood,g));
      for(const z of [.228,.452])detail(box([-1.43,1.12,z],[.087,.125,.005],rawWood,g));
      // A translucent contact shadow darkens the recess without filling the wooden opening.
      const recess=mesh(new THREE.PlaneGeometry(.218,.118),new THREE.MeshBasicMaterial({color:'#17120d',transparent:true,opacity:.88,side:THREE.DoubleSide,depthWrite:false}),[-1.375,1.12,.34],g);
      recess.rotation.y=-Math.PI/2;recess.castShadow=false;
      for(let i=0;i<22;i++){
        const top=i%2===0,z=.232+rand()*.216,y=top?1.18:1.06;
        const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute([
          -1.475,y,z-.006, -1.475,y,z+.006, -1.345-rand()*.025,y+(top?-.025:.025),z+(rand()-.5)*.025
        ],3));geometry.computeVertexNormals();mesh(geometry,i%4?fibreWood:darkFibre,[0,0,0],g);
      }
      const crackWood=new THREE.MeshStandardMaterial({color:'#46301d',roughness:1});
      for(const [y,z,dy,dz] of [[1.18,.23,.045,-.075],[1.06,.23,-.035,-.10],[1.18,.45,.03,.10],[1.06,.45,-.035,.075]])
        path([[-1.476,y,z],[-1.477,y+dy*.45,z+dz*.55],[-1.476,y+dy,z+dz]],.0025,crackWood,g);
    }
    else box([-1.43,1.12,0],[.085,.526,2.12],crateWood,g);
  });
  variant('A02','crate',(g,d)=>{box([0,1.56,1.08],[2.84,.326,.085],crateWood,g);if(d){detail(path([[-.9,1.61,1.126],[-.71,1.64,1.128],[-.48,1.67,1.13],[-.28,1.65,1.128],[.12,1.70,1.127]],.008,new THREE.MeshStandardMaterial({color:'#382b20',roughness:1}),g));detail(path([[-.48,1.67,1.13],[-.34,1.72,1.13],[-.12,1.74,1.13]],.004,darkSteel,g));}});
  // Keep all fittings inside the original rail envelope and on their moving panels.
  for(const x of [-1.27,0,1.27])for(const side of [-1,1]){
    chamferedBox([x,1.49,side*1.14],[.12,2.22,.065],.009,battenWood,layers.crate);
    for(const y of [.55,1.03,1.72,2.36])faceFastener([x,y,side*1.1725],'z',side,.015,layers.crate);
  }
  for(const side of [-1,1])for(const z of [-.94,.94]){
    chamferedBox([side*1.49,1.49,z],[.065,2.22,.12],.009,battenWood,layers.crate);
    for(const y of [.55,1.03,1.72,2.36])faceFastener([side*1.5225,y,z],'x',side,.015,layers.crate);
  }
  for(const y of [.45,2.48])for(const side of [-1,1]){
    chamferedBox([0,y,side*1.15],[2.94,.13,.07],.012,crateWood,layers.crate);
    chamferedBox([side*1.50,y,0],[.07,.13,2.26],.012,crateWood,layers.crate);
    for(const corner of [-1,1]){
      // Folded reinforcement sits on the rail chamfer, clear of the straps and graphics.
      box([corner*1.392,y+.059,side*1.18],[.15,.011,.009],cornerSteel,layers.crate);
      box([side*1.53,y+.059,corner*1.066],[.009,.011,.12],cornerSteel,layers.crate);
      faceFastener([corner*1.31,y+.056,side*1.181],'z',side,.012,layers.crate,cornerSteel);
      faceFastener([side*1.531,y+.056,corner*.94],'x',side,.012,layers.crate,cornerSteel);
    }
  }
  variant('A04','crate',(g,d)=>{
    const geo=new THREE.BoxGeometry(2.96,.08,2.27,20,1,16),a=geo.attributes.position;
    if(d)for(let i=0;i<a.count;i++){const x=a.getX(i),z=a.getZ(i);a.setY(i,a.getY(i)-.19*Math.max(0,1-(x/1.49)**2)*Math.max(0,1-(z/1.15)**2));}geo.computeVertexNormals();mesh(geo,crateWood,[0,2.71,0],g);
    for(const side of [-1,1]){
      chamferedBox([0,2.76,side*.85],[3.0,.09,.13],.011,crateWood,g);
      for(const x of [-1.28,-.22,.53,1.28])faceFastener([x,2.771,side*.785],'z',-side,.014,g);
    }
    if(d)g.traverse(o=>{if(o.isMesh)o.userData.damageEnvelope=true;});
  });
  const stain=canvasTexture('water',c=>{c.clearRect(0,0,512,512);c.fillStyle='#63422455';c.beginPath();c.moveTo(0,512);for(let x=0;x<=512;x+=8)c.lineTo(x,100+rand()*25);c.lineTo(512,512);c.fill();c.strokeStyle='#60401b99';c.lineWidth=4;c.beginPath();for(let x=0;x<=512;x+=8){const y=106+Math.sin(x*.04)*4;if(x===0)c.moveTo(x,y);else c.lineTo(x,y);}c.stroke();for(let i=0;i<150;i++){c.fillStyle='#49321b0c';c.fillRect(rand()*512,130+rand()*380,3,rand()*170);}});
  variant('A05','crate',(g,d)=>{if(d)decal(stain,[1.477,.66,-.12],[1.82,.53],g,'x');});
  const mouldTex=canvasTexture('mould',c=>{for(let i=0;i<600;i++){const x=256+(rand()-.5)*430,y=256+(rand()-.5)*340;if(rand()>(Math.abs(x-256)/256)) {c.fillStyle=rand()>.5?'#273b1b99':'#19201d99';c.beginPath();c.arc(x,y,2+rand()*8,0,Math.PI*2);c.fill();}}});
  variant('A06','crate',(g,d)=>{if(d)decal(mouldTex,[1.479,1.02,-.62],[.65,.45],g,'x');});
  variant('A09','crate',(g,d)=>{if(d){for(let i=0;i<6;i++){const x=.78+(i%2)*.16,y=1.66+Math.floor(i/2)*.10;detail(cyl([x,y,1.131],.017,.01,machinedMetal,g,'z'));detail(box([x+.04,y,1.127],[.035,.012,.002],cutWood,g));}detail(box([.88,1.79,1.13],[.035,.17,.007],cutWood,g)).rotation.z=.4;}});
  // Silkscreen handling marks, generic crate identification and fictional treatment stamp.
  const handling=canvasTexture('handling',c=>{
    c.fillStyle='#26342be6';c.strokeStyle='#26342be6';c.lineWidth=10;c.lineCap='round';
    for(const x of [70,150]){c.beginPath();c.moveTo(x,175);c.lineTo(x,65);c.moveTo(x-30,100);c.lineTo(x,65);c.lineTo(x+30,100);c.stroke();}
    c.font='25px sans-serif';c.fillText(t('canvas.up'),getLang()==='zh'?49:30,220,180);
    c.beginPath();c.arc(350,113,70,Math.PI,0);c.lineTo(280,113);c.fill();c.beginPath();c.moveTo(350,110);c.lineTo(350,182);c.quadraticCurveTo(350,205,326,190);c.stroke();c.fillText(t('canvas.keepDry'),getLang()==='zh'?294:280,220,175);
    c.strokeRect(36,280,165,155);c.beginPath();c.moveTo(118,290);c.lineTo(118,420);c.moveTo(50,355);c.lineTo(188,355);c.stroke();c.beginPath();c.arc(118,355,47,0,Math.PI*2);c.stroke();
    c.beginPath();c.moveTo(305,280);c.lineTo(305,325);c.quadraticCurveTo(350,372,395,325);c.lineTo(395,280);c.moveTo(350,350);c.lineTo(350,420);c.moveTo(321,423);c.lineTo(379,423);c.stroke();c.fillText(t('canvas.gravity'),getLang()==='zh'?90:30,480,190);c.fillText(t('canvas.fragile'),getLang()==='zh'?328:300,480,150);
  },true);
  decal(handling,[-.61,2.06,1.13],[.85,.78],layers.crate);
  decal(handling,[-1.477,1.98,-.28],[.85,.8],layers.crate,'nx');
  decal(labelTexture('id'),[.66,.87,1.127],[.47,.39],layers.crate);
  decal(labelTexture('ippc'),[1.478,1.81,.35],[.45,.32],layers.crate,'x',.85);
  const sling=labelTexture('sling');decal(sling,[-1.482,.58,-.59],[.38,.29],layers.crate,'nx',.8);
  // Packing straps and corner protectors, with a separated hanging strap.
  for(const x of [-.54,.92]){
    box([x,2.82,0],[.045,.012,2.37],steel,layers.straps);
    box([x,1.59,-1.19],[.045,2.43,.012],steel,layers.straps);
    if(x!==-.54)box([x,1.59,1.19],[.045,2.43,.012],steel,layers.straps);
    for(const z of [-1.18,1.18]){box([x,2.79,z],[.15,.025,.21],darkSteel,layers.straps);box([x,2.70,z],[.15,.18,.025],darkSteel,layers.straps);}
  }
  variant('A07','straps',(g,d)=>{
    if(!d)box([-.54,1.59,1.19],[.045,2.43,.012],steel,g);
    else{box([-.54,1.98,1.19],[.045,1.61,.012],steel,g);path([[-.54,1.18,1.19],[-.54,1.12,1.25],[-.54,.98,1.37]],.018,steel,g);box([-.54,.64,1.19],[.045,.53,.012],steel,g);path([[-.54,.90,1.19],[-.54,1.02,1.28],[-.54,1.12,1.16]],.018,steel,g);}
  });
  // Both cloth poses touch the crate. The inspection pose folds over the rear edge.
  const tarpClosed = new THREE.Group(), tarpPulled = new THREE.Group();
  layers.tarp.add(tarpClosed,tarpPulled);
  function roofHeight(x,z) {
    const sag=variants.A04.state?.19:0;
    let y=2.75-sag*Math.max(0,1-(x/1.49)**2)*Math.max(0,1-(z/1.15)**2);
    if(Math.abs(Math.abs(z)-.85)<.09)y=Math.max(y,2.81);
    if(Math.abs(x+.54)<.04||Math.abs(x-.92)<.04)y=Math.max(y,2.836);
    return y+.012;
  }
  function clothSurface(pulled,parent) {
    const positions=[],uvs=[],indices=[],nx=64,nv=58;
    for(let j=0;j<=nv;j++)for(let i=0;i<=nx;i++){
      const u=i/nx,v=j/nv,x=(u-.5)*3.10;let y,z;
      if(pulled){if(v<.60){z=THREE.MathUtils.lerp(-.40,-1.16,v/.60);y=roofHeight(x,z);}
        else{z=-1.205;y=THREE.MathUtils.lerp(2.78,2.02,(v-.60)/.40);}}
      else if(v<.19){z=1.205;y=THREE.MathUtils.lerp(2.02,2.78,v/.19);}
      else if(v>.81){z=-1.205;y=THREE.MathUtils.lerp(2.78,2.02,(v-.81)/.19);}
      else{z=THREE.MathUtils.lerp(1.16,-1.16,(v-.19)/.62);y=roofHeight(x,z);}
      y+=.003*Math.sin(x*24+z*8);z+=.003*Math.sin(x*17);
      positions.push(x,y,z);uvs.push(u,v);
    }
    for(let j=0;j<nv;j++)for(let i=0;i<nx;i++){
      const a=j*(nx+1)+i,b=a+1,c=a+nx+1,d=c+1;
      const cx=(positions[a*3]+positions[d*3])/2,cz=(positions[a*3+2]+positions[d*3+2])/2;
      if(cx>.56&&cx<.92&&cz>-.79&&cz<-.45)continue;
      indices.push(a,c,b,b,c,d);
    }
    const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));geometry.setIndex(indices);geometry.computeVertexNormals();const surface=mesh(geometry,tarp,[0,0,0],parent);surface.userData.roofSurface=true;
    for(const side of [-1,1]){
      const geo=new THREE.PlaneGeometry(pulled?.79:2.39,.60,20,10),a=geo.attributes.position;
      for(let i=0;i<a.count;i++){const z=a.getX(i)+(pulled?-.80:0),v=a.getY(i);a.setXYZ(i,side*(1.545+.004*Math.cos(z*29)),2.48+v,z);}
      geo.computeVertexNormals();mesh(geo,tarp,[0,0,0],parent);
    }
  }
  clothSurface(false,tarpClosed);clothSurface(true,tarpPulled);
  variant('A08','tarp',(g,d)=>{
    if(!d){const geo=new THREE.PlaneGeometry(.39,.36,8,8),a=geo.attributes.position;for(let i=0;i<a.count;i++){const x=.74+a.getX(i),z=-.62+a.getY(i);a.setXYZ(i,x,roofHeight(x,z)+.002,z);}geo.computeVertexNormals();mesh(geo,tarp,[0,0,0],g);}
    else{
      const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute([
        .56,roofHeight(.56,-.79),-.79, .92,roofHeight(.92,-.79),-.79,
        .74,2.76,-.62, .62,2.70,-.49
      ],3));geo.setIndex([0,1,2,0,2,3]);geo.computeVertexNormals();mesh(geo,tarp,[0,0,0],g);
      path([[.56,roofHeight(.56,-.79),-.79],[.74,2.76,-.62],[.62,2.70,-.49]],.003,tarp,g);
    }
  });
  function setTarpPose(closed){tarpClosed.visible=closed;tarpPulled.visible=!closed;}
  // Monitoring labels remain attached to a small inspection panel when exterior panels are removed.
  box([.43,1.56,1.084],[1.1,.40,.045],wood,layers.monitors);
  variant('B01','monitors',(g,d)=>{decal(labelTexture('shock'),[.45,1.56,1.114],[.31,.31],g);detail(box([.45,1.56,1.122],[.15,.028,.008],d?red:painted,g));});
  variant('B02','monitors',(g,d)=>{decal(labelTexture('tilt'),[.82,1.56,1.114],[.30,.31],g);for(const x of [.78,.85])detail(ball([x,1.56,1.126],.018,d?red:painted,g));});
  variant('B03','monitors',(g,d)=>{if(!d)decal(labelTexture('backup'),[.07,1.56,1.115],[.29,.30],g);else{const residue=new THREE.MeshStandardMaterial({color:'#b4a477',roughness:.97,transparent:true,opacity:.72});detail(box([.07,1.56,1.118],[.25,.27,.008],residue,g));for(let i=0;i<8;i++)box([-.04+rand()*.23,1.44+rand()*.25,1.124],[.015,.02,.003],wood,g);}});
  variant('B05','monitors',(g,d)=>{box([1.12,.65,.75],[.28,.18,.12],graphite,g);detail(decal(labelTexture(d?'loggerBad':'loggerGood','#111f28',d?'#ff7164':'#94cbb0'),[1.12,.65,.813],[.23,.13],g));for(const x of [1.04,1.20])cyl([x,.65,.82],.008,.006,steel,g,'z');});
  const powderCoat = pbrMaterial(createPowderCoatPBRSet({ mobile }), .22, .72, .72, !mobile);
  const equipment = layers.equipment;
  function equipmentBox(pos, size, bevel, material = powderCoat) {
    return chamferedBox(pos, size, bevel, material, equipment);
  }

  // Welded chassis and mounting skid.
  for(const x of [-.91,.91])for(const z of [-.61,.61]){
    equipmentBox([x,1.27,z],[.085,1.58,.085],.012);
    cyl([x,.51,z],.062,.09,machinedMetal);
    cyl([x,.47,z],.09,.025,rubber);
    hardware(washer,[x,.526,z],.079,.034,graphiteCoat,equipment,'y');
  }
  for(const y of [.57,1.32,2.06]){
    const material = y === .57 ? graphiteCoat : powderCoat;
    for(const z of [-.65,.65])equipmentBox([0,y,z],[1.93,.07,.07],.011,material);
    for(const x of [-.95,.95])equipmentBox([x,y,0],[.07,.07,1.37],.011,material);
  }
  box([0,.56,0],[1.91,.05,1.3],graphiteCoat);
  for(const x of [-.72,.72])for(const z of [-.638,.689]){
    equipmentBox([x,.525,z],[.18,.035,.124],.007,graphiteCoat);
    faceFastener([x,.5425,z > 0 ? .725 : -.615],'y',1,.024,equipment);
  }

  // Gaskets behind the service skins show through the gaps between the panels and frame.
  for(const side of [-1,1]){
    for(const z of [-.667,.667])box([side*.969,1.29,z],[.045,1.43,.021],recessMetal);
    for(const y of [.581,1.999])box([side*.969,y,0],[.045,.022,1.34],recessMetal);
  }
  equipmentBox([.98,1.29,0],[.04,1.42,1.34],.008);
  equipmentBox([0,1.28,-.68],[1.91,1.4,.04],.008);
  for(const y of [.625,1.955])for(const z of [-.62,0,.62])faceFastener([1,y,z],'x',1,.014,equipment);
  for(const y of [.625,1.935])for(const x of [-.90,.90])faceFastener([x,y,-.6962],'z',-1,.014,equipment);

  box([-.005,1.05,.665],[1.89,.948,.024],recessMetal);
  const leftPull = [-.125,1.13,.053,.195];
  const rightPull = [.105,1.13,.053,.195];
  const grille = [.725,.876,.286,.264];
  function serviceDoor(x, width, openings) {
    const height = .93, depth = .035, y = 1.05, z = .69, bevel = .006;
    const shell = createBeveledBoxGeometry(width,height,depth,bevel,mobile).toNonIndexed();
    const attributes = { position:[], normal:[], uv:[] };
    const frontZ = depth / 2;
    for (let i = 0; i < shell.attributes.position.count; i += 3) {
      if (shell.attributes.normal.getZ(i) === 1) continue;
      for(const [name, array] of Object.entries(attributes)){
        const attribute = shell.attributes[name], start = i * attribute.itemSize;
        array.push(...attribute.array.subarray(start, start + 3 * attribute.itemSize));
      }
    }
    shell.dispose();
    function face(x0, x1, y0, y1) {
      for (const [u,v] of [[x0,y0],[x1,y0],[x1,y1],[x0,y0],[x1,y1],[x0,y1]]) {
        attributes.position.push(u,v,frontZ);
        attributes.normal.push(0,0,1);
        attributes.uv.push(.5+u/width,.5+v/height);
      }
    }
    const left = -width/2+bevel, right = -left, top = height/2-bevel;
    let bottom = -top;
    // Openings are ordered from bottom to top so the face stays a single skin with continuous UVs.
    for (const [ox,oy,w,h] of openings) {
      const low = oy-y-h/2, high = oy-y+h/2;
      face(left,right,bottom,low);
      face(left,ox-x-w/2,low,high);
      face(ox-x+w/2,right,low,high);
      bottom = high;
    }
    face(left,right,bottom,top);
    const geometry = new THREE.BufferGeometry();
    for (const [name,array] of Object.entries(attributes)) {
      geometry.setAttribute(name,new THREE.Float32BufferAttribute(array,name==='uv' ? 2 : 3));
    }
    mesh(geometry,powderCoat,[x,y,z]);
    for(const sx of [-1,1])for(const sy of [-1,1]){
      faceFastener([x+sx*(width/2-.047),y+sy*.416,.7075],'z',1,.013,equipment);
    }
  }
  function recessedTrim([x,y,w,h], rimWidth, material) {
    box([x,y,.677],[w,h,.008],recessMetal);
    for(const side of [-1,1]){
      box([x,y+side*(h-rimWidth)/2,.697],[w,rimWidth,.026],material);
      box([x+side*(w-rimWidth)/2,y,.697],[rimWidth,h-2*rimWidth,.026],material);
    }
  }
  serviceDoor(-.5,.88,[leftPull]);
  serviceDoor(.48,.90,[grille,rightPull]);
  for(const pull of [leftPull,rightPull]){
    recessedTrim(pull,.005,graphiteCoat);
    const [x,y] = pull;
    box([x,y+.016,.699],[.022,.12,.012],graphiteCoat);
    box([x,y+.016,.705],[.014,.114,.003],machinedMetal);
  }
  for(const x of [-.908,.897])for(const y of [.75,1.36]){
    equipmentBox([x,y,.71],[.043,.085,.021],.004,graphiteCoat);
    cyl([x+(x<0 ? -.016 : .016),y,.724],.008,.086,machinedMetal);
  }
  recessedTrim(grille,.013,graphiteCoat);
  for(let i=0;i<8;i++){
    const slat = box([grille[0],.772+i*.029,.695],[.258,.016,.025],graphiteCoat);
    slat.rotation.x=-.53;
  }

  // The left service skin keeps its original fork-impact deformation.
  variant('G01','equipment',(g,d)=>{
    const geo=new THREE.PlaneGeometry(1.34,1.42,30,26),a=geo.attributes.position;
    for(let i=0;i<a.count;i++){const u=a.getX(i),v=a.getY(i);const z=u,wy=v+1.29;const depth=d?.14*Math.exp(-((z-.34)**2/.032+(wy-1.12)**2/.018)):0;a.setZ(i,-depth);}
    geo.computeVertexNormals();const m=mesh(geo,powderCoat,[-1.0,1.29,0],g);m.rotation.y=-Math.PI/2;
    for(const z of [-.59,.59])for(const y of [.64,1.94]){
      hardware(washer,[-1.003,y,z],.017,.007,recessMetal,g,'x');
      hardware(hexHead,[-1.012,y,z],.012,.015,screwMetal,g,'x');
    }
    for(const y of [.64,1.94])faceFastener([-1,y,0],'x',-1,.014,g);
  });

  // Brushed chamber, flange rings, viewport and gas delivery lines.
  cyl([.39,1.77,-.14],.40,.74,brushedMetal);
  cyl([.39,2.145,-.14],.46,.055,machinedMetal);
  cyl([.39,1.405,-.14],.45,.05,machinedMetal);
  for(let i=0;i<12;i++){
    const angle=i/12*Math.PI*2, x=.39+Math.cos(angle)*.423, z=-.14+Math.sin(angle)*.423;
    hardware(washer,[x,2.175,z],.028,.008,recessMetal,equipment,'y');
    hardware(hexHead,[x,2.187,z],.023,.03,screwMetal,equipment,'y');
    hardware(hexHead,[x,1.436,z],.018,.015,screwMetal,equipment,'y');
  }
  cyl([.39,1.79,.275],.17,.08,machinedMetal,equipment,'z');
  cyl([.39,1.79,.323],.123,.021,new THREE.MeshStandardMaterial({color:'#19445c',metalness:.65,roughness:.17}),equipment,'z');
  for(let i=0;i<8;i++){
    const angle=i/8*Math.PI*2;
    hardware(hexHead,[.39+Math.cos(angle)*.15,1.79+Math.sin(angle)*.15,.325],.014,.016,screwMetal,equipment,'z');
  }
  for(const x of [.80,.90]){
    path([[x,.82,-.57],[x,1.7,-.57],[x,1.95,-.49],[.55,2.01,-.45]],.018,brushedMetal);
    for(const y of [1.0,1.48])hardware(hexHead,[x,y,-.57],.027,.055,machinedMetal,equipment,'y');
  }
  path([[-.76,.9,-.5],[-.7,1.1,-.56],[-.54,1.5,-.55],[-.3,1.6,-.45]],.018,machinedMetal);
  for(let i=0;i<4;i++)path([[.70+i*.035,1.17,.67],[.7+i*.035,.87,.62],[.35+i*.035,.68,.4]],.008,i%2?graphiteCoat:machinedMetal);
  // Linear rail carriage and handling arm.
  equipmentBox([-.53,1.51,-.1],[.19,.09,1.07],.009,machinedMetal);
  for(const x of [-.59,-.47])box([x,1.57,-.1],[.02,.03,1.02],brushedMetal);
  cyl([-.53,1.65,-.18],.17,.15,graphiteCoat);cyl([-.53,1.74,-.18],.15,.05,machinedMetal);
  link([-.53,1.78,-.18],[-.77,2.03,.08],.065,powderCoat,equipment);cyl([-.77,2.03,.08],.09,.15,graphiteCoat,equipment,'z');
  link([-.77,2.03,.08],[-.26,2.09,.29],.052,powderCoat,equipment);cyl([-.26,2.09,.29],.07,.10,machinedMetal);
  box([-.15,2.11,.29],[.27,.025,.13],machinedMetal);for(const z of [.25,.33])box([.01,2.11,z],[.14,.018,.018],machinedMetal);
  // Remaining anchor points, sealed gas ports and a connector dust cover.
  for(const x of [-.86,.86])for(const z of [-.62,.62]){box([x,.487,z],[.15,.018,.13],steel,layers.base);cyl([x,.511,z],.022,.055,darkSteel,layers.base);cyl([x,.542,z],.033,.018,steel,layers.base);}
  const blueCap=new THREE.MeshStandardMaterial({color:'#557e9c',roughness:.65});
  for(const y of [1.22,1.42]){cyl([.96,y,-.49],.03,.14,machinedMetal,layers.equipment,'x');cyl([1.04,y,-.49],.042,.035,blueCap,layers.inner,'x');}
  box([.76,1.16,.79],[.19,.11,.025],esd,layers.inner);
  // Screen and buttons on the operator console.
  equipmentBox([.24,1.81,.75],[.63,.49,.13],.01,graphiteCoat);box([.24,1.81,.82],[.57,.43,.02],rubber);
  variant('G14','equipment',(g,d)=>{const screen=decal(labelTexture(d?'screenFail':'screenOK','#102936',d?'#fa8a7c':'#86cbb5'),[.27,1.80,.835],[.49,.35],g);screen.userData.normalScreen=!d;});
  for(const [x,m] of [[.04,red],[.18,yellow],[.32,graphiteCoat],[.46,steel]])cyl([x,1.50,.78],.024,.025,m,layers.equipment,'z');
  // Anchor damage, shifted footprint, broken bracing and cushioning.
  variant('C01','bracing',(g,d)=>{box([-.86,.48,.96],[.18,.024,.14],steel,g);detail(cyl([-.86,d?.55:.505,.96],.022,.10,steel,g));detail(cyl([-.86,d?.605:.54,.96],.042,.025,darkSteel,g));});
  variant('C03','bracing',(g,d)=>{box([.85,.48,.96],[.22,.02,.17],steel,g);const m=box([.85,.54,.91],[.22,.14,.018],steel,g);if(d)m.rotation.x=.6;});
  const footprint = new THREE.LineDashedMaterial({color:'#ffba68',dashSize:.06,gapSize:.035,transparent:true,opacity:.9});
  variant('C05','bracing',(g,d)=>{if(d){const pts=[[-1.04,.495,-.75],[1.04,.495,-.75],[1.04,.495,.79],[-1.04,.495,.79],[-1.04,.495,-.75]];const l=new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts.map(V)),footprint);l.computeLineDistances();g.add(l);box([.35,.365,.79],[.14,.015,.08],orange,g);}});
  for(const z of [-.97,.97]){box([0,.66,z],[2.48,.14,.12],wood,layers.bracing);box([0,2.27,z],[2.48,.15,.12],wood,layers.bracing);for(const x of [-1.27,1.27])box([x,1.47,z],[.13,1.74,.13],wood,layers.bracing);}
  variant('C06','bracing',(g,d)=>{if(!d)box([0,2.26,0],[2.55,.15,.16],wood,g);else{const a=box([-.83,2.28,0],[.95,.15,.16],wood,g);a.rotation.z=.06;const b=box([.49,2.19,0],[1.57,.15,.16],wood,g);b.rotation.z=-.12;splinter([-.30,2.26,0],g,'z',12,.08);}});
  for(const x of [-1.14,1.14])for(const z of [-.70,.70]){box([x,1.35,z],[.15,1.48,.19],foam,layers.cushioning);box([x,2.15,z],[.23,.17,.25],foam,layers.cushioning);}
  variant('C08','cushioning',(g,d)=>{if(!d)box([-1.20,1.12,.34],[.19,.51,.53],foam,g);else{holedWall(g,[-1.20,1.12,.34],.53,.51,.10,foam,'x',.30,.17);for(let i=0;i<9;i++)box([-1.20+rand()*.04,1.05+rand()*.14,.18+rand()*.3],[.03,.04,.04],foam,g);}});
  // Barrier surfaces leave the actual fork puncture free of geometry.
  function bagSides(layer,material,x,z,y0,y1,omitLeft=false){const height=y1-y0;box([x,(y0+y1)/2,0],[.012,height,z*2],material,layer);if(!omitLeft)box([-x,(y0+y1)/2,0],[.012,height,z*2],material,layer);box([0,(y0+y1)/2,z],[x*2,height,.012],material,layer);box([0,(y0+y1)/2,-z],[x*2,height,.012],material,layer);noisyBox([0,y1,0],[x*2,.018,z*2],material,layer,.022);}
  const vacuumFoil = pbrMaterial(createVacuumFoilPBRSet({ mobile }), .90, 1.25);
  vacuumFoil.side = THREE.DoubleSide;
  const heatSealFoil = brushedMetal.clone();
  heatSealFoil.color.set('#e5edf4');
  heatSealFoil.roughness = .90;
  heatSealFoil.normalScale.set(.43,.43);
  bagSides(layers.foil,vacuumFoil,1.075,.87,.50,2.25,true);
  variant('D02','foil',(g,d)=>{
    if(d){
      holedWall(g,[-1.075,1.12,.34],.98,1.24,.012,vacuumFoil,'x',.26,.14);
      box([-1.075,1.12,-.60],[.012,1.24,.46],vacuumFoil,g);
      box([-1.075,2.0,0],[.012,.5,1.66],vacuumFoil,g);
      splinter([-1.075,1.12,.34],g,'x',7,.12,vacuumFoil);
    }else noisyBox([-1.075,1.375,0],[.014,1.75,1.66],vacuumFoil,g,.016);
  });
  // Crimp impressions follow each intact section of the heat seal.
  const foilCrimps = Array.from({ length:18 }, (_,i) => ({
    x:-1.04+i*.122+(rand()-.5)*.016, width:.011+rand()*.006
  }));
  for(const x of [-1.08,1.08]){
    for(const z of [-.84,.87])box([x,1.36,z],[.03,1.76,.025],heatSealFoil,layers.foil);
  }
  function crimpedSeal(x,y,width,parent) {
    box([x,y-.001,.80],[width,.050,.045],heatSealFoil,parent);
    for(const crimp of foilCrimps){
      if(Math.abs(crimp.x-x)+crimp.width/2<width/2){
        box([crimp.x,y+.024,.807],[crimp.width,.004,.029],heatSealFoil,parent);
      }
    }
  }
  variant('D04','foil',(g,d)=>{
    if(!d)crimpedSeal(0,2.27,2.17,g);
    else{
      crimpedSeal(-.3,2.27,1.56,g);
      crimpedSeal(.98,2.29,.26,g);
      const flap=box([.70,2.27,.80],[.34,.018,.16],vacuumFoil,g);
      flap.rotation.x=.6;
    }
  });
  bagSides(layers.outerPE,pe,1.125,.91,.49,2.31,true);
  variant('D01','outerPE',(g,d)=>{if(!d)box([-1.125,1.40,0],[.012,1.82,1.74],pe,g);else{holedWall(g,[-1.125,1.12,.34],1.02,1.26,.012,pe,'x',.29,.18);box([-1.125,1.12,-.61],[.012,1.26,.49],pe,g);box([-1.125,2.03,0],[.012,.55,1.74],pe,g);const f=box([-1.18,1.12,.46],[.13,.18,.022],pe,g);f.rotation.y=.55;}});
  for(let i=0;i<9;i++)box([0,.57+i*.19,.919],[2.24,.007,.004],pe,layers.outerPE);
  const water=new THREE.MeshStandardMaterial({color:'#dcecf6',transparent:true,opacity:.62,metalness:.08,roughness:.09,envMapIntensity:1.15,depthWrite:false});
  variant('D08','foil',(g,d)=>{if(d){ball([.64,1.63,.87],.019,water,g);for(let i=0;i<24;i++)ball([.41+rand()*.48,1.30+rand()*.55,.864],.006+rand()*.012,water,g);}});
  // Desiccant packs hang inside the barrier, never as nested containers.
  const desiccant=new THREE.MeshStandardMaterial({color:'#e0d6b9',roughness:1});
  for(const x of [-.8,.8]){box([x,1.78,-.69],[.13,.21,.045],desiccant,layers.moisture);path([[x,1.9,-.69],[x,2.04,-.64]],.003,steel,layers.moisture);}
  variant('E02','moisture',(g,d)=>{
    const pack=box([-.61,.62,.78],[.22,.13,.035],desiccant,g);if(d){pack.rotation.z=.22;box([-.61,.62,.802],[.12,.012,.002],graphite,g);const geo=new THREE.SphereGeometry(.009,7,5);const beads=new THREE.InstancedMesh(geo,desiccant,44);const m=new THREE.Matrix4();for(let i=0;i<44;i++){m.makeTranslation(-.61+(rand()-.5)*.52,.507+rand()*.013,.50+rand()*.26);beads.setMatrixAt(i,m);}g.add(beads);}else decal(labelTexture('dry'),[-.61,.62,.802],[.18,.10],g);
  });
  const hicMaterials=[];
  variant('E04','moisture',(g,d)=>{detail(box([.30,1.48,.755],[.28,.21,.013],painted,g));decal(labelTexture('hic'),[.30,1.48,.764],[.27,.20],g);for(let i=0;i<6;i++){const mat=new THREE.MeshStandardMaterial({color:d&&i<4?'#d897af':'#6589c8',roughness:.9});const spot=cyl([.23+(i%3)*.069,1.49-Math.floor(i/3)*.065,.772],.020,.008,mat,g,'z');if(d)hicMaterials.push(spot);}});
  bagSides(layers.inner,pe,1.022,.737,.51,2.21);
  box([.24,1.81,.846],[.65,.5,.012],esd,layers.inner);
  for(const x of [-.98,.98])box([x,2.10,.1],[.045,.06,.75],rubber,layers.inner);
  variant('F04','inner',(g,d)=>{detail(cyl([.96,1.57,-.25],.042,.16,steel,g,'x'));detail(cyl([1.045,1.57,-.25],.03,.006,rubber,g,'x'));if(!d)cyl([1.05,1.57,-.25],.05,.045,red,g,'x');else cyl([.94,.535,-.32],.05,.045,red,g,'z');});
  variant('F06','inner',(g,d)=>{if(!d)box([-.45,1.88,-.18],[.4,.055,.07],yellow,g);else{box([-.59,1.88,-.18],[.14,.055,.07],yellow,g);const m=box([-.32,1.875,-.18],[.15,.055,.07],yellow,g);m.rotation.z=-.13;}for(const x of [-.64,-.25]){box([x,1.79,-.18],[.035,.2,.07],yellow,g);cyl([x,1.90,-.18],.024,.03,darkSteel,g);}g.traverse(o=>{if(o.isMesh)o.userData.focusDetail=true;});});
  const rustTex=canvasTexture('rust',c=>{for(let i=0;i<500;i++){c.fillStyle=['#93522d99','#783a1daa','#d67e3699'][i%3];c.beginPath();c.arc(rand()*512,rand()*512,rand()*15,0,7);c.fill();}});
  variant('G04','equipment',(g,d)=>{chamferedBox([-.65,.69,.735],[.36,.24,.015],.003,machinedMetal,g);if(d)decal(rustTex,[-.65,.69,.746],[.35,.23],g);});
  variant('G05','equipment',(g,d)=>{chamferedBox([.76,1.16,.73],[.17,.09,.05],.005,graphiteCoat,g);for(let i=0;i<6;i++)cyl([.70+i*.024,1.16,.76],.006,.035,machinedMetal,g,'z');if(d){const corrosion=new THREE.MeshStandardMaterial({color:'#77a399',roughness:1});for(let i=0;i<20;i++)detail(ball([.70+rand()*.13,1.13+rand()*.06,.78],.004+rand()*.007,i%3?corrosion:machinedMetal,g));}});
  // Accessory carton and a strapped document pouch on the same skid.
  box([1.22,.68,-.45],[.35,.48,.65],wood,layers.accessory);box([1.22,.93,-.45],[.36,.025,.66],freshWood,layers.accessory);box([1.22,.68,-.11],[.035,.49,.01],darkSteel,layers.accessory);
  decal(labelTexture('accessories'),[1.22,.73,-.103],[.29,.22],layers.accessory);
  box([1.22,.7,-.085],[.27,.24,.007],pe,layers.accessory);
  // Forklift scenario: a single straight trajectory through all five layers.
  const scenarioGroup=new THREE.Group();scene.add(scenarioGroup);scenarioGroup.visible=false;
  const tine=new THREE.Group();tine.position.set(-2.5,1.12,.34);scenarioGroup.add(tine);
  box([0,0,0],[1.5,.055,.10],steel,tine);box([-.74,.22,0],[.075,.47,.10],steel,tine);
  const forkLine=new THREE.Line(new THREE.BufferGeometry().setFromPoints([V([-2.3,1.12,.34]),V([-.63,1.12,.34])]),new THREE.LineDashedMaterial({color:'#ff8a1f',dashSize:.07,gapSize:.045,depthTest:false}));forkLine.computeLineDistances();forkLine.renderOrder=12;scenarioGroup.add(forkLine);
  const arrow=new THREE.ArrowHelper(V([1,0,0]),V([-.78,1.12,.34]),.26,0xff8a1f,.12,.09);scenarioGroup.add(arrow);
  const selectBox=new THREE.Box3Helper(new THREE.Box3(),0xff8a1f);selectBox.visible=false;selectBox.material.depthTest=false;selectBox.material.transparent=true;selectBox.material.opacity=.34;selectBox.material.linewidth=1;selectBox.renderOrder=20;scene.add(selectBox);
  const cratePanels = {};
  const pivots={left:[-1.43,0,0],right:[1.43,0,0],front:[0,0,1.08],back:[0,0,-1.08],top:[0,2.71,0]};
  const namedSides={cratePuncture:'left',crateCrack:'front',crateLid:'top',crateWater:'right',crateMould:'right',crateNails:'front'};
  const exteriorChildren=[...layers.crate.children];
  for(const [name,pivot] of Object.entries(pivots)){const g=new THREE.Group();g.name=`cratePanel_${name}`;g.position.fromArray(pivot);g.userData.home=g.position.clone();layers.crate.add(g);cratePanels[name]=g;}
  for(const o of exteriorChildren){let side=namedSides[o.name];if(!side){if(Math.abs(o.position.x)>1.4)side=o.position.x<0?'left':'right';else side=o.position.z<0?'back':'front';}o.position.sub(cratePanels[side].position);cratePanels[side].add(o);}
  function mergeStatic(group){
    const buckets=new Map();
    for(const o of [...group.children]){if(o.isGroup){mergeStatic(o);continue;}if(!o.isMesh||o.isInstancedMesh||Array.isArray(o.material))continue;const key=o.material.uuid+(o.userData.damageEnvelope?'Envelope':'')+(o.userData.roofSurface?'Roof':'')+(o.userData.focusDetail?'Detail':'');const b=buckets.get(key)||[];b.push(o);buckets.set(key,b);}
    for(const objects of buckets.values()){if(objects.length<2)continue;const arrays={position:[],normal:[],uv:[]};
      for(const o of objects){o.updateMatrix();let geo=o.geometry.index?o.geometry.toNonIndexed():o.geometry.clone();geo.applyMatrix4(o.matrix);for(const attr of ['position','normal','uv']){const a=geo.getAttribute(attr);if(a)arrays[attr].push(a.array);}geo.dispose();}
      const geometry=new THREE.BufferGeometry();for(const [attr,chunks] of Object.entries(arrays)){if(!chunks.length)continue;const data=new Float32Array(chunks.reduce((n,a)=>n+a.length,0));let offset=0;for(const a of chunks){data.set(a,offset);offset+=a.length;}geometry.setAttribute(attr,new THREE.BufferAttribute(data,attr==='uv'?2:3));}
      geometry.computeBoundingSphere();const combined=new THREE.Mesh(geometry,objects[0].material);combined.userData={...objects[0].userData};combined.castShadow=!mobile;combined.receiveShadow=!mobile;objects.forEach(o=>group.remove(o));group.add(combined);
    }
  }
  Object.values(layers).forEach(mergeStatic);
  let xray=false,selected=null,focusLayers=[],screenReveal=false;
  function refreshMaterials(){root.traverse(o=>{if(!o.isMesh)return;let mats=Array.isArray(o.material)?o.material:[o.material];if(!o.userData.originalMaterials)o.userData.originalMaterials=mats.map(m=>m.clone());if(!o.userData.localMaterials){o.material=Array.isArray(o.material)?mats.map(m=>m.clone()):mats[0].clone();o.userData.localMaterials=true;}mats=Array.isArray(o.material)?o.material:[o.material];mats.forEach((m,i)=>{const orig=o.userData.originalMaterials[i];m.transparent=orig.transparent;m.opacity=orig.opacity;m.depthWrite=orig.depthWrite;if(xray&&(!o.userData.damage||o.userData.damageEnvelope)){m.transparent=true;m.opacity=Math.min(.19,orig.opacity);m.depthWrite=false;}if(o.userData.normalScreen&&!screenReveal){m.transparent=true;m.opacity*=.28;m.depthWrite=false;}if(m.emissive){m.emissive.copy(orig.emissive);m.emissiveIntensity=orig.emissiveIntensity;if(focusLayers.includes(o.userData.layerFocus)){m.emissive.set('#ff8a1f');m.emissiveIntensity=.035;}if(selected&&o.userData.damage===selected){m.emissive.set('#ff8a1f');m.emissiveIntensity=.035;}}m.needsUpdate=true;});});}
  for(const [name,g] of Object.entries(layers))g.traverse(o=>{if(o.isMesh)o.userData.layerFocus=name;});
  function focusDetailBounds(id){
    const bounds=new THREE.Box3(),v=variants[id];if(!v)return bounds;
    v.damaged.traverse(o=>{if(!o.isMesh||!o.userData.focusDetail)return;o.geometry.computeBoundingBox();bounds.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld));});
    if(id==='A01'&&!bounds.isEmpty())bounds.max.x=bounds.min.x;
    return bounds;
  }
  function setScreenContext(stage,all,focus){
    const reveal=stage>=7||all||focus==='G14',v=variants.G14;
    v.damaged.visible=reveal&&v.state;v.normal.visible=!v.damaged.visible;
    if(reveal!==screenReveal){screenReveal=reveal;refreshMaterials();}
  }
  function setStageFocus(names){focusLayers=names;refreshMaterials();}
  function select(id){selected=id;refreshMaterials();if(id&&variants[id]){const v=variants[id];selectBox.box.setFromObject(v.state?v.damaged:v.normal);selectBox.visible=!selectBox.box.isEmpty();}else selectBox.visible=false;}
  function setDamage(id,state){const v=variants[id];if(!v)return;v.state=state;v.normal.visible=!state;v.damaged.visible=state;if(id==='A04'){for(const cloth of [tarpClosed,tarpPulled])cloth.traverse(o=>{if(!o.userData.roofSurface)return;const a=o.geometry.attributes.position;for(let i=0;i<a.count;i++){const x=a.getX(i),z=a.getZ(i);if(Math.abs(z)<1.17)a.setY(i,roofHeight(x,z)+.003*Math.sin(x*24+z*8));}a.needsUpdate=true;o.geometry.computeVertexNormals();o.geometry.computeBoundingBox();o.geometry.computeBoundingSphere();});}if(id==='C05')layers.equipment.position.x=state?.035:0;if(selected===id)select(id);}
  function setXray(value){xray=value;refreshMaterials();}
  function setHumidity(value){hicMaterials.forEach((m,i)=>m.material.color.set('#6589c8').lerp(new THREE.Color('#d897af'),clamp((value-(i+1)*10+7)/14,0,1)));}
  function setScenario(step){scenarioGroup.visible=step>=0;tine.position.x=step===0?-2.55:-1.52;}
  function updateHighlight(){if(selected&&variants[selected]){const v=variants[selected];selectBox.box.setFromObject(v.state?v.damaged:v.normal);}}
  return {disposeLighting:ibl.dispose,refreshLanguage:()=>localizedTextures.forEach(redraw=>redraw()),root,layers,parts,variants,cratePanels,setTarpPose,setStageFocus,focusDetailBounds,setScreenContext,select,setDamage,setXray,setHumidity,setScenario,scenarioGroup,tine,updateHighlight};
}
