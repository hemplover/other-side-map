/* Where would you land? Pure functions, no browser needed: window.OtherSide in the page, require() in node.
 *
 *   var d = OtherSide.load({ meta, where, people, coast, towns, cities });  // where/people/coast = raw (un-gzipped) bytes
 *   var r = OtherSide.describe(d, lat, lon);
 *
 * r.home      { lat, lon, kind: 'land'|'sea'|'lake', name }
 * r.landing   { lat, lon, kind, name, km (sea: to the nearest land), landName (sea: whose land), landPt [lat, lon],
 *               town { name, region, country, km } (land: nearest town of 15,000+ people within 250 km, or null) }
 * r.movers    { people, from, cellKm: [north-south km, east-west km] } people who lived in the 0.25 deg cell
 *             around the opposite point (GHSL 2020), = the people who land in the visitor's own cell
 * r.city      the GHSL urban centre (100,000+ people) the home point is inside, or null: { pop, ring: [[lat, lon], ...] }
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.OtherSide = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var R_KM = 6371.0088;
  // Small islands the country name alone would hide (the film names them). [name, lat, lon, radius km]
  var ISLANDS = [['Easter Island', -27.12, -109.35, 25], ['the Antipodes Islands', -49.68, 178.78, 12]];
  function islandAt(lat, lon, slackKm) {
    for (var i = 0; i < ISLANDS.length; i++) {
      var s = ISLANDS[i];
      if (hav(lat, lon, s[1], s[2]) <= s[3] + (slackKm || 0)) return s[0];
    }
    return null;
  }
  var RAD = Math.PI / 180;

  function normLon(lon) {
    var x = ((lon + 180) % 360 + 360) % 360 - 180;
    return x === -180 && lon > 0 ? 180 : x;
  }
  function antipode(lat, lon) { return [-lat, normLon(lon + 180)]; }

  function hav(la1, lo1, la2, lo2) {
    var a = Math.sin((la2 - la1) * RAD / 2), b = Math.sin((lo2 - lo1) * RAD / 2);
    var h = a * a + Math.cos(la1 * RAD) * Math.cos(la2 * RAD) * b * b;
    return 2 * R_KM * Math.asin(Math.min(1, Math.sqrt(h)));
  }

  function u16(bytes) {
    return new Uint16Array(bytes.buffer, bytes.byteOffset, bytes.byteLength >> 1);
  }

  // where.bin: per row: uint16 run count, then (uint16 value, uint16 length) pairs. Little-endian.
  function parseWhere(bytes, w, h) {
    var dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    var rows = new Array(h), o = 0;
    for (var r = 0; r < h; r++) {
      var n = dv.getUint16(o, true); o += 2;
      var vals = new Uint16Array(n), ends = new Uint16Array(n), c = 0;
      for (var k = 0; k < n; k++) {
        vals[k] = dv.getUint16(o, true); c += dv.getUint16(o + 2, true); ends[k] = c; o += 4;
      }
      rows[r] = { vals: vals, ends: ends };
    }
    return rows;
  }

  function parseCoast(bytes) {
    var n = bytes.byteLength / 6;
    var dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    var x = new Float32Array(n), y = new Float32Array(n), c = new Uint16Array(n);
    for (var i = 0; i < n; i++) {
      x[i] = dv.getInt16(2 * i, true) / 100;
      y[i] = dv.getInt16(2 * n + 2 * i, true) / 100;
      c[i] = dv.getUint16(4 * n + 2 * i, true);
    }
    return { x: x, y: y, c: c, n: n };
  }

  function decodeRing(flat) {
    var out = [], x = flat[0], y = flat[1];
    out.push([y / 100, x / 100]);
    for (var i = 2; i < flat.length; i += 2) { x += flat[i]; y += flat[i + 1]; out.push([y / 100, x / 100]); }
    return out;
  }

  function load(src) {
    var m = src.meta;
    var d = { meta: m, where: parseWhere(src.where, m.where.w, m.where.h) };
    if (src.people) {
      // copy so the Uint16Array is aligned whatever the source buffer offset
      var p = new Uint8Array(src.people.byteLength); p.set(src.people);
      d.people = u16(p);
    }
    if (src.coast) d.coast = parseCoast(src.coast);
    if (src.towns) d.towns = src.towns.towns;
    if (src.cities) d.cities = prepCities(src.cities.centres);
    return d;
  }

  function prepCities(list) {
    return list.map(function (c) {
      var ring = decodeRing(c[1]), b = [90, 180, -90, -180];
      ring.forEach(function (p) {
        if (p[0] < b[0]) b[0] = p[0]; if (p[1] < b[1]) b[1] = p[1];
        if (p[0] > b[2]) b[2] = p[0]; if (p[1] > b[3]) b[3] = p[1];
      });
      return { pop: c[0], ring: ring, box: b };
    });
  }

  function whereCode(d, lat, lon) {
    var m = d.meta.where;
    var r = Math.min(m.h - 1, Math.max(0, Math.floor((90 - lat) / m.res)));
    var c = Math.min(m.w - 1, Math.max(0, Math.floor((normLon(lon) + 180) / m.res)));
    var row = d.where[r], lo = 0, hi = row.ends.length - 1;
    while (lo < hi) { var mid = (lo + hi) >> 1; if (row.ends[mid] > c) hi = mid; else lo = mid + 1; }
    return row.vals[lo];
  }

  function place(d, lat, lon) {
    var v = whereCode(d, lat, lon), m = d.meta;
    if (v >= 1 && v < m.where.sea_base) return { kind: 'land', name: m.countries[v - 1], code: v };
    if (v === m.where.lake) return { kind: 'lake', name: 'a lake', code: v };
    if (v >= m.where.sea_base) return { kind: 'sea', name: m.seas[v - m.where.sea_base] || 'open sea', code: v };
    return { kind: 'sea', name: 'open sea', code: v };
  }

  // People who land in the 0.25 deg cell holding (lat, lon) = people who lived in the opposite cell (GHSL 2020).
  function landingPeople(d, lat, lon) {
    var m = d.meta.people;
    var r = Math.min(m.h - 1, Math.max(0, Math.floor((90 - lat) / m.res)));
    var c = Math.min(m.w - 1, Math.max(0, Math.floor((normLon(lon) + 180) / m.res)));
    var q = d.people[r * m.w + c];
    return q ? Math.pow(10, q / 65535 * m.lmax) - 1 : 0;
  }

  function nearestLand(d, lat, lon) {
    var k = d.coast, best = Infinity, bi = -1;
    var cl = Math.cos(lat * RAD);
    // quick pre-filter in degrees, then haversine on the candidates
    for (var i = 0; i < k.n; i++) {
      var dy = k.y[i] - lat, dx = Math.abs(k.x[i] - lon);
      if (dx > 180) dx = 360 - dx;
      var approx = dy * dy + dx * dx * cl * cl;
      if (approx < best) { best = approx; bi = i; }
    }
    // the flat pre-filter can be off far from the equator: re-check every point within 3x the flat distance
    var lim = Math.sqrt(best) * 3 + 0.5, bkm = Infinity, bj = bi;
    for (var j = 0; j < k.n; j++) {
      if (Math.abs(k.y[j] - lat) > lim) continue;
      var km = hav(lat, lon, k.y[j], k.x[j]);
      if (km < bkm) { bkm = km; bj = j; }
    }
    return { km: bkm, country: d.meta.countries[k.c[bj] - 1], lat: k.y[bj], lon: k.x[bj] };
  }

  function nearestTown(d, lat, lon, maxKm) {
    var best = null, bkm = maxKm;
    for (var i = 0; i < d.towns.length; i++) {
      var t = d.towns[i];
      if (Math.abs(t[3] - lat) > maxKm / 100) continue;
      var km = hav(lat, lon, t[3], t[4]);
      if (km < bkm) { bkm = km; best = t; }
    }
    return best ? { name: best[0], region: best[1], cc: best[2], km: bkm, lat: best[3], lon: best[4] } : null;
  }

  function inRing(ring, la, lo) {
    var inside = false;
    for (var i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      var yi = ring[i][0], xi = ring[i][1], yj = ring[j][0], xj = ring[j][1];
      if ((yi > la) !== (yj > la) && lo < (xj - xi) * (la - yi) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }

  function cityAt(d, lat, lon) {
    if (!d.cities) return null;
    var best = null;
    for (var i = 0; i < d.cities.length; i++) {
      var c = d.cities[i], b = c.box;
      if (lat < b[0] || lat > b[2] || lon < b[1] || lon > b[3]) continue;
      if (inRing(c.ring, lat, lon) && (!best || c.pop > best.pop)) best = c;
    }
    return best;
  }

  function describe(d, lat, lon) {
    lon = normLon(lon);
    var a = antipode(lat, lon);
    var home = place(d, lat, lon);
    var land = place(d, a[0], a[1]);
    var out = {
      home: { lat: lat, lon: lon, kind: home.kind, name: home.name },
      landing: { lat: a[0], lon: a[1], kind: land.kind, name: land.name }
    };
    if (land.kind !== 'land' && d.coast) {
      var n = nearestLand(d, a[0], a[1]);
      out.landing.km = n.km; out.landing.landName = n.country; out.landing.landPt = [n.lat, n.lon];
      out.landing.island = islandAt(n.lat, n.lon, 0);
    }
    if (land.kind === 'land') {
      out.landing.island = islandAt(a[0], a[1], 0);
      if (d.towns) out.landing.town = nearestTown(d, a[0], a[1], 250);
    }
    if (d.people) {
      var cellNS = 0.25 * 111.32, cellEW = 0.25 * 111.32 * Math.cos(lat * RAD);
      out.movers = { people: landingPeople(d, lat, lon), from: land.kind === 'land' ? land.name : null, cellKm: [cellNS, cellEW] };
    }
    out.city = cityAt(d, lat, lon);
    return out;
  }

  return {
    load: load, describe: describe, parseCoast: parseCoast, prepCities: prepCities, antipode: antipode, normLon: normLon, hav: hav, decodeRing: decodeRing,
    place: place, nearestLand: nearestLand, landingPeople: landingPeople, cityAt: cityAt
  };
});
