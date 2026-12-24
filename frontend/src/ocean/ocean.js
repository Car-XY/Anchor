// ocean background - one fragment shader, plain webgl 1 (three.js was overkill for this)
// waves/foam/clouds follow the sea state, colours follow time of day + theme,
// and how far your anchors have dropped pulls the view down into darker water

const VERT = `
attribute vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`;

const FRAG = `
precision highp float;

uniform vec2  uRes;
uniform float uTime;
uniform float uAmp;      // wave height
uniform float uFreq;     // base frequency (higher = shorter, choppier waves)
uniform float uSpeed;
uniform float uDecay;    // how much the small waves contribute
uniform float uFoam;
uniform float uCloud;
uniform float uSunVis;
uniform float uHorizon;  // horizon height as a fraction of the screen
uniform vec3  uSkyTop;
uniform vec3  uSkyHor;
uniform vec3  uDeep;
uniform vec3  uShallow;
uniform vec3  uSun;
uniform vec3  uSunDir;
uniform float uSnow;     // marine snow drifting in the water, shows up as you go deeper

const float CAM_H = 2.4;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + 17.0; a *= 0.5; }
  return v;
}

// sum of sine waves. exp(sin(x) - 1) makes the crests pointy instead of round,
// and nudging p each loop bunches the crests together like real chop. returns 0..1
float waves(vec2 p, int detail) {
  float t = uTime * uSpeed;
  float freq = uFreq, w = 1.0, h = 0.0, sum = 0.0, angle = 0.0, spd = 1.0;
  for (int i = 0; i < 11; i++) {
    if (i >= detail) break;
    vec2 d = vec2(sin(angle), cos(angle));
    float x = dot(d, p) * freq + t * spd;
    float e = exp(sin(x) - 1.0);
    float de = e * cos(x);
    p -= d * de * w * 0.32;
    h += e * w;
    sum += w;
    w *= uDecay;
    freq *= 1.21;
    spd *= 1.09;
    angle += 2.399;
  }
  return h / sum;
}

float surface(vec2 p, int detail) { return (waves(p, detail) - 1.0) * uAmp; }

vec3 sky(vec3 d, float sunAmt) {
  float up = clamp(d.y, 0.0, 1.0);
  vec3 col = mix(uSkyHor, uSkyTop, pow(up, 0.55));
  float s = max(dot(d, uSunDir), 0.0);
  col += uSun * (pow(s, 10.0) * 0.12 + pow(s, 160.0) * 0.22) * uSunVis * sunAmt;
  col += uSun * smoothstep(0.99965, 0.9999, s) * 1.2 * uSunVis * sunAmt;
  if (uCloud > 0.01 && d.y > 0.0) {
    vec2 cp = d.xz / (d.y + 0.08) * 0.9 + vec2(uTime * 0.012 * uSpeed, 0.0);
    float c = fbm(cp);
    float cover = smoothstep(1.0 - uCloud, 1.15 - uCloud * 0.35, c);
    vec3 cloudCol = mix(uSkyHor, uSkyTop, 0.35) * (0.75 + 0.35 * uSunVis);
    col = mix(col, cloudCol, cover * smoothstep(0.0, 0.12, d.y) * 0.9);
  }
  return col;
}

void main() {
  vec2 frag = gl_FragCoord.xy;
  vec3 dir = normalize(vec3((frag.x - 0.5 * uRes.x) / uRes.y, frag.y / uRes.y - uHorizon, 1.15));
  vec3 col;
  bool water = dir.y <= -0.0015;

  if (!water) {
    col = sky(dir, 1.0);
  } else {
    // find where the ray hits the water, 4 steps is enough
    float t = CAM_H / -dir.y;
    for (int i = 0; i < 4; i++) {
      vec3 pos = vec3(0.0, CAM_H, 0.0) + dir * t;
      float h = surface(pos.xz, 6);
      t = (CAM_H - h) / -dir.y;
    }
    vec3 pos = vec3(0.0, CAM_H, 0.0) + dir * t;
    float eps = 0.03 + t * 0.003;
    float hc = surface(pos.xz, 11);
    float hx = surface(pos.xz + vec2(eps, 0.0), 11);
    float hz = surface(pos.xz + vec2(0.0, eps), 11);
    vec3 n = normalize(vec3(hc - hx, eps, hc - hz));
    n = normalize(mix(n, vec3(0.0, 1.0, 0.0), smoothstep(0.0, 160.0, t))); // calm the far field

    float fres = 0.04 + 0.96 * pow(1.0 - max(dot(n, -dir), 0.0), 5.0);
    vec3 r = reflect(dir, n);
    r.y = abs(r.y);
    vec3 refl = sky(r, 0.15);  // sun gets added separately below as a sharp glint
    float crest = clamp(hc / uAmp + 1.0, 0.0, 1.0);
    float contrast = 1.0 + uFoam * 0.5;  // darker troughs when it's rough
    vec3 body = mix(uDeep / contrast, uShallow * (0.9 + 0.2 * uFoam), pow(crest, 2.2 / contrast) * 0.85 + 0.1);
    // fake light through the wave faces, otherwise you can't see anything at night
    body += uShallow * pow(max(dot(n, -dir), 0.0), 3.0) * 0.12 * (1.0 - fres);
    col = mix(body, refl, fres);
    float s = max(dot(r, uSunDir), 0.0);
    col += uSun * (pow(s, 1400.0) * 2.2 + pow(s, 90.0) * 0.05) * uSunVis;

    if (uFoam > 0.01) {
      float breakup = noise(pos.xz * 3.0 + uTime * 0.6);
      float f = smoothstep(0.55, 0.88, crest + (breakup - 0.5) * 0.3) * uFoam;
      col = mix(col, mix(uSkyHor, vec3(0.92, 0.96, 1.0), 0.55), f * 0.7);
    }
    float fog = 1.0 - exp(-t * 0.011);
    col = mix(col, uSkyHor, fog);
  }

  // marine snow: slow specks sinking through the water once your anchors are deep
  if (water && uSnow > 0.01) {
    vec2 sp = frag / uRes.y * 34.0 + vec2(uTime * 0.12, uTime * 0.55);
    vec2 cell = floor(sp);
    float h = hash(cell);
    vec2 off = vec2(hash(cell + 7.1), hash(cell + 3.7)) - 0.5;
    float d = length(fract(sp) - 0.5 - off * 0.6);
    float speck = smoothstep(0.1, 0.0, d) * step(0.84, h);
    float tw = 0.55 + 0.45 * sin(uTime * 1.7 + h * 40.0);
    col += vec3(0.55, 0.9, 1.0) * speck * tw * uSnow * 0.6;
  }

  // rain (storm only)
  float rain = clamp(uFoam * 2.0 - 1.0, 0.0, 1.0);
  if (rain > 0.01) {
    vec2 rq = frag / uRes.y;
    rq.x += rq.y * 0.28;
    vec2 g = vec2(rq.x * 70.0, rq.y * 2.2 + uTime * 3.2);
    float h = hash(vec2(floor(g.x), 3.0));
    float y = fract(g.y + h * 13.0);
    float line = smoothstep(0.12, 0.0, abs(fract(g.x) - 0.5)) * smoothstep(0.0, 0.15, y) * smoothstep(0.45, 0.15, y);
    col += mix(uSkyHor, vec3(1.0), 0.5) * line * step(0.8, h) * 0.12 * rain;
  }

  // vignette + a bit of noise so the gradients don't band
  vec2 q = frag / uRes;
  col *= 0.88 + 0.12 * pow(16.0 * q.x * q.y * (1.0 - q.x) * (1.0 - q.y), 0.2);
  col += (hash(frag + fract(uTime)) - 0.5) / 255.0;
  gl_FragColor = vec4(col, 1.0);
}
`;

// values per sea state. frame() eases towards these so changes roll in slowly
export const SEA_PARAMS = {
  calm: { amp: 0.2, freq: 0.42, speed: 0.6, decay: 0.64, foam: 0.0, cloud: 0.14, sunVis: 1.0, grey: 0.0 },
  open: { amp: 0.6, freq: 0.5, speed: 1.0, decay: 0.75, foam: 0.25, cloud: 0.45, sunVis: 0.7, grey: 0.25 },
  storm: { amp: 2.6, freq: 0.27, speed: 1.45, decay: 0.78, foam: 1.0, cloud: 0.92, sunVis: 0.1, grey: 0.55 },
};

// [skyTop, skyHorizon, deepWater, shallowWater, sun, sunElevation]
const PALETTES = {
  dark: {
    night: ['#060D1C', '#1B3050', '#061626', '#1E5570', '#C9DAF5', 0.2],
    dawn: ['#1A2240', '#B9705C', '#0A1C2B', '#2A6478', '#FFB27A', 0.05],
    day: ['#0D2A44', '#3D7893', '#062438', '#2A7590', '#FFF1D0', 0.5],
    dusk: ['#141A36', '#A4547A', '#0B1A2C', '#2D5873', '#FF9A6B', 0.04],
  },
  light: {
    night: ['#93A8C6', '#CBD7E6', '#2B5C78', '#6BA6BD', '#F2F5FF', 0.22],
    dawn: ['#8FB3D9', '#F5C6A5', '#2A6C86', '#6FBCCB', '#FFD6A8', 0.05],
    day: ['#78B4DC', '#DDEFF6', '#1C6E8B', '#58C0CD', '#FFFBEA', 0.5],
    dusk: ['#A3AED6', '#F3C3B6', '#2A5D7C', '#6AA7BC', '#FFC39A', 0.04],
  },
};

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const lerp = (a, b, t) => a + (b - a) * t;
const mixc = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));
const smooth = (t) => t * t * (3 - 2 * t);
// what the water turns into at the bottom of the trenches
const ABYSS = { deep: hex('#01040b'), shallow: hex('#0a3350'), sky: hex('#050d1a') };
const greyOut = (c, k) => {
  const l = c[0] * 0.3 + c[1] * 0.55 + c[2] * 0.15;
  const tint = [0.82, 0.88, 1.0];
  return c.map((v, i) => lerp(v, l * tint[i] * 0.92, k));
};

export function createOcean(canvas, { reducedMotion = false } = {}) {
  const gl = canvas.getContext('webgl', { antialias: false, alpha: false, depth: false, powerPreference: 'low-power' });
  if (!gl) return null;

  const compile = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  };

  let prog, loc, raf = 0, last = 0, time = 0, running = false, needsFrame = true, horizon = 0.56, baseHorizon = 0.56;
  let depth = 0, depthTarget = 0; // 0 at the surface, 1 at the bottom of the trenches
  const cur = { ...SEA_PARAMS.calm };
  let target = { ...SEA_PARAMS.calm };
  let paletteKey = ['dark', 'night'];
  const pal = {};

  function init() {
    prog = gl.createProgram();
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const aPos = gl.getAttribLocation(prog, 'aPos');
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
    loc = {};
    for (const name of ['uRes', 'uTime', 'uAmp', 'uFreq', 'uSpeed', 'uDecay', 'uFoam', 'uCloud', 'uSunVis', 'uHorizon',
      'uSkyTop', 'uSkyHor', 'uDeep', 'uShallow', 'uSun', 'uSunDir', 'uSnow']) {
      loc[name] = gl.getUniformLocation(prog, name);
    }
  }

  let quality = 1;
  function resize() {
    // render at about half res. it's blurry water anyway and it saves a lot of gpu
    const scale = Math.min(window.devicePixelRatio || 1, 1) * (innerWidth > 1400 ? 0.5 : 0.6) * quality;
    const w = Math.max(1, Math.round(innerWidth * scale));
    const h = Math.max(1, Math.round(innerHeight * scale));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      gl.viewport(0, 0, w, h);
    }
    baseHorizon = innerWidth < 820 ? 0.6 : 0.56;
    needsFrame = true;
  }

  function computePalette() {
    const [theme, tod] = paletteKey;
    const p = PALETTES[theme][tod];
    const grey = cur.grey;
    // deeper anchors: darker water, a dimmer sky, and the horizon climbs so you look down into the sea
    const d = smooth(Math.min(1, Math.max(0, depth)));
    // nothing covers the ocean any more, so in light mode the water stays pale enough for dark text
    const light = theme === 'light';
    const k = light ? 0.35 : 1;
    const pale = (c) => (light ? mixc(c, [1, 1, 1], 0.38) : c);
    pal.skyTop = mixc(greyOut(hex(p[0]), grey), ABYSS.sky, d * 0.5 * k);
    pal.skyHor = mixc(greyOut(hex(p[1]), grey), ABYSS.shallow, d * 0.45 * k);
    pal.deep = pale(mixc(greyOut(hex(p[2]), grey * 0.8), ABYSS.deep, d * 0.9 * k));
    pal.shallow = pale(mixc(greyOut(hex(p[3]), grey), ABYSS.shallow, d * 0.75 * k));
    horizon = lerp(baseHorizon, 0.86, d);
    pal.sun = hex(p[4]);
    const elev = p[5];
    // put the sun/moon behind the sidebar (or near the left edge on phones), whatever the window
    // size, so its glint on the water never lands under text. the view ray's x/z is 1.15 * screen
    // offset / height, so solve for the direction that lands on that spot
    const w = innerWidth || 1;
    const h = innerHeight || 1;
    const targetX = w > 820 ? 110 : w * 0.12;
    const sd = [(targetX - w / 2) / (1.15 * h), elev, 1.0];
    const len = Math.hypot(...sd);
    pal.sunDir = sd.map((v) => v / len);
  }

  function draw() {
    computePalette();
    gl.uniform2f(loc.uRes, canvas.width, canvas.height);
    gl.uniform1f(loc.uTime, time);
    gl.uniform1f(loc.uAmp, cur.amp);
    gl.uniform1f(loc.uFreq, cur.freq);
    gl.uniform1f(loc.uSpeed, cur.speed);
    gl.uniform1f(loc.uDecay, cur.decay);
    gl.uniform1f(loc.uFoam, cur.foam);
    gl.uniform1f(loc.uCloud, cur.cloud);
    gl.uniform1f(loc.uSunVis, cur.sunVis * (1 - 0.85 * smooth(Math.min(1, Math.max(0, depth)))));
    gl.uniform1f(loc.uHorizon, horizon);
    gl.uniform3fv(loc.uSkyTop, pal.skyTop);
    gl.uniform3fv(loc.uSkyHor, pal.skyHor);
    gl.uniform3fv(loc.uDeep, pal.deep);
    gl.uniform3fv(loc.uShallow, pal.shallow);
    gl.uniform3fv(loc.uSun, pal.sun);
    gl.uniform3fv(loc.uSunDir, pal.sunDir);
    gl.uniform1f(loc.uSnow, smooth(Math.min(1, Math.max(0, (depth - 0.25) / 0.6))));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  // adaptive quality: if frames keep arriving late (a weak or software GPU), render the water at
  // a lower resolution, down to a floor. it's soft, blurry water, so the drop is hard to see
  let slow = 0, sampled = 0;
  function adapt(gap) {
    if (quality <= 0.4 || document.hidden) return;
    sampled++;
    if (gap > 70) slow++;
    if (sampled >= 45) {
      if (slow / sampled > 0.5) {
        quality = Math.max(0.4, quality * 0.7);
        resize();
      }
      slow = sampled = 0;
    }
  }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min((now - (last || now)) / 1000, 0.1);
    // ~30fps, it's just a background
    if (now - last < 32 && !needsFrame) return;
    if (last && now - last < 1000) adapt(now - last);
    last = now;
    const k = 1 - Math.exp(-dt * 0.9);
    let settling = false;
    for (const key in target) {
      const next = lerp(cur[key], target[key], k);
      if (Math.abs(next - target[key]) > 1e-3) settling = true;
      cur[key] = next;
    }
    depth = lerp(depth, depthTarget, k);
    if (Math.abs(depth - depthTarget) > 1e-3) settling = true;
    if (!reducedMotion) time = (time + dt) % 3600;
    if (reducedMotion && !settling && !needsFrame) return;
    needsFrame = false;
    draw();
  }

  function start() {
    if (running) return;
    running = true;
    last = 0;
    raf = requestAnimationFrame(frame);
  }
  function stop() {
    running = false;
    cancelAnimationFrame(raf);
  }

  const onVisibility = () => (document.hidden ? stop() : start());
  const onLost = (e) => {
    e.preventDefault();
    stop();
  };
  const onRestored = () => {
    init();
    resize();
    start();
  };

  init();
  resize();
  addEventListener('resize', resize);
  document.addEventListener('visibilitychange', onVisibility);
  canvas.addEventListener('webglcontextlost', onLost);
  canvas.addEventListener('webglcontextrestored', onRestored);
  if (reducedMotion) time = 12.0; // a pleasant still frame
  start();

  return {
    setSea(state, { instant = false } = {}) {
      target = { ...(SEA_PARAMS[state] || SEA_PARAMS.calm) };
      if (instant) Object.assign(cur, target);
      needsFrame = true;
    },
    /** 0 = sunlight zone, 1 = the bottom of the trenches */
    setDepth(d, { instant = false } = {}) {
      depthTarget = Math.min(1, Math.max(0, d));
      if (instant) depth = depthTarget;
      needsFrame = true;
    },
    setPalette(theme, tod) {
      paletteKey = [theme === 'light' ? 'light' : 'dark', tod];
      needsFrame = true;
    },
    destroy() {
      stop();
      removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', onVisibility);
    },
  };
}
