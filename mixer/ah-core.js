/* Auto_hostile core v1.2.0
   Shared page-side engine for the Auto_hostile sound pages: DOM and theme helpers,
   canvas sizing, FFT, biquad maths, audio start-up, speaker protection, WAV export
   and saving. DSP that runs inside an AudioWorklet stays in each page, because a
   worklet cannot see this file.
   Canonical copy lives in the Auto_hostile hub; each page carries a copy beside it. */
(function (root) {
  'use strict';
  var AH = { version: '1.2.0' };

  // ---------- page helpers ----------
  AH.$ = function (id) { return document.getElementById(id); };
  AH.css = function (name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); };
  AH.store = {
    get: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set: function (k, v) { try { localStorage.setItem(k, v); } catch (e) { /* storage blocked */ } }
  };
  // Size a canvas to its CSS box at device resolution. Returns [ctx2d, width, height, dpr].
  AH.fit = function (cv) {
    var r = window.devicePixelRatio || 1, w = Math.max(10, Math.round(cv.clientWidth * r)), h = Math.max(10, Math.round(cv.clientHeight * r));
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    return [cv.getContext('2d'), w, h, r];
  };
  // 440 -> "440 Hz", 2500 -> "2.50 kHz", 12500 -> "12.5 kHz"
  AH.fmtHz = function (f) { return f >= 1000 ? (f / 1000).toFixed(f >= 10000 ? 1 : 2) + ' kHz' : f.toFixed(f < 100 ? 1 : 0) + ' Hz'; };

  // ---------- FFT (radix 2, in place; forward uses e^{-i}) ----------
  AH.fft = function (re, im, inverse) {
    var n = re.length, i, j, b, t, len;
    for (i = 1, j = 0; i < n; i++) { for (b = n >> 1; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    for (len = 2; len <= n; len <<= 1) {
      var a = (inverse ? 2 : -2) * Math.PI / len, wr = Math.cos(a), wi = Math.sin(a), h2 = len >> 1;
      for (i = 0; i < n; i += len) {
        var cr = 1, ci = 0;
        for (j = 0; j < h2; j++) {
          var u = i + j, v = u + h2, xr = re[v] * cr - im[v] * ci, xi = re[v] * ci + im[v] * cr;
          re[v] = re[u] - xr; im[v] = im[u] - xi; re[u] += xr; im[u] += xi;
          t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
        }
      }
    }
    if (inverse) for (i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
  };

  // ---------- biquads (RBJ cookbook), normalised [b0, b1, b2, a1, a2] ----------
  AH.biquad = function (type, f, gDb, q, sr) {
    var A = Math.pow(10, gDb / 40), w = 2 * Math.PI * Math.min(Math.max(f, 5), sr * 0.45) / sr, cs = Math.cos(w), sn = Math.sin(w), al = sn / (2 * q), b0, b1, b2, a0, a1, a2;
    if (type === 'pk') { b0 = 1 + al * A; b1 = -2 * cs; b2 = 1 - al * A; a0 = 1 + al / A; a1 = -2 * cs; a2 = 1 - al / A; }
    else if (type === 'bp') { b0 = al; b1 = 0; b2 = -al; a0 = 1 + al; a1 = -2 * cs; a2 = 1 - al; }
    else if (type === 'lp') { b0 = (1 - cs) / 2; b1 = 1 - cs; b2 = b0; a0 = 1 + al; a1 = -2 * cs; a2 = 1 - al; }
    else if (type === 'hp') { b0 = (1 + cs) / 2; b1 = -(1 + cs); b2 = b0; a0 = 1 + al; a1 = -2 * cs; a2 = 1 - al; }
    else {
      var sq = 2 * Math.sqrt(A) * (sn / 2 * Math.SQRT2);
      if (type === 'ls') { b0 = A * ((A + 1) - (A - 1) * cs + sq); b1 = 2 * A * ((A - 1) - (A + 1) * cs); b2 = A * ((A + 1) - (A - 1) * cs - sq); a0 = (A + 1) + (A - 1) * cs + sq; a1 = -2 * ((A - 1) + (A + 1) * cs); a2 = (A + 1) + (A - 1) * cs - sq; }
      else { b0 = A * ((A + 1) + (A - 1) * cs + sq); b1 = -2 * A * ((A - 1) + (A + 1) * cs); b2 = A * ((A + 1) + (A - 1) * cs - sq); a0 = (A + 1) - (A - 1) * cs + sq; a1 = 2 * ((A - 1) - (A + 1) * cs); a2 = (A + 1) - (A - 1) * cs - sq; }
    }
    return [b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0];
  };
  // Complex response [re, im] of a chain of biquads at angular frequency w (radians per sample).
  AH.response = function (coefs, w) {
    var re = 1, im = 0, c1 = Math.cos(w), s1 = Math.sin(w), c2 = Math.cos(2 * w), s2 = Math.sin(2 * w);
    for (var j = 0; j < coefs.length; j++) {
      var c = coefs[j], nr = c[0] + c[1] * c1 + c[2] * c2, ni = -(c[1] * s1 + c[2] * s2), dr = 1 + c[3] * c1 + c[4] * c2, di = -(c[3] * s1 + c[4] * s2);
      var dd = dr * dr + di * di, hr = (nr * dr + ni * di) / dd, hi = (ni * dr - nr * di) / dd, t = re * hr - im * hi;
      im = re * hi + im * hr; re = t;
    }
    return [re, im];
  };

  // ---------- audio ----------
  // Load worklet source text as a module. Throws if the browser has no AudioWorklet.
  AH.loadWorklet = function (ctx, src) {
    if (!ctx.audioWorklet) return Promise.reject(new Error('no AudioWorklet'));
    return ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
  };
  // Speaker protection: a fast limiter that can be switched in and out.
  // Connect your volume node to .input and .output to the destination.
  AH.protect = function (ctx, opts) {
    opts = opts || {};
    var input = ctx.createGain(), comp = ctx.createDynamicsCompressor(), output = ctx.createGain(), on = opts.on !== false;
    comp.threshold.value = opts.threshold != null ? opts.threshold : -8; comp.knee.value = 2; comp.ratio.value = 20; comp.attack.value = 0.001; comp.release.value = 0.15;
    function route() { input.disconnect(); comp.disconnect(); if (on) { input.connect(comp); comp.connect(output); } else input.connect(output); }
    route();
    return { input: input, output: output, set: function (v) { on = !!v; route(); }, get on() { return on; } };
  };

  // ---------- files ----------
  // Join recorded blocks into one Float32Array.
  AH.concat = function (blocks) {
    var n = 0, i; for (i = 0; i < blocks.length; i++) n += blocks[i].length;
    var out = new Float32Array(n), o = 0; for (i = 0; i < blocks.length; i++) { out.set(blocks[i], o); o += blocks[i].length; }
    return out;
  };
  // 16-bit PCM WAV from one Float32Array per channel (all the same length).
  AH.wav = function (chans, sr) {
    var nc = chans.length, n = chans[0].length, by = n * nc * 2, buf = new ArrayBuffer(44 + by), v = new DataView(buf);
    var ws = function (o, s) { for (var i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    ws(0, 'RIFF'); v.setUint32(4, 36 + by, true); ws(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, nc, true);
    v.setUint32(24, sr, true); v.setUint32(28, sr * nc * 2, true); v.setUint16(32, nc * 2, true); v.setUint16(34, 16, true); ws(36, 'data'); v.setUint32(40, by, true);
    var o = 44; for (var i = 0; i < n; i++) for (var c = 0; c < nc; c++) { v.setInt16(o, Math.max(-1, Math.min(1, chans[c][i])) * 32767, true); o += 2; }
    return new Blob([buf], { type: 'audio/wav' });
  };
  // Save a file: through the page's downloads capability when it has one, else a plain link.
  // Resolves to 'saved', 'cancelled', 'linked' (link clicked; may not arrive inside a frame) or 'failed'.
  AH.save = async function (blob, name) {
    try {
      var dl = root.claude && root.claude.use ? await root.claude.use('downloads') : null;
      if (dl) { await dl.save({ filename: name, data: blob }); return 'saved'; }
    } catch (e) { if (e && e.code === 'declined') return 'cancelled'; }
    try { var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); return 'linked'; }
    catch (e) { return 'failed'; }
  };
  AH.stamp = function () { return new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-'); };

  // ---------- v1.1: colour map for spectrograms (0..1 -> dark, amber, white) ----------
  AH.scCol = function (v) { v = Math.max(0, Math.min(1, v)); var a = Math.min(1, v * 1.6), b = Math.max(0, (v - 0.6) / 0.4); return [16 + 226 * a + 13 * b, 22 + 160 * a + 73 * b, 25 + 25 * a + 205 * b]; };

  // ---------- v1.1: round spectrum views ----------
  // AH.views.round(g, W, H, dpr, mode, o) draws mode 1 radial, 2 octave spiral, 3 circular spectrogram.
  // o: { lvl(f) and lvlR(fa, fb) -> 0..1, lo, hi (Hz), labels(n) -> [Hz], fk(f) -> text,
  //      phase (0..1 within the turn, mode 3), state {} kept between frames (mode 3) }
  AH.views = {
    round: function (g, W, H, dpr, mode, o) {
      var tr = AH.css('--trace') || '#f2b632', lab = AH.css('--lab') || '#8f9ca3', cx = W / 2, cy = H / 2, R = Math.min(W, H) / 2 - 22 * dpr, L2 = Math.log2(o.hi / o.lo), lo = o.lo;
      g.font = (11 * dpr) + 'px system-ui,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      var k, a, r, x, y, f, f2;
      if (mode === 1) { // radial: angle = log frequency, radius = level
        var r0 = R * 0.22;
        g.strokeStyle = 'rgba(255,255,255,.08)'; g.lineWidth = dpr; [0.25, 0.5, 0.75, 1].forEach(function (q) { g.beginPath(); g.arc(cx, cy, r0 + (R - r0) * q, 0, 2 * Math.PI); g.stroke(); });
        o.labels(10).forEach(function (f) { var a = -Math.PI / 2 + 2 * Math.PI * Math.log2(f / lo) / L2; g.strokeStyle = 'rgba(255,255,255,.08)'; g.beginPath(); g.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); g.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R); g.stroke(); g.fillStyle = lab; g.fillText(o.fk(f), cx + Math.cos(a) * (R + 12 * dpr), cy + Math.sin(a) * (R + 12 * dpr)); });
        g.beginPath(); var N = Math.max(1440, Math.round(2 * Math.PI * R));
        for (k = 0; k <= N; k++) { var p = k / N; f = lo * Math.pow(2, p * L2); f2 = lo * Math.pow(2, (k + 1) / N * L2); a = -Math.PI / 2 + 2 * Math.PI * p; r = r0 + (R - r0) * o.lvlR(f, f2); x = cx + Math.cos(a) * r; y = cy + Math.sin(a) * r; k ? g.lineTo(x, y) : g.moveTo(x, y); }
        g.globalAlpha = 0.2; g.fillStyle = tr; g.fill(); g.globalAlpha = 1; g.strokeStyle = tr; g.lineWidth = 1.5 * dpr; g.stroke();
        g.strokeStyle = 'rgba(255,255,255,.3)'; g.beginPath(); g.arc(cx, cy, r0, 0, 2 * Math.PI); g.stroke(); return;
      }
      if (mode === 2) { // octave spiral: one turn per octave from C0, level pushes outwards
        var C0 = 16.352, o0 = Math.log2(lo / C0), o1 = Math.log2(o.hi / C0), rs = R * 0.12, step = (R - rs) / (o1 - o0 + 0.6), NM = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'], oc;
        for (k = 0; k < 12; k++) { a = -Math.PI / 2 + 2 * Math.PI * k / 12; g.strokeStyle = 'rgba(255,255,255,' + (k === 0 || k === 9 ? '.16' : '.06') + ')'; g.lineWidth = dpr; g.beginPath(); g.moveTo(cx + Math.cos(a) * rs, cy + Math.sin(a) * rs); g.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R); g.stroke(); g.fillStyle = lab; g.fillText(NM[k], cx + Math.cos(a) * (R + 12 * dpr), cy + Math.sin(a) * (R + 12 * dpr)); }
        g.strokeStyle = 'rgba(255,255,255,.12)'; g.beginPath(); for (oc = o0; oc <= o1; oc += 1 / 96) { a = -Math.PI / 2 + 2 * Math.PI * oc; r = rs + (oc - o0) * step; x = cx + Math.cos(a) * r; y = cy + Math.sin(a) * r; oc === o0 ? g.moveTo(x, y) : g.lineTo(x, y); } g.stroke();
        g.beginPath(); var first = true, so = 1 / 480;
        for (oc = o0; oc <= o1; oc += so) { f = C0 * Math.pow(2, oc); f2 = C0 * Math.pow(2, oc + so); a = -Math.PI / 2 + 2 * Math.PI * oc; r = rs + (oc - o0) * step + o.lvlR(f, f2) * step * 1.5; x = cx + Math.cos(a) * r; y = cy + Math.sin(a) * r; first ? g.moveTo(x, y) : g.lineTo(x, y); first = false; }
        g.strokeStyle = tr; g.lineWidth = 1.5 * dpr; g.stroke();
        g.fillStyle = lab; g.textAlign = 'left'; g.fillText(o.fk(lo) + ' Hz in the centre, each turn one octave up', 8 * dpr, 12 * dpr); return;
      }
      // circular spectrogram: angle = time within one turn, radius = log frequency, brightness = level
      var st = o.state, Sz = Math.round(2 * R), rc = R * 0.1, i;
      if (!st.img || st.size !== Sz) { st.size = Sz; st.img = g.createImageData(Sz, Sz); var dd = st.img.data; for (i = 0; i < dd.length; i += 4) { dd[i] = 16; dd[i + 1] = 22; dd[i + 2] = 25; dd[i + 3] = 255; } st.last = -1; }
      var ph = o.phase, d = st.img.data, c = Sz / 2, a0 = st.last == null || st.last < 0 ? ph : st.last, a1 = ph;
      if (a1 < a0) a1 += 1; if (a1 - a0 > 0.25) a0 = a1 - 0.25;
      var cols = []; for (var ri = 0; ri <= Math.ceil(R - rc); ri++) { r = rc + ri; f = lo * Math.pow(2, (r - rc) / (R - rc) * L2); cols.push(AH.scCol(o.lvl(f))); }
      var steps = Math.max(1, Math.ceil((a1 - a0) * 2 * Math.PI * R * 1.5));
      for (k = 0; k <= steps; k++) { a = -Math.PI / 2 + 2 * Math.PI * (a0 + (a1 - a0) * k / steps); var ca = Math.cos(a), sa = Math.sin(a); for (ri = 0; ri < cols.length; ri++) { r = rc + ri; x = Math.round(c + ca * r); y = Math.round(c + sa * r); if (x < 0 || y < 0 || x >= Sz || y >= Sz) continue; var q = (y * Sz + x) * 4, col = cols[ri]; d[q] = col[0]; d[q + 1] = col[1]; d[q + 2] = col[2]; } }
      st.last = ph;
      g.putImageData(st.img, Math.round(cx - c), Math.round(cy - c));
      g.save(); g.beginPath(); g.rect(0, 0, W, H); g.arc(cx, cy, R, 0, 2 * Math.PI, true); g.clip('evenodd'); g.fillStyle = AH.css('--scope') || '#101619'; g.fillRect(0, 0, W, H); g.restore();
      g.strokeStyle = 'rgba(255,255,255,.12)'; g.lineWidth = dpr;
      o.labels(4).forEach(function (f) { var r = rc + (R - rc) * Math.log2(f / lo) / L2; g.beginPath(); g.arc(cx, cy, r, 0, 2 * Math.PI); g.stroke(); g.fillStyle = lab; g.textAlign = 'left'; g.fillText(o.fk(f), cx + 3 * dpr, cy - r - 6 * dpr); });
      var ah = -Math.PI / 2 + 2 * Math.PI * ph; g.strokeStyle = '#ffffff'; g.lineWidth = 1.5 * dpr; g.beginPath(); g.moveTo(cx + Math.cos(ah) * rc, cy + Math.sin(ah) * rc); g.lineTo(cx + Math.cos(ah) * R, cy + Math.sin(ah) * R); g.stroke();
      g.fillStyle = lab; g.textAlign = 'center'; g.fillText('start of turn', cx, cy - R - 10 * dpr);
    }
  };

  // ---------- v1.1: pulse and shape (the loudness rhythm of a sound) ----------
  AH.pulse = {
    // e: loudness envelope (RMS, linear) of the last ~10 s, r: its rate per second.
    analyse: function (e, r) {
      if (e.length < r * 2) return null;
      var DS = Math.max(1, Math.round(r / 90)), m = Math.floor(e.length / DS), x = new Float32Array(m), i, j, L;
      for (i = 0; i < m; i++) { var s = 0; for (j = 0; j < DS; j++) s += e[i * DS + j]; x[i] = s / DS; }
      var fr = r / DS, db = Array.from(x, function (v) { return Math.max(-90, 20 * Math.log10(v + 1e-9)); }), so = db.slice().sort(function (a, b) { return a - b; });
      var p10 = so[Math.floor(m * 0.1)], p90 = so[Math.floor(m * 0.9)], swing = p90 - p10, top = so[Math.floor(m * 0.98)];
      if (top < -70) return { silent: 1 };
      var mu = 0; for (i = 0; i < m; i++) mu += x[i]; mu /= m; var d = Array.from(x, function (v) { return v - mu; }), e0 = 0; for (i = 0; i < m; i++) e0 += d[i] * d[i];
      var L0 = Math.max(2, Math.round(0.08 * fr)), L1 = Math.min(Math.floor(m / 2), Math.round(4 * fr)), ac = new Float32Array(L1 + 2);
      for (L = L0; L <= L1 + 1; L++) { var s2 = 0; for (i = 0; i + L < m; i++) s2 += d[i] * d[i + L]; ac[L] = e0 > 0 ? s2 / e0 * m / (m - L) : 0; }
      var best = 0; for (L = L0 + 1; L <= L1; L++) if (ac[L] > ac[L - 1] && ac[L] >= ac[L + 1] && ac[L] > best) best = ac[L];
      var P = 0, pr = 0;
      if (best > 0.25) for (L = L0 + 1; L <= L1; L++) if (ac[L] > ac[L - 1] && ac[L] >= ac[L + 1] && ac[L] >= 0.85 * best) { var a = ac[L - 1], b = ac[L], c = ac[L + 1], dd = a - 2 * b + c; P = (L + (dd !== 0 ? 0.5 * (a - c) / dd : 0)) / fr; pr = b; break; }
      if (P) { // refine: measure k repeats at full time resolution and divide by k
        var ef = e.length, km = Math.max(1, Math.floor(Math.min(4.5, ef / r / 2) / P)), mu2 = 0; for (i = 0; i < ef; i++) mu2 += e[i]; mu2 /= ef;
        var df = Array.from(e, function (v) { return v - mu2; }), acf = function (L) { var s3 = 0; for (var i = 0; i + L < ef; i++) s3 += df[i] * df[i + L]; return s3 / (ef - L); };
        var c0 = Math.round(km * P * r), bl = c0, bv = -Infinity, span = Math.ceil(km * 2 + 3);
        for (L = c0 - span; L <= c0 + span; L++) { if (L < 1 || L >= ef) continue; var v = acf(L); if (v > bv) { bv = v; bl = L; } }
        var a1 = acf(bl - 1), c1 = acf(bl + 1), d1 = a1 - 2 * bv + c1, off = d1 !== 0 ? Math.max(-0.5, Math.min(0.5, 0.5 * (a1 - c1) / d1)) : 0, Pr = (bl + off) / (km * r);
        if (Math.abs(Pr - P) / P < 0.05) P = Pr;
      }
      var mid = (p10 + p90) / 2, on = [], armed = 0, gap = P ? 0.4 * P * fr : 0.05 * fr;
      for (i = 1; i < m; i++) { if (db[i] < mid - 1) armed = 1; if (armed && db[i - 1] < mid && db[i] >= mid && (!on.length || i - on[on.length - 1] > gap)) { on.push(i); armed = 0; } }
      var iv = []; for (i = 1; i < on.length; i++) iv.push((on[i] - on[i - 1]) / fr);
      var im = iv.length ? iv.reduce(function (a, b) { return a + b; }) / iv.length : 0, isd = iv.length ? Math.sqrt(iv.reduce(function (a, b) { return a + (b - im) * (b - im); }, 0) / iv.length) : 0;
      var F = [], A = [], hw = new Float32Array(m); for (i = 0; i < m; i++) hw[i] = d[i] * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / (m - 1)));
      for (var f = 0.1; f <= Math.min(20.0001, fr * 0.45); f *= 1.012) { var cc = 2 * Math.cos(2 * Math.PI * f / fr), q1 = 0, q2 = 0; for (i = 0; i < m; i++) { var q0 = hw[i] + cc * q1 - q2; q2 = q1; q1 = q0; } F.push(f); A.push(Math.sqrt(Math.max(0, q1 * q1 + q2 * q2 - cc * q1 * q2))); }
      var kind = swing < 3 ? 'steady' : (P && pr > 0.5 && (!iv.length || isd / im < 0.15)) ? 'pulsing' : (P && pr > 0.3) ? 'loosely pulsing' : 'irregular';
      return { P: P, pr: pr, swing: swing, top: top, on: on.map(function (i) { return i / fr; }), dur: m / fr, spread: im ? isd / im : 0, count: on.length, F: F, A: A, kind: kind, db: db, fr: fr };
    },
    text: function (R) {
      if (!R) return 'Collecting a couple of seconds of sound…'; if (R.silent) return 'Silent: nothing to analyse.';
      var sw = 'loudness swings ' + R.swing.toFixed(0) + ' dB';
      if (R.kind === 'steady') return 'Steady: no pulse (' + sw + ').';
      if (!R.P) return 'Irregular: no repeating period found (' + sw + ').';
      var per = R.P < 1 ? (R.P * 1000).toFixed(0) + ' ms' : R.P.toFixed(3) + ' s';
      return (R.kind === 'pulsing' ? 'Pulsing' : R.kind === 'loosely pulsing' ? 'Loosely pulsing' : 'Irregular, with a weak period') + ': repeats every ' + per + ' (' + (1 / R.P).toFixed(2) + ' per second, ' + (60 / R.P).toFixed(1) + ' per minute), match ' + Math.round(R.pr * 100) + '%' + (R.count > 2 ? ', spacing varies ±' + Math.round(R.spread * 100) + '%' : '') + '; ' + sw + '.';
    },
    // The spectrogram turn for a period: whole periods, at least 0.25 s. null when longer than 8 s.
    turn: function (P) { var T = P, k = 1; while (T * k < 0.25) k++; T *= k; return T > 8 ? null : { T: T, k: k }; },
    // Loudness over the last 10 s. e as for analyse; opts.left / opts.right are the axis words.
    drawEnv: function (cv, e, r, R, opts) {
      var z = AH.fit(cv), g = z[0], w = z[1], h = z[2], s = z[3], N = e.length, lab = AH.css('--lab') || '#8f9ca3', i, x;
      g.fillStyle = AH.css('--scope') || '#101619'; g.fillRect(0, 0, w, h); g.font = (11 * s) + 'px system-ui,sans-serif'; if (N < 2) return;
      var db = Array.from(e, function (v) { return 20 * Math.log10(v + 1e-9); }), top = -200; for (i = 0; i < N; i++) if (db[i] > top) top = db[i];
      var lo = top - 48, Y = function (v) { return 4 * s + (1 - (Math.max(lo, v) - lo) / 48) * (h - 18 * s); };
      g.strokeStyle = 'rgba(255,255,255,.08)'; g.lineWidth = s; for (i = 0; i <= 4; i++) { var y = Y(top - i * 12); g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
      var x0 = w - N / (r * 10) * w;
      if (R && R.P) { g.strokeStyle = 'rgba(92,200,214,.55)'; R.on.forEach(function (t) { var x = x0 + (t / R.dur) * (w - x0); g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h - 14 * s); g.stroke(); }); }
      g.fillStyle = AH.css('--trace') || '#f2b632';
      for (x = Math.max(0, Math.floor(x0)); x < w; x++) { var a = Math.floor((x - x0) / (w - x0) * N), b = Math.max(a + 1, Math.floor((x + 1 - x0) / (w - x0) * N)), mx = -200, mn = 200; for (i = a; i < b && i < N; i++) { mx = Math.max(mx, db[i]); mn = Math.min(mn, db[i]); } if (mx > -200) g.fillRect(x, Y(mx), 1, Math.max(s, Y(mn) - Y(mx) + s)); }
      g.fillStyle = lab; g.textBaseline = 'bottom'; g.textAlign = 'left'; g.fillText(opts.left, 4 * s, h - 2 * s); g.textAlign = 'right';
      g.fillText(w < 520 * s ? opts.right : opts.right + ' · top ' + top.toFixed(0) + ' dBFS, lines every 12 dB' + (R && R.P ? ' · blue: each pulse' : ''), w - 4 * s, h - 2 * s);
    },
    // How often the loudness rises and falls (0.1 to 20 per second).
    drawMod: function (cv, R) {
      var z = AH.fit(cv), g = z[0], w = z[1], h = z[2], s = z[3], lab = AH.css('--lab') || '#8f9ca3', tr = AH.css('--trace') || '#f2b632', cool = AH.css('--cool') || '#5cc8d6';
      g.fillStyle = AH.css('--scope') || '#101619'; g.fillRect(0, 0, w, h); g.font = (11 * s) + 'px system-ui,sans-serif'; if (!R || !R.F) return;
      var mx = 0; R.A.forEach(function (v) { if (v > mx) mx = v; }); mx = mx || 1;
      var X = function (f) { return Math.log(f / 0.1) / Math.log(200) * w; }, Y = function (a) { return h - 16 * s - (a / mx) * (h - 24 * s); };
      g.strokeStyle = 'rgba(255,255,255,.08)'; g.lineWidth = s; g.fillStyle = lab; g.textAlign = 'center'; g.textBaseline = 'bottom';
      [[0.25, '0.25'], [0.5, '0.5'], [1, '1'], [2, '2'], [4, '4'], [8, '8'], [16, '16 per s']].forEach(function (q) { g.beginPath(); g.moveTo(X(q[0]), 0); g.lineTo(X(q[0]), h - 14 * s); g.stroke(); g.fillText(q[1], Math.min(w - 30 * s, X(q[0])), h - 2 * s); });
      var path = function () { g.beginPath(); R.F.forEach(function (f, i) { var x = X(f), y = Y(R.A[i]); i ? g.lineTo(x, y) : g.moveTo(x, y); }); };
      path(); g.lineTo(w, h - 16 * s); g.lineTo(0, h - 16 * s); g.closePath(); g.globalAlpha = 0.25; g.fillStyle = tr; g.fill(); g.globalAlpha = 1;
      path(); g.strokeStyle = tr; g.lineWidth = 1.5 * s; g.stroke();
      if (R.P && 1 / R.P >= 0.1 && 1 / R.P <= 20) { var x = X(1 / R.P); g.strokeStyle = cool; g.setLineDash([4 * s, 3 * s]); g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h - 16 * s); g.stroke(); g.setLineDash([]); g.fillStyle = cool; g.textAlign = x > w * 0.7 ? 'right' : 'left'; g.textBaseline = 'top'; g.fillText((1 / R.P).toFixed(2) + ' per s', x + (x > w * 0.7 ? -4 : 4) * s, 3 * s); }
    }
  };

  // ---------- v1.2: speaker protection, the same everywhere ----------
  // Self-contained on purpose (no outside names), so a page can put its source inside an
  // AudioWorklet: `const ahProtector = ${AH.protector.toString()};`.
  // Chain: 30 Hz high-pass, a limiter that holds sustained level to about -16 dBFS RMS,
  // a soft ceiling at about -3 dBFS, and a half-second fade-in from the first sample.
  AH.protector = function (sr) {
    var w = 2 * Math.PI * 30 / sr, cs = Math.cos(w), al = Math.sin(w) / (2 * 0.707), a0 = 1 + al;
    var H = [(1 + cs) / 2 / a0, -(1 + cs) / a0, (1 + cs) / 2 / a0, -2 * cs / a0, (1 - al) / a0];
    var z = new Float64Array(4), ms = 0, gl = 1, fade = 0, RT = 0.158, PC = 0.7;
    var kms = 1 - Math.exp(-1 / (0.25 * sr)), ka = 1 - Math.exp(-1 / (0.05 * sr)), kr = 1 - Math.exp(-1 / (1.5 * sr)), kf = 1 / (0.5 * sr);
    var lim = function (x) { var a = Math.abs(x); return a < 0.8 ? x : Math.sign(x) * (0.8 + 0.2 * Math.tanh((a - 0.8) / 0.2)); };
    return {
      process: function (L, R, n) {
        for (var i = 0; i < n; i++) {
          var a = L[i], b = R[i], y;
          y = H[0] * a + z[0]; z[0] = H[1] * a - H[3] * y + z[1]; z[1] = H[2] * a - H[4] * y; a = y;
          y = H[0] * b + z[2]; z[2] = H[1] * b - H[3] * y + z[3]; z[3] = H[2] * b - H[4] * y; b = y;
          ms += (Math.max(a * a, b * b) - ms) * kms;
          var tg = Math.min(1, RT / Math.sqrt(ms + 1e-12));
          gl += (tg - gl) * (tg < gl ? ka : kr);
          fade = Math.min(1, fade + kf);
          var g = gl * fade;
          L[i] = PC * lim(a * g / PC); R[i] = PC * lim(b * g / PC);
        }
      },
      clear: function () { z.fill(0); },
      reset: function () { z.fill(0); ms = 0; gl = 1; fade = 0; }
    };
  };
  // A protection stage for a page's audio graph. Resolves to { input, output, set(on), on }.
  // Connect your volume node to .input and .output to the destination.
  AH.protect = async function (ctx, opts) {
    opts = opts || {};
    var on = opts.on !== false, node, send;
    try {
      if (!AH._protLoaded || AH._protLoaded.ctx !== ctx) {
        await AH.loadWorklet(ctx, 'const ahProtector = ' + AH.protector.toString() + ';\n' +
          "registerProcessor('ah-protect', class extends AudioWorkletProcessor { constructor() { super(); this.p = ahProtector(sampleRate); this.on = true; this.port.onmessage = (e) => { this.on = !!e.data.on; }; }" +
          ' process(i, o) { const a = i[0], q = o[0]; if (!a || !a.length) { q[0].fill(0); q[1].fill(0); return true; } q[0].set(a[0]); q[1].set(a[1] || a[0]); if (this.on) this.p.process(q[0], q[1], q[0].length); return true; } });');
        AH._protLoaded = { ctx: ctx };
      }
      node = new AudioWorkletNode(ctx, 'ah-protect', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2], channelCount: 2, channelCountMode: 'explicit' });
      send = function () { node.port.postMessage({ on: on }); };
    } catch (e) { // no AudioWorklet: the same chain on the main thread
      var p = AH.protector(ctx.sampleRate);
      node = ctx.createScriptProcessor(1024, 2, 2);
      node.onaudioprocess = function (ev) { var ib = ev.inputBuffer, ob = ev.outputBuffer, L = ob.getChannelData(0), R = ob.getChannelData(1); L.set(ib.getChannelData(0)); R.set(ib.numberOfChannels > 1 ? ib.getChannelData(1) : ib.getChannelData(0)); if (on) p.process(L, R, L.length); };
      send = function () {};
    }
    send();
    return { input: node, output: node, set: function (v) { on = !!v; send(); }, get on() { return on; } };
  };

  // ---------- v1.2: lossless files ----------
  var CRC8T = new Uint8Array(256), CRC16T = new Uint16Array(256), CRC32T = new Int32Array(256);
  (function () { for (var i = 0; i < 256; i++) { var c = i, j; for (j = 0; j < 8; j++) c = (c & 0x80) ? ((c << 1) ^ 0x07) & 255 : (c << 1) & 255; CRC8T[i] = c;
    c = i << 8; for (j = 0; j < 8; j++) c = (c & 0x8000) ? ((c << 1) ^ 0x8005) & 0xffff : (c << 1) & 0xffff; CRC16T[i] = c;
    c = i; for (j = 0; j < 8; j++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1); CRC32T[i] = c; } })();
  AH.crc32 = function (u) { var c = -1; for (var i = 0; i < u.length; i++) c = CRC32T[(c ^ u[i]) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
  function MD5() {
    var S = [7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21];
    var K = new Int32Array(64); for (var i = 0; i < 64; i++) K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) | 0;
    var h = new Int32Array([0x67452301, 0xefcdab89 | 0, 0x98badcfe | 0, 0x10325476]), blk = new Uint8Array(64), bl = 0, len = 0, M = new Int32Array(16);
    function chunk(b) {
      for (var j = 0; j < 16; j++) M[j] = b[j * 4] | (b[j * 4 + 1] << 8) | (b[j * 4 + 2] << 16) | (b[j * 4 + 3] << 24);
      var a = h[0], bb = h[1], c = h[2], d = h[3];
      for (var i = 0; i < 64; i++) { var f, g;
        if (i < 16) { f = (bb & c) | (~bb & d); g = i; } else if (i < 32) { f = (d & bb) | (~d & c); g = (5 * i + 1) & 15; } else if (i < 48) { f = bb ^ c ^ d; g = (3 * i + 5) & 15; } else { f = c ^ (bb | ~d); g = (7 * i) & 15; }
        var t = d; d = c; c = bb; var x = (a + f + K[i] + M[g]) | 0; bb = (bb + ((x << S[i]) | (x >>> (32 - S[i])))) | 0; a = t; }
      h[0] = (h[0] + a) | 0; h[1] = (h[1] + bb) | 0; h[2] = (h[2] + c) | 0; h[3] = (h[3] + d) | 0;
    }
    this.update = function (u) { for (var i = 0; i < u.length; i++) { blk[bl++] = u[i]; if (bl === 64) { chunk(blk); bl = 0; } } len += u.length; };
    this.digest = function () { var bits = len * 8, pad = new Uint8Array(((bl < 56) ? 56 - bl : 120 - bl) + 8); pad[0] = 0x80;
      var lo = bits >>> 0, hi = Math.floor(bits / 4294967296) >>> 0, p = pad.length - 8; for (var i = 0; i < 4; i++) { pad[p + i] = (lo >>> (8 * i)) & 255; pad[p + 4 + i] = (hi >>> (8 * i)) & 255; }
      this.update(pad); var o = new Uint8Array(16); for (i = 0; i < 4; i++) for (var j = 0; j < 4; j++) o[i * 4 + j] = (h[i] >>> (8 * j)) & 255; return o; };
  }
  function BitW() {
    var o = new Uint8Array(1 << 16), p = 0, acc = 0, an = 0;
    function room(n) { if (p + n > o.length) { var x = new Uint8Array(Math.max(o.length * 2, p + n + 1024)); x.set(o.subarray(0, p)); o = x; } }
    this.bits = function (v, n) { if (p + 8 > o.length) room(64); acc = (acc << n) | v; an += n; while (an >= 8) { an -= 8; o[p++] = (acc >>> an) & 255; } acc &= (1 << an) - 1; }; // n <= 24
    this.big = function (v, n) { while (n > 24) { n -= 24; this.bits(Math.floor(v / Math.pow(2, n)) % 16777216, 24); } this.bits(v % Math.pow(2, n), n); };
    this.zeros = function (n) { while (n >= 24) { this.bits(0, 24); n -= 24; } if (n) this.bits(0, n); };
    this.align = function () { if (an) this.bits(0, 8 - an); };
    this.pos = function () { return p; };
    this.bytes = function () { return o.subarray(0, p); };
    this.room = room;
  }
  var FLAC_SR = { 88200: 1, 176400: 2, 192000: 3, 8000: 4, 16000: 5, 22050: 6, 24000: 7, 32000: 8, 44100: 9, 48000: 10, 96000: 11 };
  // Float samples (-1..1) to integers of the given bit depth.
  AH.toInt = function (f32, bps) { var s = Math.pow(2, bps - 1) - 1, I = new Int32Array(f32.length); for (var i = 0; i < f32.length; i++) { var v = f32[i]; v = v > 1 ? 1 : v < -1 ? -1 : v; I[i] = Math.round(v * s); } return I; };
  // FLAC file from one Int32Array per channel (1 to 8 channels, 16 or 24 bits). Fixed predictors 0-4,
  // Rice coding, MD5 of the audio. progress(0..1) is called while it works. Resolves to a Uint8Array.
  AH.flac = async function (chans, sr, bps, progress) {
    var nc = chans.length, N = chans[0].length, BS = 4096, B = bps / 8, mask = bps === 32 ? -1 : (1 << bps) - 1, i, k, ch;
    var md5 = new MD5(), mb = new Uint8Array(BS * B * nc), W = new BitW(), minF = 1e9, maxF = 0;
    [0x66, 0x4C, 0x61, 0x43].forEach(function (b) { W.bits(b, 8); });
    W.bits(0x80, 8); W.bits(34, 24);
    var si = W.pos(); for (k = 0; k < 34; k++) W.bits(0, 8);
    var R = [0, 1, 2, 3, 4].map(function () { return new Int32Array(BS); }), nfr = Math.ceil(N / BS), ssc = bps === 16 ? 4 : 6;
    for (var fr = 0; fr < nfr; fr++) {
      var s0 = fr * BS, n = Math.min(BS, N - s0), q = 0;
      for (i = 0; i < n; i++) for (ch = 0; ch < nc; ch++) { var v = chans[ch][s0 + i]; for (k = 0; k < B; k++) mb[q++] = (v >> (8 * k)) & 255; }
      md5.update(mb.subarray(0, q));
      var fs = W.pos(); W.room(n * nc * 4 + 64);
      W.bits(0xFFF8, 16);
      var bsc = n === BS ? 12 : 7, src = FLAC_SR[sr] || 0, srx = 0;
      if (!src) { if (sr % 1000 === 0 && sr / 1000 < 256) { src = 12; srx = 1; } else if (sr < 65536) { src = 13; srx = 2; } }
      W.bits(bsc, 4); W.bits(src, 4); W.bits(nc - 1, 4); W.bits(ssc, 3); W.bits(0, 1);
      if (fr < 0x80) W.bits(fr, 8);
      else { var nb = fr < 0x800 ? 2 : fr < 0x10000 ? 3 : fr < 0x200000 ? 4 : fr < 0x4000000 ? 5 : 6, lead = [0, 0, 0xC0, 0xE0, 0xF0, 0xF8, 0xFC][nb];
        W.bits(lead | (fr >>> (6 * (nb - 1))), 8); for (var c = nb - 2; c >= 0; c--) W.bits(0x80 | ((fr >>> (6 * c)) & 63), 8); }
      if (bsc === 7) W.bits(n - 1, 16);
      if (srx === 1) W.bits(sr / 1000, 8); else if (srx === 2) W.bits(sr, 16);
      var hb = W.bytes(), crc = 0; for (i = fs; i < W.pos(); i++) crc = CRC8T[crc ^ hb[i]]; W.bits(crc, 8);
      for (ch = 0; ch < nc; ch++) {
        var x = chans[ch].subarray(s0, s0 + n), allSame = true;
        for (i = 1; i < n; i++) if (x[i] !== x[0]) { allSame = false; break; }
        if (allSame) { W.bits(0, 8); W.bits(x[0] & mask, bps); continue; }
        var best = 0, bestS = Infinity, lim = Math.min(4, n - 1), o, r, e, sum;
        for (o = 0; o <= lim; o++) { r = R[o]; sum = 0;
          for (i = o; i < n; i++) {
            if (o === 0) e = x[i]; else if (o === 1) e = x[i] - x[i - 1]; else if (o === 2) e = x[i] - 2 * x[i - 1] + x[i - 2];
            else if (o === 3) e = x[i] - 3 * x[i - 1] + 3 * x[i - 2] - x[i - 3]; else e = x[i] - 4 * x[i - 1] + 6 * x[i - 2] - 4 * x[i - 3] + x[i - 4];
            r[i] = e; sum += e < 0 ? -e : e; }
          if (sum < bestS) { bestS = sum; best = o; } }
        r = R[best]; var plan = null, planBits = Infinity, a, b, u, pi;
        for (var po = 0; po <= 8; po++) {
          var parts = 1 << po; if (n % parts || (n >> po) <= best) break;
          var ps = n >> po, bits = 0, ks = [];
          for (pi = 0; pi < parts; pi++) { a = pi === 0 ? best : pi * ps; b = (pi + 1) * ps; var su = 0;
            for (i = a; i < b; i++) { u = r[i] < 0 ? -2 * r[i] - 1 : 2 * r[i]; su += u; }
            var cnt = b - a, bk = 0, bb = Infinity;
            for (var kk = 0; kk <= 30; kk++) { var est = cnt * (kk + 1) + su / Math.pow(2, kk); if (est < bb) { bb = est; bk = kk; } else if (kk > bk + 2) break; }
            ks.push(bk); bits += bb + 5; }
          if (bits < planBits) { planBits = bits; plan = { po: po, ks: ks, ps: ps }; } }
        if (!plan || planBits + best * bps > n * bps) { W.bits(2, 8); for (i = 0; i < n; i++) W.bits(x[i] & mask, bps); }
        else {
          W.bits(0, 1); W.bits(8 | best, 6); W.bits(0, 1);
          for (i = 0; i < best; i++) W.bits(x[i] & mask, bps);
          W.bits(1, 2); W.bits(plan.po, 4);
          for (pi = 0; pi < plan.ks.length; pi++) { var k2 = plan.ks[pi], m = Math.pow(2, k2); a = pi === 0 ? best : pi * plan.ps; b = (pi + 1) * plan.ps;
            W.bits(k2, 5); W.room((b - a) * 8 + 64);
            for (i = a; i < b; i++) { u = r[i] < 0 ? -2 * r[i] - 1 : 2 * r[i]; var qq = Math.floor(u / m); W.zeros(qq); W.bits(1, 1); if (k2) W.big(u - qq * m, k2); } }
        }
      }
      W.align();
      var fb = W.bytes(), c16 = 0; for (i = fs; i < W.pos(); i++) c16 = ((c16 << 8) & 0xffff) ^ CRC16T[((c16 >> 8) ^ fb[i]) & 255]; W.bits(c16, 16);
      var fl = W.pos() - fs; if (fl < minF) minF = fl; if (fl > maxF) maxF = fl;
      if (progress && fr % 64 === 63) { progress((fr + 1) / nfr); await new Promise(function (z) { setTimeout(z, 0); }); }
    }
    var out = W.bytes().slice(0), P = new BitW(), bs1 = nfr === 1 ? N : BS;
    P.bits(bs1, 16); P.bits(bs1, 16); P.bits(nfr ? minF : 0, 24); P.bits(maxF, 24); P.bits(sr, 20); P.bits(nc - 1, 3); P.bits(bps - 1, 5); P.big(N, 36);
    var dg = md5.digest(); for (i = 0; i < 16; i++) P.bits(dg[i], 8);
    out.set(P.bytes(), si);
    if (progress) progress(1);
    return out;
  };
  // 32-bit float WAV (a bit-exact copy of what the page made) from one Float32Array per channel. Uint8Array.
  AH.wavFloat = function (chans, sr) {
    var nc = chans.length, n = chans[0].length, by = n * nc * 4, u = new Uint8Array(58 + by), v = new DataView(u.buffer), s = function (o, t) { for (var i = 0; i < 4; i++) u[o + i] = t.charCodeAt(i); };
    s(0, 'RIFF'); v.setUint32(4, 50 + by, true); s(8, 'WAVE'); s(12, 'fmt '); v.setUint32(16, 18, true); v.setUint16(20, 3, true); v.setUint16(22, nc, true);
    v.setUint32(24, sr, true); v.setUint32(28, sr * 4 * nc, true); v.setUint16(32, 4 * nc, true); v.setUint16(34, 32, true); v.setUint16(36, 0, true);
    s(38, 'fact'); v.setUint32(42, 4, true); v.setUint32(46, n, true); s(50, 'data'); v.setUint32(54, by, true);
    if (nc === 1) u.set(new Uint8Array(chans[0].buffer, chans[0].byteOffset, n * 4), 58);
    else { var o = 58; for (var i = 0; i < n; i++) for (var c = 0; c < nc; c++) { v.setFloat32(o, chans[c][i], true); o += 4; } }
    return u;
  };
  async function deflateRaw(u) {
    if (typeof CompressionStream === 'undefined') return null;
    try { return new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer()); } catch (e) { return null; }
  }
  // Zip archive. files: [{ name, data: Uint8Array, pack: true to compress }]. Resolves to a Blob.
  AH.zip = async function (files) {
    var parts = [], cen = [], off = 0, d = new Date(), tm = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), dt = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    for (var fi = 0; fi < files.length; fi++) {
      var f = files[fi], nm = new TextEncoder().encode(f.name), crc = AH.crc32(f.data), z = f.pack ? await deflateRaw(f.data) : null, meth = z && z.length < f.data.length ? 8 : 0, body = meth ? z : f.data;
      var h = new Uint8Array(30 + nm.length), v = new DataView(h.buffer);
      v.setUint32(0, 0x04034b50, true); v.setUint16(4, 20, true); v.setUint16(6, 0x800, true); v.setUint16(8, meth, true); v.setUint16(10, tm, true); v.setUint16(12, dt, true);
      v.setUint32(14, crc, true); v.setUint32(18, body.length, true); v.setUint32(22, f.data.length, true); v.setUint16(26, nm.length, true); h.set(nm, 30);
      var c = new Uint8Array(46 + nm.length), w = new DataView(c.buffer);
      w.setUint32(0, 0x02014b50, true); w.setUint16(4, 20, true); w.setUint16(6, 20, true); w.setUint16(8, 0x800, true); w.setUint16(10, meth, true); w.setUint16(12, tm, true); w.setUint16(14, dt, true);
      w.setUint32(16, crc, true); w.setUint32(20, body.length, true); w.setUint32(24, f.data.length, true); w.setUint16(28, nm.length, true); w.setUint32(42, off, true); c.set(nm, 46);
      parts.push(h, body); cen.push(c); off += h.length + body.length;
    }
    var cl = cen.reduce(function (a, c) { return a + c.length; }, 0), e = new Uint8Array(22), ev = new DataView(e.buffer);
    ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, files.length, true); ev.setUint16(10, files.length, true); ev.setUint32(12, cl, true); ev.setUint32(16, off, true);
    return new Blob(parts.concat(cen, [e]), { type: 'application/zip' });
  };
  // Save a file, and if the page's download permission refuses that file type, save it inside a zip instead.
  // Resolves to 'saved', 'zipped' (saved as name.zip), 'cancelled', 'linked' or 'failed'.
  AH.saveOrZip = async function (blob, name) {
    var dl = null;
    try { dl = root.claude && root.claude.use ? await root.claude.use('downloads') : null; } catch (e) { dl = null; }
    if (dl) {
      try { await dl.save({ filename: name, data: blob }); return 'saved'; }
      catch (e) {
        if (e && e.code === 'declined') return 'cancelled';
        try { var z = await AH.zip([{ name: name, data: new Uint8Array(await blob.arrayBuffer()), pack: false }]); await dl.save({ filename: name + '.zip', data: z }); return 'zipped'; }
        catch (e2) { if (e2 && e2.code === 'declined') return 'cancelled'; }
      }
    }
    var r = await AH.save(blob, name); return r;
  };

  root.AH = AH;
})(window);
