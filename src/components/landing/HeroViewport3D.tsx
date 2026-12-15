'use client';

import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

type MaterialFinish = 'anodized' | 'ceramic' | 'obsidian';

const FINISH_CONFIG: Record<
  MaterialFinish,
  { label: string; color: number; metalness: number; roughness: number }
> = {
  anodized: { label: 'Copper', color: 0xe8833a, metalness: 0.88, roughness: 0.24 },
  ceramic: { label: 'Clay', color: 0xe4e4e7, metalness: 0.08, roughness: 0.42 },
  obsidian: { label: 'Carbon', color: 0x27272a, metalness: 0.72, roughness: 0.18 },
};

export function HeroViewport3D({ compact = false }: { compact?: boolean }) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [wireframe, setWireframe] = useState(false);
  const [finish, setFinish] = useState<MaterialFinish>('anodized');

  const mainMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const wireOverlayRef = useRef<THREE.MeshBasicMaterial | null>(null);

  useEffect(() => {
    const cfg = FINISH_CONFIG[finish];
    if (mainMatRef.current) {
      mainMatRef.current.color.setHex(cfg.color);
      mainMatRef.current.metalness = cfg.metalness;
      mainMatRef.current.roughness = cfg.roughness;
      mainMatRef.current.wireframe = wireframe;
      mainMatRef.current.needsUpdate = true;
    }
    if (wireOverlayRef.current) {
      wireOverlayRef.current.opacity = wireframe ? 0 : 0.12;
    }
  }, [wireframe, finish]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let disposed = false;
    let rafId = 0;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x09090b);

    const w = container.clientWidth || 640;
    const h = container.clientHeight || 520;
    const camera = new THREE.PerspectiveCamera(40, w / h, 0.1, 100);
    camera.position.set(0, 1.35, compact ? 5.6 : 4.9);

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setSize(w, h);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    container.appendChild(renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

    // Architectural studio 3-point lighting
    const keyLight = new THREE.DirectionalLight(0xfff4e6, 2.2);
    keyLight.position.set(5, 7, 5);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xe8833a, 1.4);
    rimLight.position.set(-5, 3, -4);
    scene.add(rimLight);

    const fillLight = new THREE.AmbientLight(0xd4d4d8, 0.35);
    scene.add(fillLight);

    // Subtle precision architectural grid
    const grid = new THREE.GridHelper(14, 28, 0x27272a, 0x141417);
    grid.position.y = -1.65;
    scene.add(grid);

    // Hero sculptural assembly: TorusKnot core + orbital precision rings + faceted satellites
    const assembly = new THREE.Group();
    scene.add(assembly);

    const mainGeo = new THREE.TorusKnotGeometry(1.05, 0.32, 180, 32, 2, 3);
    const mainMat = new THREE.MeshStandardMaterial({
      color: FINISH_CONFIG.anodized.color,
      metalness: FINISH_CONFIG.anodized.metalness,
      roughness: FINISH_CONFIG.anodized.roughness,
      envMapIntensity: 1.2,
    });
    mainMatRef.current = mainMat;
    const knotMesh = new THREE.Mesh(mainGeo, mainMat);
    assembly.add(knotMesh);

    const wireOverlayMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      wireframe: true,
      transparent: true,
      opacity: 0.12,
    });
    wireOverlayRef.current = wireOverlayMat;
    const wireMesh = new THREE.Mesh(mainGeo, wireOverlayMat);
    wireMesh.scale.setScalar(1.003);
    assembly.add(wireMesh);

    // Precision outer gimbal ring
    const ringGeo = new THREE.TorusGeometry(1.95, 0.012, 12, 120);
    const ringMat = new THREE.MeshStandardMaterial({
      color: 0x52525b,
      metalness: 0.9,
      roughness: 0.25,
    });
    const ring1 = new THREE.Mesh(ringGeo, ringMat);
    ring1.rotation.x = Math.PI * 0.42;
    ring1.rotation.y = Math.PI * 0.12;
    assembly.add(ring1);

    const ring2 = new THREE.Mesh(ringGeo, ringMat);
    ring2.scale.setScalar(1.14);
    ring2.rotation.x = -Math.PI * 0.32;
    ring2.rotation.z = Math.PI * 0.18;
    assembly.add(ring2);

    // Controls
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.enableZoom = false;
    controls.enablePan = false;
    controls.autoRotate = true;
    controls.autoRotateSpeed = 0.85;
    controls.dampingFactor = 0.06;

    const onResize = () => {
      if (!container || disposed) return;
      const nw = container.clientWidth || 640;
      const nh = container.clientHeight || 520;
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh);
    };
    window.addEventListener('resize', onResize);

    const clock = new THREE.Clock();
    const tick = () => {
      if (disposed) return;
      rafId = requestAnimationFrame(tick);
      const t = clock.getElapsedTime();
      knotMesh.rotation.y = t * 0.18;
      knotMesh.rotation.x = Math.sin(t * 0.25) * 0.15;
      wireMesh.rotation.copy(knotMesh.rotation);
      ring1.rotation.z = t * 0.08;
      ring2.rotation.y = -t * 0.06;
      controls.update();
      renderer.render(scene, camera);
    };
    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
      controls.dispose();
      mainGeo.dispose();
      mainMat.dispose();
      wireOverlayMat.dispose();
      ringGeo.dispose();
      ringMat.dispose();
      pmrem.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [compact]);

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#09090b]">
      <div ref={mountRef} className="h-full w-full cursor-grab active:cursor-grabbing" />

      {/* Subtle CAD viewport HUD */}
      <div className="pointer-events-none absolute top-4 left-4 flex items-center gap-3 font-mono text-[10px] tracking-wider text-zinc-500">
        <span>PERSP // WEBGL 2</span>
        <span className="h-1 w-1 rounded-full bg-[#e8833a]" />
        <span>11,520 TRIS</span>
      </div>

      {!compact && (
        <div className="absolute right-4 bottom-4 left-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1 rounded-lg border border-white/[0.08] bg-[#09090b]/85 p-1 backdrop-blur">
            {(Object.keys(FINISH_CONFIG) as MaterialFinish[]).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setFinish(key)}
                className={`rounded-md px-2.5 py-1 font-mono text-[11px] transition ${
                  finish === key
                    ? 'bg-zinc-100 font-medium text-zinc-950'
                    : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                {FINISH_CONFIG[key].label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setWireframe((v) => !v)}
            className={`rounded-lg border px-3 py-1.5 font-mono text-[11px] backdrop-blur transition ${
              wireframe
                ? 'border-[#e8833a]/60 bg-[#e8833a]/15 text-[#f4a261]'
                : 'border-white/[0.08] bg-[#09090b]/85 text-zinc-400 hover:text-zinc-100'
            }`}
          >
            {wireframe ? 'SOLID' : 'WIREFRAME'}
          </button>
        </div>
      )}
    </div>
  );
}
