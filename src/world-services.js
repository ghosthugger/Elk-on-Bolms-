// Spatial queries bound to one world's terrain, trees and building colliders.
const WORLD_SERVICES = (() => {
  'use strict';

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const dist2 = (ax, az, bx, bz) => {
    const dx = ax - bx, dz = az - bz;
    return dx * dx + dz * dz;
  };

  return { clamp, wrapAngle, dist2, create };

  function create(world = {}, heightAt, buildings, collideTrees) {
    const hAt = typeof heightAt === 'function' ? heightAt : () => 0;
    const blds = Array.isArray(buildings) ? buildings : [];
    const treeCollide = typeof collideTrees === 'function' ? collideTrees : null;
    const ox = Number.isFinite(world.ox) ? world.ox : -130;
    const oz = Number.isFinite(world.oz) ? world.oz : -168;
    const WM = Number.isFinite(world.W) ? world.W : 384;
    const HM = Number.isFinite(world.H) ? world.H : 622;

    // Spatial tree density grid (16m cells) for forest stealth detection
    const TREE_CELL = 16;
    const treeGrid = new Map();

    const safeH = (x, z) => {
      if (!Number.isFinite(x) || !Number.isFinite(z)) return 0;
      const y = hAt(x, z);
      return Number.isFinite(y) ? y : 0;
    };
    const clampX = (x) => clamp(Number.isFinite(x) ? x : 0, ox + 3, ox + WM - 4);
    const clampZ = (z) => clamp(Number.isFinite(z) ? z : 0, oz + 3, oz + HM - 4);

    const isInBuilding = (x, z, pad = 0) => SOLID.inside(blds, x, z, pad);
    const pushOutBuildings = (x, z, pad = 0) => SOLID.pushOut(blds, x, z, pad);

    function hasClearLOS(ax, az, bx, bz) {
      const steps = 5;
      for (let i = 1; i < steps; i++) {
        const t = i / steps;
        const x = ax + (bx - ax) * t;
        const z = az + (bz - az) * t;
        if (isInBuilding(x, z, -0.35)) return false;
      }
      return true;
    }

    function buildTreeGrid(trees) {
      if (!Array.isArray(trees)) return;
      for (let i = 0; i < trees.length; i++) {
        const t = trees[i];
        const tx = Array.isArray(t) ? t[0] : t.x;
        const tz = Array.isArray(t) ? t[1] : t.z;
        if (!Number.isFinite(tx) || !Number.isFinite(tz)) continue;
        const k = Math.floor(tx / TREE_CELL) + ',' + Math.floor(tz / TREE_CELL);
        let arr = treeGrid.get(k);
        if (!arr) {
          arr = [];
          treeGrid.set(k, arr);
        }
        arr.push(tx, tz);
      }
    }

    function isInThickForest(x, z) {
      if (treeGrid.size === 0) return false;
      const cx = Math.floor(x / TREE_CELL);
      const cz = Math.floor(z / TREE_CELL);
      let count = 0;
      const r2 = 14 * 14;
      for (let dx = -1; dx <= 1; dx++) {
        for (let dz = -1; dz <= 1; dz++) {
          const arr = treeGrid.get((cx + dx) + ',' + (cz + dz));
          if (!arr) continue;
          for (let i = 0; i < arr.length; i += 2) {
            if (dist2(x, z, arr[i], arr[i + 1]) < r2) {
              count++;
              if (count >= 3) return true;
            }
          }
        }
      }
      return false;
    }

    buildTreeGrid(world.trees);
    return { safeH, clampX, clampZ, isInBuilding, pushOutBuildings, treeCollide,
      hasClearLOS, isInThickForest, buildings: blds };
  }
})();
