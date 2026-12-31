/*
 * The theme's colours, for Safari that cannot read them: iOS 15 (the iPhone 6s, 7 and SE stop there) and 16.0–16.1.
 *
 * The theme's colours (globals.css) are oklch() made with calc() and var(), and the see-through ones color-mix().
 * iOS 15 Safari voids an oklch() with a decimal lightness or a calc() in it, and color-mix() came in Safari 16.2, so
 * every ground, gold button and line turned black, white or invisible. This rewrites each such value in the page's
 * style sheets, in place (the cascade is untouched), into the lab() colour it stands for under the page's theme:
 * lab() with its lightness as a percentage is what those Safaris draw. lib/legacy-colors loads it, before the first
 * paint, only where the colours fail; other browsers never fetch it.
 *
 * Written by hand for old Safari, as nothing compiles this file: ES5 but for catch without a binding (Safari 11.3 on).
 * Tests: src/lib/legacy-colors.test.ts.
 */
(function (factory) {
  var api = factory();
  if (typeof module === "object" && module && module.exports) module.exports = api;
  else {
    try {
      api.start(window);
    } catch {}
  }
})(function () {
  "use strict";

  /* Values holding one of these are worked out again. */
  var TARGET = /(?:oklch|oklab|color-mix)\(/i;
  var NUMBER = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)(%|[a-z]*)$/i;

  /* ---------- reading CSS text ---------- */

  /** Where the ")" closing the "(" at `open` is, or -1. */
  function closing(s, open) {
    var depth = 0;
    for (var i = open; i < s.length; i++) {
      var c = s.charAt(i);
      if (c === "(") depth++;
      else if (c === ")" && --depth === 0) return i;
    }
    return -1;
  }

  /** `s` cut at each character `sep` matches outside brackets; empty pieces dropped when `dropEmpty`. */
  function split(s, sep, dropEmpty) {
    var parts = [],
      depth = 0,
      start = 0;
    for (var i = 0; i < s.length; i++) {
      var c = s.charAt(i);
      if (c === "(") depth++;
      else if (c === ")") depth--;
      else if (depth === 0 && sep.test(c)) {
        parts.push(s.slice(start, i));
        start = i + 1;
      }
    }
    parts.push(s.slice(start));
    if (!dropEmpty) return parts;
    var kept = [];
    for (var j = 0; j < parts.length; j++) if (parts[j].trim()) kept.push(parts[j].trim());
    return kept;
  }

  /** A rule's declarations: "a: b; c: d !important" → [{ name, value, important }]. */
  function declarations(text) {
    var list = [],
      pieces = [],
      depth = 0,
      quote = "",
      start = 0,
      i;
    for (i = 0; i < text.length; i++) {
      var c = text.charAt(i);
      if (quote) {
        if (c === "\\") i++;
        else if (c === quote) quote = "";
      } else if (c === '"' || c === "'") quote = c;
      else if (c === "(") depth++;
      else if (c === ")") depth--;
      else if (c === ";" && depth === 0) {
        pieces.push(text.slice(start, i));
        start = i + 1;
      }
    }
    pieces.push(text.slice(start));
    for (i = 0; i < pieces.length; i++) {
      var colon = pieces[i].indexOf(":");
      if (colon < 0) continue;
      var name = pieces[i].slice(0, colon).trim(),
        value = pieces[i].slice(colon + 1).trim(),
        important = /!\s*important$/i.test(value);
      if (important) value = value.replace(/!\s*important$/i, "").trim();
      if (name) list.push({ name: name, value: value, important: important });
    }
    return list;
  }

  /** `s` with each var() filled in from the root (`look`), or null where one cannot be known for the whole page. */
  function substitute(s, look, depth) {
    if (depth > 30) return null;
    var out = "",
      from = 0,
      at;
    while ((at = s.indexOf("var(", from)) >= 0) {
      var end = closing(s, at + 3);
      if (end < 0) return null;
      var args = split(s.slice(at + 4, end), /,/),
        value = look(args[0].trim());
      if (value === null) return null; // set lower down the page: it may differ from element to element
      if (value === "") {
        if (args.length < 2) return null;
        value = args.slice(1).join(",");
      }
      value = substitute(value, look, depth + 1);
      if (value === null) return null;
      out += s.slice(from, at) + value;
      from = end + 1;
    }
    return out + s.slice(from);
  }

  /* ---------- numbers and calc() ---------- */

  function parsed(token) {
    var m = token && NUMBER.exec(token);
    return m ? { v: parseFloat(m[1]), u: m[2].toLowerCase() } : null;
  }

  /** A number and its unit from "0.5", "50%", "20deg" or a calc() of them; null when it is none of these. */
  function quantity(s) {
    s = s.trim();
    if (!/^calc\(/i.test(s)) return parsed(s);
    if (closing(s, 4) !== s.length - 1) return null;
    var tokens = s.slice(5, -1).match(/calc\(|[()*\/]|[+-](?=\s)|[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?(?:%|[a-z]+)?|\S/gi) || [],
      at = { i: 0 },
      v = sum(tokens, at);
    return v && at.i === tokens.length ? v : null;
  }

  function sum(t, at) {
    var a = product(t, at);
    while (a && (t[at.i] === "+" || t[at.i] === "-")) {
      var op = t[at.i++],
        b = product(t, at);
      if (!b || b.u !== a.u) return null;
      a = { v: op === "+" ? a.v + b.v : a.v - b.v, u: a.u };
    }
    return a;
  }

  function product(t, at) {
    var a = atom(t, at);
    while (a && (t[at.i] === "*" || t[at.i] === "/")) {
      var op = t[at.i++],
        b = atom(t, at);
      if (!b) return null;
      if (op === "*") {
        if (a.u && b.u) return null;
        a = { v: a.v * b.v, u: a.u || b.u };
      } else {
        if (b.u || b.v === 0) return null;
        a = { v: a.v / b.v, u: a.u };
      }
    }
    return a;
  }

  function atom(t, at) {
    var token = t[at.i++];
    if (token === "(" || (token && token.toLowerCase() === "calc(")) {
      var v = sum(t, at);
      return v && t[at.i++] === ")" ? v : null;
    }
    return parsed(token);
  }

  /** A channel: a plain number, or a percentage of `full`; "none" is 0. */
  function channel(s, full) {
    if (/^none$/i.test(s)) return 0;
    var q = quantity(s);
    if (!q) return null;
    if (q.u === "%") return (q.v / 100) * full;
    return q.u ? null : q.v;
  }

  /** A hue in degrees; NaN for "none". */
  function hue(s) {
    if (/^none$/i.test(s)) return NaN;
    var q = quantity(s);
    if (!q) return null;
    switch (q.u) {
      case "":
      case "deg":
        return q.v;
      case "grad":
        return q.v * 0.9;
      case "rad":
        return (q.v * 180) / Math.PI;
      case "turn":
        return q.v * 360;
    }
    return null;
  }

  /* ---------- colour spaces (CSS Color 4), through CIE XYZ under D65 ---------- */

  function times(m, v) {
    return [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];
  }
  function cbrt(v) {
    return v < 0 ? -Math.pow(-v, 1 / 3) : Math.pow(v, 1 / 3);
  }

  var SRGB_XYZ = [0.41239079926595934, 0.357584339383878, 0.1804807884018343, 0.21263900587151027, 0.715168678767756, 0.07219231536073371, 0.01933081871559182, 0.11919477979462598, 0.9505321522496607];
  var XYZ_SRGB = [3.2409699419045226, -1.537383177570094, -0.4986107602930034, -0.9692436362808796, 1.8759675015077202, 0.04155505740717559, 0.05563007969699366, -0.20397695888897652, 1.0569715142428786];
  var P3_XYZ = [0.4865709486482162, 0.26566769316909306, 0.1982172852343625, 0.2289745640697488, 0.6917385218365064, 0.079286914093745, 0, 0.04511338185890264, 1.043944368900976];
  var XYZ_P3 = [2.493496911941425, -0.9313836179191239, -0.40271078445071684, -0.8294889695615747, 1.7626640603183463, 0.023624685841943577, 0.03584583024378447, -0.07617238926804182, 0.9568845240076872];
  var XYZ_LMS = [0.819022437996703, 0.3619062600528904, -0.1288737815209879, 0.0329836539323885, 0.9292868615863434, 0.0361446663506424, 0.0481771893596242, 0.2642395317527308, 0.6335478284694309];
  var LMS_OKLAB = [0.210454268309314, 0.7936177747023054, -0.0040720430116193, 1.9779985324311684, -2.4285922420485799, 0.450593709617411, 0.0259040424655478, 0.7827717124575296, -0.8086757549230774];
  var OKLAB_LMS = [1, 0.3963377773761749, 0.2158037573099136, 1, -0.1055613458156586, -0.0638541728258133, 1, -0.0894841775298119, -1.2914855480194092];
  var LMS_XYZ = [1.2268798758459243, -0.5578149944602171, 0.2813910456659647, -0.0405757452148008, 1.112286803280317, -0.0717110580655164, -0.0763729366746601, -0.4214933324022432, 1.5869240198367816];
  var D65_D50 = [1.0479297925449969, 0.022946870601609652, -0.05019226628920524, 0.02962780877005599, 0.9904344267538799, -0.017073799063418826, -0.009243040646204504, 0.015055191490298152, 0.7518742814281371];
  var D50_D65 = [0.955473421488075, -0.02309845494876471, 0.06325924320057072, -0.0283697093338637, 1.0099953980813041, 0.021041441191917323, 0.012314014864481998, -0.020507649298898964, 1.330365926242124];
  var D50 = [0.3457 / 0.3585, 1, (1 - 0.3457 - 0.3585) / 0.3585];
  var KAPPA = 24389 / 27,
    EPSILON = 216 / 24389;

  function linear(c) {
    var a = Math.abs(c);
    return a <= 0.04045 ? c / 12.92 : (c < 0 ? -1 : 1) * Math.pow((a + 0.055) / 1.055, 2.4);
  }
  function gamma(c) {
    var a = Math.abs(c);
    return a <= 0.0031308 ? c * 12.92 : (c < 0 ? -1 : 1) * (1.055 * Math.pow(a, 1 / 2.4) - 0.055);
  }
  function each(v, f) {
    return [f(v[0]), f(v[1]), f(v[2])];
  }

  function oklabToXyz(c) {
    var l = times(OKLAB_LMS, c);
    return times(LMS_XYZ, [l[0] * l[0] * l[0], l[1] * l[1] * l[1], l[2] * l[2] * l[2]]);
  }
  function xyzToOklab(x) {
    return times(LMS_OKLAB, each(times(XYZ_LMS, x), cbrt));
  }
  function labToXyz(c) {
    var f1 = (c[0] + 16) / 116,
      f0 = c[1] / 500 + f1,
      f2 = f1 - c[2] / 200;
    var x = [f0 * f0 * f0 > EPSILON ? f0 * f0 * f0 : (116 * f0 - 16) / KAPPA, c[0] > KAPPA * EPSILON ? f1 * f1 * f1 : c[0] / KAPPA, f2 * f2 * f2 > EPSILON ? f2 * f2 * f2 : (116 * f2 - 16) / KAPPA];
    return times(D50_D65, [x[0] * D50[0], x[1] * D50[1], x[2] * D50[2]]);
  }
  function xyzToLab(x) {
    var d = times(D65_D50, x),
      f = [];
    for (var i = 0; i < 3; i++) {
      var v = d[i] / D50[i];
      f[i] = v > EPSILON ? cbrt(v) : (KAPPA * v + 16) / 116;
    }
    return [116 * f[1] - 16, 500 * (f[0] - f[1]), 200 * (f[1] - f[2])];
  }
  /** [L, a, b] ↔ [L, chroma, hue]; a hue with (next to) no chroma is missing (NaN), as CSS treats it when mixing. */
  function polar(c, tiny) {
    var chroma = Math.sqrt(c[1] * c[1] + c[2] * c[2]);
    return [c[0], chroma, chroma <= tiny ? NaN : ((Math.atan2(c[2], c[1]) * 180) / Math.PI + 360) % 360];
  }
  function cartesian(c) {
    var h = isNaN(c[2]) ? 0 : (c[2] * Math.PI) / 180;
    return [c[0], c[1] * Math.cos(h), c[1] * Math.sin(h)];
  }

  /* The spaces color-mix() may mix in: from XYZ and back. */
  var SPACES = {
    srgb: { from: function (x) { return each(times(XYZ_SRGB, x), gamma); }, to: function (c) { return times(SRGB_XYZ, each(c, linear)); } },
    "srgb-linear": { from: function (x) { return times(XYZ_SRGB, x); }, to: function (c) { return times(SRGB_XYZ, c); } },
    "display-p3": { from: function (x) { return each(times(XYZ_P3, x), gamma); }, to: function (c) { return times(P3_XYZ, each(c, linear)); } },
    oklab: { from: xyzToOklab, to: oklabToXyz },
    oklch: { polar: true, from: function (x) { return polar(xyzToOklab(x), 1e-4); }, to: function (c) { return oklabToXyz(cartesian(c)); } },
    lab: { from: xyzToLab, to: labToXyz },
    lch: { polar: true, from: function (x) { return polar(xyzToLab(x), 0.02); }, to: function (c) { return labToXyz(cartesian(c)); } },
    xyz: { from: function (x) { return x; }, to: function (c) { return c; } },
    "xyz-d65": { from: function (x) { return x; }, to: function (c) { return c; } },
    "xyz-d50": { from: function (x) { return times(D65_D50, x); }, to: function (c) { return times(D50_D65, c); } }
  };

  /* ---------- colours ---------- */

  /** A colour from its CSS text (var() already filled in): { x: XYZ under D65, a: alpha }; null when unknown here. */
  function color(s) {
    s = s.trim();
    var lower = s.toLowerCase();
    if (lower === "transparent") return { x: [0, 0, 0], a: 0 };
    if (lower === "black") return { x: [0, 0, 0], a: 1 };
    if (lower === "white") return { x: times(SRGB_XYZ, [1, 1, 1]), a: 1 };
    if (lower.charAt(0) === "#") return hex(lower.slice(1));
    var open = s.indexOf("(");
    if (open < 0 || closing(s, open) !== s.length - 1) return null;
    var name = lower.slice(0, open),
      body = s.slice(open + 1, -1);
    if (name === "color-mix") return mix(body);
    var parts = split(body, /\//),
      main = split(parts[0], /\s/, true),
      alpha = parts.length === 2 ? channel(parts[1].trim(), 1) : parts.length === 1 ? 1 : null;
    if (name === "rgb" || name === "rgba") {
      if (parts.length === 1 && body.indexOf(",") >= 0) {
        main = split(body, /,/, true);
        alpha = main.length === 4 ? channel(main.pop(), 1) : 1;
      }
      if (main.length !== 3) return null;
      var rgb = [channel(main[0], 255), channel(main[1], 255), channel(main[2], 255)];
      if (rgb[0] === null || rgb[1] === null || rgb[2] === null) return null;
      return made(times(SRGB_XYZ, each([rgb[0] / 255, rgb[1] / 255, rgb[2] / 255], linear)), alpha);
    }
    if (name === "color") {
      var space = SPACES[(main.shift() || "").toLowerCase()];
      if (!space || space.polar || main.length !== 3) return null;
      var v = [channel(main[0], 1), channel(main[1], 1), channel(main[2], 1)];
      return v[0] === null || v[1] === null || v[2] === null ? null : made(space.to(v), alpha);
    }
    if (main.length !== 3) return null;
    var c;
    if (name === "oklch") c = [channel(main[0], 1), channel(main[1], 0.4), hue(main[2])];
    else if (name === "oklab") c = [channel(main[0], 1), channel(main[1], 0.4), channel(main[2], 0.4)];
    else if (name === "lch") c = [channel(main[0], 100), channel(main[1], 150), hue(main[2])];
    else if (name === "lab") c = [channel(main[0], 100), channel(main[1], 125), channel(main[2], 125)];
    else return null;
    if (c[0] === null || c[1] === null || c[2] === null) return null;
    if (name === "oklch") return made(oklabToXyz(cartesian(c)), alpha);
    if (name === "oklab") return made(oklabToXyz(c), alpha);
    if (name === "lch") return made(labToXyz(cartesian(c)), alpha);
    return made(labToXyz(c), alpha);
  }

  function made(x, alpha) {
    return alpha === null ? null : { x: x, a: Math.max(0, Math.min(1, alpha)) };
  }

  function hex(h) {
    if (!/^[0-9a-f]+$/.test(h) || [3, 4, 6, 8].indexOf(h.length) < 0) return null;
    var short = h.length < 5,
      v = [];
    for (var i = 0; i < (short ? h.length : h.length / 2); i++) v.push(parseInt(short ? h.charAt(i) + h.charAt(i) : h.substr(i * 2, 2), 16) / 255);
    return { x: times(SRGB_XYZ, each(v, linear)), a: v.length === 4 ? v[3] : 1 };
  }

  /** color-mix(in <space> [<how> hue], <colour> [<p>], <colour> [<p>]), as CSS Color 5 mixes. */
  function mix(body) {
    var args = split(body, /,/);
    if (args.length !== 3) return null;
    var how = args[0].trim().toLowerCase().split(/\s+/),
      space = how[0] === "in" ? SPACES[how[1]] : null,
      method = how.length === 4 && how[3] === "hue" ? how[2] : how.length === 2 ? "shorter" : null;
    if (!space || !method) return null;
    var one = mixPart(args[1]),
      two = mixPart(args[2]);
    if (!one || !two) return null;
    var p1 = one.p,
      p2 = two.p;
    if (p1 === null && p2 === null) p1 = p2 = 0.5;
    else if (p1 === null) p1 = 1 - p2;
    else if (p2 === null) p2 = 1 - p1;
    var total = p1 + p2;
    if (!(total > 0) || p1 < 0 || p2 < 0) return null;
    var keep = Math.min(total, 1); // percentages that add up to less than 100% leave the mix see-through
    p1 /= total;
    p2 /= total;
    var a = space.from(one.c.x),
      b = space.from(two.c.x);
    if (space.polar) {
      if (isNaN(a[2]) && isNaN(b[2])) a[2] = b[2] = 0;
      else if (isNaN(a[2])) a[2] = b[2];
      else if (isNaN(b[2])) b[2] = a[2];
      var d = b[2] - a[2];
      if (method === "shorter") {
        if (d > 180) a[2] += 360;
        else if (d < -180) b[2] += 360;
      } else if (method === "longer") {
        if (d > 0 && d < 180) a[2] += 360;
        else if (d > -180 && d <= 0) b[2] += 360;
      } else if (method === "increasing") {
        if (d < 0) b[2] += 360;
      } else if (method === "decreasing") {
        if (d > 0) a[2] += 360;
      } else return null;
    }
    var alpha = one.c.a * p1 + two.c.a * p2,
      out = [0, 0, 0];
    for (var i = 0; i < 3; i++) {
      if (space.polar && i === 2) out[2] = (a[2] * p1 + b[2] * p2) % 360;
      else out[i] = alpha ? (a[i] * one.c.a * p1 + b[i] * two.c.a * p2) / alpha : 0;
    }
    return { x: space.to(out), a: alpha * keep };
  }

  function mixPart(s) {
    var bits = split(s, /\s/, true),
      c = null,
      p = null;
    for (var i = 0; i < bits.length; i++) {
      var q = /%$|^calc\(/i.test(bits[i]) ? quantity(bits[i]) : null;
      if (q && q.u === "%") {
        if (p !== null) return null;
        p = q.v / 100;
      } else {
        if (c) return null;
        c = color(bits[i]);
        if (!c) return null;
      }
    }
    return c ? { c: c, p: p } : null;
  }

  function round(v, places) {
    var k = Math.pow(10, places),
      r = Math.round(v * k) / k;
    return r === 0 ? "0" : String(r);
  }

  /** The colour as these Safaris draw it: lab() with its lightness as a percentage. */
  function lab(c) {
    var l = xyzToLab(c.x);
    return "lab(" + round(Math.max(0, l[0]), 3) + "% " + round(l[1], 3) + " " + round(l[2], 3) + (c.a < 1 ? " / " + round(c.a, 4) : "") + ")";
  }

  /**
   * For an oklch() or oklab() that cannot be worked out once for the page (its hue is set on each card): only its
   * decimal lightness as a percentage, keeping the var(), which is what iOS 15 asks of these. Null for anything else.
   */
  function percentLightness(call) {
    var m = /^(oklch|oklab)\(\s*([+-]?(?:\d+\.?\d*|\.\d+))(?=\s)/i.exec(call);
    return m ? m[1] + "(" + round(parseFloat(m[2]) * 100, 4) + "%" + call.slice(m[0].length) : null;
  }

  /** `value` with each oklch(), oklab() and color-mix() in it worked out; null when there is none or one cannot be. */
  function rewriteValue(value, look) {
    var find = /(?:oklch|oklab|color-mix)\(/gi,
      out = "",
      from = 0,
      m;
    while ((m = find.exec(value))) {
      var at = m.index;
      if (at > 0 && /[\w-]/.test(value.charAt(at - 1))) continue;
      var end = closing(value, at + m[0].length - 1);
      if (end < 0) return null;
      var call = value.slice(at, end + 1),
        text = substitute(call, look, 0),
        c = text === null ? null : color(text),
        made = c ? lab(c) : percentLightness(call);
      if (made === null) return null;
      out += value.slice(from, at) + made;
      from = end + 1;
      find.lastIndex = from;
    }
    return from ? out + value.slice(from) : null;
  }

  /* ---------- the page ---------- */

  var ROOT = /^\s*(?::root|:host|html)(?:\[[^\]]*\])*\s*$/i;

  /** Set on <html> itself (so one value holds for the whole page), not lower down. */
  function atRoot(rule) {
    var parts = (rule.selectorText || "").split(",");
    for (var i = 0; i < parts.length; i++) if (!ROOT.test(parts[i])) return false;
    return !!rule.selectorText;
  }

  function rulesIn(list, out) {
    for (var i = 0; list && i < list.length; i++) {
      var r = list[i],
        inner = null;
      if (r.style && typeof r.style.cssText === "string") out.push(r);
      try {
        inner = r.cssRules || (r.styleSheet && r.styleSheet.cssRules);
      } catch {}
      if (inner) rulesIn(inner, out);
    }
    return out;
  }

  function start(win) {
    var doc = win.document,
      done = [],
      edits = [];

    function fix() {
      var all = [],
        fresh = [],
        i,
        j;
      for (i = 0; i < doc.styleSheets.length; i++) {
        var sheet = doc.styleSheets[i],
          rules;
        try {
          rules = rulesIn(sheet.cssRules, []);
        } catch {
          continue; // another site's sheet cannot be read
        }
        all = all.concat(rules);
        if (done.indexOf(sheet) < 0) {
          done.push(sheet);
          fresh = fresh.concat(rules);
        }
      }
      if (!fresh.length) return;
      // Custom properties set lower down the page: a value made from one differs from element to element
      var below = {};
      for (i = 0; i < all.length; i++) {
        if (atRoot(all[i])) continue;
        for (j = 0; j < all[i].style.length; j++) if (all[i].style[j].indexOf("--") === 0) below[all[i].style[j]] = true;
      }
      // Read everything first: a write between two reads would make the browser restyle the page each time
      var computed = win.getComputedStyle(doc.documentElement),
        seen = {},
        found = [];
      var look = function (name) {
        if (below[name] === true) return null;
        if (seen[name] === undefined) seen[name] = String(computed.getPropertyValue(name) || "").trim();
        return seen[name];
      };
      for (i = 0; i < fresh.length; i++) {
        var text = fresh[i].style.cssText;
        if (!TARGET.test(text)) continue;
        var list = declarations(text);
        for (j = 0; j < list.length; j++) {
          if (!TARGET.test(list[j].value)) continue;
          var value = rewriteValue(list[j].value, look);
          if (value !== null) found.push({ style: fresh[i].style, name: list[j].name, value: value, old: list[j].value, important: list[j].important });
        }
      }
      for (i = 0; i < found.length; i++) found[i].style.setProperty(found[i].name, found[i].value, found[i].important ? "important" : "");
      edits = edits.concat(found);
    }

    // Another theme (staff changed it and the page refreshed its layout): put the originals back and work them out again
    function again() {
      for (var i = edits.length - 1; i >= 0; i--) edits[i].style.setProperty(edits[i].name, edits[i].old, edits[i].important ? "important" : "");
      edits = [];
      done = [];
      fix();
    }

    fix();
    // Style sheets that arrive after this script get the same, once
    doc.addEventListener("DOMContentLoaded", fix);
    win.addEventListener("load", fix);
    if (win.MutationObserver) new win.MutationObserver(again).observe(doc.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  }

  return { start: start, rewriteValue: rewriteValue, declarations: declarations };
});
