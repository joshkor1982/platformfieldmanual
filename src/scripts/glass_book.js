// The landing hero's glass pocket guide, modelled rather than faked with CSS:
// one continuous glass case (cover, hinge, rounded spine, cover) swept from a
// rounded cross-section, a block of separate sheets inside it, the PFM mark
// printed on the glass, and a soft shadow underneath.
import {
  BufferGeometry, CustomBlending, DoubleSide, BackSide, FrontSide, Color, Float32BufferAttribute, Group, Mesh,
  OneFactor, OneMinusSrcAlphaFactor, PerspectiveCamera, PlaneGeometry, Scene, ShaderMaterial,
  CanvasTexture, ColorManagement, Vector2, WebGLRenderer,
} from 'three';

// Blend in plain sRGB, as CSS does, so the theme colors match the rest of the page.
ColorManagement.enabled = false;

const W = 2, H = 2.9;          // cover size
const HALF_D = 0.2;            // centre of the book to the centre of a cover
const T = 0.062;               // cover thickness
const BULGE = 0.13;            // how far the spine rounds out
const CORNER = 0.09;           // corner radius on the opening side
const SHEETS = 22;

// The same materials as the keycaps in pro.css: warm white by day, slate by night, white pages.
const THEMES = {
  light: { glass: '#f6f1ea', edge: '#a8988a', glow: '#ffffff', sheet: '#b9b5af', paper: '#ffffff', logo: '/pfm-logo-ink.png',
    faceAlpha: 0.6, edgeAlpha: 0.95, gloss: 0.5, sheetFill: 0.1, sheetLine: 0.85, print: 0.1, ink: '#0a1017', shadow: '#3a2a20', shadowAlpha: 0.34, tint: 0.1 },
  dark: { glass: '#34404c', edge: '#73869a', glow: '#dfe8f2', sheet: '#ffffff', paper: '#ffffff', logo: '/pfm-logo-new.png',
    faceAlpha: 0.58, edgeAlpha: 0.95, gloss: 0.22, sheetFill: 0.012, sheetLine: 0.8, print: 0.45, ink: '#ffffff', shadow: '#000000', shadowAlpha: 0.6, tint: 0.3 },
};

// Centre line of the case seen from above: front cover, hinge, spine, hinge, back cover.
function caseLine() {
  const half = [];
  const hinge = (x) => {
    const d = Math.abs(x - (-W / 2 + 0.17)) / 0.075;
    return d < 1 ? 0.02 * (1 + Math.cos(Math.PI * d)) / 2 : 0;
  };
  for (const d of [0, 0.004, 0.012, 0.024, 0.04, 0.06, CORNER]) half.push([W / 2 - d, HALF_D]);
  half.push([0.5, HALF_D], [0, HALF_D], [-0.6, HALF_D]);
  for (let i = 0; i <= 24; i++) { const x = -0.74 - 0.26 * (i / 24); half.push([x, HALF_D - hinge(x)]); }
  const spine = [];
  for (let i = 1; i < 48; i++) {
    const a = Math.PI / 2 - Math.PI * (i / 48);
    spine.push([-W / 2 - BULGE * Math.cos(a), HALF_D * Math.sin(a)]);
  }
  return [...half, ...spine, ...half.map(([x, z]) => [x, -z]).reverse()];
}

function caseGeometry() {
  const line = caseLine(), n = line.length, r = T * 0.34, arc = 5;
  // Cross-section: a tall rounded rectangle, as [across, side, along-the-corner] points.
  const section = [];
  const corners = [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]];
  for (const [sx, sy, q] of corners) for (let k = 0; k <= arc; k++) {
    const a = (q + k / arc) * Math.PI / 2;
    section.push([sx * (T / 2 - r) + r * Math.cos(a), sy, r * Math.sin(a) - sy * r, Math.abs(Math.sin(a))]);
  }
  const m = section.length, pos = [], edge = [], idx = [];
  line.forEach(([x, z], i) => {
    const [ax, az] = line[Math.max(i - 1, 0)], [bx, bz] = line[Math.min(i + 1, n - 1)];
    const len = Math.hypot(bx - ax, bz - az), nx = -(bz - az) / len, nz = (bx - ax) / len;
    const fromTip = W / 2 - x;
    const round = fromTip < CORNER ? CORNER - Math.sqrt(Math.max(CORNER ** 2 - (CORNER - fromTip) ** 2, 0)) : 0;
    const thin = fromTip < r ? (r - Math.sqrt(Math.max(r * r - (r - fromTip) ** 2, 0))) / (T / 2) : 0;
    for (const [across, sy, dy, side] of section) {
      const a = across * (1 - thin);
      pos.push(x + nx * a, sy * (H / 2 - round) + dy, z + nz * a);
      edge.push(fromTip < 0.013 ? 1 : side);
    }
  });
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < m; j++) {
    const a = i * m + j, b = i * m + (j + 1) % m, c = a + m, d = b + m;
    idx.push(a, b, c, b, d, c);
  }
  for (const [ring, flip] of [[0, true], [(n - 1) * m, false]])
    for (let j = 1; j < m - 1; j++) idx.push(ring, ring + (flip ? j + 1 : j), ring + (flip ? j : j + 1));
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('edge', new Float32BufferAttribute(edge, 1));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// Colors leave the shaders premultiplied, so reflections add light without adding haze.
const blend = {
  transparent: true, depthWrite: false, depthTest: false,
  blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
};

const CASE_VERTEX = `
  attribute float edge;
  varying vec3 vN, vP, vL; varying float vEdge;
  void main() {
    vec4 p = modelMatrix * vec4(position, 1.0);
    vP = p.xyz; vL = position; vEdge = edge; vN = mat3(modelMatrix) * normal;
    gl_Position = projectionMatrix * viewMatrix * p;
  }`;
const CASE_FRAGMENT = `
  uniform vec3 uGlass, uEdge, uGlow; uniform float uFace, uEdgeA, uGloss, uBack;
  varying vec3 vN, vP, vL; varying float vEdge;
  // a studio softbox: a rectangle of light with feathered sides
  float box(vec3 r, vec2 c, vec2 s, float f) {
    vec2 q = abs(r.xy / max(r.z, 0.05) - c) - s;
    return step(0.05, r.z) * (1.0 - smoothstep(-f, f, q.x)) * (1.0 - smoothstep(-f, f, q.y));
  }
  void main() {
    vec3 n = normalize(vN) * mix(1.0, -1.0, uBack), v = normalize(cameraPosition - vP);
    float facing = clamp(dot(n, v), 0.0, 1.0), rim = pow(1.0 - facing, 3.0);
    vec3 r = reflect(-v, n);
    r.xy += vec2(vP.x + 0.42 * vP.y, vP.y) * 0.42 * r.z; // lights close by, so the glare slides across the cover
    float e = smoothstep(0.02, 0.4, vEdge);
    float light = 0.5 + 0.5 * dot(n, normalize(vec3(-0.45, 0.8, 0.55)));
    float spineward = 1.0 - smoothstep(-0.98, -0.62, vL.x);
    float depth = smoothstep(-0.35, 0.3, vP.z); // far edges recede behind the glass
    float a = mix(uFace + 0.34 * rim + 0.12 * spineward, uEdgeA * mix(0.42, 1.0, depth), e);
    vec3 col = mix(uGlass * (0.72 + 0.4 * light), uEdge * (0.62 + 0.62 * light), e);
    float gloss = box(r, vec2(-0.5, 0.5), vec2(0.2, 1.6), 0.16) + 0.5 * box(r, vec2(-0.04, 0.5), vec2(0.035, 1.6), 0.05)
      + 0.7 * box(r, vec2(1.5, 0.1), vec2(0.16, 2.4), 0.16);
    gloss *= uGloss * mix(1.0, 0.35, uBack) * (0.45 + 0.8 * rim) * mix(1.0, 0.6, e);
    a *= mix(1.0, 0.6, uBack);
    gl_FragColor = vec4(col * a + uGlow * gloss, min(a + gloss * 0.75, 1.0));
  }`;

const FLAT_VERTEX = `
  varying vec2 vUv; varying float vFacing;
  void main() {
    vUv = uv; vec4 p = modelMatrix * vec4(position, 1.0);
    vFacing = dot(normalize(mat3(modelMatrix) * normal), normalize(cameraPosition - p.xyz));
    gl_Position = projectionMatrix * viewMatrix * p;
  }`;
const SHEET_FRAGMENT = `
  uniform vec3 uColor, uPaper; uniform float uFill, uLine; uniform vec2 uSize; varying vec2 vUv; varying float vFacing;
  void main() {
    vec2 p = (vUv - 0.5) * uSize, q = abs(p) - uSize * 0.5;
    float c = 0.05; vec2 k = q + c;
    float d = p.x > 0.0 ? length(max(k, 0.0)) + min(max(k.x, k.y), 0.0) - c : q.y;
    float w = max(fwidth(d), 0.0005);
    float inside = (1.0 - smoothstep(-w, 0.0, d)) * smoothstep(0.0, 0.09, vUv.x);
    float line = smoothstep(-2.2 * w, -1.1 * w, d) * inside;
    float gutter = 1.0 - smoothstep(0.0, 0.16, vUv.x);
    float f = uFill * inside, l = (uLine * line + uFill * 1.6 * gutter) * inside;
    gl_FragColor = vec4(uPaper * f * (1.0 - l) + uColor * l, l + f * (1.0 - l));
  }`;
const PRINT_FRAGMENT = `
  uniform sampler2D uMap; uniform vec3 uInk; uniform float uAlpha, uShade; varying vec2 vUv; varying float vFacing;
  void main() {
    vec4 t = texture2D(uMap, vUv);
    t.rgb /= max(t.a, 0.001);
    float a = t.a * uAlpha * smoothstep(0.02, 0.22, vFacing);
    float grey = 1.0 - smoothstep(0.16, 0.34, max(t.r, max(t.g, t.b)) - min(t.r, min(t.g, t.b)));
    vec3 ink = mix(t.rgb, uInk, grey); // lettering takes the heading color; the red line stays
    gl_FragColor = vec4(mix(ink, vec3(0.0), uShade) * a, a);
  }`;
const SHADOW_FRAGMENT = `
  uniform vec3 uColor, uTint; uniform float uAlpha, uTintA, uWidth; varying vec2 vUv;
  void main() {
    vec2 p = (vUv - 0.5) * vec2(5.0, 1.3);
    float core = exp(-pow(abs(p.x) / (uWidth * 0.5), 3.0) * 1.1 - p.y * p.y / 0.006);
    float wide = exp(-pow(abs(p.x) / (uWidth * 0.56), 2.0) * 1.2 - p.y * p.y / 0.035);
    float a = uAlpha * (0.6 * core + 0.4 * wide), g = uTintA * wide;
    gl_FragColor = vec4(uColor * a + uTint * g * (1.0 - a), a + g * (1.0 - a));
  }`;

const shader = (vertexShader, fragmentShader, uniforms, side = DoubleSide) => new ShaderMaterial({
  vertexShader, fragmentShader, side, ...blend,
  uniforms: Object.fromEntries(Object.entries(uniforms).map(([k, value]) => [k, { value }])),
});

async function printTexture(src, blur, anisotropy) {
  const img = new Image();
  img.src = src;
  await img.decode();
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 512;
  const x = c.getContext('2d'), w = 900, h = w * img.naturalHeight / img.naturalWidth;
  if (blur) x.filter = `blur(${blur}px)`;
  x.drawImage(img, (c.width - w) / 2, (c.height - h) / 2, w, h);
  const t = new CanvasTexture(c);
  t.premultiplyAlpha = true; // filter premultiplied, or the thin strokes pick up dark fringes
  t.anisotropy = anisotropy;
  return t;
}

export async function createGlassBook(canvas) {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.setClearColor(0x000000, 0);
  const scene = new Scene(), tilt = new Group(), book = new Group();
  const camera = new PerspectiveCamera(24, 1, 0.1, 50);
  camera.position.set(0, 0.25, 10.2);
  camera.lookAt(0, -0.06, 0);
  scene.add(tilt); tilt.add(book);

  const add = (parent, geometry, material, order) => {
    const mesh = new Mesh(geometry, material);
    mesh.renderOrder = order;
    parent.add(mesh);
    return mesh;
  };

  const caseUniforms = { uGlass: new Color(), uEdge: new Color(), uGlow: new Color(), uFace: 0, uEdgeA: 0, uGloss: 0 };
  const geometry = caseGeometry();
  const far = shader(CASE_VERTEX, CASE_FRAGMENT, { ...caseUniforms, uBack: 1 }, BackSide);
  const near = shader(CASE_VERTEX, CASE_FRAGMENT, { ...caseUniforms, uBack: 0 }, FrontSide);
  add(book, geometry, far, 1);
  add(book, geometry, near, 3);

  const sheets = [];
  const gap = HALF_D - T / 2 - 0.012;
  for (let i = 0; i < SHEETS; i++) {
    const s = (i / (SHEETS - 1)) * 2 - 1, curve = 0.06 * (1 - s * s);
    const width = W - 0.11, size = new Vector2(width, H - 0.13);
    const mat = shader(FLAT_VERTEX, SHEET_FRAGMENT, { uColor: new Color(), uPaper: new Color(), uFill: 0, uLine: 0, uSize: size });
    const mesh = add(book, new PlaneGeometry(size.x, size.y), mat, 2);
    mesh.position.set(-W / 2 + 0.03 + width / 2 - curve, 0, s * gap);
    sheets.push(mat);
  }

  const aniso = renderer.capabilities.getMaxAnisotropy();
  const marks = {};
  for (const [name, t] of Object.entries(THEMES))
    marks[name] = { sharp: await printTexture(t.logo, 0, aniso), soft: await printTexture(t.logo, 9, aniso) };
  const printed = [], shades = [];
  for (const turn of [0, Math.PI]) {
    const face = new Group();
    face.rotation.y = turn;
    book.add(face);
    const cx = turn ? -0.06 : 0.06;
    const shade = shader(FLAT_VERTEX, PRINT_FRAGMENT, { uMap: null, uAlpha: 0, uShade: 1, uInk: new Color() }, FrontSide);
    const shadeMesh = add(face, new PlaneGeometry(1.5, 0.75), shade, 4);
    shadeMesh.position.set(cx + 0.025, 0.06, HALF_D - 0.05);
    const ink = shader(FLAT_VERTEX, PRINT_FRAGMENT, { uMap: null, uAlpha: 1, uShade: 0, uInk: new Color() }, FrontSide);
    const inkMesh = add(face, new PlaneGeometry(1.5, 0.75), ink, 5);
    inkMesh.position.set(cx, 0.1, HALF_D + T / 2 + 0.002);
    printed.push(ink); shades.push(shade);
  }
  const spineInk = shader(FLAT_VERTEX, PRINT_FRAGMENT, { uMap: null, uAlpha: 1, uShade: 0, uInk: new Color() }, FrontSide);
  const spineMesh = add(book, new PlaneGeometry(0.72, 0.36), spineInk, 5);
  spineMesh.position.set(-W / 2 - BULGE - T / 2 - 0.002, 0, 0);
  spineMesh.rotation.set(0, -Math.PI / 2, 0);
  spineMesh.rotateZ(-Math.PI / 2);
  printed.push(spineInk);

  const shadow = shader(FLAT_VERTEX, SHADOW_FRAGMENT, { uColor: new Color(), uTint: new Color(), uAlpha: 0, uTintA: 0, uWidth: 2 });
  add(scene, new PlaneGeometry(5, 1.3), shadow, 0).position.set(0, -1.83, 0);

  return {
    setTheme(name) {
      const t = THEMES[name] ?? THEMES.light;
      for (const { uniforms: u } of [far, near]) {
        u.uGlass.value.set(t.glass); u.uEdge.value.set(t.edge); u.uGlow.value.set(t.glow);
        u.uFace.value = t.faceAlpha; u.uEdgeA.value = t.edgeAlpha; u.uGloss.value = t.gloss;
      }
      for (const { uniforms: u } of sheets) { u.uColor.value.set(t.sheet); u.uPaper.value.set(t.paper); u.uFill.value = t.sheetFill; u.uLine.value = t.sheetLine; }
      const m = marks[name] ?? marks.light;
      for (const { uniforms: u } of printed) { u.uMap.value = m.sharp; u.uInk.value.set(t.ink); }
      for (const { uniforms: u } of shades) { u.uMap.value = m.soft; u.uAlpha.value = t.print; }
      shadow.uniforms.uColor.value.set(t.shadow); shadow.uniforms.uTint.value.set(t.glass);
      shadow.uniforms.uAlpha.value = t.shadowAlpha; shadow.uniforms.uTintA.value = t.tint;
    },
    resize() {
      const w = canvas.clientWidth, h = canvas.clientHeight;
      // at least 2x, so edges stay smooth on ordinary displays too
      renderer.setPixelRatio(Math.min(Math.max(devicePixelRatio, 2), 3));
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    },
    // seconds in, one pose out; t = 0 is the still pose the poster images show
    pose(t) {
      const a = (t / 22) * Math.PI * 2 + 0.28;
      const yaw = a - 0.32 * Math.sin(2 * a); // lingers on each cover, passes the thin side quicker
      book.rotation.y = yaw;
      tilt.rotation.x = 0.14 + 0.25 * Math.sin(t * 0.43);
      tilt.rotation.z = -0.07 + 0.11 * Math.sin(t * 0.31);
      shadow.uniforms.uWidth.value = Math.abs(Math.cos(yaw)) * W + Math.abs(Math.sin(yaw)) * 0.55;
    },
    render() { renderer.render(scene, camera); },
  };
}
