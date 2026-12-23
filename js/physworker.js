// Runs the rigid-body simulation off the main thread. The page sends bodies, impulses and elapsed time;
// this sends back every body's position, rotation, velocity and sleep state.
import * as R from './rock.js';

const bodies = new Map(); let acc = 0;
const H = 1 / 120, MAX_STEPS = 10;   // fixed 120 Hz steps; never more than 10 per message, so a stall can't snowball

self.onmessage = ({ data }) => {
  for (const c of data.cmds) {
    if (c.t === 'add') bodies.set(c.id, c.body);
    else if (c.t === 'del') bodies.delete(c.id);
    else if (c.t === 'clear') bodies.clear();
    else {
      const b = bodies.get(c.id); if (!b) continue;
      if (c.t === 'imp') R.applyImpulse(b, c.at, c.J);
      else if (c.t === 'kick') { if (b.anchored) continue; b.vel = [b.vel[0] + c.dv[0], b.vel[1] + c.dv[1], b.vel[2] + c.dv[2]]; b.om = c.om; b.asleep = false; b.still = 0; b.age = 0; }
    }
  }
  const list = [...bodies.values()];
  if (list.some((b) => !b.asleep)) {
    acc = Math.min(acc + data.dt, H * MAX_STEPS);
    while (acc >= H) { R.stepBodies(list, H); acc -= H; }
    for (const b of list) if (!Number.isFinite(b.pos[1])) { b.pos = [0, 1, 0]; b.vel = [0, 0, 0]; b.om = [0, 0, 0]; b.q = [0, 0, 0, 1]; }
  } else acc = 0;
  const ids = [...bodies.keys()], st = new Float32Array(ids.length * 14);
  ids.forEach((id, i) => { const b = bodies.get(id), o = i * 14; st.set(b.pos, o); st.set(b.q, o + 3); st.set(b.vel, o + 7); st.set(b.om, o + 10); st[o + 13] = b.asleep ? 1 : 0; });
  self.postMessage({ ids, st }, [st.buffer]);
};
