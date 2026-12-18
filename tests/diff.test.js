'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { compare, compareParts, sequenceDiff, linesOf, exportText, LIMITS } = require('../diff.js');
function reconstruct(rows, side) { return rows.flatMap(r => r[side] ? [r[side].text] : []).join('\n'); }
function assertRebuild(a,b,options) {
  const result=compare(a,b,options);
  assert.equal(reconstruct(result.rows,'a'),a.replace(/\r\n?/g,'\n'));
  assert.equal(reconstruct(result.rows,'b'),b.replace(/\r\n?/g,'\n'));
  for (const row of result.rows) for (const side of ['a','b']) if(row[side]) assert.equal(row[side].parts.map(p=>p.text).join(''),row[side].text);
  return result;
}
test('idénticos',()=>assert.deepEqual(compare('a\nb','a\nb').stats,{added:0,removed:0,changed:0,equal:2,ignored:0}));
test('ambos vacíos',()=>assert.equal(compare('','').rows.length,0));
test('original vacío',()=>assert.equal(assertRebuild('','a\nb').stats.added,2));
test('modificado vacío',()=>assert.equal(assertRebuild('x\ny','').stats.removed,2));
test('inserción sin desplazar coincidencias',()=>assert.equal(compare('a\nb\nc','a\nx\nb\nc').stats.added,1));
test('eliminación intercalada',()=>assert.equal(compare('a\nx\nb\nc','a\nb\nc').stats.removed,1));
test('modificación en caracteres',()=>{const r=assertRebuild('hola','hila',{precision:'char'});assert.deepEqual(r.rows[0].a.parts,[{type:'equal',text:'h'},{type:'del',text:'o'},{type:'equal',text:'la'}]);});
test('modo palabra conserva puntuación',()=>{const r=compareParts('hola, Maxi!','chau, Maxi!',{precision:'word'});assert.equal(r.a[0].text,'hola');assert.equal(r.b[0].text,'chau');assert.equal(r.a[1].text,', Maxi!');});
test('modo líneas',()=>assert.deepEqual(compareParts('abc','abd',{precision:'line'}).a,[{type:'del',text:'abc'}]));
test('ignorar mayúsculas',()=>{const r=compare('HOLA','hola',{ignoreCase:true});assert.equal(r.stats.ignored,1);assert.equal(r.stats.changed,0);});
test('espacios y tabulaciones',()=>{assert.equal(compare('a\t b','ab',{ignoreSpace:true}).stats.ignored,1);assert.equal(compare('a\t b','ab').stats.changed,1);});
test('no se resaltan espacios ignorados en línea modificada',()=>{const r=compareParts('a b','a\t c',{precision:'char',ignoreSpace:true});assert.equal(r.a.find(x=>x.type==='del').text,'b');assert.equal(r.b.find(x=>x.type==='add').text,'c');});
test('salto de línea final',()=>assert.equal(compare('a','a\n').stats.added,1));
test('líneas en blanco',()=>assert.equal(assertRebuild('a\n\nb','a\nb').stats.removed,1));
test('normalización de CRLF',()=>{assert.deepEqual(linesOf('a\r\nb\rc'),['a','b','c']);assert.equal(compare('a\r\nb','a\nb').stats.equal,2);});
test('emoji y caracteres compuestos',()=>{const r=assertRebuild('café 👨‍👩‍👧','café 👨‍👩‍👦',{precision:'char'});assert.ok(r.rows[0].a.parts.some(x=>x.type==='del'&&x.text.includes('👨‍👩‍👧')));});
test('código HTML permanece texto',()=>assert.equal(assertRebuild('<script>alert(1)</script>','<script>alert(2)</script>').stats.changed,1));
test('alineación de inserción junto a una modificación',()=>{const r=assertRebuild('Pedro va al cine.\nFin','Nueva línea.\nPedro va al teatro.\nFin');assert.equal(r.stats.added,1);assert.equal(r.stats.changed,1);assert.equal(r.rows[1].a.text,'Pedro va al cine.');});
test('varios bloques navegables',()=>assert.equal(compare('a\nb\nc','x\nb\ny').groups,2));
test('informe exportable',()=>{const report=exportText(compare('a\nb','a\nc'));assert.match(report,/- 2 b/);assert.match(report,/\+ 2 c/);});
test('límites explícitos',()=>{assert.throws(()=>compare('a'.repeat(LIMITS.characters+1),''),RangeError);assert.throws(()=>compare('\n'.repeat(LIMITS.lines),''),RangeError);});
test('bloque extenso: reconstrucción y aviso',()=>{const a=Array.from({length:800},(_,i)=>`original ${i}`).join('\n');const b=Array.from({length:800},(_,i)=>`nuevo ${i}`).join('\n');const r=assertRebuild(a,b);assert.equal(r.approximate,true);});
test('Myers produce una edición mínima en 1.000 casos aleatorios reproducibles',()=>{
  let seed=123456;const next=()=>{seed=(1664525*seed+1013904223)>>>0;return seed;};
  for(let k=0;k<1000;k++){
    const a=Array.from({length:next()%18},()=>String(next()%5));const b=Array.from({length:next()%18},()=>String(next()%5));
    const ops=sequenceDiff(a,b);assert.deepEqual(ops.filter(x=>x.type!=='add').map(x=>a[x.a]),a);assert.deepEqual(ops.filter(x=>x.type!=='del').map(x=>b[x.b]),b);
    for(const op of ops.filter(x=>x.type==='equal')) assert.equal(a[op.a],b[op.b]);
    const matrix=Array.from({length:a.length+1},()=>Array(b.length+1).fill(0));
    for(let i=1;i<=a.length;i++)for(let j=1;j<=b.length;j++)matrix[i][j]=a[i-1]===b[j-1]?matrix[i-1][j-1]+1:Math.max(matrix[i-1][j],matrix[i][j-1]);
    assert.equal(ops.filter(x=>x.type!=='equal').length,a.length+b.length-2*matrix[a.length][b.length]);
  }
});
