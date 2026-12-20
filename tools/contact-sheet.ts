// Renders every candidate from tools/.candidates.json (written by tools/candidates.ts): the 3D model
// where there is one, the store's photo otherwise, so the lineup can be picked by eye.
// Open http://127.0.0.1:5173/tools/contact-sheet.html (add ?channel=gadgets for one channel).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader, DRACO_GLTF_CONFIG } from 'three/addons/loaders/DRACOLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

interface Candidate {
  title: string;
  seller: string;
  price: string;
  glbUrl: string | null;
  image: string | null;
}

interface Result {
  channel: string;
  i: number;
  title: string;
  ok: boolean;
  ms?: number;
  cm?: number;
  tris?: number;
  error?: string;
}

declare global {
  interface Window {
    results: Result[];
    done: boolean;
  }
}

const only = new URLSearchParams(location.search).get('channel');
const shortlist: Record<string, Candidate[]> = await (await fetch('./.candidates.json')).json();
const loader = new GLTFLoader()
  .setDRACOLoader(new DRACOLoader().setDecoderPath(DRACO_GLTF_CONFIG))
  .setMeshoptDecoder(MeshoptDecoder);
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setSize(360, 300);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
const scene = new THREE.Scene();
scene.background = new THREE.Color('#1b2a5c');
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
const camera = new THREE.PerspectiveCamera(30, 1.2, 0.01, 100);
window.results = [];

async function drawModel(url: string, canvas: HTMLCanvasElement, result: Result) {
  const t0 = performance.now();
  const gltf = await loader.loadAsync(url);
  const root = gltf.scene;
  const box = new THREE.Box3().setFromObject(root);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  root.position.sub(center);
  const holder = new THREE.Group();
  holder.add(root);
  holder.rotation.y = -0.6;
  scene.add(holder);
  const radius = size.length() / 2;
  camera.position.set(0, radius * 0.5, radius * 3.2);
  camera.lookAt(0, 0, 0);
  camera.near = radius / 100;
  camera.far = radius * 20;
  camera.updateProjectionMatrix();
  renderer.render(scene, camera);
  canvas.getContext('2d')?.drawImage(renderer.domElement, 0, 0);
  scene.remove(holder);
  let tris = 0;
  root.traverse((part) => {
    const mesh = part as THREE.Mesh;
    if (!mesh.isMesh) return;
    const geometry = mesh.geometry;
    tris += (geometry.index ? geometry.index.count : geometry.attributes.position.count) / 3;
  });
  Object.assign(result, {
    ok: true,
    ms: Math.round(performance.now() - t0),
    cm: Math.round(Math.max(size.x, size.y, size.z) * 100),
    tris: Math.round(tris),
  });
}

async function drawPhoto(url: string, canvas: HTMLCanvasElement, result: Result) {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.src = url + (url.includes('?') ? '&' : '?') + 'width=480';
  await img.decode();
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const scale = Math.min(canvas.width / img.naturalWidth, canvas.height / img.naturalHeight);
  const w = img.naturalWidth * scale;
  const h = img.naturalHeight * scale;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
  Object.assign(result, { ok: true });
}

for (const [channel, items] of Object.entries(shortlist)) {
  if (only && channel !== only) continue;
  const h = document.createElement('h2');
  h.textContent = channel;
  const grid = document.createElement('div');
  grid.className = 'grid';
  document.getElementById('sheet')?.append(h, grid);
  for (const [i, item] of items.entries()) {
    const fig = document.createElement('figure');
    const canvas = document.createElement('canvas');
    canvas.width = 360;
    canvas.height = 300;
    const caption = document.createElement('figcaption');
    caption.textContent = i + ' ' + item.title.slice(0, 48);
    caption.append(
      document.createElement('br'),
      item.seller.slice(0, 22) + ' · ' + item.price + ' · ' + (item.glbUrl ? '3D' : 'photo'),
    );
    fig.append(canvas, caption);
    grid.append(fig);
    const result: Result = { channel, i, title: item.title, ok: false };
    try {
      if (item.glbUrl) await drawModel(item.glbUrl, canvas, result);
      else if (item.image) await drawPhoto(item.image, canvas, result);
      if (result.cm) caption.append(' · ' + result.cm + ' cm');
    } catch (error) {
      fig.className = 'bad';
      result.error = String(error instanceof Error ? error.message : error).slice(0, 80);
    }
    window.results.push(result);
  }
}
window.done = true;
