import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { createHydroModel, TURBINES } from "../src/components/simulator/hydro-model.js";

const near = (a, b, message) => assert.ok(Math.abs(a - b) < 1e-6, message);
const withModel = (run, options) => {
  const model = createHydroModel(THREE, options);
  try { run(model); } finally { model.dispose(); }
};
const visible = (object) => {
  for (let parent = object; parent; parent = parent.parent) if (!parent.visible) return false;
  return true;
};
const keys = TURBINES.map((turbine) => turbine.key);
const off = Object.fromEntries(keys.map((key) => [key, false]));
const settle = (model) => { for (let i = 0; i < 180; i++) model.tick(1 / 60); };

test("one assembled apparatus retains all physical components in every inspection mode", () => withModel((model) => {
  const groups = Object.values(model.groups);
  const parents = groups.map((group) => group.parent);
  for (const state of [{}, { panelTransparent: true }, { showFlow: false, pump: 1, pelton: true }, { panelTransparent: false, showFlow: true }, { view: "rear" }]) {
    model.setState(state, true);
    groups.forEach((group, i) => { assert.equal(group.parent, parents[i]); assert.ok(visible(group)); });
    assert.ok(model.pickables.every(visible));
    for (const name of ["Pompa", "Reservoir", "Kabinet kontrol", "Rumah turbin", "Pipa utama", "Rangka", "Roda"]) assert.ok(model.meshesFor(name).length);
  }
}));

test("PDF arrangement has three box chambers, one inline chamber, rear tank and four supported casters", () => withModel((model) => {
  assert.deepEqual(model.turbines.map((t) => t.key), ["crossFlow", "pelton", "francis", "kaplan"]);
  const chambers = model.parts.get("Rumah turbin");
  assert.equal(chambers.filter((m) => m.userData.detail === "housing-kaplan").length, 1);
  assert.equal(chambers.filter((m) => m.userData.detail === "housing-lid").length, 6);
  const tires = model.parts.get("Roda").filter((m) => m.userData.detail === "tire");
  assert.equal(tires.length, 4);
  model.root.updateMatrixWorld(true);
  for (const tire of tires) {
    const bounds = new THREE.Box3().setFromObject(tire);
    assert.ok(bounds.min.y >= 0 && bounds.min.y < .01);
  }
  assert.ok(model.groups.pump.position.z < 0);
  assert.ok(model.groups.cabinet.position.x < model.turbines[0].x);
}));

test("each control key animates only its own rotor despite the changed physical order", () => withModel((model) => {
  for (const key of keys) {
    model.setState({ ...off, pump: .8, [key]: true }, true);
    const before = model.turbines.map((t) => t.rotor.rotation[t.axis]);
    model.tick(1 / 60);
    model.turbines.forEach((t, i) => {
      const change = Math.abs(t.rotor.rotation[t.axis] - before[i]);
      if (t.key === key) assert.ok(change > 0);
      else near(change, 0, `unexpected movement of ${t.key} while ${key} is on`);
    });
    assert.deepEqual(model.segments.filter((s) => s.mesh.visible).map((s) => s.id).sort(), model.segments.filter((s) => s.users.includes(key)).map((s) => s.id).sort());
  }
}));

test("pump alone and an open valve without pump produce no current or rotor motion", () => withModel((model) => {
  for (const state of [{ ...off, pump: 1 }, { ...Object.fromEntries(keys.map((key) => [key, true])), pump: 0 }]) {
    model.setState(state, true);
    const before = model.turbines.map((t) => t.rotor.rotation[t.axis]);
    model.tick(1 / 60);
    model.turbines.forEach((t, i) => near(t.rotor.rotation[t.axis], before[i]));
    assert.ok(model.segments.every((s) => !s.mesh.visible));
    assert.equal(model.busy(), false);
  }
}));

test("every water circuit connects from pump to its chamber and ends inside the open reservoir", () => withModel((model) => {
  const close = (a, b) => a.distanceTo(b) < 1e-6;
  const start = new THREE.Vector3(-.59, .47, -.44);
  for (const key of keys) {
    const remaining = model.segments.filter((s) => s.users.includes(key));
    let cursor = start;
    let count = 0;
    while (remaining.length) {
      const index = remaining.findIndex((s) => close(s.path.getPoint(0), cursor));
      assert.ok(index >= 0, `disconnected circuit for ${key} after ${count} segments`);
      cursor = remaining.splice(index, 1)[0].path.getPoint(1);
      count++;
    }
    assert.ok(cursor.x > -1.30 && cursor.x < 1.30);
    assert.ok(cursor.z > -.69 && cursor.z < -.12);
    assert.ok(cursor.y > .283 && cursor.y < .635, "return must end below the illustrative water surface, above the tank floor");
  }
  assert.equal(model.parts.get("Reservoir").filter((m) => m.userData.detail === "tank-wall").length, 4);
}));

test("supply/return pipes pass through real holes in the yellow panel", () => withModel((model) => {
  model.root.updateMatrixWorld(true);
  const panel = model.parts.get("Dinding belakang").find((m) => m.userData.detail === "perforated-backboard");
  const openings = TURBINES.flatMap((t) => [
    [t.x, t.key === "kaplan" ? 2.5 : 2.56],
    [t.x + (t.key === "kaplan" ? 0 : .12), .92],
  ]);
  for (const [x, y] of openings) {
    const ray = new THREE.Raycaster(new THREE.Vector3(x, y, 2), new THREE.Vector3(0, 0, -1));
    assert.equal(ray.intersectObject(panel).length, 0, `blocked pipe opening at ${x},${y}`);
  }
  assert.ok(new THREE.Raycaster(new THREE.Vector3(.15, 2.15, 2), new THREE.Vector3(0, 0, -1)).intersectObject(panel).length > 0);
}));

test("glass permits selection of the pump behind the rear reservoir wall", () => withModel((model) => {
  model.root.updateMatrixWorld(true);
  const ray = new THREE.Raycaster(new THREE.Vector3(-.76, .56, -3), new THREE.Vector3(0, 0, 1));
  const hits = ray.intersectObjects(model.pickables, false);
  assert.equal(hits[0].object.userData.partName, "Reservoir");
  assert.equal(hits.find((hit) => !model.lowPriorityParts.has(hit.object.userData.partName)).object.userData.partName, "Pompa");
}));

test("panel transparency leaves internal equipment solid and can be restored", () => withModel((model) => {
  const equipment = model.parts.get("Pompa")[0].material;
  const panel = model.parts.get("Dinding belakang").find((m) => m.userData.detail === "perforated-backboard");
  model.setState({ panelTransparent: true }, true);
  assert.ok(model.lowPriorityParts.has("Dinding belakang"));
  assert.ok(panel.material.transparent && panel.material.opacity < .2);
  assert.equal(panel.material.depthWrite, false);
  assert.equal(equipment.transparent, false);
  assert.equal(equipment.opacity, 1);
  model.setState({ panelTransparent: false }, true);
  assert.equal(panel.material.transparent, false);
  assert.equal(panel.material.opacity, 1);
  assert.equal(panel.material.depthWrite, true);
  assert.equal(model.lowPriorityParts.has("Dinding belakang"), false);
}));

test("hiding the flow overlay leaves operating state and physical pipes unchanged", () => withModel((model) => {
  model.setState({ pump: .5, francis: true, showFlow: false }, true);
  assert.ok(model.segments.every((s) => !s.mesh.visible));
  assert.ok(model.segments.filter((s) => s.shell).every((s) => visible(s.shell)));
  const rotor = model.turbines.find((t) => t.key === "francis").rotor;
  const before = rotor.rotation.y;
  model.tick(1 / 60);
  assert.notEqual(rotor.rotation.y, before);
  model.setState({ showFlow: true }, true);
  assert.ok(model.segments.find((s) => s.id === "francis-return").mesh.visible);
}));

test("state normalization handles device-like strings and stops after shutdown", () => withModel((model) => {
  model.setState({ pump: 1.5, pelton: "0", crossFlow: "1", kaplan: "false", francis: false }, true);
  assert.deepEqual(model.segments.filter((s) => s.mesh.visible && s.id.endsWith("-return")).map((s) => s.id), ["crossFlow-return"]);
  model.setState({ pump: NaN });
  settle(model);
  assert.equal(model.busy(), false);
  assert.ok(model.segments.every((s) => !s.mesh.visible));
  model.setState({ pump: -5, pelton: true }, true);
  assert.equal(model.busy(), false);
}));

test("reduced motion preserves status while avoiding continuous movement and rendering", () => withModel((model) => {
  model.setState({ pump: .7, kaplan: true });
  const before = model.turbines.map((t) => t.rotor.rotation[t.axis]);
  const offsets = model.segments.map((s) => s.texture.offset.x);
  model.tick(1 / 60);
  assert.deepEqual(model.turbines.map((t) => t.rotor.rotation[t.axis]), before);
  assert.deepEqual(model.segments.map((s) => s.texture.offset.x), offsets);
  assert.ok(model.segments.find((s) => s.id === "kaplan-return").mesh.visible);
  assert.equal(model.busy(), false);
}, { reducedMotion: true }));

test("switching turbines has no overlapping rotation or residual flow on the previous branch", () => withModel((model) => {
  model.setState({ ...off, pump: 1, pelton: true }, true);
  model.tick(1 / 60);
  model.setState({ pelton: false });
  model.setState({ crossFlow: true });
  const before = model.turbines.map((t) => t.rotor.rotation[t.axis]);
  model.tick(1 / 60);
  model.turbines.forEach((t, i) => {
    if (t.key === "crossFlow") assert.notEqual(t.rotor.rotation[t.axis], before[i]);
    else near(t.rotor.rotation[t.axis], before[i]);
  });
  assert.equal(model.segments.find((s) => s.id === "pelton-return").mesh.visible, false);
  assert.equal(model.segments.find((s) => s.id === "crossFlow-return").mesh.visible, true);
}));

test("ambiguous telemetry never animates two turbines or selects an invented winner", () => withModel((model) => {
  model.setState({ ...off, pump: 1, pelton: true }, true);
  model.tick(1 / 60);
  model.setState({ crossFlow: true }); // unexpected report while Pelton is still on
  const before = model.turbines.map((t) => t.rotor.rotation[t.axis]);
  model.tick(1 / 60);
  assert.deepEqual(model.turbines.map((t) => t.rotor.rotation[t.axis]), before);
  assert.ok(model.segments.every((s) => !s.mesh.visible));
  assert.equal(model.busy(), false);
  model.setState({ pelton: false });
  model.tick(1 / 60);
  assert.ok(model.segments.find((s) => s.id === "crossFlow-return").mesh.visible);
}));

test("each geometry, material, and flow texture is released once including instanced fittings", () => {
  const model = createHydroModel(THREE);
  const resources = new Set();
  model.root.traverse((object) => {
    if (object.geometry) resources.add(object.geometry);
    if (object.material) resources.add(object.material);
    if (object.material?.map) resources.add(object.material.map);
    if (object.isInstancedMesh) resources.add(object);
  });
  const counts = new Map();
  resources.forEach((resource) => resource.addEventListener("dispose", () => counts.set(resource, (counts.get(resource) || 0) + 1)));
  model.dispose();
  model.dispose();
  for (const resource of resources) assert.equal(counts.get(resource), 1, `${resource.type || "texture"} must be released exactly once`);
});
