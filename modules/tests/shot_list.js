module.exports = [
  { name: 'dbg', q: '?lab=nav', wait: 2000, after: () => { const V = ENOCH_LAB.nav; return { x: V.x, z: V.z, t: V.t, spd: V.spd, warp: V.warp, dist: V.dist, log: V.log.length, p: ENOCH_LAB.navApi.pos() }; } },
];
