// Rekonstruksi visual dari DESIGN 3D PLTS.pdf, halaman 1–5.
// PDF tidak mencantumkan ukuran. Satuan dan detail mikro bersifat ilustratif, bukan CAD fabrikasi.
// +y ke atas; panel PV menghadap +z, lima lampu menghadap -z. HMI berada pada dinding -z.
// THREE diterima dari viewer agar tidak memuat WebGL saat SSR.

// Kelima gambar PDF menjadi acuan satu rakitan. Kamera tidak mengubah isi model.
export const PV_CAMERA = { position: [-4.0, 3.0, -5.1], target: [0, 1.30, 0], fit: true };
export const PV_REFERENCE_PAGES = [
  { page: 1, label: 'Tampilan luar' },
  { page: 2, label: 'Potongan 1 · mekanisme kemiringan' },
  { page: 3, label: 'Potongan 2 · panel PV' },
  { page: 4, label: 'Potongan 3 · lima lampu' },
  { page: 5, label: 'Potongan 4 · tata letak dari atas' },
];
const clamp = (value, min, max) => Math.min(max, Math.max(min, Number(value) || 0));
const isOn = value => value === true || value === 1 || value === '1';
export function visibleInModel(object) {
  for (let node = object; node; node = node.parent) if (!node.visible) return false;
  return true;
}

export function createPvModel(THREE, { reducedMotion = false } = {}) {
  const root = new THREE.Group();
  root.name = 'PV simulator · detail PDF';
  const parts = new Map(), pickables = [], allMaterials = new Set(), allGeometries = new Set();
  const material = (color, metalness = .1, roughness = .55, extra = {}) => {
    const m = new THREE.MeshStandardMaterial({ color, metalness, roughness, ...extra });
    allMaterials.add(m); return m;
  };
  const M = {
    blue: material('#165fe7', .32, .36), blueEdge: material('#1647b0', .35, .4),
    yellow: material('#e5d124', .18, .4), steel: material('#b6c1cb', .72, .28),
    zinc: material('#d2d8db', .55, .4), dark: material('#182630', .25, .6),
    rubber: material('#303841', .02, .85), white: material('#edf0f0', .18, .48),
    backing: material('#a2b3c6', .35, .5), cell: material('#ffffff', .48, .29),
    trace: material('#8eafc3', .7, .33),
    glass: material('#91b6c2', .05, .15, { transparent: true, opacity: .10, depthWrite: false }),
    screen: material('#132c38', .15, .3), screenLine: material('#70cfc3', .1, .5, { emissive: '#268f81', emissiveIntensity: .3 }),
  };
  const groups = {};
  for (const name of ['frame', 'roof', 'front', 'back', 'left', 'right', 'lamps', 'support', 'panel', 'actuator', 'control']) {
    groups[name] = new THREE.Group(); groups[name].name = name; root.add(groups[name]);
  }
  const add = (mesh, parent, name, noBounds = false) => {
    parent.add(mesh); mesh.castShadow = true; mesh.receiveShadow = true;
    allGeometries.add(mesh.geometry);
    for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) allMaterials.add(m);
    if (name) {
      mesh.userData.partName = name; mesh.userData.noBounds = noBounds;
      if (!parts.has(name)) parts.set(name, []);
      parts.get(name).push(mesh); pickables.push(mesh);
    }
    return mesh;
  };
  const mesh = (geometry, m, parent, name) => add(new THREE.Mesh(geometry, m), parent, name);
  const box = (w, h, d, x, y, z, m, parent = groups.frame, name = 'Rangka') => {
    const o = mesh(new THREE.BoxGeometry(w, h, d), m, parent, name); o.position.set(x, y, z); return o;
  };
  const cylinder = (r, length, position, m, parent, name, axis = 'y') => {
    const o = mesh(new THREE.CylinderGeometry(r, r, length, 20), m, parent, name);
    o.position.set(...position);
    if (axis === 'x') o.rotation.z = Math.PI / 2;
    if (axis === 'z') o.rotation.x = Math.PI / 2;
    return o;
  };
  const rod = (a, b, r, m, parent, name) => {
    const start = new THREE.Vector3(...a), end = new THREE.Vector3(...b), dir = end.clone().sub(start);
    const o = cylinder(r, dir.length(), start.clone().add(end).multiplyScalar(.5).toArray(), m, parent, name);
    o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()); return o;
  };
  const bolt = (x, y, z, parent, axis = 'z', name = 'Rangka') => {
    const o = mesh(new THREE.CylinderGeometry(.012, .012, .009, 6), M.steel, parent, name);
    o.position.set(x, y, z);
    if (axis === 'x') o.rotation.z = Math.PI / 2;
    if (axis === 'z') o.rotation.x = Math.PI / 2;
    return o;
  };

  // Rangka tertutup dan empat caster: bracket, fork, ban, serta porosnya.
  const halfW = .67, halfD = .89, baseY = .22, topY = 2.43;
  for (const x of [-halfW, halfW]) for (const z of [-halfD, halfD]) {
    box(.055, topY - baseY, .055, x, (topY + baseY) / 2, z, M.blueEdge);
    box(.14, .025, .14, x, .205, z, M.zinc, groups.frame, 'Roda');
    cylinder(.035, .045, [x, .17, z], M.steel, groups.frame, 'Roda');
    for (const offset of [-.038, .038]) box(.018, .075, .095, x + offset, .115, z, M.zinc, groups.frame, 'Roda');
    cylinder(.075, .065, [x, .08, z + .012], M.rubber, groups.frame, 'Roda', 'x');
    cylinder(.031, .078, [x, .08, z + .012], M.steel, groups.frame, 'Roda', 'x');
    box(.035, .014, .085, x, .13, z + .065, M.dark, groups.frame, 'Roda');
    for (const y of [.29, 2.36]) bolt(x, y, z + .032, groups.frame);
  }
  for (const y of [baseY, topY]) {
    for (const z of [-halfD, halfD]) box(1.41, .065, .065, 0, y, z, M.blueEdge);
    for (const x of [-halfW, halfW]) box(.065, .065, 1.84, x, y, 0, M.blueEdge);
  }
  box(1.33, .04, 1.78, 0, .255, 0, M.blue, groups.frame, 'Rak dasar');
  box(1.43, .075, 1.88, 0, .215, 0, M.blueEdge, groups.frame, 'Rangka bawah');

  // Atap: bidang atas rata dengan empat sisi miring, bukan balok datar.
  const lower = [[-.73,2.46,-.95],[.73,2.46,-.95],[.73,2.46,.95],[-.73,2.46,.95]];
  const upper = [[-.58,2.65,-.77],[.58,2.65,-.77],[.58,2.65,.77],[-.58,2.65,.77]];
  const roofPositions = [];
  const quad = (a,b,c,d) => roofPositions.push(...a,...b,...c,...a,...c,...d);
  quad(upper[0],upper[3],upper[2],upper[1]);
  for (let i=0;i<4;i++) { const j=(i+1)%4; quad(lower[j],lower[i],upper[i],upper[j]); }
  const roofGeometry = new THREE.BufferGeometry();
  roofGeometry.setAttribute('position', new THREE.Float32BufferAttribute(roofPositions,3));
  roofGeometry.computeVertexNormals();
  mesh(roofGeometry, M.blue, groups.roof, 'Atap kabinet');
  box(1.46,.045,1.9,0,2.445,0,M.blueEdge,groups.roof,'Atap kabinet');

  // Dua daun biru pada muka kontrol dan dinding biru di belakang.
  for (const x of [-.328,.328]) {
    box(.646,2.13,.03,x,1.33,-.887,M.blue,groups.front,'Kabinet PV');
    rod([x + (x<0?.17:-.17),.95,-.918],[x + (x<0?.17:-.17),1.13,-.918],.014,M.dark,groups.front,'Pegangan pintu');
  }
  box(1.29,2.13,.035,0,1.33,.887,M.blue,groups.back,'Dinding belakang');

  // Pintu samping kuning berpasangan. Pivot berada pada engsel di tepi depan/belakang.
  const doors = [];
  for (const side of [-1,1]) for (const edge of [-1,1]) {
    const door = new THREE.Group(); door.position.set(side*.676,1.33,edge*.866);
    (side<0?groups.left:groups.right).add(door);
    const sign = -edge;
    box(.026,2.10,.848,0,0,sign*.424,M.yellow,door,'Pintu samping');
    for (const y of [-.85,.85]) {
      cylinder(.015,.12,[side*.024,y,0],M.steel,door,'Engsel pintu');
      box(.018,.105,.05,side*.018,y,sign*.03,M.zinc,door,'Engsel pintu');
    }
    const handleZ = sign*.76;
    for (const y of [-.18,.00]) rod([0,y,handleZ],[side*.07,y,handleZ],.009,M.steel,door,'Pegangan pintu');
    rod([side*.07,-.18,handleZ],[side*.07,0,handleZ],.012,M.steel,door,'Pegangan pintu');
    cylinder(.019,.015,[side*.022,.07,handleZ],M.steel,door,'Kunci pintu','x');
    doors.push({group:door,direction:side*sign});
  }

  // HMI pada muka biru, dengan tombol indikator merah/kuning/hijau dan dua kunci.
  const control = groups.control;
  control.scale.x = -1; // Dilihat dari muka -z: kotak di kiri, engsel di kanan, mengikuti PDF.
  box(.47,.77,.22,-.27,1.78,-1.005,M.white,control,'Kontrol PV');
  box(.443,.736,.012,-.27,1.78,-1.123,M.zinc,control,'Kontrol PV');
  box(.324,.235,.026,-.27,1.73,-1.142,M.dark,control,'Layar HMI');
  box(.273,.181,.007,-.27,1.733,-1.159,M.screen,control,'Layar HMI');
  // Garis antarmuka HMI berupa dekorasi tanpa nilai pengukuran rekaan.
  box(.22,.009,.002,-.27,1.79,-1.164,M.screenLine,control,'Layar HMI');
  for(let i=0;i<3;i++) box(.10+i*.035,.007,.002,-.31+i*.015,1.75-i*.026,-1.164,M.screenLine,control,'Layar HMI');
  const indicatorMaterials = {
    heater: material('#9d302a',.2,.4,{emissive:'#f7592b',emissiveIntensity:0}),
    lamp: material('#c6ae20',.2,.4,{emissive:'#f2cb48',emissiveIntensity:0}),
    fan: material('#20593c',.2,.4,{emissive:'#49dd88',emissiveIntensity:0}),
  };
  ['heater','lamp','fan'].forEach((key,i) => {
    const name = key==='heater'?'Status pemanas':key==='fan'?'Status kipas':'Status lampu';
    cylinder(.022,.009,[-.36+i*.085,2.025,-1.142],M.dark,control,name,'z');
    cylinder(.016,.012,[-.36+i*.085,2.025,-1.152],indicatorMaterials[key],control,name,'z');
  });
  for(const y of [1.48,2.06]) {
    cylinder(.023,.013,[-.458,y,-1.139],M.steel,control,'Kunci kotak kontrol','z');
    box(.004,.025,.003,-.458,y,-1.148,M.dark,control,'Kunci kotak kontrol');
  }
  for(const y of [1.49,2.05]) cylinder(.012,.065,[-.038,y,-1.12],M.steel,control,'Engsel kotak kontrol');
  for(const x of [-.35,-.19]) cylinder(.019,.033,[x,1.38,-1.02],M.dark,control,'Gland kabel');

  // Dudukan berwarna putih, bearing, dan poros panel di dalam kabinet.
  const support = groups.support;
  support.position.z = -.05;
  for(const x of [-.515,.515]) {
    box(.05,1.09,.05,x,.80,-.05,M.white,support,'Dudukan panel');
    box(.19,.035,.30,x,.29,-.05,M.white,support,'Dudukan panel');
    box(.10,.13,.10,x,1.31,-.05,M.zinc,support,'Poros panel');
    cylinder(.042,.12,[x,1.31,-.05],M.steel,support,'Poros panel','x');
    for(const z of [-.16,.06]) bolt(x,.313,z,support,'y','Dudukan panel');
    rod([x,.34,-.18],[x,.67,-.05],.012,M.zinc,support,'Dudukan panel');
  }
  cylinder(.023,1.15,[0,1.31,-.05],M.steel,support,'Poros panel','x');

  // Panel: bingkai aluminium, backsheet, 60 sel bersudut terpotong, busbar, dan junction box.
  const panel = groups.panel;
  // Sisakan jarak terhadap kaca rumah lampu saat panel mendatar (sudut 0°).
  panel.position.set(0,1.31,-.10);
  box(.89,1.48,.028,0,0,0,M.white,panel,'Panel surya');
  for(const x of [-.453,.453]) box(.027,1.52,.055,x,0,.008,M.steel,panel,'Bingkai panel');
  for(const y of [-.746,.746]) box(.93,.027,.055,0,y,.008,M.steel,panel,'Bingkai panel');
  box(.854,1.436,.006,0,0,.019,M.dark,panel,'Panel surya');
  const cellShape = new THREE.Shape();
  const cw=.131,ch=.135,cut=.009;
  const corners=[[-cw/2+cut,-ch/2],[cw/2-cut,-ch/2],[cw/2,-ch/2+cut],[cw/2,ch/2-cut],[cw/2-cut,ch/2],[-cw/2+cut,ch/2],[-cw/2,ch/2-cut],[-cw/2,-ch/2+cut]];
  corners.forEach(([x,y],i)=>i?cellShape.lineTo(x,y):cellShape.moveTo(x,y));cellShape.closePath();
  const cellGeometry=new THREE.ExtrudeGeometry(cellShape,{depth:.002,bevelEnabled:false,steps:1});
  const cells=new THREE.InstancedMesh(cellGeometry,M.cell,60);
  const matrix=new THREE.Matrix4();let index=0;
  for(let row=0;row<10;row++) for(let col=0;col<6;col++) {
    matrix.makeTranslation((col-2.5)*.140,(row-4.5)*.142,.024);cells.setMatrixAt(index,matrix);
    cells.setColorAt(index,new THREE.Color((row+col)%3===0?'#204b6a':'#163e5c'));index++;
  }
  cells.userData.detail='pv-cells';add(cells,panel,'Panel surya');
  const bars=new THREE.InstancedMesh(new THREE.BoxGeometry(.0016,.13,.001),M.trace,180);index=0;
  for(let row=0;row<10;row++)for(let col=0;col<6;col++)for(const offset of [-.038,0,.038]){
    matrix.makeTranslation((col-2.5)*.140+offset,(row-4.5)*.142,.028);bars.setMatrixAt(index++,matrix);
  }
  add(bars,panel,'Panel surya');
  const glass=box(.85,1.432,.003,0,0,.030,M.glass,panel,'Panel surya');glass.castShadow=false;
  for(const x of [-.44,.44])for(const y of [-.73,.73])bolt(x,y,.039,panel,'z','Bingkai panel');
  box(.18,.12,.04,0,.43,-.034,M.dark,panel,'Junction box');
  for(const x of [-.07,.07])rod([x,.43,-.06],[x,.09,-.07],.005,M.dark,panel,'Kabel panel');
  for(const x of [-.30,.30])box(.024,1.15,.04,x,-.09,-.052,M.white,panel,'Rangka panel');
  box(.66,.035,.04,0,-.60,-.055,M.white,panel,'Rangka panel');

  // Motor/gearbox di rak bawah dan batang aktuator yang terhubung ke belakang panel.
  const actuator=groups.actuator, actuatorBase=new THREE.Vector3(-.28,.40,-.50);
  box(.26,.08,.24,-.28,.31,-.57,M.blueEdge,actuator,'Aktuator kemiringan');
  cylinder(.071,.17,[-.28,.415,-.64],M.zinc,actuator,'Motor penggerak','z');
  cylinder(.055,.015,[-.28,.415,-.735],M.dark,actuator,'Motor penggerak','z');
  for(let i=0;i<7;i++) {
    const angle=i*Math.PI*2/7;
    rod([-.28+Math.cos(angle)*.069,.415+Math.sin(angle)*.069,-.71],[-.28+Math.cos(angle)*.069,.415+Math.sin(angle)*.069,-.57],.005,M.steel,actuator,'Motor penggerak');
  }
  box(.14,.14,.11,-.28,.41,-.51,M.dark,actuator,'Aktuator kemiringan');
  const actuatorRod=cylinder(.012,1,[0,0,0],M.steel,actuator,'Aktuator kemiringan');
  const actuatorSleeve=cylinder(.028,.25,[0,0,0],M.zinc,actuator,'Aktuator kemiringan');
  const attachment=cylinder(.028,.08,[-.28,-.48,-.075],M.steel,panel,'Aktuator kemiringan','x');
  const endpoint=new THREE.Vector3(),direction=new THREE.Vector3(),up=new THREE.Vector3(0,1,0);

  // Rak lampu pada bidang tegak berseberangan dengan PV: 2 atas, 1 tengah, 2 bawah (PDF hal.4).
  const lamps=groups.lamps;
  box(1.13,1.96,.025,0,1.36,.826,M.backing,lamps,'Rak lampu');
  for(const x of [-.584,.584])box(.035,2.03,.09,x,1.36,.83,M.blueEdge,lamps,'Rak lampu');
  for(const y of [.36,2.36])box(1.20,.045,.13,0,y,.82,M.blue,lamps,'Rak lampu');
  const bulbs=[];
  const lampLocations=[[-.39,1.99],[.39,1.99],[0,1.38],[-.39,.77],[.39,.77]];
  for(const [x,y] of lampLocations) {
    const fixture=new THREE.Group();fixture.position.set(x,y,.765);lamps.add(fixture);
    fixture.userData.detail='lamp-fixture';
    // Rumah lampu terbuka di muka: reflektor tidak tertutup oleh permukaan balok.
    box(.206,.159,.016,0,0,.030,M.steel,fixture,'Lampu simulator');
    for (const side of [-1,1]) {
      box(.012,.159,.075,side*.097,0,-.006,M.steel,fixture,'Lampu simulator');
      box(.182,.012,.075,0,side*.0735,-.006,M.steel,fixture,'Lampu simulator');
      box(.008,.133,.012,side*.089,0,-.046,M.dark,fixture,'Lampu simulator');
      box(.180,.007,.012,0,side*.063,-.046,M.dark,fixture,'Lampu simulator');
    }
    // Empat bidang reflector yang menuju sumber cahaya di tengah.
    const verts=[];
    const outer=[[-.085,-.06,-.051],[.085,-.06,-.051],[.085,.06,-.051],[-.085,.06,-.051]];
    const inner=[[-.035,-.008,-.033],[.035,-.008,-.033],[.035,.008,-.033],[-.035,.008,-.033]];
    for(let i=0;i<4;i++){const j=(i+1)%4;verts.push(...outer[i],...inner[j],...outer[j],...outer[i],...inner[i],...inner[j]);}
    const reflectorGeometry=new THREE.BufferGeometry();reflectorGeometry.setAttribute('position',new THREE.Float32BufferAttribute(verts,3));reflectorGeometry.computeVertexNormals();
    mesh(reflectorGeometry,material('#e1ded3',.82,.23,{side:THREE.DoubleSide}),fixture,'Lampu simulator');
    const emission=material('#b0a888',.1,.25,{emissive:'#ffcf71',emissiveIntensity:0});
    const bulb=box(.09,.014,.008,0,0,-.038,emission,fixture,'Lampu simulator');bulbs.push(bulb);
    const cover=box(.177,.128,.002,0,0,-.056,M.glass,fixture,'Lampu simulator');cover.castShadow=false;
    for(const offset of [-.085,.085])box(.018,.11,.03,offset,0,.055,M.zinc,fixture,'Dudukan lampu');
    for(const bx of [-.094,.094])for(const by of [-.068,.068])bolt(bx,by,-.048,fixture,'z','Lampu simulator');
  }

  // Penutup hanya dibuat transparan untuk inspeksi. Seluruh mesh tetap berada
  // dalam rakitan, termasuk panel, lampu, aktuator, HMI, dan atap.
  // Material penutup dipisahkan agar warna/material yang dipakai komponen dalam
  // (mis. rangka lampu dan rak dasar) tidak ikut memudar.
  const enclosureNames = ['Kabinet PV', 'Dinding belakang', 'Pintu samping', 'Atap kabinet'];
  const enclosureMeshes = enclosureNames.flatMap(name => parts.get(name) || []);
  const enclosureMaterials = new Map();
  for (const mesh of enclosureMeshes) {
    const original = mesh.material;
    if (!enclosureMaterials.has(original)) {
      const copy = original.clone();
      enclosureMaterials.set(original, copy);
      allMaterials.add(copy);
    }
    mesh.material = enclosureMaterials.get(original);
  }
  const lowPriorityParts = new Set();
  let transparentMode = null;
  const target={tilt:40,intensity:800,fan:false,heater:false,doorsOpen:false,cabinetTransparent:false};
  const shown={tilt:40,light:800/1200,doorAngle:0};
  const off=new THREE.Color('#a8a18d'),on=new THREE.Color('#fff2c8');
  let dirty=true,disposed=false;
  function applyEnclosure() {
    if (transparentMode === target.cabinetTransparent) return;
    transparentMode = target.cabinetTransparent;
    for (const [original, material] of enclosureMaterials) {
      material.transparent = transparentMode;
      material.opacity = transparentMode ? .16 : original.opacity;
      material.depthWrite = !transparentMode;
      material.side = transparentMode ? THREE.DoubleSide : original.side;
      material.needsUpdate = true;
    }
    for (const mesh of enclosureMeshes) {
      mesh.castShadow = !transparentMode;
      mesh.receiveShadow = !transparentMode;
      mesh.renderOrder = transparentMode ? 2 : 0;
    }
    // Klik dapat menembus penutup transparan menuju komponen di dalamnya.
    lowPriorityParts.clear();
    if (transparentMode) enclosureNames.forEach(name => lowPriorityParts.add(name));
  }
  function applyShown() {
    panel.rotation.x=-THREE.MathUtils.degToRad(90-shown.tilt);
    panel.updateMatrixWorld(true);
    attachment.getWorldPosition(endpoint); // root tidak ditransformasikan oleh viewer.
    direction.copy(endpoint).sub(actuatorBase);
    const length=direction.length();direction.normalize();
    actuatorRod.position.copy(actuatorBase).addScaledVector(direction,length/2);actuatorRod.scale.y=length;
    actuatorRod.quaternion.setFromUnitVectors(up,direction);
    actuatorSleeve.position.copy(actuatorBase).addScaledVector(direction,.125);
    actuatorSleeve.quaternion.setFromUnitVectors(up,direction);
    for(const {group,direction:sign} of doors) group.rotation.y=sign*shown.doorAngle;
    for(const bulb of bulbs){bulb.material.color.lerpColors(off,on,shown.light);bulb.material.emissiveIntensity=shown.light*2.8;}
    indicatorMaterials.lamp.emissiveIntensity=shown.light*1.5;
    indicatorMaterials.fan.emissiveIntensity=target.fan?1.6:0;
    indicatorMaterials.heater.emissiveIntensity=target.heater?1.6:0;
    applyEnclosure();
  }
  const setState=(next={},snap=false)=>{
    if('tilt' in next)target.tilt=clamp(next.tilt,0,90);
    if('intensity' in next)target.intensity=clamp(next.intensity,0,1200);
    if('fan' in next)target.fan=isOn(next.fan);
    if('heater' in next)target.heater=isOn(next.heater);
    if('doorsOpen' in next)target.doorsOpen=isOn(next.doorsOpen);
    if('cabinetTransparent' in next)target.cabinetTransparent=isOn(next.cabinetTransparent);
    if(snap||reducedMotion){shown.tilt=target.tilt;shown.light=target.intensity/1200;shown.doorAngle=target.doorsOpen?Math.PI*.54:0;}
    dirty=true;applyShown();
  };
  const busy=()=>dirty||Math.abs(shown.tilt-target.tilt)>.01||Math.abs(shown.light-target.intensity/1200)>.001||Math.abs(shown.doorAngle-(target.doorsOpen?Math.PI*.54:0))>.001;
  const tick=dt=>{
    const t=1-Math.exp(-Math.min(Math.max(dt,0),.1)*9);
    shown.tilt+=(target.tilt-shown.tilt)*t;shown.light+=(target.intensity/1200-shown.light)*t;
    shown.doorAngle+=((target.doorsOpen?Math.PI*.54:0)-shown.doorAngle)*t;
    applyShown();dirty=false;
  };
  const meshesFor=(name,hitMesh)=>name==='Roda'&&hitMesh?[hitMesh]:(parts.get(name)||[]).filter(visibleInModel);
  const dispose=()=>{if(disposed)return;disposed=true;allGeometries.forEach(g=>g.dispose());allMaterials.forEach(m=>m.dispose());};
  const dynamicParts=new Set(parts.keys());
  setState(target,true);
  return {root,parts,pickables,panel,bulbs,doors,groups,actuatorRod,actuatorBase,attachment,setState,tick,busy,meshesFor,dispose,dynamicParts,lowPriorityParts};
}
