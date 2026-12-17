import * as THREE from 'three';

function gaussian(x: number, mu: number, sigma: number): number {
  const d = (x - mu) / sigma;
  return Math.exp(-0.5 * d * d);
}

/**
 * Deterministic multi-octave domain-warped meandering cortical folding pattern.
 * Returns ~1.0 along rounded gyral crowns and ~0.0 inside narrow indented sulci.
 */
function gyralPattern(x: number, y: number, z: number): number {
  const wx = x + 0.28 * Math.sin(y * 3.2 + z * 2.5) + 0.13 * Math.cos(z * 5.6 - x * 3.1);
  const wy = y + 0.28 * Math.sin(z * 3.4 + x * 2.7) + 0.13 * Math.cos(x * 5.2 + y * 3.3);
  const wz = z + 0.28 * Math.sin(x * 3.0 - y * 3.3) + 0.13 * Math.cos(y * 5.5 + z * 2.9);

  const w1 = Math.sin(wx * 6.4 + Math.cos(wy * 5.2) * 1.35);
  const w2 = Math.sin(wz * 6.7 + Math.sin(wx * 4.9 + wy * 2.4) * 1.28);
  const w3 = Math.cos(wy * 7.2 - Math.cos(wz * 5.4 - wx * 2.2) * 1.15);

  const r1 = 1 - Math.abs(w1);
  const r2 = 1 - Math.abs(w2);
  const r3 = 1 - Math.abs(w3);

  const combined = r1 * 0.45 + r2 * 0.35 + r3 * 0.2;
  // Slightly sharpen narrow dark sulcal valleys while keeping broad pillowed gyri
  return Math.pow(THREE.MathUtils.clamp(combined, 0, 1), 0.68);
}

/**
 * Smooth anatomically contoured left (-1) or right (+1) cerebral hemisphere.
 * Uses C1-smooth medial-to-lateral blending (zero seam ridge), upright rounded
 * frontal pole, full parietal crown, projecting temporal lobe, distinct Sylvian
 * and central sulci, flattened orbital floor, and posterior cerebellar shelf.
 */
export function createHemisphereGeometry(side: 1 | -1): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, 64, 48);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const sulcusAttr = new Float32Array(pos.count);

  const cleftGap = 0.06;

  for (let i = 0; i < pos.count; i++) {
    const ux = pos.getX(i);
    const uy = pos.getY(i);
    const uz = pos.getZ(i);

    // Signed lateral axis: +1 lateral convexity, -1 interhemispheric medial face
    const lat = ux * side;
    const lateralBlend = THREE.MathUtils.smoothstep(lat, -0.18, 0.22);

    const antFactor = THREE.MathUtils.smoothstep(uz, -0.15, 0.98);
    const postFactor = THREE.MathUtils.smoothstep(-uz, 0.05, 0.98);

    // Anterior-posterior envelope with fuller rounded frontal pole
    let z = uz * (uz >= 0 ? 1.88 : 1.92);
    let y = uy * 1.24;

    // Slight upright prefrontal fullness so frontal lobe curves steeply rather than pointing
    const frontalRound =
      gaussian(uy, 0.16, 0.48) * THREE.MathUtils.smoothstep(uz, 0.35, 0.96) * lateralBlend;
    z += 0.12 * frontalRound;
    y += 0.11 * frontalRound;

    // Elevated parietal-superior convexity slightly posterior to midline
    y += 0.16 * gaussian(uz, -0.16, 0.56) * THREE.MathUtils.smoothstep(uy, -0.05, 0.92);
    if (uy > 0) {
      y *= 1 - 0.1 * Math.pow(antFactor, 2.3);
      y *= 1 - 0.15 * Math.pow(postFactor, 1.9);
    }

    // Smooth C1 medial flattening into longitudinal interhemispheric fissure
    const maxLatWidth =
      1.26 *
      (1 + 0.1 * gaussian(uz, -0.16, 0.5)) *
      (1 - 0.18 * Math.pow(antFactor, 2.1)) *
      (1 - 0.24 * Math.pow(postFactor, 1.9)) *
      (1 - 0.07 * Math.pow(Math.max(0, uy), 2.6));

    const smoothLat = Math.max(0, (lat + 0.12) / 1.12);
    const lateralX = cleftGap + Math.pow(smoothLat, 0.78) * maxLatWidth;
    const medialCavity =
      0.095 * gaussian(uz, 0.0, 0.38) * gaussian(uy, -0.22, 0.28) * (1 - lateralBlend);
    const medialX = cleftGap + 0.015 * (1 - Math.abs(lat)) + medialCavity;
    let absX = THREE.MathUtils.lerp(medialX, lateralX, lateralBlend);

    // Smooth dorsal lip tuck along interhemispheric cleft
    const cleftLip = gaussian(lat, 0.02, 0.16) * THREE.MathUtils.smoothstep(uy, 0.2, 0.95);
    y -= 0.065 * cleftLip;

    // Flattened orbital frontal underside
    if (uz > 0.16 && uy < -0.1) {
      const orbitalMask =
        THREE.MathUtils.smoothstep(uz, 0.16, 0.72) * THREE.MathUtils.smoothstep(-uy, 0.1, 0.72);
      y = THREE.MathUtils.lerp(y, -0.42 + 0.2 * antFactor, orbitalMask * 0.74);
    }

    // Concave inferior occipital tentorial notch cradling the cerebellum
    if (uz < -0.12 && uy < -0.02) {
      const notchMask =
        THREE.MathUtils.smoothstep(-uz, 0.12, 0.8) * THREE.MathUtils.smoothstep(-uy, 0.02, 0.78);
      y += 0.48 * notchMask;
    }

    // Sculpted lateral-inferior temporal lobe bulging distinctly outward & downward
    const tempLat = THREE.MathUtils.smoothstep(lat, 0.14, 0.68);
    const tempZ = gaussian(uz, 0.04, 0.36);
    const tempY = gaussian(uy, -0.45, 0.29);
    const tempMask = tempLat * tempZ * tempY;
    absX += 0.31 * tempMask;
    y -= 0.27 * tempMask;
    z += 0.14 * tempMask;

    // Prominent anterior temporal pole thumb tucking behind orbital rim
    const tempPole = tempLat * gaussian(uz, 0.42, 0.18) * gaussian(uy, -0.42, 0.19);
    absX += 0.1 * tempPole;
    y -= 0.12 * tempPole;

    // Crisp Sylvian fissure (lateral sulcus) dividing frontal-parietal operculum from temporal lobe
    const sylvianLineY = -0.18 - 0.54 * (uz - 0.26);
    const sylvianMask =
      THREE.MathUtils.smoothstep(lat, 0.28, 0.78) *
      THREE.MathUtils.smoothstep(uz, -0.44, -0.1) *
      (1 - THREE.MathUtils.smoothstep(uz, 0.46, 0.72)) *
      gaussian(uy - sylvianLineY, 0, 0.088);

    // Central sulcus (Rolando) crease angling forward as it descends the lateral crown
    const centralLineZ = -0.06 + 0.36 * (0.68 - uy);
    const centralMask =
      THREE.MathUtils.smoothstep(uy, 0.08, 0.76) *
      THREE.MathUtils.smoothstep(lat, 0.06, 0.42) *
      gaussian(uz - centralLineZ, 0, 0.056);

    // Parieto-occipital faint posterior sulcus
    const poLineZ = -0.66 - 0.28 * (0.65 - uy);
    const poMask =
      THREE.MathUtils.smoothstep(uy, 0.12, 0.78) *
      THREE.MathUtils.smoothstep(lat, 0.04, 0.4) *
      gaussian(uz - poLineZ, 0, 0.055);

    const xBase = side * absX;

    // Organic gyri & sulci folding across cortical exterior
    const foldStrength = THREE.MathUtils.smoothstep(lat, -0.05, 0.3);
    const gyrus = gyralPattern(xBase * 0.96, y * 1.04, z * 0.88);
    const majorGroove = Math.max(sylvianMask * 1.0, centralMask * 0.65, poMask * 0.48);
    const sulcusValue = THREE.MathUtils.clamp(gyrus * (1 - majorGroove * 0.88), 0, 1);

    const radialDisp =
      ((gyrus - 0.5) * 0.086 - majorGroove * 0.115) * (0.18 + 0.82 * foldStrength);
    const len = Math.max(0.001, Math.hypot(xBase, y, z));

    pos.setXYZ(
      i,
      xBase + (xBase / len) * radialDisp,
      y + (y / len) * radialDisp,
      z + (z / len) * radialDisp,
    );
    sulcusAttr[i] = sulcusValue;
  }

  geo.setAttribute('aSulcus', new THREE.BufferAttribute(sulcusAttr, 1));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Generates left (-1) or right (+1) cerebellar hemisphere sculpted with crisp
 * parallel horizontal folia ridges tucked cleanly under the occipital shelf.
 */
export function createCerebellumLobeGeometry(side: 1 | -1): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, 36, 28);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const sulcusAttr = new Float32Array(pos.count);

  for (let i = 0; i < pos.count; i++) {
    const ux = pos.getX(i);
    const uy = pos.getY(i);
    const uz = pos.getZ(i);

    let x = ux * 0.58 + side * 0.45;
    let y = uy * 0.37 - 0.82;
    let z = uz * 0.47 - 1.16;

    if (uz > 0.2) {
      z -= 0.09 * gaussian(ux * side, -0.45, 0.45) * uz;
    }

    const foliaWave = Math.sin(uy * 28.0 + Math.cos(ux * 3.6) * 1.1 + uz * 3.2);
    const folia = 1 - Math.abs(foliaWave);
    const disp = (folia - 0.5) * 0.026;

    x += ux * disp;
    y += uy * disp * 0.42;
    z += uz * disp;

    pos.setXYZ(i, x, y, z);
    sulcusAttr[i] = THREE.MathUtils.clamp(folia, 0, 1);
  }

  geo.setAttribute('aSulcus', new THREE.BufferAttribute(sulcusAttr, 1));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Generates a stylized continuous brainstem (midbrain -> anterior pontine belly -> medulla).
 */
export function createBrainstemGeometry(): THREE.BufferGeometry {
  const spine = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.42, -0.36),
    new THREE.Vector3(0, -0.76, -0.48),
    new THREE.Vector3(0, -1.16, -0.62),
    new THREE.Vector3(0, -1.52, -0.76),
  ]);

  const radialSegments = 24;
  const tubularSegments = 26;
  const geo = new THREE.TubeGeometry(spine, tubularSegments, 0.22, radialSegments, false);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const sulcusAttr = new Float32Array(pos.count);

  const center = new THREE.Vector3();
  for (let i = 0; i <= tubularSegments; i++) {
    const t = i / tubularSegments;
    spine.getPointAt(t, center);

    const taper = THREE.MathUtils.lerp(1.08, 0.58, Math.pow(t, 0.92));
    const ponsBelly = 0.145 * gaussian(t, 0.34, 0.15);
    const midbrainFlair = 0.075 * gaussian(t, 0.06, 0.14);

    for (let j = 0; j <= radialSegments; j++) {
      const idx = i * (radialSegments + 1) + j;
      const vx = pos.getX(idx) - center.x;
      const vy = pos.getY(idx) - center.y;
      const vz = pos.getZ(idx) - center.z;

      const anteriorMask = THREE.MathUtils.smoothstep(vz, -0.02, 0.2);
      const sx = vx * (taper + midbrainFlair) * 1.1;
      const sy = vy * taper;
      const sz = vz * taper + ponsBelly * anteriorMask;

      pos.setXYZ(idx, center.x + sx, center.y + sy, center.z + sz);
      sulcusAttr[idx] = 0.52 + 0.22 * Math.sin(t * Math.PI * 11);
    }
  }

  geo.setAttribute('aSulcus', new THREE.BufferAttribute(sulcusAttr, 1));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Generates a delicate internal C-shaped corpus callosum arch for deep midline orientation.
 */
export function createCorpusCallosumGeometry(): THREE.BufferGeometry {
  const arch = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.08, 0.84),
    new THREE.Vector3(0, 0.42, 0.5),
    new THREE.Vector3(0, 0.52, -0.02),
    new THREE.Vector3(0, 0.38, -0.56),
    new THREE.Vector3(0, 0.12, -0.82),
  ]);

  const shape = new THREE.Shape();
  shape.absellipse(0, 0, 0.06, 0.42, 0, Math.PI * 2, false, 0);

  const geo = new THREE.ExtrudeGeometry(shape, {
    steps: 24,
    bevelEnabled: false,
    extrudePath: arch,
  });
  const count = geo.attributes.position.count;
  geo.setAttribute('aSulcus', new THREE.BufferAttribute(new Float32Array(count).fill(0.55), 1));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Procedural soft radial glow texture for anatomical nodes.
 */
export function createGlowSpriteTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, 1, size / 2, size / 2, size / 2);
    grad.addColorStop(0, 'rgba(255, 255, 255, 0.92)');
    grad.addColorStop(0.24, 'rgba(255, 255, 255, 0.52)');
    grad.addColorStop(0.54, 'rgba(255, 255, 255, 0.14)');
    grad.addColorStop(1, 'rgba(255, 255, 255, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Procedural fine grayscale tileable bump texture giving the frosted glass cortex subtle relief.
 */
export function createCorticalBumpTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const img = ctx.createImageData(size, size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const u = (x / size) * Math.PI * 2;
        const v = (y / size) * Math.PI * 2;
        const n =
          Math.sin(u * 4 + Math.cos(v * 3) * 1.4) * 0.45 +
          Math.cos(v * 5 - Math.sin(u * 4) * 1.2) * 0.35 +
          Math.sin((u + v) * 8) * 0.2;
        const val = Math.round((0.5 + 0.5 * (1 - Math.abs(n))) * 255);
        const idx = (y * size + x) * 4;
        img.data[idx] = val;
        img.data[idx + 1] = val;
        img.data[idx + 2] = val;
        img.data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.needsUpdate = true;
  return tex;
}

/**
 * High-DPI stereotaxic azimuth reference reticle grounding the floating glass brain stage.
 */
export function createStageReticleTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const c = size / 2;
    ctx.clearRect(0, 0, size, size);

    const rings = [
      { r: 170, alpha: 0.16, dash: [4, 6] },
      { r: 295, alpha: 0.22, dash: [] },
      { r: 412, alpha: 0.32, dash: [] },
      { r: 468, alpha: 0.14, dash: [2, 8] },
    ];
    for (const ring of rings) {
      ctx.save();
      ctx.beginPath();
      ctx.setLineDash(ring.dash);
      ctx.arc(c, c, ring.r, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(125, 211, 252, ${ring.alpha})`;
      ctx.lineWidth = ring.r === 412 ? 1.8 : 1.2;
      ctx.stroke();
      ctx.restore();
    }

    for (let deg = 0; deg < 360; deg += 5) {
      const rad = (deg * Math.PI) / 180;
      const major = deg % 30 === 0;
      const medium = deg % 15 === 0;
      const rIn = major ? 392 : medium ? 401 : 406;
      const rOut = 412;
      ctx.beginPath();
      ctx.moveTo(c + Math.cos(rad) * rIn, c + Math.sin(rad) * rIn);
      ctx.lineTo(c + Math.cos(rad) * rOut, c + Math.sin(rad) * rOut);
      ctx.strokeStyle = major
        ? 'rgba(186, 230, 253, 0.48)'
        : medium
          ? 'rgba(125, 211, 252, 0.26)'
          : 'rgba(125, 211, 252, 0.12)';
      ctx.lineWidth = major ? 1.8 : 1;
      ctx.stroke();
    }

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(c - 432, c);
    ctx.lineTo(c + 432, c);
    ctx.moveTo(c, c - 432);
    ctx.lineTo(c, c + 432);
    ctx.stroke();

    ctx.font = '500 26px "IBM Plex Mono", monospace';
    ctx.fillStyle = 'rgba(186, 230, 253, 0.68)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('A', c, c + 445);
    ctx.fillText('P', c, c - 445);
    ctx.fillText('R', c + 445, c);
    ctx.fillText('L', c - 445, c);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Soft grounding radial glow plane situated beneath the stereotaxic reticle.
 */
export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, 12, size / 2, size / 2, size / 2);
    grad.addColorStop(0, 'rgba(14, 116, 144, 0.24)');
    grad.addColorStop(0.5, 'rgba(15, 23, 42, 0.16)');
    grad.addColorStop(1, 'rgba(11, 15, 23, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}
