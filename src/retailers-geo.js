// Qoyl — retailer geofencing data
// Each chain entry has:
//   name        — matches the retailer names in retailers.js
//   key         — short unique key for cooldown storage
//   radius      — how close (metres) counts as "inside the store"
//   hours       — { open, close } in 24h local time, Mon–Sat; most chains
//                 keep consistent national hours so we use a single window.
//                 sunday is typically open/close ± 1h but we keep it simple.
//   urlSlug     — appended to qoyl.live/search?retailer= to filter results
//
// We don't ship tens of thousands of store coordinates — that would bloat the
// extension and require constant updates as stores open/close.  Instead we
// query the Qoyl API for the nearest store match once we know the user is in
// a city where the chain has stores, then use a generous radius so the
// geofence fires for any location within reasonable shopping distance of a
// chain location in that metro area.
//
// The CHAIN_HOURS object is the gating source of truth for "is this store
// likely open right now?"  Actual hours vary by location; these are the
// standard national hours published by each chain.

export const RETAILER_CHAINS = [
  {
    name: "Ulta",
    key: "ulta",
    radius: 100,          // metres — tight, must be inside/adjacent
    hours: { open: 10, close: 21 },   // 10am–9pm Mon–Sat; 11–7 Sun handled below
    sundayHours: { open: 11, close: 19 },
    urlSlug: "ulta",
    color: "#e21a7a",
  },
  {
    name: "Sally Beauty",
    key: "sally",
    radius: 100,
    hours: { open: 9, close: 20 },    // 9am–8pm Mon–Sat; 11–6 Sun
    sundayHours: { open: 11, close: 18 },
    urlSlug: "sally",
    color: "#003087",
  },
  {
    name: "Target",
    key: "target",
    radius: 150,          // big-box — slightly wider radius
    hours: { open: 8, close: 22 },    // 8am–10pm most locations
    sundayHours: { open: 8, close: 22 },
    urlSlug: "target",
    color: "#cc0000",
  },
  {
    name: "Walmart",
    key: "walmart",
    radius: 150,
    hours: { open: 6, close: 23 },    // 6am–11pm
    sundayHours: { open: 6, close: 23 },
    urlSlug: "walmart",
    color: "#0071ce",
  },
  {
    name: "CVS",
    key: "cvs",
    radius: 80,
    hours: { open: 8, close: 22 },    // vary widely; conservative window
    sundayHours: { open: 10, close: 18 },
    urlSlug: "cvs",
    color: "#cc0000",
  },
  {
    name: "Walgreens",
    key: "walgreens",
    radius: 80,
    hours: { open: 8, close: 22 },
    sundayHours: { open: 9, close: 18 },
    urlSlug: "walgreens",
    color: "#e31837",
  },
];

// Cooldown: don't re-notify within this many milliseconds of the last
// notification for the same retailer (4 hours).
export const COOLDOWN_MS = 4 * 60 * 60 * 1000;

// Haversine distance in metres between two lat/lng points.
export function haversineMetres(lat1, lng1, lat2, lng2) {
  const R = 6_371_000; // Earth radius metres
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function toRad(deg) {
  return (deg * Math.PI) / 180;
}

// Returns true if the given chain is likely open right now (local time).
export function isChainOpen(chain) {
  const now = new Date();
  const day = now.getDay();   // 0 = Sunday
  const h = now.getHours() + now.getMinutes() / 60;
  const { open, close } = day === 0 ? chain.sundayHours : chain.hours;
  return h >= open && h < close;
}
