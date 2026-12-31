/// <reference lib="webworker" />

interface InpaintRequestMessage {
  width: number;
  height: number;
  imageBuffer: ArrayBuffer;
  maskBuffer: ArrayBuffer;
}

const DX4 = [1, -1, 0, 0];
const DY4 = [0, 0, 1, -1];
const DX8 = [1, -1, 0, 0, 1, -1, 1, -1];
const DY8 = [0, 0, 1, -1, 1, -1, -1, 1];

/**
 * Downsample image + binary mask by 2x to build a coarse structural prior.
 */
function downsample2x(
  rgba: Uint8ClampedArray,
  mask: Uint8Array,
  w: number,
  h: number,
): { rgba: Uint8ClampedArray; mask: Uint8Array; w: number; h: number } {
  const nw = Math.max(1, Math.floor(w / 2));
  const nh = Math.max(1, Math.floor(h / 2));
  const outRgba = new Uint8ClampedArray(nw * nh * 4);
  const outMask = new Uint8Array(nw * nh);

  for (let ny = 0; ny < nh; ny += 1) {
    for (let nx = 0; nx < nw; nx += 1) {
      let r = 0;
      let g = 0;
      let b = 0;
      let knownCount = 0;
      let allCount = 0;
      for (let oy = 0; oy < 2; oy += 1) {
        const sy = Math.min(h - 1, ny * 2 + oy);
        for (let ox = 0; ox < 2; ox += 1) {
          const sx = Math.min(w - 1, nx * 2 + ox);
          const idx = sy * w + sx;
          allCount += 1;
          if (mask[idx] === 0) {
            r += rgba[idx * 4];
            g += rgba[idx * 4 + 1];
            b += rgba[idx * 4 + 2];
            knownCount += 1;
          }
        }
      }
      const dst = ny * nw + nx;
      if (knownCount > 0) {
        outMask[dst] = 0;
        outRgba[dst * 4] = Math.round(r / knownCount);
        outRgba[dst * 4 + 1] = Math.round(g / knownCount);
        outRgba[dst * 4 + 2] = Math.round(b / knownCount);
        outRgba[dst * 4 + 3] = 255;
      } else if (allCount > 0) {
        outMask[dst] = 1;
        outRgba[dst * 4 + 3] = 255;
      }
    }
  }
  return { rgba: outRgba, mask: outMask, w: nw, h: nh };
}

/**
 * Telea-style layered Fast Marching propagation + texture detail preservation.
 */
function runFastMarchingInpaint(
  rgba: Uint8ClampedArray,
  origMask: Uint8Array,
  w: number,
  h: number,
  priorRgba?: Uint8ClampedArray,
  priorW?: number,
  priorH?: number,
  onProgress?: (pct: number) => void,
): void {
  const total = w * h;
  const dist = new Int32Array(total);
  dist.fill(-1);

  const filled = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  let maskedCount = 0;
  for (let i = 0; i < total; i += 1) {
    if (origMask[i] === 0) {
      dist[i] = 0;
      filled[i] = 1;
      queue[tail++] = i;
    } else {
      maskedCount += 1;
    }
  }

  if (maskedCount === 0 || tail === 0) {
    return;
  }

  // BFS distance layers from all known boundary pixels inward
  let maxDist = 0;
  while (head < tail) {
    const idx = queue[head++];
    const cx = idx % w;
    const cy = (idx - cx) / w;
    const nextD = dist[idx] + 1;

    for (let k = 0; k < 4; k += 1) {
      const nx = cx + DX4[k];
      const ny = cy + DY4[k];
      if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
      const nIdx = ny * w + nx;
      if (dist[nIdx] === -1) {
        dist[nIdx] = nextD;
        if (nextD > maxDist) maxDist = nextD;
        queue[tail++] = nIdx;
      }
    }
  }

  // Seed with bilinear upsampled coarse structural prior if supplied
  if (priorRgba && priorW && priorH) {
    const scaleX = priorW / w;
    const scaleY = priorH / h;
    for (let i = 0; i < total; i += 1) {
      if (origMask[i] === 0) continue;
      const x = i % w;
      const y = (i - x) / w;
      const px = Math.min(priorW - 1, Math.max(0, Math.floor(x * scaleX)));
      const py = Math.min(priorH - 1, Math.max(0, Math.floor(y * scaleY)));
      const pIdx = (py * priorW + px) * 4;
      rgba[i * 4] = priorRgba[pIdx];
      rgba[i * 4 + 1] = priorRgba[pIdx + 1];
      rgba[i * 4 + 2] = priorRgba[pIdx + 2];
      rgba[i * 4 + 3] = 255;
    }
  }

  // Group masked pixels by exact distance layer
  const layerCounts = new Int32Array(maxDist + 1);
  for (let i = 0; i < total; i += 1) {
    const d = dist[i];
    if (d > 0) layerCounts[d] += 1;
  }
  const layerOffsets = new Int32Array(maxDist + 2);
  for (let d = 1; d <= maxDist; d += 1) {
    layerOffsets[d + 1] = layerOffsets[d] + layerCounts[d];
  }
  const layerBuckets = new Int32Array(layerOffsets[maxDist + 1]);
  const writePtr = new Int32Array(layerOffsets);
  for (let i = 0; i < total; i += 1) {
    const d = dist[i];
    if (d > 0) {
      layerBuckets[writePtr[d]++] = i;
    }
  }

  // Track nearest boundary source coordinate per pixel for subtle local texture residual
  const srcRefX = new Int16Array(total);
  const srcRefY = new Int16Array(total);
  for (let i = 0; i < total; i += 1) {
    if (origMask[i] === 0) {
      const x = i % w;
      srcRefX[i] = x;
      srcRefY[i] = (i - x) / w;
    }
  }

  for (let d = 1; d <= maxDist; d += 1) {
    const start = layerOffsets[d];
    const end = layerOffsets[d + 1];

    for (let pos = start; pos < end; pos += 1) {
      const idx = layerBuckets[pos];
      const cx = idx % w;
      const cy = (idx - cx) / w;

      let sumR = 0;
      let sumG = 0;
      let sumB = 0;
      let sumW = 0;
      let bestRefDist = 999999;
      let refX = cx;
      let refY = cy;

      // Radius-2 directional neighbor aggregation (Telea distance + gradient weight)
      for (let oy = -2; oy <= 2; oy += 1) {
        const ny = cy + oy;
        if (ny < 0 || ny >= h) continue;
        for (let ox = -2; ox <= 2; ox += 1) {
          if (ox === 0 && oy === 0) continue;
          const nx = cx + ox;
          if (nx < 0 || nx >= w) continue;
          const nIdx = ny * w + nx;
          if (filled[nIdx] === 0) continue;

          const r2 = ox * ox + oy * oy;
          // Prioritize already-known boundary & closer neighbors
          const boundaryBonus = dist[nIdx] === 0 ? 1.8 : 1.0;
          const wt = boundaryBonus / (r2 * Math.sqrt(r2));

          sumR += rgba[nIdx * 4] * wt;
          sumG += rgba[nIdx * 4 + 1] * wt;
          sumB += rgba[nIdx * 4 + 2] * wt;
          sumW += wt;

          const rx = srcRefX[nIdx];
          const ry = srcRefY[nIdx];
          const refD = (rx - cx) * (rx - cx) + (ry - cy) * (ry - cy);
          if (refD < bestRefDist) {
            bestRefDist = refD;
            refX = rx;
            refY = ry;
          }
        }
      }

      if (sumW > 0) {
        let outR = sumR / sumW;
        let outG = sumG / sumW;
        let outB = sumB / sumW;

        // Blend 28% with coarse structural prior in deeper centers to stabilize large regions
        if (priorRgba && d > 4) {
          const priorWeight = Math.min(0.26, (d - 4) * 0.02);
          outR = outR * (1 - priorWeight) + rgba[idx * 4] * priorWeight;
          outG = outG * (1 - priorWeight) + rgba[idx * 4 + 1] * priorWeight;
          outB = outB * (1 - priorWeight) + rgba[idx * 4 + 2] * priorWeight;
        }

        // Sample high-frequency micro-texture residual around nearest known source pixel
        const refIdx = refY * w + refX;
        if (origMask[refIdx] === 0 && refX >= 1 && refX < w - 1 && refY >= 1 && refY < h - 1) {
          const left = refIdx - 1;
          const right = refIdx + 1;
          const up = refIdx - w;
          const down = refIdx + w;
          const localAvgR = (rgba[left * 4] + rgba[right * 4] + rgba[up * 4] + rgba[down * 4]) * 0.25;
          const localAvgG =
            (rgba[left * 4 + 1] + rgba[right * 4 + 1] + rgba[up * 4 + 1] + rgba[down * 4 + 1]) * 0.25;
          const localAvgB =
            (rgba[left * 4 + 2] + rgba[right * 4 + 2] + rgba[up * 4 + 2] + rgba[down * 4 + 2]) * 0.25;

          const detailStrength = 0.22;
          outR += (rgba[refIdx * 4] - localAvgR) * detailStrength;
          outG += (rgba[refIdx * 4 + 1] - localAvgG) * detailStrength;
          outB += (rgba[refIdx * 4 + 2] - localAvgB) * detailStrength;
        }

        rgba[idx * 4] = Math.max(0, Math.min(255, Math.round(outR)));
        rgba[idx * 4 + 1] = Math.max(0, Math.min(255, Math.round(outG)));
        rgba[idx * 4 + 2] = Math.max(0, Math.min(255, Math.round(outB)));
        rgba[idx * 4 + 3] = 255;
      }

      srcRefX[idx] = refX;
      srcRefY[idx] = refY;
      filled[idx] = 1;
    }

    if (onProgress && maxDist > 0 && d % Math.max(1, Math.floor(maxDist / 12)) === 0) {
      onProgress(Math.min(92, Math.round(25 + (d / maxDist) * 67)));
    }
  }

  // Final 2 lightweight seam-smoothing passes near boundary (dist <= 3) for invisible transition
  const temp = new Uint8ClampedArray(rgba);
  for (let pass = 0; pass < 2; pass += 1) {
    for (let i = 0; i < total; i += 1) {
      if (dist[i] <= 0 || dist[i] > 3) continue;
      const cx = i % w;
      const cy = (i - cx) / w;
      let sr = rgba[i * 4] * 2;
      let sg = rgba[i * 4 + 1] * 2;
      let sb = rgba[i * 4 + 2] * 2;
      let wt = 2;

      for (let k = 0; k < 8; k += 1) {
        const nx = cx + DX8[k];
        const ny = cy + DY8[k];
        if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
        const nIdx = ny * w + nx;
        sr += temp[nIdx * 4];
        sg += temp[nIdx * 4 + 1];
        sb += temp[nIdx * 4 + 2];
        wt += 1;
      }

      rgba[i * 4] = Math.round(sr / wt);
      rgba[i * 4 + 1] = Math.round(sg / wt);
      rgba[i * 4 + 2] = Math.round(sb / wt);
    }
    temp.set(rgba);
  }
}

self.onmessage = (event: MessageEvent<InpaintRequestMessage>) => {
  const { width, height, imageBuffer, maskBuffer } = event.data;
  const rgba = new Uint8ClampedArray(imageBuffer);
  const mask = new Uint8Array(maskBuffer);

  self.postMessage({ type: 'progress', percent: 10 });

  // Build coarse 2x + 4x pyramid for multiscale structural continuity on larger objects
  const lvl1 = downsample2x(rgba, mask, width, height);
  const lvl2 = downsample2x(lvl1.rgba, lvl1.mask, lvl1.w, lvl1.h);

  runFastMarchingInpaint(lvl2.rgba, lvl2.mask, lvl2.w, lvl2.h);
  self.postMessage({ type: 'progress', percent: 18 });

  runFastMarchingInpaint(
    lvl1.rgba,
    lvl1.mask,
    lvl1.w,
    lvl1.h,
    lvl2.rgba,
    lvl2.w,
    lvl2.h,
  );
  self.postMessage({ type: 'progress', percent: 25 });

  runFastMarchingInpaint(
    rgba,
    mask,
    width,
    height,
    lvl1.rgba,
    lvl1.w,
    lvl1.h,
    (pct) => self.postMessage({ type: 'progress', percent: pct }),
  );

  self.postMessage({ type: 'done', width, height, imageBuffer: rgba.buffer }, [rgba.buffer]);
};
