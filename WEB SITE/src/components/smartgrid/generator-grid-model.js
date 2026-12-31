import { CLUSTER_IDS, GENERATOR_NODES } from '../../lib/generator-grid.js';

export function createGeneratorGridModel(THREE) {
  const root = new THREE.Group(); root.name = 'Three independent ESP32 generator clusters';
  const anchors = new Map(), generators = new Map(), pickables = [];
  const mat = color => new THREE.MeshLambertMaterial({ color });
  const metal = mat('#adcad4'), dark = mat('#203c4b'), blue = mat('#17517d'), water = mat('#3cb7d5');
  const white = mat('#ebf1ef'), gold = mat('#c9a268'), green = mat('#3b8380');
  const boxGeo = new THREE.BoxGeometry(1, 1, 1), cylinderGeo = new THREE.CylinderGeometry(1, 1, 1, 12);
  function box(parent, position, size, material) {
    const mesh = new THREE.Mesh(boxGeo, material); mesh.position.set(...position); mesh.scale.set(...size); parent.add(mesh); return mesh;
  }
  function cylinder(parent, position, size, material, horizontal = false) {
    const mesh = new THREE.Mesh(cylinderGeo, material); mesh.position.set(...position); mesh.scale.set(...size);
    if (horizontal) mesh.rotation.x = Math.PI / 2;
    parent.add(mesh); return mesh;
  }
  function solar(group) {
    for (const x of [-0.67, 0.67]) box(group, [x, 0.37, 0], [0.08, 0.65, 0.8], metal);
    const panel = new THREE.Group(); panel.position.set(0, 0.86, 0); panel.rotation.x = -0.28; group.add(panel);
    box(panel, [0, 0, 0], [1.95, 0.12, 1.22], metal);
    for (let x = 0; x < 4; x++) for (let z = 0; z < 2; z++) box(panel, [-0.72 + x * 0.48, 0.075, -0.3 + z * 0.6], [0.44, 0.035, 0.55], blue);
    box(group, [0.82, 0.25, 0.65], [0.3, 0.45, 0.28], white);
  }
  function hydro(group) {
    box(group, [0, 0.16, 0], [1.7, 0.25, 1.1], metal);
    cylinder(group, [-0.35, 0.62, 0], [0.48, 0.65, 0.48], green, true);
    cylinder(group, [-0.35, 0.62, 0.36], [0.36, 0.08, 0.36], gold, true);
    for (let i = 0; i < 8; i++) {
      const blade = box(group, [-0.35, 0.62, 0.42], [0.09, 0.64, 0.05], dark); blade.rotation.z = i * Math.PI / 4;
    }
    cylinder(group, [-0.35, 0.62, 0.49], [0.12, 0.12, 0.12], metal, true);
    box(group, [0.28, 0.59, 0], [0.42, 0.12, 0.12], gold);
    cylinder(group, [0.62, 0.59, 0], [0.28, 0.65, 0.28], blue, true);
    cylinder(group, [-0.75, 0.87, -0.25], [0.13, 0.9, 0.13], water);
    box(group, [-0.5, 1.27, -0.25], [0.65, 0.18, 0.2], water);
  }
  function wind(group) {
    cylinder(group, [0, 0.15, 0], [0.5, 0.18, 0.5], metal);
    cylinder(group, [0, 1.12, 0], [0.09, 1.85, 0.09], white);
    box(group, [0, 2.08, -0.12], [0.35, 0.3, 0.6], white);
    const rotor = new THREE.Group(); rotor.position.set(0, 2.08, 0.23); group.add(rotor);
    for (let i = 0; i < 3; i++) {
      const arm = new THREE.Group(); arm.rotation.z = i * Math.PI * 2 / 3; rotor.add(arm);
      const blade = box(arm, [0.04, 0.45, 0], [0.16, 0.84, 0.055], white); blade.rotation.z = -0.1;
    }
    cylinder(rotor, [0, 0, 0.04], [0.16, 0.2, 0.16], gold, true);
  }
  // Draw support surfaces first in the SVG fallback; large triangles must not
  // hide the smaller generators when centroid sorting lacks a depth buffer.
  box(root, [0, 0.08, 0], [11.3, 0.16, 14.1], dark).renderOrder = -20;
  for (const [index, id] of CLUSTER_IDS.entries()) {
    const x = (index - 1) * 3.65;
    box(root, [x, 0.21, 0], [3.35, 0.1, 13.65], mat('#2b4b5d')).renderOrder = -10;
    const label = new THREE.Object3D(); label.position.set(x, 0.5, -6.45); root.add(label); anchors.set(id, label);
    for (const [j, node] of GENERATOR_NODES.filter(n => n.cluster === id).entries()) {
      const group = new THREE.Group(); group.name = node.id; group.position.set(x, 0.32, -4.2 + j * 4.2); root.add(group);
      const heatMaterial = new THREE.MeshBasicMaterial({ color: '#64748b' });
      const plate = box(group, [0, 0, 0], [2.85, 0.1, 2.35], heatMaterial); plate.renderOrder = -2;
      box(group, [0, 0.07, 0], [2.65, 0.07, 2.15], dark).renderOrder = -1;
      if (node.key === 'plts') solar(group); else if (node.key === 'pltmh') hydro(group); else wind(group);
      const indicator = cylinder(group, [1.12, 0.17, 0.83], [0.1, 0.1, 0.1], new THREE.MeshBasicMaterial({ color: '#64748b' }));
      const outline = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(2.95, 0.2, 2.45)), new THREE.LineBasicMaterial({ color: '#d3fff4' }));
      outline.visible = false; group.add(outline);
      group.traverse(object => { if (object.isMesh) { object.userData.generatorId = node.id; pickables.push(object); } });
      const anchor = new THREE.Object3D(); anchor.position.set(0, 0.16, 1.3); group.add(anchor); anchors.set(node.id, anchor);
      generators.set(node.id, { group, plate, heatMaterial, indicator, outline, kind: node.key });
    }
  }
  let disposed = false;
  return { root, anchors, generators, pickables,
    setState(result, selected) {
      for (const node of result.nodes) {
        const generator = generators.get(node.id); if (!generator) continue;
        generator.heatMaterial.color.set(node.heatColor);
        generator.indicator.material.color.set(!node.available ? '#64748b' : node.status === 2 ? '#ef4444' : node.status === 1 ? '#7ce6be' : '#64748b');
        generator.outline.visible = node.id === selected;
      }
    },
    dispose() {
      if (disposed) return; disposed = true;
      const geometries = new Set(), materials = new Set();
      root.traverse(object => { if (object.geometry) geometries.add(object.geometry); if (object.material) materials.add(object.material); });
      geometries.forEach(value => value.dispose()); materials.forEach(value => value.dispose());
    },
  };
}
