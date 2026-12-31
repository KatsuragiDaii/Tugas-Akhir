// Satu rakitan PLTB berdasarkan tiga halaman DESIGN 3D PLTB.pdf.
// Sumbu x mengikuti aliran udara, y ke atas, z ke depan meja.
// PDF tidak memuat dimensi: proporsi dan detail kecil bersifat ilustratif.
// THREE disuntikkan oleh Simulator3D supaya modul aman di SSR dan dapat diuji.

export const WIND_CAMERA = { position: [4.3, 3.7, 6.4], target: [0, 1.65, 0], fit: true };
export const WIND_INLET_CAMERA = { position: [-4.8, 3.5, 5.4], target: [0, 1.65, 0], fit: true };
export const WIND_OUTLET_CAMERA = { position: [5.5, 3.3, 4.1], target: [0, 1.65, 0], fit: true };
export const WIND_REFERENCE_PAGES = [
  { page: 1, label: "Tampak luar dan perspektif alat" },
  { page: 2, label: "Potongan saluran dan ruang uji" },
  { page: 3, label: "Susunan turbin, meja, dan kabinet" },
];

const AXIS_Y = 2.68;
const TABLE_TOP = 2.06;
const FAN_X = 1.62;
const TURBINE_X = .18;
const FAN_RADIUS = .276;
const TURBINE_RADIUS = .313;
const OMEGA_FAN = 18;
const OMEGA_TURBINE = 9;
const STREAK_COUNT = 44;
const FLOW_FROM = -2.06;
const FLOW_TO = 2.1;
const FLOW_SPAN = FLOW_TO - FLOW_FROM;
const DUCT_PROFILE = [
  [-1.8, .62], [-1.55, .62], [-1.38, .57], [-1.10, .465], [-.8, .37], [-.12, .37],
  [.6, .37], [.88, .349], [1.16, .327], [1.44, .305], [1.79, .305],
];
const clamp = (value, min, max) => {
  const number = Number(value);
  return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : min;
};
const enabled = (value) => value === true || (typeof value !== "boolean" && Number.isFinite(Number(value)) && Number(value) > 0);
const smooth = (value) => { const t = clamp(value, 0, 1); return t * t * (3 - 2 * t); };
const flowRadius = (x) => {
  if (x <= DUCT_PROFILE[0][0]) return DUCT_PROFILE[0][1];
  for (let i = 1; i < DUCT_PROFILE.length; i++) {
    const [x1, r1] = DUCT_PROFILE[i], [x0, r0] = DUCT_PROFILE[i - 1];
    if (x <= x1) return r0 + (r1 - r0) * (x - x0) / (x1 - x0);
  }
  return DUCT_PROFILE.at(-1)[1];
};

export function createWindModel(THREE, { reducedMotion = false } = {}) {
  const root = new THREE.Group();
  root.name = "PLTB — satu terowongan angin lengkap";
  const parts = new Map(), pickables = [], groups = {};
  const geometries = new Set(), materials = new Set(), textures = new Set(), instances = new Set();
  const unitY = new THREE.Vector3(0, 1, 0);
  const mat = (color, metalness = .15, roughness = .5, extra = {}) => {
    const material = new THREE.MeshStandardMaterial({ color, metalness, roughness, ...extra });
    materials.add(material);
    return material;
  };
  const M = {
    steel: mat("#aebdc6", .72, .3), polished: mat("#dce4e8", .75, .23),
    dark: mat("#263a47", .3, .45), rubber: mat("#25303a", 0, .86),
    wood: mat("#c4ac7e", .02, .78), woodEdge: mat("#dbc69d", .03, .65),
    white: mat("#ecf0f1", .2, .45), blue: mat("#1b37b5", .3, .38),
    yellow: mat("#e8e526", .08, .48), cyan: mat("#02b8e0", .3, .34),
    flange: mat("#159ed1", .38, .32), blade: mat("#d8e3e7", .5, .32),
    red: mat("#d84337"), amber: mat("#edc93b"), green: mat("#35ad62"),
    screen: mat("#142d3e", .08, .32, { emissive: "#1fbaad", emissiveIntensity: 0 }),
    glass: mat("#b9e0ec", .02, .14, { transparent: true, opacity: .13, side: THREE.DoubleSide, depthWrite: false }),
    shell: mat("#02b8e0", .3, .34, { side: THREE.DoubleSide }),
  };
  // Subtle procedural grain; no external texture download or canvas dependency.
  const grain = new Uint8Array(128 * 64 * 4);
  for (let y = 0; y < 64; y++) for (let x = 0; x < 128; x++) {
    const offset = (y * 128 + x) * 4;
    const shade = Math.round(8 * Math.sin(y * 2.1 + .35 * Math.sin(x * .06)) + 3 * Math.sin(x * .17 + y * 8.7));
    grain.set([237 + shade, 225 + shade, 199 + shade, 255], offset);
  }
  const woodTexture = new THREE.DataTexture(grain, 128, 64);
  woodTexture.colorSpace = THREE.SRGBColorSpace;
  woodTexture.wrapS = woodTexture.wrapT = THREE.RepeatWrapping;
  woodTexture.needsUpdate = true;
  textures.add(woodTexture);
  M.wood.map = woodTexture;

  const group = (key, parent = root, position = [0, 0, 0]) => {
    const value = new THREE.Group();
    value.name = key;
    value.position.set(...position);
    parent.add(value);
    groups[key] = value;
    return value;
  };
  const register = (mesh, parent, name, detail, noBounds = false) => {
    mesh.userData = { partName: name, detail, noBounds };
    mesh.castShadow = !mesh.material.transparent;
    mesh.receiveShadow = !mesh.material.transparent;
    if (mesh.material.transparent) mesh.renderOrder = 2;
    parent.add(mesh);
    if (name) {
      pickables.push(mesh);
      if (!parts.has(name)) parts.set(name, []);
      parts.get(name).push(mesh);
    }
    return mesh;
  };
  const mesh = (geometry, material, parent, name, position = [0, 0, 0], detail, noBounds = false) => {
    geometries.add(geometry);
    const value = new THREE.Mesh(geometry, material);
    value.position.set(...position);
    return register(value, parent, name, detail, noBounds);
  };
  const boxGeometry = new THREE.BoxGeometry(1, 1, 1), cylinders = new Map();
  const box = (size, position, material, parent, name, detail, noBounds = false) => {
    const value = mesh(boxGeometry, material, parent, name, position, detail, noBounds);
    value.scale.set(...size);
    return value;
  };
  const cylinder = (radius, length, position, material, parent, name, axis = "y", detail, segments = 24, noBounds = false) => {
    if (!cylinders.has(segments)) cylinders.set(segments, new THREE.CylinderGeometry(1, 1, 1, segments));
    const value = mesh(cylinders.get(segments), material, parent, name, position, detail, noBounds);
    value.scale.set(radius, length, radius);
    if (axis === "x") value.rotation.z = Math.PI / 2;
    if (axis === "z") value.rotation.x = Math.PI / 2;
    return value;
  };
  const rod = (a, b, radius, material, parent, name, detail) => {
    const from = new THREE.Vector3(...a), to = new THREE.Vector3(...b);
    const direction = to.clone().sub(from);
    const value = cylinder(radius, direction.length(), from.clone().add(to).multiplyScalar(.5).toArray(), material, parent, name, "y", detail, 12);
    value.quaternion.setFromUnitVectors(unitY, direction.normalize());
    return value;
  };
  const ringGeometry = (outer, inner, depth, polygon = false) => {
    const shape = new THREE.Shape();
    if (polygon) {
      for (let i = 0; i < 8; i++) {
        const angle = (i + .5) * Math.PI / 4;
        const point = [outer * Math.cos(angle), outer * Math.sin(angle)];
        if (i) shape.lineTo(...point); else shape.moveTo(...point);
      }
      shape.closePath();
    } else shape.absarc(0, 0, outer, 0, Math.PI * 2, false);
    const hole = new THREE.Path();
    hole.absarc(0, 0, inner, 0, Math.PI * 2, true);
    shape.holes.push(hole);
    const geometry = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 24 });
    geometry.translate(0, 0, -depth / 2);
    return geometry;
  };
  const ring = (outer, inner, depth, position, material, parent, name, detail, polygon = false) => {
    const value = mesh(ringGeometry(outer, inner, depth, polygon), material, parent, name, position, detail);
    value.rotation.y = Math.PI / 2;
    return value;
  };
  const instancesFor = (geometry, material, transforms, parent, name, detail) => {
    geometries.add(geometry);
    const value = new THREE.InstancedMesh(geometry, material, transforms.length);
    const transform = new THREE.Object3D();
    transforms.forEach(({ position, rotation = [0, 0, 0], scale = [1, 1, 1], quaternion }, index) => {
      transform.position.set(...position);
      transform.rotation.set(...rotation);
      if (quaternion) transform.quaternion.copy(quaternion);
      transform.scale.set(...scale);
      transform.updateMatrix();
      value.setMatrixAt(index, transform.matrix);
    });
    instances.add(value);
    return register(value, parent, name, detail);
  };
  const bolts = (positions, parent, name, axis = "y") => instancesFor(
    new THREE.CylinderGeometry(.008, .008, .012, 6), M.polished,
    positions.map((position) => ({ position, rotation: axis === "x" ? [0, 0, Math.PI / 2] : axis === "z" ? [Math.PI / 2, 0, 0] : [0, 0, 0] })),
    parent, name, "fasteners"
  );
  const cable = (points, radius, parent, name, detail) => {
    const curve = new THREE.CatmullRomCurve3(points.map((point) => new THREE.Vector3(...point)), false, "centripetal");
    return mesh(new THREE.TubeGeometry(curve, Math.max(18, points.length * 8), radius, 8, false), M.rubber, parent, name, undefined, detail);
  };

  // Meja panjang, rangka logam, rak biru, dan empat caster (PDF 1–3).
  const frame = group("frame");
  box([3.72, .045, 1.29], [0, .27, 0], M.blue, frame, "Rak bawah");
  for (const x of [-1.78, 1.78]) for (const z of [-.60, .60]) {
    box([.07, 1.74, .07], [x, 1.13, z], M.steel, frame, "Rangka meja");
    const caster = group(`caster-${x}-${z}`, frame, [x, .085, z]);
    caster.userData.assembly = "Roda";
    caster.rotation.y = x < 0 ? -.28 : .22;
    cylinder(.082, .052, [0, 0, 0], M.rubber, caster, "Roda", "x", "tire");
    cylinder(.035, .058, [0, 0, 0], M.polished, caster, "Roda", "x", "hub");
    for (const side of [-.039, .039]) box([.014, .092, .078], [side, .065, -.005], M.steel, caster, "Roda", "fork");
    cylinder(.039, .035, [0, .126, -.017], M.polished, caster, "Roda", "y", "swivel");
    box([.13, .017, .12], [0, .153, -.017], M.steel, caster, "Roda", "mount");
    box([.045, .012, .064], [0, .065, .076], M.dark, caster, "Roda", "brake");
    bolts([[-.045, .166, -.055], [.045, .166, .025]], caster, "Roda");
  }
  for (const y of [.245, 1.965]) {
    for (const z of [-.60, .60]) box([3.62, .065, .06], [0, y, z], y > 1 ? M.blue : M.steel, frame, "Rangka meja");
    for (const x of [-1.78, 1.78]) box([.06, .065, 1.22], [x, y, 0], M.steel, frame, "Rangka meja");
  }
  for (const x of [-1.60, 1.60]) for (const z of [-.59, .59]) {
    const brace = box([.22, .12, .025], [x, 1.89, z], M.blue, frame, "Rangka meja", "corner-bracket");
    brace.rotation.z = x < 0 ? Math.PI / 5 : -Math.PI / 5;
  }
  const table = group("table");
  box([3.89, .075, 1.53], [0, TABLE_TOP - .0375, 0], M.wood, table, "Meja praktikum", "worktop");
  for (const z of [-.766, .766]) box([3.89, .025, .012], [0, 2.025, z], M.woodEdge, table, "Meja praktikum", "edge-band");
  box([3.45, .42, .025], [0, 1.76, -.59], M.steel, frame, "Rangka meja", "rear-apron");

  // Kabinet putih, kunci bundar, tiga lampu; kabinet kuning berpola tiga panel.
  const cabinet = group("cabinet", root, [-1.20, 1.025, .015]);
  box([1.1, 1.46, 1.14], [0, 0, 0], M.white, cabinet, "Panel kontrol listrik", "enclosure");
  box([1.055, 1.415, .025], [0, 0, .584], M.white, cabinet, "Panel kontrol listrik", "door");
  for (const x of [-.538, .538]) box([.008, 1.42, .004], [x, 0, .599], M.dark, cabinet, "Panel kontrol listrik", "door-seam");
  for (const y of [-.53, .53]) {
    cylinder(.027, .012, [-.43, y, .607], M.polished, cabinet, "Panel kontrol listrik", "z", "lock");
    box([.004, .021, .004], [-.43, y, .615], M.dark, cabinet, "Panel kontrol listrik", "key-slot");
    box([.024, .10, .025], [.55, y, .54], M.steel, cabinet, "Panel kontrol listrik", "hinge");
  }
  [M.red, M.amber, M.green].forEach((material, index) => {
    const x = -.15 + index * .17;
    cylinder(.031, .013, [x, .49, .606], M.polished, cabinet, "Indikator panel", "z", "bezel");
    cylinder(.022, .022, [x, .49, .62], material, cabinet, "Indikator panel", "z", "lens");
  });
  const storage = group("storage", root, [1.05, 1.065, 0]);
  box([1.40, 1.54, 1.19], [0, 0, 0], M.yellow, storage, "Kabinet kuning", "cabinet");
  for (const [y, height] of [[.535, .43], [.08, .43], [-.465, .61]]) {
    box([1.35, height, .018], [0, y, .606], M.yellow, storage, "Kabinet kuning", "front-panel");
  }
  for (const y of [-.15, .31, .76]) box([1.38, .008, .012], [0, y, .619], M.steel, storage, "Kabinet kuning", "panel-seam");

  // HMI miring di kiri dan kotak tombol kecil di depan ruang uji.
  const console = group("console", root, [-1.32, 2.16, .43]);
  console.rotation.x = -Math.PI / 3;
  box([.66, .32, .037], [0, 0, 0], M.steel, console, "Layar kontrol kipas", "housing");
  box([.58, .255, .009], [0, 0, .025], M.dark, console, "Layar kontrol kipas", "bezel");
  box([.51, .20, .005], [0, 0, .033], M.screen, console, "Layar kontrol kipas", "display");
  bolts([[-.306, -.134, .024], [.306, -.134, .024], [-.306, .134, .024], [.306, .134, .024]], console, "Layar kontrol kipas", "z");
  for (const x of [-1.60, -1.04]) {
    rod([x, 2.075, .29], [x, 2.30, .32], .009, M.steel, table, "Layar kontrol kipas");
    rod([x, 2.075, .29], [x, 2.075, .59], .009, M.steel, table, "Layar kontrol kipas");
  }
  box([.70, .015, .34], [-1.32, 2.068, .43], M.steel, table, "Layar kontrol kipas", "base");
  const switches = group("switches", root, [.23, 2.078, .51]);
  box([.27, .034, .22], [0, 0, 0], M.white, switches, "Sakelar kipas");
  for (const [x, material] of [[-.055, M.red], [.055, M.dark]]) {
    cylinder(.027, .017, [x, .025, 0], M.polished, switches, "Sakelar kipas");
    cylinder(.013, .066, [x, .065, 0], material, switches, "Sakelar kipas", "y", "switch-cap");
  }
  bolts([[-.112, .023, -.08], [.112, .023, .08]], switches, "Sakelar kipas");

  // Coaxial hollow shells. The closed radial cross-section forms wall thickness;
  // unlike a capped cylinder it never inserts a disc across the air passage.
  const tunnel = group("tunnel");
  const duct = (profile, thickness, material, name, detail) => {
    const points = [
      ...profile.map(([x, r]) => new THREE.Vector2(r + thickness, x)),
      ...[...profile].reverse().map(([x, r]) => new THREE.Vector2(r, x)),
      new THREE.Vector2(profile[0][1] + thickness, profile[0][0]),
    ];
    const value = mesh(new THREE.LatheGeometry(points, 64), material, tunnel, name, [0, AXIS_Y, 0], detail);
    value.rotation.z = -Math.PI / 2;
    return value;
  };
  duct(DUCT_PROFILE.slice(0, 6), .012, M.shell, "Corong masuk", "hollow-inlet");
  duct([[-.12, .37], [.6, .37]], .006, M.glass, "Ruang uji transparan", "test-chamber");
  duct(DUCT_PROFILE.slice(6, 10), .012, M.shell, "Saluran keluar", "hollow-contraction");
  duct(DUCT_PROFILE.slice(9), .012, M.shell, "Saluran keluar", "fan-housing");
  const flangeSpecs = [[-1.80, .62, .685, true], [-.12, .37, .423, true], [.6, .37, .423, true], [1.44, .305, .345, false], [1.79, .305, .33, false]];
  for (const [x, inner, outer, polygon] of flangeSpecs) {
    ring(outer, inner, .022, [x, AXIS_Y, 0], M.flange, tunnel, "Flensa dan pengikat", "flange", polygon);
    if (x > -1.7 && x < 1.79) ring(inner + .014, inner, .008, [x - .016, AXIS_Y, 0], M.rubber, tunnel, "Flensa dan pengikat", "gasket");
    // Polygon corners leave enough solid metal for each bolt.
    const radius = polygon ? outer * .946 : (inner + outer) / 2;
    bolts(Array.from({ length: 8 }, (_, i) => {
      const angle = (i + .5) * Math.PI / 4;
      return [x + .017, AXIS_Y + Math.cos(angle) * radius, Math.sin(angle) * radius];
    }), tunnel, "Flensa dan pengikat", "x");
  }
  for (const angle of [Math.PI / 4, 3 * Math.PI / 4, 5 * Math.PI / 4, 7 * Math.PI / 4]) {
    const y = AXIS_Y + .387 * Math.cos(angle), z = .387 * Math.sin(angle);
    rod([-.12, y, z], [.6, y, z], .006, M.steel, tunnel, "Flensa dan pengikat", "tie-rod");
  }

  // Inlet wire mesh visible in the sectional PDF. Real gaps remain between wires.
  ring(.619, .603, .018, [-1.767, AXIS_Y, 0], M.dark, tunnel, "Kisi corong masuk", "screen-rim");
  const wires = [];
  for (let i = -13; i <= 13; i++) {
    const offset = i * .044, half = Math.sqrt(.602 ** 2 - offset ** 2);
    wires.push({ position: [-1.765, AXIS_Y + offset, 0], rotation: [Math.PI / 2, 0, 0], scale: [.0018, half * 2, .0018] });
    wires.push({ position: [-1.757, AXIS_Y, offset], scale: [.0018, half * 2, .0018] });
  }
  instancesFor(new THREE.CylinderGeometry(1, 1, 1, 6), M.dark, wires, tunnel, "Kisi corong masuk", "wire-mesh");

  // Two sheet-metal saddles; curved top follows the duct instead of penetrating it.
  for (const [x, radius] of [[-.45, .37], [1.08, flowRadius(1.08)]]) {
    const support = group(`support-${x}`);
    support.userData.assembly = "Penyangga saluran";
    box([.28, .022, .54], [x, TABLE_TOP + .011, 0], M.flange, support, "Penyangga saluran", "foot");
    const shape = new THREE.Shape();
    shape.moveTo(-.235, TABLE_TOP + .022);
    shape.lineTo(.235, TABLE_TOP + .022);
    const contact = radius + .012;
    for (let i = 0; i <= 24; i++) {
      const z = .235 - .47 * i / 24;
      shape.lineTo(z, AXIS_Y - Math.sqrt(contact ** 2 - z ** 2));
    }
    shape.closePath();
    const geometry = new THREE.ExtrudeGeometry(shape, { depth: .024, bevelEnabled: false });
    geometry.translate(0, 0, -.012);
    const saddle = mesh(geometry, M.cyan, support, "Penyangga saluran", [x, 0, 0], "saddle");
    saddle.rotation.y = Math.PI / 2;
    for (const side of [-.18, .18]) rod([x - .10, TABLE_TOP + .02, side], [x, AXIS_Y - radius - .012, side * .4], .012, M.flange, support, "Penyangga saluran", "brace");
    bolts([-.095, .095].flatMap((dx) => [-.21, .21].map((z) => [x + dx, TABLE_TOP + .029, z])), support, "Penyangga saluran");
  }

  // Miniature horizontal-axis turbine with fixed nacelle, mast, and tail (PDF 2/3).
  const turbine = group("turbine");
  cylinder(.098, .022, [.27, 2.344, 0], M.polished, turbine, "Dudukan turbin", "y", "base");
  cylinder(.021, .30, [.27, 2.505, 0], M.steel, turbine, "Dudukan turbin", "y", "mast");
  cylinder(.033, .028, [.27, 2.632, 0], M.polished, turbine, "Dudukan turbin", "y", "collar");
  bolts([0, 1, 2, 3].map((i) => [.27 + Math.cos(i * Math.PI / 2) * .068, 2.362, Math.sin(i * Math.PI / 2) * .068]), turbine, "Dudukan turbin");
  cylinder(.038, .13, [.265, AXIS_Y, 0], M.white, turbine, "Generator turbin", "x", "nacelle");
  for (const x of [.207, .323]) cylinder(.040, .009, [x, AXIS_Y, 0], M.polished, turbine, "Generator turbin", "x", "end-cap");
  cylinder(.011, .043, [.19, AXIS_Y, 0], M.steel, turbine, "Generator turbin", "x", "shaft");
  box([.06, .025, .058], [.27, 2.643, 0], M.dark, turbine, "Generator turbin", "mount");
  rod([.328, AXIS_Y, 0], [.51, AXIS_Y - .015, 0], .008, M.steel, turbine, "Ekor turbin", "tail-boom");
  const tailShape = new THREE.Shape();
  tailShape.moveTo(.456, -.011);
  tailShape.lineTo(.555, .034);
  tailShape.lineTo(.555, -.053);
  tailShape.lineTo(.491, -.043);
  tailShape.closePath();
  const tailGeometry = new THREE.ExtrudeGeometry(tailShape, { depth: .008, bevelEnabled: false });
  mesh(tailGeometry, M.white, turbine, "Ekor turbin", [0, AXIS_Y, -.004], "tail-vane");
  cable([[.31, 2.657, -.025], [.298, 2.58, -.029], [.294, 2.40, -.027], [.25, 2.345, -.07]], .004, turbine, "Kabel instrumen", "generator-cable");
  // Unlabelled bent probe in the reference: placement is illustrative, not a sensor calibration.
  rod([-.065, 2.365, .11], [-.065, 2.49, .11], .007, M.steel, turbine, "Probe ruang uji");
  rod([-.065, 2.49, .11], [.005, 2.49, .11], .007, M.steel, turbine, "Probe ruang uji");
  cylinder(.018, .038, [.015, 2.49, .11], M.polished, turbine, "Probe ruang uji", "x", "probe-head");
  cable([[.004, 2.48, .115], [-.08, 2.46, .14], [-.13, 2.36, .16], [-.19, 2.29, .18], [-.31, 2.16, .23], [-.43, 2.065, .27]], .005, turbine, "Kabel instrumen", "probe-cable");
  cable([[-1.31, 2.08, .31], [-1.47, 2.07, .13], [-1.52, 2.075, -.70], [-1.53, 1.93, -.79], [-1.50, 1.61, -.60]], .006, table, "Kabel instrumen", "console-cable");

  // Closed swept/pitched blade sections; both rotors turn about x, never about the mast.
  const bladeGeometry = (stations) => {
    const positions = [], indices = [], sides = 12;
    for (const [radius, chord, sweep, pitch] of stations) for (let i = 0; i < sides; i++) {
      const angle = i / sides * Math.PI * 2;
      const z = Math.cos(angle) * chord / 2;
      const x = Math.sin(angle) * chord * .075;
      positions.push(x * Math.cos(pitch) + z * Math.sin(pitch), radius, sweep + z * Math.cos(pitch) - x * Math.sin(pitch));
    }
    for (let row = 0; row < stations.length - 1; row++) for (let i = 0; i < sides; i++) {
      const a = row * sides + i, b = row * sides + (i + 1) % sides, c = a + sides, d = b + sides;
      indices.push(a, b, c, b, d, c);
    }
    for (let i = 1; i < sides - 1; i++) {
      indices.push(0, i + 1, i);
      const end = (stations.length - 1) * sides;
      indices.push(end, end + i, end + i + 1);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return geometry;
  };
  const rotor = (key, x, radius, count, material, stations, name) => {
    const value = group(key, root, [x, AXIS_Y, 0]);
    cylinder(radius * .17, .05, [0, 0, 0], M.polished, value, name, "x", "rotating-hub", 32, true);
    const geometry = bladeGeometry(stations);
    for (let i = 0; i < count; i++) {
      const blade = mesh(geometry, material, value, name, undefined, "blade", true);
      blade.rotation.x = i * Math.PI * 2 / count;
    }
    const pickMaterial = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });
    materials.add(pickMaterial);
    // Stable bounds/raycast target around moving blades. It has no visible surface.
    cylinder(radius + .004, .06, [x, AXIS_Y, 0], pickMaterial, root, name, "x", "selection-disc", 48);
    return value;
  };
  const turbineRotor = rotor("turbineRotor", TURBINE_X, TURBINE_RADIUS, 3, M.blade, [
    [.035, .031, 0, .48], [.07, .073, .003, .43], [.13, .067, .009, .33],
    [.21, .044, .016, .23], [.29, .021, .021, .14], [.312, .005, .021, .1],
  ], "Turbin angin");
  const spinner = mesh(new THREE.ConeGeometry(.035, .052, 32), M.white, turbineRotor, "Turbin angin", [-.045, 0, 0], "spinner", true);
  spinner.rotation.z = Math.PI / 2;
  const fanRotor = rotor("fanRotor", FAN_X, FAN_RADIUS, 7, M.dark, [
    [.04, .047, 0, .7], [.10, .10, .012, .62], [.18, .112, .027, .48],
    [.248, .07, .04, .37], [.271, .026, .044, .30],
  ], "Kipas saluran keluar");
  const fan = group("fanFixed");
  cylinder(.068, .15, [1.51, AXIS_Y, 0], M.steel, fan, "Motor kipas", "x", "motor");
  cylinder(.072, .012, [1.438, AXIS_Y, 0], M.dark, fan, "Motor kipas", "x", "motor-cap");
  for (let i = 0; i < 3; i++) {
    const angle = i * Math.PI * 2 / 3;
    rod([1.48, AXIS_Y, 0], [1.48, AXIS_Y + .301 * Math.cos(angle), .301 * Math.sin(angle)], .009, M.steel, fan, "Motor kipas", "motor-strut");
  }
  // Guard is downstream of the fan; rotating blades stay entirely inside the tube.
  const guardX = 1.802;
  for (const radius of [.085, .145, .205, .27, .306]) {
    const value = mesh(new THREE.TorusGeometry(radius, .0035, 6, 64), M.polished, fan, "Pelindung kipas", [guardX, AXIS_Y, 0], "guard-ring");
    value.rotation.y = Math.PI / 2;
  }
  for (let i = 0; i < 12; i++) {
    const angle = i * Math.PI / 6;
    rod([guardX, AXIS_Y, 0], [guardX, AXIS_Y + .306 * Math.cos(angle), .306 * Math.sin(angle)], .0028, M.steel, fan, "Pelindung kipas", "guard-spoke");
  }
  cylinder(.034, .009, [guardX, AXIS_Y, 0], M.polished, fan, "Pelindung kipas", "x", "guard-center");

  // One instanced overlay. Streamlines contract with the tunnel cross-section;
  // short tapered ends avoid particles poking through the tapered shell.
  const flowMaterial = new THREE.MeshBasicMaterial({ color: "#25b9de", transparent: true, opacity: .76, depthWrite: false });
  materials.add(flowMaterial);
  const flowGeometry = new THREE.BoxGeometry(1, 1, 1);
  geometries.add(flowGeometry);
  const streaks = new THREE.InstancedMesh(flowGeometry, flowMaterial, STREAK_COUNT);
  streaks.name = "airflow";
  streaks.userData.noBounds = true;
  streaks.frustumCulled = false;
  streaks.renderOrder = 1;
  instances.add(streaks);
  root.add(streaks);
  const hash = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
  const seeds = Array.from({ length: STREAK_COUNT }, (_, i) => ({ phase: (i + .5) / STREAK_COUNT, angle: hash(i + 1) * Math.PI * 2, spread: .28 + hash(i + 101) * .48 }));
  const transform = new THREE.Object3D();
  let travel = 0;
  const target = { fan: 0, turbine: 0, ductTransparent: false, showFlow: true };
  const shown = { fan: 0, turbine: 0 };
  const lowPriorityParts = new Set(["Ruang uji transparan"]);
  const updateFlow = () => {
    streaks.count = target.showFlow && shown.fan > .001 ? Math.max(5, Math.ceil(STREAK_COUNT * shown.fan)) : 0;
    streaks.visible = streaks.count > 0;
    for (let i = 0; i < streaks.count; i++) {
      const seed = seeds[i];
      const along = (seed.phase * FLOW_SPAN + travel) % FLOW_SPAN;
      const x = FLOW_FROM + along;
      const radius = Math.min(flowRadius(x - .11), flowRadius(x + .11)) * seed.spread;
      const fade = smooth(along / .22) * smooth((FLOW_SPAN - along) / .22);
      transform.position.set(x, AXIS_Y + radius * Math.cos(seed.angle), radius * Math.sin(seed.angle));
      transform.scale.set(.21 * fade, .009 * fade, .009 * fade);
      transform.updateMatrix();
      streaks.setMatrixAt(i, transform.matrix);
    }
    streaks.instanceMatrix.needsUpdate = true;
  };
  const applyShown = () => {
    M.screen.emissiveIntensity = shown.fan > .001 ? .18 + .35 * shown.fan : 0;
    updateFlow();
  };
  const setState = (next, snap = false) => {
    if (!next) return;
    for (const key of ["fan", "turbine"]) if (key in next) target[key] = clamp(next[key], 0, 1);
    if ("showFlow" in next) target.showFlow = enabled(next.showFlow);
    if ("ductTransparent" in next) target.ductTransparent = enabled(next.ductTransparent);
    if (M.shell.transparent !== target.ductTransparent) {
      M.shell.transparent = target.ductTransparent;
      M.shell.opacity = target.ductTransparent ? .13 : 1;
      M.shell.depthWrite = !target.ductTransparent;
      M.shell.needsUpdate = true;
      for (const name of ["Corong masuk", "Saluran keluar"]) {
        if (target.ductTransparent) lowPriorityParts.add(name); else lowPriorityParts.delete(name);
        for (const value of parts.get(name)) {
          value.castShadow = value.receiveShadow = !target.ductTransparent;
          value.renderOrder = target.ductTransparent ? 2 : 0;
        }
      }
    }
    if (snap || reducedMotion) { shown.fan = target.fan; shown.turbine = target.turbine; }
    applyShown();
  };
  const tick = (elapsed) => {
    const dt = clamp(elapsed, 0, .1);
    if (!reducedMotion) {
      for (const [key, rate] of [["fan", 3], ["turbine", 2]]) {
        shown[key] += (target[key] - shown[key]) * (1 - Math.exp(-dt * rate));
        if (Math.abs(target[key] - shown[key]) < .001) shown[key] = target[key];
      }
      fanRotor.rotation.x = (fanRotor.rotation.x - dt * shown.fan * OMEGA_FAN) % (Math.PI * 2);
      turbineRotor.rotation.x = (turbineRotor.rotation.x - dt * shown.turbine * OMEGA_TURBINE) % (Math.PI * 2);
      travel = (travel + dt * 2.1 * shown.fan) % FLOW_SPAN;
    }
    applyShown();
  };
  const busy = () => !reducedMotion && (shown.fan > .001 || shown.turbine > .001 || Math.abs(target.fan - shown.fan) > .001 || Math.abs(target.turbine - shown.turbine) > .001);
  const meshesFor = (name, hitMesh) => {
    if (hitMesh && ["Roda", "Penyangga saluran"].includes(name)) {
      let owner = hitMesh.parent;
      while (owner && owner.userData.assembly !== name) owner = owner.parent;
      if (owner) return (parts.get(name) || []).filter((value) => {
        for (let parent = value.parent; parent; parent = parent.parent) if (parent === owner) return true;
        return false;
      });
    }
    return parts.get(name) || [];
  };
  let disposed = false;
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    geometries.forEach((value) => value.dispose());
    materials.forEach((value) => value.dispose());
    textures.forEach((value) => value.dispose());
    instances.forEach((value) => value.dispose());
  };
  setState({}, true);
  return {
    root, parts, pickables, groups, turbineRotor, fanRotor, streaks,
    setState, tick, busy, meshesFor, dispose, lowPriorityParts, dynamicParts: new Set(),
  };
}
