import * as THREE from 'three';

const textureCache = new Map();
const geometryCache = new Map();

export function seededRandom(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function makeCanvas(width, height = width) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function texture(canvas, colorSpace = THREE.NoColorSpace) {
  const result = new THREE.CanvasTexture(canvas);
  result.colorSpace = colorSpace;
  return result;
}

function makePBR(key, { mobile = false, hero = true, seed, includeNormal = true, tile = false }, base, fallback, sample, strength) {
  const size = mobile ? (hero ? 512 : 256) : (hero ? 1024 : 512);
  const cacheKey = [key, size, seed, includeNormal].join(':');
  if (textureCache.has(cacheKey)) return textureCache.get(cacheKey);

  const canvases = Array.from({ length: includeNormal ? 3 : 2 }, () => makeCanvas(size));
  const contexts = canvases.map(canvas => canvas.getContext('2d'));
  const images = canvases.map((_, i) => contexts[i]?.createImageData?.(size, size));
  if (images.some(img => !img || !img.data)) {
    const colors = [
      `rgb(${base.join(',')})`,
      `rgb(${fallback},${fallback},${fallback})`,
      'rgb(128,128,255)'
    ];
    contexts.forEach((ctx, i) => {
      if (!ctx) return;
      ctx.fillStyle = colors[i];
      ctx.fillRect(0, 0, size, size);
    });
  } else {
    const [color, roughness, normal] = images.map(img => img.data);
    const height = normal && new Float32Array(size * size);
    const surface = sample(seededRandom(seed), size);
    const pixel = { tone: 0, height: 0, roughness: 0 };
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const i = y * size + x, rgba = i * 4;
        surface(x, y, pixel);
        if (height) height[i] = pixel.height;
        color[rgba] = base[0] + pixel.tone;
        color[rgba + 1] = base[1] + pixel.tone;
        color[rgba + 2] = base[2] + pixel.tone * 1.1;
        roughness[rgba] = roughness[rgba + 1] = roughness[rgba + 2] = pixel.roughness * 255;
        color[rgba + 3] = roughness[rgba + 3] = 255;
      }
    }
    // Repeating surfaces read their neighbours across the seam, so tiles join without a line.
    const near = i => tile ? (i + size) % size : THREE.MathUtils.clamp(i, 0, size - 1);
    if (height) for (let y = 0; y < size; y++) {
      const up = near(y - 1) * size, down = near(y + 1) * size;
      const row = y * size;
      for (let x = 0; x < size; x++) {
        const dx = (height[row + near(x - 1)] - height[row + near(x + 1)]) * strength;
        // Canvas rows grow in the opposite direction to the texture's V coordinate.
        const dy = (height[down + x] - height[up + x]) * strength;
        const z = 127.5 / Math.hypot(dx, dy, 1);
        const rgba = (row + x) * 4;
        normal[rgba] = 127.5 + dx * z;
        normal[rgba + 1] = 127.5 + dy * z;
        normal[rgba + 2] = 127.5 + z;
        normal[rgba + 3] = 255;
      }
    }
    contexts.forEach((ctx, i) => ctx.putImageData(images[i], 0, 0));
  }

  const [map, roughnessMap, normalMap] = canvases.map((canvas, i) =>
    texture(canvas, i === 0 ? THREE.SRGBColorSpace : THREE.NoColorSpace));
  const result = { map, roughnessMap };
  if (normalMap) result.normalMap = normalMap;
  if (tile) for (const item of Object.values(result)) item.wrapS = item.wrapT = THREE.RepeatWrapping;
  textureCache.set(cacheKey, result);
  return result;
}

// Duck canvas: a plain weave with uneven yarns and a heavier reinforcing yarn every eighth thread.
export function createTarpCanvasPBRSet({ seed = 5387, ...tier } = {}) {
  return makePBR('tarp-canvas', { ...tier, seed, tile: true }, [74, 95, 80], 228, (random, size) => {
    const threads = 64;
    const yarns = [0, 1].map(() => Float32Array.from({ length: threads }, () => random() - .5));
    const drift = Array.from({ length: threads }, () => random() * Math.PI * 2);
    return (x, y, pixel) => {
      const a = x / size * threads, b = y / size * threads;
      const i = Math.floor(a), j = Math.floor(b);
      const fa = a - i - .5, fb = b - j - .5;
      const warpOver = (i + j) % 2 === 0;
      const yarn = warpOver ? i : j;
      const across = warpOver ? fa : fb, along = warpOver ? fb : fa;
      const heavy = yarn % 8 === 0 ? 1 : 0;
      const round = Math.sqrt(Math.max(0, 1 - (across * (1.95 - heavy * .12)) ** 2));
      const crown = .55 + .45 * Math.cos(along * Math.PI);
      const slub = yarns[warpOver ? 0 : 1][yarn]
        + .35 * Math.sin((warpOver ? y : x) / size * Math.PI * 6 + drift[yarn]);
      const noise = random() - .5;
      pixel.height = round * crown * (1 + heavy * .28) + slub * .10 + noise * .07;
      pixel.tone = (round * crown - .55) * 30 + slub * 9 + heavy * 5 + noise * 9;
      pixel.roughness = THREE.MathUtils.clamp(.95 - round * crown * .11 + slub * .03 + noise * .03, .78, .98);
    };
  }, tier.mobile ? .62 : 1.15);
}

// Hem tape with two rows of lockstitch. U runs along the seam, V across it.
export function createTarpSeamPBRSet({ seed = 1973, ...tier } = {}) {
  return makePBR('tarp-seam', { ...tier, seed, hero: false, tile: true }, [70, 90, 76], 224, (random, size) => {
    const along = 32, across = 6, stitches = 12;
    const yarns = Float32Array.from({ length: along + across }, () => random() - .5);
    return (x, y, pixel) => {
      const u = x / size, v = y / size, noise = random() - .5;
      const a = u * along, b = v * across, i = Math.floor(a), j = Math.floor(b);
      const over = (i + j) % 2 === 0;
      const crossing = over ? a - i - .5 : b - j - .5;
      const round = Math.sqrt(Math.max(0, 1 - (crossing * 1.95) ** 2));
      const yarn = yarns[over ? i : along + j];
      const edge = Math.max(0, 1 - Math.min(v, 1 - v) / .07);
      const row = Math.min(Math.abs(v - .24), Math.abs(v - .76));
      const phase = Math.abs(u * stitches % 1 - .5);
      const stitch = Math.max(0, 1 - (row / .036) ** 2) * THREE.MathUtils.smoothstep(.36 - phase, 0, .05);
      const pucker = Math.max(0, 1 - row / .12) * (1 - stitch) * (.55 + phase);
      pixel.height = round * .55 + yarn * .1 + noise * .06 - edge * 1.6 - pucker * 1.5 + Math.sqrt(stitch) * 1.7;
      pixel.tone = (round - .6) * 22 + yarn * 8 + noise * 8 - edge * 20 - pucker * 26 + stitch * 92;
      pixel.roughness = THREE.MathUtils.clamp(.93 - round * .07 - stitch * .22 + noise * .03, .62, .98);
    };
  }, tier.mobile ? .5 : .85);
}

// One tile covers half the wrapped perimeter. The film climbs one band pitch per tile, so the
// helical overlap closes on itself after a full turn. Relief is measured in 2048 px texels.
export const STRETCH_FILM_CORNERS = [.544, .99];
export function createStretchFilmSet({ mobile = false, seed = 7340 } = {}) {
  const width = mobile ? 1024 : 2048, height = width / 2, texel = 2048 / width;
  const cacheKey = ['stretch-film', width, seed].join(':');
  if (textureCache.has(cacheKey)) return textureCache.get(cacheKey);
  const canvases = [makeCanvas(width, height), makeCanvas(width, height)];
  const contexts = canvases.map(canvas => canvas.getContext('2d'));
  const images = contexts.map(ctx => ctx?.createImageData?.(width, height));
  if (images.some(img => !img || !img.data)) {
    ['rgb(48,48,48)', 'rgb(128,128,255)'].forEach((color, i) => {
      if (!contexts[i]) return;
      contexts[i].fillStyle = color;
      contexts[i].fillRect(0, 0, width, height);
    });
  } else {
    const random = seededRandom(seed), bands = 8, lineCount = 40, turn = Math.PI * 2;
    const relief = new Float32Array(width * height), haze = new Float32Array(width * height);
    const lines = Float32Array.from({ length: lineCount }, () => random() - .5);
    const smooth = THREE.MathUtils.smoothstep;
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const u = x / width, v = 1 - (y + .5) / height, i = y * width + x;
      const climb = v * bands - u, phase = climb - Math.floor(climb), edge = phase * 128;
      const cell = phase * lineCount, c = Math.floor(cell);
      const line = THREE.MathUtils.lerp(lines[c], lines[(c + 1) % lineCount], cell - c);
      const overlap = smooth(phase, 0, .02) * (1 - smooth(phase, .36, .40));
      const rope = Math.exp(-(((edge - 3) / 2.2) ** 2));
      const hem = 1 - smooth(Math.min(v, 1 - v), 0, .035);
      relief[i] = 5.2 * Math.sin(turn * (3 * u + 1.7 * v) + 1.3) + 3.1 * Math.sin(turn * (7 * u - 2.4 * v) + .4)
        + 1.5 * Math.sin(turn * (13 * u + 5.1 * v) + 2.2)
        + line * .62 + overlap * 1.1 + rope * 2.0 + hem * Math.sin(turn * (46 * u + 2 * v)) * 1.8;
      haze[i] = .13 + overlap * .055 + rope * .27 + line * .022 + hem * .13;
    }
    // Tension creases rise to a ridge with a shallow trough on either side.
    function crease(u, v, angle, length, halfWidth, bend, amount) {
      const cos = Math.cos(angle), sin = Math.sin(angle), cx = u * 2048, cy = (1 - v) * 1024;
      const reachX = Math.abs(cos) * length + 3 * halfWidth + Math.abs(bend);
      const reachY = Math.abs(sin) * length + 3 * halfWidth + Math.abs(bend);
      const y0 = Math.max(0, Math.floor((cy - reachY) / texel)), y1 = Math.min(height - 1, Math.ceil((cy + reachY) / texel));
      const x0 = Math.floor((cx - reachX) / texel), x1 = Math.ceil((cx + reachX) / texel);
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const dx = x * texel - cx, dy = y * texel - cy;
        const along = (dx * cos + dy * sin) / length;
        if (Math.abs(along) >= 1) continue;
        const taper = (1 - along * along) ** 2;
        const across = Math.abs(-dx * sin + dy * cos - bend * along * along) / halfWidth;
        if (across > 3) continue;
        const ridge = Math.exp(-across * across * 1.5), trough = Math.exp(-((across - 1.7) ** 2) * 1.6);
        const i = y * width + (x % width + width) % width;
        relief[i] += (ridge - trough * .32) * taper * amount;
        haze[i] += ridge * taper * amount * .034;
      }
    }
    const either = () => random() < .5 ? -1 : 1;
    for (const corner of STRETCH_FILM_CORNERS) for (const side of [-1, 1]) for (let i = 0; i < 11; i++) {
      const length = 130 + random() * 260, angle = either() * (.10 + random() * .58);
      crease(corner + side * length * Math.cos(angle) * .9 / 2048, .05 + (i + random()) / 11 * .9,
        angle, length, 4 + random() * 6, (random() - .5) * 50, 2.4 + random() * 2.8);
    }
    for (let i = 0; i < 58; i++) {
      crease(random(), random(), either() * (.06 + random() * .75), 45 + random() * 170,
        2.6 + random() * 4.4, (random() - .5) * 36, 1.2 + random() * 2.1);
    }
    const [alpha, normal] = images.map(img => img.data);
    for (let y = 0; y < height; y++) {
      const row = y * width, up = Math.max(0, y - 1) * width, down = Math.min(height - 1, y + 1) * width;
      for (let x = 0; x < width; x++) {
        const dx = (relief[row + (x + width - 1) % width] - relief[row + (x + 1) % width]) * .5 / texel;
        const dy = (relief[down + x] - relief[up + x]) * .5 / texel;
        const z = 127.5 / Math.hypot(dx, dy, 1), rgba = (row + x) * 4;
        normal[rgba] = 127.5 + dx * z;
        normal[rgba + 1] = 127.5 + dy * z;
        normal[rgba + 2] = 127.5 + z;
        alpha[rgba] = alpha[rgba + 1] = alpha[rgba + 2] = Math.min(.62, haze[row + x]) * 255;
        normal[rgba + 3] = alpha[rgba + 3] = 255;
      }
    }
    contexts.forEach((ctx, i) => ctx.putImageData(images[i], 0, 0));
  }
  const [alphaMap, normalMap] = canvases.map(canvas => texture(canvas));
  alphaMap.wrapS = normalMap.wrapS = THREE.RepeatWrapping;
  const result = { alphaMap, normalMap };
  textureCache.set(cacheKey, result);
  return result;
}

// Plain alpha blending would fade the highlights together with the plastic. Clear plastic keeps its
// reflections, so the specular part adds its own coverage while the body stays see-through.
export class ClearPlasticMaterial extends THREE.MeshPhysicalMaterial {
  onBeforeCompile(shader) {
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
      vec3 plasticGloss = totalSpecular;
      #ifdef USE_CLEARCOAT
        plasticGloss = totalSpecular * ( 1.0 - material.clearcoat * Fcc )
          + ( clearcoatSpecularDirect + clearcoatSpecularIndirect ) * material.clearcoat;
      #endif
      vec3 plasticBody = max( outgoingLight - plasticGloss, vec3( 0.0 ) );
      // Mapped films run at full opacity, so X-ray mode can fade body and gloss together.
      #ifdef USE_ALPHAMAP
        plasticGloss *= opacity;
      #endif
      float bodyAlpha = diffuseColor.a;
      float glossAlpha = clamp( dot( plasticGloss, vec3( 0.2126, 0.7152, 0.0722 ) ), 0.0, 1.0 );
      diffuseColor.a = clamp( bodyAlpha + ( 1.0 - bodyAlpha ) * glossAlpha, 0.001, 0.94 );
      outgoingLight = ( plasticBody * bodyAlpha + plasticGloss ) / diffuseColor.a;
      #include <opaque_fragment>`);
  }
}

// Flexible sheets bend in the vertex shader. Every clone of a material shares these uniforms, so one
// assignment moves the whole sheet. The resting values leave each vertex exactly where it was built.
export const clothMotion = { clothLine: { value: 100 }, clothWave: { value: 0 }, clothFloor: { value: -100 } };
export const filmMotion = {
  filmStretch: { value: 0 }, filmWrinkle: { value: 0 }, filmPull: { value: 0 }, filmLag: { value: 0 }, filmFade: { value: 1 }
};
export const foilMotion = { foilCrinkle: { value: 0 } };

function flex(shader, uniforms, head, point, normal = '') {
  Object.assign(shader.uniforms, uniforms);
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>\n${head}`)
    .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${normal}`)
    .replace('#include <begin_vertex>', `#include <begin_vertex>\n${point}`);
}

// The tarpaulin rolls over a line that travels from the front edge to the rear. Height above the
// roof turns with the roll, so the hanging skirt swings over instead of shearing.
const clothHead = `
  uniform float clothLine;
  uniform float clothWave;
  uniform float clothFloor;
  float clothTurn( float z ) { return clamp( ( z - clothLine ) / 0.17, 0.0, PI ); }
  vec3 clothPoint( vec3 p ) {
    float past = max( p.z - clothLine, 0.0 );
    float turn = clothTurn( p.z );
    float above = ( p.y - 2.77 ) * ( 1.0 - 0.65 * smoothstep( 1.5, PI, turn ) );
    vec3 q = p;
    if ( past > 0.0 ) {
      q.z = clothLine + sin( turn ) * ( 0.17 - above ) - max( past - PI * 0.17, 0.0 );
      q.y = 2.77 + 0.17 * ( 1.0 - cos( turn ) ) + above * cos( turn );
    }
    q.y += clothWave * ( sin( p.x * 3.1 + p.z * 4.3 + clothLine * 5.0 ) + 0.5 * sin( p.x * 7.7 - p.z * 2.9 - clothLine * 8.0 ) );
    q.y = max( q.y, clothFloor + 0.05 + 0.025 * sin( p.x * 9.0 + p.z * 7.0 ) );
    return q;
  }`;
const clothBend = 'transformed = clothPoint( position );';
const clothShade = `
  float clothCos = cos( clothTurn( position.z ) ), clothSin = sin( clothTurn( position.z ) );
  objectNormal = vec3(
    objectNormal.x - clothWave * 3.1 * cos( position.x * 3.1 + position.z * 4.3 + clothLine * 5.0 ),
    objectNormal.y * clothCos + objectNormal.z * clothSin,
    objectNormal.z * clothCos - objectNormal.y * clothSin );`;

export class ClothMaterial extends THREE.MeshStandardMaterial {
  onBeforeCompile(shader) { flex(shader, clothMotion, clothHead, clothBend, clothShade); }
  customProgramCacheKey() { return 'btc-cloth'; }
}

// The moving cloth casts the shadow of its bent shape.
export class ClothDepthMaterial extends THREE.MeshDepthMaterial {
  onBeforeCompile(shader) { flex(shader, clothMotion, clothHead, clothBend); }
  customProgramCacheKey() { return 'btc-cloth-depth'; }
}

// Stretch film: the upper edge leads, the lower edge trails and then snaps back.
export class FilmMaterial extends ClearPlasticMaterial {
  onBeforeCompile(shader) {
    super.onBeforeCompile(shader);
    flex(shader, filmMotion, `
      uniform float filmStretch;
      uniform float filmWrinkle;
      uniform float filmPull;
      uniform float filmLag;`, `
      float filmHeight = clamp( ( position.y - 0.49 ) / 1.82, 0.0, 1.0 );
      float filmRipple = filmWrinkle * ( sin( position.y * 34.0 + position.x * 11.0 - position.z * 9.0 )
        + 0.6 * sin( position.y * 61.0 - ( position.x + position.z ) * 17.0 ) );
      transformed.xz += position.xz / max( length( position.xz ), 0.001 ) * filmRipple * 0.008;
      transformed.xz *= 1.0 - 0.022 * filmPull;
      transformed.y += filmStretch * 0.11 * filmHeight - filmLag * ( 1.0 - filmHeight );
      // Only the loose flap reaches beyond the wrapped wall, so it answers the pull on its own.
      float filmFlap = smoothstep( 1.13, 1.235, - position.x );
      transformed.x -= filmFlap * filmStretch * 0.05;
      transformed.z -= filmFlap * filmStretch * 0.03;`, `
      objectNormal.y -= filmWrinkle * 0.27 * ( cos( position.y * 34.0 + position.x * 11.0 - position.z * 9.0 )
        + 1.07 * cos( position.y * 61.0 - ( position.x + position.z ) * 17.0 ) );`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float filmFade;')
      .replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.a *= filmFade;');
  }
  customProgramCacheKey() { return 'btc-film'; }
}

// Laminated foil keeps its panels and only crackles locally when a neighbouring layer moves.
export class FoilMaterial extends THREE.MeshStandardMaterial {
  onBeforeCompile(shader) {
    flex(shader, foilMotion, 'uniform float foilCrinkle;', `
      transformed += normal * foilCrinkle * 0.011 * (
        sin( position.y * 17.0 + position.x * 13.0 ) * sin( position.z * 19.0 - position.y * 11.0 + position.x * 7.0 )
        + 0.5 * sin( ( position.x + position.z ) * 31.0 + position.y * 27.0 ) );`, `
      objectNormal += foilCrinkle * 0.16 * vec3(
        sin( position.y * 23.0 + position.z * 17.0 ),
        cos( position.x * 19.0 - position.z * 29.0 ),
        sin( position.x * 21.0 + position.y * 31.0 ) );`);
  }
  customProgramCacheKey() { return 'btc-foil'; }
}

// Outline of a wrapped block seen from above. Distance runs left to right as seen from outside:
// front, right, back, left. Shared by the film and the tarpaulin skirt.
export function roundedRectPath(halfX, halfZ, radius) {
  const w = 2 * (halfX - radius), d = 2 * (halfZ - radius), arc = Math.PI / 2 * radius;
  const sides = [
    { length: w, x: -w / 2, z: halfZ, dx: 1, dz: 0, nx: 0, nz: 1 },
    { length: d, x: halfX, z: d / 2, dx: 0, dz: -1, nx: 1, nz: 0 },
    { length: w, x: w / 2, z: -halfZ, dx: -1, dz: 0, nx: 0, nz: -1 },
    { length: d, x: -halfX, z: -d / 2, dx: 0, dz: 1, nx: -1, nz: 0 }
  ];
  let start = 0;
  for (const side of sides) {
    side.start = start;
    start += side.length + arc;
  }
  const length = start;
  return {
    length, arc, sides,
    at(distance) {
      const s = (distance % length + length) % length;
      const side = sides.findLast(item => s >= item.start);
      const run = s - side.start;
      if (run <= side.length) {
        return { x: side.x + side.dx * run, z: side.z + side.dz * run, nx: side.nx, nz: side.nz };
      }
      const angle = (run - side.length) / radius, cos = Math.cos(angle), sin = Math.sin(angle);
      const nx = side.nx * cos + side.dx * sin, nz = side.nz * cos + side.dz * sin;
      return {
        x: side.x + side.dx * side.length + (nx - side.nx) * radius,
        z: side.z + side.dz * side.length + (nz - side.nz) * radius, nx, nz
      };
    },
    // Sample positions for flat runs and corner arcs.
    stations(flatSteps, arcSteps) {
      const result = [];
      for (const side of sides) {
        for (let i = 0; i < flatSteps; i++) result.push(side.start + side.length * i / flatSteps);
        for (let i = 0; i < arcSteps; i++) result.push(side.start + side.length + arc * i / arcSteps);
      }
      return [...result, length];
    }
  };
}

export function createWoodPBRSet({ orientation = 'horizontal', seed = 6157, ...tier } = {}) {
  return makePBR(`pine-${orientation}`, { ...tier, seed }, [183, 154, 117], 218, (random, size) => {
    const fibers = Float32Array.from({ length: 720 }, () => random() - .5);
    const knots = Array.from({ length: 4 }, () => ({
      u: .1 + random() * .8,
      v: .12 + random() * .76,
      length: .033 + random() * .025,
      width: .024 + random() * .025
    }));
    const along = Array.from({ length: size }, (_, i) => ({
      bend: .006 * Math.sin(i / size * 8) + .004 * Math.sin(i / size * 19),
      wear: Math.max(0, 1 - Math.min(i, size - 1 - i) / (size * .04))
    }));
    const vertical = orientation === 'vertical';
    return (x, y, pixel) => {
      const a = vertical ? y : x, b = vertical ? x : y;
      const u = a / size, v = b / size;
      let line = v + along[a].bend, knotTone = 0;
      for (const knot of knots) {
        const du = (u - knot.u) / knot.length, dv = (v - knot.v) / knot.width;
        const distance = du * du + dv * dv;
        if (distance < 9) {
          const falloff = Math.exp(-distance * .7);
          line += (v >= knot.v ? 1 : -1) * .035 * falloff;
          knotTone -= falloff * (10 + 7 * Math.cos(Math.sqrt(distance) * 15));
        }
      }
      const row = (line + .025) * 650;
      const i = Math.floor(row);
      const fiber = THREE.MathUtils.lerp(fibers[Math.max(0, i)], fibers[Math.max(0, i + 1)], row - i);
      const growth = Math.sin(line * 122) * .55 + Math.sin(line * 271) * .45;
      const noise = random() - .5;
      const edge = Math.max(0, 1 - Math.min(v, 1 - v) * 110);
      const wear = along[a].wear * (.45 + fiber * .75);
      pixel.height = fiber * .43 + growth * .12 + noise * .04 + knotTone * .009 - edge * .12;
      pixel.tone = fiber * 24 + growth * 10 + knotTone + noise * 5 + wear * 19 - edge * 13;
      pixel.roughness = THREE.MathUtils.clamp(.86 + fiber * .064 + noise * .04 - wear * .14, .76, .92);
    };
  }, 1.1);
}

export function createBrushedMetalPBRSet({ seed = 4021, ...tier } = {}) {
  return makePBR('brushed-metal', { ...tier, seed }, [199, 207, 213], 85, (random, size) => {
    const streaks = Float32Array.from({ length: size }, () => random() - .5);
    const bands = Float32Array.from({ length: size }, (_, y) => Math.sin(y / size * 210));
    const variation = Float32Array.from({ length: size }, (_, x) => .85 + .15 * Math.cos(x / size * 22));
    return (x, y, pixel) => {
      const brush = streaks[y] * variation[x], noise = random() - .5;
      pixel.tone = brush * 14 + bands[y] * 3 + noise * 2.5;
      pixel.height = brush * .24 + bands[y] * .024 + noise * .022;
      pixel.roughness = .33 + brush * .12 + bands[y] * .022 + noise * .015;
    };
  }, .85);
}

export function createPowderCoatPBRSet({ graphite = false, seed = 8609, ...tier } = {}) {
  const base = graphite ? [46, 56, 68] : [223, 228, 233];
  return makePBR(`powder-coat-${graphite}`, { ...tier, seed, includeNormal: !tier.mobile }, base, 128, (random, size) => {
    const row = size + 1;
    const grains = Float32Array.from({ length: row * row }, () => random() - .5);
    return (x, y, pixel) => {
      const i = y * row + x;
      const pebble = (grains[i] + grains[i + 1] + grains[i + row] + grains[i + row + 1]) * .5;
      pixel.tone = pebble * 5;
      pixel.height = pebble * .25;
      pixel.roughness = THREE.MathUtils.clamp(.50 + pebble * .15, .42, .58);
    };
  }, .85);
}

export function createVacuumFoilPBRSet({ seed = 2917, mobile = false, hero = true } = {}) {
  return makePBR('vacuum-foil', { seed, mobile, hero }, [206, 214, 222], 82, (random, size) => {
    const grid = 17;
    const pockets = Float32Array.from({ length: (grid + 1) ** 2 }, () => random() - .5);
    const creases = Array.from({ length: 34 }, (_, i) => {
      const angle = (i % 2 ? 1 : -1) * (.34 + random() * .85);
      return {
        u: random(), v: random(),
        cos: Math.cos(angle), sin: Math.sin(angle),
        length: .09 + random() * .24,
        width: .004 + random() * .009,
        bend: (random() - .5) * .08
      };
    });
    const warp = Float32Array.from({ length: size }, (_, i) =>
      Math.sin(i / size * 19) * .16 + Math.sin(i / size * 41) * .09);
    return (x, y, pixel) => {
      const u = x / size, v = y / size;
      // Piecewise planar pockets give the compressed foil angular reflections.
      const gx = THREE.MathUtils.clamp(u * grid + warp[y], 0, grid - .001);
      const gy = THREE.MathUtils.clamp(v * grid + warp[x], 0, grid - .001);
      const ix = Math.floor(gx), iy = Math.floor(gy);
      const a = gx - ix, b = gy - iy, row = grid + 1, p = iy * row + ix;
      const lower = pockets[p + 1] * a + pockets[p + row] * b + pockets[p] * (1 - a - b);
      const upper = pockets[p + 1] * (1 - b) + pockets[p + row] * (1 - a) + pockets[p + row + 1] * (a + b - 1);
      const pocket = a + b < 1 ? lower : upper;
      let ridge = 0, fold = 0;
      for (const crease of creases) {
        const du = u - crease.u, dv = v - crease.v;
        const along = (du * crease.cos + dv * crease.sin) / crease.length;
        if (Math.abs(along) >= 1) continue;
        const across = (-du * crease.sin + dv * crease.cos - crease.bend * along * along) / crease.width;
        const taper = 1 - along * along;
        ridge += Math.max(0, 1 - Math.abs(across)) * taper;
        fold += Math.max(0, 1 - Math.abs(across - 1.25) / 2) * taper;
      }
      const noise = random() - .5;
      pixel.height = pocket * .38 + ridge * .58 - fold * .31 + noise * .019;
      pixel.tone = pocket * 13 + ridge * 11 - fold * 13 + noise * 3;
      pixel.roughness = THREE.MathUtils.clamp(.29 - ridge * .13 + fold * .15 - pocket * .11 + noise * .025, .18, .46);
    };
  }, mobile ? 1.25 : hero ? 2.45 : 1.25);
}

// Closed-cell foam: a jittered cell lattice with raised membranes and shallow pores.
export function createFoamPBRSet({ seed = 4703, ...tier } = {}) {
  return makePBR('foam-cells', { ...tier, seed, hero: false, tile: true }, [214, 189, 193], 240, (random, size) => {
    const cells = 30, points = Float32Array.from({ length: cells * cells * 3 }, () => random());
    return (x, y, pixel) => {
      const a = x / size * cells, b = y / size * cells, i = Math.floor(a), j = Math.floor(b);
      let first = 9, second = 9, pore = 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const k = ((j + dj + cells) % cells * cells + (i + di + cells) % cells) * 3;
        const distance = Math.hypot(i + di + points[k] - a, j + dj + points[k + 1] - b);
        if (distance < first) { second = first; first = distance; pore = points[k + 2]; }
        else if (distance < second) second = distance;
      }
      const membrane = 1 - THREE.MathUtils.smoothstep(second - first, 0, .3);
      const hollow = (1 - membrane) * (.35 + .65 * pore), noise = random() - .5;
      pixel.height = membrane * .8 - hollow * .75 + noise * .08;
      pixel.tone = membrane * 9 - hollow * 25 + noise * 6;
      pixel.roughness = THREE.MathUtils.clamp(.93 + hollow * .06 - membrane * .05 + noise * .03, .84, .99);
    };
  }, tier.mobile ? 1.1 : 1.9);
}

// Freshly torn timber: long separated fibres with dark gaps between the bundles. U follows the grain.
export function createSplitWoodPBRSet({ seed = 6871, ...tier } = {}) {
  return makePBR('split-wood', { ...tier, seed, hero: false }, [208, 176, 129], 236, (random, size) => {
    const rows = 190, fibres = Float32Array.from({ length: rows + 2 }, () => random());
    const drift = Float32Array.from({ length: rows + 2 }, () => random() * 6.28);
    return (x, y, pixel) => {
      const u = x / size, line = Math.max(0, y / size + .012 * Math.sin(u * 7) + .004 * Math.sin(u * 23)) * rows;
      const i = Math.min(rows, Math.floor(line)), across = Math.abs(line - i - .5) * 2;
      const strand = fibres[i], lifted = .5 + .5 * Math.sin(u * 19 + drift[i]);
      const gap = across ** 4 * (strand > .62 ? 1 : .35), noise = random() - .5;
      pixel.height = (1 - across * across) * .7 + strand * lifted * .9 - gap * 1.2 + noise * .12;
      pixel.tone = (strand - .5) * 40 + lifted * 12 - gap * 62 + noise * 12;
      pixel.roughness = THREE.MathUtils.clamp(.95 - lifted * .06 + noise * .03, .85, .99);
    };
  }, tier.mobile ? .9 : 1.5);
}

// Crimped heat seal. Ridges cross the seam and a faint buckle keeps the reflections uneven.
export function createHeatSealPBRSet({ seed = 7793, ...tier } = {}) {
  return makePBR('heat-seal', { ...tier, seed, hero: false, tile: true }, [211, 219, 227], 92, (random, size) => {
    const turn = Math.PI * 2, ridges = 15;
    const press = Float32Array.from({ length: ridges }, () => .72 + random() * .28);
    return (x, y, pixel) => {
      const u = x / size, v = y / size, ridge = (.5 + .5 * Math.cos(u * ridges * turn)) ** 1.6 * press[Math.round(u * ridges) % ridges];
      const buckle = Math.sin(turn * (2 * u + v)) * .5 + Math.sin(turn * (5 * u - 2 * v) + 1.4) * .32 + Math.sin(turn * (3 * u + 4 * v)) * .2;
      const noise = random() - .5;
      pixel.height = ridge * 2.1 + buckle * .9 + noise * .06;
      pixel.tone = (ridge - .5) * 24 + buckle * 10 + noise * 4;
      pixel.roughness = THREE.MathUtils.clamp(.37 - ridge * .13 + buckle * .07 + noise * .03, .2, .56);
    };
  }, tier.mobile ? .7 : 1.2);
}

// Spun-bonded pouch: a random fibre mat inside a flat heat-sealed border.
export function createPouchPBRSet({ seed = 3319, ...tier } = {}) {
  return makePBR('desiccant-pouch', { ...tier, seed, hero: false }, [232, 229, 219], 232, (random, size) => {
    const mat = new Float32Array(size * size), turn = Math.PI * 2;
    for (let i = 0; i < 1300; i++) {
      let x = random() * size, y = random() * size, angle = random() * turn;
      const bend = (random() - .5) * .05, weight = .25 + random() * .5, steps = size * (.08 + random() * .22);
      for (let step = 0; step < steps; step++) {
        x += Math.cos(angle); y += Math.sin(angle); angle += bend;
        if (x < 0 || y < 0 || x >= size || y >= size) break;
        const k = Math.floor(y) * size + Math.floor(x);
        mat[k] = Math.min(1.6, mat[k] + weight);
      }
    }
    return (x, y, pixel) => {
      const u = x / size, v = y / size, margin = Math.min(u, 1 - u, v, 1 - v), fibre = mat[y * size + x];
      const seal = 1 - THREE.MathUtils.smoothstep(margin, .085, .105), noise = random() - .5;
      const knurl = Math.sin((u + v) * turn * 34) * Math.sin((u - v) * turn * 34);
      const crease = Math.exp(-(((margin - .1) / .011) ** 2));
      pixel.height = (1 - seal) * fibre * .6 + seal * (knurl * .32 - .5) - crease * .9 + noise * .06;
      pixel.tone = (1 - seal) * (fibre * 13 - 9) + seal * (knurl * 7 + 2) - crease * 24 + noise * 5;
      pixel.roughness = THREE.MathUtils.clamp(.94 - seal * .22 - fibre * .04 + noise * .03, .62, .98);
    };
  }, tier.mobile ? .8 : 1.35);
}

// Self-levelling epoxy: slow gloss variation, fine flake and a few traffic scuffs.
export function createEpoxyPBRSet({ seed = 5051, ...tier } = {}) {
  return makePBR('epoxy-floor', { ...tier, seed, tile: true }, [42, 51, 58], 112, (random, size) => {
    const turn = Math.PI * 2, scuffs = new Float32Array(size * size);
    for (let i = 0; i < 46; i++) {
      let x = random() * size, y = random() * size, angle = random() * turn;
      const bend = (random() - .5) * .012, weight = .15 + random() * .55, steps = size * (.04 + random() * .22);
      for (let step = 0; step < steps; step++) {
        x = (x + Math.cos(angle) + size) % size; y = (y + Math.sin(angle) + size) % size; angle += bend;
        const k = Math.min(size - 1, Math.floor(y)) * size + Math.min(size - 1, Math.floor(x));
        scuffs[k] = Math.max(scuffs[k], weight * Math.sin(step / steps * Math.PI));
      }
    }
    return (x, y, pixel) => {
      const u = x / size, v = y / size, noise = random(), scuff = scuffs[y * size + x];
      const cloud = Math.sin(turn * (2 * u + v)) * Math.sin(turn * (u - 2 * v) + .8) * .6
        + Math.sin(turn * (3 * u + 4 * v) + 2.1) * .25 + Math.sin(turn * (7 * u - 5 * v)) * .15;
      const peel = Math.sin(turn * (19 * u + 7 * v)) * Math.sin(turn * (23 * v - 5 * u));
      const flake = noise > .985 ? 1 : 0;
      pixel.height = peel * .22 + cloud * .2;
      pixel.tone = cloud * 3 + (noise - .5) * 3 + flake * 9 + scuff * 6;
      pixel.roughness = THREE.MathUtils.clamp(.40 + cloud * .09 + scuff * .30 + (noise - .5) * .04, .28, .8);
    };
  }, .5);
}

function valueNoise(random, grid) {
  const row = grid + 1, lattice = Float32Array.from({ length: row * row }, () => random());
  return (u, v) => {
    const x = THREE.MathUtils.clamp(u, 0, .9999) * grid, y = THREE.MathUtils.clamp(v, 0, .9999) * grid;
    const i = Math.floor(x), j = Math.floor(y), k = j * row + i;
    const a = (x - i) ** 2 * (3 - 2 * (x - i)), b = (y - j) ** 2 * (3 - 2 * (y - j));
    return THREE.MathUtils.lerp(THREE.MathUtils.lerp(lattice[k], lattice[k + 1], a),
      THREE.MathUtils.lerp(lattice[k + row], lattice[k + row + 1], a), b);
  };
}
function layeredNoise(random, ...grids) {
  const octaves = grids.map(grid => valueNoise(random, grid));
  return (u, v) => {
    let sum = 0, weight = 1, total = 0;
    for (const octave of octaves) { sum += octave(u, v) * weight; total += weight; weight *= .52; }
    return sum / total;
  };
}

// Surface marks carry their own coverage and roughness, so damp, dry and corroded areas shine differently.
function makeMarkSet(key, { mobile = false, seed, width = 512, height = 512 }, sample) {
  const w = mobile ? width / 2 : width, h = mobile ? height / 2 : height, cacheKey = ['mark', key, w, h, seed].join(':');
  if (textureCache.has(cacheKey)) return textureCache.get(cacheKey);
  const canvases = [makeCanvas(w, h), makeCanvas(w, h)], contexts = canvases.map(canvas => canvas.getContext('2d'));
  const images = contexts.map(ctx => ctx?.createImageData?.(w, h));
  if (images.every(img => img && img.data)) {
    const [color, roughness] = images.map(img => img.data), mark = sample(seededRandom(seed));
    const pixel = { r: 0, g: 0, b: 0, a: 0, roughness: 1 };
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k = (y * w + x) * 4;
      mark((x + .5) / w, 1 - (y + .5) / h, pixel);
      color[k] = pixel.r; color[k + 1] = pixel.g; color[k + 2] = pixel.b;
      color[k + 3] = THREE.MathUtils.clamp(pixel.a, 0, 1) * 255;
      roughness[k] = roughness[k + 1] = roughness[k + 2] = THREE.MathUtils.clamp(pixel.roughness, 0, 1) * 255;
      roughness[k + 3] = 255;
    }
    contexts.forEach((ctx, i) => ctx.putImageData(images[i], 0, 0));
  }
  const result = { map: texture(canvases[0], THREE.SRGBColorSpace), roughnessMap: texture(canvases[1]) };
  textureCache.set(cacheKey, result);
  return result;
}
function tint(pixel, from, to, amount) {
  pixel.r = from[0] + (to[0] - from[0]) * amount;
  pixel.g = from[1] + (to[1] - from[1]) * amount;
  pixel.b = from[2] + (to[2] - from[2]) * amount;
}

// Water climbs to one tide line. Damp timber stays glossy while the dried rim turns matte.
export function createWaterStainSet({ mobile = false, seed = 2741 } = {}) {
  return makeMarkSet('water', { mobile, seed, width: 1024, height: 512 }, random => {
    const smooth = THREE.MathUtils.smoothstep;
    const shore = layeredNoise(random, 7, 19, 53), body = layeredNoise(random, 5, 14, 41), damp = layeredNoise(random, 4, 11, 27);
    return (u, v, pixel) => {
      const ends = smooth(u, 0, .09) * (1 - smooth(u, .9, 1));
      const level = (.60 + .28 * shore(u, .3)) * Math.sqrt(ends) + (shore(u, v) - .5) * .045;
      const depth = level - v, inside = smooth(depth, 0, .012);
      const rim = Math.exp(-(((depth - .012) / .013) ** 2));
      const older = Math.exp(-(((depth - .13 - .07 * body(u, .7)) / .010) ** 2)) * .45;
      const wet = smooth(damp(u, v), .43, .62) * smooth(depth, .10, .30);
      const patch = body(u, v);
      tint(pixel, [104, 70, 38], [58, 36, 18], Math.min(1, rim * .9 + older * .7 + wet * .45));
      pixel.a = inside * (.24 + .22 * patch + .20 * wet) + rim * .50 * ends + older * .30 * ends;
      pixel.roughness = .93 - wet * .60 + rim * .06;
    };
  });
}

// Suspected mould spreads as uneven colonies with a thin haze between them.
export function createMouldSet({ mobile = false, seed = 8123 } = {}) {
  return makeMarkSet('mould', { mobile, seed, width: 512, height: 384 }, random => {
    const smooth = THREE.MathUtils.smoothstep, grain = layeredNoise(random, 11, 37, 97), spread = layeredNoise(random, 4, 9, 21);
    const colonies = Array.from({ length: 30 }, () => {
      const angle = random() * Math.PI * 2, reach = Math.sqrt(random()) * .40;
      return { u: .5 + Math.cos(angle) * reach, v: .5 + Math.sin(angle) * reach * .86, radius: .025 + random() ** 2 * .085, dark: random() };
    });
    return (u, v, pixel) => {
      const rough = grain(u, v);
      let cover = 0, dark = .4;
      for (const colony of colonies) {
        const distance = Math.hypot(u - colony.u, (v - colony.v) * .75) / colony.radius;
        if (distance > 1.7) continue;
        const amount = smooth(1.05 - distance + (rough - .5) * 1.5, 0, .75);
        if (amount > cover) { cover = amount; dark = colony.dark; }
      }
      const fade = 1 - smooth(Math.hypot((u - .5) / .48, (v - .5) / .46), .62, 1);
      const haze = smooth(spread(u, v), .46, .74) * .20;
      tint(pixel, [66, 84, 52], [22, 28, 24], THREE.MathUtils.clamp(dark * .6 + rough * .6, 0, 1));
      pixel.a = fade * Math.max(haze, cover * (.42 + rough * .5));
      pixel.roughness = .98;
    };
  });
}

// Light corrosion: islands with pitted dark centres and a thin orange bloom at the edges.
export function createRustSet({ mobile = false, seed = 9311 } = {}) {
  return makeMarkSet('rust', { mobile, seed, width: 512, height: 384 }, random => {
    const smooth = THREE.MathUtils.smoothstep, islands = layeredNoise(random, 5, 13, 31), pits = layeredNoise(random, 29, 71);
    return (u, v, pixel) => {
      const fade = smooth(Math.min(u, 1 - u), 0, .16) * smooth(Math.min(v, 1 - v), 0, .18);
      const field = islands(u, v) * (.72 + .28 * fade), core = smooth(field, .53, .66), pit = pits(u, v);
      const bloom = smooth(field, .45, .56) * (.35 + .65 * pit);
      tint(pixel, [188, 108, 52], [86, 41, 24], THREE.MathUtils.clamp(core * .75 + (pit - .5) * .9, 0, 1));
      pixel.a = fade * Math.max(bloom * .46, core * (.66 + pit * .28));
      pixel.roughness = .66 + core * .30;
    };
  });
}

// Floor paint with worn edges. Colour comes from the material.
function createFloorPaintSet(mobile) {
  const set = makeMarkSet('floor-paint', { mobile, seed: 1187, width: 512, height: 512 }, random => {
    const wear = layeredNoise(random, 9, 23, 61, 127);
    return (u, v, pixel) => {
      const worn = wear(u, v);
      pixel.r = pixel.g = pixel.b = 214 + worn * 41;
      pixel.a = .84 * (1 - THREE.MathUtils.smoothstep(worn, .56, .74) * .75);
      pixel.roughness = .52 + worn * .25;
    };
  });
  for (const map of Object.values(set)) map.wrapS = map.wrapT = THREE.MirroredRepeatWrapping;
  return set;
}

export function createBeveledBoxGeometry(w, h, d, bevel, compact = false) {
  const cut = Math.max(0, Math.min(bevel, w * .22, h * .22, d * .22));
  const key = [w, h, d, cut, compact].join(':');
  if (geometryCache.has(key)) return geometryCache.get(key);
  if (!cut) {
    const geometry = new THREE.BoxGeometry(w, h, d);
    geometryCache.set(key, geometry);
    return geometry;
  }

  const half = [w / 2, h / 2, d / 2], inset = half.map(value => value - cut);
  const positions = [], normals = [], uvs = [], indices = [];
  const faceOutline = [[-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0]];
  const edgeOutline = [[0, -1], [0, 0], [0, 1], [1, 1], [1, 0], [1, -1]];
  // Mobile bevels keep the same planar surfaces with only their corner vertices.
  const facePoints = compact ? faceOutline.filter((_, i) => i % 2 === 0) : faceOutline;
  const edgePoints = compact ? edgeOutline.filter(([, along]) => along !== 0) : edgeOutline;
  function face(points, normal) {
    const start = positions.length / 3;
    const length = Math.hypot(...normal);
    const axis = normal.findIndex(value => value !== 0);
    const u = axis === 0 ? 2 : 0, v = axis === 1 ? 2 : 1;
    const signU = axis === 0 ? -normal[0] : axis === 1 ? 1 : normal[2];
    const signV = axis === 1 ? -normal[1] : 1;
    const winding = new THREE.Vector3(...points[1]).sub(new THREE.Vector3(...points[0]))
      .cross(new THREE.Vector3(...points.at(-1)).sub(new THREE.Vector3(...points[0])));
    if (winding.dot(new THREE.Vector3(...normal)) < 0) points.reverse();
    const fan = !compact && points.length > 3;
    const vertices = fan
      ? [...points, half.map((_, j) => points.reduce((sum, p) => sum + p[j], 0) / points.length)]
      : points;
    for (const point of vertices) {
      positions.push(...point);
      normals.push(...normal.map(value => value / length));
      uvs.push(.5 + signU * point[u] / (2 * half[u]), .5 + signV * point[v] / (2 * half[v]));
    }
    if (!fan) for (let i = 1; i < points.length - 1; i++) {
      indices.push(start, start + i, start + i + 1);
    } else for (let i = 0; i < points.length; i++) {
      indices.push(start + points.length, start + i, start + (i + 1) % points.length);
    }
  }

  // Broad faces and edge strips share midpoints. The corner faces are single triangles.
  for (let axis = 0; axis < 3; axis++) {
    const u = (axis + 1) % 3, v = (axis + 2) % 3;
    for (const sign of [-1, 1]) {
      const normal = [0, 0, 0];
      normal[axis] = sign;
      face(facePoints.map(([a, b]) => {
        const point = [0, 0, 0];
        point[axis] = sign * half[axis];
        point[u] = a * inset[u];
        point[v] = b * inset[v];
        return point;
      }), normal);
      for (const other of [-1, 1]) {
        const edgeNormal = [...normal];
        edgeNormal[u] = other;
        face(edgePoints.map(([outer, along]) => {
          const point = [0, 0, 0];
          point[axis] = sign * (outer === 0 ? half[axis] : inset[axis]);
          point[u] = other * (outer === 1 ? half[u] : inset[u]);
          point[v] = along * inset[v];
          return point;
        }), edgeNormal);
      }
    }
  }
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) {
    const signs = [x, y, z];
    face(signs.map((_, axis) => signs.map((sign, i) => sign * (i === axis ? half[i] : inset[i]))), signs);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometryCache.set(key, geometry);
  return geometry;
}

export function createIndustrialIBL(renderer, scene, mobile) {
  if (!(renderer && typeof renderer.getContext === 'function' && renderer.getContext())) {
    return { dispose() {} };
  }
  const studio = new THREE.Scene();
  studio.background = new THREE.Color('#696d70');
  const rig = [
    [[0, -3.1, 0], [21, .12, 21], '#555350', .8],
    [[-4.8, 1.7, .6], [.1, 4.6, 6.2], '#f0e8dd', 1.10],
    [[5.3, 2.4, -1.2], [.1, 3.9, 4.7], '#e1e6eb', 1.2],
    [[0, 2.1, 6.7], [7.4, 3.4, .1], '#d5d4cf', .75],
    [[0, 2.4, -6.5], [7.2, 2.8, .1], '#dce1e4', .85],
    // Overhead bay lights in two broken runs, with one broad softbox between them.
    ...[-3.4, 3.4].flatMap(x => [-3.1, 0, 3.1].map(z => [[x, 5.6, z], [.62, .08, 2.5], '#f4f8ff', 4.6])),
    [[0, 5.7, 0], [2.6, .08, 6.4], '#f6f3ec', 2.0]
  ];
  for (const [position, size, color, intensity] of rig) {
    const material = new THREE.MeshBasicMaterial({
      color: new THREE.Color(color).multiplyScalar(intensity), toneMapped: false
    });
    const card = new THREE.Mesh(new THREE.BoxGeometry(...size), material);
    card.position.fromArray(position);
    studio.add(card);
  }
  const pmrem = new THREE.PMREMGenerator(renderer);
  let target;
  try {
    target = pmrem.fromScene(studio, mobile ? .035 : .025, .1, 30);
  } finally {
    pmrem.dispose();
    for (const card of studio.children) {
      card.geometry.dispose();
      card.material.dispose();
    }
  }
  scene.environment = target.texture;
  return {
    dispose() {
      if (scene.environment === target.texture) scene.environment = null;
      target.dispose();
    }
  };
}

export function createContactShadow(scene) {
  // The nine bearing blocks touch the floor. The deck above them only dims the light around them.
  const size = 256;
  const canvas = makeCanvas(size);
  const ctx = canvas.getContext('2d');
  const img = ctx?.createImageData?.(size, size);
  if (img && img.data) {
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const u = Math.abs((x + .5) / size * 2 - 1), v = Math.abs((y + .5) / size * 2 - 1);
      const px = u * 2.3, pz = v * 1.8;
      const outside = Math.hypot(Math.max(px - 1.34, 0), Math.max(pz - 1.02, 0));
      const block = Math.min(...[0, 1.05].flatMap(cx => [0, .88].map(cz =>
        Math.hypot(Math.max(Math.abs(px - cx) - .21, 0), Math.max(Math.abs(pz - cz) - .125, 0)))));
      const ambient = .60 * Math.exp(-outside / .26), contact = .62 * Math.exp(-block / .075);
      const fade = 1 - THREE.MathUtils.smoothstep(Math.max(u, v), .78, 1);
      img.data[(y * size + x) * 4 + 3] = 255 * Math.min(.9, 1 - (1 - ambient) * (1 - contact)) * fade;
    }
    ctx.putImageData(img, 0, 0);
  }
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 3.6),
    new THREE.MeshBasicMaterial({ map: texture(canvas), transparent: true, depthWrite: false }));
  shadow.position.y = -.012;
  shadow.rotation.x = -Math.PI / 2;
  shadow.renderOrder = -1;
  scene.add(shadow);
  return shadow;
}

// Receiving bay: epoxy floor, painted safety zone and a dim hall in soft depth. The hall faces only
// inward, so an orbiting camera outside the walls still sees the cargo. It never enters the cargo root.
export function createInspectionBay(scene, mobile, anisotropy = 4) {
  const bay = new THREE.Group(), detail = new THREE.Group();
  bay.name = 'inspectionBay';
  bay.add(detail);
  scene.add(bay);

  const span = 130, tile = 2.6, epoxy = createEpoxyPBRSet({ mobile, includeNormal: !mobile });
  for (const map of Object.values(epoxy)) {
    map.repeat.set(span / tile, span / tile);
    map.anisotropy = anisotropy;
  }
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(span, span), new THREE.MeshStandardMaterial({
    ...epoxy, roughness: 1, metalness: 0, envMapIntensity: .82, normalScale: new THREE.Vector2(.35, .35)
  }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -.025;
  floor.receiveShadow = !mobile;
  bay.add(floor);

  // Safety zone: one amber boundary, with pale corner marks where the skid is set down.
  const paint = createFloorPaintSet(mobile);
  function markings(rects, color, opacity) {
    const position = [], normal = [], uv = [];
    for (const [x0, z0, x1, z1] of rects) for (const [x, z] of [[x0, z1], [x1, z1], [x1, z0], [x0, z1], [x1, z0], [x0, z0]]) {
      position.push(x, -.018, z); normal.push(0, 1, 0); uv.push(x / 1.7, z / 1.7);
    }
    const geometry = new THREE.BufferGeometry();
    for (const [name, data, size] of [['position', position, 3], ['normal', normal, 3], ['uv', uv, 2]]) {
      geometry.setAttribute(name, new THREE.Float32BufferAttribute(data, size));
    }
    const lines = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({
      ...paint, color, opacity, roughness: 1, envMapIntensity: .7, transparent: true, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -1
    }));
    lines.receiveShadow = !mobile;
    lines.renderOrder = -2;
    bay.add(lines);
  }
  const X = 2.55, Z = 2.15, w = .09;
  markings([[-X, Z - w, X, Z], [-X, -Z, X, -Z + w], [-X, -Z + w, -X + w, Z - w], [X - w, -Z + w, X, Z - w]], '#b98f35', .72);
  markings([-1, 1].flatMap(sx => [-1, 1].flatMap(sz => {
    const x = sx * 1.68, z = sz * 1.36, arm = .34, t = .045;
    return [[Math.min(x, x - sx * arm), Math.min(z, z - sz * t), Math.max(x, x - sx * arm), Math.max(z, z - sz * t)],
      [Math.min(x, x - sx * t), Math.min(z - sz * t, z - sz * arm), Math.max(x, x - sx * t), Math.max(z - sz * t, z - sz * arm)]];
  })), '#8f9aa1', .5);

  const D = 13, H = 7.4, shades = new Map();
  const shade = color => { if (!shades.has(color)) shades.set(color, new THREE.Color(color)); return shades.get(color); };
  const structure = { position: [], color: [] }, trim = { position: [], color: [] };
  function panel(target, side, u0, u1, y0, y1, inset, low, high = low) {
    const z = -D + inset, c = Math.cos(side * Math.PI / 2), s = Math.sin(side * Math.PI / 2);
    for (const [u, y, color] of [[u0, y0, low], [u1, y0, low], [u1, y1, high], [u0, y0, low], [u1, y1, high], [u0, y1, high]]) {
      const { r, g, b } = shade(color);
      target.position.push(u * c + z * s, y - .025, z * c - u * s);
      target.color.push(r, g, b);
    }
  }
  for (let side = 0; side < 4; side++) {
    panel(structure, side, -D, D, 0, H, 0, '#212d37', '#18232d');
    panel(structure, side, -D, D, 0, 1.05, .02, '#1b262f');
    // Two quiet dock doors on alternate walls give the hall a sense of scale.
    if (side % 2 === 0) for (const u of [-4.875, 4.875]) {
      panel(structure, side, u - 1.62, u + 1.62, 0, 3.9, .05, '#2c3943', '#26323c');
      for (let i = 1; i < 13; i++) panel(trim, side, u - 1.55, u + 1.55, i * .3 - .012, i * .3 + .012, .07, '#202c36');
    }
    panel(structure, side, -D, D, 5.15, 5.55, .14, '#26323c');
    for (let i = -3; i <= 2; i++) {
      const u = i * 4.875 + (side % 2 === 0 ? 2.4375 : 0);
      if (Math.abs(u) > D - .5) continue;
      panel(structure, side, u - .24, u + .24, 0, H, .22, '#2d3a45', '#202c36');
      panel(trim, side, u - .17, u + .17, .02, H, .24, '#233039', '#1c2832');
      panel(trim, side, u - .24, u + .24, .02, .95, .26, '#4d4631');
    }
  }
  for (const x of [-3.4, 3.4]) for (const z of [-7.5, -2.5, 2.5, 7.5]) {
    const { r, g, b } = shade('#8fa0ab');
    // Lamps face down and disappear from views above them.
    for (const [px, pz] of [[-.3, -1.1], [.3, -1.1], [.3, 1.1], [-.3, -1.1], [.3, 1.1], [-.3, 1.1]]) {
      structure.position.push(x + px, 6.7, z + pz);
      structure.color.push(r, g, b);
    }
  }
  const hall = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  for (const [data, parent] of [[structure, bay], [trim, detail]]) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(data.position, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(data.color, 3));
    parent.add(new THREE.Mesh(geometry, hall));
  }
  return { bay, detail };
}
