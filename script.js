(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const { compare, linesOf, exportText, LIMITS } = TextDiff;
  const original = $('original'), modified = $('modified');
  const state = { result: null, view: matchMedia('(max-width: 640px)').matches ? 'unified' : 'split', group: 0, timer: null, dirty: false, files: {original:'',modified:''}, loadGeneration:{original:0,modified:0} };
  const fmt = number => number.toLocaleString('es-AR');
  const create = (tag, cls, text) => { const element = document.createElement(tag); if (cls) element.className = cls; if (text !== undefined) element.textContent = text; return element; };
  const options = () => ({precision:$('precision').value,ignoreCase:$('ignore-case').checked,ignoreSpace:$('ignore-space').checked});
  const feedback = (message = '', error = false) => { $('feedback').textContent = message; $('feedback').classList.toggle('error',error); };
  function counts() {
    for (const side of ['original','modified']) {
      const value = $(side).value;
      const count = linesOf(value).length;
      $(''+side+'-count').textContent = `${fmt(count)} ${count === 1 ? 'línea' : 'líneas'} · ${fmt(Array.from(value).length)} caracteres`;
      $(''+side+'-name').textContent = state.files[side];
      $(''+side+'-name').title = state.files[side];
    }
    $('compare').disabled = !original.value && !modified.value;
  }
  function scheduleComparison() {
    clearTimeout(state.timer);
    counts();
    if (!state.result) { feedback(); return; }
    state.dirty = true;
    $('copy').disabled = $('download').disabled = true;
    if ($('live').checked) {
      feedback('Actualizando comparación…');
      state.timer = setTimeout(() => runComparison(false),260);
    } else {
      feedback('Los textos cambiaron. Volvé a comparar para actualizar el resultado.');
      $('result-description').textContent = 'Resultado anterior · pendiente de actualizar.';
    }
  }
  function resetResults() {
    clearTimeout(state.timer); state.result = null; state.group = 0; state.dirty = false;
    $('results').hidden = true; $('diff-body').replaceChildren(); feedback();
  }
  function runComparison(focus = false) {
    clearTimeout(state.timer);
    counts();
    if (!original.value && !modified.value) { resetResults(); feedback('Ingresá al menos un texto para comparar.'); return; }
    const group = state.group, scroll = $('diff-scroll').scrollTop;
    try {
      state.result = compare(original.value,modified.value,options());
      state.result.lineCounts = [linesOf(original.value).length,linesOf(modified.value).length];
      state.dirty = false;
      state.group = focus ? 0 : Math.min(group,state.result.groups);
      $('results').hidden = false;
      render();
      if (!focus) $('diff-scroll').scrollTop = scroll;
      $('copy').disabled = $('download').disabled = false;
      feedback(state.result.approximate ? 'Los bloques de gran complejidad se simplificaron; revisá el aviso del resultado.' : '');
      if (focus) { $('results-title').focus({preventScroll:true}); $('results').scrollIntoView({behavior:'instant',block:'start'}); }
    } catch (error) {
      resetResults(); feedback(error instanceof RangeError ? error.message : 'No se pudo comparar. Probá con un texto más pequeño.',true);
    }
  }
  function appendText(parent,text) {
    if (!$('invisibles').checked && !parent.classList.contains('diff-token')) { parent.append(document.createTextNode(text)); return; }
    const chunks = text.split(/([ \t\u00a0\u200b\u202f\u200c\u200d\ufeff])/u);
    for (const chunk of chunks) {
      if (chunk === '') continue;
      const symbols = {' ':'·','\t':'⇥','\u00a0':'⍽','\u200b':'⟪ZWSP⟫','\u202f':'⍽','\u200c':'⟪ZWNJ⟫','\u200d':'⟪ZWJ⟫','\ufeff':'⟪BOM⟫'};
      if (Object.hasOwn(symbols,chunk) && ($('invisibles').checked || ![' ','\t'].includes(chunk))) { const mark = create('span','invisible',symbols[chunk]); mark.title = chunk === ' ' ? 'Espacio' : chunk === '\t' ? 'Tabulación' : `Unicode U+${chunk.codePointAt(0).toString(16).toUpperCase().padStart(4,'0')}`; parent.append(mark); }
      else parent.append(document.createTextNode(chunk));
    }
  }
  function cell(side, kind, { unified = false, aNumber = '', bNumber = '', sign = '', maxLines = 0 } = {}) {
    const el = create('div',`cell ${unified?'unified ':''}${kind}`);
    if (unified) { el.append(create('span','line-number',aNumber),create('span','line-number',bNumber)); }
    else el.append(create('span','line-number',side ? side.number : ''));
    el.append(create('span','sign',sign));
    const content = create('div','line-content');
    if (side) {
      for (const part of side.parts) {
        const token = part.type === 'equal' ? content : create('span',`diff-token ${part.type}`);
        appendText(token,part.text);
        if (token !== content) content.append(token);
      }
      if ($('invisibles').checked && side.number < maxLines) { const marker = create('span','invisible','↵'); marker.title = 'Salto de línea'; content.append(marker); }
      if (!side.text && !$('invisibles').checked) content.append(document.createTextNode('\u200b'));
    }
    el.append(content); return el;
  }
  function render() {
    if (!state.result) return;
    const {rows,stats,groups,approximate} = state.result;
    const changes = stats.added + stats.removed + stats.changed;
    const [originalCount,modifiedCount] = state.result.lineCounts;
    for (const key of ['added','removed','changed','equal']) $(`${key}-count`).textContent = fmt(stats[key]);
    $('result-description').textContent = state.dirty ? 'Resultado anterior · pendiente de actualizar.' : changes ? `${fmt(groups)} ${groups===1?'bloque':'bloques'} de cambios${stats.ignored ? ` · ${fmt(stats.ignored)} líneas equivalentes según las opciones` : ''}.` : stats.ignored ? 'Sin diferencias según las opciones seleccionadas.' : 'Los textos son idénticos.';
    $('approximation').hidden = !approximate;
    const head = $('diff-head'), body = $('diff-body'), scroll = $('diff-scroll');
    head.className = `diff-head ${state.view}`;
    head.replaceChildren(...(state.view === 'split' ? [create('div','','Original'),create('div','','Modificado')] : [create('div','','Original / Modificado')]));
    scroll.classList.toggle('no-wrap',!$('wrap').checked);
    for (const button of document.querySelectorAll('[data-view]')) button.setAttribute('aria-pressed',String(button.dataset.view === state.view));
    const fragment = document.createDocumentFragment();
    let omitted = 0;
    const flush = () => { if (omitted) { fragment.append(create('div','gap-row',`${fmt(omitted)} ${omitted===1?'línea sin cambios omitida':'líneas sin cambios omitidas'}`)); omitted=0; } };
    const addRow = (row,cells) => { const el = create('div',`diff-row ${state.view}${row.type === 'changed' ? ' changed-row' : ''}${row.group && row.group===state.group?' active-change':''}`); if(row.group) el.dataset.group = row.group; el.append(...cells); fragment.append(el); };
    for (const row of rows) {
      if ($('only-changes').checked && row.type === 'equal') { omitted++; continue; }
      flush();
      const change = row.type !== 'equal';
      const ak = row.a ? change ? 'del' : row.ignored ? 'ignored' : '' : 'blank';
      const bk = row.b ? change ? 'add' : row.ignored ? 'ignored' : '' : 'blank';
      if (state.view === 'split') {
        addRow(row,[cell(row.a,ak,{sign:row.a?(change?'−':row.ignored?'≈':''):'',maxLines:originalCount}),cell(row.b,bk,{sign:row.b?(change?'+':row.ignored?'≈':''):'',maxLines:modifiedCount})]);
      } else if (change || row.ignored) {
        if (row.a) addRow(row,[cell(row.a,ak,{unified:true,aNumber:row.a.number,sign:change?'−':'≈',maxLines:originalCount})]);
        if (row.b) addRow(row,[cell(row.b,bk,{unified:true,bNumber:row.b.number,sign:change?'+':'≈',maxLines:modifiedCount})]);
      } else addRow(row,[cell(row.b,'',{unified:true,aNumber:row.a.number,bNumber:row.b.number,maxLines:modifiedCount})]);
    }
    flush();
    if (!rows.length) fragment.append(create('div','empty-result','No hay líneas para mostrar.'));
    body.replaceChildren(fragment);
    updateNavigation();
  }
  function updateNavigation() {
    const groups = state.result?.groups ?? 0;
    $('position').textContent = `${state.group} de ${groups}`;
    $('prev').disabled = !groups || state.group <= 1;
    $('next').disabled = !groups || state.group >= groups;
  }
  function navigate(delta) {
    if (!state.result || !state.result.groups) return;
    state.group = Math.max(1,Math.min(state.result.groups,state.group+delta));
    for (const row of $('diff-body').querySelectorAll('[data-group]')) row.classList.toggle('active-change',Number(row.dataset.group)===state.group);
    const first = $('diff-body').querySelector(`[data-group="${state.group}"]`);
    if (first) first.scrollIntoView({block:'nearest',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
    updateNavigation();
  }
  async function loadFile(side,file) {
    if (!file) return;
    const generation = ++state.loadGeneration[side];
    if (file.size > LIMITS.characters*4) { feedback('El archivo supera el límite de tamaño para esta versión.',true); return; }
    try {
      const text = new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(await file.arrayBuffer());
      if (generation !== state.loadGeneration[side]) return;
      if (text.includes('\u0000')) { feedback('El archivo parece binario. Elegí un archivo de texto UTF-8.',true); return; }
      if (text.length > LIMITS.characters || linesOf(text).length > LIMITS.lines) { feedback('El archivo supera el límite de 500.000 caracteres o 10.000 líneas.',true); return; }
      $(side).value = text; state.files[side] = file.name; scheduleComparison();
    } catch (_) { feedback('No se pudo leer el archivo. Comprobá que esté codificado en UTF-8.',true); }
  }
  function clearSide(side) { ++state.loadGeneration[side]; $(side).value = ''; state.files[side]=''; $(side).focus(); scheduleComparison(); }
  for (const side of ['original','modified']) {
    $(side).addEventListener('input',() => { ++state.loadGeneration[side]; scheduleComparison(); });
    $(`${side}-file`).addEventListener('change',event => { const file = event.target.files[0]; event.target.value=''; loadFile(side,file); });
    const card = $(`${side}-card`);
    card.addEventListener('dragover',event => { if (event.dataTransfer.types.includes('Files')) { event.preventDefault(); card.classList.add('dragging'); } });
    card.addEventListener('dragleave',event => { if (!card.contains(event.relatedTarget)) card.classList.remove('dragging'); });
    card.addEventListener('drop',event => { if (!event.dataTransfer.files.length) return; event.preventDefault(); card.classList.remove('dragging'); loadFile(side,event.dataTransfer.files[0]); });
  }
  document.querySelectorAll('[data-load]').forEach(button => button.addEventListener('click',() => $(`${button.dataset.load}-file`).click()));
  document.querySelectorAll('[data-clear]').forEach(button => button.addEventListener('click',() => clearSide(button.dataset.clear)));
  $('swap').addEventListener('click',() => { ++state.loadGeneration.original; ++state.loadGeneration.modified; [original.value,modified.value]=[modified.value,original.value]; [state.files.original,state.files.modified]=[state.files.modified,state.files.original]; scheduleComparison(); });
  $('example').addEventListener('click',() => {
    if ((original.value || modified.value) && !confirm('¿Reemplazar ambos textos con un ejemplo?')) return;
    ++state.loadGeneration.original; ++state.loadGeneration.modified;
    original.value = 'Hola, equipo.\nLa juntada es el viernes a las 20:00.\nLlevamos bebidas y algo para compartir.\nConfirmar asistencia antes del jueves.\n¡Nos vemos!';
    modified.value = '¡Hola, equipo!\nLa juntada es el sábado a las 21:00.\nLugar: casa de Max.\nLlevamos bebidas y algo para compartir.\n¡Nos vemos!';
    state.files = {original:'',modified:''}; runComparison(false);
  });
  $('compare').addEventListener('click',() => runComparison(true));
  for (const id of ['precision','ignore-case','ignore-space']) $(id).addEventListener('change',() => { if (state.result) runComparison(false); });
  $('live').addEventListener('change',() => { if (state.dirty && $('live').checked) runComparison(false); else { clearTimeout(state.timer); if(state.dirty) feedback('Los textos cambiaron. Volvé a comparar para actualizar el resultado.'); } });
  for (const id of ['only-changes','invisibles','wrap']) $(id).addEventListener('change',render);
  for (const button of document.querySelectorAll('[data-view]')) button.addEventListener('click',() => { state.view = button.dataset.view; render(); });
  $('prev').addEventListener('click',() => navigate(-1)); $('next').addEventListener('click',() => navigate(1));
  $('copy').addEventListener('click',async () => {
    if (!state.result || state.dirty) return;
    const text = exportText(state.result);
    try { await navigator.clipboard.writeText(text); feedback('Diferencias copiadas al portapapeles.'); }
    catch (_) { feedback('No se pudo acceder al portapapeles. Usá Descargar .txt.',true); }
  });
  $('download').addEventListener('click',() => {
    if (!state.result || state.dirty) return;
    const url = URL.createObjectURL(new Blob([exportText(state.result)],{type:'text/plain;charset=utf-8'}));
    const link=create('a'); link.href=url; link.download='diferencias.txt'; document.body.append(link); link.click(); link.remove(); setTimeout(()=>URL.revokeObjectURL(url),1000); feedback('Informe de diferencias generado.');
  });
  document.addEventListener('keydown',event => { if ((event.ctrlKey||event.metaKey) && event.key==='Enter') { event.preventDefault(); runComparison(true); } });
  const themeQuery = matchMedia('(prefers-color-scheme: dark)');
  let themePreference = null;
  try { themePreference = localStorage.getItem('comparador-tema'); } catch (_) { /* file:// o almacenamiento bloqueado */ }
  function setTheme(theme) { document.documentElement.dataset.theme=theme; $('theme').setAttribute('aria-label',theme==='dark'?'Activar modo claro':'Activar modo oscuro'); $('theme').firstElementChild.textContent=theme==='dark'?'☀':'☾'; document.querySelector('meta[name="theme-color"]').content=theme==='dark'?'#101923':'#f7f4ed'; }
  setTheme(themePreference==='dark'||themePreference==='light'?themePreference:themeQuery.matches?'dark':'light');
  $('theme').addEventListener('click',() => { themePreference=document.documentElement.dataset.theme==='dark'?'light':'dark'; setTheme(themePreference); try {localStorage.setItem('comparador-tema',themePreference);} catch (_) {} });
  themeQuery.addEventListener('change',event=>{if(!themePreference)setTheme(event.matches?'dark':'light');});
  counts();
})();
