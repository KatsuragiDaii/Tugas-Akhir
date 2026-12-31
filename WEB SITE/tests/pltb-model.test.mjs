import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { createWindModel, WIND_CAMERA, WIND_INLET_CAMERA, WIND_OUTLET_CAMERA } from "../src/components/simulator/wind-model.js";

const near = (a, b, message) => assert.ok(Math.abs(a - b) < 1e-6, message ?? `${a} != ${b}`);
const withModel = (run, options) => {
  const model = createWindModel(THREE, options);
  try { run(model); } finally { model.dispose(); }
};
const visible = (object) => {
  for (let parent = object; parent; parent = parent.parent) if (!parent.visible) return false;
  return true;
};
const vertices = (object) => {
  const result = [], position = object.geometry.getAttribute("position");
  for (let i = 0; i < position.count; i++) result.push(new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(object.matrixWorld));
  return result;
};

test("inspection modes retain one complete apparatus with every physical component attached", () => withModel((model) => {
  const groups = Object.values(model.groups), parents = groups.map((group) => group.parent);
  for (const state of [{}, { ductTransparent: true, fan: 1 }, { showFlow: false }, { ductTransparent: false, turbine: .6 }]) {
    model.setState(state, true);
    groups.forEach((group, i) => { assert.equal(group.parent, parents[i]); assert.ok(visible(group)); });
    assert.ok(model.pickables.every(visible));
    for (const name of ["Corong masuk", "Ruang uji transparan", "Saluran keluar", "Turbin angin", "Ekor turbin", "Motor kipas", "Panel kontrol listrik", "Kabinet kuning", "Meja praktikum"]) assert.ok(model.meshesFor(name).length);
  }
  for (const camera of [WIND_CAMERA, WIND_INLET_CAMERA, WIND_OUTLET_CAMERA]) assert.equal(camera.fit, true);
}));

test("four casters meet the ground and selection groups an entire individual caster", () => withModel((model) => {
  model.root.updateMatrixWorld(true);
  const tires = model.parts.get("Roda").filter((value) => value.userData.detail === "tire");
  assert.equal(tires.length, 4);
  for (const tire of tires) {
    const bounds = new THREE.Box3().setFromObject(tire);
    assert.ok(bounds.min.y >= 0 && bounds.min.y < .006);
    const selected = model.meshesFor("Roda", tire);
    assert.ok(selected.length > 5);
    assert.equal(selected.filter((value) => value.userData.detail === "tire").length, 1);
    assert.ok(selected.every((value) => value.parent === tire.parent));
  }
  assert.ok(model.groups.cabinet.position.x < model.groups.storage.position.x);
}));

test("hollow shells and annular flanges leave an uninterrupted air passage", () => withModel((model) => {
  model.root.updateMatrixWorld(true);
  const shells = ["Corong masuk", "Ruang uji transparan", "Saluran keluar", "Flensa dan pengikat"].flatMap((name) => model.parts.get(name));
  for (const [dy, z] of [[0, 0], [.18, .12], [-.18, -.12]]) {
    const ray = new THREE.Raycaster(new THREE.Vector3(-3, 2.68 + dy, z), new THREE.Vector3(1, 0, 0));
    assert.equal(ray.intersectObjects(shells, false).length, 0, "a cap or flange blocks the air passage");
  }
  const chamber = model.parts.get("Ruang uji transparan")[0];
  const bounds = new THREE.Box3().setFromObject(chamber);
  near(bounds.min.x, -.12);
  near(bounds.max.x, .6);
  const ray = new THREE.Raycaster(new THREE.Vector3(.4, 2.68, 2), new THREE.Vector3(0, 0, -1));
  assert.ok(ray.intersectObject(chamber).length > 0, "the transparent chamber still has a physical wall");
}));

test("turbine and fan blades stay inside their own chambers throughout a full rotation", () => withModel((model) => {
  for (let step = 0; step < 12; step++) {
    for (const [rotor, xMin, xMax, radius] of [[model.turbineRotor, -.12, .6, .37], [model.fanRotor, 1.44, 1.79, .305]]) {
      rotor.rotation.x = step * Math.PI / 6;
      model.root.updateMatrixWorld(true);
      for (const object of rotor.children) for (const vertex of vertices(object)) {
        assert.ok(vertex.x > xMin && vertex.x < xMax, `${rotor.name} protrudes from its housing`);
        assert.ok(Math.hypot(vertex.y - 2.68, vertex.z) < radius - .015, `${rotor.name} touches the duct wall`);
      }
    }
  }
  assert.equal(model.turbineRotor.children.filter((value) => value.userData.detail === "blade").length, 3);
  const fanBounds = new THREE.Box3().setFromObject(model.fanRotor);
  const guardBounds = new THREE.Box3().setFromObject(model.parts.get("Pelindung kipas")[0]);
  assert.ok(fanBounds.max.x < guardBounds.min.x);
}));

test("fan speed and measured turbine rotation remain independent", () => withModel((model) => {
  model.setState({ fan: 1, turbine: 0 }, true);
  model.tick(1 / 60);
  assert.notEqual(model.fanRotor.rotation.x, 0);
  near(model.turbineRotor.rotation.x, 0);
  assert.ok(model.streaks.count > 0);
  model.setState({ fan: 0, turbine: .7 }, true);
  const fanBefore = model.fanRotor.rotation.x;
  model.tick(1 / 60);
  near(model.fanRotor.rotation.x, fanBefore);
  assert.notEqual(model.turbineRotor.rotation.x, 0);
  assert.equal(model.streaks.visible, false);
}));

test("stationary mast, tail, generator, and guard do not rotate with either rotor", () => withModel((model) => {
  model.root.updateMatrixWorld(true);
  const fixed = ["Dudukan turbin", "Ekor turbin", "Generator turbin", "Pelindung kipas", "Motor kipas"].flatMap((name) => model.parts.get(name));
  const matrices = fixed.map((object) => object.matrixWorld.clone());
  model.setState({ fan: .8, turbine: .5 }, true);
  model.tick(.1);
  model.root.updateMatrixWorld(true);
  fixed.forEach((object, index) => assert.ok(object.matrixWorld.equals(matrices[index])));
  for (const rotor of [model.turbineRotor, model.fanRotor]) {
    near(rotor.rotation.y, 0); near(rotor.rotation.z, 0);
    assert.notEqual(rotor.rotation.x, 0);
  }
}));

test("transparent shells are reversible and let equipment remain opaque and selectable", () => withModel((model) => {
  const shell = model.parts.get("Saluran keluar")[0];
  const motor = model.parts.get("Motor kipas")[0];
  model.setState({ ductTransparent: true }, true);
  assert.ok(shell.material.transparent && shell.material.opacity < .2);
  assert.equal(shell.material.depthWrite, false);
  assert.ok(model.lowPriorityParts.has("Saluran keluar"));
  assert.equal(motor.material.opacity, 1);
  assert.equal(motor.material.transparent, false);
  model.root.updateMatrixWorld(true);
  const ray = new THREE.Raycaster(new THREE.Vector3(.265, 2.68, 2), new THREE.Vector3(0, 0, -1));
  const hits = ray.intersectObjects(model.pickables, false);
  assert.equal(hits[0].object.userData.partName, "Ruang uji transparan");
  assert.equal(hits.find((hit) => !model.lowPriorityParts.has(hit.object.userData.partName)).object.userData.partName, "Generator turbin");
  model.setState({ ductTransparent: false }, true);
  assert.equal(shell.material.opacity, 1);
  assert.equal(shell.material.depthWrite, true);
  assert.equal(shell.castShadow, true);
  assert.equal(model.lowPriorityParts.has("Saluran keluar"), false);
}));

test("airflow travels toward the outlet and its inspection toggle leaves both rotors running", () => withModel((model) => {
  model.setState({ fan: 1, turbine: .6 }, true);
  const before = new THREE.Matrix4(), after = new THREE.Matrix4();
  model.streaks.getMatrixAt(12, before);
  model.tick(1 / 60);
  model.streaks.getMatrixAt(12, after);
  assert.ok(after.elements[12] > before.elements[12]);
  const positions = [model.fanRotor.rotation.x, model.turbineRotor.rotation.x];
  model.setState({ showFlow: false });
  model.tick(1 / 60);
  assert.equal(model.streaks.visible, false);
  assert.notEqual(model.fanRotor.rotation.x, positions[0]);
  assert.notEqual(model.turbineRotor.rotation.x, positions[1]);
  model.setState({ showFlow: true });
  assert.equal(model.streaks.visible, true);
}));

test("shutdown settles to zero without leaving an endless animation loop", () => withModel((model) => {
  model.setState({ fan: "1", turbine: "0.8" }, true);
  model.tick(.05);
  assert.equal(model.busy(), true);
  model.setState({ fan: 0, turbine: 0 });
  for (let i = 0; i < 420; i++) model.tick(1 / 60);
  assert.equal(model.busy(), false);
  assert.equal(model.streaks.count, 0);
  const before = [model.fanRotor.rotation.x, model.turbineRotor.rotation.x];
  model.tick(.1);
  assert.deepEqual([model.fanRotor.rotation.x, model.turbineRotor.rotation.x], before);
}));

test("nonfinite and negative inputs never contaminate rotor or flow transforms", () => withModel((model) => {
  for (const value of [NaN, Infinity, -Infinity, -2, "invalid", undefined]) {
    model.setState({ fan: value, turbine: value }, true);
    model.tick(value);
    assert.equal(model.busy(), false);
    assert.equal(model.streaks.visible, false);
    assert.ok(Number.isFinite(model.fanRotor.rotation.x));
    assert.ok(Number.isFinite(model.turbineRotor.rotation.x));
  }
}));

test("reduced motion displays active flow and screen status without continuous movement", () => withModel((model) => {
  model.setState({ fan: .7, turbine: .4 });
  const matrix = new THREE.Matrix4();
  model.streaks.getMatrixAt(0, matrix);
  const before = matrix.clone();
  model.tick(.1);
  model.streaks.getMatrixAt(0, matrix);
  assert.ok(matrix.equals(before));
  assert.equal(model.fanRotor.rotation.x, 0);
  assert.equal(model.turbineRotor.rotation.x, 0);
  assert.equal(model.busy(), false);
  assert.ok(model.streaks.visible);
  assert.ok(model.parts.get("Layar kontrol kipas").find((value) => value.userData.detail === "display").material.emissiveIntensity > 0);
}, { reducedMotion: true }));

test("shared geometry, textures, materials, and instancing resources are released exactly once", () => {
  const model = createWindModel(THREE), resources = new Set(), counts = new Map();
  model.root.traverse((object) => {
    if (object.geometry) resources.add(object.geometry);
    if (object.material) resources.add(object.material);
    if (object.material?.map) resources.add(object.material.map);
    if (object.isInstancedMesh) resources.add(object);
  });
  resources.forEach((resource) => resource.addEventListener("dispose", () => counts.set(resource, (counts.get(resource) || 0) + 1)));
  model.dispose(); model.dispose();
  for (const resource of resources) assert.equal(counts.get(resource), 1, `${resource.type || "texture"} must be released once`);
});
