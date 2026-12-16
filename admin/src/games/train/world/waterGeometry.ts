import * as THREE from 'three';

export interface WaterwayMeshSet {
  waterGeo: THREE.BufferGeometry;
  bankGeo: THREE.BufferGeometry;
  curveFn: (x: number) => { z: number; halfWidth: number; dzdx: number };
}

function seededNoise(seed: number): (t: number) => number {
  return (t: number) =>
    Math.sin(t * 0.014 + seed * 1.7) * 0.55 +
    Math.cos(t * 0.031 - seed * 0.9) * 0.28 +
    Math.sin(t * 0.067 + seed * 2.3) * 0.17;
}

/**
 * Generates an organically meandering variable-width river water surface AND
 * carved sloped earthen/sandy riverbanks (vertex-colored for seamless shallow-to-deep & shore blending).
 * Eliminates rectangular box water completely.
 */
export function buildCurvedRiverGeometries(
  zCenter: number,
  baseHalfWidth = 32,
  seed = 7,
  spanX = 960,
): WaterwayMeshSet {
  const n = seededNoise(seed);
  // Keep bridge crossing center (|x| < 48m) gently aligned near zCenter so rail/highway piers land accurately,
  // while meandering strongly beyond +-48m!
  const curveFn = (x: number) => {
    const bridgeBlend = Math.min(1, Math.max(0, (Math.abs(x) - 42) / 75));
    const meanderZ = zCenter + bridgeBlend * n(x) * 44;
    const hw = baseHalfWidth * (1.0 + bridgeBlend * 0.28 * Math.cos(x * 0.019 + seed));
    const eps = 1.5;
    const b2 = Math.min(1, Math.max(0, (Math.abs(x + eps) - 42) / 75));
    const z2 = zCenter + b2 * n(x + eps) * 44;
    return { z: meanderZ, halfWidth: hw, dzdx: (z2 - meanderZ) / eps };
  };

  const steps = 88;
  const xMin = -spanX / 2;
  const dx = spanX / steps;

  // --- 1. Water Ribbon Geometry (8 cross-shore slices for shallow shoreline transparency & center depth tint)
  const wPos: number[] = [];
  const wUv: number[] = [];
  const wCol: number[] = [];
  const wIdx: number[] = [];
  const wSlices = [-1.0, -0.82, -0.5, 0, 0.5, 0.82, 1.0];

  for (let i = 0; i <= steps; i++) {
    const x = xMin + i * dx;
    const { z, halfWidth } = curveFn(x);
    const u = (x - xMin) / 48;
    for (let j = 0; j < wSlices.length; j++) {
      const s = wSlices[j];
      const absS = Math.abs(s);
      // Center depth slightly lower than waterline; edges kiss the sandy shore at y = 0.09m
      const wy = 0.11 - (1 - absS * absS) * 0.03;
      wPos.push(x, wy, z + s * halfWidth);
      wUv.push(u, (s + 1) * 0.5);
      // Shallow edges are warmer silt-turquoise; deep center is richer river slate-teal
      const edgeMix = Math.pow(absS, 1.8);
      wCol.push(
        THREE.MathUtils.lerp(0.18, 0.48, edgeMix),
        THREE.MathUtils.lerp(0.39, 0.56, edgeMix),
        THREE.MathUtils.lerp(0.42, 0.44, edgeMix),
      );
    }
  }
  const wColsPerRow = wSlices.length;
  for (let i = 0; i < steps; i++) {
    for (let j = 0; j < wColsPerRow - 1; j++) {
      const a = i * wColsPerRow + j;
      const b = (i + 1) * wColsPerRow + j;
      const c = (i + 1) * wColsPerRow + j + 1;
      const d = i * wColsPerRow + j + 1;
      wIdx.push(a, d, b, b, d, c);
    }
  }
  const waterGeo = new THREE.BufferGeometry();
  waterGeo.setAttribute('position', new THREE.Float32BufferAttribute(wPos, 3));
  waterGeo.setAttribute('uv', new THREE.Float32BufferAttribute(wUv, 2));
  waterGeo.setAttribute('color', new THREE.Float32BufferAttribute(wCol, 3));
  waterGeo.setIndex(wIdx);
  waterGeo.computeVertexNormals();

  // --- 2. Sloped River Bank & Wet Shore Skirt Geometry (North shore + South shore carved seamlessly from ground y=0.015 down to riverbed)
  const bPos: number[] = [];
  const bUv: number[] = [];
  const bCol: number[] = [];
  const bIdx: number[] = [];
  // Profile per side: [offsetBeyondWaterEdge, heightY, colorRGB]
  const bankProfile: Array<[number, number, [number, number, number]]> = [
    [-22, 0.015, [0.46, 0.42, 0.30]], // dry plains grass border
    [-11, 0.28, [0.49, 0.42, 0.29]],  // gentle natural levee crest
    [-4.5, 0.16, [0.54, 0.44, 0.29]], // upper sandy bank
    [0.0, 0.09, [0.42, 0.34, 0.23]],  // wet waterline mud
    [7.5, -0.35, [0.24, 0.22, 0.18]], // submerged shallow bed
  ];
  const rowsPerBank = bankProfile.length;

  for (const side of [-1, 1] as const) {
    const baseVertex = bPos.length / 3;
    for (let i = 0; i <= steps; i++) {
      const x = xMin + i * dx;
      const { z, halfWidth } = curveFn(x);
      const u = (x - xMin) / 30;
      for (let j = 0; j < rowsPerBank; j++) {
        const [off, by, rgb] = bankProfile[j];
        // Slight organic micro-variation on upper bank height (zero floating spikes)
        const jitter = j === 1 ? Math.sin(x * 0.08 + side) * 0.08 : 0;
        const bz = z + side * (halfWidth - off);
        // Keep railway/highway approach decks clean near |x| < 42 so bridge decks don't intersect high levee bumps
        const bridgeClear = Math.min(1, Math.max(0, (Math.abs(x) - 41) / 14));
        const finalY = by > 0.02 ? THREE.MathUtils.lerp(0.015, by + jitter, bridgeClear) : by;
        bPos.push(x, finalY, bz);
        bUv.push(u, j / (rowsPerBank - 1));
        bCol.push(rgb[0], rgb[1], rgb[2]);
      }
    }
    for (let i = 0; i < steps; i++) {
      for (let j = 0; j < rowsPerBank - 1; j++) {
        const a = baseVertex + i * rowsPerBank + j;
        const b = baseVertex + (i + 1) * rowsPerBank + j;
        const c = baseVertex + (i + 1) * rowsPerBank + j + 1;
        const d = baseVertex + i * rowsPerBank + j + 1;
        if (side === 1) bIdx.push(a, b, d, b, c, d);
        else bIdx.push(a, d, b, b, d, c);
      }
    }
  }
  const bankGeo = new THREE.BufferGeometry();
  bankGeo.setAttribute('position', new THREE.Float32BufferAttribute(bPos, 3));
  bankGeo.setAttribute('uv', new THREE.Float32BufferAttribute(bUv, 2));
  bankGeo.setAttribute('color', new THREE.Float32BufferAttribute(bCol, 3));
  bankGeo.setIndex(bIdx);
  bankGeo.computeVertexNormals();

  return { waterGeo, bankGeo, curveFn };
}

/**
 * Generates an engineered North Indian Irrigation Canal (Nahar — e.g. Western Yamuna / Sirhind Canal):
 * trapezoidal concrete/brick-lined banks, raised inspection embankment & uniform calm flow.
 */
export function buildCanalGeometries(zCenter = 0, halfWidth = 8.5, spanX = 900, skewZ = 0.06): {
  waterGeo: THREE.BufferGeometry;
  liningGeo: THREE.BufferGeometry;
} {
  const steps = 36;
  const xMin = -spanX / 2;
  const dx = spanX / steps;

  const wPos: number[] = [];
  const wUv: number[] = [];
  const wCol: number[] = [];
  const wIdx: number[] = [];

  const lPos: number[] = [];
  const lUv: number[] = [];
  const lCol: number[] = [];
  const lIdx: number[] = [];

  const prof: Array<[number, number, [number, number, number]]> = [
    [-halfWidth - 7.5, 0.02, [0.44, 0.41, 0.31]],
    [-halfWidth - 4.2, 0.58, [0.58, 0.52, 0.42]], // canal bund / inspection path crest
    [-halfWidth - 0.8, 0.56, [0.64, 0.58, 0.50]], // concrete lining top coping
    [-halfWidth + 1.4, -0.22, [0.46, 0.44, 0.40]], // concrete trapezoidal slope
    [halfWidth - 1.4, -0.22, [0.46, 0.44, 0.40]],
    [halfWidth + 0.8, 0.56, [0.64, 0.58, 0.50]],
    [halfWidth + 4.2, 0.58, [0.58, 0.52, 0.42]],
    [halfWidth + 7.5, 0.02, [0.44, 0.41, 0.31]],
  ];

  for (let i = 0; i <= steps; i++) {
    const x = xMin + i * dx;
    const zMid = zCenter + x * skewZ;
    const bridgeClear = Math.min(1, Math.max(0, (Math.abs(x) - 41) / 10));

    wPos.push(x, 0.14, zMid - (halfWidth - 0.8));
    wPos.push(x, 0.14, zMid);
    wPos.push(x, 0.14, zMid + (halfWidth - 0.8));
    wUv.push(i * 0.4, 0, i * 0.4, 0.5, i * 0.4, 1);
    wCol.push(0.24, 0.52, 0.46, 0.14, 0.44, 0.42, 0.24, 0.52, 0.46);

    for (let j = 0; j < prof.length; j++) {
      const [dz, py, rgb] = prof[j];
      const yFinal = py > 0.05 ? THREE.MathUtils.lerp(0.02, py, bridgeClear) : py;
      lPos.push(x, yFinal, zMid + dz);
      lUv.push(i * 0.5, j / (prof.length - 1));
      lCol.push(rgb[0], rgb[1], rgb[2]);
    }
  }

  for (let i = 0; i < steps; i++) {
    const a = i * 3;
    const b = (i + 1) * 3;
    wIdx.push(a, a + 1, b, b, a + 1, b + 1);
    wIdx.push(a + 1, a + 2, b + 1, b + 1, a + 2, b + 2);

    for (let j = 0; j < prof.length - 1; j++) {
      const la = i * prof.length + j;
      const lb = (i + 1) * prof.length + j;
      lIdx.push(la, la + 1, lb, lb, la + 1, lb + 1);
    }
  }

  const waterGeo = new THREE.BufferGeometry();
  waterGeo.setAttribute('position', new THREE.Float32BufferAttribute(wPos, 3));
  waterGeo.setAttribute('uv', new THREE.Float32BufferAttribute(wUv, 2));
  waterGeo.setAttribute('color', new THREE.Float32BufferAttribute(wCol, 3));
  waterGeo.setIndex(wIdx);
  waterGeo.computeVertexNormals();

  const liningGeo = new THREE.BufferGeometry();
  liningGeo.setAttribute('position', new THREE.Float32BufferAttribute(lPos, 3));
  liningGeo.setAttribute('uv', new THREE.Float32BufferAttribute(lUv, 2));
  liningGeo.setAttribute('color', new THREE.Float32BufferAttribute(lCol, 3));
  liningGeo.setIndex(lIdx);
  liningGeo.computeVertexNormals();

  return { waterGeo, liningGeo };
}

/**
 * Generates an organic multi-lobed irregular Pond, Village Johad, or Lake shoreline + water disc.
 * Never uses uniform circles or rectangular planes.
 */
export function buildOrganicPondGeometries(seed = 13): {
  waterGeo: THREE.BufferGeometry;
  shoreGeo: THREE.BufferGeometry;
} {
  const segs = 32;
  const radii: number[] = [];
  for (let i = 0; i < segs; i++) {
    const th = (i / segs) * Math.PI * 2;
    const r =
      1.0 +
      0.18 * Math.sin(3 * th + seed * 1.1) +
      0.11 * Math.cos(5 * th - seed * 0.7) +
      0.06 * Math.sin(7 * th + seed * 2.1);
    radii.push(r);
  }

  // Water surface (center fan -> outer irregular boundary)
  const wPos: number[] = [0, 0.08, 0];
  const wUv: number[] = [0.5, 0.5];
  const wCol: number[] = [0.16, 0.42, 0.44];
  const wIdx: number[] = [];

  for (let i = 0; i < segs; i++) {
    const th = (i / segs) * Math.PI * 2;
    const r = radii[i] * 0.92;
    wPos.push(Math.cos(th) * r, 0.08, Math.sin(th) * r);
    wUv.push(0.5 + Math.cos(th) * 0.45, 0.5 + Math.sin(th) * 0.45);
    wCol.push(0.36, 0.48, 0.36); // shallow greenish-silt edge!
  }
  for (let i = 0; i < segs; i++) {
    const next = (i + 1) % segs;
    wIdx.push(0, 1 + next, 1 + i);
  }
  const waterGeo = new THREE.BufferGeometry();
  waterGeo.setAttribute('position', new THREE.Float32BufferAttribute(wPos, 3));
  waterGeo.setAttribute('uv', new THREE.Float32BufferAttribute(wUv, 2));
  waterGeo.setAttribute('color', new THREE.Float32BufferAttribute(wCol, 3));
  waterGeo.setIndex(wIdx);
  waterGeo.computeVertexNormals();

  // Sloped muddy shore apron ring [inner wet mud y=-0.05 -> crest y=+0.15 -> outer grass blend y=0.01]
  const sPos: number[] = [];
  const sCol: number[] = [];
  const sIdx: number[] = [];
  const rings: Array<[number, number, [number, number, number]]> = [
    [0.82, -0.05, [0.30, 0.26, 0.18]],
    [0.98, 0.14, [0.46, 0.38, 0.25]],
    [1.18, 0.02, [0.44, 0.42, 0.29]],
  ];
  for (let i = 0; i < segs; i++) {
    const th = (i / segs) * Math.PI * 2;
    const baseR = radii[i];
    for (const [kR, py, rgb] of rings) {
      sPos.push(Math.cos(th) * baseR * kR, py, Math.sin(th) * baseR * kR);
      sCol.push(rgb[0], rgb[1], rgb[2]);
    }
  }
  for (let i = 0; i < segs; i++) {
    const next = (i + 1) % segs;
    for (let r = 0; r < rings.length - 1; r++) {
      const a = i * rings.length + r;
      const b = next * rings.length + r;
      const c = next * rings.length + r + 1;
      const d = i * rings.length + r + 1;
      sIdx.push(a, d, b, b, d, c);
    }
  }
  const shoreGeo = new THREE.BufferGeometry();
  shoreGeo.setAttribute('position', new THREE.Float32BufferAttribute(sPos, 3));
  shoreGeo.setAttribute('color', new THREE.Float32BufferAttribute(sCol, 3));
  shoreGeo.setIndex(sIdx);
  shoreGeo.computeVertexNormals();

  return { waterGeo, shoreGeo };
}

/**
 * Generates gently undulating Indo-Gangetic Plains terrain strips flanked beside the corridor
 * from Copernicus DEM cross-slope values (zero fake sharp mountain cones in flat Punjab/Haryana!).
 */
export function buildAlluvialTerrainFlank(
  side: -1 | 1,
  chunkSeed: number,
  westDeltaM: number,
  eastDeltaM: number,
  periodM = 1000,
): THREE.BufferGeometry {
  const xCols = [44, 85, 165, 285, 420];
  const zSteps = 28;
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];

  const targetFarDelta = side === -1 ? westDeltaM : eastDeltaM;
  // Cap lateral micro-relief cleanly so flat Punjab/Haryana plains show natural +-0.4..3.2m rises, never fake Himalayas!
  const cappedFarH = THREE.MathUtils.clamp(targetFarDelta * 0.45, -1.2, 4.5);

  for (let iz = 0; iz <= zSteps; iz++) {
    const z = -(iz / zSteps) * periodM;
    for (let ix = 0; ix < xCols.length; ix++) {
      const xAbs = xCols[ix];
      const tX = ix / (xCols.length - 1);
      // Inner edge (x=44) always meets plain base elevation cleanly (y=0.01) so roads & buildings never float/bury!
      const relief =
        tX < 0.05
          ? 0.01
          : Math.pow(tX, 1.35) * cappedFarH +
            tX *
              (Math.sin(z * 0.014 + chunkSeed * 1.9 + ix) * 0.65 +
                Math.cos(xAbs * 0.022 + z * 0.008 - chunkSeed) * 0.45);
      const y = Math.max(-0.4, relief);
      pos.push(side * xAbs, y, z);

      // Subtle alluvial plain soil & scrub tinting
      const warm = 0.5 + 0.5 * Math.sin(z * 0.01 + ix + chunkSeed);
      col.push(
        THREE.MathUtils.lerp(0.42, 0.50, warm),
        THREE.MathUtils.lerp(0.41, 0.46, warm),
        THREE.MathUtils.lerp(0.28, 0.32, warm),
      );
    }
  }
  const cols = xCols.length;
  for (let iz = 0; iz < zSteps; iz++) {
    for (let ix = 0; ix < cols - 1; ix++) {
      const a = iz * cols + ix;
      const b = (iz + 1) * cols + ix;
      const c = (iz + 1) * cols + ix + 1;
      const d = iz * cols + ix + 1;
      if (side === 1) idx.push(a, d, b, b, d, c);
      else idx.push(a, b, d, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
