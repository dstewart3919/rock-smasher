// Breaks a piece off the main thread: Voronoi fracture plus the measurements each new piece needs.
import * as R from './rock.js';

self.onmessage = ({ data }) => {
  const { id, m, sites, opts } = data;
  try {
    const out = R.fracture(m, sites, opts).map((c) => ({ c, meas: R.measure(c) }));
    self.postMessage({ id, out }, out.map((o) => o.c.soup.buffer));
  } catch (e) {
    self.postMessage({ id, error: String(e && e.message || e) });
  }
};
