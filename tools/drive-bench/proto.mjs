// Prototype du modèle d'arcade proposé, pour le banc seulement : node tools/drive-bench/banc.mjs --proto nerveux
// Ici `hold` est l'adhérence arrière GARDÉE (1 = tient). Dans le jeu, `Vehicle.hold` est la part PERDUE (0 = tient), pour valoir 0 par défaut.
// Les mêmes nombres sont dans `vehicles.json` (fiches) et `traffic.json`, `driving` (réglages) : les changer là-bas, pas ici.
// État en plus de `speed` : `slip` (m/s, glissement de l'essieu arrière vers la gauche), `spin` (rad/s), `hold` (adhérence arrière, 0 à 1).
export const PRESETS = {
  // yaw : temps de réponse de la direction (s). grip : adhérence. rear : part gardée au frein à main. turnIn : rotation en plus
  // au frein à main. align : redressement automatique (1/s). back : temps pour raccrocher (s). push : part de la glissade rendue en vitesse.
  souple: { bite: 0.35, turn: 2.2, drag: 3.5, yaw: 0.09, grip: 1.08, rear: 0.6, turnIn: 1.35, align: 5, maxSlip: 0.45, back: 0.18, push: 0.35 },
  nerveux: { bite: 0.45, turn: 3, drag: 2.5, yaw: 0.06, grip: 1.05, rear: 0.4, turnIn: 1.7, align: 3.5, maxSlip: 0.65, back: 0.28, push: 0.5 },
  arcade: { bite: 0.45, turn: 3.5, drag: 1.5, yaw: 0.05, grip: 1.03, rear: 0.3, turnIn: 2, align: 2.5, maxSlip: 0.75, back: 0.4, push: 0.8 },
};
// top, accel, brake, grip (m/s²), radius (m), offroad (part de vitesse gardée), rear (× adhérence arrière), mass (tonnes)
export const CARS = {
  voiture_a: [20.3, 7.6, 12, 15, 4.5, 0.8, 1, 1.3], voiture_b: [17.6, 6, 11, 13, 5.4, 0.8, 1.15, 2.2], voiture_c: [19.6, 8.2, 13, 16.5, 4, 0.8, 1, 1],
  voiture_luxe: [25.7, 10, 13, 15, 4.8, 0.76, 0.85, 1.5], taxi: [20.3, 7.6, 12, 15, 4.5, 0.8, 1, 1.3], camion: [13.5, 4, 8, 9.5, 8, 0.82, 1.3, 7],
  bus: [12.8, 3.5, 8, 9, 9.5, 0.8, 1.35, 10], voiture_police: [22.3, 9, 13, 15.5, 4.5, 0.8, 1, 1.5], fourgon_blinde: [14.2, 4.2, 9, 10, 6.5, 0.8, 1.3, 5],
  fourgon_intervention: [18.2, 6, 11, 12.5, 6, 0.82, 1.2, 3.5], voiture_sport: [28.4, 12, 14, 16, 4.8, 0.75, 0.8, 1.2], voiture_tout_terrain: [21.6, 8, 12, 13.5, 5, 0.95, 1.05, 2],
  ambulance: [23, 7, 11, 12.5, 5.8, 0.8, 1.15, 3], camion_pompiers: [20.3, 5, 9, 10, 7.2, 0.82, 1.3, 9], depanneuse: [17.6, 5, 10, 11, 6.5, 0.82, 1.25, 5],
};
const COAST = 0.12, IDLE = 0.15, REVERSE = 8, SHRINK = 0.9, SCRUB = 0.9;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export function makeProto(preset, { touch, shapeOf, discsAround, groundAt, weatherMult, crash }) {
  const P = PRESETS[preset], shapes = new Map();
  const shapeFor = (m) => { let s = shapes.get(m); if (!s) { const o = shapeOf(m); shapes.set(m, (s = { ...o, r: o.r * SHRINK, offsets: o.offsets.map((x) => x * SHRINK) })); } return s; };
  return (ctx, v) => {
    const [top0, accel, brakeA, grip0, radius, off, rearK] = CARS[v.model], { throttle, steer, brake: hand } = v.input, SUB = 2, dt = ctx.dt / SUB, shape = shapeFor(v.model);
    v.slip ??= 0; v.spin ??= 0; v.hold ??= 1;
    const road = groundAt(ctx.map, v.pos.x, v.pos.z) === 'route', wet = weatherMult(ctx.state, 'gripMult'), top = top0 * (road ? 1 : off);
    const grip = grip0 * P.grip * wet * (road ? 1 : 0.8);
    // Touche enfoncée : une part du braquage tout de suite, le reste en montant. Touche lâchée : retour rapide.
    if (steer * v.steer < 0) v.steer = 0;
    if (Math.abs(steer) > Math.abs(v.steer)) v.steer = Math.sign(steer) * Math.min(Math.abs(steer), Math.max(P.bite, Math.abs(v.steer) + P.turn * ctx.dt));
    else v.steer = Math.sign(v.steer) * Math.max(Math.abs(steer), Math.abs(v.steer) - 12 * ctx.dt);
    for (let n = 0; n < SUB; n++) {
      let u = v.speed;
      // Part de l'adhérence prise par le virage : à fond, le moteur ne fait plus qu'entretenir l'allure. Pied au plancher, la voiture tient sa voie.
      const bend = Math.abs(v.steer) * clamp((u * u) / (radius * grip), 0, 1);
      // 1. Moteur, élan, freins.
      if (throttle > 0 && !hand) u += (u < 0 ? brakeA : u < top ? accel * (1 - SCRUB * bend) * Math.min(1, (1 - u / top) * 4 + 0.1) : 0) * dt;
      else if (throttle < 0) u += (u > 0.3 ? -Math.min(brakeA * wet, u / dt) : u > -REVERSE ? -accel * 0.8 : 0) * dt;
      else if (Math.abs(u) > 0) u -= Math.sign(u) * Math.min(Math.abs(u), (COAST * Math.abs(u) + IDLE) * dt);
      if (hand) u -= Math.sign(u) * Math.min(Math.abs(u), P.drag * wet * dt);
      // Au-dessus de l'allure permise (herbe) : on y revient en douceur, jamais d'un coup.
      if (u > top) u = Math.max(top, u - 3.5 * dt);
      // 2. L'essieu arrière lâche d'un coup, et raccroche en `back` secondes.
      v.hold = hand && Math.abs(u) > 4 ? P.rear : Math.min(1, v.hold + (dt / P.back) * (1 - P.rear));
      const rear = grip * 1.25 * rearK * v.hold, a = Math.atan2(v.slip, Math.max(1, Math.abs(u)));
      // 3. Direction : rotation visée, bornée par l'adhérence avant, rejointe en `yaw` secondes.
      const s = Math.abs(u), limit = Math.min(s / radius, (grip / Math.max(1, s)) * (v.hold < 0.99 ? P.turnIn : 1));
      let goal = v.steer * limit * Math.sign(u || 1);
      // Redressement : au-delà de `maxSlip`, la voiture revient vers sa course. `a` est de signe opposé à la rotation.
      const over = Math.abs(a) - P.maxSlip; if (over > 0) goal += Math.sign(a) * over * P.align * 2; if (!steer) goal += a * P.align * 0.5;
      v.spin += (goal - v.spin) * (1 - Math.exp(-dt / P.yaw));
      // 4. L'élan garde sa direction, la caisse tourne : l'écart est la glissade, que le pneu arrière reprend.
      const dh = v.spin * dt, c = Math.cos(dh), k = Math.sin(dh), u2 = u * c + v.slip * k, w2 = v.slip * c - u * k;
      const grab = Math.min(Math.abs(w2), rear * dt), w = w2 - Math.sign(w2) * grab;
      const e = Math.hypot(u, v.slip), kept = Math.hypot(u2, w);
      u = u2 + Math.sign(u2) * (e - kept) * (v.hold > 0.99 && Math.abs(w) < 0.5 ? 1 : throttle > 0 ? P.push : 0);
      v.slip = w;
      // 5. Déplacement : l'essieu arrière avance et glisse, la caisse tourne autour de lui.
      const h = v.heading, h2 = h + dh, hm = h + dh / 2, pv = shape.pivot;
      let vx = Math.sin(hm) * u + Math.cos(hm) * w, vz = Math.cos(hm) * u - Math.sin(hm) * w;
      const p = { x: v.pos.x - Math.sin(h) * pv + vx * dt + Math.sin(h2) * pv, z: v.pos.z - Math.cos(h) * pv + vz * dt + Math.cos(h2) * pv, h: h2 };
      // 6. Contact : on ôte seulement la vitesse qui entre dans le mur, et un peu de frottement.
      const discs = discsAround(ctx, v, shape.l / 2 + 2); let into = 0, id = null, hit = false;
      for (let i = 0; i < 6; i++) {
        const t = touch(ctx, p, shape, discs); if (t.depth <= 0.015) break;
        const { nx, nz, at } = t; p.x += nx * t.depth; p.z += nz * t.depth; hit = true;
        const vn = vx * nx + vz * nz;
        if (vn < 0) { if (-vn > into) { into = -vn; id = t.id; } vx -= vn * nx; vz -= vn * nz; const rub = Math.max(0, 1 - 0.12 * -vn / Math.max(4, Math.hypot(vx, vz))); vx *= rub; vz *= rub; }
        // Le nez s'aligne sur le mur au lieu de s'y planter.
        const lever = at * (Math.cos(p.h) * nx - Math.sin(p.h) * nz); p.h += clamp(lever * 0.12 * Math.min(1, into / 3 + 0.1), -0.05, 0.05);
      }
      if (hit) { v.speed = vx * Math.sin(p.h) + vz * Math.cos(p.h); v.slip = vx * Math.cos(p.h) - vz * Math.sin(p.h); if (into > 1.5 && ctx.state.time.now >= (v.memo.choc ?? 0)) { v.memo.choc = ctx.state.time.now + 0.5; crash(ctx, v, into, id); } }
      else v.speed = Math.abs(u) < 0.02 && !throttle ? 0 : u;
      v.pos.x = p.x; v.pos.z = p.z; v.heading = p.h;
    }
  };
}
