/* Motor de comparación independiente de la interfaz y del navegador. */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.TextDiff = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';
  const LIMITS = Object.freeze({ characters: 500000, lines: 10000 });
  const segmenter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;
  const graphemes = text => segmenter ? Array.from(segmenter.segment(text), x => x.segment) : Array.from(text);
  const linesOf = text => text === '' ? [] : text.replace(/\r\n?/g, '\n').split('\n');
  const normalize = (text, options = {}) => {
    if (options.ignoreSpace) text = text.replace(/[^\S\n]+/gu, '');
    if (options.ignoreCase) text = text.toLowerCase();
    return text;
  };
  const budget = () => ({ remaining: 4_000_000, approximate: false });

  // Myers: reconstruye la ruta de edición mínima, con un límite de trabajo.
  // El límite protege la memoria y la capacidad de respuesta en textos adversos.
  function myers(a, b, state) {
    const n = a.length, m = b.length, trace = [], v = new Map([[1, 0]]);
    const cap = Math.min(n + m, 720);
    for (let d = 0; d <= cap; d++) {
      if (state.remaining < d + 1) return null;
      trace.push(new Map(v));
      for (let k = -d; k <= d; k += 2) {
        if (--state.remaining < 0) return null;
        let x = (k === -d || (k !== d && (v.get(k - 1) ?? -1) < (v.get(k + 1) ?? -1))) ? v.get(k + 1) ?? 0 : (v.get(k - 1) ?? 0) + 1;
        let y = x - k;
        while (x < n && y < m && a[x] === b[y]) {
          x++; y++;
          if (--state.remaining < 0) return null;
        }
        v.set(k, x);
        if (x >= n && y >= m) {
          const reversed = [];
          for (let step = d; step >= 0; step--) {
            const pv = trace[step], diagonal = x - y;
            const prevK = diagonal === -step || (diagonal !== step && (pv.get(diagonal - 1) ?? -1) < (pv.get(diagonal + 1) ?? -1)) ? diagonal + 1 : diagonal - 1;
            const prevX = pv.get(prevK) ?? 0, prevY = prevX - prevK;
            while (x > prevX && y > prevY) reversed.push({ type: 'equal', a: --x, b: --y });
            if (step > 0) {
              if (x === prevX) reversed.push({ type: 'add', b: --y });
              else reversed.push({ type: 'del', a: --x });
            }
          }
          return reversed.reverse();
        }
      }
    }
    return null;
  }

  // Anclas únicas + LIS (patience diff) conservan coincidencias en bloques
  // donde Myers excede el presupuesto. Nunca se omiten líneas del resultado.
  function uniqueAnchors(a, b) {
    const build = arr => { const map = new Map(); arr.forEach((key, i) => map.set(key, map.has(key) ? -1 : i)); return map; };
    const am = build(a), bm = build(b);
    const pairs = [];
    for (const [key, i] of am) { const j = bm.get(key); if (i >= 0 && j >= 0) pairs.push([i, j]); }
    const tails = [], prev = Array(pairs.length).fill(-1);
    for (let i = 0; i < pairs.length; i++) {
      let lo = 0, hi = tails.length;
      while (lo < hi) { const mid = (lo + hi) >>> 1; if (pairs[tails[mid]][1] < pairs[i][1]) lo = mid + 1; else hi = mid; }
      if (lo > 0) prev[i] = tails[lo - 1];
      tails[lo] = i;
    }
    const result = [];
    for (let i = tails.at(-1) ?? -1; i >= 0; i = prev[i]) result.push(pairs[i]);
    return result.reverse();
  }

  function sequenceDiff(a, b, state = budget()) {
    const result = [];
    function emit(a0, b0, op) { result.push({ type: op.type, ...(op.a === undefined ? {} : { a: a0 + op.a }), ...(op.b === undefined ? {} : { b: b0 + op.b }) }); }
    function walk(a0, a1, b0, b1, depth) {
      while (a0 < a1 && b0 < b1 && a[a0] === b[b0]) result.push({ type: 'equal', a: a0++, b: b0++ });
      let tail = 0;
      while (a1 - tail > a0 && b1 - tail > b0 && a[a1 - tail - 1] === b[b1 - tail - 1]) tail++;
      const ae = a1 - tail, be = b1 - tail;
      if (a0 === ae || b0 === be) {
        for (let i = a0; i < ae; i++) result.push({ type: 'del', a: i });
        for (let j = b0; j < be; j++) result.push({ type: 'add', b: j });
      } else {
        const left = a.slice(a0, ae), right = b.slice(b0, be);
        const minimal = state.remaining > 0 ? myers(left, right, state) : null;
        if (minimal) minimal.forEach(op => emit(a0, b0, op));
        else {
          const anchors = depth < 10 ? uniqueAnchors(left, right) : [];
          // Un bloque no mínimo se marca explícitamente, incluso si conserva anclas.
          state.approximate = true;
          let x = a0, y = b0;
          for (const [i, j] of anchors) {
            walk(x, a0 + i, y, b0 + j, depth + 1);
            result.push({ type: 'equal', a: a0 + i, b: b0 + j });
            x = a0 + i + 1; y = b0 + j + 1;
          }
          if (anchors.length) walk(x, ae, y, be, depth + 1);
          else {
            for (let i = x; i < ae; i++) result.push({ type: 'del', a: i });
            for (let j = y; j < be; j++) result.push({ type: 'add', b: j });
          }
        }
      }
      for (let i = 0; i < tail; i++) result.push({ type: 'equal', a: ae + i, b: be + i });
    }
    walk(0, a.length, 0, b.length, 0);
    return result;
  }

  function tokenize(text, mode) {
    if (mode === 'word') return text.match(/[\p{L}\p{N}\p{M}_]+|[^\S\n]+|[^\p{L}\p{N}\p{M}_\s]|\s/gu) ?? [];
    return graphemes(text);
  }
  function coalesce(tokens, types) {
    const parts = [];
    for (let i = 0; i < tokens.length; i++) {
      const type = types[i] || 'equal';
      const last = parts.at(-1);
      if (last?.type === type) last.text += tokens[i];
      else parts.push({ type, text: tokens[i] });
    }
    return parts;
  }
  function compareParts(a, b, options = {}, state = budget()) {
    let mode = options.precision || 'smart';
    if (mode === 'line') return { a: [{type:'del', text:a}], b: [{type:'add', text:b}] };
    if (mode === 'smart') mode = Math.max(a.length, b.length) <= 1200 ? 'char' : 'word';
    // Limitar segmentación de una línea excepcionalmente larga.
    if (mode === 'char' && Math.max(a.length, b.length) > 30000) { mode = 'word'; state.approximate = true; }
    const at = tokenize(a, mode), bt = tokenize(b, mode);
    const keys = arr => arr.map((text, i) => ({ key: normalize(text, options), i })).filter(x => !options.ignoreSpace || x.key !== '');
    const ak = keys(at), bk = keys(bt);
    const aTypes = [], bTypes = [];
    for (const op of sequenceDiff(ak.map(x => x.key), bk.map(x => x.key), state)) {
      if (op.type === 'del') aTypes[ak[op.a].i] = 'del';
      if (op.type === 'add') bTypes[bk[op.b].i] = 'add';
    }
    return { a: coalesce(at, aTypes), b: coalesce(bt, bTypes) };
  }

  // Alinea las líneas de reemplazo para que una inserción intercalada no
  // desplace automáticamente todas las siguientes líneas modificadas.
  function grams(text) {
    const s = text.slice(0, 200).toLowerCase(), out = new Set();
    if (s.length < 2) return new Set(s ? [s] : []);
    for (let i = 0; i < s.length - 1; i++) out.add(s.slice(i, i + 2));
    return out;
  }
  function similarity(a, b) {
    let common = 0;
    for (const x of a) if (b.has(x)) common++;
    return (a.size + b.size) ? 2 * common / (a.size + b.size) : 1;
  }
  function alignBlock(removed, added, a, b, state) {
    const n = removed.length, m = added.length;
    if (!n || !m) return [...removed.map(i => [i, null]), ...added.map(j => [null, j])];
    if (n * m > 18000) {
      state.approximate = true;
      return Array.from({length:Math.max(n,m)}, (_, i) => [removed[i] ?? null, added[i] ?? null]);
    }
    const ag = removed.map(i => grams(a[i])), bg = added.map(j => grams(b[j]));
    const width = m + 1, dp = new Float64Array((n + 1) * width), directions = new Uint8Array(dp.length);
    for (let i = 1; i <= n; i++) { dp[i * width] = i; directions[i * width] = 1; }
    for (let j = 1; j <= m; j++) { dp[j] = j; directions[j] = 2; }
    for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) {
      const pos = i * width + j;
      const replace = dp[pos - width - 1] + 1.85 - 1.55 * similarity(ag[i-1], bg[j-1]);
      const del = dp[pos - width] + 1, add = dp[pos - 1] + 1;
      if (replace <= del && replace <= add) { dp[pos] = replace; directions[pos] = 3; }
      else if (del <= add) { dp[pos] = del; directions[pos] = 1; }
      else { dp[pos] = add; directions[pos] = 2; }
    }
    const pairs = [];
    for (let i = n, j = m; i || j;) {
      const dir = directions[i * width + j];
      if (dir === 3) pairs.push([removed[--i], added[--j]]);
      else if (dir === 1) pairs.push([removed[--i], null]);
      else pairs.push([null, added[--j]]);
    }
    return pairs.reverse();
  }

  function compare(original, modified, options = {}) {
    if (original.length > LIMITS.characters || modified.length > LIMITS.characters) throw new RangeError('Cada texto admite hasta 500.000 caracteres.');
    const a = linesOf(original), b = linesOf(modified);
    if (a.length > LIMITS.lines || b.length > LIMITS.lines) throw new RangeError('Cada texto admite hasta 10.000 líneas.');
    const ak = a.map(s => normalize(s, options)), bk = b.map(s => normalize(s, options));
    const state = budget(), ops = sequenceDiff(ak, bk, state), rows = [];
    const stats = { added: 0, removed: 0, changed: 0, equal: 0, ignored: 0 };
    const side = (arr, index, parts) => index === null ? null : { number: index + 1, text: arr[index], parts: parts || [{type:'equal',text:arr[index]}] };
    const pushPair = (i, j) => {
      if (i === null) { rows.push({type:'added', a:null, b:side(b,j,[{type:'add',text:b[j]}])}); stats.added++; }
      else if (j === null) { rows.push({type:'removed', a:side(a,i,[{type:'del',text:a[i]}]), b:null}); stats.removed++; }
      else {
        const parts = compareParts(a[i], b[j], options, state);
        rows.push({type:'changed',a:side(a,i,parts.a),b:side(b,j,parts.b)}); stats.changed++;
      }
    };
    for (let k = 0; k < ops.length;) {
      const op = ops[k];
      if (op.type === 'equal') {
        const ignored = a[op.a] !== b[op.b];
        rows.push({ type:'equal', ignored, a:side(a,op.a), b:side(b,op.b) }); stats.equal++; if (ignored) stats.ignored++; k++;
      } else {
        const removed = [], added = [];
        while (k < ops.length && ops[k].type !== 'equal') { const x = ops[k++]; if (x.type === 'del') removed.push(x.a); else added.push(x.b); }
        for (const [i,j] of alignBlock(removed, added, ak, bk, state)) pushPair(i,j);
      }
    }
    let group = 0, inChange = false;
    for (const row of rows) { if (row.type === 'equal') { inChange = false; row.group = 0; } else { if (!inChange) group++; row.group = group; inChange = true; } }
    return {rows, stats, groups:group, approximate:state.approximate};
  }
  function exportText(result) {
    const s = result.stats;
    const out = ['Comparador de texto · Adorable Puente', `${s.added} agregadas · ${s.removed} eliminadas · ${s.changed} modificadas · ${s.equal} sin cambios`, ...(s.ignored ? [`${s.ignored} líneas equivalentes según las opciones de comparación.`] : []), ...(result.approximate ? ['Aviso: comparación simplificada en bloques muy grandes.'] : []), '', '--- Original', '+++ Modificado', ''];
    for (const row of result.rows) {
      if (row.type === 'equal') { if (row.ignored) { out.push(`≈ ${row.a.number} original: ${row.a.text}`, `≈ ${row.b.number} modificado: ${row.b.text}`); } else out.push(`  ${row.a.number}:${row.b.number} ${row.b.text}`); }
      else { if (row.a) out.push(`- ${row.a.number} ${row.a.text}`); if (row.b) out.push(`+ ${row.b.number} ${row.b.text}`); }
    }
    return out.join('\n');
  }
  return Object.freeze({compare,compareParts,sequenceDiff,linesOf,exportText,LIMITS});
});
