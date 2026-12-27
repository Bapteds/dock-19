/** Manifeste, modèles et formes de remplacement. Rien n'est supposé présent. */
import {
  AnimationClip, Matrix3, Matrix4, NearestFilter, Object3D, SRGBColorSpace, Texture, TextureLoader, Vector3,
  type BufferGeometry, type Mesh, type SkinnedMesh,
} from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { AssetId } from '../core/types';
import { ASSETS } from '../data';

/** Morceau de maillage, dans le repère du modèle (ou de son nœud mobile). */
export interface Part {
  pos: Float32Array;
  nor: Float32Array;
  uv: Float32Array;
  index: Uint32Array;
  neon: boolean;
  /** Nœud séparé : toit, porte, couvercle. */
  node: string | null;
  /** Place du nœud mobile dans le modèle. */
  pivot: Matrix4;
}
export interface Model {
  parts: Part[];
  /** Points d'attache, dans le repère du modèle. */
  nodes: Map<string, Matrix4>;
  loaded: boolean;
}
export interface CharacterModel {
  scene: Object3D;
  mesh: SkinnedMesh;
}
export interface Library {
  palette: Texture;
  /** Couleurs linéaires de la palette, 8 × 8 × 3. */
  colors: Float32Array;
  model(id: AssetId): Model;
  /** Demande ces modèles chargés à la demande (`LAZY`). Sans effet sur les autres. */
  fetch(ids: Iterable<string>): void;
  /** Tous arrivés, ou absents pour de bon. */
  ready(ids: Iterable<string>): boolean;
  characters: Map<string, CharacterModel>;
  clips: { m: Map<string, AnimationClip>; f: Map<string, AnimationClip> };
  dispose(): void;
}

/** Nœuds gardés à part : roues, portières et pattes bougent (voir `traffic.ts`). */
const moving = (name: string) => /^(toit|porte|couvercle|portiere|porte_arriere|objet|courrier)$|^(roue|pattes)/.test(name);

/** V4 : meubles et gens des lieux publics, suites d'un crime. Absents du premier chargement, demandés quand on en a besoin. */
const LAZY = new Set<string>([
  'comptoir_accueil', 'bureau_police', 'tableau_enquete', 'table_interrogatoire', 'banc_garde', 'grille_cellule', 'porte_grille', 'tribune_juge', 'barre_temoin',
  'banc_public', 'table_avocat', 'lit_superpose', 'sanitaire_cellule', 'table_refectoire', 'telephone_mural', 'vitre_parloir', 'banc_muscu', 'etabli_prison',
  'casier_prison', 'poste_controle', 'ruban_police', 'piquet_ruban', 'brancard', 'corps_couvert', 'fleurs', 'scelle_porte', 'repere_indice', 'mallette_technique',
  'douille', 'verre_brise', 'boite_lettres', 'avis_recherche',
  'secouriste_1', 'pompier_1', 'technicien_1', 'inspecteur_1', 'avocat_1', 'gardien_1', 'detenu_1', 'detenu_2',
]);

function partOf(mesh: Mesh, toModel: Matrix4, neon: boolean, node: string | null, pivot: Matrix4): Part {
  const g = mesh.geometry as BufferGeometry;
  const p = g.attributes.position, n = g.attributes.normal, t = g.attributes.uv;
  const count = p.count;
  const pos = new Float32Array(count * 3), nor = new Float32Array(count * 3), uv = new Float32Array(count * 2);
  const v = new Vector3();
  const nm = new Matrix3().getNormalMatrix(toModel);
  for (let i = 0; i < count; i++) {
    v.fromBufferAttribute(p, i).applyMatrix4(toModel).toArray(pos, i * 3);
    if (n) v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize().toArray(nor, i * 3);
    else nor[i * 3 + 1] = 1;
    if (t) { uv[i * 2] = t.getX(i); uv[i * 2 + 1] = t.getY(i); }
  }
  const index = g.index ? Uint32Array.from(g.index.array) : Uint32Array.from({ length: count }, (_, i) => i);
  return { pos, nor, uv, index, neon, node, pivot };
}

function toModel(scene: Object3D): Model {
  scene.updateMatrixWorld(true);
  const parts: Part[] = [];
  const nodes = new Map<string, Matrix4>();
  scene.traverse((o) => {
    if (o.name) nodes.set(o.name, o.matrixWorld.clone());
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    let holder: Object3D | null = o;
    while (holder && !moving(holder.name)) holder = holder.parent;
    const material = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    const pivot = holder ? holder.matrixWorld.clone() : new Matrix4();
    const local = pivot.clone().invert().multiply(o.matrixWorld);
    parts.push(partOf(mesh, local, material.name.startsWith('neon'), holder?.name ?? null, pivot));
  });
  return { parts, nodes, loaded: true };
}

// --- Formes de remplacement ----------------------------------------------------

/** Rang des couleurs dans tools/blender/lib/palette.json. */
const COLOR = {
  gris_nuit: 1, gris_fonce: 3, gris: 4, beton: 8, trottoir: 10, brique: 13, crepi: 15, crepi_bleu: 16,
  tuile: 18, ardoise: 19, bois: 20, metal: 24, metal_fonce: 25, verre: 28, caoutchouc: 30, rouge: 32,
  orange: 34, feuillage: 38, bleu: 39, bleu_police: 41, tissu: 44, neon_rose: 48, neon_cyan: 49, neon_orange: 50,
  neon_vert: 51, neon_rouge: 52, neon_bleu: 53, fenetre: 54, phare: 56,
} as const;
type ColorName = keyof typeof COLOR;

class Shape {
  parts: Part[] = [];
  nodes = new Map<string, Matrix4>();
  /** `y` = dessous de la boîte. */
  box(w: number, h: number, d: number, x: number, y: number, z: number, color: ColorName, neon = false, node: string | null = null): this {
    const pos: number[] = [], nor: number[] = [], uv: number[] = [], index: number[] = [];
    const c = COLOR[color];
    for (const [axis, sign] of [[0, 1], [0, -1], [1, 1], [1, -1], [2, 1], [2, -1]]) {
      const start = pos.length / 3;
      const a = (axis + 1) % 3, b = (axis + 2) % 3;
      for (const [s, t] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const p = [0, 0, 0], n = [0, 0, 0];
        p[axis] = sign; p[a] = s * sign; p[b] = t; n[axis] = sign;
        pos.push(x + (p[0] * w) / 2, y + h / 2 + (p[1] * h) / 2, z + (p[2] * d) / 2);
        nor.push(...n);
        uv.push(((c % 8) + 0.5) / 8, (Math.floor(c / 8) + 0.5) / 8);
      }
      index.push(start, start + 1, start + 2, start, start + 2, start + 3);
    }
    this.parts.push({
      pos: new Float32Array(pos), nor: new Float32Array(nor), uv: new Float32Array(uv), index: new Uint32Array(index),
      neon, node, pivot: new Matrix4(),
    });
    return this;
  }
  at(name: string, x: number, y: number, z: number): this {
    this.nodes.set(name, new Matrix4().makeTranslation(x, y, z));
    return this;
  }
}

function fallback(id: AssetId): Model {
  const spec = ASSETS[id];
  const [w, h, d] = spec.size;
  const s = new Shape();
  if (id === 'planque' || id === 'epicerie') {
    const door = id === 'planque' ? 4 : 2, wall: ColorName = id === 'planque' ? 'brique' : 'crepi';
    const side = (w - door) / 2;
    s.box(w, 0.02, d, 0, -0.015, 0, 'gris_fonce')
      .box(w, h, 0.3, 0, 0, -d / 2 + 0.15, wall).box(0.3, h, d, -w / 2 + 0.15, 0, 0, wall).box(0.3, h, d, w / 2 - 0.15, 0, 0, wall)
      .box(side, h, 0.3, -(door + side) / 2, 0, d / 2 - 0.15, wall).box(side, h, 0.3, (door + side) / 2, 0, d / 2 - 0.15, wall)
      .box(door, h - 3, 0.3, 0, 3, d / 2 - 0.15, wall)
      .box(w, 0.2, d, 0, h - 0.2, 0, 'ardoise', false, 'toit')
      .box(w * 0.4, 0.5, 0.12, 0, h - 1.2, d / 2 + 0.1, id === 'planque' ? 'neon_orange' : 'neon_cyan', true);
  } else if (id.startsWith('bloc_')) {
    // Futur bâtiment : un volume gris à sa taille, son toit plus clair, un filet par étage pour lire sa hauteur, sa façade marquée.
    s.box(w - 0.1, h - 0.3, d - 0.1, 0, 0, 0, 'gris').box(w, 0.3, d, 0, h - 0.3, 0, 'beton');
    for (let y = 3; y < h - 1.5; y += 3) s.box(w, 0.12, d, 0, y, 0, 'gris_fonce');
    s.box(Math.min(2, w * 0.3), 2.4, 0.1, 0, 0, d / 2, 'gris_nuit');
  } else if (spec.category === 'batiment') {
    const wall: ColorName = id.startsWith('immeuble') ? 'brique' : id === 'bar' ? 'gris_fonce' : id === 'garage' ? 'crepi_bleu' : 'crepi';
    s.box(w - 0.3, h - 0.4, d - 0.3, 0, 0, 0, wall).box(w, 0.4, d, 0, h - 0.4, 0, id.startsWith('maison') ? 'tuile' : 'ardoise');
    for (let y = 1.1, row = 0; y < h - 1.6; y += 2.9, row++) {
      for (let x = -w / 2 + 1.6, col = 0; x < w / 2 - 1; x += 2.4, col++) {
        const lit = (row * 5 + col * 3 + w) % 4 === 0;
        s.box(1.1, 1.3, 0.1, x, y, d / 2 - 0.12, lit ? 'fenetre' : 'verre', lit);
        s.box(0.1, 1.3, 1.1, w / 2 - 0.12, y, (x * d) / w, !lit && col % 3 === 1 ? 'fenetre' : 'verre', !lit && col % 3 === 1);
      }
    }
    if (id === 'bar') s.box(w * 0.5, 0.6, 0.12, 0, h - 1.6, d / 2, 'neon_rose', true);
    if (id === 'garage') s.box(w * 0.5, 0.6, 0.12, 0, h - 1.6, d / 2, 'neon_orange', true);
  } else if (id === 'lampadaire') {
    s.box(0.12, h, 0.12, 0, 0, 0, 'metal_fonce').box(0.1, 0.1, 1.5, 0, h - 0.15, 0.7, 'metal_fonce')
      .box(0.26, 0.08, 0.5, 0, h - 0.24, 1.3, 'neon_orange', true).at('lumiere', 0, h - 0.3, 1.3);
  } else if (id === 'arbre') {
    s.box(0.3, 2, 0.3, 0, 0, 0, 'bois').box(w * 0.8, h - 2.6, d * 0.8, 0, 1.9, 0, 'feuillage').box(w * 0.5, 0.8, d * 0.5, 0, h - 0.8, 0, 'feuillage');
  } else if (spec.category === 'vehicule') {
    const body: ColorName = id === 'voiture_police' ? 'bleu_police' : id === 'voiture_a' ? 'rouge' : 'gris';
    const low = Math.min(h * 0.55, 0.85);
    s.box(w, low - 0.25, d, 0, 0.25, 0, body).box(w * 0.88, h - low, d * (id === 'voiture_b' ? 0.86 : 0.5), 0, low, -d * 0.05, body)
      .box(w * 0.9, (h - low) * 0.6, d * 0.52, 0, low + 0.08, -d * 0.05, 'verre');
    for (const x of [-1, 1]) {
      for (const z of [-1, 1]) s.box(0.24, 0.62, 0.62, x * (w / 2 - 0.1), 0, z * d * 0.31, 'caoutchouc');
      s.box(0.3, 0.14, 0.06, x * w * 0.33, 0.55, -d / 2, 'neon_rouge', true);
    }
    s.at('phare_g', -w / 3, 0.6, d / 2).at('phare_d', w / 3, 0.6, d / 2);
    if (id === 'voiture_police') {
      s.box(0.5, 0.14, 0.24, -0.35, h, 0, 'neon_bleu', true).box(0.5, 0.14, 0.24, 0.35, h, 0, 'neon_rouge', true)
        .at('gyro_bleu', -0.35, h + 0.07, 0).at('gyro_rouge', 0.35, h + 0.07, 0);
    }
  } else if (spec.category === 'arme') {
    if (id === 'arme_batte') s.box(0.06, 0.06, d, 0, -0.03, d / 2 - 0.1, 'bois').at('bouche', 0, 0, d - 0.1);
    else s.box(0.05, 0.08, d, 0, 0, d / 2 - 0.08, 'metal_fonce').box(0.045, 0.14, 0.05, 0, -0.1, 0, 'gris_nuit').at('bouche', 0, 0.05, d - 0.08).at('ejection', 0.03, 0.07, 0.05);
  } else if (spec.category === 'dalle') {
    // Le sol peint suffit.
  } else {
    const color: ColorName = id.includes('medic') || id === 'trousse_soins' ? 'tissu' : id === 'barrage_police' ? 'bleu_police'
      : id === 'coffre_fort' || id === 'armoire_outils' ? 'metal' : id === 'muret' ? 'beton' : id === 'benne' ? 'feuillage' : 'bois';
    const y = id === 'molotov' ? -h / 2 : 0;
    s.box(w, h, d, 0, y, 0, color);
    if (['abribus', 'distributeur', 'frigo'].includes(id)) s.box(w * 0.8, h * 0.6, 0.05, 0, h * 0.25, d / 2, id === 'distributeur' ? 'neon_rose' : 'neon_cyan', true);
    if (id === 'barrage_police') s.at('gyro_bleu', 0, h, 0);
    if (id === 'molotov') s.at('flamme', 0, h / 2, 0);
  }
  return { parts: s.parts, nodes: s.nodes, loaded: false };
}

// --- Chargement ------------------------------------------------------------------

interface Manifest { assets: Record<string, { file: string }> }

/** Normales lissées par position : le contour reste fermé malgré les arêtes vives. */
function addSmoothNormals(mesh: SkinnedMesh): void {
  const g = mesh.geometry;
  const p = g.attributes.position, n = g.attributes.normal;
  const sums = new Map<string, Vector3>();
  const keys: string[] = [];
  const v = new Vector3();
  for (let i = 0; i < p.count; i++) {
    const key = `${Math.round(p.getX(i) * 2000)},${Math.round(p.getY(i) * 2000)},${Math.round(p.getZ(i) * 2000)}`;
    keys.push(key);
    v.fromBufferAttribute(n, i);
    const s = sums.get(key);
    if (s) s.add(v); else sums.set(key, v.clone());
  }
  const attr = n.clone();
  for (let i = 0; i < p.count; i++) {
    v.copy(sums.get(keys[i])!).normalize();
    attr.setXYZ(i, v.x, v.y, v.z);
  }
  g.setAttribute('aSmooth', attr);
}

export async function loadLibrary(onProgress: (ratio: number) => void): Promise<Library> {
  const base = `${import.meta.env.BASE_URL}models/`;
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const models = new Map<string, Model>();
  const characters = new Map<string, CharacterModel>();
  const clips = { m: new Map<string, AnimationClip>(), f: new Map<string, AnimationClip>() };

  const palette = await new TextureLoader().loadAsync(`${base}palette.png`).catch(() => new Texture());
  palette.flipY = false;
  palette.colorSpace = SRGBColorSpace;
  palette.magFilter = palette.minFilter = NearestFilter;
  palette.generateMipmaps = false;
  if (palette.image) palette.needsUpdate = true;
  const colors = new Float32Array(192).fill(0.5);
  if (palette.image) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 8;
    const ctx = canvas.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(palette.image as HTMLImageElement, 0, 0, 8, 8);
    const px = ctx.getImageData(0, 0, 8, 8).data;
    for (let i = 0; i < 64; i++) for (let k = 0; k < 3; k++) colors[i * 3 + k] = (px[i * 4 + k] / 255) ** 2.2;
  }

  let manifest: Manifest = { assets: {} };
  try {
    const response = await fetch(`${base}manifest.json`, { cache: 'no-cache' });
    if (response.ok) manifest = await response.json() as Manifest;
  } catch (error) {
    console.warn('Manifeste des modèles illisible, formes simples utilisées', error);
  }
  const known = Object.entries(manifest.assets ?? {}).filter(([id]) => id in ASSETS);
  const entries = known.filter(([id]) => !LAZY.has(id)), later = new Map(known.filter(([id]) => LAZY.has(id)));
  /** En route : ni redemandés, ni prêts. */
  const coming = new Set<string>();
  let done = 0;
  onProgress(0.05);
  const take = async (id: string, entry: { file: string }) => {
    try {
      const gltf = await loader.loadAsync(base + entry.file);
      const spec = ASSETS[id as AssetId];
      if (spec.category === 'animation') {
        const set = clips[id.endsWith('_f') ? 'f' : 'm'];
        for (const clip of gltf.animations) set.set(clip.name, clip);
      } else if (spec.category === 'personnage') {
        let mesh: SkinnedMesh | null = null;
        gltf.scene.traverse((o) => { if ((o as SkinnedMesh).isSkinnedMesh) mesh ??= o as SkinnedMesh; });
        if (mesh) {
          addSmoothNormals(mesh);
          characters.set(id, { scene: gltf.scene, mesh });
        }
      } else {
        models.set(id, toModel(gltf.scene));
      }
    } catch (error) {
      console.warn(`Modèle ${id} illisible, forme simple utilisée`, error);
    }
  };
  await Promise.all(entries.map(async ([id, entry]) => {
    await take(id, entry);
    onProgress(0.05 + (0.85 * ++done) / entries.length);
  }));

  return {
    palette, colors, characters, clips,
    model(id) {
      let m = models.get(id);
      if (!m) models.set(id, (m = fallback(id)));
      return m;
    },
    fetch(ids) {
      for (const id of ids) {
        const entry = later.get(id);
        if (!entry || coming.has(id)) continue;
        coming.add(id);
        void take(id, entry).then(() => { coming.delete(id); later.delete(id); });
      }
    },
    ready(ids) {
      for (const id of ids) if (later.has(id)) return false;
      return true;
    },
    dispose() {
      palette.dispose();
      for (const c of characters.values()) c.mesh.geometry.dispose();
    },
  };
}
