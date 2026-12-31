import { VIRTUAL_LOADS } from '../../lib/virtual-grid.js';

// The same geometry can be rendered with WebGL or projected as vector SVG.
export function createVirtualGridModel(THREE) {
  const root = new THREE.Group(); root.name = 'Virtual parallel load bank';
  const pickables = [], loads = new Map(), anchors = new Map();
  const material = color => new THREE.MeshLambertMaterial({ color });
  const navy = material('#284655'), metal = material('#8aa8b8'), dark = material('#132f3d');
  const ceramic = material('#edf4f2'), copper = material('#c88954');
  const boxGeometry = new THREE.BoxGeometry(1, 1, 1);
  const cylinderGeometry = new THREE.CylinderGeometry(1, 1, 1, 8);
  const addBox = (parent, position, size, mat) => {
    const mesh = new THREE.Mesh(boxGeometry, mat); mesh.position.set(...position); mesh.scale.set(...size); parent.add(mesh); return mesh;
  };
  const wire = (parent, points, color) => {
    const geometry = new THREE.BufferGeometry().setFromPoints(points.map(p => new THREE.Vector3(...p)));
    const line = new THREE.Line(geometry, new THREE.LineBasicMaterial({ color, linewidth: 2 }));
    parent.add(line); return line;
  };
  addBox(root, [0, 0.12, 0], [10.4, 0.24, 6.5], navy);
  addBox(root, [0, 0.255, 0], [10.1, 0.03, 6.2], dark);
  // DC bus rails at the front, with separate positive and return branches.
  addBox(root, [0, 0.36, 2.7], [9.3, 0.1, 0.1], copper);
  addBox(root, [0, 0.36, 2.95], [9.3, 0.1, 0.1], metal);
  for (const [index, cluster] of ['A', 'B', 'C'].entries()) {
    const x = (index - 1) * 3.25;
    addBox(root, [x, 0.32, -0.2], [3, 0.1, 5.1], navy);
    const positive = x - 1.23, negative = x + 1.23;
    wire(root, [[positive, 0.44, 2.7], [positive, 0.44, -2.3]], '#d8996b');
    wire(root, [[negative, 0.44, 2.95], [negative, 0.44, -2.3]], '#8eb8cc');
    const clusterMarker = new THREE.Object3D(); clusterMarker.position.set(x, 2.1, -2.95); root.add(clusterMarker); anchors.set(cluster, clusterMarker);
    for (const [j, definition] of VIRTUAL_LOADS.filter(load => load.cluster === cluster).entries()) {
      const z = -1.6 + j * 1.48;
      const group = new THREE.Group(); group.name = definition.id; group.position.set(x, 0.4, z); root.add(group);
      addBox(group, [0, 0.07, 0], [2.12, 0.14, 1.05], metal);
      addBox(group, [0, 0.2, 0], [1.92, 0.15, 0.88], dark);
      const heatMaterial = new THREE.MeshBasicMaterial({ color: '#64748b' });
      const resistor = addBox(group, [0, 0.43, 0], [1.55, 0.35, 0.65], heatMaterial);
      // Six longitudinal cooling ribs and two ceramic terminal caps.
      for (let k = 0; k < 6; k++) addBox(group, [0, 0.64, -0.28 + k * 0.112], [1.55, 0.08, 0.035], heatMaterial);
      for (const side of [-1, 1]) {
        addBox(group, [side * 0.88, 0.43, 0], [0.19, 0.28, 0.7], ceramic);
        const terminal = new THREE.Mesh(cylinderGeometry, copper);
        terminal.position.set(side * 0.95, 0.65, 0); terminal.scale.set(0.075, 0.18, 0.075); group.add(terminal);
        const connection = wire(root, [[side < 0 ? positive : negative, 0.44, z], [x + side * 0.95, 0.44, z], [x + side * 0.95, 1.05, z]], side < 0 ? '#d8996b' : '#8eb8cc');
        connection.userData.loadId = definition.id; connection.userData.terminal = side < 0 ? 'positive' : 'return';
      }
      const indicator = addBox(group, [0.9, 0.26, 0.42], [0.12, 0.07, 0.12], new THREE.MeshBasicMaterial({ color: '#64748b' }));
      const outline = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(2.2, 0.8, 1.13)), new THREE.LineBasicMaterial({ color: '#f7fafc', linewidth: 2 }));
      outline.position.y = 0.38; outline.visible = false; group.add(outline);
      group.traverse(object => { if (object.isMesh) { object.userData.loadId = definition.id; pickables.push(object); } });
      const label = new THREE.Object3D(); label.position.set(0, 0.93, 0); group.add(label); anchors.set(definition.id, label);
      loads.set(definition.id, { group, resistor, heatMaterial, indicator, outline });
    }
  }
  let disposed = false;
  return { root, pickables, loads, anchors,
    setState(result, selectedId) {
      for (const reading of result.loads) {
        const load = loads.get(reading.id); if (!load) continue;
        load.heatMaterial.color.set(reading.color);
        load.indicator.material.color.set(reading.energized ? '#7ce6be' : '#64748b');
        load.outline.visible = reading.id === selectedId;
      }
    },
    dispose() {
      if (disposed) return; disposed = true;
      const geometries = new Set(), materials = new Set();
      root.traverse(object => { if (object.geometry) geometries.add(object.geometry); if (object.material) materials.add(object.material); });
      geometries.forEach(geometry => geometry.dispose()); materials.forEach(mat => mat.dispose());
    },
  };
}
