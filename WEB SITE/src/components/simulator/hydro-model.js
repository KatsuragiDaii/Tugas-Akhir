// Rakitan PLTMH dari lima halaman DESIGN 3D PLTMH.pdf, November 2026.
// x ke kanan dari depan, y ke atas, z ke depan. Semua ukuran merupakan proporsi
// visual: PDF tidak berisi dimensi, nama turbin, spesifikasi pompa, atau jumlah sudu.
// Identifikasi runner mengikuti bentuk gambar; key kontrol lama tetap dipertahankan.
// THREE disuntikkan oleh Simulator3D agar modul tetap aman di SSR dan dapat diuji.

import { activeTurbineKeys } from "../../lib/pltmh-interlock.js";

export const HYDRO_CAMERA = { position: [-4.1, 3.1, 5.6], target: [-.12, 1.4, 0], fit: true };
export const HYDRO_REAR_CAMERA = { position: [3.8, 2.9, -5.7], target: [-.12, 1.4, 0], fit: true };
export const HYDRO_REFERENCE_PAGES = [
  { page: 1, label: "Perspektif depan dan belakang" },
  { page: 2, label: "Tampak depan" },
  { page: 3, label: "Tampak belakang" },
  { page: 4, label: "Jalur pipa dan komponen di balik panel" },
  { page: 5, label: "Tampak samping dan atas" },
];

// Urutan fisik dari kiri ke kanan berbeda dari urutan tombol pada website.
export const TURBINES = [
  { key: "crossFlow", name: "Cross Flow", x: -1.035, axis: "x", blades: 20 },
  { key: "pelton", name: "Pelton", x: -.345, axis: "x", blades: 16 },
  { key: "francis", name: "Francis", x: .345, axis: "y", blades: 12 },
  { key: "kaplan", name: "Kaplan", x: 1.035, axis: "y", blades: 4 },
];

const PER_INSTANCE = new Set(["Rangka", "Roda", "Pipa turbin", "Rumah turbin", "Instrumentasi"]);
const OMEGA_MAX = 9;
const DASH_LENGTH = .22;
const clamp = (value, min, max) => {
  const number = Number(value);
  return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : min;
};
const enabled = (value) => value === true || (typeof value !== "boolean" && Number.isFinite(Number(value)) && Number(value) > 0);

export function createHydroModel(THREE, { reducedMotion = false } = {}) {
  const root = new THREE.Group();
  root.name = "PLTMH — satu rakitan lengkap";
  const parts = new Map();
  const pickables = [];
  const geometries = new Set();
  const materials = new Set();
  const textures = new Set();
  const groups = {};
  const unitY = new THREE.Vector3(0, 1, 0);
  const material = (color, metalness = .15, roughness = .48, extra = {}) => {
    const value = new THREE.MeshStandardMaterial({ color, metalness, roughness, ...extra });
    materials.add(value);
    return value;
  };
  const M = {
    steel: material("#b9c4ce", .72, .28),
    polished: material("#e3e8ed", .75, .22),
    pvc: material("#83909b", .15, .43),
    yellow: material("#e6d52b", .05, .6),
    blue: material("#163ba2", .3, .4),
    dark: material("#273742", .35, .4),
    rubber: material("#252d35", 0, .85),
    cabinet: material("#e7ecee", .3, .42),
    screen: material("#153343", .1, .35),
    red: material("#e35b4e", .15, .4),
    brass: material("#b99848", .65, .3),
    runner: material("#82b5c7", .65, .3, { side: THREE.DoubleSide }),
    glass: material("#c6e6ed", .05, .18, { transparent: true, opacity: .14, depthWrite: false, side: THREE.DoubleSide }),
    tank: material("#b8d3df", .12, .35, { transparent: true, opacity: .22, depthWrite: false, side: THREE.DoubleSide }),
    water: material("#3ca4c6", .05, .28, { transparent: true, opacity: .23, depthWrite: false, side: THREE.DoubleSide }),
  };
  const boardMaterial = material("#e6d52b", .05, .6);
  const group = (key, parent = root, position) => {
    const value = new THREE.Group();
    value.name = key;
    if (position) value.position.set(...position);
    parent.add(value);
    groups[key] = value;
    return value;
  };
  const add = (geometry, mat, parent, name, position = [0, 0, 0], detail, noBounds = false) => {
    geometries.add(geometry);
    const mesh = new THREE.Mesh(geometry, mat);
    mesh.position.set(...position);
    mesh.castShadow = !mat.transparent;
    mesh.receiveShadow = !mat.transparent;
    if (mat.transparent) mesh.renderOrder = 2;
    parent.add(mesh);
    mesh.userData = { partName: name, detail, noBounds };
    if (name) {
      pickables.push(mesh);
      if (!parts.has(name)) parts.set(name, []);
      parts.get(name).push(mesh);
    }
    return mesh;
  };
  // Shared primitive buffers keep the many small fittings inexpensive in GPU memory.
  const boxGeometry = new THREE.BoxGeometry(1, 1, 1);
  const cylinders = new Map();
  const box = (size, position, mat, parent, name, detail, noBounds = false) => {
    const mesh = add(boxGeometry, mat, parent, name, position, detail, noBounds);
    mesh.scale.set(...size);
    return mesh;
  };
  const cylinder = (radius, length, position, mat, parent, name, axis = "y", detail, radial = 24, noBounds = false) => {
    if (!cylinders.has(radial)) cylinders.set(radial, new THREE.CylinderGeometry(1, 1, 1, radial));
    const mesh = add(cylinders.get(radial), mat, parent, name, position, detail, noBounds);
    mesh.scale.set(radius, length, radius);
    if (axis === "x") mesh.rotation.z = Math.PI / 2;
    if (axis === "z") mesh.rotation.x = Math.PI / 2;
    return mesh;
  };
  const bar = (a, b, width, depth, mat, parent, name) => {
    const from = new THREE.Vector3(...a), to = new THREE.Vector3(...b);
    const direction = to.clone().sub(from);
    const mesh = box([width, direction.length(), depth], from.clone().add(to).multiplyScalar(.5).toArray(), mat, parent, name);
    mesh.quaternion.setFromUnitVectors(unitY, direction.normalize());
    return mesh;
  };
  // Circular hardware: holes are real openings, not dark decals on a solid disc.
  const ring = (outer, inner, depth, position, mat, parent, name, axis = "y", detail) => {
    const shape = new THREE.Shape();
    shape.absarc(0, 0, outer, 0, Math.PI * 2, false);
    const hole = new THREE.Path();
    hole.absarc(0, 0, inner, 0, Math.PI * 2, true);
    shape.holes.push(hole);
    const geometry = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 20 });
    geometry.translate(0, 0, -depth / 2);
    const mesh = add(geometry, mat, parent, name, position, detail);
    if (axis === "y") mesh.rotation.x = -Math.PI / 2;
    if (axis === "x") mesh.rotation.y = Math.PI / 2;
    return mesh;
  };
  const roundedPath = (points, radius = .075) => {
    const vectors = points.map((point) => new THREE.Vector3(...point));
    const curve = new THREE.CurvePath();
    let cursor = vectors[0];
    for (let i = 1; i < vectors.length - 1; i++) {
      const previous = vectors[i - 1], corner = vectors[i], next = vectors[i + 1];
      const distance = Math.min(radius, previous.distanceTo(corner) * .4, next.distanceTo(corner) * .4);
      const before = corner.clone().lerp(previous, distance / corner.distanceTo(previous));
      const after = corner.clone().lerp(next, distance / corner.distanceTo(next));
      if (cursor.distanceTo(before) > .0001) curve.add(new THREE.LineCurve3(cursor, before));
      curve.add(new THREE.QuadraticBezierCurve3(before, corner, after));
      cursor = after;
    }
    curve.add(new THREE.LineCurve3(cursor, vectors.at(-1)));
    return curve;
  };
  const tube = (points, radius, mat, parent, name, detail) => {
    const curve = roundedPath(points);
    const geometry = new THREE.TubeGeometry(curve, Math.max(16, Math.ceil(curve.getLength() * 30)), radius, 12, false);
    return { curve, mesh: add(geometry, mat, parent, name, undefined, detail) };
  };
  const bolts = (positions, parent, name, axis = "z", radius = .009) => {
    const geometry = new THREE.CylinderGeometry(radius, radius, .012, 6);
    geometries.add(geometry);
    const mesh = new THREE.InstancedMesh(geometry, M.polished, positions.length);
    const transform = new THREE.Object3D();
    if (axis === "z") transform.rotation.x = Math.PI / 2;
    if (axis === "x") transform.rotation.z = Math.PI / 2;
    positions.forEach((position, i) => {
      transform.position.set(...position);
      transform.updateMatrix();
      mesh.setMatrixAt(i, transform.matrix);
    });
    mesh.userData = { partName: name, detail: "fasteners" };
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    pickables.push(mesh);
    if (!parts.has(name)) parts.set(name, []);
    parts.get(name).push(mesh);
    return mesh;
  };

  // A-frame, open turbine support, blue base, and four swivel casters (PDF pp. 1/2/5).
  const frame = group("frame");
  box([2.88, .04, 1.42], [0, .235, -.035], M.blue, frame, "Rangka bawah");
  for (const z of [-.75, .68]) box([2.96, .07, .06], [0, .23, z], M.steel, frame, "Rangka bawah");
  for (const x of [-1.45, 1.45]) {
    box([.06, .07, 1.42], [x, .23, -.035], M.steel, frame, "Rangka bawah");
    bar([x, .27, .65], [x, 2.75, -.065], .065, .065, M.steel, frame, "Rangka");
    bar([x, .27, -.72], [x, 2.75, -.065], .065, .065, M.steel, frame, "Rangka");
    box([.06, 2.48, .06], [x, 1.5, -.065], M.steel, frame, "Rangka");
    bar([x, 1.25, -.065], [x, 1.25, .63], .055, .055, M.steel, frame, "Rak tengah");
    for (const z of [-.69, .62]) {
      const caster = group(`caster-${x}-${z}`, frame, [x, .08, z]);
      caster.userData.detail = "caster";
      caster.rotation.y = x < 0 ? -.3 : .25;
      cylinder(.075, .045, [0, 0, 0], M.rubber, caster, "Roda", "x", "tire");
      cylinder(.035, .05, [0, 0, 0], M.steel, caster, "Roda", "x");
      for (const side of [-.034, .034]) box([.012, .085, .075], [side, .06, 0], M.steel, caster, "Roda");
      cylinder(.035, .036, [0, .119, -.015], M.polished, caster, "Roda");
      box([.11, .015, .105], [0, .143, -.015], M.steel, caster, "Roda");
      box([.035, .012, .055], [0, .06, .075], M.dark, caster, "Roda", "brake");
    }
  }
  for (const y of [.31, .96, 2.75]) box([2.88, .06, .055], [0, y, -.065], M.steel, frame, "Rangka");
  box([.045, 2.42, .05], [0, 1.52, -.065], M.steel, frame, "Rangka");
  for (const z of [.015, .61]) box([2.88, .055, .055], [0, 1.25, z], M.steel, frame, "Rak tengah");
  for (const { x } of TURBINES) box([.065, .045, .6], [x, 1.245, .31], M.steel, frame, "Rak tengah");

  const board = group("backboard");
  // The panel is a sheet with real inlet/return openings, not a box cutting pipes.
  const boardShape = new THREE.Shape();
  boardShape.moveTo(-1.395, .29);
  boardShape.lineTo(1.395, .29);
  boardShape.lineTo(1.395, 2.72);
  boardShape.lineTo(-1.395, 2.72);
  boardShape.closePath();
  const holeCenters = TURBINES.map((t) => t.x + (t.key === "kaplan" ? 0 : .12));
  const penetrations = [
    ...holeCenters.map((x) => ({ x, y: .92, r: .057 })),
    ...TURBINES.map((t) => ({ x: t.x, y: t.key === "kaplan" ? 2.5 : 2.56, r: t.key === "kaplan" ? .071 : .038 })),
  ];
  for (const { x, y, r } of penetrations) {
    const hole = new THREE.Path();
    hole.absarc(x, y, r, 0, Math.PI * 2, true);
    boardShape.holes.push(hole);
    ring(r + .013, r, .022, [x, y, -.067], M.dark, board, "Pipa turbin", "z", "panel-penetration");
  }
  add(new THREE.ExtrudeGeometry(boardShape, { depth: .018, bevelEnabled: false, curveSegments: 16 }), boardMaterial, board, "Dinding belakang", [0, 0, -.076], "perforated-backboard");
  bolts([-1.34, -.68, .68, 1.34].flatMap((x) => [[x, .35, -.047], [x, 2.69, -.047]]), board, "Dinding belakang");

  // Rear open reservoir: floor and four walls, never a solid box filled with steel.
  const tank = group("reservoir");
  box([2.65, .028, .59], [0, .269, -.405], M.steel, tank, "Reservoir", "tank-floor");
  for (const z of [-.7, -.11]) box([2.65, .48, .012], [0, .525, z], M.tank, tank, "Reservoir", "tank-wall");
  for (const x of [-1.325, 1.325]) box([.012, .48, .59], [x, .525, -.405], M.tank, tank, "Reservoir", "tank-wall");
  for (const z of [-.7, -.11]) box([2.68, .018, .018], [0, .77, z], M.steel, tank, "Reservoir");
  for (const x of [-1.325, 1.325]) box([.018, .018, .61], [x, .77, -.405], M.steel, tank, "Reservoir");
  const surface = add(new THREE.PlaneGeometry(2.62, .56), M.water, tank, "Permukaan air", [0, .635, -.405], "water-surface");
  surface.rotation.x = -Math.PI / 2;

  // Submersible pump at the rear left when viewed from the front (rear PDF: right).
  const pump = group("pump", root, [-.76, .3, -.44]);
  cylinder(.14, .085, [0, .048, 0], M.dark, pump, "Pompa", "y", "intake-base");
  cylinder(.116, .07, [0, .118, 0], M.blue, pump, "Pompa");
  cylinder(.10, .25, [0, .275, 0], M.cabinet, pump, "Pompa", "y", "pump-body");
  cylinder(.104, .032, [0, .416, 0], M.steel, pump, "Pompa");
  for (let i = 0; i < 8; i++) {
    const angle = i * Math.PI / 4;
    box([.037, .04, .008], [Math.sin(angle) * .14, .055, Math.cos(angle) * .14], M.steel, pump, "Pompa", "intake-rib").rotation.y = angle;
  }
  tube([[-.07, .43, 0], [-.07, .50, 0], [.07, .50, 0], [.07, .43, 0]], .012, M.dark, pump, "Pompa", "carry-handle");
  tube([[.08, .42, 0], [.17, .5, -.05], [.2, .26, -.11]], .008, M.rubber, pump, "Pompa", "float-cable");
  box([.055, .12, .04], [.2, .23, -.11], M.blue, pump, "Pompa", "float-switch");
  cylinder(.067, .15, [.12, .17, 0], M.blue, pump, "Pompa", "x", "pump-outlet");

  // Left electrical cabinet: HMI and controls face outward, as in the side view.
  const cabinet = group("cabinet", root, [-1.665, 2.13, -.045]);
  box([.38, 1.06, .66], [0, 0, 0], M.cabinet, cabinet, "Kabinet kontrol");
  const door = group("control-door", cabinet, [-.198, 0, 0]);
  door.rotation.y = -Math.PI / 2;
  box([.64, 1.035, .022], [0, 0, 0], M.polished, door, "Kabinet kontrol");
  box([.36, .25, .024], [0, .075, .025], M.dark, door, "HMI");
  box([.31, .205, .01], [0, .075, .043], M.screen, door, "HMI", "hmi-screen");
  // HMI graphic = schematic/status only, with no invented readings.
  for (const y of [.13, .08, .03]) box([.21, .012, .004], [-.02, y, .05], M.runner, door, "HMI");
  const pumpLight = material("#526770", .1, .35, { emissive: "#093c34", emissiveIntensity: 0 });
  [-.22, -.075, .075, .22].forEach((x, i) => {
    cylinder(.025, .013, [x, .35, .025], M.dark, door, "HMI", "z");
    cylinder(.017, .017, [x, .35, .035], i === 1 ? pumpLight : i === 0 ? M.red : M.brass, door, "HMI", "z", i === 1 ? "pump-indicator" : "pilot-light");
  });
  for (const y of [-.39, .39]) box([.025, .055, .025], [.315, y, .015], M.steel, door, "Kabinet kontrol");
  cylinder(.023, .014, [-.24, -.38, .025], M.dark, door, "Kabinet kontrol", "z");
  for (let i = 0; i < 7; i++) box([.20, .009, .004], [0, -.29 - i * .022, .016], M.pvc, door, "Kabinet kontrol", "vent");

  const hydraulic = group("hydraulic");
  const flowGroup = group("flow");
  const segments = [];
  const dashPixels = new Uint8Array(64 * 4);
  for (let i = 0; i < 64; i++) dashPixels.set([40, 211, 244, i < 22 ? 225 : 0], i * 4);
  const route = (id, points, radius, users, name = "Pipa utama", physical = true) => {
    const path = roundedPath(points);
    const subdivisions = Math.max(18, Math.ceil(path.getLength() * 36));
    let shell;
    if (physical) shell = add(new THREE.TubeGeometry(path, subdivisions, radius, 12, false), M.pvc, hydraulic, name, undefined, id);
    const texture = new THREE.DataTexture(dashPixels.slice(), 64, 1);
    texture.wrapS = THREE.RepeatWrapping;
    texture.repeat.set(path.getLength() / DASH_LENGTH, 1);
    texture.needsUpdate = true;
    textures.add(texture);
    const mat = new THREE.MeshBasicMaterial({ map: texture, color: "#7eeaff", transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
    materials.add(mat);
    const mesh = add(new THREE.TubeGeometry(path, subdivisions, radius * 1.075, 12, false), mat, flowGroup, null, undefined, `flow-${id}`);
    mesh.renderOrder = 3;
    mesh.visible = false;
    const value = { id, users, path, shell, mesh, texture, material: mat };
    segments.push(value);
    return value;
  };
  const union = (position, radius = .043, axis = "y", name = "Pipa utama") => {
    cylinder(radius * 1.25, .044, position, M.polished, hydraulic, name, axis, "pipe-union", 8);
    cylinder(radius * 1.12, .063, position, M.pvc, hydraulic, name, axis);
  };
  const tee = [-.345, .47, -.44];
  route("pump-outlet", [[-.59, .47, -.44], tee], .045, TURBINES.map((t) => t.key));
  route("three-way-riser", [tee, [-.345, 2.40, -.44], [-.345, 2.40, -.33]], .033, ["crossFlow", "pelton", "francis"]);
  route("manifold-left", [[-.345, 2.4, -.33], [-1.035, 2.4, -.33]], .033, ["crossFlow"]);
  route("manifold-right", [[-.345, 2.4, -.33], [.345, 2.4, -.33]], .033, ["francis"]);
  route("kaplan-riser", [tee, [1.035, .47, -.44], [1.035, 2.5, -.44], [1.035, 2.5, .26], [1.035, 1.83, .26]], .059, ["kaplan"]);
  [[-.345, 1.02, -.44], [-.345, 2.15, -.44]].forEach((point) => union(point, .033));
  [-.76, .04].forEach((x) => union([x, 2.4, -.33], .033, "x"));
  [[1.035, .71, -.44], [1.035, 2.20, -.44]].forEach((point) => union(point, .059));
  // Rear cable conduit runs separately from the fluid circuit.
  tube([[-1.48, 2.57, -.14], [-.55, 2.57, -.14], [-.55, 1.96, -.16], [-.19, 1.96, -.16], [-.19, 1.88, -.44]], .008, M.dark, hydraulic, "Instrumentasi", "sensor-cable");
  box([.09, .13, .07], [-.19, 1.88, -.44], M.dark, hydraulic, "Instrumentasi");

  const turbines = TURBINES.map((spec) => {
    const { key, name, x, axis, blades } = spec;
    const assembly = group(`turbine-${key}`, root, [x, 0, .26]);
    assembly.userData.turbineKey = key;
    const rotor = group(`rotor-${key}`, assembly, [0, 1.53, 0]);
    rotor.userData.rotationAxis = axis;
    rotor.userData.detail = `${key}-runner`;

    if (key !== "kaplan") {
      // Transparent sheets, edge rails and lids with actual pipe apertures.
      for (const z of [-.231, .231]) box([.43, .59, .008], [0, 1.56, z], M.glass, assembly, "Rumah turbin", `housing-${key}`);
      for (const side of [-.215, .215]) box([.008, .59, .46], [side, 1.56, 0], M.glass, assembly, "Rumah turbin");
      for (const [y, radius] of [[1.86, .032], [1.27, .048]]) {
        const lid = new THREE.Shape();
        lid.moveTo(-.215, -.23);
        lid.lineTo(.215, -.23);
        lid.lineTo(.215, .23);
        lid.lineTo(-.215, .23);
        lid.closePath();
        const aperture = new THREE.Path();
        aperture.absarc(0, y > 1.5 ? .16 : 0, radius, 0, Math.PI * 2, true);
        lid.holes.push(aperture);
        const geometry = new THREE.ExtrudeGeometry(lid, { depth: .008, bevelEnabled: false, curveSegments: 16 });
        geometry.rotateX(-Math.PI / 2);
        add(geometry, M.glass, assembly, "Rumah turbin", [0, y, 0], "housing-lid");
      }
      for (const y of [1.27, 1.86]) {
        for (const z of [-.235, .235]) box([.46, .018, .018], [0, y, z], M.steel, assembly, name);
        for (const side of [-.224, .224]) box([.018, .018, .47], [side, y, 0], M.steel, assembly, name);
      }
      for (const side of [-.222, .222]) for (const z of [-.233, .233]) box([.012, .58, .012], [side, 1.56, z], M.steel, assembly, name);
      bolts([-.195, .195].flatMap((side) => [1.30, 1.83].map((y) => [side, y, .245])), assembly, name);
      route(`${key}-inlet`, [[x, 2.4, -.33], [x, 2.56, -.33], [x, 2.56, .10], [x, 1.83, .10]], .028, [key], "Pipa turbin");
      union([x, 2.25, .10], .028, "y", "Pipa turbin");
    } else {
      add(new THREE.CylinderGeometry(.155, .155, .57, 40, 1, true), M.glass, assembly, "Rumah turbin", [0, 1.565, 0], "housing-kaplan");
      for (const y of [1.27, 1.86]) {
        ring(.174, .142, .09, [0, y, 0], M.steel, assembly, name, "y", "kaplan-flange");
        bolts(Array.from({ length: 8 }, (_, i) => [Math.sin(i * Math.PI / 4) * .157, y + .05, Math.cos(i * Math.PI / 4) * .157]), assembly, name, "y");
      }
      for (const [y, top, bottom] of [[1.96, .063, .155], [1.17, .155, .063]]) {
        add(new THREE.CylinderGeometry(top, bottom, .13, 32, 1, true), M.steel, assembly, name, [0, y, 0], "conical-reducer");
      }
    }

    // Distinct runner geometry, based on the silhouettes in the PDF.
    if (key === "crossFlow") {
      for (const end of [-.106, .106]) ring(.151, .115, .014, [end, 0, 0], M.steel, rotor, name, "x", "runner-end-ring");
      const vaneShape = new THREE.Shape();
      vaneShape.absarc(0, 0, .047, -.95, .95, false);
      vaneShape.absarc(0, 0, .039, .95, -.95, true);
      vaneShape.closePath();
      const bladeGeometry = new THREE.ExtrudeGeometry(vaneShape, { depth: .20, bevelEnabled: false, curveSegments: 8 });
      bladeGeometry.translate(0, 0, -.10);
      // Extrusion z -> shaft x; local curved blade sits in the yz plane.
      bladeGeometry.rotateY(Math.PI / 2);
      for (let i = 0; i < blades; i++) {
        const angle = i * Math.PI * 2 / blades;
        add(bladeGeometry, M.runner, rotor, name, [0, Math.cos(angle) * .113, Math.sin(angle) * .113], "crossflow-vane", true).rotation.x = angle;
      }
    } else if (key === "pelton") {
      cylinder(.108, .025, [0, 0, 0], M.steel, rotor, name, "x", "runner-disc", 32, true);
      const bucketGeometry = new THREE.SphereGeometry(1, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2);
      // Open, paired cups with a central splitter; counts are illustrative, not CAD data.
      for (let i = 0; i < blades; i++) {
        const angle = i * Math.PI * 2 / blades;
        const bucket = new THREE.Group();
        bucket.position.set(0, Math.cos(angle) * .126, Math.sin(angle) * .126);
        bucket.rotation.x = angle;
        rotor.add(bucket);
        for (const side of [-.025, .025]) {
          const cup = add(bucketGeometry, M.runner, bucket, name, [side, 0, 0], "pelton-cup", true);
          cup.scale.set(.031, .034, .045);
          cup.rotation.x = Math.PI / 2;
          cup.material = M.runner;
        }
        box([.007, .027, .06], [0, 0, .004], M.steel, bucket, name, "bucket-splitter", true);
      }
      // Tangential nozzle, unlike the axial inlet of the fourth turbine.
      tube([[0, 1.83, -.16], [0, 1.70, -.16], [0, 1.68, -.04]], .022, M.pvc, assembly, name, "pelton-nozzle");
    } else if (key === "francis") {
      ring(.153, .055, .014, [0, -.059, 0], M.steel, rotor, name, "y", "runner-band");
      cylinder(.063, .12, [0, 0, 0], M.steel, rotor, name, "y", "runner-crown", 24, true);
      for (let i = 0; i < blades; i++) {
        const angle = i * Math.PI * 2 / blades;
        const vertices = [], indices = [];
        for (let step = 0; step <= 10; step++) {
          const t = step / 10, r = .143 - t * .079, a = angle + t * .55;
          vertices.push(Math.sin(a) * r, -.054 + t * .035, Math.cos(a) * r);
          vertices.push(Math.sin(a + .04) * r, .035 + t * .026, Math.cos(a + .04) * r);
          if (step < 10) { const n = step * 2; indices.push(n, n + 2, n + 1, n + 1, n + 2, n + 3); }
        }
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
        geometry.setIndex(indices);
        geometry.computeVertexNormals();
        add(geometry, M.runner, rotor, name, [0, 0, 0], "francis-curved-vane", true);
      }
    } else {
      cylinder(.045, .13, [0, 0, 0], M.steel, rotor, name, "y", "runner-hub", 24, true);
      const outline = new THREE.Shape();
      outline.moveTo(.025, -.027);
      outline.bezierCurveTo(.072, -.044, .12, -.02, .136, .017);
      outline.bezierCurveTo(.125, .052, .07, .047, .031, .025);
      outline.closePath();
      const geometry = new THREE.ExtrudeGeometry(outline, { depth: .007, bevelEnabled: true, bevelSegments: 1, steps: 1, bevelSize: .002, bevelThickness: .002 });
      geometry.rotateX(Math.PI / 2);
      for (let i = 0; i < blades; i++) {
        const blade = new THREE.Group();
        blade.rotation.y = i * Math.PI / 2;
        rotor.add(blade);
        add(geometry, M.runner, blade, name, [0, 0, 0], "kaplan-propeller", true).rotation.x = -.32;
      }
    }
    cylinder(.018, axis === "x" ? .56 : (key === "kaplan" ? 1.04 : .43), [0, axis === "y" ? (key === "kaplan" ? 1.99 : 1.72) : 1.53, 0], M.polished, assembly, name, axis, "shaft");
    if (axis === "x") {
      for (const side of [-.245, .245]) {
        box([.028, .085, .09], [side, 1.53, 0], M.dark, assembly, name, "bearing-block");
        cylinder(.029, .035, [side, 1.53, 0], M.brass, assembly, name, "x", "bearing");
      }
      box([.065, .07, .065], [-.29, 1.53, 0], M.dark, assembly, "Instrumentasi", "shaft-sensor");
      tube([[-.29, 1.53, 0], [-.29, 1.53, -.18], [-.29, 2.53, -.18]], .006, M.dark, assembly, "Instrumentasi", "sensor-lead");
      box([.09, .12, .07], [-.29, 2.53, -.18], M.cabinet, assembly, "Instrumentasi");
    } else {
      const driveY = key === "kaplan" ? 2.60 : 1.97;
      cylinder(.075, .018, [0, driveY, 0], M.dark, assembly, name, "y", "shaft-pulley");
      cylinder(.032, .018, [.225, driveY, 0], M.dark, assembly, name, "y", "driven-pulley");
      for (const z of [-.034, .034]) bar([0, driveY, z * 1.85], [.225, driveY, z], .009, .009, M.rubber, assembly, name);
      cylinder(.047, .11, [.225, driveY - .075, 0], M.cabinet, assembly, "Instrumentasi", "y", "shaft-instrument");
      box([.29, .018, .08], [.095, driveY - .02, 0], M.steel, assembly, name);
      tube([[-.15, 1.57, .18], [-.28, 1.57, .18], [-.28, 2.50, -.15]], .006, M.dark, assembly, "Instrumentasi");
    }

    const valveMaterial = material("#45565e", .2, .4, { emissive: "#175c45", emissiveIntensity: 0 });
    const valveName = `Katup ${name}`;
    const valvePosition = key === "kaplan" ? [x, 2.47, -.44] : [x, 2.49, -.33];
    cylinder(key === "kaplan" ? .087 : .052, .065, valvePosition, M.brass, hydraulic, valveName, "y", "valve-body", 8);
    box([.08, .095, .075], [valvePosition[0] + .058, valvePosition[1] + .04, valvePosition[2]], M.dark, hydraulic, valveName, "solenoid");
    box([.04, .024, .008], [valvePosition[0] + .058, valvePosition[1] + .07, valvePosition[2] - .043], valveMaterial, hydraulic, valveName, "valve-indicator");

    // Front instrument strip: four connectors with colored rings; no fictitious meter values.
    box([.31, .075, .07], [0, 2.59, -.18], M.cabinet, assembly, "Instrumentasi", "instrument-strip");
    [-.10, -.035, .035, .10].forEach((offset, index) => {
      cylinder(.015, .01, [offset, 2.59, -.139], index === 1 ? M.red : M.dark, assembly, "Instrumentasi", "z");
      cylinder(.006, .016, [offset, 2.59, -.131], M.brass, assembly, "Instrumentasi", "z");
    });
    bolts([[-.139, 2.59, -.139], [.139, 2.59, -.139]], assembly, "Instrumentasi", "z", .006);

    route(`${key}-runner`, [[x, 1.83, key === "kaplan" ? .26 : .10], [x, 1.65, key === "kaplan" ? .26 : .10], [x, 1.53, .26], [x, 1.27, .26]], .022, [key], name, false);
    const outletX = x + (key === "kaplan" ? 0 : .12);
    const outletPoints = key === "kaplan"
      ? [[x, 1.27, .26], [x, .92, .26], [x, .92, -.36], [x, .615, -.36]]
      : [[x, 1.27, .26], [x, 1.10, .26], [outletX, 1.10, .26], [outletX, .92, .26], [outletX, .92, -.36], [outletX, .615, -.36]];
    route(`${key}-return`, outletPoints, key === "kaplan" ? .05 : .044, [key], "Pipa turbin");
    union([outletX, .73, -.36], .045, "y", "Pipa turbin");
    return { ...spec, assembly, rotor, valveMaterial };
  });

  const target = { pump: 0, on: Object.fromEntries(TURBINES.map((t) => [t.key, false])) };
  const shown = { pump: 0, spin: Object.fromEntries(TURBINES.map((t) => [t.key, 0])) };
  let showFlow = true;
  let panelTransparent = false;
  let activeTurbine = null;
  const lowPriorityParts = new Set(["Rumah turbin", "Reservoir", "Permukaan air"]);
  const dynamicParts = new Set();
  const spinTarget = (key) => activeTurbine === key ? target.pump : 0;
  const applyShown = () => {
    pumpLight.color.set(shown.pump > .001 ? "#4dc7a1" : "#526770");
    pumpLight.emissiveIntensity = shown.pump * .6;
    for (const turbine of turbines) {
      turbine.valveMaterial.color.set(target.on[turbine.key] ? "#54c697" : "#45565e");
      turbine.valveMaterial.emissiveIntensity = target.on[turbine.key] ? .35 : 0;
    }
    for (const segment of segments) {
      const strength = Math.max(...segment.users.map((key) => shown.spin[key]));
      segment.mesh.visible = showFlow && strength > .002;
      segment.material.opacity = Math.min(1, strength * 4) * .85;
    }
  };
  const setState = (next = {}, snap = false) => {
    if ("pump" in next) target.pump = clamp(next.pump, 0, 1);
    for (const { key } of turbines) if (key in next) target.on[key] = enabled(next[key]);
    const active = activeTurbineKeys(target.on);
    activeTurbine = active.length === 1 ? active[0] : null;
    // Stop inactive runners immediately. Otherwise the old runner's coast-down can
    // overlap the new one after an off/on switch. Conflicting telemetry animates none.
    for (const { key } of turbines) if (key !== activeTurbine) shown.spin[key] = 0;
    if ("showFlow" in next) showFlow = enabled(next.showFlow);
    if ("panelTransparent" in next) {
      panelTransparent = enabled(next.panelTransparent);
      boardMaterial.transparent = panelTransparent;
      boardMaterial.opacity = panelTransparent ? .13 : 1;
      boardMaterial.depthWrite = !panelTransparent;
      boardMaterial.side = panelTransparent ? THREE.DoubleSide : THREE.FrontSide;
      boardMaterial.needsUpdate = true;
      board.traverse((object) => {
        if (object.material !== boardMaterial) return;
        object.castShadow = !panelTransparent;
        object.receiveShadow = !panelTransparent;
        object.renderOrder = panelTransparent ? 2 : 0;
      });
      if (panelTransparent) lowPriorityParts.add("Dinding belakang");
      else lowPriorityParts.delete("Dinding belakang");
    }
    if (snap || reducedMotion) {
      shown.pump = target.pump;
      for (const { key } of turbines) shown.spin[key] = spinTarget(key);
    }
    applyShown();
  };
  const tick = (dt) => {
    const seconds = clamp(dt, 0, .1);
    const ease = 1 - Math.exp(-seconds * 5);
    shown.pump += (target.pump - shown.pump) * ease;
    if (Math.abs(target.pump - shown.pump) < .001) shown.pump = target.pump;
    for (const turbine of turbines) {
      const { key, axis, rotor } = turbine;
      shown.spin[key] += (spinTarget(key) - shown.spin[key]) * ease;
      if (Math.abs(spinTarget(key) - shown.spin[key]) < .001) shown.spin[key] = spinTarget(key);
      if (!reducedMotion) rotor.rotation[axis] -= seconds * shown.spin[key] * OMEGA_MAX;
    }
    if (!reducedMotion && showFlow) for (const segment of segments) {
      const strength = Math.max(...segment.users.map((key) => shown.spin[key]));
      segment.texture.offset.x = (segment.texture.offset.x - seconds * strength * .65 / DASH_LENGTH) % 1;
    }
    applyShown();
  };
  const busy = () => Math.abs(shown.pump - target.pump) > .001 || turbines.some(({ key }) =>
    Math.abs(shown.spin[key] - spinTarget(key)) > .001 || (!reducedMotion && shown.spin[key] > .001));
  const meshesFor = (name, hitMesh) => PER_INSTANCE.has(name) && hitMesh ? [hitMesh] : parts.get(name) || [];
  let disposed = false;
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    root.traverse((object) => { if (object.isInstancedMesh) object.dispose(); });
    geometries.forEach((geometry) => geometry.dispose());
    materials.forEach((mat) => mat.dispose());
    textures.forEach((texture) => texture.dispose());
  };
  setState({}, true);
  return { root, parts, pickables, groups, turbines, segments, setState, tick, busy, meshesFor, dispose, dynamicParts, lowPriorityParts };
}
