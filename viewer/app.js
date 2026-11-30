/* Where would you land? Tap, search or locate a place; the page jumps to its opposite point on the Earth and says
 * what is there and who moves into your home. Plain script, no build step. Everything it loads is in this folder;
 * nothing is sent anywhere.
 */
(function () {
  'use strict';

  var D = 'data/';
  var CITIES = 'viewer/cities.txt';
  var MERC = [[-85.0511, -180], [85.0511, 180]];
  var C = { sea: '#0b0d10', land: '#232e3f', edge: '#3d4e69', cream: '#F3EEE0', warm: '#ffd696', cold: '#8FA0B4' };

  var LONG = {
    'United States of America': 'the United States', 'United Kingdom': 'the United Kingdom', 'Netherlands': 'the Netherlands',
    'Philippines': 'the Philippines', 'United Arab Emirates': 'the United Arab Emirates', 'Bahamas': 'the Bahamas',
    'Maldives': 'the Maldives', 'Democratic Republic of the Congo': 'DR Congo', 'Republic of the Congo': 'the Republic of the Congo',
    'Central African Republic': 'the Central African Republic', 'Czechia': 'Czechia', 'Dominican Republic': 'the Dominican Republic',
    'Marshall Islands': 'the Marshall Islands', 'Solomon Islands': 'the Solomon Islands', 'Falkland Islands': 'the Falkland Islands',
    'Cayman Islands': 'the Cayman Islands', 'Faroe Islands': 'the Faroe Islands', 'Cook Islands': 'the Cook Islands',
    'Isle of Man': 'the Isle of Man', 'Vatican': 'the Vatican', 'Gambia': 'the Gambia', 'Comoros': 'the Comoros',
    'Seychelles': 'the Seychelles', 'British Indian Ocean Territory': 'the British Indian Ocean Territory',
    'Antarctica': 'Antarctica', 'Federated States of Micronesia': 'Micronesia'
  };

  var $ = function (id) { return document.getElementById(id); };
  var statusEl = $('status'), card = $('card'), cardBody = $('cardBody');
  var data = null, land = null, extra = {}, extraLoading = {};
  var last = null, view = 'landing';

  /* ---------- text helpers ---------- */
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function cname(n) { return LONG[n] || n; }
  function capFirst(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  function seaName(n) {
    if (n === 'open sea') return 'the open sea';
    if (/^Coastal Waters/.test(n)) return 'the coastal waters of south-east Alaska and British Columbia';
    if (/^The /.test(n)) return 'the' + n.slice(3);
    return 'the ' + n;
  }
  function kmText(x) {
    if (x < 1) return 'less than 1 km';
    if (x < 100) return 'about ' + Math.round(x) + ' km';
    if (x < 1000) return 'about ' + (Math.round(x / 5) * 5) + ' km';
    return 'about ' + (Math.round(x / 10) * 10).toLocaleString('en-US') + ' km';
  }
  function people(n) {
    if (n >= 1e6) return 'about ' + (Math.round(n / 1e5) / 10).toLocaleString('en-US') + ' million people';
    var r = n < 20 ? 1 : n < 1000 ? 10 : n < 1e4 ? 100 : 1000;
    var v = Math.max(1, Math.round(n / r) * r);
    return (v === 1 ? 'about 1 person' : 'about ' + v.toLocaleString('en-US') + ' people');
  }
  function deg(lat, lon) {
    return Math.abs(lat).toFixed(2) + '&deg;&nbsp;' + (lat >= 0 ? 'N' : 'S') + ', ' +
      Math.abs(lon).toFixed(2) + '&deg;&nbsp;' + (lon >= 0 ? 'E' : 'W');
  }
  function setStatus(t) { statusEl.textContent = t || ''; }

  /* ---------- loading ---------- */
  function getJSON(url) {
    return fetch(url).then(function (r) { if (!r.ok) throw new Error(url + ' ' + r.status); return r.json(); });
  }
  // .gz files: GitHub Pages and most servers send them as plain bytes; some unpack them on the way. Handle both.
  function getGz(url) {
    return fetch(url).then(function (r) {
      if (!r.ok) throw new Error(url + ' ' + r.status);
      return r.arrayBuffer();
    }).then(function (buf) {
      var b = new Uint8Array(buf);
      if (b[0] !== 0x1f || b[1] !== 0x8b) return b;
      if (typeof DecompressionStream === 'undefined') throw new Error('old browser');
      var s = new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'));
      return new Response(s).arrayBuffer().then(function (x) { return new Uint8Array(x); });
    });
  }
  function need(name) {
    if (extra[name]) return Promise.resolve(extra[name]);
    if (!extraLoading[name]) {
      var p = name === 'coast' ? getGz(D + 'coast.bin.gz') : getJSON(D + name + '.json');
      extraLoading[name] = p.then(function (v) {
        extra[name] = v;
        if (name === 'coast') data.coast = OtherSide.parseCoast(v);
        if (name === 'towns') data.towns = v.towns;
        if (name === 'cities') data.cities = OtherSide.prepCities(v.centres);
        return v;
      });
    }
    return extraLoading[name];
  }

  /* ---------- maps ---------- */
  var map = L.map('map', {
    zoomSnap: 0.25, minZoom: 0, maxZoom: 11, worldCopyJump: false,
    maxBounds: [[-86, -260], [86, 260]], maxBoundsViscosity: 0.8, attributionControl: false, zoomControl: false
  });
  L.control.zoom({ position: 'topright' }).addTo(map);
  L.control.attribution({ position: 'bottomright', prefix: '<a href="viewer/leaflet/LICENSE">Leaflet</a>' })
    .addAttribution('GHSL (JRC), Natural Earth, IHO seas, GeoNames &middot; <a href="#" data-about="1">About</a>').addTo(map);
  function fitWorld() {
    var wide = window.innerWidth >= 800;
    map.fitBounds([[-58, -170], [75, 190]], wide ? { paddingTopLeft: [470, 20], paddingBottomRight: [20, 20] }
      : { paddingTopLeft: [8, 130], paddingBottomRight: [8, window.innerHeight * 0.45] });
  }
  fitWorld();
  ['landPane', 'lightsPane', 'shapePane'].forEach(function (p, i) { map.createPane(p).style.zIndex = 350 + i * 30; });
  map.getPane('lightsPane').style.pointerEvents = 'none';
  map.getPane('shapePane').style.pointerEvents = 'none';
  var landRenderer = L.canvas({ pane: 'landPane', padding: 0.5 });
  var shapeRenderer = L.canvas({ pane: 'shapePane', padding: 0.5 });
  var lightsLayer = null, lightsMode = 'today';
  var result = L.layerGroup().addTo(map);

  var inset = null, insetResult = null;
  function makeInset() {
    if (inset) return;
    $('inset').hidden = false;
    inset = L.map('insetMap', {
      zoomControl: false, attributionControl: false, dragging: false, scrollWheelZoom: false, doubleClickZoom: false,
      boxZoom: false, keyboard: false, touchZoom: false, tap: false, zoomSnap: 0.25
    });
    inset.createPane('landPane').style.zIndex = 350;
    var r = L.canvas({ pane: 'landPane' });
    land.forEach(function (c) { L.polygon(c.ll, { renderer: r, stroke: false, fillColor: C.land, fillOpacity: 1, interactive: false }).addTo(inset); });
    inset.setView([0, 0], 1);
    insetResult = L.layerGroup().addTo(inset);
  }

  function setLights(mode) {
    lightsMode = mode;
    $('lightsToday').classList.toggle('on', mode === 'today');
    $('lightsFlip').classList.toggle('on', mode === 'flipped');
    $('lightsToday').setAttribute('aria-pressed', mode === 'today');
    $('lightsFlip').setAttribute('aria-pressed', mode === 'flipped');
    if (lightsLayer) map.removeLayer(lightsLayer);
    lightsLayer = L.imageOverlay(D + 'lights-' + mode + '.png', MERC, { pane: 'lightsPane', opacity: lightsOpacity(), interactive: false }).addTo(map);
  }
  // the light grid is 0.25 deg (about 28 km): fade it when zoomed in so the squares do not take over
  function lightsOpacity() { var z = map.getZoom(); return z <= 4 ? 0.95 : z >= 7 ? 0.3 : 0.95 - (z - 4) * 0.22; }
  map.on('zoomend', function () { if (lightsLayer) lightsLayer.setOpacity(lightsOpacity()); });
  $('lightsToday').addEventListener('click', function () { setLights('today'); });
  $('lightsFlip').addEventListener('click', function () { setLights('flipped'); });

  Promise.all([getJSON(D + 'meta.json'), getJSON(D + 'land.json'), getGz(D + 'where.bin.gz'), getGz(D + 'people.bin.gz')]).then(function (res) {
    data = OtherSide.load({ meta: res[0], where: res[2], people: res[3] });
    land = res[1].rings.map(function (rings, i) {
      return { name: res[1].names[i], ll: rings.map(OtherSide.decodeRing) };
    });
    land.forEach(function (c) {
      L.polygon(c.ll, { renderer: landRenderer, color: C.edge, weight: 0.6, opacity: 0.9, fillColor: C.land, fillOpacity: 1, interactive: false }).addTo(map);
    });
    setLights('today');
    setStatus('');
    // the rest in the background: coast (sea landings), towns and city outlines
    need('coast').catch(function () {});
    need('towns').catch(function () {});
    need('cities').catch(function () {});
    fromHash();
  }).catch(function (e) {
    setStatus(e && e.message === 'old browser' ? 'This browser is too old for this map. Try an up-to-date Chrome, Safari or Firefox.'
      : 'Could not load the map. Check your connection and reload the page.');
  });

  /* ---------- mirrored shapes ---------- */
  function mirrorRing(ring, nearLon) {
    var out = ring.map(function (p) { return [-p[0], p[1] + 180]; });
    var mean = 0; out.forEach(function (p) { mean += p[1]; }); mean /= out.length;
    var best = 0, bd = Infinity;
    [-360, 0, 360].forEach(function (k) { var d = Math.abs(mean + k - nearLon); if (d < bd) { bd = d; best = k; } });
    // big countries (Russia) span more than 180 degrees: a per-ring shift keeps each ring whole
    return out.map(function (p) { return [p[0], p[1] + best]; });
  }

  /* ---------- choosing a point ---------- */
  map.on('click', function (e) {
    choose(e.latlng.lat, OtherSide.normLon(e.latlng.lng), { digits: 3 });
  });

  function visiblePadding() {
    var wide = window.innerWidth >= 800;
    var cr = card.getBoundingClientRect(), size = map.getSize();
    if (wide) return { tl: L.point(Math.min(cr.right + 24, size.x * 0.6), Math.min(190, size.y * 0.3)), br: L.point(60, 50) };
    var bar = document.querySelector('.bar').getBoundingClientRect().bottom;
    return { tl: L.point(24, bar + 110), br: L.point(24, Math.max(24, size.y - cr.top + 16)) };
  }

  function choose(lat, lon, opt) {
    opt = opt || {};
    if (!data) return;
    var digits = opt.digits || 3;
    var h = '#' + lat.toFixed(digits) + ',' + lon.toFixed(digits);
    if (location.hash !== h) history.replaceState(null, '', h);
    setStatus('Working out your opposite point...');
    Promise.all([need('coast'), need('towns'), need('cities')]).then(function () {
      setStatus('');
      var r = OtherSide.describe(data, lat, lon);
      r.label = opt.label || null;
      last = r;
      draw(r);
      renderCard(r);
      $('hint').textContent = 'Tap anywhere on the map to try another place.';
      showView('landing', opt.instant);
    }).catch(function () {
      setStatus('Could not load part of the map. Reload the page and try again.');
    });
  }

  function draw(r) {
    result.clearLayers();
    var a = [r.landing.lat, r.landing.lon], home = [r.home.lat, r.home.lon];
    var hc = null;
    for (var i = 0; i < land.length; i++) if (land[i].name === r.home.name) { hc = land[i]; break; }
    if (hc && r.home.kind === 'land') {
      L.polygon(hc.ll.map(function (ring) { return mirrorRing(ring, a[1]); }), {
        renderer: shapeRenderer, color: C.warm, weight: 2, opacity: 0.95, dashArray: '6 5', fillColor: C.warm, fillOpacity: 0.06, interactive: false
      }).addTo(result);
    }
    if (r.city) {
      L.polygon(mirrorRing(r.city.ring, a[1]), { renderer: shapeRenderer, color: C.warm, weight: 2, fillColor: C.warm, fillOpacity: 0.45, interactive: false }).addTo(result);
      L.polygon(r.city.ring, { renderer: shapeRenderer, color: C.cream, weight: 1.5, fillOpacity: 0, interactive: false }).addTo(result);
    }
    if (r.landing.landPt) {
      var lp = r.landing.landPt.slice();
      if (lp[1] - a[1] > 180) lp[1] -= 360; else if (a[1] - lp[1] > 180) lp[1] += 360;
      L.polyline([a, lp], { renderer: shapeRenderer, color: C.cream, weight: 2, opacity: 0.8, dashArray: '2 6', interactive: false }).addTo(result);
      L.circleMarker(lp, { renderer: shapeRenderer, radius: 4, color: C.cream, weight: 2, fillColor: C.land, fillOpacity: 1, interactive: false }).addTo(result);
      var lname = r.landing.island || cname(r.landing.landName || '');
      L.marker(lp, { interactive: false, keyboard: false, icon: L.divIcon({ className: 'pin small', iconSize: null, html: '<span>' + esc(capFirst(lname)) + ', ' + kmText(r.landing.km).replace('about ', '') + '</span>' }) }).addTo(result);
    }
    var onLand = r.landing.kind === 'land';
    L.circleMarker(a, { radius: 8, color: C.sea, weight: 3, fillColor: onLand ? C.warm : C.cold, fillOpacity: 1, interactive: false }).addTo(result);
    L.marker(a, { interactive: false, keyboard: false, icon: L.divIcon({ className: 'pin' + (onLand ? ' land' : ''), iconSize: null, html: '<span>You land here</span>' }) }).addTo(result);
    L.circleMarker(home, { radius: 7, color: C.sea, weight: 3, fillColor: C.cream, fillOpacity: 1, interactive: false }).addTo(result);
    L.marker(home, { interactive: false, keyboard: false, icon: L.divIcon({ className: 'pin', iconSize: null, html: '<span>Your home</span>' }) }).addTo(result);
  }

  function landingBounds(r) {
    var a = L.latLng(r.landing.lat, r.landing.lon);
    if (r.landing.landPt && r.landing.km > 30) {
      var lp = r.landing.landPt.slice();
      if (lp[1] - a.lng > 180) lp[1] -= 360; else if (a.lng - lp[1] > 180) lp[1] += 360;
      return L.latLngBounds([a, lp]).pad(0.15);
    }
    if (r.city) {
      var b = L.latLngBounds(mirrorRing(r.city.ring, a.lng)).extend(a);
      return b.pad(1.5);
    }
    return a.toBounds(onLandSpan(r));
  }
  function onLandSpan(r) { return r.landing.kind === 'land' ? 160000 : 120000; }

  function showView(which, instant) {
    if (!last) return;
    view = which;
    makeInset();
    var r = last, pad = visiblePadding();
    var target = which === 'landing' ? landingBounds(r) : (r.city ? L.latLngBounds(r.city.ring).pad(1.5) : L.latLng(r.home.lat, r.home.lon).toBounds(160000));
    var o = { paddingTopLeft: pad.tl, paddingBottomRight: pad.br, maxZoom: window.innerWidth >= 800 ? 6.5 : 6 };
    if (instant) map.fitBounds(target, o); else { o.duration = 1.8; map.flyToBounds(target, o); }
    // the inset shows the other end of the line
    insetResult.clearLayers();
    var other = which === 'landing' ? [r.home.lat, r.home.lon] : [r.landing.lat, r.landing.lon];
    var col = which === 'landing' ? C.cream : (r.landing.kind === 'land' ? C.warm : C.cold);
    L.circleMarker(other, { radius: 6, color: C.sea, weight: 2, fillColor: col, fillOpacity: 1, interactive: false }).addTo(insetResult);
    inset.invalidateSize();
    inset.setView(other, 2.5, { animate: false });
    $('insetBtn').textContent = which === 'landing' ? 'Your home' : 'Where you land';
    var sw = $('swap');
    if (sw) sw.textContent = which === 'landing' ? 'Show my home' : 'Show where I land';
  }
  function swap() { showView(view === 'landing' ? 'home' : 'landing'); }
  $('inset').addEventListener('click', swap);

  /* ---------- the card ---------- */
  function renderCard(r) {
    var L_ = r.landing, html = '';
    var place = r.label ? esc(r.label) : deg(r.home.lat, r.home.lon);
    if (L_.kind === 'land') {
      var where = L_.island ? 'on <b>' + esc(L_.island) + '</b> (' + esc(cname(L_.name)) + ')' : 'in <b>' + esc(cname(L_.name)) + '</b>';
      html += '<h2>You land on dry ground, ' + where + '.</h2>';
      if (L_.town) {
        var tc = (extra.towns.countries || {})[L_.town.cc] || L_.town.cc;
        var sub = [L_.town.region, tc].filter(Boolean).join(', ');
        html += '<p>The nearest town is <b>' + esc(L_.town.name) + '</b>' + (sub ? ', ' + esc(sub) : '') + ', ' + kmText(L_.town.km) + ' away.</p>';
      } else {
        html += '<p>There is no town of 15,000 or more people within 250 km.</p>';
      }
    } else if (L_.kind === 'lake') {
      html += '<h2 class="sea">You land in <b>a lake</b>.</h2>';
    } else {
      html += '<h2 class="sea">You land in <b>' + esc(seaName(L_.name)) + '</b>.</h2>';
      if (L_.landName) {
        var ln = L_.island ? '<b>' + esc(L_.island) + '</b> (' + esc(cname(L_.landName)) + ')' : '<b>' + esc(cname(L_.landName)) + '</b>';
        html += '<p>The nearest land is ' + ln + ', ' + kmText(L_.km) + ' away.</p>';
      }
    }
    html += '<p class="small">From ' + place + (r.label ? '' : r.home.kind === 'land' ? ' in ' + esc(cname(r.home.name)) : r.home.kind === 'lake' ? ' (on a lake)' : ' (a spot at sea)') +
      '. Your opposite point: ' + deg(L_.lat, L_.lon) + '.</p>';

    html += '<h3>Who moves into your home?</h3>';
    var m = r.movers, n = m ? m.people : 0;
    var cell = Math.round(m.cellKm[0]) + ' km by ' + Math.max(1, Math.round(m.cellKm[1])) + ' km';
    if (n < 0.5) {
      if (L_.kind === 'land') html += '<p class="big"><b>Nobody.</b> Your opposite point is on land, but nobody lived around it.</p>';
      else html += '<p class="big"><b>Nobody.</b> Your opposite point is in the sea, so there is nobody there to move in.</p>';
    } else {
      var from = L_.kind === 'land' ? cname(L_.name) : (L_.landName ? 'the coast of ' + cname(L_.landName) : null);
      html += '<p class="big"><b>' + capFirst(people(n)) + '</b>' + (from ? ', from ' + esc(from) : '') + '.</p>';
      html += '<p class="small">Everyone who lived in the ' + cell + ' square around your opposite point in 2020. They all land in the same square around your home.</p>';
    }

    if (r.home.kind === 'land') {
      html += '<p class="small"><span class="key c"></span> Your country, moved to the other side' +
        (r.city ? '; <span class="key t"></span> your city' : '') + '. They come out mirrored: north becomes south.</p>';
    }
    html += '<div class="actions"><button type="button" class="btn wide" id="swap">Show my home</button>' +
      '<button type="button" class="btn wide" id="share">Copy link</button></div>';
    html += '<p class="small">A map experiment from a Nils Explains video, not a census. <a href="#" data-about="1">How it works</a></p>';
    cardBody.innerHTML = html;
    $('cardClose').hidden = false;
    $('swap').addEventListener('click', swap);
    var s = $('share');
    s.addEventListener('click', function () { share(r, s); });
  }

  function share(r, btn) {
    var url = location.href;
    var where = r.landing.kind === 'land' ? (r.landing.island || cname(r.landing.name)) : seaName(r.landing.name);
    var text = 'If everyone moved to the other side of the Earth, I would land in ' + where + '.';
    var touch = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    if (touch && navigator.share) { navigator.share({ title: 'Where would you land?', text: text, url: url }).catch(function () {}); return; }
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(url).then(function () { btn.textContent = 'Link copied'; }, function () { showCopyField(url); });
    } else showCopyField(url);
  }
  function showCopyField(url) {
    var f = document.createElement('input');
    f.className = 'copyField'; f.readOnly = true; f.value = url; f.setAttribute('aria-label', 'Link to this place');
    var a = cardBody.querySelector('.actions');
    a.parentNode.insertBefore(f, a.nextSibling);
    f.focus(); f.select();
  }

  var intro = cardBody.innerHTML;
  $('cardClose').addEventListener('click', function () {
    result.clearLayers(); last = null;
    cardBody.innerHTML = intro; $('cardClose').hidden = true; $('inset').hidden = true;
    $('hint').textContent = 'Tap the map, search a city, or use where you are.';
    history.replaceState(null, '', location.pathname + location.search);
  });

  /* ---------- link with a point: #lat,lon ---------- */
  function fromHash() {
    var m = /^#(-?\d{1,2}(?:\.\d+)?),(-?\d{1,3}(?:\.\d+)?)$/.exec(location.hash);
    if (!m) return;
    var lat = parseFloat(m[1]), lon = parseFloat(m[2]);
    if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return;
    var digits = Math.min(Math.max((m[1].split('.')[1] || '').length, 2), 4);
    choose(lat, lon, { digits: digits, instant: true });
  }
  window.addEventListener('hashchange', fromHash);

  /* ---------- where I am ---------- */
  if ('geolocation' in navigator) {
    var loc = $('locate');
    loc.hidden = false;
    loc.addEventListener('click', function () {
      setStatus('Finding where you are...');
      navigator.geolocation.getCurrentPosition(function (pos) {
        setStatus('');
        // Rounded to 2 decimals (about 1 km) so a shared link does not give away an exact address.
        var lat = Math.round(pos.coords.latitude * 100) / 100, lon = Math.round(pos.coords.longitude * 100) / 100;
        choose(lat, lon, { digits: 2, label: 'where you are' });
      }, function () {
        setStatus('Could not get your location. Search a city or tap the map instead.');
        setTimeout(function () { setStatus(''); }, 3500);
      }, { enableHighAccuracy: false, timeout: 15000, maximumAge: 600000 });
    });
  }

  /* ---------- about panel ---------- */
  function openAbout() { $('about').hidden = false; $('aboutClose').focus(); }
  function closeAbout() { $('about').hidden = true; }
  $('info').addEventListener('click', openAbout);
  $('aboutClose').addEventListener('click', closeAbout);
  $('about').addEventListener('click', function (e) { if (e.target === this) closeAbout(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { closeAbout(); hideResults(); } });
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[data-about]');
    if (a) { e.preventDefault(); openAbout(); }
  });

  /* ---------- city search (offline, GeoNames cities15000; same list as the E17 map) ---------- */
  var q = $('q'), results = $('results');
  var cities = null, countryNames = {}, citiesLoading = null;
  function fold(s) {
    return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
      .replace(/ß/g, 'ss').replace(/[øØ]/g, 'o').replace(/æ/g, 'ae').replace(/œ/g, 'oe')
      .replace(/ł/g, 'l').replace(/đ/g, 'd').replace(/ı/g, 'i').replace(/[‘’'`.\-]/g, ' ')
      .replace(/\s+/g, ' ').trim();
  }
  function loadCities() {
    if (citiesLoading) return citiesLoading;
    citiesLoading = fetch(CITIES).then(function (r) { if (!r.ok) throw new Error('cities'); return r.text(); }).then(function (txt) {
      var out = [];
      txt.split('\n').forEach(function (line) {
        if (!line) return;
        if (line.charAt(0) === '#') {
          if (line.indexOf('#C ') === 0) line.slice(3).split('|').forEach(function (kv) {
            var i = kv.indexOf('='); countryNames[kv.slice(0, i)] = kv.slice(i + 1).trim();
          });
          return;
        }
        var c = line.split('|');
        out.push({ name: c[0], region: c[1], cc: c[2], lat: +c[3], lon: +c[4], pop: +c[5], key: fold(c[0]) });
      });
      cities = out;
      return out;
    });
    return citiesLoading;
  }
  function search(text) {
    var parts = text.split(',');
    var nq = fold(parts[0]);
    var wh = parts.length > 1 ? fold(parts.slice(1).join(' ')) : '';
    if (nq.length < 2) return [];
    var tiers = [[], [], []], limit = 8;
    for (var i = 0; i < cities.length; i++) {
      var c = cities[i], k = c.key, t;
      if (k.indexOf(nq) === 0) t = 0;
      else if (k.indexOf(' ' + nq) >= 0) t = 1;
      else if (nq.length >= 3 && k.indexOf(nq) > 0) t = 2;
      else continue;
      if (wh) {
        var cn = fold(countryNames[c.cc] || ''), rg = fold(c.region);
        if (cn.indexOf(wh) !== 0 && rg.indexOf(wh) !== 0 && c.cc.toLowerCase() !== wh) continue;
      }
      if (tiers[t].length < limit) tiers[t].push(c);
      if (tiers[0].length >= limit) break;
    }
    return tiers[0].concat(tiers[1], tiers[2]).slice(0, limit);
  }
  var active = -1, current = [];
  function hideResults() { results.hidden = true; active = -1; q.setAttribute('aria-expanded', 'false'); }
  function showResults(list, text) {
    current = list; active = -1;
    var html = list.map(function (c, i) {
      var sub = [c.region, countryNames[c.cc] || c.cc].filter(Boolean).join(', ');
      return '<li role="option"><button type="button" data-i="' + i + '">' + esc(c.name) + '<br><small>' + esc(sub) + '</small></button></li>';
    }).join('');
    if (!list.length && text) html = '<li class="note">No city found. Small town? Tap the map instead.</li>';
    else html += '<li class="note">Small town? Tap the map instead.</li>';
    results.innerHTML = html; results.hidden = false; q.setAttribute('aria-expanded', 'true');
  }
  function pick(c) {
    hideResults(); q.value = c.name; q.blur();
    choose(c.lat, c.lon, { digits: 3, label: c.name + ', ' + (countryNames[c.cc] || c.cc) });
  }
  var timer = null;
  function onInput() {
    var text = q.value.trim();
    if (!text) { hideResults(); return; }
    if (!cities) {
      results.innerHTML = '<li class="note">Loading the city list...</li>'; results.hidden = false;
      loadCities().then(onInput, function () { results.innerHTML = '<li class="note">Could not load the city list. Tap the map instead.</li>'; });
      return;
    }
    clearTimeout(timer);
    timer = setTimeout(function () { showResults(search(text), text); }, 80);
  }
  q.addEventListener('focus', function () { loadCities().catch(function () {}); if (q.value.trim()) onInput(); });
  q.addEventListener('input', onInput);
  q.addEventListener('keydown', function (e) {
    var btns = results.querySelectorAll('button');
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (!btns.length) return;
      e.preventDefault();
      active = (active + (e.key === 'ArrowDown' ? 1 : -1) + btns.length) % btns.length;
      btns.forEach(function (b, i) { b.setAttribute('aria-selected', i === active ? 'true' : 'false'); });
      btns[active].scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (current.length) pick(current[active >= 0 ? active : 0]);
    }
  });
  results.addEventListener('click', function (e) {
    var b = e.target.closest('button[data-i]');
    if (b) pick(current[+b.getAttribute('data-i')]);
  });
  document.addEventListener('click', function (e) { if (!results.hidden && !e.target.closest('.search')) hideResults(); });
})();
