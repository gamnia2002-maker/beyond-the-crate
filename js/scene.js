import * as THREE from 'three';
import { t, getLang } from './i18n.js';
import {
  createWoodPBRSet, createBrushedMetalPBRSet, createPowderCoatPBRSet, createVacuumFoilPBRSet,
  createTarpCanvasPBRSet, createTarpSeamPBRSet, createStretchFilmSet, ClearPlasticMaterial,
  createFoamPBRSet, createSplitWoodPBRSet, createHeatSealPBRSet, createPouchPBRSet,
  createWaterStainSet, createMouldSet, createRustSet,
  ClothMaterial, ClothDepthMaterial, FilmMaterial, FoilMaterial, clothMotion, filmMotion, foilMotion,
  createBeveledBoxGeometry, createIndustrialIBL, createContactShadow, createInspectionBay, roundedRectPath, seededRandom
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
  // Torn material is built from tapered shards. One set becomes one mesh.
  function shardSet() {
    const position = [], uv = [], side = new THREE.Vector3(), lift = new THREE.Vector3(), way = new THREE.Vector3();
    return {
      add(root, reach, width, thickness, band = 0) {
        const from = V(root), tip = V(root).add(way.fromArray(reach)), length = way.length();
        side.set(0,1,0); if (Math.abs(way.y) > length*.8) side.set(1,0,0);
        side.cross(way).normalize(); lift.crossVectors(way,side).normalize();
        const ring = [[1,1],[-1,1],[-1,-1],[1,-1]].map(([a,b]) =>
          from.clone().addScaledVector(side,a*width/2).addScaledVector(lift,b*thickness/2));
        for (let i = 0; i < 4; i++) {
          for (const p of [ring[i],ring[(i+1)%4],tip]) position.push(p.x,p.y,p.z);
          uv.push(0,band, 0,band+width*3, Math.min(1,length*4),band+width*1.5);
        }
      },
      build(material, parent) {
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position',new THREE.Float32BufferAttribute(position,3));
        geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
        geometry.computeVertexNormals();
        return mesh(geometry,material,[0,0,0],parent);
      }
    };
  }
  // A broken timber end: fibres of uneven length stand out of the cross-section along one axis.
  function fractureEnd(centre, axis, sign, extents, reach, count, parent, seed) {
    const random = seededRandom(seed), shards = shardSet(), others = [0,1,2].filter(i => i !== axis);
    for (let i = 0; i < count; i++) {
      const root = [...centre], way = [0,0,0], length = reach*(.18+.82*random()**1.8);
      others.forEach((j,k) => {
        root[j] += (random()-.5)*extents[k]*.92;
        way[j] = (random()-.5)*length*.34;
      });
      root[axis] -= sign*.014; way[axis] = sign*(length+.014);
      shards.add(root,way,.007+random()*.014,.003+random()*.007,random()*.9);
    }
    return shards.build(splitWood,parent);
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
  const bay = createInspectionBay(scene,mobile,Math.min(mobile ? 4 : 8,renderer.capabilities.getMaxAnisotropy()));
  createContactShadow(scene);
  function chamferedBox(pos, size, bevel, material, parent) {
    return mesh(createBeveledBoxGeometry(...size, bevel, mobile), material, pos, parent);
  }
  // The vendored Three.js version controls scene environment intensity per material.
  function pbrMaterial({ map, roughnessMap, normalMap }, metalness, envMapIntensity, normalStrength = 1, includeNormal = true, Type = THREE.MeshStandardMaterial) {
    const maps = { map, roughnessMap };
    if (includeNormal && normalMap) maps.normalMap = normalMap;
    for (const map of Object.values(maps)) map.anisotropy = Math.min(mobile ? 2 : 4, renderer.capabilities.getMaxAnisotropy());
    return new Type({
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
  const splitWood = pbrMaterial(createSplitWoodPBRSet({ mobile }), 0, .5, 1);
  splitWood.side = THREE.DoubleSide;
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
      // Both broken faces of the stringer show their torn cross-section.
      fractureEnd([-.762,.194,.88],0,1,[.15,.22],.085,mobile ? 26 : 44,g,1409);
      fractureEnd([-.623,.168,.88],0,-1,[.15,.22],.075,mobile ? 26 : 44,g,1423);
    }
  });
  variant('A12','base',(g,d)=>{
    if(!d)box([-1.44,.32,.72],[.07,.09,.31],palletWood,g);
    else{
      box([-1.44,.32,.61],[.07,.09,.08],palletWood,g);
      box([-1.44,.32,.84],[.07,.09,.08],palletWood,g);
      fractureEnd([-1.44,.32,.65],2,1,[.065,.085],.062,mobile ? 14 : 24,g,1427);
      fractureEnd([-1.44,.32,.80],2,-1,[.065,.085],.055,mobile ? 14 : 24,g,1429);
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
      const rawWood=splitWood.clone();rawWood.color.set('#c9ad86');
      const darkFibre=splitWood.clone();darkFibre.color.set('#94765a');
      for(const y of [1.058,1.182])detail(box([-1.43,y,.34],[.087,.005,.228],rawWood,g));
      for(const z of [.228,.452])detail(box([-1.43,1.12,z],[.087,.125,.005],rawWood,g));
      // A translucent contact shadow darkens the recess without filling the wooden opening.
      const recess=mesh(new THREE.PlaneGeometry(.218,.118),new THREE.MeshBasicMaterial({color:'#17120d',transparent:true,opacity:.88,side:THREE.DoubleSide,depthWrite:false}),[-1.375,1.12,.34],g);
      recess.rotation.y=-Math.PI/2;recess.castShadow=false;
      // Fibres follow the tine inward. They stay near the rim, so the existing opening remains clear.
      const torn=[shardSet(),shardSet()],random=seededRandom(1433),fibres=mobile?46:84;
      for(let i=0;i<fibres;i++){
        const side=i%5,along=random(),onEnds=side===4,ny=side%2?1:-1,nz=along>.5?1:-1;
        const y=onEnds?1.062+random()*.116:1.12-ny*.060,z=onEnds?.34-nz*.110:.232+along*.216;
        const length=(.030+.075*random()**2)*(onEnds?.7:1),lean=.06+random()*.26;
        torn[i%4?0:1].add([-1.470+random()*.075,y,z],
          [length,onEnds?(random()-.5)*length*.3:ny*length*lean,onEnds?nz*length*lean:(random()-.5)*length*.5],
          .005+random()*.010,.002+random()*.005,random()*.9);
      }
      torn[0].build(splitWood,g);torn[1].build(darkFibre,g);
      const crackWood=new THREE.MeshStandardMaterial({color:'#46301d',roughness:1});
      for(const [y,z,dy,dz] of [[1.18,.23,.045,-.075],[1.06,.23,-.035,-.10],[1.18,.45,.03,.10],[1.06,.45,-.035,.075]])
        path([[-1.476,y,z],[-1.477,y+dy*.45,z+dz*.55],[-1.476,y+dy,z+dz]],.0025,crackWood,g);
    }
    else box([-1.43,1.12,0],[.085,.526,2.12],crateWood,g);
  });
  variant('A02','crate',(g,d)=>{box([0,1.56,1.08],[2.84,.326,.085],crateWood,g);if(d){detail(path([[-.9,1.61,1.126],[-.71,1.64,1.128],[-.48,1.67,1.13],[-.28,1.65,1.128],[.12,1.70,1.127]],.008,new THREE.MeshStandardMaterial({color:'#382b20',roughness:1}),g));detail(path([[-.48,1.67,1.13],[-.34,1.72,1.13],[-.12,1.74,1.13]],.004,seamWood,g));
    // Lifted fibres sit at the two ends of the recorded crack and along its lips.
    const lifted=shardSet(),random=seededRandom(1439);
    for(const [x,y,dy] of [[-.87,1.616,-.004],[-.80,1.626,.006],[-.60,1.655,-.005],[-.42,1.664,.006],[-.18,1.660,-.005],[.02,1.686,.005],[.09,1.697,-.004]])
      for(let i=0;i<3;i++)lifted.add([x+(random()-.5)*.05,y+dy+(random()-.5)*.006,1.121],[(random()>.5?1:-1)*(.025+random()*.035),(random()-.5)*.012,.004+random()*.009],.004+random()*.004,.002,random()*.9);
    lifted.build(splitWood,g);}});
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
  // Marks keep their recorded position and size. Only their edges, density and gloss are refined.
  function surfaceMark(set,pos,size,parent,axis,envMapIntensity=1) {
    for(const map of Object.values(set))map.anisotropy=Math.min(mobile?2:4,renderer.capabilities.getMaxAnisotropy());
    const mark=decal(set.map,pos,size,parent,axis);
    mark.material.roughnessMap=set.roughnessMap;mark.material.roughness=1;mark.material.envMapIntensity=envMapIntensity;
    mark.castShadow=false;
    return mark;
  }
  variant('A05','crate',(g,d)=>{if(d)surfaceMark(createWaterStainSet({mobile}),[1.477,.66,-.12],[1.82,.53],g,'x',1.35);});
  variant('A06','crate',(g,d)=>{if(d)surfaceMark(createMouldSet({mobile}),[1.479,1.02,-.62],[.65,.45],g,'x',.5);});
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
  // Transit indicators are taped to the outer face of one front plank, between the frame battens
  // and the strap. They belong to the front panel, so they leave the scene with the crate.
  const plankFace = 1.1225, indicatorY = 1.53;
  const tapeFoam = new THREE.MeshStandardMaterial({ color:'#cfc6ab', roughness:.96 });
  const casingPlastic = new THREE.MeshStandardMaterial({ color:'#eeece4', roughness:.38 });
  const bezelPlastic = new THREE.MeshStandardMaterial({ color:'#dfe2e0', roughness:.27 });
  const windowTray = new THREE.MeshStandardMaterial({ color:'#b7bebd', roughness:.7 });
  const untriggered = new THREE.MeshStandardMaterial({ color:'#e8edec', roughness:.24 });
  const triggered = new THREE.MeshStandardMaterial({ color:'#e01f19', roughness:.24 });
  const clearWindow = new ClearPlasticMaterial({
    color:'#f4fafb', transparent:true, opacity:.07, roughness:.06, ior:1.49, clearcoat:1,
    clearcoatRoughness:.03, envMapIntensity:1.1, depthWrite:false
  });
  function fitText(c, text, x, y, size, maxWidth, weight = '') {
    c.font = `${weight}${size}px sans-serif`;
    const width = c.measureText(text).width;
    if (width > maxWidth) c.font = `${weight}${size * maxWidth / width}px sans-serif`;
    c.fillText(text, x, y);
  }
  // Printed faces share one layout: header, English line, window area, specification line.
  function printedFace(key, header, details) {
    return canvasTexture(`print-${key}`, c => {
      const copy = t('canvas')[key], single = copy.length < 3;
      c.fillStyle = '#f5f2e9'; c.fillRect(0,0,512,512);
      c.fillStyle = header; c.fillRect(0,0,512,96); c.fillRect(0,500,512,12);
      c.strokeStyle = '#2a3033'; c.lineWidth = 3; c.strokeRect(9,105,494,386);
      c.textAlign = 'center';
      c.fillStyle = '#ffffff'; fitText(c,copy[0],256,69,58,470,'bold ');
      c.fillStyle = '#2a3033';
      if (!single) fitText(c,copy[1],256,146,34,450,'bold ');
      fitText(c,copy[single ? 1 : 2],256,474,28,400);
      details(c);
    }, true);
  }
  function legendSwatch(c, x, color) {
    c.fillStyle = color; c.strokeStyle = '#2a3033'; c.lineWidth = 3;
    c.beginPath(); c.arc(x,412,17,0,Math.PI*2); c.fill(); c.stroke();
  }
  function legendArrow(c) {
    c.fillStyle = '#2a3033'; c.fillRect(226,409,40,6);
    c.beginPath(); c.moveTo(264,399); c.lineTo(286,412); c.lineTo(264,425); c.fill();
  }
  const shockFace = printedFace('shock','#b8332b',c => {
    c.fillStyle = '#2a3033';
    for (let i = 0; i <= 30; i++) c.fillRect(105 + i * 10,342,i % 5 ? 2 : 4,i % 5 ? 13 : 25);
    legendSwatch(c,190,'#f8faf9'); legendArrow(c); legendSwatch(c,322,'#e01f19');
  });
  const tiltFace = printedFace('tilt','#245777',c => {
    c.strokeStyle = '#2a3033';
    for (const x of [138,374]) for (let i = 0; i < 24; i++) {
      const angle = i / 24 * Math.PI * 2, reach = i % 6 ? 105 : 113;
      c.lineWidth = i % 6 ? 2 : 4;
      c.beginPath(); c.moveTo(x + Math.cos(angle) * 97,262 + Math.sin(angle) * 87);
      c.lineTo(x + Math.cos(angle) * reach,262 + Math.sin(angle) * reach * .9); c.stroke();
    }
    legendSwatch(c,190,'#f8faf9'); legendArrow(c); legendSwatch(c,322,'#e01f19');
  });
  const spareFace = printedFace('backup','#56656a',c => {
    c.strokeStyle = '#7b8588'; c.lineWidth = 2;
    for (const y of [368,392,416]) { c.beginPath(); c.moveTo(80,y); c.lineTo(432,y); c.stroke(); }
  });
  function indicatorCase(x, face, parent) {
    chamferedBox([x,indicatorY,plankFace+.0012],[.228,.258,.0036],.001,tapeFoam,parent);
    chamferedBox([x,indicatorY,plankFace+.008],[.214,.244,.011],.0035,casingPlastic,parent);
    const print = new THREE.MeshStandardMaterial({ map:face, roughness:.46, polygonOffset:true, polygonOffsetFactor:-2 });
    mesh(new THREE.PlaneGeometry(.203,.233),print,[x,indicatorY,plankFace+.0142],parent);
  }
  function pillOutline(target, width, height) {
    const r = height / 2, straight = width / 2 - r;
    target.moveTo(-straight,-r); target.lineTo(straight,-r);
    target.absarc(straight,0,r,-Math.PI/2,Math.PI/2,false);
    target.lineTo(-straight,r);
    target.absarc(-straight,0,r,Math.PI/2,Math.PI*1.5,false);
    return target;
  }
  function viewingWindow(x, y, width, height, parent) {
    const frame = pillOutline(new THREE.Shape(),width,height);
    frame.holes.push(pillOutline(new THREE.Path(),width-.020,height-.020));
    const bezel = new THREE.ExtrudeGeometry(frame,{
      depth:.007, bevelEnabled:true, bevelThickness:.002, bevelSize:.002, bevelSegments:2, curveSegments:mobile ? 8 : 14
    });
    mesh(bezel,bezelPlastic,[x,y,plankFace+.0162],parent);
    mesh(new THREE.ShapeGeometry(pillOutline(new THREE.Shape(),width-.014,height-.014),12),windowTray,[x,y,plankFace+.0150],parent);
  }
  function clearDome(geometry, x, y, scale, parent) {
    const dome = mesh(geometry,clearWindow,[x,y,plankFace+.0205],parent,scale);
    dome.castShadow = false;
    return dome;
  }
  variant('B01','crate',(g,d) => {
    const x = .55;
    indicatorCase(x,shockFace,g);
    viewingWindow(x,indicatorY,.150,.058,g);
    const tube = mesh(new THREE.CapsuleGeometry(.0105,.086,5,14),d ? triggered : untriggered,[x,indicatorY,plankFace+.0205],g,[1,1,.48]);
    tube.rotation.z = Math.PI/2;
    detail(tube);
    clearDome(new THREE.CapsuleGeometry(.0185,.091,8,20),x,indicatorY,[1,1,.44],g).rotation.z = Math.PI/2;
  });
  variant('B02','crate',(g,d) => {
    const x = 1.08;
    indicatorCase(x,tiltFace,g);
    for (const side of [-1,1]) {
      const cx = x + side * .0468, y = indicatorY - .003;
      viewingWindow(cx,y,.0722,.072,g);
      detail(mesh(geometries.ball,d ? triggered : untriggered,[cx,y-.006,plankFace+.0205],g,[.0165,.0165,.0095]));
      clearDome(new THREE.SphereGeometry(1,24,14),cx,y,[.0262,.0262,.0135],g);
    }
  });
  // Aged adhesive: uneven film, dirt caught along the rim and fibres left from the paper backing.
  const residueFace = canvasTexture('indicator-residue',c => {
    const random = seededRandom(3301);
    c.clearRect(0,0,512,512);
    c.fillStyle = 'rgba(203,184,132,.50)'; c.beginPath(); c.moveTo(16,18);
    for (let i = 1; i <= 24; i++) c.lineTo(16+i*20,14+random()*9);
    for (let i = 1; i <= 24; i++) c.lineTo(490+random()*9,18+i*19.6);
    for (let i = 1; i <= 24; i++) c.lineTo(496-i*20,489+random()*9);
    for (let i = 1; i <= 24; i++) c.lineTo(13+random()*9,488-i*19.6);
    c.fill();
    for (let i = 0; i < 150; i++) {
      c.fillStyle = random() > .45 ? 'rgba(228,212,165,.13)' : 'rgba(120,93,50,.10)';
      c.beginPath(); c.ellipse(32+random()*448,32+random()*448,8+random()*46,4+random()*18,random()*3,0,Math.PI*2); c.fill();
    }
    for (let i = 0; i < 420; i++) {
      const side = Math.floor(random()*4), along = 14+random()*484, depth = 14+random()*random()*46;
      const x = side < 2 ? along : side === 2 ? depth : 512-depth, y = side > 1 ? along : side === 0 ? depth : 512-depth;
      c.fillStyle = `rgba(66,50,30,${.10+random()*.26})`; c.fillRect(x,y,2+random()*7,1+random()*4);
    }
    for (let i = 0; i < 70; i++) {
      const x = 30+random()*430, y = 30+random()*430;
      c.strokeStyle = `rgba(246,238,214,${.12+random()*.3})`; c.lineWidth = .7+random()*2;
      c.beginPath(); c.moveTo(x,y); c.lineTo(x+12+random()*58,y-8-random()*38); c.stroke();
    }
    for (const [x,y,w,h] of [[30,30,118,64],[392,38,84,46],[42,408,72,70],[346,428,134,48],[226,236,66,30]]) {
      c.fillStyle = 'rgba(236,230,212,.88)'; c.beginPath();
      for (let i = 0; i < 18; i++) {
        const angle = i/18*Math.PI*2, reach = .36+random()*.16;
        c.lineTo(x+w/2+Math.cos(angle)*w*reach,y+h/2+Math.sin(angle)*h*reach);
      }
      c.fill();
    }
  });
  variant('B03','crate',(g,d) => {
    const x = .20;
    if (!d) {
      indicatorCase(x,spareFace,g);
      viewingWindow(x,indicatorY,.112,.052,g);
      const tube = mesh(new THREE.CapsuleGeometry(.0085,.056,5,14),untriggered,[x,indicatorY,plankFace+.0195],g,[1,1,.48]);
      tube.rotation.z = Math.PI/2;
      clearDome(new THREE.CapsuleGeometry(.0155,.058,8,20),x,indicatorY,[1,1,.44],g).rotation.z = Math.PI/2;
      return;
    }
    const glue = new THREE.MeshStandardMaterial({
      map:residueFace, transparent:true, roughness:.34, depthWrite:false, polygonOffset:true, polygonOffsetFactor:-2
    });
    detail(mesh(new THREE.PlaneGeometry(.228,.258),glue,[x,indicatorY,plankFace+.0010],g)).castShadow = false;
    const paper = new THREE.MeshStandardMaterial({ color:'#e4decb', roughness:.93, side:THREE.DoubleSide });
    for (const [dx,dy,width,height,turn,lift] of [
      [-.080,.100,.044,.024,.35,.013],[.086,.106,.030,.016,2.7,.010],[-.090,-.092,.026,.030,-.5,.012],
      [.074,-.105,.050,.019,3.35,.015],[.006,.010,.027,.012,1.1,.008],[.103,-.018,.019,.026,2.9,.009]
    ]) {
      const bit = new THREE.PlaneGeometry(width,height,7,2), a = bit.attributes.position;
      for (let i = 0; i < a.count; i++) {
        const along = a.getX(i)/width+.5;
        a.setXYZ(i,a.getX(i),a.getY(i)*(1-.45*along+.12*Math.sin(along*17)),along*along*lift);
      }
      bit.computeVertexNormals();
      mesh(bit,paper,[x+dx,indicatorY+dy,plankFace+.0018],g).rotation.z = turn;
    }
  });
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
  // Roof, rounded edge and skirt read one height field, so the lid sag moves the whole drape.
  const tarpClosed = new THREE.Group(), tarpPulled = new THREE.Group();
  layers.tarp.add(tarpClosed,tarpPulled);
  const mix = THREE.MathUtils.lerp, smooth = THREE.MathUtils.smoothstep;
  // Everything sewn to the cloth uses the same flexible material, so it bends with the sheet.
  const tarpCanvas = pbrMaterial(createTarpCanvasPBRSet({ mobile }), 0, .72, .95, true, ClothMaterial);
  const tarpSeam = pbrMaterial(createTarpSeamPBRSet({ mobile }), 0, .72, .9, true, ClothMaterial);
  for (const material of [tarpCanvas,tarpSeam]) { material.side = THREE.DoubleSide; material.vertexColors = true; }
  const eyeletMetal = new ClothMaterial({ color:'#b3a67f', metalness:.86, roughness:.36 });
  const eyeletHole = new ClothMaterial({ color:'#11150f', roughness:1 });
  const tarpPath = roundedRectPath(1.55,1.21,.05), foldZ = -.40, tarpTile = .5;
  const tear = { x0:.56, x1:.92, z0:-.79, z1:-.45 };
  const spaced = (from,to,count) => Array.from({ length:count+1 },(_,i) => mix(from,to,i/count));
  const contact = (distance,reach) => distance <= 0 ? 1 : distance >= reach ? 0 : (1-distance/reach)**2;
  const foldLine = distance => Math.max(0,1-Math.abs(distance)/.05);
  const strapGap = x => Math.min(Math.abs(x+.54),Math.abs(x-.92));
  function lidHeight(x,z) {
    const sag = variants.A04.state ? .19 : 0;
    return 2.752-sag*Math.max(0,1-(x/1.49)**2)*Math.max(0,1-(z/1.15)**2);
  }
  // The cloth hangs between the lid rails, the straps and the corner protectors.
  function roofHeight(x,z) {
    const lid = lidHeight(x,z), gap = strapGap(x), edge = Math.abs(z);
    const held = Math.max(
      mix(lid,2.815,contact(Math.abs(edge-.85)-.078,.2)),
      mix(lid,2.838,contact(gap-.032,.2)),
      mix(lid,2.830,contact(gap-.085,.16)*contact(1.06-edge,.12))
    );
    const slack = .0035*(2+Math.sin(x*7.3+z*3.1)+Math.sin(z*10.7-x*4.2));
    return held+.010+slack+.007*(foldLine(x+.17)+foldLine(x-1.22)+foldLine(z-.05));
  }
  // The pulled cloth ends in a loose roll that flattens out beside the existing tear.
  const rollRadius = x => .022*(1+.25*Math.sin(x*9))*(1-smooth(x,.36,.50)*(1-smooth(x,.985,1.12)));
  const rollLift = (x,z) => 2*rollRadius(x)*smooth(z,-.54,foldZ);
  function tornEdge(x,z) {
    const near = (a,b) => Math.abs(a-b) < 1e-6;
    const fray = v => .008*Math.sin(v*83)+.005*Math.sin(v*191+1.2);
    const insideX = x > tear.x0+1e-6 && x < tear.x1-1e-6, insideZ = z > tear.z0+1e-6 && z < tear.z1-1e-6;
    if (insideZ && (near(x,tear.x0) || near(x,tear.x1))) return [x+fray(z),z];
    if (insideX && (near(z,tear.z0) || near(z,tear.z1))) return [x,z+fray(x)];
    return [x,z];
  }
  const roofSurface = pulled => (x,z,out,exact) => {
    if (exact) [x,z] = tornEdge(x,z);
    out.set(x,roofHeight(x,z)+(pulled ? rollLift(x,z) : 0),z);
  };
  function rollSurface(x,b,out) {
    const radius = rollRadius(x)+.004, angle = b*Math.PI*.92;
    out.set(x,roofHeight(x,foldZ)+rollLift(x,foldZ)-radius*(1-Math.cos(angle)),foldZ+radius*Math.sin(angle));
  }
  const fluteAt = s => {
    const theta = s/tarpPath.length*Math.PI*2;
    return [.5+.5*Math.sin(26*theta+.8*Math.sin(5*theta)),.5+.5*Math.sin(57*theta+1.9)];
  };
  // Skirt rows run from 0 to 1 around the rounded edge, then from 1 to 2 down to the hem.
  const skirtSurface = pulled => (s,b,out) => {
    const p = tarpPath.at(s), x = p.x-p.nx*.045, z = p.z-p.nz*.045;
    const angle = Math.min(b,1)*Math.PI/2, hang = Math.max(0,b-1), [wide,narrow] = fluteAt(s);
    const bulge = .10*p.nz*p.nz*contact(strapGap(p.x)-.085,.26)*(1-.3*hang);
    const outward = (.049+bulge)*Math.sin(angle)+hang**1.3*(.028*wide+.011*narrow);
    const top = roofHeight(x,z)+(pulled ? rollLift(x,z) : 0)-.045*(1-Math.cos(angle));
    const hem = 2.18-.16*smooth(Math.abs(p.z),.80,1.16)+.008*Math.sin(s/tarpPath.length*Math.PI*38);
    out.set(x+p.nx*outward,mix(top,hem,hang),z+p.nz*outward);
  };
  const skirtLength = b => b <= 1 ? b*.07 : .07+(b-1)*.74;
  function roofTone(x,z) {
    const patch = .98+.05*Math.sin(x*5.1+1.7)*Math.sin(z*6.3+.4)+.035*Math.sin(x*13+z*9);
    const valley = .15*Math.exp(-(((strapGap(x)-.11)/.05)**2))+.11*Math.exp(-(((Math.abs(Math.abs(z)-.85)-.15)/.06)**2));
    const k = patch-valley+.08*(foldLine(x+.17)+foldLine(x-1.22)+foldLine(z-.05));
    return [k*1.04,k*1.01,k*.94];
  }
  function skirtTone(s,b) {
    const hang = THREE.MathUtils.clamp(b-1,0,1), [wide,narrow] = fluteAt(s);
    const k = mix(1,.76+.26*wide+.08*narrow,Math.sqrt(hang))-.10*smooth(hang,.72,1);
    return [k*1.02,k,k*.95];
  }
  const slopeA = new THREE.Vector3(), slopeB = new THREE.Vector3(), sampled = new THREE.Vector3();
  function clothNormal(surface,a,b,out) {
    const e = .002;
    surface(a+e,b,slopeA); surface(a-e,b,sampled); slopeA.sub(sampled);
    surface(a,b+e,slopeB); surface(a,b-e,sampled); slopeB.sub(sampled);
    return out.crossVectors(slopeB,slopeA).normalize();
  }
  // Named lines keep priority over the even spacing, so creases, seams and the tear stay sharp.
  function gridLines(min,max,step,...groups) {
    const lines = [min,max], clear = (value,gap) => lines.every(line => Math.abs(line-value) > gap);
    for (const value of groups.flat()) if (value > min && value < max && clear(value,.009)) lines.push(value);
    const count = Math.round((max-min)/step);
    for (const value of spaced(min,max,count)) if (clear(value,step*.45)) lines.push(value);
    return lines.sort((a,b) => a-b);
  }
  function drape(parent,material,as,bs,surface,{ lift = 0, tone, uv, skip } = {}) {
    const columns = as.length, total = columns*bs.length, index = [];
    const position = new THREE.BufferAttribute(new Float32Array(total*3),3);
    const normal = new THREE.BufferAttribute(new Float32Array(total*3),3);
    const uvs = new Float32Array(total*2), colors = new Float32Array(total*3);
    bs.forEach((b,j) => as.forEach((a,i) => {
      const k = j*columns+i;
      uvs.set(uv ? uv(a,b) : [a/tarpTile,b/tarpTile],k*2);
      if (tone) colors.set(tone(a,b),k*3);
      if (i === columns-1 || j === bs.length-1 || skip?.((a+as[i+1])/2,(b+bs[j+1])/2)) return;
      index.push(k,k+columns,k+1,k+1,k+columns,k+columns+1);
    }));
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position',position); geometry.setAttribute('normal',normal);
    geometry.setAttribute('uv',new THREE.BufferAttribute(uvs,2));
    if (tone) geometry.setAttribute('color',new THREE.BufferAttribute(colors,3));
    geometry.setIndex(index);
    const point = new THREE.Vector3(), direction = new THREE.Vector3();
    function redrape() {
      bs.forEach((b,j) => as.forEach((a,i) => {
        const k = j*columns+i;
        surface(a,b,point,true); clothNormal(surface,a,b,direction);
        point.addScaledVector(direction,lift);
        position.setXYZ(k,point.x,point.y,point.z); normal.setXYZ(k,direction.x,direction.y,direction.z);
      }));
      position.needsUpdate = normal.needsUpdate = true;
      geometry.computeBoundingBox(); geometry.computeBoundingSphere();
    }
    redrape();
    const sheet = mesh(geometry,material,[0,0,0],parent);
    sheet.userData.redrape = redrape;
    return sheet;
  }
  const around = (centres,...offsets) => centres.flatMap(centre => offsets.map(offset => centre+offset));
  const clothStep = mobile ? .06 : .042, tearCells = mobile ? 10 : 16, panelSeams = [-1.03,.19];
  const tearX = spaced(tear.x0,tear.x1,tearCells), tearZ = spaced(tear.z0,tear.z1,tearCells);
  const roofX = gridLines(-1.505,1.505,clothStep,tearX,around(panelSeams,-.022,.022),
    around([-.54,.92],-.085,-.032,.032,.085),around([-.17,1.22],-.05,-.012,.012,.05));
  const railZ = [-.928,-.772,.772,.928];
  const roofZ = pulled => gridLines(-1.165,pulled ? foldZ : 1.165,clothStep,tearZ,railZ,around([.05],-.05,-.012,.012,.05));
  const insideTear = (x,z) => x > tear.x0 && x < tear.x1 && z > tear.z0 && z < tear.z1;
  const hemRow = 1.936, skirtEdge = mobile ? [0,.33,.66,1] : [0,.25,.5,.75,1];
  const skirtRows = [...skirtEdge,...(mobile ? [1.1,1.28,1.46,1.64,1.8] : [1.06,1.16,1.28,1.4,1.52,1.64,1.76,1.86]),hemRow];
  function clothSurface(pulled,parent) {
    const roof = roofSurface(pulled), skirt = skirtSurface(pulled), rows = roofZ(pulled);
    const [front,right,back,left] = tarpPath.sides;
    const from = pulled ? right.start+right.z-foldZ : 0, to = pulled ? left.start+foldZ-left.z : tarpPath.length;
    // Seams and strap folds continue from the roof onto the front and rear skirts.
    const onSkirt = xs => xs.flatMap(x => [front.start+x-front.x,back.start+back.x-x]);
    const corners = tarpPath.sides.flatMap(side => spaced(side.start+side.length,side.start+side.length+tarpPath.arc,mobile ? 4 : 6));
    const stations = gridLines(from,to,clothStep*.9,corners,onSkirt(around(panelSeams,-.022,.022)),
      onSkirt(around([-.54,.92],-.085,.085)),pulled ? [from+.045,to-.045] : []);
    drape(parent,tarpCanvas,roofX,rows,roof,{ tone:roofTone, skip:insideTear });
    drape(parent,tarpCanvas,stations,[...skirtRows,2],skirt,{
      tone:skirtTone, uv:(s,b) => [s/tarpTile,skirtLength(b)/tarpTile]
    });
    // Folded hem with two stitch rows, felled panel seams and eyelets through the hem.
    drape(parent,tarpSeam,stations,[hemRow,1.97,2.002],skirt,{
      lift:.0035, tone:skirtTone, uv:(s,b) => [s/.24,(b-hemRow)/(2.002-hemRow)]
    });
    for (const x of panelSeams) {
      drape(parent,tarpSeam,[x-.022,x+.022],rows,roof,{
        lift:.003, tone:roofTone, uv:(a,b) => [b/.24,(a-x)/.044+.5]
      });
      for (const s of onSkirt([x])) if (s > from && s < to) drape(parent,tarpSeam,[s-.022,s+.022],skirtRows,skirt,{
        lift:.003, tone:skirtTone, uv:(a,b) => [skirtLength(b)/.24,(a-s)/.044+.5]
      });
    }
    if (pulled) {
      drape(parent,tarpCanvas,roofX,spaced(0,1,mobile ? 5 : 8),rollSurface,{
        tone:x => roofTone(x,foldZ), uv:(x,b) => [x/tarpTile,(foldZ+b*.07)/tarpTile]
      });
      for (const s of [from,to-.045]) drape(parent,tarpSeam,[s,s+.045],skirtRows,skirt,{
        lift:.004, tone:skirtTone, uv:(a,b) => [skirtLength(b)/.24,(a-s)/.045]
      });
    }
    const eyelet = new THREE.TorusGeometry(.0155,.0052,mobile ? 5 : 7,mobile ? 12 : 18);
    const opening = new THREE.CircleGeometry(.0125,mobile ? 10 : 16);
    const count = Math.round((to-from)/.39), point = new THREE.Vector3(), direction = new THREE.Vector3();
    for (let i = 0; i < count; i++) {
      const s = mix(from,to,(i+.5)/count), b = (hemRow+2.002)/2;
      skirt(s,b,point); clothNormal(skirt,s,b,direction);
      for (const [geometry,material,lift] of [[eyelet,eyeletMetal,.0055],[opening,eyeletHole,.0062]]) {
        mesh(geometry,material,point.clone().addScaledVector(direction,lift).toArray(),parent)
          .quaternion.setFromUnitVectors(new THREE.Vector3(0,0,1),direction);
      }
    }
  }
  clothSurface(false,tarpClosed);clothSurface(true,tarpPulled);
  // Abrasion around the existing tear only. It fades out before the surrounding cloth.
  const wearArea = { x:.50, z:-.85, width:.485, depth:.44 };
  const tearWear = canvasTexture('tear-wear',c => {
    const random = seededRandom(4409);
    c.clearRect(0,0,512,512);
    const px = x => (x-wearArea.x)/wearArea.width*512, py = z => 512-(z-wearArea.z)/wearArea.depth*512;
    for (let i = 0; i < 1500; i++) {
      const side = i%4, run = random(), away = random()**2*.052;
      const x = side < 2 ? mix(tear.x0,tear.x1,run) : side === 2 ? tear.x0-away : tear.x1+away;
      const z = side > 1 ? mix(tear.z0,tear.z1,run) : side === 0 ? tear.z0-away : tear.z1+away;
      c.strokeStyle = `rgba(178,182,156,${(.42*(1-away/.052)).toFixed(3)})`; c.lineWidth = .8+random()*1.8;
      const length = 5+random()*15, across = random() > .5;
      c.beginPath(); c.moveTo(px(x),py(z)); c.lineTo(px(x)+(across ? length : 1),py(z)+(across ? 1 : length)); c.stroke();
    }
  });
  variant('A08','tarp',(g,d)=>{
    const within = (values,low,high) => values.filter(value => value > low-1e-6 && value < high+1e-6);
    const rows = roofZ(false), roof = roofSurface(false);
    if (!d) {
      drape(g,tarpCanvas,within(roofX,tear.x0,tear.x1),within(rows,tear.z0,tear.z1),roof,{ tone:roofTone });
      return;
    }
    const worn = new ClothMaterial({ map:tearWear, transparent:true, roughness:1, depthWrite:false, polygonOffset:true, polygonOffsetFactor:-1 });
    drape(g,worn,within(roofX,wearArea.x,wearArea.x+wearArea.width),within(rows,wearArea.z,wearArea.z+wearArea.depth),roof,{
      lift:.0025, skip:insideTear, uv:(x,z) => [(x-wearArea.x)/wearArea.width,(z-wearArea.z)/wearArea.depth]
    }).castShadow = false;
    // The torn tongue stays attached along the rear edge and rests on the lid.
    drape(g,tarpCanvas,spaced(0,1,12),spaced(0,1,16),(a,b,out) => {
      const across = 2*a-1, half = mix(.18,.03,smooth(b,0,.95))+.009*Math.sin(b*37+(across > 0 ? 1.3 : 0));
      const x = mix(.74,.63,b)+across*half, z = mix(tear.z0,-.50,b);
      const y = mix(roofHeight(x,tear.z0),lidHeight(x,z)+.012,smooth(b,0,.7));
      out.set(x,y+.034*b**4+.014*across*across*b,z);
    },{ tone:(a,b) => { const k = .90+.16*Math.abs(2*a-1)*b; return [k*1.03,k,k*.94]; }, uv:(a,b) => [(.56+a*.36)/tarpTile,(tear.z0+b*.34)/tarpTile] });
    // Loose yarns along the cut edges follow the lid when it sags.
    const random = seededRandom(9173), yarns = Array.from({ length:mobile ? 44 : 72 },(_,i) => {
      const side = i%4, run = .04+random()*.92, length = .012+random()*.030, drift = (random()-.5)*.02;
      const x = side < 2 ? mix(tear.x0,tear.x1,run) : side === 2 ? tear.x0 : tear.x1;
      const z = side > 1 ? mix(tear.z0,tear.z1,run) : side === 0 ? tear.z0 : tear.z1;
      const inward = side === 0 || side === 2 ? 1 : -1;
      return side < 2
        ? { x, z, wx:.0013, wz:0, tx:x+drift, tz:z+inward*length, drop:length*(.2+random()*.5) }
        : { x, z, wx:0, wz:.0013, tx:x+inward*length, tz:z+drift, drop:length*(.2+random()*.5) };
    });
    const position = new THREE.BufferAttribute(new Float32Array(yarns.length*9),3);
    const fringe = new THREE.BufferGeometry();
    fringe.setAttribute('position',position);
    function redrape() {
      yarns.forEach((yarn,i) => {
        const y = roofHeight(yarn.x,yarn.z)+.001;
        position.setXYZ(i*3,yarn.x-yarn.wx,y,yarn.z-yarn.wz);
        position.setXYZ(i*3+1,yarn.x+yarn.wx,y,yarn.z+yarn.wz);
        position.setXYZ(i*3+2,yarn.tx,y-yarn.drop,yarn.tz);
      });
      position.needsUpdate = true;
      fringe.computeVertexNormals(); fringe.computeBoundingBox(); fringe.computeBoundingSphere();
    }
    redrape();
    mesh(fringe,new ClothMaterial({ color:'#a3ab95', roughness:1, side:THREE.DoubleSide }),[0,0,0],g).userData.redrape = redrape;
  });
  function setTarpPose(closed){tarpClosed.visible=closed;tarpPulled.visible=!closed;}
  // The data logger stays on the skid as the interior monitoring device.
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
  const scuffTex=canvasTexture('dent-scuffs',c=>{
    const random=seededRandom(5227);
    c.clearRect(0,0,512,512);c.lineCap='round';
    // Primer shows where the coating was rubbed. Bright hairlines cut through to the metal.
    for(let i=0;i<260;i++){
      const angle=random()*Math.PI*2,reach=random()**1.6*150,x=256+Math.cos(angle)*reach*1.2,y=256+Math.sin(angle)*reach;
      c.strokeStyle=`rgba(92,101,109,${(.07+random()*.20).toFixed(3)})`;c.lineWidth=1.5+random()*6;
      const length=8+random()*40,tilt=-.12+random()*.24;
      c.beginPath();c.moveTo(x-length,y-length*tilt);c.lineTo(x+length,y+length*tilt);c.stroke();
    }
    for(let i=0;i<64;i++){
      const x=256+(random()-.5)*330,y=256+(random()-.5)*230,length=14+random()*74,tilt=-.10+random()*.26;
      c.strokeStyle=random()>.45?`rgba(204,211,216,${(.3+random()*.5).toFixed(3)})`:`rgba(58,66,73,${(.25+random()*.4).toFixed(3)})`;
      c.lineWidth=.6+random()*1.5;
      c.beginPath();c.moveTo(x-length,y-length*tilt);c.quadraticCurveTo(x,y+(random()-.5)*7,x+length,y+length*tilt);c.stroke();
    }
    const fade=c.createRadialGradient(256,256,70,256,256,250);
    fade.addColorStop(0,'rgba(0,0,0,1)');fade.addColorStop(1,'rgba(0,0,0,0)');
    c.globalCompositeOperation='destination-in';c.fillStyle=fade;c.fillRect(0,0,512,512);
    c.globalCompositeOperation='source-over';
  });
  variant('G01','equipment',(g,d)=>{
    const geo=d?new THREE.PlaneGeometry(1.34,1.42,mobile?34:48,mobile?30:42):new THREE.PlaneGeometry(1.34,1.42),a=geo.attributes.position;
    // Same position and depth as before. Metal pushed aside forms a low ring, and two creases leave the dent.
    const dent=(z,y)=>{
      const q=(z-.34)**2/.032+(y-1.12)**2/.018,ring=.0065*Math.exp(-((Math.sqrt(q)-1.95)**2)/.16);
      const crease=(sz,sy)=>{const u=((z-.34)*sz+(y-1.12)*sy),w=(z-.34)*sy-(y-1.12)*sz;return u<=0?0:.006*Math.exp(-((w/.020)**2)-(((u-.17)/.07)**2));};
      return .14*Math.exp(-q)-ring+crease(.92,.39)+crease(-.80,-.60);
    };
    if(d){
      // Rows and columns gather around the dent, where the curvature is.
      const gather=(value,centre,half)=>{const t=clamp((value+half)/(2*half),0,1),c=(centre+half)/(2*half);
        const s=t<c?-((c-t)/c):(t-c)/(1-c),bent=Math.sign(s)*(.45*Math.abs(s)+.55*Math.abs(s)**2.4);
        return -half+2*half*(bent<0?c+bent*c:c+bent*(1-c));};
      for(let i=0;i<a.count;i++)a.setXY(i,gather(a.getX(i),.34,.67),gather(a.getY(i),-.17,.71));
      const uv=geo.attributes.uv;
      for(let i=0;i<a.count;i++){uv.setXY(i,.5+a.getX(i)/1.34,.5+a.getY(i)/1.42);a.setZ(i,-dent(a.getX(i),a.getY(i)+1.29));}
    }
    geo.computeVertexNormals();const m=mesh(geo,powderCoat,[-1.0,1.29,0],g);m.rotation.y=-Math.PI/2;
    if(d){
      // Coating wear and fine scratches stay inside the dented contact area.
      const scuffs=new THREE.PlaneGeometry(.40,.30,mobile?18:28,mobile?14:22),b=scuffs.attributes.position;
      for(let i=0;i<b.count;i++){const u=b.getX(i)+.34,v=b.getY(i)-.17;b.setXYZ(i,u,v,.0016-dent(u,v+1.29));}
      scuffs.computeVertexNormals();
      const worn=new THREE.MeshStandardMaterial({map:scuffTex,transparent:true,roughness:.42,metalness:.35,envMapIntensity:.9,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2});
      const mark=mesh(scuffs,worn,[-1.0,1.29,0],g);mark.rotation.y=-Math.PI/2;mark.castShadow=false;
    }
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
  // Internal blocking is sawn from the same timber as the crate.
  const braceRail = crateWood.clone(), bracePost = battenWood.clone();
  braceRail.color.set('#e9d8bd'); bracePost.color.copy(braceRail.color);
  for(const z of [-.97,.97]){box([0,.66,z],[2.48,.14,.12],braceRail,layers.bracing);box([0,2.27,z],[2.48,.15,.12],braceRail,layers.bracing);for(const x of [-1.27,1.27])box([x,1.47,z],[.13,1.74,.13],bracePost,layers.bracing);}
  variant('C06','bracing',(g,d)=>{
    if(!d){box([0,2.26,0],[2.55,.15,.16],braceRail,g);return;}
    box([-.83,2.28,0],[.95,.15,.16],braceRail,g).rotation.z=.06;
    box([.49,2.19,0],[1.57,.15,.16],braceRail,g).rotation.z=-.12;
    // Long fibres on both faces of the break, uneven as in timber that failed in bending.
    fractureEnd([-.357,2.308,0],0,1,[.135,.145],.125,mobile?30:54,g,1447);
    fractureEnd([-.289,2.284,0],0,-1,[.135,.145],.105,mobile?30:54,g,1451);
  });

  // Cut foam: metric cell scale, crisp edges and permanent set where the equipment frame bears on it.
  const foam = pbrMaterial(createFoamPBRSet({ mobile }), 0, .5, 1);
  foam.vertexColors = true; foam.side = THREE.DoubleSide;
  const foamTile = .17, foamTone = k => [k*1.01,k*.99,k*.985];
  function foamBlock([x,y,z],[w,h,d],parent,contacts) {
    const geometry = new THREE.BoxGeometry(w,h,d,2,Math.max(2,Math.round(h/(mobile ? .08 : .045))),3);
    const { position, normal, uv } = geometry.attributes, colors = new Float32Array(position.count*3), inward = x > 0 ? -1 : 1;
    for (let i = 0; i < position.count; i++) {
      const px = position.getX(i), py = position.getY(i), pz = position.getZ(i);
      const press = contacts.reduce((most,[at,reach]) => Math.max(most,Math.exp(-(((y+py-at)/reach)**2))),0);
      const side = press*clamp(.5+inward*px/w,0,1);
      if (Math.abs(normal.getX(i)) > .5) uv.setXY(i,(z+pz)/foamTile,(y+py)/foamTile);
      else if (Math.abs(normal.getY(i)) > .5) uv.setXY(i,(x+px)/foamTile,(z+pz)/foamTile);
      else uv.setXY(i,(x+px)/foamTile,(y+py)/foamTile);
      // The bearing face sinks in and the flanks bulge slightly.
      position.setXYZ(i,px-inward*side*.014,py,pz*(1+side*.045));
      colors.set(foamTone(1-.30*side),i*3);
    }
    geometry.setAttribute('color',new THREE.BufferAttribute(colors,3));
    geometry.computeVertexNormals();
    return mesh(geometry,foam,[x,y,z],parent);
  }
  for(const x of [-1.14,1.14])for(const z of [-.70,.70]){
    foamBlock([x,1.35,z],[.15,1.48,.19],layers.cushioning,[[.62,.05],[1.32,.05],[2.06,.045]]);
    foamBlock([x,2.15,z],[.23,.17,.25],layers.cushioning,[[2.075,.035]]);
  }

  // Punctures share one outline. Irregular edges only move away from the centre, so the recorded
  // opening is never narrowed.
  function piercing(cz,cy,hw,hh,rag) {
    const near = (a,b) => Math.abs(a-b) < 1e-6;
    const fray = v => rag*(.5+.5*Math.sin(v*97+1.1))*(.6+.4*Math.sin(v*211));
    return {
      inside:(z,y) => Math.abs(z-cz) < hw-1e-6 && Math.abs(y-cy) < hh-1e-6,
      edge(z,y) {
        const onZ = near(Math.abs(z-cz),hw) && Math.abs(y-cy) < hh+1e-6, onY = near(Math.abs(y-cy),hh) && Math.abs(z-cz) < hw+1e-6;
        return [onZ ? z+Math.sign(z-cz)*fray(y) : z,onY ? y+Math.sign(y-cy)*fray(z+7) : y];
      },
      distance:(z,y) => Math.hypot(Math.max(0,Math.abs(z-cz)-hw),Math.max(0,Math.abs(y-cy)-hh)),
      // Runs once around a rectangle about the same centre, one unit per side.
      around(s,halfZ=hw,halfY=hh) {
        const base = Math.floor(s), t = s-base, corners = [[-1,-1],[1,-1],[1,1],[-1,1]];
        const a = corners[(base%4+4)%4], b = corners[((base+1)%4+4)%4];
        return [cz+halfZ*mix(a[0],b[0],t),cy+halfY*mix(a[1],b[1],t)];
      }
    };
  }
  // Draped geometry that never changes again can be merged with its layer.
  function still(sheet) { delete sheet.userData.redrape; return sheet; }
  const foamCrumb = new THREE.MeshStandardMaterial({ color:'#c9a9af', roughness:1, side:THREE.DoubleSide });
  variant('C08','cushioning',(g,d)=>{
    if(!d){foamBlock([-1.20,1.12,.34],[.19,.51,.53],g,[[1.32,.05]]);return;}
    const hole = piercing(.34,1.12,.15,.085,.012), step = mobile ? .05 : .032;
    const zs = gridLines(.075,.605,step,[.19,.49]), ys = gridLines(.865,1.375,step,[1.035,1.205]);
    const crush = (z,y) => Math.exp(-((hole.distance(z,y)/.10)**2));
    const outerX = (z,y) => -1.295+crush(z,y)*(.078+.005*Math.sin(z*41+y*23));
    const innerX = (z,y) => -1.105-crush(z,y)*(.034+.004*Math.sin(z*37-y*29));
    const shade = (z,y) => foamTone(1-.36*crush(z,y)+.03*Math.sin(z*31+y*19)*crush(z,y));
    const face = (depth,flip) => (a,b,out,exact) => {
      let z = flip ? a : b, y = flip ? b : a;
      if (exact) [z,y] = hole.edge(z,y);
      out.set(depth(z,y),y,z);
    };
    still(drape(g,foam,ys,zs,face(outerX,false),{ tone:(y,z)=>shade(z,y), uv:(y,z)=>[z/foamTile,y/foamTile], skip:(y,z)=>hole.inside(z,y) }));
    still(drape(g,foam,zs,ys,face(innerX,true),{ tone:shade, uv:(z,y)=>[z/foamTile,y/foamTile], skip:hole.inside }));
    // Torn throat between both faces, then the four cut edges of the pad.
    const holeZ = zs.filter(z => z > .19-1e-6 && z < .49+1e-6), holeY = ys.filter(y => y > 1.035-1e-6 && y < 1.205+1e-6);
    const throat = [...holeZ.map(z => (z-.19)/.30),...holeY.map(y => 1+(y-1.035)/.17),
      ...[...holeZ].reverse().map(z => 2+(.49-z)/.30),...[...holeY].reverse().map(y => 3+(1.205-y)/.17)]
      .filter((s,i,all) => !i || s-all[i-1] > 1e-6);
    still(drape(g,foam,throat,[0,.34,.67,1],(s,b,out,exact) => {
      let [z,y] = hole.around(s);
      if (exact) [z,y] = hole.edge(z,y);
      const tear = Math.sin(b*Math.PI)*.005*(1+Math.sin(s*23));
      out.set(mix(outerX(z,y),innerX(z,y),b),y+Math.sign(y-1.12)*tear,z+Math.sign(z-.34)*tear);
    },{ tone:()=>foamTone(.62), uv:(s,b)=>[s*1.4,b*.45] }));
    still(drape(g,foam,spaced(0,4,mobile ? 16 : 32),[0,1],(s,b,out) => {
      const [z,y] = hole.around(s,.265,.255);
      out.set(mix(outerX(z,y),innerX(z,y),b),y,z);
    },{ tone:()=>foamTone(.97), uv:(s,b)=>[s*3.1,b*1.1] }));
    // Torn cells hang from the inner rim and point along the path of the tine.
    const tags = shardSet(), random = seededRandom(1453);
    for (let i = 0; i < 26; i++) {
      const [z,y] = hole.around((i+random()*.8)/26*4), length = .014+random()*.030;
      tags.add([-1.150,y,z],[length,(1.12-y)*random()*.22,(.34-z)*random()*.16],.012+random()*.022,.006+random()*.007);
    }
    tags.build(foamCrumb,g);
  });
  // Barrier surfaces leave the actual fork puncture free of geometry.
  function bagSides(layer,material,x,z,y0,y1,omitLeft=false){const height=y1-y0;box([x,(y0+y1)/2,0],[.012,height,z*2],material,layer);if(!omitLeft)box([-x,(y0+y1)/2,0],[.012,height,z*2],material,layer);box([0,(y0+y1)/2,z],[x*2,height,.012],material,layer);box([0,(y0+y1)/2,-z],[x*2,height,.012],material,layer);noisyBox([0,y1,0],[x*2,.018,z*2],material,layer,.022);}
  const vacuumFoil = pbrMaterial(createVacuumFoilPBRSet({ mobile }), .90, 1.25, 1, true, FoilMaterial);
  vacuumFoil.side = THREE.DoubleSide;
  const heatSealFoil = pbrMaterial(createHeatSealPBRSet({ mobile }), .88, 1.2, .9);
  heatSealFoil.side = THREE.DoubleSide;
  // Foil walls carry enough vertices to buckle gently at rest and to crackle when the layers move.
  const foilCell = mobile ? .24 : .13;
  function foilPanel(pos,size) {
    const geometry = new THREE.BoxGeometry(...size,...size.map(value => Math.max(1,Math.round(value/foilCell))));
    const alongX = size[0] > size[2], a = geometry.attributes.position, half = (alongX ? size[0] : size[2])/2;
    for (let i = 0; i < a.count; i++) {
      const u = alongX ? a.getX(i) : a.getZ(i), y = a.getY(i);
      const hold = clamp(Math.min(half-Math.abs(u),size[1]/2-Math.abs(y))*9,0,1);
      const buckle = hold*.003*(Math.sin(u*13+y*7)+.6*Math.sin(u*29-y*17));
      if (alongX) a.setZ(i,a.getZ(i)+buckle); else a.setX(i,a.getX(i)+buckle);
    }
    geometry.computeVertexNormals();
    return mesh(geometry,vacuumFoil,pos,layers.foil);
  }
  foilPanel([1.075,1.375,0],[.012,1.75,1.74]);
  for(const z of [-.87,.87])foilPanel([0,1.375,z],[2.15,1.75,.012]);
  noisyBox([0,2.25,0],[2.15,.018,1.74],vacuumFoil,layers.foil,.022);
  variant('D02','foil',(g,d)=>{
    const hole = piercing(.34,1.12,.13,.07,.007), step = mobile ? .13 : .075;
    const near = (from,to,count) => d ? spaced(from,to,count) : [];
    const zs = gridLines(-.83,.83,step,d ? [.21,.47] : [],near(.13,.55,mobile ? 8 : 14));
    const ys = gridLines(.50,2.25,step,d ? [1.05,1.19] : [],near(.98,1.26,mobile ? 6 : 10));
    const wallX = (z,y) => {
      const hold = clamp(Math.min(.83-Math.abs(z),y-.50,2.25-y)*9,0,1);
      const rest = -1.075+hold*.0035*(Math.sin(z*13+y*7)+.6*Math.sin(z*29-y*17));
      if (!d) return rest;
      // The rim is drawn inward and short creases radiate from the existing hole.
      const away = hole.distance(z,y), angle = Math.atan2(y-1.12,z-.34);
      return rest+.028*Math.exp(-away/.040)+.0075*Math.exp(-away/.10)*Math.sin(angle*11+away*36);
    };
    const wall = still(drape(g,vacuumFoil,ys,zs,(y,z,out,exact) => {
      if (exact && d) [z,y] = hole.edge(z,y);
      out.set(wallX(z,y),y,z);
    },{ uv:(y,z)=>[(z+.83)/1.66,(y-.50)/1.75], skip:d ? (y,z)=>hole.inside(z,y) : undefined }));
    wall.userData.damageEnvelope = d;
    if (!d) return;
    // Folded lips follow the puncture inward and leave the opening itself clear.
    const lips = shardSet(), random = seededRandom(1459);
    for (let i = 0; i < 18; i++) {
      const [z,y] = hole.around((i+.2+random()*.6)/18*4), length = .010+random()*.012;
      lips.add([-1.049,y,z],[length,(1.12-y)*random()*.14,(.34-z)*random()*.08],.022+random()*.022,.0012,random()*.8);
    }
    lips.build(vacuumFoil,g);
  });
  // Seal texture runs along the seam in world units, so every section shows the same crimp pitch.
  function sealStrip(pos,size,along,parent) {
    const geometry = new THREE.BoxGeometry(...size), { position, uv } = geometry.attributes, p = new THREE.Vector3();
    for (let i = 0; i < position.count; i++) {
      p.fromBufferAttribute(position,i);
      const u = p.getComponent(along);
      uv.setXY(i,(pos[along]+u)/.16,(p.x+p.y+p.z-u)/.16+.5);
    }
    return mesh(geometry,heatSealFoil,pos,parent);
  }
  // Crimp impressions follow each intact section of the heat seal.
  const foilCrimps = Array.from({ length:18 }, (_,i) => ({
    x:-1.04+i*.122+(rand()-.5)*.016, width:.011+rand()*.006
  }));
  for(const x of [-1.08,1.08]){
    for(const z of [-.84,.87])sealStrip([x,1.36,z],[.03,1.76,.025],1,layers.foil);
  }
  function crimpedSeal(x,y,width,parent) {
    sealStrip([x,y-.001,.80],[width,.050,.045],0,parent);
    for(const crimp of foilCrimps){
      if(Math.abs(crimp.x-x)+crimp.width/2<width/2){
        sealStrip([crimp.x,y+.024,.807],[crimp.width,.004,.029],0,parent);
      }
    }
    // The trimmed laminate edge stands above the crimp and waves slightly.
    still(drape(parent,heatSealFoil,spaced(x-width/2,x+width/2,Math.max(4,Math.round(width/(mobile ? .08 : .04)))),[0,1],(a,b,out) => {
      out.set(a,y+.018+b*.021,.8235+b*(.0035*Math.sin(a*37)+.002*Math.sin(a*83+1)));
    },{ uv:(a,b)=>[a/.16,b*.15] }));
  }
  const sealGap = new THREE.MeshStandardMaterial({ color:'#161b20', roughness:.9 });
  variant('D04','foil',(g,d)=>{
    if(!d)crimpedSeal(0,2.27,2.17,g);
    else{
      crimpedSeal(-.3,2.27,1.56,g);
      crimpedSeal(.98,2.29,.26,g);
      // Two separated lips over the existing open length, pinned where the seal still holds.
      box([.665,2.262,.788],[.35,.006,.030],sealGap,g);
      for(const way of [1,-1])still(drape(g,vacuumFoil,spaced(.48,.85,mobile ? 8 : 14),spaced(0,1,mobile ? 4 : 7),(x,b,out) => {
        const open = Math.sin(clamp((x-.48)/.37,0,1)*Math.PI), run = Math.abs(b);
        out.set(x,2.268+way*open*(.008+.036*run**1.5)+.004*Math.sin(x*61+b*5)*run*open,.775+b*(.085-.014*open));
      },{ uv:(x,b)=>[(x+1.08)/2.16,.5+way*b*.08] }));
    }
  });
  // One film wraps the block as a continuous helix. Texture U follows the wrapped perimeter, so
  // band overlaps and tension creases run around the corners without a break.
  const filmMaps = createStretchFilmSet({ mobile });
  for (const map of Object.values(filmMaps)) map.anisotropy = Math.min(mobile ? 2 : 8,renderer.capabilities.getMaxAnisotropy());
  const stretchFilm = new FilmMaterial({
    ...filmMaps, color:'#e3eff3', transparent:true, depthWrite:false, side:THREE.DoubleSide,
    roughness:.21, metalness:0, ior:1.5, specularIntensity:1, envMapIntensity:1.2,
    normalScale:new THREE.Vector2(1.15,1.15), clearcoat:.6, clearcoatRoughness:.07,
    clearcoatNormalMap:filmMaps.normalMap, clearcoatNormalScale:new THREE.Vector2(.45,.45)
  });
  stretchFilm.forceSinglePass = true;
  const whitenedFilm = new FilmMaterial({
    color:'#f1f7f8', transparent:true, opacity:.40, depthWrite:false, side:THREE.DoubleSide,
    roughness:.30, clearcoat:.5, clearcoatRoughness:.14, envMapIntensity:1.1
  });
  whitenedFilm.forceSinglePass = true;
  const filmPath = roundedRectPath(1.125,.91,.05), filmTile = filmPath.length/2;
  const filmBase = .49, filmTop = 2.31, filmEdge = .03, filmSide = filmPath.sides[3];
  const filmV = y => (y-filmBase)/(filmTop-filmBase);
  function filmGeometry(positions,normals,uvs,index) {
    const geometry = new THREE.BufferGeometry();
    for (const [name,data,size] of [['position',positions,3],['normal',normals,3],['uv',uvs,2]]) {
      geometry.setAttribute(name,new THREE.Float32BufferAttribute(data,size));
    }
    geometry.setIndex(index);
    return geometry;
  }
  // Clear film would otherwise throw a solid shadow over the layers behind it.
  function addFilm(geometry,material,parent) {
    const sheet = mesh(geometry,material,[0,0,0],parent);
    sheet.castShadow = false;
    return sheet;
  }
  function filmBand(stations,rows) {
    const positions = [], normals = [], uvs = [], index = [];
    rows.forEach(([y,turn],j) => stations.forEach((s,i) => {
      const p = filmPath.at(s), inset = filmEdge*(1-Math.cos(turn)), k = positions.length/3;
      positions.push(p.x-p.nx*inset,y,p.z-p.nz*inset);
      normals.push(p.nx*Math.cos(turn),Math.sin(turn),p.nz*Math.cos(turn));
      uvs.push(s/filmTile,filmV(y));
      if (i < stations.length-1 && j < rows.length-1) {
        index.push(k,k+1,k+stations.length,k+1,k+stations.length+1,k+stations.length);
      }
    }));
    return filmGeometry(positions,normals,uvs,index);
  }
  const filmStations = filmPath.stations(4,mobile ? 3 : 5), leftEnd = filmSide.start+filmSide.length;
  // Extra rows let the wall ripple while it is stretched and released.
  const wallRows = spaced(filmBase,filmTop-filmEdge,mobile ? 10 : 20).map(y => [y,0]);
  const edgeRows = [0,.25,.5,.75,1].map(part => {
    const turn = part*Math.PI/2;
    return [filmTop-filmEdge+filmEdge*Math.sin(turn),turn];
  });
  addFilm(filmBand(filmStations.filter(s => s < filmSide.start+1e-6),wallRows),stretchFilm,layers.outerPE);
  addFilm(filmBand(filmStations.filter(s => s > leftEnd-1e-6),wallRows),stretchFilm,layers.outerPE);
  addFilm(filmBand(filmStations,edgeRows),stretchFilm,layers.outerPE);
  const filmRoof = new THREE.PlaneGeometry(2*(1.125-filmEdge),2*(.91-filmEdge),20,18).rotateX(-Math.PI/2);
  for (let i = 0, a = filmRoof.attributes.position; i < a.count; i++) {
    const x = a.getX(i), z = a.getZ(i), hold = Math.min(1,(1.095-Math.abs(x))*8,(.88-Math.abs(z))*10);
    // The film rides over the heat seal and stays slightly slack elsewhere.
    a.setY(i,filmTop+hold*(.004*Math.sin(x*9+z*5)+.012*Math.exp(-(((z-.80)/.05)**2))));
    filmRoof.attributes.uv.setXY(i,.27+x/filmTile,.5+z/(filmTop-filmBase));
  }
  filmRoof.computeVertexNormals();
  addFilm(filmRoof,stretchFilm,layers.outerPE);
  variant('D01','outerPE',(g,d) => {
    const x = -1.125, half = filmSide.length/2, top = filmTop-filmEdge;
    const wall = new THREE.Shape().moveTo(-half,filmBase).lineTo(half,filmBase).lineTo(half,top).lineTo(-half,top).closePath();
    const outline = [], random = seededRandom(2203);
    if (d) {
      // Ragged rim on the original .29 by .18 opening. Splits run with the wrapping direction.
      const cx = .34, cy = 1.12, hw = .145, hh = .09;
      const edge = (x0,y0,x1,y1,nx,ny,count) => {
        for (let i = 0; i < count; i++) {
          const split = ny === 0 && i%3 === 1 ? .012+random()*.018 : 0;
          const out = i === 0 ? .002 : (random()-.5)*.018+split;
          outline.push({ z:mix(x0,x1,i/count)+nx*out, y:mix(y0,y1,i/count)+ny*out, nx, ny });
        }
      };
      edge(cx-hw,cy-hh,cx+hw,cy-hh,0,-1,14); edge(cx+hw,cy-hh,cx+hw,cy+hh,1,0,10);
      edge(cx+hw,cy+hh,cx-hw,cy+hh,0,1,14); edge(cx-hw,cy+hh,cx-hw,cy-hh,-1,0,10);
      const hole = new THREE.Path();
      outline.forEach((p,i) => i ? hole.lineTo(p.z,p.y) : hole.moveTo(p.z,p.y));
      hole.closePath();
      wall.holes.push(hole);
    }
    const sheet = new THREE.ShapeGeometry(wall);
    for (let i = 0, a = sheet.attributes.position; i < a.count; i++) {
      const z = a.getX(i), y = a.getY(i);
      a.setXYZ(i,x,y,z);
      sheet.attributes.normal.setXYZ(i,-1,0,0);
      sheet.attributes.uv.setXY(i,(filmSide.start+z+half)/filmTile,filmV(y));
    }
    addFilm(sheet,stretchFilm,g).userData.damageEnvelope = d;
    if (!d) return;
    // Film turns white where it was overstretched along the rim.
    const rim = { p:[], n:[], uv:[], index:[] };
    outline.forEach((p,i) => {
      const width = .007+random()*.016, k = i*2, next = (i+1)%outline.length*2;
      rim.p.push(x-.0012,p.y,p.z,x-.0012,p.y+p.ny*width,p.z+p.nx*width);
      rim.n.push(-1,0,0,-1,0,0); rim.uv.push(0,0,1,1);
      rim.index.push(k,k+1,next,k+1,next+1,next);
    });
    addFilm(filmGeometry(rim.p,rim.n,rim.uv,rim.index),whitenedFilm,g);
    // Short tatters bend inward, following the path of the tine.
    const tatters = [];
    for (let i = 1; i < outline.length; i += 4) {
      const a = outline[i], b = outline[(i+1)%outline.length], reach = .026+random()*.040, sway = (random()-.5)*.022;
      const midZ = (a.z+b.z)/2-a.nx*reach*.55+sway*.4, midY = (a.y+b.y)/2-a.ny*reach*.55, inward = reach*.3;
      const tip = [x+reach*.85,midY-a.ny*reach*.3-.006,midZ-a.nx*reach*.3+sway];
      const m0 = [x+inward,midY-.004,midZ-.005], m1 = [x+inward,midY+.004,midZ+.005];
      tatters.push(x,a.y,a.z,x,b.y,b.z,...m0, x,b.y,b.z,...m1,...m0, ...m0,...m1,...tip);
    }
    const strips = new THREE.BufferGeometry();
    strips.setAttribute('position',new THREE.Float32BufferAttribute(tatters,3));
    strips.setAttribute('uv',new THREE.BufferAttribute(new Float32Array(tatters.length/3*2),2));
    strips.computeVertexNormals();
    addFilm(strips,whitenedFilm,g);
    // The existing flap peels outward from the front edge of the opening and curls at its free end.
    const columns = 12, rows = 10, flap = { p:[], uv:[], index:[] };
    let flapX = x-.002, flapZ = .485;
    for (let i = 0; i <= columns; i++) {
      const run = i/columns, angle = .75+run*run*2.1, height = .088*(1-.28*run);
      if (i) { flapX -= Math.sin(angle)*.13/columns; flapZ -= Math.cos(angle)*.13/columns; }
      for (let j = 0; j <= rows; j++) {
        const v = j/rows*2-1, ragged = i === columns ? (random()-.5)*.018 : 0;
        const y = 1.12+v*height+(Math.abs(v) === 1 ? (random()-.5)*.010 : 0);
        flap.p.push(flapX-.006*Math.sin(v*4+run*5)*run,y,flapZ+ragged);
        flap.uv.push((filmSide.start+flapZ+half)/filmTile,filmV(y));
        const k = i*(rows+1)+j;
        if (i < columns && j < rows) flap.index.push(k,k+1,k+rows+1,k+1,k+rows+2,k+rows+1);
      }
    }
    const curl = filmGeometry(flap.p,new Array(flap.p.length).fill(0),flap.uv,flap.index);
    curl.computeVertexNormals();
    addFilm(curl,whitenedFilm,g);
  });
  const water=new THREE.MeshStandardMaterial({color:'#dcecf6',transparent:true,opacity:.62,metalness:.08,roughness:.09,envMapIntensity:1.15,depthWrite:false});
  variant('D08','foil',(g,d)=>{if(d){ball([.64,1.63,.87],.019,water,g);for(let i=0;i<24;i++)ball([.41+rand()*.48,1.30+rand()*.55,.864],.006+rand()*.012,water,g);}});
  // Desiccant packs hang inside the barrier, never as nested containers.
  const pouchCloth = pbrMaterial(createPouchPBRSet({ mobile }), 0, .6, .9);
  const pouchLint = new THREE.MeshStandardMaterial({ color:'#efebdf', roughness:.95, side:THREE.DoubleSide });
  const granule = new THREE.MeshStandardMaterial({ color:'#d9c795', roughness:.34 });
  // Filled pouch inside a flat sealed border. Slump lets a burst pouch sag toward its lower edge.
  function pouch(pos,[w,h,thick],parent,slump=0) {
    const cells = mobile ? 8 : 14, geometry = new THREE.BoxGeometry(w,h,thick,cells,cells,1), a = geometry.attributes.position;
    const fill = value => 1-Math.min(1,Math.abs(value)/.81)**2.6;
    for (let i = 0; i < a.count; i++) {
      const x = a.getX(i), y = a.getY(i), v = 2*y/h;
      const swell = fill(2*x/w)*fill(v)*(1-slump*v)*(1+.09*Math.sin(x*95+y*60)+.06*Math.sin(y*140-x*50));
      a.setZ(i,Math.sign(a.getZ(i))*(.0016+thick/2*Math.max(0,swell)));
    }
    geometry.computeVertexNormals();
    return mesh(geometry,pouchCloth,pos,parent);
  }
  const pouchPrint = labelTexture('dry','#e9e6da','#3c5666');
  for(const x of [-.8,.8]){
    pouch([x,1.78,-.69],[.13,.21,.045],layers.moisture);
    decal(pouchPrint,[x,1.78,-.660],[.078,.055],layers.moisture,'z',.9);
    path([[x,1.885,-.69],[x,2.04,-.64]],.003,steel,layers.moisture);
  }
  variant('E02','moisture',(g,d)=>{
    if(!d){pouch([-.61,.62,.78],[.22,.13,.035],g);decal(pouchPrint,[-.61,.62,.803],[.145,.075],g,'z',.94);return;}
    pouch([-.61,.62,.78],[.22,.13,.030],g,.45).rotation.z=.22;
    // The existing split keeps its place and length. Loose fibres line both lips.
    box([-.61,.62,.802],[.12,.012,.002],graphite,g);
    const lint = shardSet(), random = seededRandom(1471);
    for(let i=0;i<26;i++){
      const way=i%2?1:-1;
      lint.add([-.668+random()*.116,.62+way*.006,.8005],[(random()-.5)*.016,-way*(.002+random()*.005),.003+random()*.008],.004+random()*.007,.0008);
    }
    lint.build(pouchLint,g);
    const beads=new THREE.InstancedMesh(new THREE.SphereGeometry(.009,7,5),granule,44),m=new THREE.Matrix4();
    for(let i=0;i<44;i++){m.makeTranslation(-.61+(rand()-.5)*.52,.507+rand()*.013,.50+rand()*.26);beads.setMatrixAt(i,m);}
    g.add(beads);
  });
  const hicMaterials=[];
  variant('E04','moisture',(g,d)=>{detail(box([.30,1.48,.755],[.28,.21,.013],painted,g));decal(labelTexture('hic'),[.30,1.48,.764],[.27,.20],g);for(let i=0;i<6;i++){const mat=new THREE.MeshStandardMaterial({color:d&&i<4?'#d897af':'#6589c8',roughness:.9});const spot=cyl([.23+(i%3)*.069,1.49-Math.floor(i/3)*.065,.772],.020,.008,mat,g,'z');if(d)hicMaterials.push(spot);}});
  bagSides(layers.inner,pe,1.022,.737,.51,2.21);
  box([.24,1.81,.846],[.65,.5,.012],esd,layers.inner);
  for(const x of [-.98,.98])box([x,2.10,.1],[.045,.06,.75],rubber,layers.inner);
  variant('F04','inner',(g,d)=>{detail(cyl([.96,1.57,-.25],.042,.16,steel,g,'x'));detail(cyl([1.045,1.57,-.25],.03,.006,rubber,g,'x'));if(!d)cyl([1.05,1.57,-.25],.05,.045,red,g,'x');else cyl([.94,.535,-.32],.05,.045,red,g,'z');});
  variant('F06','inner',(g,d)=>{if(!d)box([-.45,1.88,-.18],[.4,.055,.07],yellow,g);else{box([-.59,1.88,-.18],[.14,.055,.07],yellow,g);const m=box([-.32,1.875,-.18],[.15,.055,.07],yellow,g);m.rotation.z=-.13;}for(const x of [-.64,-.25]){box([x,1.79,-.18],[.035,.2,.07],yellow,g);cyl([x,1.90,-.18],.024,.03,darkSteel,g);}g.traverse(o=>{if(o.isMesh)o.userData.focusDetail=true;});});
  variant('G04','equipment',(g,d)=>{chamferedBox([-.65,.69,.735],[.36,.24,.015],.003,machinedMetal,g);if(d)surfaceMark(createRustSet({mobile}),[-.65,.69,.746],[.35,.23],g,'z',.8);});
  variant('G05','equipment',(g,d)=>{chamferedBox([.76,1.16,.73],[.17,.09,.05],.005,graphiteCoat,g);for(let i=0;i<6;i++)cyl([.70+i*.024,1.16,.76],.006,.035,machinedMetal,g,'z');if(d){const corrosion=new THREE.MeshStandardMaterial({color:'#77a399',roughness:1});const salts=new THREE.MeshStandardMaterial({color:'#c3d0c6',roughness:1});
    // Uneven crusts gather at the terminals. Count and extent match the previous deposit.
    for(let i=0;i<20;i++){const r=.004+rand()*.007,crust=detail(ball([.70+rand()*.13,1.13+rand()*.06,.779],r,i%3?corrosion:salts,g));crust.scale.set(r*(.8+rand()*.7),r*(.6+rand()*.6),r*(.4+rand()*.4));crust.rotation.z=rand()*3;}}});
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
  const namedSides={cratePuncture:'left',crateCrack:'front',crateLid:'top',crateWater:'right',crateMould:'right',crateNails:'front',impactIndicator:'front',tiltIndicator:'front',indicatorResidue:'front'};
  const exteriorChildren=[...layers.crate.children];
  for(const [name,pivot] of Object.entries(pivots)){const g=new THREE.Group();g.name=`cratePanel_${name}`;g.position.fromArray(pivot);g.userData.home=g.position.clone();layers.crate.add(g);cratePanels[name]=g;}
  for(const o of exteriorChildren){let side=namedSides[o.name];if(!side){if(Math.abs(o.position.x)>1.4)side=o.position.x<0?'left':'right';else side=o.position.z<0?'back':'front';}o.position.sub(cratePanels[side].position);cratePanels[side].add(o);}
  function mergeStatic(group){
    const buckets=new Map();
    for(const o of [...group.children]){if(o.isGroup){mergeStatic(o);continue;}if(!o.isMesh||o.isInstancedMesh||o.userData.redrape||Array.isArray(o.material))continue;const key=o.material.uuid+(o.userData.damageEnvelope?'Envelope':'')+(o.userData.focusDetail?'Detail':'');const b=buckets.get(key)||[];b.push(o);buckets.set(key,b);}
    for(const objects of buckets.values()){if(objects.length<2)continue;const arrays={position:[],normal:[],uv:[],color:[]};
      for(const o of objects){o.updateMatrix();let geo=o.geometry.index?o.geometry.toNonIndexed():o.geometry.clone();geo.applyMatrix4(o.matrix);for(const attr of Object.keys(arrays)){const a=geo.getAttribute(attr);if(a)arrays[attr].push(a.array);}geo.dispose();}
      const geometry=new THREE.BufferGeometry();for(const [attr,chunks] of Object.entries(arrays)){if(!chunks.length)continue;const data=new Float32Array(chunks.reduce((n,a)=>n+a.length,0));let offset=0;for(const a of chunks){data.set(a,offset);offset+=a.length;}geometry.setAttribute(attr,new THREE.BufferAttribute(data,attr==='uv'?2:3));}
      geometry.computeBoundingSphere();const combined=new THREE.Mesh(geometry,objects[0].material);combined.userData={...objects[0].userData};combined.castShadow=objects.some(o=>o.castShadow);combined.receiveShadow=!mobile;objects.forEach(o=>group.remove(o));group.add(combined);
    }
  }
  Object.values(layers).forEach(mergeStatic);
  // The bent cloth needs its own depth pass, and its vertices may leave the resting bounds.
  const clothDepth=new ClothDepthMaterial({depthPacking:THREE.RGBADepthPacking});
  layers.tarp.traverse(o=>{if(o.isMesh){o.frustumCulled=false;o.customDepthMaterial=clothDepth;}});
  layers.outerPE.traverse(o=>{if(o.isMesh)o.frustumCulled=false;});

  // Unpacking. Each layer has one pose function of r, where 0 is packed and 1 is out of the scene.
  // The same functions run backwards when a layer returns, and any value can be interrupted.
  const hoist=mobile?5.4:3.9, phase=(r,from,to)=>clamp((r-from)/(to-from),0,1);
  const heave=t=>t*t*t*(t*(t*6-15)+10), pull=t=>t*t*(2-t), wave=t=>Math.sin(clamp(t,0,1)*Math.PI);
  const settle=t=>1-Math.exp(-5*t)*Math.cos(9*t);
  // A released wall accelerates as it tips, then rocks once on the floor.
  const topple=t=>t<.7?(t/.7)**2.4:1-.05*Math.abs(Math.sin((t-.7)/.3*Math.PI*2))*Math.exp(-5*(t-.7)/.3);
  const film={stretch:0,wrinkle:0}, film2={stretch:0,wrinkle:0}, crackle={outerPE:0,cushioning:0,foil:0,response:0};
  function applySheets(){
    filmMotion.filmStretch.value=film.stretch+film2.stretch;
    filmMotion.filmWrinkle.value=film.wrinkle+film2.wrinkle;
    foilMotion.foilCrinkle.value=crackle.outerPE+crackle.cushioning+crackle.foil+crackle.response;
  }
  // Small loose parts are picked up toward the viewer and shrink about their own centre.
  function gather(group,centre,r,rise){
    const size=Math.max(.001,1-smooth(r,.45,1));
    group.scale.setScalar(size);
    group.position.set(centre[0]*(1-size),centre[1]*(1-size)+rise*heave(r),centre[2]*(1-size));
  }
  const walls=['front','right','left','back'];
  const unpack={
    tarp(r){
      const g=layers.tarp;
      if(r<=0){clothMotion.clothLine.value=100;clothMotion.clothWave.value=0;clothMotion.clothFloor.value=-100;g.position.set(0,0,0);return;}
      const slide=phase(r,.42,1);
      clothMotion.clothLine.value=mix(tarpClosed.visible?1.32:-.18,-1.9,heave(phase(r,0,.72)));
      clothMotion.clothWave.value=.045*wave(r);
      g.position.set(0,.24*wave(r*1.9)-2.75*slide*slide,-1.6*heave(slide));
      // The sheet gathers on the floor first and is cleared only at the very end.
      clothMotion.clothFloor.value=mix(0,-.6,phase(r,.9,1))-g.position.y;
    },
    straps(r){
      const g=layers.straps,spring=r>0?settle(phase(r,0,.4)):0;
      g.scale.set(1+.05*spring,1,1+.05*spring);
      g.position.set(0,hoist*pull(phase(r,.18,1)),0);g.rotation.z=.05*wave(r);
    },
    crate(r){
      const lift=heave(phase(r,0,.66)),sway=wave(phase(r,0,.8));
      for(const [name,panel] of Object.entries(cratePanels)){
        panel.position.copy(panel.userData.home);panel.rotation.set(0,0,0);
        if(r<=0)continue;
        if(name==='top'){
          // The front edge breaks free first. The heavy lid then swings level while it rises.
          panel.position.y+=(hoist-.4)*lift+.05*sway;panel.position.z-=lift*.8;
          panel.rotation.x=-.17*sway*(1-.55*lift);panel.rotation.z=.03*sway*Math.sin(r*11);
          continue;
        }
        const i=walls.indexOf(name),turn=Math.PI/2*topple(phase(r,.2+i*.05,.76+i*.045)),sink=phase(r,.92,1);
        const out=panel.userData.home,reach=.32*turn/(Math.PI/2);
        panel.position.x+=Math.sign(out.x)*reach;panel.position.z+=Math.sign(out.z)*reach;
        // Outer battens rest on the floor once the wall lies flat, then the wall is cleared away.
        panel.position.y+=.115*Math.sin(turn)-.6*sink*sink;
        if(name==='front')panel.rotation.x=turn;else if(name==='back')panel.rotation.x=-turn;
        else panel.rotation.z=name==='left'?turn:-turn;
      }
    },
    monitors(r){gather(layers.monitors,[1.12,.65,.75],r,.7);},
    bracing(r){
      const g=layers.bracing;
      g.position.set(r>0?.012*Math.sin(r*46)*(1-r)**3:0,hoist*pull(r),0);g.rotation.z=.022*wave(r);
    },
    cushioning(r){
      // Foam springs outward when the load comes off, then follows the frame upward.
      const g=layers.cushioning,release=r>0?settle(phase(r,0,.5)):0;
      g.scale.set(1+.10*release,1,1+.10*release);g.position.set(0,hoist*pull(phase(r,.3,1)),0);
      crackle.cushioning=.5*wave(r);applySheets();
    },
    outerPE(r){
      const g=layers.outerPE,load=phase(r,0,.3),free=phase(r,.3,1),rise=pull(free);
      film.stretch=r<=0||r>=1?0:r<.3?load*(2-load):Math.exp(-6*free)*Math.cos(15*free);
      film.wrinkle=Math.abs(film.stretch)*.8+.55*wave(r);
      filmMotion.filmPull.value=rise;filmMotion.filmLag.value=hoist*rise*(1-rise)*.85;
      filmMotion.filmFade.value=1-smooth(r,.62,.98);
      g.position.set(0,hoist*rise,0);g.rotation.y=.05*wave(r);
      crackle.outerPE=.45*wave(r);applySheets();
    },
    foil(r){
      const g=layers.foil;
      crackle.foil=r>0&&r<1?1.1*wave(r)*(.75+.25*Math.sin(r*26)):0;applySheets();
      const breath=1+.018*wave(r);
      g.scale.set(breath,1,breath);g.position.set(0,hoist*pull(phase(r,.16,1)),0);g.rotation.z=-.025*wave(r);
    },
    moisture(r){gather(layers.moisture,[0,1.35,.2],r,.55);},
    inner(r){const g=layers.inner;g.position.set(0,hoist*pull(r),0);g.rotation.z=.018*wave(r);}
  };
  // Seconds: [delay, duration]. Outer layers clear the way before the next one starts.
  const unpackOrder=[
    {tarp:[0,1.3],straps:[.45,.7],crate:[.55,1.6]},{monitors:[0,.7]},{bracing:[0,1.05],cushioning:[.22,1.0]},
    {outerPE:[0,1.25],foil:[.4,1.1]},{moisture:[0,.75]},{inner:[0,1]}
  ];
  const setRemoval=(name,r)=>unpack[name]?.(clamp(r,0,1));

  // Short elastic answers when a condition is compared or the tine reaches a layer.
  const responseOf={D01:'film',D02:'foil',D04:'foil',C08:'foam'};
  function setResponse(kind,value){
    film2.stretch=kind==='film'?.42*value:0;film2.wrinkle=kind==='film'?.75*Math.abs(value):0;
    crackle.response=kind==='foil'?.9*value:0;
    if(layers.cushioning.position.y===0)layers.cushioning.scale.x=kind==='foam'?1-.035*value:1;
    applySheets();
  }
  // The load rocks about the far edge of the skid, so the skid never dips below the floor.
  function lean(angle,shove){
    root.rotation.z=-angle;
    root.position.set(Math.sign(angle)*1.3*(1-Math.cos(angle))+shove,1.3*Math.abs(Math.sin(angle)),0);
  }
  // Light debris for the moment of contact only. It leaves nothing behind for the inspection.
  const chipLimit=36,chipSeed=seededRandom(1481),chips=new THREE.InstancedMesh(new THREE.TetrahedronGeometry(1),new THREE.MeshStandardMaterial({color:'#c9a877',roughness:.95}),chipLimit);
  const chipPath=Array.from({length:chipLimit},()=>({x:-.5-chipSeed()*1.5,y:.3+chipSeed()*1.7,z:(chipSeed()-.5)*1.7,size:.006+chipSeed()*.013,spin:4+chipSeed()*14}));
  chips.frustumCulled=false;chips.visible=false;scene.add(chips);
  let chipCount=chipLimit;
  const chipPose=new THREE.Object3D();
  function setChips(seconds,from){
    chips.visible=seconds>0&&seconds<1.25&&chipCount>0;
    if(!chips.visible)return;
    chips.count=chipCount;
    const fade=1-smooth(seconds,.85,1.25);
    chipPath.forEach((chip,i)=>{
      chipPose.position.set(from[0]+chip.x*seconds,Math.max(.0,from[1]+chip.y*seconds-4.9*seconds*seconds),from[2]+chip.z*seconds);
      chipPose.rotation.set(chip.spin*seconds,chip.spin*.6*seconds,0);chipPose.scale.set(chip.size*2.4*fade,chip.size*.6*fade,chip.size*fade);
      chipPose.updateMatrix();chips.setMatrixAt(i,chipPose.matrix);
    });
    chips.instanceMatrix.needsUpdate=true;
  }
  // One entry per script step: rocking angle, slide, sheet that answers and colour of the debris.
  const impacts=[null,
    {angle:.020,shove:.018,chips:'#c9a877',from:[-1.47,1.12,.34]},{angle:.009,shove:.008,kind:'foam',chips:'#cfb0b5',from:[-1.29,1.12,.34]},
    {angle:.004,shove:.004,kind:'film'},{angle:.005,shove:.005,kind:'foil'},{angle:.026,shove:.024,kind:'foil'}];
  function setImpact(step,seconds){
    const hit=impacts[step];
    if(!hit||seconds===null||seconds>1.6){lean(0,0);setResponse(null,0);setChips(0);return;}
    const decay=Math.exp(-3.4*seconds)*(1-smooth(seconds,1.2,1.6));
    lean(hit.angle*1.5*decay*Math.sin(8.5*seconds),hit.shove*decay*Math.sin(5*seconds));
    setResponse(hit.kind,decay*Math.cos(17*seconds));
    if(hit.chips){chips.material.color.set(hit.chips);setChips(seconds,hit.from);}
  }

  // Quality changes shadow resolution, hall trim and debris count. Damage, light and motion are untouched.
  function setQuality({shadowMapSize,detail:trim,particles}){
    if(key.shadow.mapSize.x!==shadowMapSize){
      key.shadow.mapSize.set(shadowMapSize,shadowMapSize);
      key.shadow.map?.dispose();key.shadow.map=null;
    }
    bay.detail.visible=trim;chipCount=Math.min(chipLimit,particles);
  }

  let xray=false,selected=null,focusLayers=[],screenReveal=false;
  // Only a change of transparency needs another shader program. Everything else is a uniform.
  function refreshMaterials(){root.traverse(o=>{if(!o.isMesh)return;let mats=Array.isArray(o.material)?o.material:[o.material];if(!o.userData.originalMaterials)o.userData.originalMaterials=mats.map(m=>m.clone());if(!o.userData.localMaterials){o.material=Array.isArray(o.material)?mats.map(m=>m.clone()):mats[0].clone();o.userData.localMaterials=true;}mats=Array.isArray(o.material)?o.material:[o.material];mats.forEach((m,i)=>{const orig=o.userData.originalMaterials[i],wasTransparent=m.transparent;m.transparent=orig.transparent;m.opacity=orig.opacity;m.depthWrite=orig.depthWrite;if(xray&&(!o.userData.damage||o.userData.damageEnvelope)){m.transparent=true;m.opacity=Math.min(.19,orig.opacity);m.depthWrite=false;}if(o.userData.normalScreen&&!screenReveal){m.transparent=true;m.opacity*=.28;m.depthWrite=false;}if(m.emissive){m.emissive.copy(orig.emissive);m.emissiveIntensity=orig.emissiveIntensity;if(focusLayers.includes(o.userData.layerFocus)){m.emissive.set('#ff8a1f');m.emissiveIntensity=.035;}if(selected&&o.userData.damage===selected){m.emissive.set('#ff8a1f');m.emissiveIntensity=.035;}}if(m.transparent!==wasTransparent)m.needsUpdate=true;});});}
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
  function setDamage(id,state){const v=variants[id];if(!v)return;v.state=state;v.normal.visible=!state;v.damaged.visible=state;if(id==='A04')layers.tarp.traverse(o=>o.userData.redrape?.());if(id==='C05')layers.equipment.position.x=state?.035:0;if(selected===id)select(id);}
  function setXray(value){xray=value;refreshMaterials();}
  function setHumidity(value){hicMaterials.forEach((m,i)=>m.material.color.set('#6589c8').lerp(new THREE.Color('#d897af'),clamp((value-(i+1)*10+7)/14,0,1)));}
  // The tine tip stops just behind the layer named in each step. The last stop touches the dent.
  const tineStops=[-2.55,-2.08,-1.89,-1.845,-1.79,-1.615];
  function setScenario(step){scenarioGroup.visible=step>=0;if(step>=0)tine.position.x=tineStops[step];}
  function updateHighlight(){if(selected&&variants[selected]){const v=variants[selected];selectBox.box.setFromObject(v.state?v.damaged:v.normal);}}
  return {disposeLighting:ibl.dispose,refreshLanguage:()=>localizedTextures.forEach(redraw=>redraw()),root,layers,parts,variants,cratePanels,setTarpPose,setStageFocus,focusDetailBounds,setScreenContext,select,setDamage,setXray,setHumidity,setScenario,scenarioGroup,tine,tineStops,updateHighlight,unpackOrder,setRemoval,responseOf,setResponse,setImpact,setQuality};
}
