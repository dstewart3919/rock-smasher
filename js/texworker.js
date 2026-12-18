/* Rock smasher texture worker: the Parallax Texture Generator library plus rock materials made for boulders.
   The new materials use the library's own def() API and helpers, so they tile and export like the rest. */
importScripts('../vendor/parallax-texture-generator/lib.js');

const warpU = (u, v, s, a) => u + a * (fbm(u, v, 3, 3, s + 201) - .5);
const warpV = (u, v, s, a) => v + a * (fbm(u, v, 3, 3, s + 202) - .5);
/* hairline fractures: thin ridges of warped noise, broken up so they start and stop */
function hairline(u, v, s, amt, p = 3) { if (amt <= 0) return 0; return amt * ss(.962, .994, ridged(warpU(u, v, s, .12), warpV(u, v, s, .12), p, 4, s + 7)) * ss(.3, .55, fbm(u, v, 2, 3, s + 8) + .25 * amt); }
/* spalled facets: big tilted chips separated by soft grooves. Returns the height change. */
let SPE = 0;
function spall(C, u, v, s, amt) {
  const wu = warpU(u, v, s, .07), wv = warpV(u, v, s, .07); vor(C, wu, wv); const n = C.n, e = (V2 - V1) * .5; SPE = e;
  return amt * (.5 * ((wu * n - VCX) * (hash(VID, 2, s) - .5) + (wv * n - VCY) * (hash(VID, 3, s) - .5)) * ss(0, .09, e) + .07 * (hash(VID, 4, s) - .5) - .09 * ss(.035, 0, e));
}

/* ---------------- Weathered granite ---------------- */
const BGR = { grey: [[.55, .55, .54], [.8, .79, .76], [.11, .11, .12], [.42, .4, .38]], pink: [[.6, .48, .44], [.84, .7, .64], [.13, .11, .11], [.45, .36, .32]], dark: [[.3, .31, .33], [.52, .52, .52], [.06, .06, .07], [.24, .23, .22]], tan: [[.6, .54, .44], [.82, .76, .64], [.18, .14, .1], [.45, .38, .28]] };
function granitePx(P, s) {
  const g = P.grain | 0, C1 = cells(g, s + 1, 1), C2 = cells(Math.round(g * 1.7), s + 2, 1), C3 = cells(Math.round(g * 2.6), s + 3, 1), F = cells(4, s + 4, .9), pal = BGR[P.tone];
  return (u, v, o) => {
    const big = fbm(warpU(u, v, s, .1), warpV(u, v, s, .1), 3, 5, s + 10), mid = fbm(u, v, 14, 4, s + 11), fine = nz(u, v, 256, s + 12);
    vor(C1, u, v); col(o, pal[0], .86 + .28 * hash(VID, 1, s)); let sp = 0;
    vor(C2, u, v); if (hash(VID, 1, s + 1) < .48) { const m = ss(.03, .12, (V2 - V1) * .5); mixc(o, pal[1], m * (.6 + .4 * hash(VID, 2, s))); sp = .012 * m; }
    vor(C3, u, v); let mica = 0; if (hash(VID, 1, s + 2) < .26) { mica = ss(.05, .16, (V2 - V1) * .5); mixc(o, pal[2], mica); sp -= .014 * mica; }
    shade(o, .82 + .36 * big);
    let h = .5 + .3 * (big - .5) + .1 * (mid - .5) + .014 * (fine - .5) + sp + spall(F, u, v, s, P.chips);
    const ck = Math.max(hairline(u, v, s, P.cracks), .6 * P.chips * ss(.012, 0, SPE)); h -= .28 * ck; shade(o, 1 - .6 * ck);
    const low = ss(.52, .3, h), st = P.weather * (.5 * low + .5 * ss(.5, .75, fbm(u, v, 5, 4, s + 13))); mixc(o, pal[3], st * .55); shade(o, 1 - .12 * st);
    const lc = P.lichen * ss(.6, .7, fbm(u, v, 7, 4, s + 14) + .12 * (nz(u, v, 64, s + 15) - .5)) * (1 - ck);
    if (lc > 0) { mixv(o, .6, .63, .44, lc * .75); mixv(o, .78, .55, .16, lc * ss(.72, .82, nz(u, v, 48, s + 16))); h += .012 * lc; }
    o.h = h; o.ro = .86 - .3 * mica + .08 * st;
  };
}
def('bgranite', { name: 'Weathered granite', g: 13, look: { depth: .08, puddle: 0, tile: 1 },
  p: [['grain', 'Crystals across', 20, 70, 1, 40], ['chips', 'Spalled chips', 0, 1, .01, .55], ['cracks', 'Hairline cracks', 0, 1, .01, .4], ['weather', 'Staining', 0, 1, .01, .4], ['lichen', 'Lichen', 0, 1, .01, .2]],
  sel: [['tone', 'Granite', [['grey', 'Grey'], ['pink', 'Pink'], ['dark', 'Dark'], ['tan', 'Tan']]]] }, granitePx);

/* ---------------- Layered sandstone ---------------- */
const BSA = { red: [[.6, .32, .2], [.7, .42, .27], [.5, .26, .18], [.76, .54, .36]], buff: [[.7, .58, .4], [.78, .68, .5], [.6, .48, .32], [.84, .76, .6]], white: [[.8, .76, .68], [.86, .83, .76], [.7, .65, .56], [.74, .6, .44]], banded: [[.62, .3, .2], [.84, .74, .58], [.46, .24, .2], [.76, .5, .3]] };
def('bsand', { name: 'Layered sandstone', g: 13, look: { depth: .09, puddle: 0, tile: 1 },
  p: [['layers', 'Beds per tile', 5, 24, 1, 11], ['warp', 'Folding', 0, 1, .01, .45], ['pits', 'Wind pits', 0, 1, .01, .4], ['grain', 'Sand grain', 0, 1, .01, .5], ['iron', 'Iron staining', 0, 1, .01, .35]],
  sel: [['tone', 'Sandstone', [['red', 'Red'], ['buff', 'Buff'], ['white', 'White'], ['banded', 'Banded']]]] },
  (P, s) => {
    const n = P.layers | 0, C = cells(8, s + 3, .95), C2 = cells(19, s + 4, .95), pal = BSA[P.tone];
    return (u, v, o) => {
      const lp = v * n + P.warp * n * .45 * (fbm(u, v, 2, 4, s) - .5) + .35 * (fbm(u, v, 9, 3, s + 1) - .5), k = Math.floor(lp), fl = lp - k;
      const ka = ((k % n) + n) % n, kb = (ka + 1) % n, t = ss(.72, 1, fl), hd = mix(hash(ka, 1, s), hash(kb, 1, s), t), er = fbm(u, v, 5, 5, s + 2), gr = nz(u, v, 256, s + 5);
      const lam = .5 + .5 * Math.sin(2 * Math.PI * (lp * 5 + .6 * fbm(u, v, 6, 3, s + 6)));
      let h = .42 + .26 * (hd - .5) + .22 * (er - .5) + .03 * (lam - .5) * (1.2 - hd) + .022 * P.grain * (gr - .5) - .05 * ss(.1, 0, Math.min(fl, 1 - fl)) * (1 - hd);
      const ca = pick(pal, hash(ka, 2, s)), cb = pick(pal, hash(kb, 2, s)), tn = (.84 + .26 * er) * (.94 + .1 * lam) * (1 + .12 * P.grain * (gr - .5));
      rgb(o, mix(ca[0], cb[0], t) * tn, mix(ca[1], cb[1], t) * tn, mix(ca[2], cb[2], t) * tn);
      const ir = P.iron * ss(.62, .9, mix(hash(ka, 3, s), hash(kb, 3, s), t)) * ss(.3, .6, fbm(u, v, 4, 3, s + 7)); mixv(o, .42, .18, .1, ir * .6);
      let pit = 0; vor(C, u, v, 1.6); if (hash(VID, 1, s) < P.pits * .55) pit = ss(.36, .1, V1) * (.5 + .5 * hash(VID, 2, s)) * (1.1 - hd);
      vor(C2, u, v, 1.4); if (hash(VID, 1, s + 1) < P.pits * .4) pit = Math.max(pit, .5 * ss(.34, .12, V1));
      h -= .26 * pit; shade(o, 1 - .32 * pit);
      const ck = hairline(u, v, s, .25, 2); h -= .2 * ck; shade(o, 1 - .5 * ck);
      o.h = h; o.ro = .95;
    };
  });

/* ---------------- Vesicular basalt ---------------- */
const BBA = { black: [.13, .13, .14], grey: [.3, .3, .31], red: [.36, .17, .12], olive: [.24, .25, .18] };
def('bbasalt', { name: 'Vesicular basalt', g: 13, look: { depth: .07, puddle: 0, tile: 1 },
  p: [['pores', 'Gas bubbles', 0, 1, .01, .5], ['size', 'Bubble size', 12, 46, 1, 24], ['joints', 'Cooling joints', 0, 1, .01, .45], ['dust', 'Dust in hollows', 0, 1, .01, .35]],
  sel: [['tone', 'Basalt', [['black', 'Black'], ['grey', 'Grey'], ['red', 'Oxidised red'], ['olive', 'Olivine']]]] },
  (P, s) => {
    const k = P.size | 0, C = cells(k, s, 1), C2 = cells(k * 2, s + 1, 1), J = cells(4, s + 2, .85), c = BBA[P.tone];
    return (u, v, o) => {
      const big = fbm(warpU(u, v, s, .08), warpV(u, v, s, .08), 3, 5, s + 3), mid = fbm(u, v, 18, 4, s + 4), fine = nz(u, v, 256, s + 5);
      col(o, c, .78 + .4 * big + .12 * (fine - .5)); if (fine > .9) lift(o, .05);
      let h = .56 + .26 * (big - .5) + .09 * (mid - .5) + .012 * (fine - .5);
      vor(J, warpU(u, v, s, .09), warpV(u, v, s, .09)); const jt = P.joints * ss(.04, .008, (V2 - V1) * .5 + (mid - .5) * .03); h += .08 * P.joints * (hash(VID, 2, s) - .5) - .32 * jt; shade(o, 1 - .6 * jt);
      const zone = ss(.3, .6, fbm(u, v, 3, 3, s + 6) + .4 * P.pores - .2);
      vor(C, u, v); if (hash(VID, 1, s) < P.pores * zone) { const p = ss(.36, .14, V1) * (.6 + .4 * hash(VID, 2, s)); h -= .26 * p; shade(o, 1 - .65 * p); }
      vor(C2, u, v); if (hash(VID, 1, s + 1) < P.pores * zone) { const p = ss(.3, .12, V1); h -= .12 * p; shade(o, 1 - .45 * p); }
      const d = P.dust * ss(.5, .3, h) * ss(.35, .6, fbm(u, v, 6, 3, s + 7)); mixv(o, .46, .41, .33, d * .7);
      o.h = h; o.ro = .82 + .12 * d;
    };
  });

/* ---------------- Pitted limestone ---------------- */
const BLI = { pale: [[.74, .72, .66], [.64, .62, .56], [.82, .8, .74]], grey: [[.56, .56, .54], [.46, .46, .45], [.66, .66, .63]], cream: [[.8, .74, .6], [.7, .63, .5], [.88, .83, .7]], chalk: [[.88, .87, .83], [.8, .79, .75], [.93, .92, .89]] };
def('blime', { name: 'Pitted limestone', g: 13, look: { depth: .08, puddle: 0, tile: 1 },
  p: [['pits', 'Solution pits', 0, 1, .01, .5], ['rills', 'Rain rills', 0, 1, .01, .4], ['fossils', 'Fossil shells', 0, 1, .01, .3], ['stain', 'Dark streaks', 0, 1, .01, .35]],
  sel: [['tone', 'Limestone', [['pale', 'Pale'], ['grey', 'Grey'], ['cream', 'Cream'], ['chalk', 'Chalk']]]] },
  (P, s) => {
    const C = cells(7, s + 1, .95), C2 = cells(17, s + 2, .95), Fz = cells(22, s + 3, .9), pal = BLI[P.tone];
    return (u, v, o) => {
      const big = fbm(warpU(u, v, s, .1), warpV(u, v, s, .1), 3, 5, s + 4), mid = fbm(u, v, 12, 4, s + 5), fine = nz(u, v, 256, s + 6);
      earth(o, u, v, s, pal, .5); let h = .55 + .28 * (big - .5) + .08 * (mid - .5) + .01 * (fine - .5);
      const rl = P.rills * ss(.6, .2, Math.abs(2 * vn(u * 16 + 2.5 * fbm(u, v, 3, 3, s + 7), v * 2, 16, 2, s + 8) - 1)) * ss(.35, .6, fbm(u, v, 3, 3, s + 9)); h -= .12 * rl; shade(o, 1 - .14 * rl);
      let pit = 0; vor(C, warpU(u, v, s, .06), warpV(u, v, s, .06)); if (hash(VID, 1, s) < P.pits * .6) pit = ss(.4, .08, V1) * (.5 + .5 * hash(VID, 2, s));
      vor(C2, u, v); if (hash(VID, 1, s + 1) < P.pits * .5) pit = Math.max(pit, .55 * ss(.36, .1, V1));
      h -= .3 * pit; shade(o, 1 - .35 * pit);
      vor(Fz, u, v); if (hash(VID, 1, s + 2) < P.fossils * .25) { const n = Fz.n, a = Math.atan2(v * n - VCY, u * n - VCX), R = .2 + .12 * hash(VID, 2, s), ring = ss(.05, .015, Math.abs(V1 - R)) * (.6 + .4 * Math.abs(Math.sin(a * 7))) * (1 - pit); lift(o, .09 * ring); h += .018 * ring; }
      const st = P.stain * ss(.52, .8, vn(u * 9 + fbm(u, v, 4, 2, s + 10), v * 2, 9, 2, s + 11)) * (.5 + .5 * ss(.55, .35, h)); mixv(o, .2, .2, .19, st * .55);
      const ck = hairline(u, v, s, .3); h -= .22 * ck; shade(o, 1 - .5 * ck);
      o.h = h; o.ro = .9;
    };
  });

/* ---------------- Slate ---------------- */
const BSL = { blue: [[.26, .29, .34], [.32, .34, .39], [.2, .23, .27]], green: [[.27, .33, .29], [.33, .39, .34], [.21, .26, .23]], purple: [[.32, .27, .34], [.38, .33, .4], [.25, .21, .27]], black: [[.12, .12, .13], [.17, .17, .18], [.09, .09, .1]] };
def('bslate', { name: 'Split slate', g: 13, look: { depth: .09, puddle: 0, tile: 1 },
  p: [['plates', 'Cleavage layers', 4, 18, 1, 9], ['split', 'Broken steps', 0, 1, .01, .55], ['sheen', 'Sheen', 0, 1, .01, .5], ['rust', 'Rust on edges', 0, 1, .01, .3]],
  sel: [['tone', 'Slate', [['blue', 'Blue grey'], ['green', 'Green'], ['purple', 'Purple'], ['black', 'Black']]]] },
  (P, s) => {
    const n = P.plates | 0, B = cells(4, s + 1, .9), pal = BSL[P.tone];
    return (u, v, o) => {
      const wu = warpU(u, v, s, .08), wv = warpV(u, v, s, .08); vor(B, wu, wv); const be = (V2 - V1) * .5, off = Math.floor(hash(VID, 1, s) * n) * (P.split > hash(VID, 2, s) ? 1 : 0);
      const lp = v * n + off + .5 * n * .25 * (fbm(u, v, 2, 4, s + 2) - .5) + .12 * (fbm(u, v, 10, 3, s + 3) - .5), k = Math.floor(lp), fl = lp - k, ka = ((k % n) + n) % n, hd = hash(ka, 3, s);
      const lin = vn(u * 5, v * n * 22, 5, n * 22, s + 4), er = fbm(u, v, 6, 4, s + 5), edge = ss(.1, 0, 1 - fl), brk = P.split * ss(.03, .004, be);
      let h = .3 + .42 * hd + .1 * fl + .02 * (lin - .5) + .1 * (er - .5) - .1 * edge - .25 * brk;
      col(o, pick(pal, hd), (.82 + .3 * er) * (.95 + .1 * lin)); shade(o, (1 - .35 * edge) * (1 - .5 * brk));
      const ru = P.rust * Math.max(ss(.25, 0, 1 - fl), .7 * ss(.07, .01, be)) * ss(.35, .6, fbm(u, v, 7, 3, s + 6)); mixv(o, .45, .25, .13, ru * .7);
      o.h = h; o.ro = mix(.8, .32, P.sheen * (1 - edge)) + .15 * ru;
    };
  });

/* ---------------- Mossy boulder ---------------- */
def('bmoss', { name: 'Mossy boulder', g: 13, look: { depth: .08, puddle: 0, tile: 1 },
  p: [['moss', 'Moss', 0, 1, .01, .55], ['tufts', 'Moss cushions', 0, 1, .01, .5], ['chips', 'Spalled chips', 0, 1, .01, .5], ['lichen', 'Lichen', 0, 1, .01, .3]],
  sel: [['tone', 'Stone under it', [['grey', 'Grey granite'], ['dark', 'Dark granite'], ['tan', 'Tan granite'], ['pink', 'Pink granite']]]] },
  (P, s) => {
    const gp = granitePx({ grain: 40, chips: P.chips, cracks: .4, weather: .55, lichen: P.lichen, tone: P.tone }, s), C = cells(13, s + 31, .9);
    return (u, v, o) => {
      gp(u, v, o); const low = ss(.56, .34, o.h), m = P.moss * ss(.5, .62, fbm(u, v, 5, 4, s + 32) + .32 * low + .25 * (P.moss - .5)); if (m <= 0) return;
      vor(C, u, v); const dome = Math.sqrt(ss(0, .4, (V2 - V1) * .5)), hr = hash(VID, 1, s), fz = nz(u, v, 256, s + 33), t = (.62 + .5 * fz) * (.8 + .25 * dome);
      mixv(o, mix(.2, .36, hr) * t, mix(.33, .42, hr) * t, mix(.09, .14, hr) * t, m); o.h += m * (.03 + .1 * P.tufts * dome + .03 * (fz - .5)); o.ro = mix(o.ro, .96, m);
    };
  });

/* ---------------- River stone ---------------- */
const BRV = { grey: [[.42, .43, .44], [.52, .52, .51], [.33, .34, .36]], brown: [[.42, .32, .24], [.52, .42, .32], [.32, .25, .2]], green: [[.3, .36, .32], [.38, .44, .38], [.24, .29, .27]], white: [[.78, .77, .74], [.86, .85, .82], [.68, .67, .65]] };
def('briver', { name: 'River stone', g: 13, look: { depth: .03, puddle: 0, tile: 1 },
  p: [['veins', 'Quartz veins', 0, 1, .01, .45], ['speck', 'Speckle', 0, 1, .01, .5], ['polish', 'Water polish', 0, 1, .01, .5], ['pocks', 'Pock marks', 0, 1, .01, .3]],
  sel: [['tone', 'Stone', [['grey', 'Grey'], ['brown', 'Brown'], ['green', 'Greenstone'], ['white', 'Quartzite']]]] },
  (P, s) => {
    const C = cells(30, s + 1, 1), K = cells(26, s + 2, .95), pal = BRV[P.tone];
    return (u, v, o) => {
      const big = fbm(u, v, 3, 5, s + 3), fine = nz(u, v, 256, s + 4);
      earth(o, u, v, s, pal, .35 + .5 * P.speck); let h = .6 + .22 * (big - .5) + .05 * (fbm(u, v, 14, 3, s + 5) - .5) + .008 * (fine - .5);
      vor(C, u, v); if (hash(VID, 1, s) < P.speck * .4) { const m = ss(.04, .14, (V2 - V1) * .5); hash(VID, 2, s) < .5 ? lift(o, .12 * m) : shade(o, 1 - .4 * m); }
      const wu = warpU(u, v, s, .18), wv = warpV(u, v, s, .18), vq = P.veins * Math.max(ss(.95, .99, ridged(wu, wv, 2, 4, s + 6)), .7 * ss(.965, .995, ridged(wv, wu, 3, 3, s + 7)));
      mixv(o, .9, .89, .86, Math.min(1, vq) * .85); h += .035 * vq;
      vor(K, u, v); let pk = 0; if (hash(VID, 1, s + 1) < P.pocks * .3) { pk = ss(.26, .1, V1); h -= .1 * pk; shade(o, 1 - .3 * pk); }
      o.h = h; o.ro = mix(.8, .3, P.polish) + .3 * pk;
    };
  });


/* ---------------- Native metal (gold nugget and friends). The app renders it as metal. ---------------- */
const BME = { gold: [[1, .77, .34], [.55, .36, .14]], silver: [[.95, .93, .88], [.3, .3, .32]], copper: [[.95, .62, .5], [.25, .45, .38]], iron: [[.56, .57, .58], [.4, .22, .12]] };
def('bgold', { name: 'Gold nugget', g: 13, look: { depth: .06, puddle: 0, tile: 1 },
  p: [['lumps', 'Lumps', 0, 1, .01, .6], ['pits', 'Dimples', 0, 1, .01, .3], ['tarnish', 'Tarnish in hollows', 0, 1, .01, .25], ['polish', 'Polish', 0, 1, .01, .6]],
  sel: [['metal', 'Metal', [['gold', 'Gold'], ['silver', 'Silver'], ['copper', 'Copper'], ['iron', 'Iron meteorite']]]] },
  (P, s) => {
    const C = cells(9, s + 1, .95), C2 = cells(21, s + 2, .95), [mc, tc] = BME[P.metal];
    return (u, v, o) => {
      const big = fbm(warpU(u, v, s, .12), warpV(u, v, s, .12), 3, 4, s + 3), mid = fbm(u, v, 9, 3, s + 4), fine = nz(u, v, 192, s + 5);
      let h = .55 + .34 * P.lumps * (big - .5) + .12 * P.lumps * (mid - .5) + .006 * (fine - .5), pit = 0;
      vor(C, warpU(u, v, s, .05), warpV(u, v, s, .05)); if (hash(VID, 1, s) < P.pits * .6) pit = ss(.42, .1, V1) * (.5 + .5 * hash(VID, 2, s));
      vor(C2, u, v); if (hash(VID, 1, s + 1) < P.pits * .45) pit = Math.max(pit, .5 * ss(.36, .12, V1));
      h -= .11 * pit; const tr = P.tarnish * Math.max(ss(.5, .3, h), pit) * ss(.3, .6, fbm(u, v, 6, 3, s + 6) + .2);
      col(o, mc, .9 + .14 * (big - .5) + .05 * (fine - .5)); mixc(o, tc, tr * .8);
      o.h = h; o.ro = mix(.5, .16, P.polish) + .35 * tr + .08 * (fine - .5);
    };
  });

/* ---------------- Obsidian ---------------- */
def('bobsid', { name: 'Obsidian', g: 13, look: { depth: .05, puddle: 0, tile: 1 },
  p: [['facets', 'Fracture scars', 2, 7, 1, 3], ['ripples', 'Shell ripples', 0, 1, .01, .6], ['bands', 'Flow bands', 0, 1, .01, .4], ['scuffs', 'Scuffs', 0, 1, .01, .25]],
  sel: [['tone', 'Obsidian', [['black', 'Black'], ['mahogany', 'Mahogany'], ['snow', 'Snowflake']]]] },
  (P, s) => {
    const F = cells(P.facets | 0, s + 1, .9), Sn = cells(14, s + 2, .9);
    return (u, v, o) => {
      const wu = warpU(u, v, s, .05), wv = warpV(u, v, s, .05); vor(F, wu, wv); const n = F.n, e = (V2 - V1) * .5, dx = wu * n - VCX, dy = wv * n - VCY;
      const ox = (hash(VID, 5, s) - .5) * 1.2, oy = (hash(VID, 6, s) - .5) * 1.2, r = Math.hypot(dx - ox, dy - oy), rip = Math.sin(r * (16 + 12 * hash(VID, 7, s))) * Math.exp(-r * 1.6);
      let h = .55 + .3 * (dx * (hash(VID, 2, s) - .5) + dy * (hash(VID, 3, s) - .5)) + .1 * (hash(VID, 4, s) - .5) + .07 * P.ripples * rip - .12 * ss(.03, 0, e) + .1 * (fbm(u, v, 3, 3, s + 3) - .5);
      const bd = .5 + .5 * Math.sin(2 * Math.PI * (v * 7 + 1.5 * fbm(u, v, 3, 4, s + 4))), fl = P.bands * bd;
      grey(o, .035 + .02 * fl); o.b *= 1.15;
      if (P.tone === 'mahogany') mixv(o, .32, .1, .05, ss(.45, .7, fbm(u, v, 4, 4, s + 5) + .2 * bd));
      if (P.tone === 'snow') { vor(Sn, u, v); if (hash(VID, 1, s) < .4) { const m = ss(.36, .2, V1 + .1 * (nz(u, v, 96, s + 6) - .5)); mixv(o, .7, .7, .68, m * .9); } }
      const sc = P.scuffs * ss(.9, .98, ridged(u, v, 5, 3, s + 7)) * ss(.4, .6, fbm(u, v, 3, 3, s + 8)); lift(o, .06 * sc);
      o.h = h; o.ro = .07 + .06 * fl + .5 * sc + .2 * ss(.03, 0, e);
    };
  });


/* ================= Ice. Convention: dark, saturated albedo = clear ice (the app refracts through it);
   bright, pale albedo = frost, bubbles and fractures that scatter light (opaque). ================= */
const ICE_TINT = { blue: [.07, .14, .22], clear: [.1, .13, .15], teal: [.05, .17, .18] };
def('bclear', { name: 'Clear ice', g: 8, look: { depth: .04, puddle: 0, tile: 1 },
  p: [['bubbles', 'Air bubbles', 0, 1, .01, .45], ['planes', 'Internal fractures', 0, 1, .01, .4], ['frost', 'Frost patches', 0, 1, .01, .2], ['melt', 'Melt ripples', 0, 1, .01, .4]],
  sel: [['tint', 'Ice', [['blue', 'Blue'], ['clear', 'Clear'], ['teal', 'Glacier teal']]]] },
  (P, s) => {
    const C = cells(34, s + 1, 1), C2 = cells(70, s + 2, 1), c = ICE_TINT[P.tint];
    return (u, v, o) => {
      const big = fbm(u, v, 3, 4, s + 3), rip = fbm(warpU(u, v, s, .15), warpV(u, v, s, .15), 9, 3, s + 4);
      col(o, c, .85 + .3 * big); let h = .6 + .12 * (big - .5) + .05 * P.melt * (rip - .5), ro = .04 + .06 * P.melt;
      vor(C, u, v); if (hash(VID, 1, s) < P.bubbles * .5) { const b = ss(.22, .08, V1) * (.4 + .6 * hash(VID, 2, s)); mixv(o, .75, .82, .88, b * .8); }
      vor(C2, u, v); if (hash(VID, 1, s + 1) < P.bubbles * .6) mixv(o, .7, .78, .85, ss(.25, .1, V1) * .6);
      const pl = P.planes * ss(.93, .99, ridged(warpU(u, v, s + 5, .2), warpV(u, v, s + 5, .2), 3, 4, s + 6)) * ss(.35, .6, fbm(u, v, 4, 3, s + 7)); mixv(o, .82, .88, .94, Math.min(1, pl * 1.3));
      const fr = P.frost * ss(.55, .75, fbm(u, v, 5, 5, s + 8) + .15 * nz(u, v, 128, s + 9)); mixv(o, .88, .92, .96, fr); h += .03 * fr; ro = mix(ro, .7, fr);
      o.h = h; o.ro = ro;
    };
  });
def('bglacier', { name: 'Glacier blue ice', g: 8, look: { depth: .05, puddle: 0, tile: 1 },
  p: [['layers', 'Compressed layers', 4, 18, 1, 9], ['milk', 'Milky bubble layers', 0, 1, .01, .5], ['debris', 'Rock debris bands', 0, 1, .01, .3], ['cracks', 'Crevasse cracks', 0, 1, .01, .3]] },
  (P, s) => {
    const n = P.layers | 0;
    return (u, v, o) => {
      const lp = v * n + .3 * n * (fbm(u, v, 2, 4, s) - .5) + .2 * (fbm(u, v, 9, 3, s + 1) - .5), k = Math.floor(lp), fl = lp - k, ka = ((k % n) + n) % n, hd = hash(ka, 1, s), big = fbm(u, v, 6, 4, s + 2);
      const milk = ss(.35, .85, hd * P.milk * 1.7 + .3 * (big - .5));
      rgb(o, mix(.06, .72, milk), mix(.2, .82, milk), mix(.34, .9, milk));
      let h = .55 + .1 * (hd - .5) + .08 * (big - .5) - .05 * ss(.08, 0, Math.min(fl, 1 - fl)), ro = mix(.06, .45, milk);
      if (hash(ka, 3, s) < P.debris * .45) { const d = ss(.1, .02, Math.abs(fl - .5) - .35) * ss(.4, .6, fbm(u, v, 12, 3, s + 3)); mixv(o, .16, .14, .13, d * .85); ro = mix(ro, .9, d); }
      const ck = hairline(u, v, s, P.cracks); mixv(o, .85, .9, .95, ck * .8); h -= .15 * ck;
      o.h = h; o.ro = ro;
    };
  });
def('bfrost', { name: 'Frosted lake ice', g: 8, look: { depth: .04, puddle: 0, tile: 1 },
  p: [['rime', 'Rime', 0, 1, .01, .55], ['windows', 'Clear windows', 0, 1, .01, .4], ['feathers', 'Frost feathers', 0, 1, .01, .5], ['cracks', 'Pressure cracks', 0, 1, .01, .35]] },
  (P, s) => (u, v, o) => {
    const t = .45 - .3 * P.rime + .25 * P.windows, m0 = ss(t, t + .14, fbm(u, v, 4, 5, s + 1)), fe = P.feathers * ss(.9, .985, ridged(warpU(u, v, s, .1), warpV(u, v, s, .1), 6, 4, s + 2)), m = Math.min(1, m0 + fe * .8);
    rgb(o, mix(.08, .9, m), mix(.15, .93, m), mix(.22, .97, m)); const ck = hairline(u, v, s, P.cracks, 2); mixv(o, .9, .94, .98, ck);
    o.h = .5 + .06 * m + .03 * nz(u, v, 128, s + 3) * m - .08 * ck; o.ro = mix(.05, .75, Math.max(m, ck));
  });

/* ================= Lava. Molten parts are bright orange to yellow; the app turns those into the emissive layer. ================= */
const HEAT = { orange: [[1, .45, .06], [1, .78, .3]], yellow: [[1, .68, .18], [1, .95, .7]], red: [[.85, .18, .04], [1, .45, .1]] };
def('bmagma', { name: 'Magma crust', g: 13, look: { depth: .07, puddle: 0, tile: 1 },
  p: [['plates', 'Crust plates', 4, 14, 1, 7], ['glow', 'Molten cracks', 0, 1, .01, .55], ['ash', 'Ash', 0, 1, .01, .3]],
  sel: [['heat', 'Heat', [['orange', 'Orange'], ['yellow', 'White hot'], ['red', 'Deep red']]]] },
  (P, s) => {
    const C = cells(P.plates | 0, s, .9), [hot, core] = HEAT[P.heat], w = .01 + .035 * P.glow;
    return (u, v, o) => {
      const wu = warpU(u, v, s, .08), wv = warpV(u, v, s, .08); vor(C, wu, wv); const n = C.n, e = (V2 - V1) * .5 + .035 * (fbm(u, v, 18, 3, s + 1) - .5);
      const crust = ss(w * .4, w, e), tilt = (wu * n - VCX) * (hash(VID, 2, s) - .5) + (wv * n - VCY) * (hash(VID, 3, s) - .5), t = .09 * (.8 + .5 * fbm(u, v, 24, 3, s + 2));
      rgb(o, t * 1.1, t, t * .95); mixv(o, .3, .08, .04, ss(w * 2.6, w, e) * .7 * P.glow);
      mixv(o, .42, .4, .38, P.ash * ss(.55, .75, fbm(u, v, 7, 4, s + 3)) * crust * .8);
      o.h = .3 + .42 * crust + .14 * tilt * crust + .06 * (fbm(u, v, 10, 3, s + 4) - .5) * crust; o.ro = .85;
      const g = (1 - crust) * (P.glow > 0 ? 1 : 0); if (g > 0) { const k = ss(w * .6, 0, e); mixv(o, mix(hot[0], core[0], k), mix(hot[1], core[1], k), mix(hot[2], core[2], k), g); o.ro = mix(o.ro, .35, g); }
    };
  });
def('bveins', { name: 'Magma veins', g: 13, look: { depth: .06, puddle: 0, tile: 1 },
  p: [['veins', 'Veins', 0, 1, .01, .5], ['width', 'Vein width', 0, 1, .01, .4], ['glow', 'Molten', 0, 1, .01, .8]],
  sel: [['rock', 'Rock', [['basalt', 'Basalt'], ['obsidian', 'Obsidian']]]] },
  (P, s) => {
    const ob = P.rock === 'obsidian', thr = 1 - (.012 + .045 * P.width);
    return (u, v, o) => {
      const big = fbm(warpU(u, v, s, .1), warpV(u, v, s, .1), 3, 5, s + 3), mid = fbm(u, v, 14, 4, s + 4);
      if (ob) grey(o, .035 + .02 * big); else rgb(o, .13 * (.75 + .5 * big), .12 * (.75 + .5 * big), .12 * (.75 + .5 * big));
      let h = .55 + .2 * (big - .5) + .06 * (mid - .5), ro = ob ? .12 : .85;
      const gate = ss(.62 - .5 * P.veins, .72 - .5 * P.veins, fbm(u, v, 3, 3, s + 8));
      const r1 = ridged(warpU(u, v, s + 1, .25), warpV(u, v, s + 1, .25), 3, 5, s + 6), r2 = ridged(warpV(u, v, s + 2, .2), warpU(u, v, s + 2, .2), 6, 4, s + 7);
      const vm = gate * Math.max(ss(thr, 1 - (1 - thr) * .25, r1), .7 * ss(thr + .005, 1, r2));
      if (vm > 0) { const k = ss(.35, 1, vm); mixv(o, .25, .08, .05, vm * (1 - P.glow)); mixv(o, mix(.95, 1, k), mix(.35, .78, k), mix(.03, .28, k), vm * P.glow); h -= .12 * vm; ro = mix(ro, .5, vm); }
      o.h = h; o.ro = ro;
    };
  });


/* ================= Crystals and minerals. Same convention as ice: dark, saturated = clear and refracting;
   pale = milky, frosted or included (opaque). Pyrite and bismuth are rendered as metal. ================= */
const lumOf = (o) => .3 * o.r + .55 * o.g + .15 * o.b;
const QZ = { clear: [.11, .12, .13], smoky: [.09, .07, .05], rose: [.22, .1, .13], citrine: [.24, .14, .03] };
def('bquartz', { name: 'Quartz', g: 13, look: { depth: .03, puddle: 0, tile: 1 },
  p: [['milky', 'Milky zones', 0, 1, .01, .35], ['lines', 'Growth lines', 0, 1, .01, .5], ['rutile', 'Rutile needles', 0, 1, .01, .2], ['frost', 'Frosted faces', 0, 1, .01, .15]],
  sel: [['tone', 'Quartz', [['clear', 'Rock crystal'], ['smoky', 'Smoky'], ['rose', 'Rose'], ['citrine', 'Citrine']]]] },
  (P, s) => (u, v, o) => {
    const big = fbm(u, v, 3, 4, s + 1); col(o, QZ[P.tone], .85 + .3 * big);
    const ln = P.lines * ss(.55, .9, .5 + .5 * Math.sin(2 * Math.PI * (v * 26 + 2 * fbm(u, v, 3, 3, s + 2)))) * ss(.4, .6, fbm(u, v, 5, 3, s + 3)); lift(o, .07 * ln);
    const mk = P.milky * ss(.55, .75, fbm(warpU(u, v, s, .2), warpV(u, v, s, .2), 3, 4, s + 4)); mixv(o, .82, .83, .84, mk * .9);
    const ru = P.rutile * ss(.975, .995, ridged(u * .3 + v, v * 1.7 - u * .2, 7, 2, s + 5)); mixv(o, .78, .6, .25, ru);
    const fr = P.frost * ss(.5, .7, fbm(u, v, 6, 4, s + 6)); mixv(o, .8, .82, .84, fr * .7);
    o.h = .6 + .03 * (big - .5) - .015 * ln + .02 * fr; o.ro = .03 + .5 * fr + .2 * mk;
  });
const AM = { deep: [[.14, .04, .2], [.3, .18, .36]], lavender: [[.2, .12, .26], [.42, .34, .48]], chevron: [[.12, .03, .18], [.78, .74, .8]] };
def('bamethyst', { name: 'Amethyst', g: 13, look: { depth: .03, puddle: 0, tile: 1 },
  p: [['zoning', 'Colour zoning', 0, 1, .01, .5], ['white', 'White roots', 0, 1, .01, .35], ['cracks', 'Internal cracks', 0, 1, .01, .2]],
  sel: [['tone', 'Amethyst', [['deep', 'Deep purple'], ['lavender', 'Lavender'], ['chevron', 'Chevron banded']]]] },
  (P, s) => { const [dk, lt] = AM[P.tone];
    return (u, v, o) => {
      const big = fbm(u, v, 3, 4, s + 1), band = .5 + .5 * Math.sin(2 * Math.PI * (v * (P.tone === 'chevron' ? 9 : 4) + 1.2 * Math.abs(u * 2 % 1 - .5) + fbm(u, v, 2, 3, s + 2)));
      const z = P.zoning * ss(.45, .85, band) * (P.tone === 'chevron' ? 1 : .6); rgb(o, mix(dk[0], lt[0], z), mix(dk[1], lt[1], z), mix(dk[2], lt[2], z)); shade(o, .85 + .3 * big);
      const wr = P.white * ss(.62, .82, fbm(u, v, 4, 4, s + 3)); mixv(o, .82, .8, .84, wr * .85);
      const ck = hairline(u, v, s, P.cracks); mixv(o, .8, .76, .86, ck * .8);
      o.h = .6 + .03 * (big - .5); o.ro = .03 + .3 * wr + .3 * ck;
    }; });
const BER = { emerald: [.02, .15, .07], aqua: [.06, .16, .21], morganite: [.22, .12, .13], heliodor: [.22, .18, .03] };
def('bberyl', { name: 'Beryl (emerald, aquamarine)', g: 13, look: { depth: .03, puddle: 0, tile: 1 },
  p: [['jardin', 'Inclusions', 0, 1, .01, .4], ['striae', 'Lengthwise striations', 0, 1, .01, .5], ['frost', 'Matte faces', 0, 1, .01, .1]],
  sel: [['tone', 'Beryl', [['emerald', 'Emerald'], ['aqua', 'Aquamarine'], ['morganite', 'Morganite'], ['heliodor', 'Heliodor']]]] },
  (P, s) => (u, v, o) => {
    const big = fbm(u, v, 3, 4, s + 1); col(o, BER[P.tone], .8 + .4 * big);
    const st = P.striae * ss(.6, .95, vn(u * 40, v * 2, 40, 2, s + 2)); lift(o, .04 * st);
    const ja = P.jardin * ss(.6, .78, fbm(warpU(u, v, s, .3), warpV(u, v, s, .3), 6, 4, s + 3)); mixv(o, .3, .36, .3, ja * .7);
    const fr = P.frost * ss(.5, .7, fbm(u, v, 5, 3, s + 4)); mixv(o, .72, .76, .74, fr);
    o.h = .6 + .025 * (big - .5) + .02 * (st - .5); o.ro = .03 + .2 * ja + .5 * fr;
  });
const FLU = { rainbow: [[.14, .05, .2], [.04, .16, .1], [.05, .1, .2], [.2, .17, .06]], green: [[.04, .16, .1], [.08, .2, .12], [.03, .1, .07]], blue: [[.05, .1, .22], [.08, .14, .26], [.03, .07, .15]] };
def('bfluorite', { name: 'Fluorite', g: 13, look: { depth: .03, puddle: 0, tile: 1 },
  p: [['bands', 'Colour bands', 2, 14, 1, 6], ['phantom', 'Phantom layers', 0, 1, .01, .4], ['cleave', 'Cleavage cracks', 0, 1, .01, .25]],
  sel: [['tone', 'Fluorite', [['rainbow', 'Rainbow'], ['green', 'Green'], ['blue', 'Blue']]]] },
  (P, s) => { const pal = FLU[P.tone], n = P.bands | 0;
    return (u, v, o) => {
      const lp = v * n + .6 * (fbm(u, v, 2, 4, s) - .5), k = Math.floor(lp), fl = lp - k, ka = ((k % n) + n) % n, t = ss(.8, 1, fl), a = pick(pal, hash(ka, 1, s)), b = pick(pal, hash((ka + 1) % n, 1, s));
      rgb(o, mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)); shade(o, .85 + .3 * fbm(u, v, 4, 3, s + 1));
      const ph = P.phantom * ss(.04, 0, Math.min(fl, 1 - fl)) * ss(.4, .6, fbm(u, v, 5, 3, s + 2)); mixv(o, .7, .72, .76, ph * .6);
      const ck = P.cleave * ss(.97, .995, Math.max(ridged(u + v, u - v, 4, 2, s + 3), ridged(u - v, u + v, 4, 2, s + 4))); mixv(o, .82, .84, .86, ck * .8);
      o.h = .6 - .02 * ph; o.ro = .04 + .3 * ck;
    }; });
def('bselenite', { name: 'Selenite', g: 13, look: { depth: .04, puddle: 0, tile: 1 },
  p: [['fibres', 'Satin fibres', 0, 1, .01, .6], ['clear', 'Clear bands', 0, 1, .01, .5], ['dust', 'Desert dust', 0, 1, .01, .15]] },
  (P, s) => (u, v, o) => {
    const fb = vn(u * 120, v * 3 + .3 * fbm(u, v, 3, 3, s), 120, 3, s + 1), cb = P.clear * ss(.45, .7, fbm(u, v, 3, 4, s + 2));
    const w = mix(.72, .22, cb) + .12 * P.fibres * (fb - .5); rgb(o, w * .98, w * .97, w * .93);
    mixv(o, .62, .52, .38, P.dust * ss(.6, .8, fbm(u, v, 7, 4, s + 3)) * .7);
    o.h = .6 + .03 * P.fibres * (fb - .5); o.ro = mix(.25, .05, cb);
  });
const GEM = { ruby: [.22, .01, .04], sapphire: [.02, .05, .22], emerald: [.01, .15, .06], amethyst: [.13, .03, .19], diamond: [.1, .105, .11], aquamarine: [.05, .15, .19], citrine: [.25, .15, .02], pink: [.25, .05, .13], garnet: [.13, .02, .03], topaz: [.25, .14, .04], peridot: [.1, .2, .02], tanzanite: [.08, .05, .22] };
def('bgem', { name: 'Gemstone', g: 13, look: { depth: .02, puddle: 0, tile: 1 },
  p: [['silk', 'Silk', 0, 1, .01, .25], ['inclusions', 'Inclusions', 0, 1, .01, .2], ['zoning', 'Colour zoning', 0, 1, .01, .3]],
  sel: [['tone', 'Gem', [['ruby', 'Ruby'], ['sapphire', 'Sapphire'], ['emerald', 'Emerald'], ['amethyst', 'Amethyst'], ['diamond', 'Diamond'], ['aquamarine', 'Aquamarine'], ['citrine', 'Citrine'], ['pink', 'Pink sapphire'], ['garnet', 'Garnet'], ['topaz', 'Topaz'], ['peridot', 'Peridot'], ['tanzanite', 'Tanzanite']]]] },
  (P, s) => (u, v, o) => {
    const big = fbm(u, v, 3, 4, s + 1); col(o, GEM[P.tone], 1 + P.zoning * .8 * (big - .5));
    const sk = P.silk * ss(.9, .99, vn(u * 60 + v * 30, v * 60 - u * 30, 60, 60, s + 2)) * .5; lift(o, .12 * sk);
    const inc = P.inclusions * ss(.7, .85, fbm(u, v, 9, 3, s + 3)); mixv(o, .08, .07, .07, inc * .6);
    o.h = .6 + .02 * (big - .5); o.ro = .02 + .15 * sk;
  });
def('bpyrite', { name: 'Pyrite', g: 13, look: { depth: .03, puddle: 0, tile: 1 },
  p: [['striae', 'Striations', 0, 1, .01, .35], ['tarnish', 'Tarnish', 0, 1, .01, .25], ['polish', 'Polish', 0, 1, .01, .6]] },
  (P, s) => (u, v, o) => {
    const st = .5 + .5 * Math.sin(2 * Math.PI * (u * 18 + .5 * fbm(u, v, 3, 3, s))), big = fbm(u, v, 4, 4, s + 1);
    rgb(o, .78 * (.92 + .16 * big), .66 * (.92 + .16 * big), .34 * (.9 + .16 * big));
    const tr = P.tarnish * ss(.55, .78, fbm(u, v, 6, 4, s + 2)); mixv(o, .45, .32, .3, tr * .8);
    o.h = .6 + .005 * P.striae * (st - .5); o.ro = mix(.45, .14, P.polish) + .05 * P.striae * st + .3 * tr;
  });
function hue(h) { const f = (n) => { const k = (n + h * 6) % 6; return .5 + .5 * Math.max(-1, Math.min(1, Math.min(k - 1, 4 - k) * 1.2)); }; return [f(5), f(3), f(1)]; }
def('bbismuth', { name: 'Bismuth', g: 13, look: { depth: .05, puddle: 0, tile: 1 },
  p: [['steps', 'Hopper steps', 3, 14, 1, 5], ['iris', 'Rainbow oxide', 0, 1, .01, .85], ['grey', 'Bare metal', 0, 1, .01, .15]] },
  (P, s) => { const C = cells(3, s + 1, .8);
    return (u, v, o) => {
      vor(C, u, v); const n = C.n, dx = Math.abs(u * n - VCX), dy = Math.abs(v * n - VCY), sq = Math.max(dx, dy), k = P.steps, st = Math.floor(sq * k * 2) / (k * 2);
      const th = .55 * fbm(u, v, 2, 3, s + 2) + .3 * st + .15 * hash(VID, 2, s), c = hue((th + .8) % 1);
      const ir = .5 * P.iris, sh = .75 + .25 * (1 - st * 1.6); rgb(o, mix(.74, c[0] * .85 + .1, ir) * sh, mix(.72, c[1] * .7 + .12, ir) * sh, mix(.74, c[2] * .85 + .1, ir) * sh); const gr = P.grey * ss(.6, .75, fbm(u, v, 5, 3, s + 3)); mixv(o, .7, .71, .73, gr);
      o.h = .4 + .5 * (1 - st * 1.6) + .03 * ss(0, .02, (sq * k * 2) % 1) ; o.ro = .18 + .1 * gr;
    }; });

/* long crystals */
const TOUR = { black: [[.05, .05, .055], [.05, .05, .055]], watermelon: [[.25, .06, .12], [.04, .16, .06]], green: [[.03, .15, .07], [.05, .2, .1]], pink: [[.26, .07, .14], [.3, .12, .18]], blue: [[.03, .07, .2], [.05, .12, .24]] };
def('btourm', { name: 'Tourmaline', g: 13, look: { depth: .03, puddle: 0, tile: 1 },
  p: [['striae', 'Lengthwise striations', 0, 1, .01, .7], ['zones', 'Colour zones', 0, 1, .01, .6], ['cracks', 'Cross cracks', 0, 1, .01, .3]],
  sel: [['tone', 'Tourmaline', [['watermelon', 'Watermelon'], ['black', 'Black (schorl)'], ['green', 'Green'], ['pink', 'Pink'], ['blue', 'Indicolite']]]] },
  (P, s) => { const [a, b] = TOUR[P.tone];
    return (u, v, o) => {
      const z = P.zones * ss(.35, .65, .5 + .5 * Math.sin(2 * Math.PI * (v * 3 + .4 * fbm(u, v, 2, 3, s)))); rgb(o, mix(a[0], b[0], z), mix(a[1], b[1], z), mix(a[2], b[2], z));
      const st = vn(u * 70, v * 2, 70, 2, s + 1); shade(o, .85 + .3 * P.striae * st); const ck = P.cracks * ss(.96, .99, vn(u * 3, v * 40, 3, 40, s + 2)); mixv(o, .7, .7, .72, ck * .7);
      o.h = .6 + .03 * P.striae * (st - .5) - .03 * ck; o.ro = .05 + .2 * ck;
    }; });
def('bstib', { name: 'Stibnite', g: 13, look: { depth: .03, puddle: 0, tile: 1 },
  p: [['striae', 'Lengthwise striations', 0, 1, .01, .7], ['tarnish', 'Blue tarnish', 0, 1, .01, .3]] },
  (P, s) => (u, v, o) => {
    const st = vn(u * 90, v * 2, 90, 2, s + 1), big = fbm(u, v, 3, 3, s); grey(o, .48 * (.85 + .25 * big) * (.9 + .2 * P.striae * st));
    const tr = P.tarnish * ss(.55, .75, fbm(u, v, 5, 4, s + 2)); mixv(o, .3, .34, .48, tr * .7);
    o.h = .6 + .02 * P.striae * (st - .5); o.ro = .2 + .1 * P.striae * st + .1 * tr;
  });

/* ================= Common rocks: shale, gneiss, schist, conglomerate, breccia, pumice, tuff, diorite, quartzite, serpentinite ================= */
const SHA = { grey: [[.36, .36, .36], [.28, .28, .29]], black: [[.12, .12, .13], [.18, .18, .19]], red: [[.45, .22, .17], [.36, .18, .15]], green: [[.3, .34, .29], [.24, .28, .24]] };
def('bshale', { name: 'Shale', g: 13, look: { depth: .07, puddle: 0, tile: 1 },
  p: [['layers', 'Layers per tile', 10, 60, 1, 30], ['flakes', 'Flaking', 0, 1, .01, .55], ['stain', 'Iron staining', 0, 1, .01, .25]],
  sel: [['tone', 'Shale', [['grey', 'Grey'], ['black', 'Black'], ['red', 'Red'], ['green', 'Green']]]] },
  (P, s) => { const n = P.layers | 0, [a, b] = SHA[P.tone];
    return (u, v, o) => {
      const lp = v * n + 2 * (fbm(u, v, 2, 3, s) - .5), k = Math.floor(lp), fl = lp - k, ka = ((k % n) + n) % n, hd = hash(ka, 1, s), big = fbm(u, v, 4, 4, s + 1);
      const c = hd > .5 ? a : b; rgb(o, c[0] * (.85 + .3 * big), c[1] * (.85 + .3 * big), c[2] * (.85 + .3 * big));
      const fk = P.flakes * ss(.5, .7, fbm(u * 1.3 + k * .37, v, 6, 3, s + 2)); o.h = .5 + .25 * (hd - .5) * P.flakes + .1 * (big - .5) - .08 * ss(.12, 0, fl) + .05 * fk;
      shade(o, 1 - .35 * ss(.12, 0, fl)); mixv(o, .5, .28, .12, P.stain * ss(.6, .85, fbm(u, v, 5, 3, s + 3)) * .6); o.ro = .85;
    }; });
const GNE = { grey: [[.7, .69, .66], [.26, .25, .25]], pink: [[.76, .6, .53], [.27, .25, .24]], augen: [[.78, .74, .69], [.28, .27, .26]] };
def('bgneiss', { name: 'Gneiss', g: 13, look: { depth: .05, puddle: 0, tile: 1 },
  p: [['bands', 'Bands per tile', 4, 20, 1, 9], ['fold', 'Folding', 0, 1, .01, .55], ['grain', 'Grain', 0, 1, .01, .5]],
  sel: [['tone', 'Gneiss', [['grey', 'Grey banded'], ['pink', 'Pink banded'], ['augen', 'Augen (eyes)']]]] },
  (P, s) => { const [lt, dk] = GNE[P.tone], C = cells(40, s + 4, 1), E = cells(7, s + 5, .9);
    return (u, v, o) => {
      const f = P.fold * (.8 * fbm(u, v, 2, 3, s) + .25 * Math.sin(u * 2 * Math.PI * 2 + 3 * fbm(u, v, 3, 3, s + 1))), bd = .5 + .5 * Math.sin(2 * Math.PI * (v * P.bands + f * P.bands * .5));
      let m = ss(.15, .55, bd + .3 * (fbm(u, v, 12, 3, s + 2) - .5));   // light bands dominate, dark ones thinner
      if (P.tone === 'augen') { vor(E, u, v * 2.2); if (hash(VID, 1, s) < .6) m = Math.max(m, ss(.42, .25, V1)); }
      rgb(o, mix(dk[0], lt[0], m), mix(dk[1], lt[1], m), mix(dk[2], lt[2], m));
      vor(C, u, v); const gr = hash(VID, 2, s); shade(o, 1 + P.grain * .35 * (gr - .5)); if (m < .5 && gr > .85) lift(o, .08 * P.grain);
      o.h = .5 + .06 * (m - .5) + .08 * (fbm(u, v, 5, 3, s + 3) - .5); o.ro = .7 - .25 * (1 - m) * (gr > .85 ? 1 : 0);
    }; });
const SCH = { silver: [[.55, .55, .53], [.68, .68, .66]], green: [[.32, .4, .33], [.42, .5, .42]], dark: [[.22, .22, .23], [.34, .33, .33]] };
def('bschist', { name: 'Schist', g: 13, look: { depth: .07, puddle: 0, tile: 1 },
  p: [['wave', 'Wavy foliation', 0, 1, .01, .6], ['mica', 'Mica sparkle', 0, 1, .01, .6], ['garnet', 'Garnets', 0, 1, .01, .35]],
  sel: [['tone', 'Schist', [['silver', 'Silver mica'], ['green', 'Greenschist'], ['dark', 'Dark']]]] },
  (P, s) => { const [a, b] = SCH[P.tone], G = cells(16, s + 3, 1), C = cells(90, s + 4, 1);
    return (u, v, o) => {
      const w = .5 + .5 * Math.sin(2 * Math.PI * (v * 14 + P.wave * 1.5 * fbm(u, v, 3, 3, s) + .15 * Math.sin(u * 2 * Math.PI * 5))), big = fbm(u, v, 4, 3, s + 1);
      rgb(o, mix(a[0], b[0], w) * (.85 + .3 * big), mix(a[1], b[1], w) * (.85 + .3 * big), mix(a[2], b[2], w) * (.85 + .3 * big));
      vor(C, u, v); const sp = P.mica * (hash(VID, 1, s) > .7 ? 1 : 0) * ss(.5, .2, V1); lift(o, .1 * sp);
      let h = .5 + .06 * (w - .5) + .1 * (big - .5), ro = .65 - .5 * sp;
      vor(G, u, v); if (hash(VID, 1, s + 2) < P.garnet * .4) { const gm = ss(.3, .18, V1); mixv(o, .32, .06, .06, gm); h += .1 * gm; ro = mix(ro, .3, gm); }
      o.h = h; o.ro = ro;
    }; });
const CLA = [[.62, .6, .56], [.35, .33, .32], [.55, .42, .32], [.75, .72, .66], [.25, .25, .27], [.5, .46, .38], [.6, .5, .45]];
function clasts(P, s, angular) {
  const A = cells(5, s + 1, .9), B = cells(11, s + 2, .9), Cc = cells(23, s + 3, .9), mat = angular ? [.42, .22, .16] : [.58, .52, .42];
  return (u, v, o) => {
    const big = fbm(u, v, 6, 4, s + 4); rgb(o, mat[0] * (.8 + .4 * big), mat[1] * (.8 + .4 * big), mat[2] * (.8 + .4 * big)); shade(o, .9 + .2 * nz(u, v, 256, s + 5));
    let h = .38 + .05 * (big - .5);
    for (const [C, fill, sc] of [[A, .55 * P.clasts, 1], [B, .6 * P.clasts, .7], [Cc, .55 * P.clasts, .45]]) {
      vor(C, warpU(u, v, s, angular ? .01 : .05), warpV(u, v, s, angular ? .01 : .05)); if (hash(VID, 1, s + sc * 10) > fill) continue;
      const e = (V2 - V1) * .5, r = angular ? ss(.02, .07, e) : Math.sqrt(ss(.0, .16, e) * ss(.42, .1, V1));
      if (r <= 0) continue; const c = CLA[Math.floor(hash(VID, 2, s + sc * 10) * CLA.length)], t = .85 + .3 * hash(VID, 3, s);
      const dome = angular ? .16 + .05 * ((u * 7 + v * 5) % 1 - .5) * hash(VID, 4, s) : .2 * r; if (.38 + dome * sc > h) { h = .38 + dome * sc + .03 * hash(VID, 5, s); mixv(o, c[0] * t, c[1] * t, c[2] * t, Math.min(1, r * 1.5)); }
    }
    o.h = h; o.ro = .85;
  };
}
def('bconglom', { name: 'Conglomerate', g: 13, look: { depth: .08, puddle: 0, tile: 1 }, p: [['clasts', 'Pebbles', 0, 1, .01, .75]] }, (P, s) => clasts(P, s, false));
def('bbreccia', { name: 'Breccia', g: 13, look: { depth: .06, puddle: 0, tile: 1 }, p: [['clasts', 'Fragments', 0, 1, .01, .8]] }, (P, s) => clasts(P, s, true));
def('bpumice', { name: 'Pumice', g: 13, look: { depth: .08, puddle: 0, tile: 1 },
  p: [['froth', 'Bubbles', 0, 1, .01, .75], ['stretch', 'Stretched bubbles', 0, 1, .01, .5]],
  sel: [['tone', 'Pumice', [['white', 'White'], ['grey', 'Grey'], ['tan', 'Tan']]]] },
  (P, s) => { const k = 1 + 3 * P.stretch, C = cells(48, s + 1, 1), C2 = cells(110, s + 2, 1), c = { white: [.85, .84, .8], grey: [.62, .62, .6], tan: [.78, .7, .58] }[P.tone];
    return (u, v, o) => {
      const big = fbm(u, v, 3, 4, s + 3); col(o, c, .9 + .2 * big); let h = .6 + .12 * (big - .5);
      vor(C, u, v * k); if (hash(VID, 1, s) < P.froth) { const p = ss(.46, .18, V1); h -= .3 * p; shade(o, 1 - .45 * p); }
      vor(C2, u, v * k); if (hash(VID, 1, s + 1) < P.froth) { const p = ss(.44, .2, V1); h -= .15 * p; shade(o, 1 - .3 * p); }
      o.h = h; o.ro = .95;
    }; });
def('btuff', { name: 'Volcanic tuff', g: 13, look: { depth: .07, puddle: 0, tile: 1 },
  p: [['lapilli', 'Rock fragments', 0, 1, .01, .25], ['pumice', 'Pumice bits', 0, 1, .01, .4], ['erosion', 'Erosion', 0, 1, .01, .5]],
  sel: [['tone', 'Tuff', [['tan', 'Tan'], ['pink', 'Pink'], ['grey', 'Grey']]]] },
  (P, s) => { const c = { tan: [.72, .62, .48], pink: [.74, .55, .5], grey: [.6, .58, .55] }[P.tone], L = cells(26, s + 1, .95), Pm = cells(18, s + 2, .95);
    return (u, v, o) => {
      const big = fbm(warpU(u, v, s, .1), warpV(u, v, s, .1), 3, 5, s + 3), er = P.erosion * fbm(u, v, 7, 4, s + 4);
      col(o, c, .88 + .25 * big); shade(o, .94 + .12 * nz(u, v, 256, s + 5)); let h = .55 + .18 * (big - .5) - .2 * er * ss(.4, .7, er);
      vor(L, u, v); if (hash(VID, 1, s) < P.lapilli * .5) { const m = ss(.06, .14, (V2 - V1) * .5) * ss(.4, .25, V1); mixv(o, .38, .35, .33, m * .8); h += .05 * m; }
      vor(Pm, u, v); if (hash(VID, 1, s + 1) < P.pumice * .4) { const m = ss(.35, .2, V1); mixv(o, .9, .88, .82, m * .8); h -= .04 * m; }
      o.h = h; o.ro = .95;
    }; });
def('bdiorite', { name: 'Diorite and gabbro', g: 13, look: { depth: .05, puddle: 0, tile: 1 },
  p: [['grain', 'Crystals across', 20, 90, 1, 45], ['dark', 'Dark crystals', 0, 1, .01, .5], ['polish', 'Polish', 0, 1, .01, .15]],
  sel: [['tone', 'Rock', [['diorite', 'Diorite (salt and pepper)'], ['gabbro', 'Gabbro (dark)']]]] },
  (P, s) => { const C = cells(P.grain | 0, s + 1, 1), C2 = cells(Math.round(P.grain * 1.8), s + 2, 1), gab = P.tone === 'gabbro';
    return (u, v, o) => {
      vor(C, u, v); const d = hash(VID, 1, s) < (gab ? .55 + .4 * P.dark : .25 + .5 * P.dark), e = ss(.02, .1, (V2 - V1) * .5), t = .85 + .3 * hash(VID, 2, s);
      if (d) rgb(o, .08 * t, .085 * t, .08 * t); else if (gab) rgb(o, .42 * t, .44 * t, .4 * t); else rgb(o, .82 * t, .81 * t, .78 * t);
      vor(C2, u, v); if (hash(VID, 1, s + 3) < .2) shade(o, .8);
      o.h = .55 + .1 * (fbm(u, v, 4, 4, s + 4) - .5) + .015 * e; o.ro = mix(.75, .2, P.polish) - (d ? .1 : 0);
    }; });
def('bquartzite', { name: 'Quartzite', g: 13, look: { depth: .04, puddle: 0, tile: 1 },
  p: [['sugar', 'Sugary grains', 0, 1, .01, .6], ['veins', 'Veins', 0, 1, .01, .3], ['sparkle', 'Sparkle', 0, 1, .01, .4]],
  sel: [['tone', 'Quartzite', [['white', 'White'], ['pink', 'Pink'], ['aventurine', 'Green aventurine'], ['gold', 'Golden']]]] },
  (P, s) => { const c = { white: [.86, .85, .82], pink: [.84, .66, .62], aventurine: [.42, .62, .48], gold: [.82, .7, .48] }[P.tone], C = cells(120, s + 1, 1);
    return (u, v, o) => {
      const big = fbm(u, v, 3, 4, s + 2); col(o, c, .88 + .22 * big);
      vor(C, u, v); const g = hash(VID, 1, s), e = ss(.0, .08, (V2 - V1) * .5); shade(o, 1 + P.sugar * .18 * (g - .5) - .08 * P.sugar * (1 - e)); const sp = P.sparkle * (g > .93 ? 1 : 0); lift(o, .12 * sp);
      const vn2 = P.veins * ss(.965, .99, ridged(warpU(u, v, s, .2), warpV(u, v, s, .2), 3, 4, s + 3)); mixv(o, .95, .95, .93, vn2);
      o.h = .6 + .05 * (big - .5) + .01 * P.sugar * e; o.ro = .45 - .3 * sp;
    }; });
def('bserp', { name: 'Serpentinite', g: 13, look: { depth: .04, puddle: 0, tile: 1 },
  p: [['mottle', 'Mottling', 0, 1, .01, .6], ['veins', 'Veins', 0, 1, .01, .5], ['polish', 'Polish', 0, 1, .01, .5]],
  sel: [['tone', 'Serpentinite', [['green', 'Green'], ['dark', 'Dark green'], ['yellow', 'Yellow-green']]]] },
  (P, s) => { const [a, b] = { green: [[.1, .2, .14], [.24, .33, .24]], dark: [[.05, .1, .07], [.13, .2, .15]], yellow: [[.3, .34, .2], [.44, .48, .3]] }[P.tone];
    return (u, v, o) => {
      const m = ss(.35, .7, fbm(warpU(u, v, s, .25), warpV(u, v, s, .25), 4, 5, s + 1) + P.mottle * .3 * (nz(u, v, 32, s + 2) - .5)); rgb(o, mix(a[0], b[0], m), mix(a[1], b[1], m), mix(a[2], b[2], m));
      const w = P.veins * ss(.95, .99, ridged(warpU(u, v, s + 3, .3), warpV(u, v, s + 3, .3), 3, 4, s + 4)), k = P.veins * .7 * ss(.97, .995, ridged(u, v, 5, 3, s + 5));
      mixv(o, .85, .88, .82, w); mixv(o, .04, .05, .04, k);
      o.h = .6 + .05 * (fbm(u, v, 3, 3, s + 6) - .5); o.ro = mix(.6, .12, P.polish);
    }; });

/* list the new materials with the library's rock biome so they get the same crevice shading */
BIOMES.find((b) => b[0] === 'Rock and mountain')[1].push('bshale', 'bgneiss', 'bschist', 'bconglom', 'bbreccia', 'bpumice', 'btuff', 'bdiorite', 'bquartzite', 'bserp', 'bgranite', 'bsand', 'bbasalt', 'blime', 'bslate', 'bmoss', 'briver', 'bgold', 'bobsid');
