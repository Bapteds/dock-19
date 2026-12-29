/** Image finale : lueur des néons, étalonnage, vignettage, grain. Et la cible du reflet. */
import {
  DepthTexture, HalfFloatType, LinearFilter, Mesh, OrthographicCamera, PlaneGeometry, Scene, ShaderMaterial, Vector2,
  WebGLRenderTarget, type Texture, type WebGLRenderer,
} from 'three';
import { U } from './shared';

const VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';

export class Post {
  readonly target = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: 4 });
  /** Sa profondeur sert aux ponts : ce qui passe dessous ne se reflète pas dessus. */
  readonly mirror = new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthTexture: new DepthTexture(1, 1) });
  private chain: WebGLRenderTarget[] = [];
  private scene = new Scene();
  private camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private quad = new Mesh(new PlaneGeometry(2, 2));
  private down: ShaderMaterial;
  private upsample: ShaderMaterial;
  private final: ShaderMaterial;

  constructor() {
    for (let i = 0; i < 5; i++) this.chain.push(new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false }));
    for (const t of [...this.chain, this.mirror]) t.texture.minFilter = t.texture.magFilter = LinearFilter;
    const flat = { depthTest: false, depthWrite: false } as const;
    this.down = new ShaderMaterial({
      ...flat, uniforms: { tex: { value: null }, px: { value: new Vector2() }, first: { value: 0 }, uSun: U.uSun }, vertexShader: VERT,
      fragmentShader: `uniform sampler2D tex; uniform vec2 px; uniform float first, uSun; varying vec2 vUv;
      vec3 s(vec2 o) { vec3 c = min(texture2D(tex, vUv + o * px).rgb, vec3(12.)); if (first > .5) { float l = max(c.r, max(c.g, c.b)); c *= smoothstep(.62 + 1.1 * uSun, 1.7 + 1.6 * uSun, l); } return c; }
      void main() { gl_FragColor = vec4(s(vec2(0.)) * .5 + (s(vec2(1., 1.)) + s(vec2(-1., 1.)) + s(vec2(1., -1.)) + s(vec2(-1., -1.))) * .125, 1.); }`,
    });
    this.upsample = new ShaderMaterial({
      ...flat, uniforms: { tex: { value: null }, add: { value: null }, px: { value: new Vector2() } }, vertexShader: VERT,
      fragmentShader: `uniform sampler2D tex, add; uniform vec2 px; varying vec2 vUv;
      vec3 s(vec2 o) { return texture2D(tex, vUv + o * px).rgb; }
      void main() { vec3 c = (s(vec2(-1., 0.)) + s(vec2(1., 0.)) + s(vec2(0., 1.)) + s(vec2(0., -1.))) * .166 + (s(vec2(-.7, -.7)) + s(vec2(.7, .7)) + s(vec2(.7, -.7)) + s(vec2(-.7, .7))) * .084;
        gl_FragColor = vec4(c * .82 + texture2D(add, vUv).rgb, 1.); }`,
    });
    this.final = new ShaderMaterial({
      ...flat, uniforms: { tex: { value: null }, bloom: { value: null }, glow: { value: 0.3 }, uVeil: { value: 0 }, uWide: { value: 1.6 }, uTime: U.uTime, uExposure: U.uExposure }, vertexShader: VERT,
      fragmentShader: `uniform sampler2D tex, bloom; uniform float glow, uTime, uExposure, uVeil, uWide; varying vec2 vUv;
      float h(vec2 p) { return fract(sin(dot(p, vec2(12.98, 78.23))) * 43758.5); }
      void main() {
        // Alpha 0 sur les hommes : la lueur des néons voisins ne délave pas leur contour.
        vec4 s = texture2D(tex, vUv);
        vec3 c = s.rgb + texture2D(bloom, vUv).rgb * glow * mix(.15, 1., clamp(s.a, 0., 1.));
        vec2 q = vUv - .5; c *= 1. - dot(q, q) * .62;
        c *= uExposure;
        c = c * (2.35 * c + .06) / (c * (2.2 * c + .60) + .12);
        float l = dot(c, vec3(.3, .59, .11));
        c = mix(vec3(l), c, 1.12);
        c += mix(vec3(.004, .010, .022), vec3(0.), smoothstep(0., .3, l));
        c += (h(vUv * 900. + fract(uTime) * 7.) - .5) * .012;
        // Changement d'étage : un noir léger, la cabine au milieu reste devinée.
        c *= 1. - uVeil * mix(.62, .97, smoothstep(.05, .3, length(q * vec2(uWide, 1.))));
        gl_FragColor = vec4(max(c, 0.), 1.);
        #include <colorspace_fragment>
      }`,
    });
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
  }

  resize(w: number, h: number): void {
    this.target.setSize(w, h);
    this.mirror.setSize(Math.max(1, Math.round(w * 0.42)), Math.max(1, Math.round(h * 0.42)));
    this.chain.forEach((t, i) => t.setSize(Math.max(1, w >> (i + 1)), Math.max(1, h >> (i + 1))));
  }

  private pass(gl: WebGLRenderer, material: ShaderMaterial, out: WebGLRenderTarget | null): void {
    this.quad.material = material;
    gl.setRenderTarget(out);
    gl.render(this.scene, this.camera);
  }

  /** `veil` : noir léger d'un changement d'étage, 0 à 1. */
  present(gl: WebGLRenderer, high: boolean, veil = 0): void {
    this.final.uniforms.uVeil.value = veil;
    this.final.uniforms.uWide.value = this.target.width / Math.max(1, this.target.height);
    let source: Texture = this.target.texture;
    let w = this.target.width, h = this.target.height;
    const levels = high ? 5 : 0;
    for (let i = 0; i < levels; i++) {
      this.down.uniforms.tex.value = source;
      this.down.uniforms.px.value.set(1 / w, 1 / h);
      this.down.uniforms.first.value = i === 0 ? 1 : 0;
      this.pass(gl, this.down, this.chain[i]);
      source = this.chain[i].texture;
      w = this.chain[i].width; h = this.chain[i].height;
    }
    // Remontée : les niveaux s'ajoutent dans la cible du dessus, via des cibles déjà lues.
    for (let i = levels - 2; i >= 1; i--) {
      const up = this.upTarget(i);
      this.upsample.uniforms.tex.value = source;
      this.upsample.uniforms.add.value = this.chain[i].texture;
      this.upsample.uniforms.px.value.set(1 / w, 1 / h);
      this.pass(gl, this.upsample, up);
      source = up.texture;
      w = up.width; h = up.height;
    }
    this.final.uniforms.tex.value = this.target.texture;
    this.final.uniforms.bloom.value = high ? source : null;
    this.final.uniforms.glow.value = high ? 0.2 : 0;
    this.pass(gl, this.final, null);
  }

  private ups = new Map<number, WebGLRenderTarget>();
  private upTarget(i: number): WebGLRenderTarget {
    let t = this.ups.get(i);
    if (!t) this.ups.set(i, (t = new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false })));
    t.setSize(this.chain[i].width, this.chain[i].height);
    return t;
  }

  dispose(): void {
    for (const t of [this.target, this.mirror, ...this.chain, ...this.ups.values()]) t.dispose();
    for (const m of [this.down, this.upsample, this.final]) m.dispose();
    this.quad.geometry.dispose();
  }
}
