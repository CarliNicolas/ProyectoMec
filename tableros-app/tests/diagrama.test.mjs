// Pruebas de los diagramas: unifilar de potencia, mando de cada LOGO! y tabla de bornes, leídos de t.cables.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CATALOGO_BASE } from '../js/catalogo.js';
import { generarDesdePreseleccion, tableroBase, agregarRiel, agregarItem } from '../js/plantillas.js';
import { cablearPreseleccion, nuevoCable, numerarCables } from '../js/cableado.js';
import { arbolDePotencia, mandoDeLogos, tablaDeBornera, svgUnifilar, ramasEnTexto, compactarNombres, textoSeccion } from '../js/diagrama.js';

const cat = Object.fromEntries(CATALOGO_BASE.map((c) => [c.id, c]));

function enfriador(unidades, opciones = {}, extra = {}) {
  const t = generarDesdePreseleccion('enfriador', { unidades, ...extra });
  cablearPreseleccion(t, cat, opciones);
  return t;
}
const idDe = (t, etiqueta, comp) => Object.keys(t.items).find((id) => t.items[id].etiqueta === etiqueta && (!comp || t.items[id].comp === comp));
/** Todos los nodos del árbol, de arriba hacia abajo. */
function nodos(n, out = []) { out.push(n); n.hijos.forEach((h) => nodos(h, out)); return out; }
const camino = (arbol, hasta) => arbol.ramas.find((r) => hasta(r[r.length - 1])).map((n) => `${n.que} ${n.nombre}`);

test('sin cables: los tres diagramas dicen que no hay nada, sin romperse', () => {
  const t = generarDesdePreseleccion('enfriador', { unidades: 2 });
  const a = arbolDePotencia(t, cat);
  assert.equal(a.hay, false);
  assert.deepEqual(a.ramas, []);
  assert.deepEqual(svgUnifilar(a), []);
  const m = mandoDeLogos(t, cat);
  assert.equal(m.hay, false);
  assert.equal(m.cuantos, 2);
  const b = tablaDeBornera(t, cat);
  assert.equal(b.hay, false);
  assert.ok(b.grupos.length >= 3, 'la tabla de bornes igual lista los bornes');
  assert.ok(b.grupos.every((g) => g.filas.every((f) => f.cables.length === 0)));
});

test('entradas rotas o vacías no rompen nada', () => {
  [null, undefined, {}, { items: null, cables: 'x' }, { items: { a: null }, cables: [null, 3, {}] }].forEach((t) => {
    assert.equal(arbolDePotencia(t, cat).hay, false);
    assert.equal(mandoDeLogos(t, cat).hay, false);
    assert.equal(tablaDeBornera(t, cat).hay, false);
    assert.equal(arbolDePotencia(t, null).hay, false);
  });
});

for (const unidades of [1, 2, 5]) {
  test(`unifilar del enfriador de ${unidades}: tronco, una rama por circuito y cargas en los bornes de cada unidad`, () => {
    const t = enfriador(unidades);
    const antes = JSON.stringify(t);
    const a = arbolDePotencia(t, cat);
    assert.equal(JSON.stringify(t), antes, 'no modifica el tablero');
    assert.equal(a.hay, true);
    assert.deepEqual(a.faltantes, []);
    // tronco: acometida, general, diferencial, bloque de distribución
    assert.equal(a.raiz.tipo, 'acometida');
    assert.deepEqual(a.raiz.conductores, ['R', 'S', 'T', 'N']);
    const general = a.raiz.hijos[0];
    assert.equal(a.raiz.hijos.length, 1);
    assert.equal(general.nombre, 'GENERAL');
    assert.equal(general.clase, 'interruptor');
    assert.equal(general.calibre, 40);
    assert.deepEqual(general.secciones, [10]);
    const dif = general.hijos[0];
    assert.equal(dif.clase, 'diferencial');
    const dist = dif.hijos[0];
    assert.equal(dist.tipo, 'distribucion');
    assert.deepEqual(dist.conductores, ['R', 'S', 'T', 'N']);
    // una rama por circuito
    for (let i = 1; i <= unidades; i += 1) {
      assert.deepEqual(camino(a, (p) => p.tipo === 'bornes' && p.nombre === `UNIDAD ${i}` && p.bornes.includes('1')).slice(3),
        ['bloque de distribución DISTRIB.', `guardamotor SOP${i}`, `contactor SOP${i}`, `bornes UNIDAD ${i}`]);
      assert.deepEqual(camino(a, (p) => p.tipo === 'bornes' && p.nombre === `UNIDAD ${i}` && p.bornes.includes('5')).slice(4),
        [`térmica BOMBA ${i}`, `protector BOM${i}`, `contactor BOM${i}`, `bornes UNIDAD ${i}`]);
      assert.deepEqual(camino(a, (p) => p.tipo === 'bornes' && p.nombre === `UNIDAD ${i}` && p.bornes.includes('8')).slice(4),
        [`térmica DREN. ${i}`, `relé DREN. ${i}`, `bornes UNIDAD ${i}`]);
    }
    const cargas = nodos(a.raiz).filter((n) => n.tipo === 'bornes' && /^UNIDAD/.test(n.nombre));
    assert.equal(cargas.length, unidades * 3);
    const sop = cargas.find((n) => n.nombre === 'UNIDAD 1' && n.bornes.includes('1'));
    assert.deepEqual(sop.bornes, ['1', '2', '3']);
    assert.deepEqual(sop.conductores, ['R', 'S', 'T']);
    assert.deepEqual(sop.secciones, [2.5]);
    assert.equal(sop.detalle, 'Soplador');
    const bomba = cargas.find((n) => n.nombre === 'UNIDAD 1' && n.bornes.includes('5'));
    assert.deepEqual(bomba.bornes, ['5', '6']);
    assert.deepEqual(bomba.conductores, ['R', 'N']);
    const dren = cargas.find((n) => n.nombre === 'UNIDAD 1' && n.bornes.includes('7'));
    assert.deepEqual(dren.bornes, ['7', '8', '9'], 'el neutro del drenaje (9) se junta con 7 y 8');
    // el mando cuelga de su térmica y lista lo que alimenta
    const consumo = nodos(a.raiz).filter((n) => n.tipo === 'consumo');
    assert.ok(consumo.some((n) => n.aparatos.some((x) => x.nombre === 'PLC 1')));
    // cada aparato aparece una sola vez
    const aparatos = nodos(a.raiz).filter((n) => n.tipo === 'aparato').map((n) => n.item);
    assert.equal(new Set(aparatos).size, aparatos.length);
    // tierra
    assert.equal(a.tierra.desde, 'PE');
    assert.equal(a.tierra.llegaA.length, unidades);
    assert.ok(a.tierra.llegaA.every((x) => x.borne === '4'));
    // el dibujo
    const [uno] = svgUnifilar(a);
    assert.match(uno.svg, /^<svg /);
    assert.match(uno.svg, /GENERAL/);
    assert.match(uno.svg, /2,5 mm²/);
    assert.ok(uno.ancho > 0 && uno.alto > 0);
    assert.ok(!/undefined|NaN/.test(uno.svg));
    const partes = svgUnifilar(a, 11);
    assert.ok(partes.length >= (unidades >= 5 ? 2 : 1));
    assert.ok(partes.every((x) => !/undefined|NaN/.test(x.svg)));
    const total = (svg) => (svg.match(/dg-n-bornes/g) || []).length + (svg.match(/dg-n-consumo/g) || []).length;
    assert.equal(partes.reduce((s, x) => s + total(x.svg), 0), total(uno.svg), 'partido en hojas no pierde ramas');
    // en texto
    const txt = ramasEnTexto(a);
    assert.equal(txt.length, a.ramas.length);
    assert.ok(txt.some((r) => r.destino === 'UNIDAD 1, bornes 1, 2, 3 (Soplador)' && r.seccion === '2,5 mm²'));
    assert.ok(txt.every((r) => !r.cortada));
  });
}

test('unifilar con control de fases: la térmica FASES alimenta el relé y el mando pasa por el contactor', () => {
  const a = arbolDePotencia(enfriador(5), cat);
  const fases = nodos(a.raiz).find((n) => n.tipo === 'aparato' && n.nombre === 'FASES');
  assert.ok(fases);
  assert.equal(fases.hijos[0].tipo, 'consumo');
  assert.match(fases.hijos[0].lista.join(' '), /REL\. FASES/);
  const mando = nodos(a.raiz).find((n) => n.tipo === 'aparato' && n.nombre === 'MANDO');
  assert.equal(mando.hijos[0].nombre, 'CONT.');
  assert.match(mando.hijos[0].hijos.find((h) => h.tipo === 'consumo').lista.join(', '), /PLC 1 a 5/);
  assert.equal(a.tierra.barra, 'PE');
});

test('cableado a medias: muestra lo que hay y lista lo que no pudo seguir', () => {
  const t = enfriador(2);
  const kSop = idDe(t, 'SOP1', 'lc1e0910');
  const gm = idDe(t, 'SOP2', 'gv2me08');
  // se sacan los cables que salen del contactor SOP1 y los que llegan al guardamotor SOP2 por arriba
  t.cables = t.cables.filter((c) => !([c.de, c.a].some((x) => x.item === kSop && /T\d$/.test(x.borne))) && !([c.de, c.a].some((x) => x.item === gm && /L\d$/.test(x.borne))));
  t.cables.push({ id: 'roto', de: { item: 'no-existe', borne: '1' }, a: { item: kSop, borne: 'A1' } });
  const a = arbolDePotencia(t, cat);
  assert.equal(a.hay, true);
  assert.ok(a.faltantes.some((f) => /contactor SOP1/.test(f) && /se corta/.test(f)), a.faltantes.join('\n'));
  assert.ok(a.faltantes.some((f) => /guardamotor SOP2/.test(f) && /No se pudo seguir/.test(f)), a.faltantes.join('\n'));
  assert.ok(a.faltantes.some((f) => /1 cable que no se puede leer/.test(f)));
  assert.ok(nodos(a.raiz).some((n) => n.nombre === 'UNIDAD 1' && n.bornes && n.bornes.includes('5')), 'lo demás sigue');
  assert.ok(ramasEnTexto(a).some((r) => r.cortada));
  assert.ok(svgUnifilar(a).length === 1);
});

test('sin bornes de acometida: empieza en la térmica general y lo avisa', () => {
  const t = enfriador(2);
  ['R', 'S', 'T', 'N'].forEach((r) => {
    const id = idDe(t, r, 'borne-acometida');
    delete t.items[id];
    t.cables = t.cables.filter((c) => c.de.item !== id && c.a.item !== id);
  });
  const a = arbolDePotencia(t, cat);
  assert.match(a.faltantes[0], /bornes de acometida/);
  assert.match(a.faltantes[0], /térmica GENERAL/);
  assert.deepEqual(a.raiz.conductores, ['L1', 'L2', 'L3', 'N']);
  assert.ok(nodos(a.raiz).some((n) => n.tipo === 'distribucion'));
  assert.ok(nodos(a.raiz).some((n) => n.tipo === 'bornes' && n.nombre === 'UNIDAD 2'));
});

test('acometida sin unir (se borró la térmica general o falta su cable): igual muestra lo que hay', () => {
  // falta el cable de la acometida a la general
  const t = enfriador(2);
  const acometida = ['R', 'S', 'T', 'N'].map((r) => idDe(t, r, 'borne-acometida'));
  t.cables = t.cables.filter((c) => !acometida.includes(c.de.item) && !acometida.includes(c.a.item));
  const a = arbolDePotencia(t, cat);
  assert.ok(a.faltantes.some((f) => /no están unidos con ningún aparato/.test(f) && /térmica GENERAL/.test(f)), a.faltantes.join('\n'));
  assert.equal(a.raiz.nombre, 'Entrada');
  assert.ok(nodos(a.raiz).some((n) => n.tipo === 'bornes' && n.nombre === 'UNIDAD 2'), 'las ramas se siguen viendo');
  assert.equal(svgUnifilar(a).length, 1);
  assert.ok(mandoDeLogos(t, cat).logos.length === 2);
  // se borró la térmica general con sus cables: empieza en el diferencial
  const t2 = enfriador(2);
  const general = idDe(t2, 'GENERAL');
  delete t2.items[general];
  t2.cables = t2.cables.filter((c) => c.de.item !== general && c.a.item !== general);
  const a2 = arbolDePotencia(t2, cat);
  assert.ok(a2.faltantes.some((f) => /no están unidos con ningún aparato/.test(f)), a2.faltantes.join('\n'));
  assert.ok(nodos(a2.raiz).some((n) => n.tipo === 'bornes' && n.nombre === 'UNIDAD 1'));
  assert.ok(!a2.faltantes.some((f) => /No se pudo seguir desde la acometida hasta: contactor/.test(f)), a2.faltantes.join('\n'));
  // con solo los bornes de acometida cableados entre sí y ningún aparato: no se rompe
  const t3 = enfriador(2);
  t3.cables = [{ id: 'x', de: { item: acometida[0], borne: '1' }, a: { item: acometida[1], borne: '1' } }];
  assert.doesNotThrow(() => { arbolDePotencia(t3, cat); mandoDeLogos(t3, cat); tablaDeBornera(t3, cat); });
});

test('un tablero armado a mano, sin rótulos conocidos, también se sigue', () => {
  const t = tableroBase('a mano');
  agregarRiel(t);
  const l = agregarItem(t, 'borne-acometida', 'R');
  const n = agregarItem(t, 'borne-acometida', 'N');
  const term = agregarItem(t, 'pln6-c10', 'LUZ');
  const k = agregarItem(t, 'cmb025', 'K1');
  const sal = agregarItem(t, 'bornes-motor', 'SALIDA');
  nuevoCable(t, { item: l.id, borne: '1' }, { item: term.id, borne: '1' }, { seccion: 4 }, cat);
  nuevoCable(t, { item: n.id, borne: '1' }, { item: term.id, borne: '3/N' }, { seccion: 4 }, cat);
  nuevoCable(t, { item: term.id, borne: '2' }, { item: k.id, borne: '1' }, {}, cat);
  nuevoCable(t, { item: k.id, borne: '2' }, { item: sal.id, borne: 'U' }, {}, cat);
  const a = arbolDePotencia(t, cat);
  assert.deepEqual(a.faltantes, []);
  assert.deepEqual(a.ramas[0].map((x) => x.nombre), ['Acometida', 'LUZ', 'K1', 'SALIDA']);
  assert.deepEqual(a.ramas[0][3].bornes, ['U']);
  assert.deepEqual(a.ramas[0][1].conductores, ['R', 'N']);
  assert.deepEqual(a.ramas[0][1].secciones, [4]);
  assert.equal(mandoDeLogos(t, cat).logos.length, 0);
});

test('mando: cada entrada y cada salida del LOGO se sigue hasta el aparato (asignación propuesta)', () => {
  const t = enfriador(2);
  const antes = JSON.stringify(t);
  const m = mandoDeLogos(t, cat);
  assert.equal(JSON.stringify(t), antes);
  assert.equal(m.logos.length, 2);
  assert.deepEqual(m.faltantes, []);
  m.logos.forEach((l, i) => {
    const u = i + 1;
    assert.equal(l.nombre, `PLC ${u}`);
    assert.equal(l.entradas.length, 8);
    assert.equal(l.salidas.length, 4);
    assert.equal(l.alimentacion.fase.conectado, true);
    assert.equal(l.alimentacion.fase.desde, 'térmica MANDO');
    const [i1, i2, i3, i4, i5] = l.entradas;
    assert.equal(i1.usada, false, 'sin Shelly la marcha queda libre');
    assert.equal(i1.texto, 'Libre');
    assert.equal(i2.origen[0].nombre, `controlador NIVEL ${u}`);
    assert.equal(i2.marca, `PE2-AG${u}`);
    assert.equal(i2.comun, 'la fase del mando');
    assert.equal(i3.origen[0].nombre, `guardamotor SOP${u}`);
    assert.equal(i3.origen[0].borne, '22');
    assert.match(i4.texto, /controlador TEMP\./);
    assert.equal(i5.usada, false);
    const [q1, q2, q3, q4] = l.salidas;
    assert.equal(q1.destinos[0].nombre, `contactor SOP${u}`);
    assert.equal(q1.pasos[0].nombre, `guardamotor SOP${u}`);
    assert.equal(q1.pasos[0].detalle, 'contacto 13-14');
    assert.deepEqual(q1.maneja.map((x) => [x.nombre, x.bornes.join()]), [[`UNIDAD ${u}`, '1,2,3']]);
    assert.equal(q1.comun, 'la fase del mando');
    assert.equal(q1.marca, `PQ1-S${u}`);
    assert.equal(q2.destinos[0].nombre, `contactor BOM${u}`);
    assert.deepEqual(q2.maneja.map((x) => [x.nombre, x.bornes.join()]), [[`UNIDAD ${u}`, '5,6']]);
    assert.equal(q3.destinos[0].nombre, `relé DREN. ${u}`);
    assert.deepEqual(q3.maneja.map((x) => [x.nombre, x.bornes.join()]), [[`UNIDAD ${u}`, '7,8']]);
    assert.equal(q4.destinos[0].nombre, 'relé ALARMA');
    assert.equal(q4.destinos.length, 1, 'las Q4 de los otros PLC no son un destino');
    assert.deepEqual(q4.maneja.map((x) => [x.nombre, x.bornes.join()]), [['COMUNES', '3,4']]);
  });
});

test('mando con la asignación "relevamiento" en 5 unidades: contactos en serie y entradas con fase propia', () => {
  const t = enfriador(5, { asignacion: 'relevamiento' });
  const m = mandoDeLogos(t, cat);
  assert.equal(m.logos.length, 5);
  assert.deepEqual(m.faltantes, []);
  const l = m.logos[2];
  assert.equal(l.alimentacion.fase.desde, 'contactor CONT.');
  assert.equal(l.entradas[0].origen[0].nombre, 'guardamotor SOP3');
  assert.equal(l.entradas[1].origen[0].nombre, 'protector BOM3');
  assert.equal(l.entradas[1].comun, 'la fase S');
  assert.equal(l.entradas[3].usada, false);
  assert.equal(l.entradas[4].origen[0].nombre, 'contactor SOP3');
  assert.equal(l.entradas[6].origen[0].nombre, 'relé DREN. 3');
  assert.deepEqual(l.entradas[7].origen.map((o) => o.nombre), ['SHELLY', 'controlador TEMP.']);
  assert.match(l.entradas[7].texto, /controlador TEMP\..*→ SHELLY/);
  assert.equal(l.entradas[7].comun, 'la fase del mando');
});

test('mando a medias: dice qué entrada o salida no pudo seguir', () => {
  const t = enfriador(2);
  const plc = idDe(t, 'PLC 1');
  const kBom = idDe(t, 'BOM1', 'lc1e0910');
  const nivel = idDe(t, 'NIVEL 1');
  const toca = (c, item, borne) => [c.de, c.a].some((x) => x.item === item && x.borne === borne);
  t.cables = t.cables.filter((c) => !toca(c, kBom, 'A1') && !toca(c, nivel, '11') && !toca(c, plc, 'N'));
  const m = mandoDeLogos(t, cat);
  const l = m.logos[0];
  assert.equal(l.salidas[1].texto, 'No se pudo seguir');
  assert.match(l.salidas[1].sinSeguir, /Q2\.2|no llega/);
  assert.match(l.entradas[1].sinSeguir, /común 11/);
  assert.equal(l.entradas[1].origen[0].nombre, 'controlador NIVEL 1');
  assert.equal(l.alimentacion.neutro.conectado, false);
  assert.ok(m.faltantes.some((f) => /PLC 1, salida Q2/.test(f)));
  assert.ok(m.faltantes.some((f) => /PLC 1, entrada I2/.test(f)));
  assert.ok(m.faltantes.some((f) => /PLC 1: falta cablear la alimentación/.test(f)));
  assert.equal(m.logos[1].salidas[1].destinos[0].nombre, 'contactor BOM2', 'el otro PLC sigue bien');
});

test('bornera: acometida y cada unidad, con el cable y de dónde viene', () => {
  const t = enfriador(2);
  const antes = JSON.stringify(t);
  const b = tablaDeBornera(t, cat);
  assert.equal(JSON.stringify(t), antes);
  assert.equal(b.hay, true);
  assert.deepEqual(b.grupos.map((g) => g.titulo), ['Acometida', 'COMUNES', 'UNIDAD 1', 'UNIDAD 2']);
  const ac = b.grupos[0];
  assert.deepEqual(ac.filas.map((f) => f.borne), ['R', 'S', 'T', 'N', 'PE']);
  assert.equal(ac.filas[0].cables[0].marca, 'R');
  assert.equal(ac.filas[0].cables[0].viene, 'térmica GENERAL, borne 1');
  assert.equal(ac.filas[0].cables[0].seccion, 10);
  assert.equal(ac.filas[3].nombre, 'Neutro');
  assert.equal(ac.filas[4].tipo, 'tierra');
  const u1 = b.grupos[2];
  assert.deepEqual(u1.filas.map((f) => f.borne), ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12']);
  assert.equal(u1.filas[0].nombre, 'Soplador R');
  assert.equal(u1.filas[0].cables[0].viene, 'contactor SOP1, borne 2/T1');
  assert.equal(u1.filas[4].cables[0].viene, 'contactor BOM1, borne 2/T1');
  assert.equal(u1.filas[9].cables[0].viene, 'controlador NIVEL 1, borne E1');
  assert.deepEqual(u1.libres, []);
  assert.ok(b.sinNumero > 0, 'la propuesta deja cables sin número');
  numerarCables(t, cat);
  const b2 = tablaDeBornera(t, cat);
  assert.equal(b2.sinNumero, 0);
  assert.ok(b2.grupos[2].filas.every((f) => f.cables.every((c) => c.marca)));
});

test('bornera: un borne sin cable queda marcado como libre', () => {
  const t = enfriador(1);
  const u = idDe(t, 'UNIDAD 1');
  t.cables = t.cables.filter((c) => ![c.de, c.a].some((x) => x.item === u && (x.borne === '10' || x.borne === '10b')));
  const g = tablaDeBornera(t, cat).grupos.find((x) => x.titulo === 'UNIDAD 1');
  assert.deepEqual(g.libres, ['10']);
  assert.deepEqual(g.filas[9].cables, []);
});

test('textos auxiliares', () => {
  assert.deepEqual(compactarNombres(['PLC 1', 'PLC 2', 'PLC 3', 'TEMP.', 'NIVEL 2', 'NIVEL 1', 'PLC 5']), ['NIVEL 1, NIVEL 2', 'PLC 1 a 3', 'PLC 5', 'TEMP.']);
  assert.equal(textoSeccion([]), '');
  assert.equal(textoSeccion([2.5]), '2,5 mm²');
  assert.equal(textoSeccion([0.75, 1.5, 4]), '0,75 a 4 mm²');
});
