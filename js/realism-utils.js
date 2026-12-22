import * as THREE from 'three';

const textureCache = new Map();
const geometryCache = new Map();

function seededRandom(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function makeCanvas(size) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  return canvas;
}

function texture(canvas, colorSpace = THREE.NoColorSpace) {
  const result = new THREE.CanvasTexture(canvas);
  result.colorSpace = colorSpace;
  return result;
}

function makePBR(key, { mobile = false, hero = true, seed, includeNormal = true }, base, fallback, sample, strength) {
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
    if (height) for (let y = 0; y < size; y++) {
      const up = Math.max(0, y - 1) * size, down = Math.min(size - 1, y + 1) * size;
      const row = y * size;
      for (let x = 0; x < size; x++) {
        const dx = (height[row + Math.max(0, x - 1)] - height[row + Math.min(size - 1, x + 1)]) * strength;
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
  textureCache.set(cacheKey, result);
  return result;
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
    ...[-3.3, 0, 3.3].map(x => [[x, 5.6, 0], [.55, .08, 9.5], '#f4f8ff', 4.5])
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
  const size = 128;
  const canvas = makeCanvas(size);
  const ctx = canvas.getContext('2d');
  const img = ctx?.createImageData?.(size, size);
  if (img && img.data) {
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const u = Math.abs((x + .5) / size * 2 - 1), v = Math.abs((y + .5) / size * 2 - 1);
      const dx = u - .51, dy = v - .48;
      const distance = Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - .13;
      const contact = 1 - THREE.MathUtils.smoothstep(distance, -.07, .25);
      const ambient = 1 - THREE.MathUtils.smoothstep(Math.hypot(u, v), .15, 1);
      img.data[(y * size + x) * 4 + 3] = 255 * (.57 * contact + .24 * ambient);
    }
    ctx.putImageData(img, 0, 0);
  }
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 3.6),
    new THREE.MeshBasicMaterial({ map: texture(canvas), transparent: true, depthWrite: false }));
  shadow.position.y = -.012;
  shadow.rotation.x = -Math.PI / 2;
  scene.add(shadow);
  return shadow;
}
