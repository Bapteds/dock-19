/**
 * Peau animée et instanciée, partagée par les personnages et la foule.
 * Les matrices d'os sont dans une texture, une ligne par pose, trois texels par os. Un appel de dessin par modèle.
 */
import {
  BackSide, BufferAttribute, DataTexture, DoubleSide, FloatType, MeshDepthMaterial, MeshLambertMaterial, NearestFilter, NoBlending,
  RGBAFormat, type IUniform, type Material, type Matrix4, type SkinnedMesh,
} from 'three';
import { patchMaterial } from './shared';

/** Os par personnage : le pack en compte 62. */
export const BONES = 64;
export const PEOPLE_ORDER = 6.5;

/** Texture de poses : `rows` lignes de `BONES` os. */
export class PoseTexture {
  readonly texture: DataTexture;
  private data: Float32Array;
  constructor(readonly rows: number) {
    this.data = new Float32Array(BONES * 3 * rows * 4);
    this.texture = new DataTexture(this.data, BONES * 3, rows, RGBAFormat, FloatType);
    this.texture.minFilter = this.texture.magFilter = NearestFilter;
    this.texture.needsUpdate = true;
  }
  /** Trois premières lignes de la matrice : la quatrième est toujours 0 0 0 1. */
  set(row: number, bone: number, m: Matrix4): void {
    const e = m.elements, d = this.data, o = (row * BONES + bone) * 12;
    for (let k = 0; k < 3; k++) { d[o + k * 4] = e[k]; d[o + k * 4 + 1] = e[4 + k]; d[o + k * 4 + 2] = e[8 + k]; d[o + k * 4 + 3] = e[12 + k]; }
  }
  /** Pose complète d'un squelette, os à jour, dans le repère du monde. */
  write(row: number, mesh: SkinnedMesh, m: Matrix4): void {
    const { bones, boneInverses } = mesh.skeleton;
    for (let i = 0; i < Math.min(BONES, bones.length); i++) {
      this.set(row, i, m.multiplyMatrices(bones[i].matrixWorld, boneInverses[i]).multiply(mesh.bindMatrix));
    }
  }
  commit(): void { this.texture.needsUpdate = true; }
  dispose(): void { this.texture.dispose(); }
}

/** Lit une pose et la mélange. Sur la carte graphique, `skinAt(ligne)` rend une matrice affine transposée. */
const POSE_GLSL = /* glsl */ `
attribute vec4 skinIndex, skinWeight;
uniform highp sampler2D uPoses;
mat3x4 boneAt(int row, int bone) {
  return mat3x4(texelFetch(uPoses, ivec2(bone * 3, row), 0), texelFetch(uPoses, ivec2(bone * 3 + 1, row), 0), texelFetch(uPoses, ivec2(bone * 3 + 2, row), 0));
}
mat3x4 skinAt(float row) {
  int r = int(row + .5);
  mat3x4 m = boneAt(r, int(skinIndex.x)) * skinWeight.x;
  if (skinWeight.y > 0.) m += boneAt(r, int(skinIndex.y)) * skinWeight.y;
  if (skinWeight.z > 0.) m += boneAt(r, int(skinIndex.z)) * skinWeight.z;
  if (skinWeight.w > 0.) m += boneAt(r, int(skinIndex.w)) * skinWeight.w;
  return m;
}`;

/**
 * `actor` : une ligne par homme, déjà dans le monde. `crowd` : poses cuites, placées par instance.
 * `iFx` : éclat d'un coup reçu, présence de 0 à 1, épaisseur du contour en mètres (0 = le corps lui-même).
 */
const HEAD = {
  actor: `${POSE_GLSL}
attribute vec3 aSmooth, iRim, iTint; attribute vec4 iFx, iDye; attribute float aCloth;
varying vec3 vRim, vFx, vTint; varying vec3 vCloth;
mat3x4 pose() { return skinAt(iFx.x); }
vec3 place(vec3 p) { return p; }
vec3 turn(vec3 n) { return n; }`,
  crowd: `${POSE_GLSL}
attribute vec4 iPlace, iPose, iTint; attribute float aCloth;
varying vec3 vRim, vFx, vTint; varying vec3 vCloth;
mat3x4 pose() {
  mat3x4 m = skinAt(iPose.x) * (1. - iPose.z);
  if (iPose.z > 0.) m += skinAt(iPose.y) * iPose.z;
  return m;
}
vec3 turn(vec3 n) { float c = cos(iPlace.z), s = sin(iPlace.z); return vec3(c * n.x + s * n.z, n.y, c * n.z - s * n.x); }
vec3 place(vec3 p) { return turn(p * iPlace.w) + vec3(iPlace.x, 0., iPlace.y); }`,
} as const;
export type SkinKind = keyof typeof HEAD;

/** Étoffe teinte : hauts à la teinte demandée, bas plus sombres et plus ternes. Peau, cheveux et chaussures ne changent pas. */
const dyed = (dye: string) => `float cloth = aCloth * ${dye}.a;
  vCloth = cloth < .25 ? vec3(-1.) : cloth < .75 ? mix(${dye}.rgb, vec3(dot(${dye}.rgb, vec3(.33))), .6) * .4 : ${dye}.rgb;`;
const VARY = {
  actor: `vRim = iRim; vFx = iFx.yzw; vTint = iTint; ${dyed('iDye')}`,
  crowd: `vRim = vec3(.06, .066, .072); vFx = vec3(0., iPose.w, 0.); vTint = vec3(1.);
  ${dyed('iTint')}`,
} as const;

function inject(shader: { vertexShader: string; uniforms: Record<string, IUniform> }, kind: SkinKind, poses: IUniform, full: boolean): void {
  shader.uniforms.uPoses = poses;
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>\n${HEAD[kind]}`)
    .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
      ${full ? `mat3x4 sk = pose(); ${VARY[kind]} objectNormal = turn(vec4(objectNormal, 0.) * sk);` : ''}`)
    .replace('#include <begin_vertex>', `#include <begin_vertex>
      ${full ? '' : 'mat3x4 sk = pose();'}
      ${full && kind === 'actor' ? 'transformed += aSmooth * iFx.w;' : ''}
      transformed = place(vec4(transformed, 1.) * sk);`);
  if (full && kind === 'actor') {
    // Contour reculé de 30 cm : seule la silhouette dépasse, pas les plis du corps.
    shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\ngl_Position.z += iFx.w > 0. ? .0018 : 0.;');
  }
}

/** Matériau visible. Rang de dessin entre les halos et la pluie, matière pleine malgré `transparent`. */
export function skinMaterial(kind: SkinKind, poses: IUniform): MeshLambertMaterial {
  const mat = patchMaterial(new MeshLambertMaterial({ vertexColors: true, transparent: true, blending: NoBlending, side: DoubleSide, shadowSide: BackSide, forceSinglePass: true }), 'char');
  const patch = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, gl) => {
    patch.call(mat, shader, gl);
    inject(shader, kind, poses, true);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCloth;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        if (vCloth.r >= 0.) diffuseColor.rgb = vCloth * (.75 + .5 * smoothstep(.0, .3, dot(diffuseColor.rgb, vec3(.33))));`);
  };
  mat.customProgramCacheKey = () => `clan-skin-${kind}`;
  return mat;
}
export function skinDepth(kind: SkinKind, poses: IUniform): Material {
  const mat = new MeshDepthMaterial();
  mat.onBeforeCompile = (shader) => inject(shader, kind, poses, false);
  mat.customProgramCacheKey = () => `clan-skin-depth-${kind}`;
  return mat;
}

/** 1 = haut, 0,5 = bas, 0 = peau, tête et pieds. */
export function clothes(mesh: SkinnedMesh): BufferAttribute {
  const { color, skinIndex, skinWeight } = mesh.geometry.attributes;
  const names = mesh.skeleton.bones.map((b) => b.name);
  const out = new Float32Array(skinIndex.count);
  for (let i = 0; i < out.length; i++) {
    let best = 0;
    for (let k = 1; k < 4; k++) if (skinWeight.getComponent(i, k) > skinWeight.getComponent(i, best)) best = k;
    const bone = names[skinIndex.getComponent(i, best)] ?? '';
    const r = color.getX(i), g = color.getY(i), b = color.getZ(i);
    const skin = r > 0.4 && Math.abs(g / r - 0.675) < 0.05 && Math.abs(b / r - 0.39) < 0.05;
    if (skin || /^(Head|Neck|Foot|PT)/.test(bone)) continue;
    out[i] = /^(UpperLeg|LowerLeg|Hips)/.test(bone) ? 0.5 : 1;
  }
  return new BufferAttribute(out, 1);
}

/** Attribut constant pour un maillage sans squelette : tout suit l'os 0. */
export function rigidAttributes(count: number): { skinIndex: BufferAttribute; skinWeight: BufferAttribute; color: BufferAttribute } {
  const weight = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) weight[i * 4] = 1;
  return {
    skinIndex: new BufferAttribute(new Uint8Array(count * 4), 4), skinWeight: new BufferAttribute(weight, 4),
    color: new BufferAttribute(new Float32Array(count * 3).fill(1), 3),
  };
}
