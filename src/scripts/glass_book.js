// The landing hero's book, modelled rather than faked with CSS: one hard case
// (cover, hinge, rounded spine, cover) swept from a rounded cross-section, a
// block of white pages inside it, the PFM mark printed on the covers and the
// spine, and a soft shadow underneath.
import {
  BufferGeometry, CustomBlending, ExtrudeGeometry, DoubleSide, FrontSide, Color, Float32BufferAttribute, Group, Mesh,
  OneFactor, OneMinusSrcAlphaFactor, PerspectiveCamera, PlaneGeometry, Scene, ShaderMaterial, Shape,
  CanvasTexture, ColorManagement, WebGLRenderer,
} from 'three';

// Blend in plain sRGB, as CSS does, so the theme colors match the rest of the page.
ColorManagement.enabled = false;

const W = 2, H = 2.9;          // cover size
const HALF_D = 0.2;            // centre of the book to the centre of a cover
const T = 0.062;               // cover thickness
const BULGE = 0.13;            // how far the spine rounds out
const CORNER = 0.09;           // corner radius on the opening side

// The same colors as the covers on the shelves: warm white by day, navy by night, white pages.
const THEMES = {
  light: { cover: '#f5f1eb', worn: '#d9cfbf', page: '#ffffff', line: '#cfc7bb', logo: '/pfm-logo-ink.png', ink: '#0a1017', shadow: '#3a2a20', shadowAlpha: 0.34 },
  dark: { cover: '#22304a', worn: '#44536f', page: '#f4f2ee', line: '#b9b3a9', logo: '/pfm-logo-new.png', ink: '#e6dfd3', shadow: '#000000', shadowAlpha: 0.6 },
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
    section.push([sx * (T / 2 - r) + r * Math.cos(a), sy, r * Math.sin(a) - sy * r]);
  }
  const m = section.length, pos = [], idx = [];
  line.forEach(([x, z], i) => {
    const [ax, az] = line[Math.max(i - 1, 0)], [bx, bz] = line[Math.min(i + 1, n - 1)];
    const len = Math.hypot(bx - ax, bz - az), nx = -(bz - az) / len, nz = (bx - ax) / len;
    const fromTip = W / 2 - x;
    const round = fromTip < CORNER ? CORNER - Math.sqrt(Math.max(CORNER ** 2 - (CORNER - fromTip) ** 2, 0)) : 0;
    const thin = fromTip < r ? (r - Math.sqrt(Math.max(r * r - (r - fromTip) ** 2, 0))) / (T / 2) : 0;
    for (const [across, sy, dy] of section) {
      const a = across * (1 - thin);
      pos.push(x + nx * a, sy * (H / 2 - round) + dy, z + nz * a);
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
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// The page block seen from above: rounded at the spine, slightly hollow at the opening side.
function pagesGeometry() {
  const d = HALF_D - T / 2 - 0.004, left = -W / 2 + 0.02, right = W / 2 - 0.085, h = H - 0.15;
  const s = new Shape();
  s.moveTo(left, -d);
  s.lineTo(right, -d);
  s.quadraticCurveTo(right - 0.07, 0, right, d);
  s.lineTo(left, d);
  s.quadraticCurveTo(left - 0.17, 0, left, -d);
  const g = new ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: 24 });
  g.translate(0, 0, -h / 2);
  g.rotateX(Math.PI / 2);
  return g;
}

// Printed ink and the shadow are blended premultiplied over the solid parts.
const blend = {
  transparent: true, depthWrite: false,
  blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
};

const SOLID_VERTEX = `
  varying vec3 vN, vP, vL;
  void main() {
    vec4 p = modelMatrix * vec4(position, 1.0);
    vP = p.xyz; vL = position; vN = mat3(modelMatrix) * normal;
    gl_Position = projectionMatrix * viewMatrix * p;
  }`;
// Soft light from the upper left and a gentle fill, so no side of the book goes black.
const LIGHT = `
  vec3 toward(vec3 n, vec3 v) { n = normalize(n); return dot(n, v) < 0.0 ? -n : n; }
  float lit(vec3 n) {
    float key = max(dot(n, normalize(vec3(-0.4, 0.55, 0.9))), 0.0), fill = 0.5 + 0.5 * n.y;
    return 0.72 + 0.33 * key + 0.04 * fill;
  }`;
// The cover is bookcloth: a fine weave, with the edges and corners rubbed a
// little smooth by handling.
const CASE_FRAGMENT = `
  uniform vec3 uCover, uWorn; varying vec3 vN, vP, vL; ${LIGHT}
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  float cloud(vec2 p) { return 0.5 * noise(p) + 0.3 * noise(p * 2.3) + 0.2 * noise(p * 5.1); }
  void main() {
    vec3 v = normalize(cameraPosition - vP), n = toward(vN, v);
    // the groove beside the spine, where a hard cover folds
    float groove = exp(-pow((vL.x + ${(W / 2 - 0.17).toFixed(3)}) / 0.028, 2.0)) * step(0.1, abs(vL.z));
    float k = min(lit(n) * (1.0 - 0.13 * groove), 1.0);
    bool face = abs(vL.z) > 0.1;                       // a cover, not the spine
    vec2 q = face ? vL.xy : vec2(vL.z * 3.0 + 9.0, vL.y);
    float weave = 0.5 + 0.5 * sin(q.x * 190.0) * sin(q.y * 190.0);
    float weaveFade = 1.0 - smoothstep(0.2, 0.9, fwidth(q.x * 190.0)); // far away the threads blur out
    // edges and corners handled a little smoother than the middle
    float ex = ${(W / 2).toFixed(3)} - abs(vL.x), ey = ${(H / 2).toFixed(3)} - abs(vL.y);
    float rub = smoothstep(0.1, 0.0, min(ex, ey)) * (0.6 + 0.4 * cloud(q * 6.0));
    vec3 cloth = uCover * (1.0 - 0.05 * weave * weaveFade);
    cloth = mix(cloth, uWorn, 0.22 * rub);
    gl_FragColor = vec4(cloth * pow(vec3(k), vec3(0.93, 1.0, 1.1)), 1.0); // matte: no shine, and shade runs warm, like paper
  }`;
const PAGES_FRAGMENT = `
  uniform vec3 uPage, uLine; varying vec3 vN, vP, vL; ${LIGHT}
  void main() {
    float z = vL.z * 95.0, w = fwidth(z);
    float line = (1.0 - smoothstep(0.12, 0.12 + max(w, 0.15), abs(fract(z) - 0.5))) * (1.0 - smoothstep(0.35, 1.0, w));
    line = mix(0.28, line, 1.0 - smoothstep(0.35, 1.0, w)); // far away the lines melt into one tone
    float tuck = smoothstep(0.72, 1.0, abs(vL.z) / ${(HALF_D - T / 2).toFixed(3)}); // shade beside the covers
    gl_FragColor = vec4(mix(uPage, uLine, 0.55 * line) * min(lit(toward(vN, normalize(cameraPosition - vP))) + 0.04, 1.0) * (1.0 - 0.16 * tuck), 1.0);
  }`;

const FLAT_VERTEX = `
  varying vec2 vUv; varying float vFacing;
  void main() {
    vUv = uv; vec4 p = modelMatrix * vec4(position, 1.0);
    vFacing = dot(normalize(mat3(modelMatrix) * normal), normalize(cameraPosition - p.xyz));
    gl_Position = projectionMatrix * viewMatrix * p;
  }`;
const PRINT_FRAGMENT = `
  uniform sampler2D uMap; uniform vec3 uInk; varying vec2 vUv; varying float vFacing;
  void main() {
    vec4 t = texture2D(uMap, vUv);
    t.rgb /= max(t.a, 0.001);
    float a = t.a * smoothstep(0.02, 0.22, vFacing);
    float grey = 1.0 - smoothstep(0.16, 0.34, max(t.r, max(t.g, t.b)) - min(t.r, min(t.g, t.b)));
    vec3 ink = mix(t.rgb, uInk, grey); // lettering takes the heading color; the red line stays
    gl_FragColor = vec4(ink * a, a);
  }`;
const SHADOW_FRAGMENT = `
  uniform vec3 uColor; uniform float uAlpha, uWidth; varying vec2 vUv;
  void main() {
    vec2 p = (vUv - 0.5) * vec2(5.0, 1.3);
    float core = exp(-pow(abs(p.x) / (uWidth * 0.5), 3.0) * 1.1 - p.y * p.y / 0.006);
    float wide = exp(-pow(abs(p.x) / (uWidth * 0.56), 2.0) * 1.2 - p.y * p.y / 0.035);
    float a = uAlpha * (0.6 * core + 0.4 * wide);
    gl_FragColor = vec4(uColor * a, a);
  }`;

const shader = (vertexShader, fragmentShader, uniforms, side = DoubleSide, look = blend) => new ShaderMaterial({
  vertexShader, fragmentShader, side, ...look,
  uniforms: Object.fromEntries(Object.entries(uniforms).map(([k, value]) => [k, { value }])),
});

async function printTexture(src, anisotropy) {
  const img = new Image();
  img.src = src;
  await img.decode();
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 512;
  const x = c.getContext('2d'), w = 900, h = w * img.naturalHeight / img.naturalWidth;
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

  const cover = shader(SOLID_VERTEX, CASE_FRAGMENT, { uCover: new Color(), uWorn: new Color() }, DoubleSide, {});
  const pages = shader(SOLID_VERTEX, PAGES_FRAGMENT, { uPage: new Color(), uLine: new Color() }, DoubleSide, {});
  add(book, caseGeometry(), cover, 1);
  add(book, pagesGeometry(), pages, 1);

  const aniso = renderer.capabilities.getMaxAnisotropy();
  const marks = {};
  for (const [name, t] of Object.entries(THEMES))
    marks[name] = await printTexture(t.logo, aniso);
  const printed = [];
  for (const turn of [0, Math.PI]) {
    const face = new Group();
    face.rotation.y = turn;
    book.add(face);
    const cx = turn ? -0.06 : 0.06;
    const ink = shader(FLAT_VERTEX, PRINT_FRAGMENT, { uMap: null, uInk: new Color() }, FrontSide);
    const inkMesh = add(face, new PlaneGeometry(1.5, 0.75), ink, 5);
    inkMesh.position.set(cx, 0.1, HALF_D + T / 2 + 0.006);
    printed.push(ink);
  }
  const spineInk = shader(FLAT_VERTEX, PRINT_FRAGMENT, { uMap: null, uInk: new Color() }, FrontSide);
  const spineMesh = add(book, new PlaneGeometry(0.72, 0.36), spineInk, 5);
  spineMesh.position.set(-W / 2 - BULGE - T / 2 - 0.006, 0, 0);
  spineMesh.rotation.set(0, -Math.PI / 2, 0);
  spineMesh.rotateZ(-Math.PI / 2);
  printed.push(spineInk);

  const shadow = shader(FLAT_VERTEX, SHADOW_FRAGMENT, { uColor: new Color(), uAlpha: 0, uWidth: 2 });
  add(scene, new PlaneGeometry(5, 1.3), shadow, 0).position.set(0, -1.83, 0);

  return {
    setTheme(name) {
      const t = THEMES[name] ?? THEMES.light;
      cover.uniforms.uCover.value.set(t.cover); cover.uniforms.uWorn.value.set(t.worn);
      pages.uniforms.uPage.value.set(t.page); pages.uniforms.uLine.value.set(t.line);
      for (const { uniforms: u } of printed) { u.uMap.value = marks[name] ?? marks.light; u.uInk.value.set(t.ink); }
      shadow.uniforms.uColor.value.set(t.shadow); shadow.uniforms.uAlpha.value = t.shadowAlpha;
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
    // one fixed view, for a book that stands still: turn, lean back, lean sideways
    stand(yaw, back, lean) {
      book.rotation.y = yaw;
      tilt.rotation.x = back;
      tilt.rotation.z = lean;
      shadow.uniforms.uWidth.value = Math.abs(Math.cos(yaw)) * W + Math.abs(Math.sin(yaw)) * 0.55;
    },
    render() { renderer.render(scene, camera); },
  };
}
