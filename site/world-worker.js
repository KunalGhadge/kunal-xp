import { buildTerrainData, buildGrassData } from './world-gen.js';

self.onmessage = (e) => {
  const terrain = buildTerrainData();
  const buckets = buildGrassData(e.data);
  const transfer = [terrain.pos.buffer, terrain.norm.buffer, terrain.idx.buffer];
  for (const bk of buckets) transfer.push(bk.mat.buffer, bk.col.buffer, bk.mix.buffer);
  self.postMessage({ terrain, buckets }, transfer);
};
