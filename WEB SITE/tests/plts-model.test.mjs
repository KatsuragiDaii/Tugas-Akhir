import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { createPvModel, visibleInModel } from "../src/components/simulator/pv-model.js";

const near = (actual, expected, message) => assert.ok(Math.abs(actual - expected) < 1e-6, message);
const withModel = (callback, options) => {
  const model = createPvModel(THREE, options);
  try { callback(model); } finally { model.dispose(); }
};

test("five reflector lamps follow the PDF's 2–1–2 layout", () => withModel((model) => {
  const fixtures = [];
  model.root.traverse((object) => { if (object.userData.detail === "lamp-fixture") fixtures.push(object); });
  assert.equal(fixtures.length, 5);
  assert.equal(model.bulbs.length, 5);
  const rows = [...new Set(fixtures.map((fixture) => fixture.position.y))].sort((a, b) => b - a);
  assert.deepEqual(rows.map((y) => fixtures.filter((fixture) => fixture.position.y === y).length), [2, 1, 2]);
  for (const y of rows) {
    const row = fixtures.filter((fixture) => fixture.position.y === y);
    near(row.reduce((sum, fixture) => sum + fixture.position.x, 0), 0, "lamp rows are symmetric");
  }
}));

test("panel contains 60 instanced cells and cabinet rests on four wheels", () => withModel((model) => {
  const cells = model.parts.get("Panel surya").find((mesh) => mesh.userData.detail === "pv-cells");
  assert.ok(cells.isInstancedMesh);
  assert.equal(cells.count, 60);
  const tires = model.parts.get("Roda").filter((mesh) => mesh.geometry.parameters.radiusTop === .075);
  assert.equal(tires.length, 4);
  model.root.updateMatrixWorld(true);
  for (const tire of tires) {
    const bounds = new THREE.Box3().setFromObject(tire);
    assert.ok(bounds.min.y >= 0 && bounds.min.y < .01, "tire contacts the floor without sinking");
  }
}));

test("roof bevels face outward instead of disappearing through backface culling", () => withModel((model) => {
  const roof = model.parts.get("Atap kabinet").find((mesh) => mesh.geometry.type === "BufferGeometry");
  const normals = roof.geometry.getAttribute("normal");
  for (let index = 0; index < normals.count; index++) {
    assert.ok(normals.getY(index) > 0, "top and bevel normals point upward");
  }
}));

test("transparent enclosure lets selection reach the motor without removing the door", () => withModel((model) => {
  model.setState({ cabinetTransparent: true }, true);
  model.root.updateMatrixWorld(true);
  const motor = model.parts.get("Motor penggerak")[0];
  const origin = new THREE.Vector3(-5.4, 2.4, -.2);
  const endpoint = motor.getWorldPosition(new THREE.Vector3());
  const ray = new THREE.Raycaster(origin, endpoint.sub(origin).normalize());
  const hits = ray.intersectObjects(model.pickables.filter(visibleInModel), false);
  assert.ok(hits.length > 0);
  assert.equal(hits[0].object.userData.partName, "Pintu samping");
  const picked = hits.find((hit) => !model.lowPriorityParts.has(hit.object.userData.partName));
  assert.equal(picked.object.userData.partName, "Motor penggerak");
  assert.ok(model.meshesFor("Pintu samping").every(visibleInModel));
}));

test("actuator remains connected to the panel over the complete 0–90 degree range", () => withModel((model) => {
  for (const tilt of [-20, 0, 15, 40, 60, 90, 120]) {
    model.setState({ tilt }, true);
    model.root.updateMatrixWorld(true);
    const expected = Math.min(90, Math.max(0, tilt));
    near(model.panel.rotation.x, -THREE.MathUtils.degToRad(90 - expected));
    const end = new THREE.Vector3(0, .5, 0).applyMatrix4(model.actuatorRod.matrixWorld);
    const start = new THREE.Vector3(0, -.5, 0).applyMatrix4(model.actuatorRod.matrixWorld);
    const attachment = model.attachment.getWorldPosition(new THREE.Vector3());
    near(end.distanceTo(attachment), 0, "actuator endpoint follows attachment");
    near(start.distanceTo(model.actuatorBase), 0, "actuator base stays fixed");
  }
}));

test("panel clears both the lamp rack and front wall throughout its motion", () => withModel((model) => {
  for (let tilt = 0; tilt <= 90; tilt += 5) {
    model.setState({ tilt }, true);
    model.root.updateMatrixWorld(true);
    const panel = new THREE.Box3().setFromObject(model.panel);
    const lamps = new THREE.Box3().setFromObject(model.groups.lamps);
    const front = new THREE.Box3().setFromObject(model.groups.front);
    assert.ok(panel.max.z < lamps.min.z, `panel intersects lamp rack at ${tilt}°`);
    assert.ok(panel.min.z > front.max.z, `panel intersects front wall at ${tilt}°`);
  }
}));

test("all exterior and interior parts stay assembled during every inspection mode", () => withModel((model) => {
  const originalChildren = model.root.children.slice();
  const originalMeshes = model.pickables.slice();
  for (const state of [
    {}, { doorsOpen: true }, { cabinetTransparent: true },
    { doorsOpen: false }, { cabinetTransparent: false, tilt: 90, intensity: 0 },
    { view: "lamps" }, { view: "panel" }, { view: "top" }, // stale view values must not remove parts
  ]) {
    model.setState(state, true);
    assert.deepEqual(model.root.children, originalChildren);
    assert.deepEqual(model.pickables, originalMeshes);
    assert.ok(Object.values(model.groups).every(visibleInModel));
    assert.ok(model.pickables.every(visibleInModel));
    for (const name of ["Panel surya", "Lampu simulator", "Aktuator kemiringan", "Kontrol PV", "Atap kabinet", "Pintu samping"]) {
      assert.equal(model.meshesFor(name).length, model.parts.get(name).length, name);
    }
  }
}));

test("transparency affects only the enclosure and restores its solid materials", () => withModel((model) => {
  const names = ["Kabinet PV", "Dinding belakang", "Pintu samping", "Atap kabinet"];
  const outer = names.flatMap((name) => model.parts.get(name));
  const internal = ["Rak lampu", "Rak dasar", "Kontrol PV", "Panel surya"].flatMap((name) => model.parts.get(name));
  const initialOpacity = internal.map((mesh) => mesh.material.opacity);
  model.setState({ cabinetTransparent: true }, true);
  for (const mesh of outer) {
    assert.equal(mesh.material.opacity, .16);
    assert.equal(mesh.material.transparent, true);
    assert.equal(mesh.material.depthWrite, false);
    assert.equal(mesh.castShadow, false);
  }
  assert.deepEqual(internal.map((mesh) => mesh.material.opacity), initialOpacity);
  model.setState({ cabinetTransparent: false }, true);
  for (const mesh of outer) {
    assert.equal(mesh.material.opacity, 1);
    assert.equal(mesh.material.transparent, false);
    assert.equal(mesh.material.depthWrite, true);
    assert.equal(mesh.castShadow, true);
  }
  assert.equal(model.lowPriorityParts.size, 0);
  assert.deepEqual(internal.map((mesh) => mesh.material.opacity), initialOpacity);
}));

test("all four side doors rotate around their hinges and close again", () => withModel((model) => {
  const hinges = model.doors.map(({ group }) => group.position.clone());
  model.setState({ doorsOpen: true }, true);
  assert.equal(model.doors.length, 4);
  model.doors.forEach(({ group, direction }, index) => {
    near(group.rotation.y, direction * Math.PI * .54);
    assert.ok(group.position.equals(hinges[index]));
  });
  model.setState({ doorsOpen: false }, true);
  for (const { group } of model.doors) near(group.rotation.y, 0);
}));

test("light, fan and heater states update without adding motion at rest", () => withModel((model) => {
  const indicator = (name) => model.parts.get(name).find((mesh) => mesh.material.emissive.getHex() !== 0).material;
  model.setState({ intensity: 0, fan: "0", heater: false }, true);
  assert.ok(model.bulbs.every((bulb) => bulb.material.emissiveIntensity === 0));
  assert.equal(indicator("Status kipas").emissiveIntensity, 0);
  assert.equal(indicator("Status pemanas").emissiveIntensity, 0);
  model.setState({ intensity: 5000, fan: "1", heater: 1 }, true);
  assert.ok(model.bulbs.every((bulb) => bulb.material.emissiveIntensity === 2.8));
  assert.ok(indicator("Status kipas").emissiveIntensity > 0);
  assert.ok(indicator("Status pemanas").emissiveIntensity > 0);
  model.setState({ tilt: 90, doorsOpen: true, intensity: 0 });
  for (let step = 0; step < 180 && model.busy(); step++) model.tick(1 / 60);
  assert.equal(model.busy(), false, "animation settles so the viewer can stop rendering");
}));

test("reduced motion applies the final pose immediately", () => withModel((model) => {
  model.setState({ tilt: 90, doorsOpen: true });
  near(model.panel.rotation.x, 0);
  near(Math.abs(model.doors[0].group.rotation.y), Math.PI * .54);
  model.tick(0);
  assert.equal(model.busy(), false);
}, { reducedMotion: true }));

test("shared geometries and materials are disposed once when leaving the page", () => {
  const model = createPvModel(THREE);
  const counts = new Map();
  model.root.traverse((object) => {
    if (!object.isMesh) return;
    for (const resource of [object.geometry, ...[].concat(object.material)]) {
      if (counts.has(resource)) continue;
      counts.set(resource, 0);
      resource.addEventListener("dispose", () => counts.set(resource, counts.get(resource) + 1));
    }
  });
  model.dispose();
  model.dispose();
  assert.ok([...counts.values()].every((count) => count === 1));
});
