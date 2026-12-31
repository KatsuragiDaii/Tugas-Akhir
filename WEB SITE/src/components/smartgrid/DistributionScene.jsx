import { createEffect, createSignal, For, onCleanup, onMount, Show } from 'solid-js';
import { SOURCE_NODES, DESTINATIONS } from '~/lib/distribution-grid';
import { formatGridValue as fmt } from '~/lib/smartgrid';
import { createDistributionModel } from './distribution-model';

export default function DistributionScene(props) {
  let host, api, disposed = false, teardown;
  const labels = new Map();
  const [status, setStatus] = createSignal('loading');
  const [cameraMode, setCameraMode] = createSignal('perspective');
  const [sceneError, setSceneError] = createSignal('');
  createEffect(() => {
    const result = props.result, selected = props.selected, plan = props.plan, cluster = props.cluster;
    if (status() === 'ready') { api.model.setState(result, selected, plan, cluster); api.draw(); }
  });
  onCleanup(() => { disposed = true; teardown?.(); });
  onMount(async () => {
    let renderer, controls, observer, model, canvas, removeListeners = () => {};
    let raf = 0;
    teardown = () => {
      cancelAnimationFrame(raf); observer?.disconnect(); removeListeners(); controls?.dispose(); model?.dispose();
      renderer?.dispose?.(); canvas?.remove();
    };
    try {
      const [THREE, { OrbitControls }] = await Promise.all([import('three'), import('three/examples/jsm/controls/OrbitControls.js')]);
      if (disposed) return;
      // The vector renderer projects this same 3D scene on devices without WebGL.
      // It retains orbit, zoom, picking and live heat colours, not a static image.
      try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false }); }
      catch (_) {
        const { SVGRenderer } = await import('three/examples/jsm/renderers/SVGRenderer.js');
        if (disposed) return;
        renderer = new SVGRenderer(); renderer.setPrecision(2);
      }
      if (disposed) { renderer.dispose?.(); return; }
      renderer.setClearColor('#102b39');
      renderer.setPixelRatio?.(Math.min(window.devicePixelRatio || 1, 2));
      canvas = renderer.domElement;
      canvas.setAttribute('aria-hidden', 'true');
      canvas.style.display = 'block'; canvas.style.touchAction = 'none';
      host.prepend(canvas);
      const scene = new THREE.Scene();
      scene.add(new THREE.AmbientLight('#ffffff', 1.2));
      const light = new THREE.DirectionalLight('#ffffff', 2.1); light.position.set(-5, 12, 10); scene.add(light);
      const camera = new THREE.OrthographicCamera(-7, 7, 5, -5, 0.1, 100);
      camera.position.set(6, 13, 16);
      controls = new OrbitControls(camera, canvas); controls.target.set(0, 0.25, 0);
      controls.enableDamping = false; controls.enablePan = false;
      controls.minZoom = 0.7; controls.maxZoom = 2.5;
      controls.minPolarAngle = 0.01; controls.maxPolarAngle = Math.PI * 0.45;
      controls.update();
      model = createDistributionModel(THREE); scene.add(model.root);
      model.setState(props.result, props.selected, props.plan, props.cluster);
      const point = new THREE.Vector3();
      const render = () => {
        raf = 0; if (disposed) return;
        renderer.render(scene, camera);
        for (const [id, anchor] of model.anchors) {
          const element = labels.get(id); if (!element) continue;
          anchor.getWorldPosition(point).project(camera);
          const x = (point.x * 0.5 + 0.5) * host.clientWidth;
          const y = (-point.y * 0.5 + 0.5) * host.clientHeight;
          element.style.transform = `translate(${x}px,${y}px) translate(-50%,0)`;
          element.style.visibility = Math.abs(point.x) > 1.08 || Math.abs(point.y) > 1.08 || point.z > 1 ? 'hidden' : 'visible';
        }
      };
      const draw = () => { if (!raf && !disposed) raf = requestAnimationFrame(render); };
      const resize = () => {
        const width = Math.max(1, host.clientWidth), height = Math.max(1, host.clientHeight), aspect = width / height;
        const size = Math.max(16.4, 13.5 / aspect);
        camera.left = -size * aspect / 2; camera.right = size * aspect / 2;
        camera.top = size / 2; camera.bottom = -size / 2; camera.updateProjectionMatrix();
        renderer.setSize(width, height); draw();
      };
      const raycaster = new THREE.Raycaster(), pointer = new THREE.Vector2();
      let down = null;
      const pointerDown = event => { down = event.isPrimary === false ? null : { x: event.clientX, y: event.clientY, id: event.pointerId }; };
      const pointerUp = event => {
        if (!down || event.pointerId !== down.id || Math.hypot(event.clientX - down.x, event.clientY - down.y) > 5) { down = null; return; }
        down = null;
        const rect = canvas.getBoundingClientRect();
        pointer.set((event.clientX - rect.left) / rect.width * 2 - 1, -(event.clientY - rect.top) / rect.height * 2 + 1);
        raycaster.setFromCamera(pointer, camera);
        const hit = raycaster.intersectObjects(model.pickables, false)[0];
        if (hit?.object.userData.clusterId) props.onSelectCluster(hit.object.userData.clusterId);
        else if (hit?.object.userData.generatorId) props.onSelect(hit.object.userData.generatorId);
      };
      const pointerCancel = () => { down = null; };
      const contextLost = event => {
        event.preventDefault(); setSceneError('Tampilan 3D terhenti. Pembacaan alat tetap tersedia; muat ulang halaman untuk membuka model kembali.');
      };
      canvas.addEventListener('pointerdown', pointerDown); canvas.addEventListener('pointerup', pointerUp);
      canvas.addEventListener('pointercancel', pointerCancel); canvas.addEventListener('webglcontextlost', contextLost);
      controls.addEventListener('change', draw);
      removeListeners = () => {
        canvas.removeEventListener('pointerdown', pointerDown); canvas.removeEventListener('pointerup', pointerUp);
        canvas.removeEventListener('pointercancel', pointerCancel); canvas.removeEventListener('webglcontextlost', contextLost);
        controls.removeEventListener('change', draw);
      };
      observer = new ResizeObserver(resize); observer.observe(host);
      api = { model, draw,
        camera(mode) { setCameraMode(mode); camera.position.set(...(mode === 'top' ? [0, 16, 0.15] : [6, 13, 16])); camera.zoom = 1; camera.updateProjectionMatrix(); controls.target.set(0, 0.25, 0); controls.update(); draw(); },
        zoom(scale) { camera.zoom = Math.min(2.5, Math.max(0.7, camera.zoom * scale)); camera.updateProjectionMatrix(); draw(); } };
      // A top view keeps all six labels readable on a narrow phone screen.
      if (host.clientWidth < 400) api.camera('top');
      setStatus('ready'); resize();
    } catch (_) {
      teardown(); setStatus('error');
      setSceneError('Tampilan 3D belum dapat dimuat. Pembacaan tegangan dan arus tetap tersedia pada kartu sumber.');
    }
  });
  const reading = id => props.result.nodes.find(node => node.id === id);
  return <div class="vg-scene-wrap">
    <div class="vg-scene-toolbar"><span>Sumber bersama → cluster tujuan</span><div role="group" aria-label="Kamera simulasi">
      <button type="button" disabled={status() !== 'ready'} aria-pressed={cameraMode() === 'perspective'} onClick={() => api.camera('perspective')}>Perspektif</button>
      <button type="button" disabled={status() !== 'ready'} aria-pressed={cameraMode() === 'top'} onClick={() => api.camera('top')}>Atas</button>
      <button type="button" disabled={status() !== 'ready'} aria-label="Perbesar model" onClick={() => api.zoom(1.2)}>+</button>
      <button type="button" disabled={status() !== 'ready'} aria-label="Perkecil model" onClick={() => api.zoom(1 / 1.2)}>−</button>
    </div></div>
    <div class="vg-scene" ref={host} aria-label="Model 3D tiga pembangkit sumber bersama menuju tiga cluster tujuan" role="group">
      <Show when={status() === 'loading'}><div class="vg-scene-message">Memuat model 3D…</div></Show>
      <Show when={status() === 'ready'}>
        <For each={DESTINATIONS}>{id => <button type="button" ref={element => labels.set(id,element)} class={`vg-load-label dg-destination-label ${props.cluster === id ? 'is-selected' : ''}`} aria-label={`Pilih rencana Cluster ${id} pada model 3D`} aria-pressed={props.cluster === id} onClick={() => props.onSelectCluster(id)}><strong>Cluster {id}</strong><span>{props.plan[id].length} sumber · rencana</span></button>}</For>
        <For each={SOURCE_NODES}>{node => <button type="button" ref={element => labels.set(node.id, element)}
          class={`vg-load-label ${props.selected === node.id ? 'is-selected' : ''}`}
          aria-label={`Pilih sumber ${node.name} pada model 3D`} aria-pressed={props.selected === node.id}
          onClick={() => props.onSelect(node.id)}><strong>{node.name}</strong><span>{fmt(reading(node.id)?.[props.result.metric], props.result.parameter.digits)} {props.result.unit}</span></button>}</For>
        <span class="vg-bus-label dg-bus-label">GARIS PUTUS-PUTUS = RENCANA, BELUM DITERAPKAN</span>
      </Show>
    </div>
    <Show when={sceneError()}><p class="vg-scene-warning" role="status">{sceneError()}</p></Show>
    <p class="vg-scene-hint">Seret untuk memutar · gulir atau cubit untuk zoom · pilih pembangkit atau cluster untuk menyorot rencana.</p>
  </div>;
}
