// Pruebas del cableado: bornes de cada componente, cables, recorridos, lista, redes, revisión y cableado propuesto.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CATALOGO_BASE } from '../js/catalogo.js';
import { generarDesdePreseleccion, tableroBase, agregarRiel, agregarItem } from '../js/plantillas.js';
import { evaluar, acomodar, quitarItem } from '../js/layout.js';
import { agregarUnidad } from '../js/extras.js';
import { bornesDe, modeloDe, calibreDe, tipoPorRotulo, CLASES, TIPOS_DE_BORNE } from '../js/bornes.js';
import {
  SECCIONES, COLORES, CALIBRE_MAXIMO, HOLGURA_POR_EXTREMO, NOTA_PROPUESTA, SUPUESTOS_CABLEADO, ASIGNACIONES_LOGO,
  seccionMinima, nuevoCable, quitarCable, cablesDe, limpiarCables, quitarCablesPropuestos, posicionBorne, rutaDeCable,
  listaDeCables, resumenDeCables, redes, numerarCables, revisarCableado, cablearPreseleccion,
} from '../js/cableado.js';

const cat = Object.fromEntries(CATALOGO_BASE.map((c) => [c.id, c]));
const HEREDADAS = ['constructor', 'toString', '__proto__', 'hasOwnProperty', 'valueOf'];

/** Tablero de un riel con los aparatos pedidos ya colocados. Devuelve { t, ids } en el mismo orden. */
function armar(lista, { ancho = 900, rieles = 1 } = {}) {
  const t = tableroBase('prueba');
  t.placa = { ancho, alto: 300 * rieles };
  for (let i = 0; i < rieles; i += 1) agregarRiel(t);
  const ids = lista.map(([comp, etiqueta, riel = 0]) => {
    const it = agregarItem(t, comp, etiqueta);
    t.sinUbicar = t.sinUbicar.filter((x) => x !== it.id);
    t.rieles[riel].items.push(it.id);
    return it.id;
  });
  return { t, ids };
}

function enfriador(unidades, extra = {}) {
  const t = generarDesdePreseleccion('enfriador', { unidades, ...extra });
  acomodar(t, cat, 'equilibrado');
  return t;
}

const errores = (t) => revisarCableado(t, cat).filter((x) => x.nivel === 'error');
const conectados = (t) => {
  const s = new Set();
  t.cables.forEach((c) => { s.add(`${c.de.item}|${c.de.borne}`); s.add(`${c.a.item}|${c.a.borne}`); });
  return s;
};

// ---------------------------------------------------------------------------
// Bornes y modelo de cada componente
// ---------------------------------------------------------------------------
test('cada componente del catálogo tiene bornes bien formados', () => {
  CATALOGO_BASE.forEach((comp) => {
    const bornes = bornesDe(comp);
    assert.ok(Array.isArray(bornes), comp.id);
    if (comp.hueco) { assert.equal(bornes.length, 0, `${comp.id}: una reserva no tiene bornes`); return; }
    if (comp.id !== 'tope-riel') assert.ok(bornes.length > 0, `${comp.id}: tiene bornes`);
    const ids = bornes.map((b) => b.id);
    assert.equal(new Set(ids).size, ids.length, `${comp.id}: ids únicos`);
    bornes.forEach((b) => {
      assert.equal(typeof b.id, 'string');
      assert.ok(b.id.length > 0);
      assert.ok(b.nombre, `${comp.id} ${b.id}: nombre`);
      assert.ok(b.x >= 0 && b.x <= 1, `${comp.id} ${b.id}: x = ${b.x}`);
      assert.ok(b.lado === 'arriba' || b.lado === 'abajo', `${comp.id} ${b.id}: lado`);
      assert.ok(TIPOS_DE_BORNE.includes(b.tipo), `${comp.id} ${b.id}: tipo ${b.tipo}`);
      assert.ok(!(b.id in Object.prototype), `${comp.id} ${b.id}: no es una clave heredada`);
    });
  });
});

test('el modelo de cada componente solo nombra bornes que existen', () => {
  CATALOGO_BASE.forEach((comp) => {
    const ids = new Set(bornesDe(comp).map((b) => b.id));
    const m = modeloDe(comp);
    const existe = (b, que) => assert.ok(ids.has(b), `${comp.id}: ${que} nombra el borne "${b}", que no existe`);
    assert.ok(CLASES.includes(m.clase), `${comp.id}: clase ${m.clase}`);
    ['polos', 'contactos', 'entradas', 'salidas', 'puentes'].forEach((k) => assert.ok(Array.isArray(m[k]), `${comp.id}: ${k}`));
    m.polos.forEach((p) => { assert.equal(p.length, 2); p.forEach((b) => existe(b, 'polos')); assert.notEqual(p[0], p[1]); });
    if (m.bobina) { assert.equal(m.bobina.length, 2); m.bobina.forEach((b) => existe(b, 'bobina')); }
    if (m.alimentacion) { assert.equal(m.alimentacion.length, 2); m.alimentacion.forEach((b) => existe(b, 'alimentacion')); }
    m.contactos.forEach((c) => {
      existe(c.comun, 'contactos');
      assert.ok(c.na || c.nc, `${comp.id}: un contacto tiene que cerrar contra algo`);
      if (c.na) existe(c.na, 'contactos');
      if (c.nc) existe(c.nc, 'contactos');
    });
    m.entradas.forEach((b) => existe(b, 'entradas'));
    m.salidas.forEach((s) => { assert.equal(s.length, 2); s.forEach((b) => existe(b, 'salidas')); });
    m.puentes.forEach((g) => { assert.ok(g.length >= 2); g.forEach((b) => existe(b, 'puentes')); });
    ['vigila', 'sonda', 'electrodos'].forEach((k) => { if (m[k]) m[k].forEach((b) => existe(b, k)); });
    assert.equal(typeof m.verificar, 'boolean');
    if (m.verificar) assert.ok(m.nota, `${comp.id}: lo que hay que verificar tiene que estar explicado`);
  });
});

test('designaciones de norma en los aparatos conocidos', () => {
  const ids = (id) => bornesDe(cat[id]).map((b) => b.id);
  const tiene = (id, lista) => lista.forEach((b) => assert.ok(ids(id).includes(b), `${id}: falta ${b}`));
  tiene('gv2me08', ['1/L1', '3/L2', '5/L3', '2/T1', '4/T2', '6/T3', '13', '14', '21', '22']);
  tiene('lc1e0910', ['1/L1', '3/L2', '5/L3', '2/T1', '4/T2', '6/T3', 'A1', 'A2', '13', '14']);
  tiene('rxm-zocalo', ['A1', 'A2', '11', '12', '14']);
  tiene('rut34', ['L1', 'L2', 'L3', 'N', '11', '12', '13', '14']);
  tiene('logo-230rce', ['L1', 'N', 'I1', 'I8', 'Q1.1', 'Q1.2', 'Q4.1', 'Q4.2']);
  tiene('cmb025', ['A1', 'A2', '1', '2', '3', '4']);

  const logo = modeloDe(cat['logo-230rce']);
  assert.equal(logo.clase, 'logo');
  assert.deepEqual(logo.entradas, ['I1', 'I2', 'I3', 'I4', 'I5', 'I6', 'I7', 'I8']);
  assert.deepEqual(logo.salidas, [['Q1.1', 'Q1.2'], ['Q2.1', 'Q2.2'], ['Q3.1', 'Q3.2'], ['Q4.1', 'Q4.2']]);
  assert.deepEqual(logo.alimentacion, ['L1', 'N']);

  assert.equal(modeloDe(cat['easy9-mcb-4p']).clase, 'interruptor');
  assert.equal(modeloDe(cat['easy9-mcb-4p']).polos.length, 4);
  assert.equal(modeloDe(cat['easy9-rccb-4p']).clase, 'diferencial');
  assert.equal(modeloDe(cat['pln6-c10']).polos.length, 2);
  assert.equal(modeloDe(cat.gv2me08).clase, 'guardamotor');
  assert.equal(modeloDe(cat.gv2me08).polos.length, 3);
  assert.deepEqual(modeloDe(cat.lc1e0910).bobina, ['A1', 'A2']);
  assert.equal(modeloDe(cat['rxm-zocalo']).clase, 'rele');
  assert.deepEqual(modeloDe(cat['rxm-zocalo']).contactos[0], { comun: '11', na: '14', nc: '12' });
  assert.equal(modeloDe(cat['jieli-407']).clase, 'distribuidor');
  assert.equal(modeloDe(cat['jieli-407']).puentes.length, 4);
  assert.equal(modeloDe(cat['barra-pe']).puentes.length, 1);
  assert.equal(modeloDe(cat['bornes-unidad']).clase, 'paso');
  assert.equal(modeloDe(cat['bornes-unidad']).puentes.length, 12);
  // los polos y los puentes no se pisan: un polo nunca es un puente permanente
  assert.equal(modeloDe(cat['easy9-mcb-4p']).puentes.length, 0);
});

test('calibre de las protecciones y tipo de un borne suelto según su rótulo', () => {
  assert.equal(modeloDe(cat['easy9-mcb-4p']).calibre, 40);
  assert.equal(modeloDe(cat['pln6-c10']).calibre, 10);
  assert.equal(modeloDe(cat['jieli-c2']).calibre, 2);
  assert.equal(modeloDe(cat.gv2me08).calibre, 4);
  assert.equal(modeloDe(cat.lc1e0910).calibre, null);
  assert.equal(calibreDe({ id: 'x', nombre: 'Térmica 2P C16', ref: '4500 A' }), 16);
  assert.equal(calibreDe({ id: 'x', nombre: 'Guardamotor 6–10 A' }), 10);
  assert.equal(calibreDe({ id: 'x', nombre: 'Cosa sin dato' }), null);
  assert.equal(calibreDe(null), null);

  assert.equal(tipoPorRotulo('N'), 'neutro');
  assert.equal(tipoPorRotulo(' pe '), 'tierra');
  assert.equal(tipoPorRotulo('R'), 'fase');
  assert.equal(tipoPorRotulo('COMUNES'), null);
  const acometida = cat['borne-acometida'];
  assert.ok(bornesDe(acometida, { etiqueta: 'N' }).every((b) => b.tipo === 'neutro'));
  assert.ok(bornesDe(acometida, { etiqueta: 'PE' }).every((b) => b.tipo === 'tierra'));
  assert.ok(bornesDe(acometida, { etiqueta: 'S' }).every((b) => b.tipo === 'fase'));
  assert.ok(bornesDe(acometida).every((b) => b.tipo === 'fase'), 'la lista compartida no se modifica');
});

test('respaldo para componentes propios o desconocidos: por grupo y ancho', () => {
  const propio = (grupo, ancho, nombre = 'Propio') => ({ id: `mio-${grupo}-${ancho}`, nombre, marca: '', ref: '', ancho, alto: 85, prof: 70, grupo });
  const revisar = (comp) => {
    const bornes = bornesDe(comp);
    const ids = new Set(bornes.map((b) => b.id));
    assert.equal(ids.size, bornes.length);
    bornes.forEach((b) => assert.ok(b.x >= 0 && b.x <= 1, `${comp.id}: x = ${b.x}`));
    const m = modeloDe(comp);
    [...m.polos.flat(), ...(m.bobina || []), ...(m.alimentacion || []), ...m.entradas, ...m.salidas.flat(), ...m.puentes.flat(),
      ...m.contactos.flatMap((c) => [c.comun, c.na, c.nc].filter(Boolean))].forEach((b) => assert.ok(ids.has(b), `${comp.id}: ${b}`));
    return m;
  };
  assert.equal(revisar(propio('termica', 18)).polos.length, 1);
  assert.equal(revisar(propio('termica', 36)).polos.length, 2);
  assert.equal(revisar(propio('cabecera', 72)).polos.length, 4);
  assert.equal(revisar(propio('cabecera', 72, 'Diferencial 4P')).clase, 'diferencial');
  assert.equal(revisar(propio('otros', 54)).polos.length, 3);
  assert.equal(revisar(propio('guardamotor', 45)).clase, 'guardamotor');
  const k = revisar(propio('contactor', 54));
  assert.equal(k.clase, 'contactor');
  assert.deepEqual(k.bobina, ['A1', 'A2']);
  assert.equal(k.polos.length, 3);
  assert.equal(revisar(propio('contactor', 36)).polos.length, 2);
  assert.equal(revisar(propio('rele', 27)).clase, 'rele');
  assert.equal(revisar(propio('plc', 72)).entradas.length, 8);
  assert.equal(revisar(propio('control', 36)).clase, 'control');
  assert.equal(revisar(propio('bornera', 30)).clase, 'paso');
  // todo respaldo es una propuesta a verificar
  [propio('termica', 18), propio('contactor', 54), propio('control', 36), propio('otros', 36)].forEach((c) => {
    assert.equal(modeloDe(c).verificar, true);
    assert.equal(modeloDe(c).respaldo, true);
    assert.ok(modeloDe(c).nota);
  });
  // datos rotos o sin medidas: no rompe
  [null, undefined, 'texto', 7, {}, { ancho: -3 }, { ancho: 'x', grupo: 'termica' }, { ancho: 9999, grupo: 'otros' }, { grupo: 'constructor' }].forEach((c) => {
    assert.ok(Array.isArray(bornesDe(c)));
    assert.ok(Array.isArray(modeloDe(c).polos));
  });
  assert.equal(bornesDe({ ...propio('termica', 36), hueco: true }).length, 0);
  // un id heredado de Object no pasa por componente conocido
  HEREDADAS.forEach((id) => assert.equal(modeloDe({ id, nombre: 'X', ancho: 18, grupo: 'otros' }).respaldo, true, id));
});

// ---------------------------------------------------------------------------
// Secciones y colores
// ---------------------------------------------------------------------------
test('secciones, colores y tabla de calibres', () => {
  assert.ok(SECCIONES.length >= 6);
  SECCIONES.forEach((s, i) => { assert.ok(s > 0); if (i) assert.ok(s > SECCIONES[i - 1], 'ordenadas de menor a mayor'); });
  [1, 1.5, 2.5, 4, 6, 10].forEach((s) => assert.ok(SECCIONES.includes(s)));
  const ids = COLORES.map((c) => c.id);
  assert.equal(new Set(ids).size, ids.length);
  COLORES.forEach((c) => { assert.ok(c.nombre); assert.match(c.hex, /^#[0-9a-f]{6}$/i); });
  ['marron', 'negro', 'rojo', 'celeste', 'verde-amarillo'].forEach((id) => assert.ok(ids.includes(id), id));
  CALIBRE_MAXIMO.forEach((f, i) => {
    assert.ok(SECCIONES.includes(f.seccion));
    if (i) { assert.ok(f.seccion > CALIBRE_MAXIMO[i - 1].seccion); assert.ok(f.amperes > CALIBRE_MAXIMO[i - 1].amperes); }
  });
  assert.equal(seccionMinima(10), 1);
  assert.equal(seccionMinima(16), 2.5);
  assert.equal(seccionMinima(40), 10);
  assert.equal(seccionMinima(5000), null);
});

// ---------------------------------------------------------------------------
// Alta, baja y limpieza
// ---------------------------------------------------------------------------
test('nuevoCable agrega un cable completo', () => {
  const { t, ids: [a, b] } = armar([['pln6-c10', 'BOMBA 1'], ['lc1e0910', 'BOM1']]);
  const c = nuevoCable(t, { item: a, borne: '2' }, { item: b, borne: '1/L1' }, { seccion: 1.5, color: 'negro', tipo: 'potencia', etiqueta: 'X1' });
  assert.equal(t.cables.length, 1);
  assert.equal(t.cables[0], c);
  assert.deepEqual({ ...c, id: 0 }, { id: 0, de: { item: a, borne: '2' }, a: { item: b, borne: '1/L1' }, seccion: 1.5, color: 'negro', tipo: 'potencia', etiqueta: 'X1' });
  assert.equal(typeof c.id, 'string');
  // sin datos: se completan según el tipo de borne
  const m = nuevoCable(t, { item: b, borne: 'A1' }, { item: b, borne: '13' });
  assert.equal(m.tipo, 'mando');
  assert.ok(SECCIONES.includes(m.seccion));
  assert.ok(COLORES.some((x) => x.id === m.color));
  assert.equal(m.etiqueta, '');
  assert.notEqual(m.id, c.id);
  const n = nuevoCable(t, { item: a, borne: '4/N' }, { item: a, borne: '3/N' });
  assert.equal(n.tipo, 'neutro');
  assert.equal(n.color, 'celeste');
});

test('nuevoCable rechaza lo inválido con un texto claro', () => {
  const { t, ids: [a, b, hueco] } = armar([['pln6-c10', 'BOMBA 1'], ['lc1e0910', 'BOM1'], ['reserva-18', '']]);
  const A = { item: a, borne: '2' };
  const Z = { item: b, borne: '1/L1' };
  const falla = (de, hasta, datos, re) => {
    const antes = (t.cables || []).length;
    assert.throws(() => nuevoCable(t, de, hasta, datos), (e) => e instanceof Error && re.test(e.message), `${JSON.stringify(de)} -> ${JSON.stringify(hasta)}`);
    assert.equal((t.cables || []).length, antes, 'no queda nada agregado');
  };
  falla({ item: 'no-existe', borne: '2' }, Z, {}, /no existe/);
  falla(A, { item: 'no-existe', borne: '2' }, {}, /no existe/);
  falla({ item: a, borne: '99' }, Z, {}, /no tiene un borne "99"/);
  falla(A, { item: b, borne: 'Z9' }, {}, /no tiene un borne/);
  falla(A, { item: a, borne: '2' }, {}, /mismo borne/);
  falla(A, { item: hueco, borne: '1' }, {}, /reserva/);
  falla(null, Z, {}, /origen/);
  falla(A, undefined, {}, /destino/);
  falla({ item: a }, Z, {}, /origen/);
  falla(A, { item: b, borne: 7 }, {}, /destino/);
  falla(A, Z, { tipo: 'cualquiera' }, /Tipo de cable/);
  falla(A, Z, { color: 'fucsia' }, /Color/);
  falla(A, Z, { seccion: 0 }, /sección/);
  falla(A, Z, { seccion: 'gruesa' }, /sección/);
  // claves heredadas de Object: nunca son un aparato ni un borne
  HEREDADAS.forEach((k) => {
    falla({ item: k, borne: '2' }, Z, {}, /no existe/);
    falla(A, { item: b, borne: k }, {}, /no tiene un borne/);
    falla(A, Z, { color: k }, /Color/);
    falla(A, Z, { tipo: k }, /Tipo de cable/);
  });
  assert.throws(() => nuevoCable(null, A, Z), /tablero/);

  nuevoCable(t, A, Z);
  falla(A, Z, {}, /Ya hay un cable/);
  falla(Z, A, {}, /Ya hay un cable/); // al revés es el mismo cable
  assert.equal(t.cables.length, 1);
});

test('quitarCable, cablesDe y limpiarCables', () => {
  const { t, ids: [a, b, c] } = armar([['pln6-c10', 'BOMBA 1'], ['lc1e0910', 'BOM1'], ['rxm-zocalo', 'DREN. 1']]);
  assert.equal(quitarCable(t, 'nada'), false);
  assert.deepEqual(cablesDe(t, a), []);
  assert.equal(limpiarCables(t), 0);
  const c1 = nuevoCable(t, { item: a, borne: '2' }, { item: b, borne: '1/L1' });
  const c2 = nuevoCable(t, { item: b, borne: 'A1' }, { item: c, borne: '14' });
  const c3 = nuevoCable(t, { item: c, borne: 'A1' }, { item: c, borne: '11' });
  assert.deepEqual(cablesDe(t, a).map((x) => x.id), [c1.id]);
  assert.deepEqual(cablesDe(t, b).map((x) => x.id), [c1.id, c2.id]);
  assert.deepEqual(cablesDe(t, c).map((x) => x.id), [c2.id, c3.id]);
  assert.deepEqual(cablesDe(t, 'constructor'), []);
  assert.equal(limpiarCables(t, cat), 0, 'no saca nada si todo existe');
  assert.equal(quitarCable(t, c3.id), true);
  assert.equal(quitarCable(t, c3.id), false);
  assert.equal(t.cables.length, 2);

  // se saca un aparato: sus cables quedan colgando
  quitarItem(t, a);
  assert.equal(limpiarCables(t, cat), 1);
  assert.deepEqual(t.cables.map((x) => x.id), [c2.id]);
  // el aparato cambia de modelo y pierde el borne
  t.items[c].comp = 'jieli-c2';
  assert.equal(limpiarCables(t, cat), 1);
  assert.equal(t.cables.length, 0);
  assert.equal(limpiarCables(t, cat), 0);

  // datos importados rotos u hostiles
  t.cables = [null, 7, 'x', {}, { id: 'q', de: { item: '__proto__', borne: 'A1' }, a: { item: b, borne: 'A1' } },
    { id: 'w', de: { item: b, borne: 'constructor' }, a: { item: b, borne: 'A1' } },
    { id: 'm', de: { item: b, borne: 'A1' }, a: { item: b, borne: 'A1' } },
    { id: 'ok', de: { item: b, borne: 'A1' }, a: { item: b, borne: 'A2' }, seccion: 1, color: 'gris', tipo: 'mando', etiqueta: '' }];
  assert.equal(limpiarCables(t, cat), 7);
  assert.deepEqual(t.cables.map((x) => x.id), ['ok']);
  t.cables = 'no es una lista';
  assert.equal(limpiarCables(t, cat), 0);
  assert.deepEqual(t.cables, []);
  assert.equal(limpiarCables(null), 0);
});

// ---------------------------------------------------------------------------
// Posición de los bornes y recorridos
// ---------------------------------------------------------------------------
test('posicionBorne cae dentro de la placa, del lado correcto del aparato', () => {
  for (const n of [1, 2, 5, 8]) {
    const t = enfriador(n);
    const ev = evaluar(t, cat);
    assert.equal(ev.sinUbicar.length, 0);
    let vistos = 0;
    ev.rieles.forEach((r) => r.items.forEach((e) => {
      bornesDe(e.comp, e.it).forEach((b) => {
        const p = posicionBorne(ev, cat, e.id, b.id);
        assert.ok(p, `${n}u ${e.comp.id} ${b.id}`);
        assert.ok(p.x >= -0.01 && p.x <= t.placa.ancho + 0.01, `${n}u ${e.comp.id} ${b.id}: x = ${p.x}`);
        assert.ok(p.y >= -0.01 && p.y <= t.placa.alto + 0.01, `${n}u ${e.comp.id} ${b.id}: y = ${p.y}`);
        assert.ok(p.x >= r.geo.x0 + e.x - 0.01 && p.x <= r.geo.x0 + e.x + e.ancho + 0.01, 'dentro del ancho del aparato');
        assert.equal(p.lado, b.lado);
        assert.equal(p.riel, r.indice);
        if (b.lado === 'arriba') assert.ok(p.y < r.geo.yCentro); else assert.ok(p.y > r.geo.yCentro);
        vistos += 1;
      });
    }));
    assert.ok(vistos > 50 * n);
  }
});

test('posicionBorne devuelve null cuando no hay dónde', () => {
  const t = enfriador(1);
  const id = t.rieles[0].items[0];
  const borne = bornesDe(cat[t.items[id].comp], t.items[id])[0].id;
  let ev = evaluar(t, cat);
  assert.ok(posicionBorne(ev, cat, id, borne));
  assert.equal(posicionBorne(ev, cat, id, 'no-existe'), null);
  assert.equal(posicionBorne(ev, cat, 'no-existe', borne), null);
  assert.equal(posicionBorne(ev, cat, 'constructor', 'toString'), null);
  assert.equal(posicionBorne(null, cat, id, borne), null);
  // sin ubicar: no está en ningún riel
  t.rieles[0].items = t.rieles[0].items.filter((x) => x !== id);
  t.sinUbicar.push(id);
  ev = evaluar(t, cat);
  assert.equal(posicionBorne(ev, cat, id, borne), null);
});

function revisarRuta(t, ev, cable, r, holgura = HOLGURA_POR_EXTREMO) {
  const pa = posicionBorne(ev, cat, cable.de.item, cable.de.borne);
  const pb = posicionBorne(ev, cat, cable.a.item, cable.a.borne);
  assert.ok(r.puntos.length >= 2 || (Math.abs(pa.x - pb.x) < 1e-6 && Math.abs(pa.y - pb.y) < 1e-6));
  let suma = 0;
  for (let i = 1; i < r.puntos.length; i += 1) {
    const dx = Math.abs(r.puntos[i][0] - r.puntos[i - 1][0]);
    const dy = Math.abs(r.puntos[i][1] - r.puntos[i - 1][1]);
    assert.ok(dx < 1e-6 || dy < 1e-6, `tramo ${i} en diagonal: ${JSON.stringify(r.puntos)}`);
    suma += dx + dy;
  }
  r.puntos.forEach(([x, y]) => {
    assert.ok(x >= -0.01 && x <= t.placa.ancho + 0.01 && y >= -0.01 && y <= t.placa.alto + 0.01, `punto fuera de la placa: ${x}, ${y}`);
  });
  if (r.puntos.length) {
    assert.ok(Math.abs(r.puntos[0][0] - pa.x) < 1e-6 && Math.abs(r.puntos[0][1] - pa.y) < 1e-6, 'empieza en el borne de origen');
    const fin = r.puntos[r.puntos.length - 1];
    assert.ok(Math.abs(fin[0] - pb.x) < 1e-6 && Math.abs(fin[1] - pb.y) < 1e-6, 'termina en el borne de destino');
  }
  assert.ok(Math.abs(suma + 2 * holgura - r.largo) < 1e-6, 'el largo es la suma de los tramos más la holgura');
  const recta = Math.hypot(pa.x - pb.x, pa.y - pb.y);
  assert.ok(r.largo - 2 * holgura >= recta - 1e-6, `más corto que la línea recta: ${r.largo} < ${recta}`);
  assert.equal(typeof r.directo, 'boolean');
}

test('toda ruta va en tramos horizontales o verticales y no es más corta que la línea recta', () => {
  for (const n of [1, 2, 5, 8]) {
    const t = enfriador(n);
    cablearPreseleccion(t, cat);
    const ev = evaluar(t, cat);
    let porCanal = 0;
    t.cables.forEach((c) => {
      const r = rutaDeCable(t, ev, cat, c);
      revisarRuta(t, ev, c, r);
      if (!r.directo) porCanal += 1;
    });
    assert.ok(porCanal > t.cables.length * 0.9, `${n}u: casi todos los cables van por el cablecanal (${porCanal} de ${t.cables.length})`);
  }
});

test('la ruta entra al canal del lado del borne y respeta la holgura pedida', () => {
  const { t, ids: [a, b] } = armar([['pln6-c10', 'BOMBA 1', 0], ['lc1e0910', 'BOM1', 1]], { rieles: 2 });
  const c = nuevoCable(t, { item: a, borne: '2' }, { item: b, borne: '1/L1' });
  const ev = evaluar(t, cat);
  const pa = posicionBorne(ev, cat, a, '2');
  const pb = posicionBorne(ev, cat, b, '1/L1');
  const r = rutaDeCable(t, ev, cat, c);
  revisarRuta(t, ev, c, r);
  assert.equal(r.directo, false);
  // sale del borne de abajo de la fila 1 y entra por arriba a la fila 2: usa el canal que queda entre las dos
  const canal = ev.geo.canales.find((k) => k.tipo === 'h' && k.fila === 1);
  const yEje = canal.y + canal.h / 2;
  assert.ok(r.puntos.some((p) => Math.abs(p[1] - yEje) < 1e-6), 'pasa por el eje del canal del medio');
  assert.ok(Math.abs(r.largo - (Math.abs(pa.x - pb.x) + Math.abs(pa.y - pb.y) + 2 * HOLGURA_POR_EXTREMO)) < 1e-6);
  assert.equal(HOLGURA_POR_EXTREMO, 60);
  // holgura a elección
  const sin = rutaDeCable(t, ev, cat, c, { holgura: 0 });
  revisarRuta(t, ev, c, sin, 0);
  assert.ok(Math.abs(r.largo - sin.largo - 120) < 1e-6);
  assert.ok(Math.abs(rutaDeCable(t, ev, cat, c, { holgura: 25 }).largo - sin.largo - 50) < 1e-6);
  assert.equal(rutaDeCable(t, ev, cat, c, { holgura: -5 }).largo, r.largo, 'una holgura negativa no vale');
  assert.equal(rutaDeCable(t, ev, cat, c, { holgura: 'mucha' }).largo, r.largo);
  assert.equal(rutaDeCable(t, ev, cat, c, null).largo, r.largo);

  // de arriba a arriba en la misma fila: sube al canal de encima y vuelve a bajar
  const d = nuevoCable(t, { item: a, borne: '1' }, { item: a, borne: '3/N' });
  const rd = rutaDeCable(t, ev, cat, d, { holgura: 0 });
  revisarRuta(t, ev, d, rd, 0);
  const arriba = ev.geo.canales.find((k) => k.tipo === 'h' && k.fila === 0);
  const p1 = posicionBorne(ev, cat, a, '1');
  const p3 = posicionBorne(ev, cat, a, '3/N');
  assert.ok(Math.abs(rd.largo - (2 * (p1.y - (arriba.y + arriba.h / 2)) + Math.abs(p1.x - p3.x))) < 1e-6);
});

test('sin camino por canales la ruta es directa y en escuadra', () => {
  // bornera en riel propio, fuera del marco: debajo de ese riel no hay cablecanal
  const t = enfriador(5);
  const ev = evaluar(t, cat);
  const ultimo = ev.rieles[ev.rieles.length - 1];
  assert.ok(ultimo.geo.fueraDelMarco);
  const [u1, u2] = ultimo.items.filter((e) => e.comp.id === 'bornes-unidad').map((e) => e.id);
  const c = nuevoCable(t, { item: u1, borne: '1b' }, { item: u2, borne: '3b' });
  const r = rutaDeCable(t, ev, cat, c);
  assert.equal(r.directo, true);
  revisarRuta(t, ev, c, r);
  // un borne con canal y otro sin canal: también directa
  const gm = ev.rieles[0].items.find((e) => e.comp.id === 'gv2me08').id;
  const d = nuevoCable(t, { item: gm, borne: '2/T1' }, { item: u1, borne: '2b' });
  const rd = rutaDeCable(t, ev, cat, d);
  assert.equal(rd.directo, true);
  revisarRuta(t, ev, d, rd);
  assert.equal(rd.puntos.length, 3);

  // tablero sin cablecanal
  const s = armar([['pln6-c10', 'A', 0], ['lc1e0910', 'B', 1]], { rieles: 2 });
  s.t.canal.ancho = 0;
  const e = nuevoCable(s.t, { item: s.ids[0], borne: '2' }, { item: s.ids[1], borne: '1/L1' });
  const evS = evaluar(s.t, cat);
  const rs = rutaDeCable(s.t, evS, cat, e);
  assert.equal(rs.directo, true);
  revisarRuta(s.t, evS, e, rs);
});

test('un cable con un aparato sin ubicar no tiene recorrido', () => {
  const { t, ids: [a, b] } = armar([['pln6-c10', 'BOMBA 1'], ['lc1e0910', 'BOM1']]);
  const c = nuevoCable(t, { item: a, borne: '2' }, { item: b, borne: '1/L1' });
  t.rieles[0].items = [a];
  t.sinUbicar = [b];
  const ev = evaluar(t, cat);
  const r = rutaDeCable(t, ev, cat, c);
  assert.deepEqual(r.puntos, []);
  assert.equal(r.largo, 0);
  assert.equal(r.sinUbicar, true);
  const [f] = listaDeCables(t, ev, cat);
  assert.equal(f.largo, 0);
  assert.equal(f.largoCorte, 0);
  assert.equal(f.sinUbicar, true);
  assert.equal(f.a.riel, null);
  assert.equal(f.de.riel, 0);
  // cables ilegibles: tampoco rompen
  assert.equal(rutaDeCable(t, ev, cat, null).largo, 0);
  assert.equal(rutaDeCable(t, ev, cat, { de: { item: 'constructor', borne: 'x' }, a: { item: a, borne: '2' } }).largo, 0);
});

// ---------------------------------------------------------------------------
// Lista y resumen
// ---------------------------------------------------------------------------
test('lista de cables: una fila por cable, largos de corte hacia arriba a 10 mm y orden estable', () => {
  const t = enfriador(2);
  cablearPreseleccion(t, cat);
  const ev = evaluar(t, cat);
  const lista = listaDeCables(t, ev, cat);
  assert.equal(lista.length, t.cables.length);
  assert.equal(new Set(lista.map((f) => f.cable.id)).size, t.cables.length);
  lista.forEach((f) => {
    assert.ok(t.cables.includes(f.cable));
    const r = rutaDeCable(t, ev, cat, f.cable);
    assert.ok(Math.abs(f.largo - r.largo) < 1e-9);
    assert.equal(f.largoCorte % 10, 0);
    assert.ok(f.largoCorte >= f.largo - 1e-6 && f.largoCorte < f.largo + 10, `${f.largo} -> ${f.largoCorte}`);
    assert.ok(f.largo >= 2 * HOLGURA_POR_EXTREMO);
    assert.equal(f.de.borne, f.cable.de.borne);
    assert.equal(f.a.borne, f.cable.a.borne);
    assert.equal(typeof f.de.etiqueta, 'string');
    assert.ok(f.de.etiqueta.length > 0 && f.a.etiqueta.length > 0);
    assert.equal(f.de.riel, posicionBorne(ev, cat, f.cable.de.item, f.cable.de.borne).riel);
    assert.equal(f.a.riel, posicionBorne(ev, cat, f.cable.a.item, f.cable.a.borne).riel);
  });
  // agrupada por tipo, en el orden potencia, neutro, tierra, mando
  const orden = ['potencia', 'neutro', 'tierra', 'mando'];
  const tipos = lista.map((f) => orden.indexOf(f.cable.tipo));
  assert.deepEqual(tipos, [...tipos].sort((a, b) => a - b));
  // estable: igual entre llamadas y aunque los cables estén guardados en otro orden
  const ids = lista.map((f) => f.cable.id);
  assert.deepEqual(listaDeCables(t, ev, cat).map((f) => f.cable.id), ids);
  const copia = JSON.parse(JSON.stringify(t));
  copia.cables.reverse();
  const otra = listaDeCables(copia, evaluar(copia, cat), cat);
  const clave = (f) => `${f.cable.tipo}|${f.cable.etiqueta}|${f.de.etiqueta}|${f.de.borne}|${f.a.etiqueta}|${f.a.borne}`;
  assert.deepEqual(otra.map(clave), lista.map(clave));
  // la holgura llega a los largos
  const sin = listaDeCables(t, ev, cat, { holgura: 0 });
  sin.forEach((f, i) => assert.ok(Math.abs(lista[i].largo - f.largo - 120) < 1e-6));
  // redondeo: 120 queda 120, 120,4 pasa a 130
  assert.deepEqual(listaDeCables({ items: {}, cables: [] }, ev, cat), []);
  assert.deepEqual(listaDeCables({}, ev, cat), []);
});

test('el redondeo del largo de corte es hacia arriba', () => {
  const { t, ids: [a] } = armar([['pln6-c10', 'BOMBA 1']]);
  const c = nuevoCable(t, { item: a, borne: '1' }, { item: a, borne: '3/N' });
  const ev = evaluar(t, cat);
  const base = rutaDeCable(t, ev, cat, c, { holgura: 0 }).largo;
  for (const total of [200, 200.4, 209.99, 210, 215]) {
    const [f] = listaDeCables(t, ev, cat, { holgura: (total - base) / 2 });
    assert.ok(Math.abs(f.largo - total) < 1e-6);
    assert.equal(f.largoCorte, Math.ceil((total - 1e-6) / 10) * 10, `largo ${total}`);
  }
});

test('resumen de cables: cantidades y metros suman lo mismo que la lista', () => {
  const t = enfriador(5);
  cablearPreseleccion(t, cat);
  const lista = listaDeCables(t, evaluar(t, cat), cat);
  const res = resumenDeCables(lista, 1);
  assert.equal(res.reduce((s, f) => s + f.cantidad, 0), lista.length);
  const mm = lista.reduce((s, f) => s + f.largoCorte, 0);
  assert.ok(Math.abs(res.reduce((s, f) => s + f.metros, 0) - mm / 1000) < 1e-6);
  // una fila por sección y color
  const claves = res.map((f) => `${f.seccion}|${f.color}`);
  assert.equal(new Set(claves).size, claves.length);
  res.forEach((f) => {
    const suyos = lista.filter((x) => x.cable.seccion === f.seccion && x.cable.color === f.color);
    assert.equal(f.cantidad, suyos.length);
    assert.ok(Math.abs(f.metros - suyos.reduce((s, x) => s + x.largoCorte, 0) / 1000) < 1e-9);
    assert.ok(COLORES.some((c) => c.id === f.color));
  });
  // serie de 3 tableros: todo por tres
  const res3 = resumenDeCables(lista, 3);
  assert.equal(res3.length, res.length);
  res3.forEach((f, i) => {
    assert.equal(f.cantidad, res[i].cantidad * 3);
    assert.ok(Math.abs(f.metros - res[i].metros * 3) < 1e-6);
  });
  // cantidades raras: como un tablero
  [undefined, 0, -2, 'x', null, NaN].forEach((n) => assert.deepEqual(resumenDeCables(lista, n), res));
  assert.deepEqual(resumenDeCables([], 4), []);
  assert.deepEqual(resumenDeCables(null, 4), []);
  assert.deepEqual(resumenDeCables([null, {}, { cable: { seccion: 1, color: 'gris' }, largoCorte: 250 }], 2), [{ seccion: 1, color: 'gris', cantidad: 2, metros: 0.5, sinLargo: 0 }]);
  // estable
  assert.deepEqual(resumenDeCables([...lista].reverse(), 1), res);
});

// ---------------------------------------------------------------------------
// Redes y numeración
// ---------------------------------------------------------------------------
test('redes: unen los cables y los puentes permanentes, no los polos', () => {
  const { t, ids: [term, k, dist, uni] } = armar([['pln6-c10', 'BOMBA 1'], ['lc1e0910', 'BOM1'], ['jieli-407', 'DISTRIB.'], ['bornes-unidad', 'UNIDAD 1']]);
  assert.deepEqual(redes(t, cat), []);
  const c1 = nuevoCable(t, { item: dist, borne: 'L1.2' }, { item: term, borne: '1' });
  const c2 = nuevoCable(t, { item: term, borne: '2' }, { item: k, borne: '1/L1' });
  const c3 = nuevoCable(t, { item: k, borne: '2/T1' }, { item: uni, borne: '5' });
  const c4 = nuevoCable(t, { item: dist, borne: 'L1.3' }, { item: k, borne: '13' });
  let rs = redes(t, cat);
  // antes y después de la térmica y del contactor son redes distintas; las dos salidas de la barra L1, la misma
  assert.equal(rs.length, 3);
  const de = (id) => rs.find((r) => r.cables.includes(id));
  assert.equal(de(c1.id), de(c4.id));
  assert.notEqual(de(c1.id), de(c2.id));
  assert.notEqual(de(c2.id), de(c3.id));
  const tiene = (r, item, borne) => r.bornes.some((b) => b.item === item && b.borne === borne);
  // la barra entera está en la red, también los agujeros sin cable
  for (let i = 1; i <= 7; i += 1) assert.ok(tiene(de(c1.id), dist, `L1.${i}`));
  assert.ok(!tiene(de(c1.id), dist, 'L2.1'));
  assert.ok(!tiene(de(c1.id), term, '2'));
  // el borne de paso: sus dos lados
  assert.ok(tiene(de(c3.id), uni, '5') && tiene(de(c3.id), uni, '5b'));
  assert.ok(!tiene(de(c3.id), uni, '6'));
  // todo cable está en una sola red, y sus dos extremos también
  const todos = rs.flatMap((r) => r.cables);
  assert.equal(todos.length, 4);
  assert.equal(new Set(todos).size, 4);
  t.cables.forEach((c) => { const r = de(c.id); assert.ok(tiene(r, c.de.item, c.de.borne) && tiene(r, c.a.item, c.a.borne)); });
  rs.forEach((r) => { assert.equal(typeof r.id, 'string'); const ks = r.bornes.map((b) => `${b.item}|${b.borne}`); assert.equal(new Set(ks).size, ks.length); });
  assert.equal(new Set(rs.map((r) => r.id)).size, rs.length);
  // estable entre llamadas
  assert.deepEqual(redes(t, cat), rs);
  // un cable que une dos redes las deja en una
  nuevoCable(t, { item: term, borne: '1' }, { item: term, borne: '2' });
  rs = redes(t, cat);
  assert.equal(rs.length, 2);
  // los cables rotos no forman red
  t.cables.push({ id: 'roto', de: { item: 'no', borne: '1' }, a: { item: term, borne: '1' } }, null);
  assert.equal(redes(t, cat).flatMap((r) => r.cables).includes('roto'), false);
  assert.deepEqual(redes({}, cat), []);
  assert.deepEqual(redes(null, cat), []);
});

test('numerarCables: un número por red, estable entre llamadas', () => {
  const { t, ids: [term, k, dist, uni] } = armar([['pln6-c10', 'BOMBA 1'], ['lc1e0910', 'BOM1'], ['jieli-407', 'DISTRIB.'], ['bornes-unidad', 'UNIDAD 1']]);
  assert.equal(numerarCables(t, cat), 0);
  const c1 = nuevoCable(t, { item: dist, borne: 'L1.2' }, { item: term, borne: '1' });
  const c2 = nuevoCable(t, { item: term, borne: '2' }, { item: k, borne: '1/L1' });
  const c3 = nuevoCable(t, { item: k, borne: '2/T1' }, { item: uni, borne: '5' });
  const c4 = nuevoCable(t, { item: dist, borne: 'L1.3' }, { item: k, borne: '13' });
  assert.equal(numerarCables(t, cat), 4);
  assert.deepEqual([c1, c2, c3, c4].map((c) => c.etiqueta), ['1', '2', '3', '1']);
  assert.equal(numerarCables(t, cat), 0, 'la segunda vez no cambia nada');
  // un cable nuevo en una red numerada toma su número; una red nueva, el primero libre
  const c5 = nuevoCable(t, { item: uni, borne: '5b' }, { item: k, borne: '14' });
  const c6 = nuevoCable(t, { item: k, borne: 'A1' }, { item: k, borne: 'A2' });
  assert.equal(numerarCables(t, cat), 2);
  assert.equal(c5.etiqueta, '3');
  assert.equal(c6.etiqueta, '4');
  assert.deepEqual([c1, c2, c3, c4].map((c) => c.etiqueta), ['1', '2', '3', '1'], 'los que ya tenían número lo conservan');
  assert.equal(numerarCables(t, cat), 0);
  // al sacar un cable los demás no se renumeran
  quitarCable(t, c2.id);
  assert.equal(numerarCables(t, cat), 0);
  assert.deepEqual([c1, c3, c4, c5, c6].map((c) => c.etiqueta), ['1', '3', '1', '3', '4']);
  // una marca propia se conserva y se extiende a toda la red
  c6.etiqueta = 'PQ1-S1';
  const c7 = nuevoCable(t, { item: k, borne: 'A2' }, { item: uni, borne: '10' });
  assert.equal(numerarCables(t, cat), 1);
  assert.equal(c7.etiqueta, 'PQ1-S1');
  assert.equal(numerarCables(t, cat, { soloNumeros: true }), 2);
  assert.match(c6.etiqueta, /^\d+$/);
  assert.equal(c6.etiqueta, c7.etiqueta);
  assert.equal(numerarCables(t, cat, { soloNumeros: true }), 0);
});

test('numeración del cableado propuesto: misma red, misma etiqueta, y no cambia al repetir', () => {
  for (const n of [1, 5]) {
    const t = enfriador(n);
    cablearPreseleccion(t, cat);
    numerarCables(t, cat);
    const foto = t.cables.map((c) => c.etiqueta);
    assert.equal(numerarCables(t, cat), 0);
    assert.deepEqual(t.cables.map((c) => c.etiqueta), foto);
    const porId = new Map(t.cables.map((c) => [c.id, c]));
    const rs = redes(t, cat);
    rs.forEach((r) => {
      const marcas = new Set(r.cables.map((id) => porId.get(id).etiqueta));
      assert.equal(marcas.size, 1, `${n}u: una red con dos etiquetas (${[...marcas].join(', ')})`);
      assert.ok([...marcas][0], 'ningún cable queda sin etiqueta');
    });
    // con solo números, dos redes distintas nunca comparten etiqueta
    numerarCables(t, cat, { soloNumeros: true });
    const marcas = redes(t, cat).map((r) => porId.get(r.cables[0]).etiqueta);
    assert.equal(new Set(marcas).size, marcas.length);
    marcas.forEach((m) => assert.match(m, /^\d+$/));
    assert.equal(numerarCables(t, cat, { soloNumeros: true }), 0);
    // sobrevive a guardar y abrir
    const copia = JSON.parse(JSON.stringify(t));
    assert.equal(numerarCables(copia, cat, { soloNumeros: true }), 0);
  }
});

// ---------------------------------------------------------------------------
// Revisión
// ---------------------------------------------------------------------------
test('revisar: un cable a un aparato o borne que no existe es un error', () => {
  const { t, ids: [a, b] } = armar([['pln6-c10', 'BOMBA 1'], ['lc1e0910', 'BOM1']]);
  assert.deepEqual(revisarCableado(t, cat), []);
  const c = nuevoCable(t, { item: a, borne: '2' }, { item: b, borne: '1/L1' });
  t.cables.push({ id: 'x1', de: { item: 'fantasma', borne: '1' }, a: { item: b, borne: 'A1' }, seccion: 1, color: 'gris', tipo: 'mando', etiqueta: '' });
  t.cables.push({ id: 'x2', de: { item: b, borne: 'A2' }, a: { item: b, borne: 'B7' }, seccion: 1, color: 'gris', tipo: 'mando', etiqueta: '' });
  t.cables.push({ id: 'x3', de: { item: '__proto__', borne: 'A2' }, a: { item: b, borne: 'constructor' }, seccion: 1, color: 'gris', tipo: 'mando', etiqueta: '' });
  t.cables.push({ id: 'x4', de: { item: b, borne: '13' }, a: { item: b, borne: '13' }, seccion: 1, color: 'gris', tipo: 'mando', etiqueta: '' });
  t.cables.push(null);
  const rev = revisarCableado(t, cat);
  const err = rev.filter((x) => x.nivel === 'error');
  assert.deepEqual(err.map((x) => x.cable).sort(), [null, 'x1', 'x2', 'x3', 'x4']);
  assert.match(err.find((x) => x.cable === 'x1').texto, /ya no existe/);
  assert.match(err.find((x) => x.cable === 'x2').texto, /no tiene un borne "B7"/);
  assert.equal(err.find((x) => x.cable === 'x2').item, b);
  assert.ok(!err.some((x) => x.cable === c.id));
  rev.forEach((x) => {
    assert.ok(x.nivel === 'error' || x.nivel === 'aviso');
    assert.equal(typeof x.texto, 'string');
    ['item', 'borne', 'cable'].forEach((k) => assert.ok(k in x, `falta ${k}`));
  });
  // los errores van primero
  const niveles = rev.map((x) => x.nivel);
  assert.deepEqual(niveles, [...niveles].sort((p, q) => (p === q ? 0 : p === 'error' ? -1 : 1)));
  // después de limpiar no queda ninguno
  assert.equal(limpiarCables(t, cat), 5);
  assert.equal(errores(t).length, 0);
});

test('revisar: fase unida directo al neutro, a la tierra o a otra fase es un cortocircuito', () => {
  const base = () => armar([['borne-acometida', 'R'], ['borne-acometida', 'S'], ['borne-acometida', 'N'], ['borne-acometida', 'PE'],
    ['pln6-c10', 'BOMBA 1'], ['lc1e0910', 'BOM1'], ['barra-pe', 'PE'], ['bornes-unidad', 'UNIDAD 1']]);
  const corto = (t) => errores(t).filter((x) => /[Cc]ortocircuito/.test(x.texto));

  // bien cableado: fase y neutro por la térmica, cada uno por su lado
  let { t, ids: [R, S, N, PE, term, k, barra, uni] } = base();
  nuevoCable(t, { item: R, borne: '1' }, { item: term, borne: '1' });
  nuevoCable(t, { item: N, borne: '1' }, { item: term, borne: '3/N' });
  nuevoCable(t, { item: term, borne: '2' }, { item: k, borne: '1/L1' });
  nuevoCable(t, { item: term, borne: '4/N' }, { item: k, borne: '3/L2' });
  nuevoCable(t, { item: PE, borne: '1' }, { item: barra, borne: 'PE1' }, { color: 'verde-amarillo' });
  assert.equal(errores(t).length, 0);

  // fase con neutro por un cable
  const malo = nuevoCable(t, { item: R, borne: '1b' }, { item: N, borne: '1b' });
  let e = corto(t);
  assert.equal(e.length, 1);
  assert.equal(e[0].cable, malo.id);
  assert.match(e[0].texto, /fase R/);
  assert.match(e[0].texto, /neutro/);
  quitarCable(t, malo.id);
  assert.equal(errores(t).length, 0);

  // fase con tierra, pasando por la térmica cerrada y por la barra de tierra
  const aTierra = nuevoCable(t, { item: term, borne: '2' }, { item: barra, borne: 'PE7' });
  e = corto(t);
  assert.equal(e.length, 1);
  assert.equal(e[0].cable, aTierra.id);
  assert.match(e[0].texto, /tierra/);
  quitarCable(t, aTierra.id);

  // fase con el borne de tierra de la unidad (no hace falta que la tierra esté cableada)
  const aBorne = nuevoCable(t, { item: R, borne: '1b' }, { item: uni, borne: '4' });
  assert.equal(corto(t).length, 1);
  quitarCable(t, aBorne.id);

  // dos fases entre sí
  const entreFases = nuevoCable(t, { item: R, borne: '1b' }, { item: S, borne: '1' });
  e = corto(t);
  assert.equal(e.length, 1);
  assert.match(e[0].texto, /fase R/);
  assert.match(e[0].texto, /fase S/);
  quitarCable(t, entreFases.id);

  // aguas abajo del contactor: el corto aparece cuando cierra
  const tras = nuevoCable(t, { item: k, borne: '2/T1' }, { item: k, borne: '4/T2' });
  e = errores(t);
  assert.equal(e.length, 1);
  assert.equal(e[0].cable, tras.id);
  assert.match(e[0].texto, /contactores/);
  quitarCable(t, tras.id);
  assert.equal(errores(t).length, 0);

  // neutro con tierra: se avisa, no es un cortocircuito
  ({ t, ids: [R, S, N, PE, term, k, barra, uni] } = base());
  nuevoCable(t, { item: N, borne: '1' }, { item: PE, borne: '1' });
  const rev = revisarCableado(t, cat);
  assert.equal(rev.filter((x) => x.nivel === 'error').length, 0);
  assert.ok(rev.some((x) => x.nivel === 'aviso' && /neutro con la tierra/.test(x.texto)));
});

test('revisar: más de dos cables en un borne y aparato cableado a medias', () => {
  const { t, ids: [term, k, dist, k2] } = armar([['pln6-c10', 'BOMBA 1'], ['lc1e0910', 'BOM1'], ['jieli-407', 'DISTRIB.'], ['lc1e0910', 'SOP1']]);
  nuevoCable(t, { item: dist, borne: 'L1.2' }, { item: term, borne: '1' });
  nuevoCable(t, { item: dist, borne: 'N.2' }, { item: term, borne: '3/N' });
  nuevoCable(t, { item: term, borne: '2' }, { item: k, borne: '1/L1' });
  nuevoCable(t, { item: term, borne: '4/N' }, { item: k, borne: '3/L2' });
  let rev = revisarCableado(t, cat);
  assert.equal(rev.filter((x) => x.nivel === 'error').length, 0);
  // el contactor tiene 2 de sus 6 bornes de potencia: aviso con los que faltan
  let medias = rev.filter((x) => /a medias/.test(x.texto));
  assert.equal(medias.length, 1);
  assert.equal(medias[0].nivel, 'aviso');
  assert.equal(medias[0].item, k);
  assert.match(medias[0].texto, /5\/L3/);
  assert.match(medias[0].texto, /2\/T1/);
  assert.ok(['5/L3', '2/T1', '4/T2', '6/T3'].includes(medias[0].borne));
  // la térmica está completa y el contactor sin ningún cable no molesta
  assert.ok(!medias.some((x) => x.item === term || x.item === k2));
  ['5/L3', '2/T1', '4/T2', '6/T3'].forEach((b, i) => nuevoCable(t, { item: k, borne: b }, { item: k2, borne: ['1/L1', '3/L2', '5/L3', '2/T1'][i] }));
  rev = revisarCableado(t, cat);
  medias = rev.filter((x) => /a medias/.test(x.texto));
  assert.deepEqual(medias.map((x) => x.item), [k2]);
  assert.match(medias[0].texto, /4\/T2, 6\/T3/);

  // dos cables en un borne: bien; tres: aviso
  assert.ok(!rev.some((x) => /cables en el borne/.test(x.texto)));
  nuevoCable(t, { item: k, borne: 'A1' }, { item: k2, borne: 'A1' });
  nuevoCable(t, { item: k, borne: 'A1' }, { item: k2, borne: '13' });
  assert.ok(!revisarCableado(t, cat).some((x) => /cables en el borne/.test(x.texto)));
  nuevoCable(t, { item: k, borne: 'A1' }, { item: k2, borne: '14' });
  const muchos = revisarCableado(t, cat).filter((x) => /cables en el borne/.test(x.texto));
  assert.equal(muchos.length, 1);
  assert.equal(muchos[0].nivel, 'aviso');
  assert.equal(muchos[0].item, k);
  assert.equal(muchos[0].borne, 'A1');
  assert.match(muchos[0].texto, /3 cables/);
});

test('revisar: sección chica para la protección que tiene aguas arriba, cuando se puede saber', () => {
  const armarRamal = (seccionRamal, seccionEntrada) => {
    const { t, ids: [R, N, gral, term, k] } = armar([['borne-acometida', 'R'], ['borne-acometida', 'N'], ['easy9-mcb-4p', 'GENERAL'], ['pln6-c10', 'BOMBA 1'], ['lc1e0910', 'BOM1']]);
    const entrada = nuevoCable(t, { item: R, borne: '1' }, { item: gral, borne: '1' }, { seccion: seccionEntrada });
    const aTermica = nuevoCable(t, { item: gral, borne: '2' }, { item: term, borne: '1' }, { seccion: 2.5 });
    const ramal = nuevoCable(t, { item: term, borne: '2' }, { item: k, borne: '1/L1' }, { seccion: seccionRamal });
    return { t, entrada, aTermica, ramal, ids: { R, N, gral, term, k } };
  };
  const chicos = (t) => revisarCableado(t, cat).filter((x) => /Sección chica/.test(x.texto));

  // después de una térmica de 10 A: 1 mm² alcanza según la tabla, 0,75 no
  let r = armarRamal(1, 10);
  assert.deepEqual(chicos(r.t), []);
  r = armarRamal(0.75, 10);
  let av = chicos(r.t);
  assert.equal(av.length, 1);
  assert.equal(av[0].nivel, 'aviso');
  assert.equal(av[0].cable, r.ramal.id);
  assert.match(av[0].texto, /0,75 mm²/);
  assert.match(av[0].texto, /10 A/);
  assert.match(av[0].texto, /al menos 1 mm²/);

  // la entrada a la térmica general de 40 A pide 10 mm²
  r = armarRamal(1.5, 4);
  av = chicos(r.t);
  assert.deepEqual(av.map((x) => x.cable), [r.entrada.id]);
  assert.match(av[0].texto, /40 A/);
  assert.match(av[0].texto, /al menos 10 mm²/);

  // el cable que alimenta una sola térmica de 10 A no necesita la sección de la general
  assert.ok(!chicos(armarRamal(1.5, 10).t).some((x) => x.cable === r.aTermica.id));

  // sin bornes de acometida rotulados no se puede saber: no inventa avisos
  const { t, ids: [term, k] } = armar([['pln6-c10', 'BOMBA 1'], ['lc1e0910', 'BOM1']]);
  nuevoCable(t, { item: term, borne: '2' }, { item: k, borne: '1/L1' }, { seccion: 0.5 });
  assert.deepEqual(chicos(t), []);
});

test('revisar: color de tierra y cable repetido', () => {
  const { t, ids: [R, PE, barra, term] } = armar([['borne-acometida', 'R'], ['borne-acometida', 'PE'], ['barra-pe', 'PE'], ['pln6-c10', 'BOMBA 1']]);
  const tierra = nuevoCable(t, { item: PE, borne: '1' }, { item: barra, borne: 'PE1' }, { color: 'negro' });
  const fase = nuevoCable(t, { item: R, borne: '1' }, { item: term, borne: '1' }, { color: 'verde-amarillo', seccion: 2.5 });
  let rev = revisarCableado(t, cat);
  assert.equal(rev.filter((x) => x.nivel === 'error').length, 0);
  assert.ok(rev.some((x) => x.cable === tierra.id && /tiene que ser verde-amarillo/.test(x.texto)));
  assert.ok(rev.some((x) => x.cable === fase.id && /solo para la tierra/.test(x.texto)));
  tierra.color = 'verde-amarillo';
  fase.color = 'marron';
  rev = revisarCableado(t, cat);
  assert.ok(!rev.some((x) => /verde-amarillo/.test(x.texto)));
  // repetido (solo puede llegar por un archivo importado)
  t.cables.push({ ...JSON.parse(JSON.stringify(fase)), id: 'copia', de: fase.a, a: fase.de });
  assert.ok(revisarCableado(t, cat).some((x) => x.cable === 'copia' && /repetido/.test(x.texto)));
});

// ---------------------------------------------------------------------------
// Cableado propuesto para el enfriador
// ---------------------------------------------------------------------------
for (const n of [1, 2, 5, 8]) {
  test(`cableado propuesto del enfriador de ${n} ${n === 1 ? 'unidad' : 'unidades'}`, () => {
    const t = enfriador(n);
    assert.equal(evaluar(t, cat).sinUbicar.length, 0);
    const res = cablearPreseleccion(t, cat);

    // es una propuesta y queda marcada como tal
    assert.equal(t.cableadoPropuesto, true);
    assert.ok(res.agregados > 40 * n);
    assert.equal(t.cables.length, res.agregados);
    assert.ok(t.cables.every((c) => c.propuesto === true));
    assert.ok(Array.isArray(res.avisos));
    res.avisos.forEach((a) => assert.equal(typeof a, 'string'));
    assert.match(res.nota, /PROPUEST/);
    assert.ok(res.supuestos.length > 5);

    // cables bien formados
    const ids = t.cables.map((c) => c.id);
    assert.equal(new Set(ids).size, ids.length);
    t.cables.forEach((c) => {
      assert.ok(SECCIONES.includes(c.seccion), `sección ${c.seccion}`);
      assert.ok(COLORES.some((x) => x.id === c.color), `color ${c.color}`);
      assert.ok(['potencia', 'mando', 'neutro', 'tierra'].includes(c.tipo));
      assert.equal(typeof c.etiqueta, 'string');
      const de = t.items[c.de.item];
      const a = t.items[c.a.item];
      assert.ok(bornesDe(cat[de.comp], de).some((b) => b.id === c.de.borne));
      assert.ok(bornesDe(cat[a.comp], a).some((b) => b.id === c.a.borne));
    });
    const pares = t.cables.map((c) => [`${c.de.item}|${c.de.borne}`, `${c.a.item}|${c.a.borne}`].sort().join('>'));
    assert.equal(new Set(pares).size, pares.length, 'ningún cable repetido');

    // la revisión no encuentra errores ni avisos
    const rev = revisarCableado(t, cat);
    assert.deepEqual(rev.filter((x) => x.nivel === 'error').map((x) => x.texto), []);
    assert.deepEqual(rev.map((x) => x.texto), [], 'tampoco avisos: ni tres cables por borne ni secciones chicas');
    assert.equal(limpiarCables(t, cat), 0);

    const con = conectados(t);
    const aparatos = Object.values(t.items).map((it) => ({ it, comp: cat[it.comp], m: modeloDe(cat[it.comp]) }));
    const nombre = (x) => `${x.comp.id} ${x.it.etiqueta}`;

    // todas las bobinas con A1 y A2 conectados
    const bobinas = aparatos.filter((x) => x.m.bobina);
    assert.equal(bobinas.length, 2 * n + n + 1 + (t.preseleccion.fases ? 1 : 0));
    bobinas.forEach((x) => x.m.bobina.forEach((b) => assert.ok(con.has(`${x.it.id}|${b}`), `${nombre(x)}: bobina ${b} sin conectar`)));

    // todos los LOGO alimentados, con el común de cada salida y la carga de cada salida
    const logos = aparatos.filter((x) => x.m.clase === 'logo');
    assert.equal(logos.length, n);
    logos.forEach((x) => {
      x.m.alimentacion.forEach((b) => assert.ok(con.has(`${x.it.id}|${b}`), `${nombre(x)}: ${b} sin conectar`));
      x.m.salidas.forEach((s) => s.forEach((b) => assert.ok(con.has(`${x.it.id}|${b}`), `${nombre(x)}: ${b} sin conectar`)));
      ['I2', 'I3', 'I4'].forEach((b) => assert.ok(con.has(`${x.it.id}|${b}`), `${nombre(x)}: ${b} sin conectar`));
      assert.equal(con.has(`${x.it.id}|I1`), !!t.preseleccion.shelly, 'I1 (marcha) depende del Shelly');
    });

    // todos los bornes de potencia de guardamotores, contactores y protecciones
    const potencia = aparatos.filter((x) => ['guardamotor', 'contactor', 'interruptor', 'diferencial'].includes(x.m.clase));
    assert.ok(potencia.filter((x) => x.m.clase === 'guardamotor').length === n);
    assert.ok(potencia.filter((x) => x.m.clase === 'contactor').length >= 2 * n);
    potencia.forEach((x) => x.m.polos.forEach((p) => p.forEach((b) => assert.ok(con.has(`${x.it.id}|${b}`), `${nombre(x)}: borne de potencia ${b} sin conectar`))));

    // los controladores también quedan alimentados
    aparatos.filter((x) => x.m.clase === 'control').forEach((x) => x.m.alimentacion.forEach((b) => assert.ok(con.has(`${x.it.id}|${b}`), `${nombre(x)}: ${b} sin conectar`)));

    // la alimentación de cada LOGO es la del mando: misma red que la salida de la térmica MANDO (o del contactor CONT.)
    const rs = redes(t, cat);
    const redDe = (item, borne) => rs.find((r) => r.bornes.some((b) => b.item === item && b.borne === borne));
    const por = (comp, etiqueta) => Object.values(t.items).find((it) => it.comp === comp && it.etiqueta === etiqueta);
    const mando = por('jieli-c4', 'MANDO');
    const cont = por('cmb025', 'CONT.');
    const faseMando = cont ? redDe(cont.id, '2') : redDe(mando.id, '2');
    const neutroMando = cont ? redDe(cont.id, '4') : redDe(mando.id, '4/N');
    assert.ok(faseMando && neutroMando && faseMando !== neutroMando);
    logos.forEach((x) => {
      assert.equal(redDe(x.it.id, 'L1'), faseMando, `${nombre(x)}: L1 no viene del mando`);
      assert.equal(redDe(x.it.id, 'N'), neutroMando, `${nombre(x)}: N no viene del mando`);
      for (let q = 1; q <= 4; q += 1) assert.equal(redDe(x.it.id, `Q${q}.1`), faseMando, `${nombre(x)}: común de Q${q}`);
    });
    bobinas.forEach((x) => assert.equal(redDe(x.it.id, x.m.bobina[1]), cont && x.it.id === cont.id ? redDe(mando.id, '4/N') : neutroMando, `${nombre(x)}: A2 no va al neutro del mando`));
    if (cont) {
      // el relé de control de fases habilita la bobina del contactor que corta el mando
      const rel = por('rut34', 'REL. FASES');
      assert.equal(redDe(rel.id, '14'), redDe(cont.id, 'A1'));
      assert.equal(redDe(rel.id, '13'), redDe(mando.id, '2'));
      assert.notEqual(redDe(mando.id, '2'), faseMando, 'el mando pasa por el contactor');
    }

    // por unidad: soplador hasta los bornes, salidas del PLC a su bobina
    for (let i = 1; i <= n; i += 1) {
      const gm = por('gv2me08', `SOP${i}`);
      const kSop = por('lc1e0910', `SOP${i}`);
      const kBom = por('lc1e0910', `BOM${i}`);
      const rele = por('rxm-zocalo', `DREN. ${i}`);
      const plc = por('logo-230rce', `PLC ${i}`);
      const uni = por('bornes-unidad', `UNIDAD ${i}`);
      const nivel = por('ag-cn3r', `NIVEL ${i}`);
      [['2/T1', '1/L1', '2/T1', '1'], ['4/T2', '3/L2', '4/T2', '2'], ['6/T3', '5/L3', '6/T3', '3']].forEach(([sale, entra, alMotor, borne]) => {
        assert.equal(redDe(gm.id, sale), redDe(kSop.id, entra), `unidad ${i}: guardamotor -> contactor`);
        assert.equal(redDe(kSop.id, alMotor), redDe(uni.id, borne), `unidad ${i}: contactor -> borne ${borne}`);
      });
      assert.ok(redDe(kBom.id, '2/T1') === redDe(uni.id, '5'), `unidad ${i}: bomba al borne 5`);
      assert.ok(redDe(uni.id, '6') && redDe(uni.id, '9') && redDe(uni.id, '4'), `unidad ${i}: neutros y tierra en la bornera`);
      // Q1 llega a la bobina del soplador pasando por el auxiliar 13-14 del guardamotor
      assert.equal(redDe(plc.id, 'Q1.2'), redDe(gm.id, '13'));
      assert.equal(redDe(gm.id, '14'), redDe(kSop.id, 'A1'));
      assert.equal(redDe(plc.id, 'Q2.2'), redDe(kBom.id, 'A1'));
      assert.equal(redDe(plc.id, 'Q3.2'), redDe(rele.id, 'A1'));
      assert.equal(redDe(plc.id, 'Q4.2'), redDe(por('rxm-zocalo', 'ALARMA').id, 'A1'));
      assert.equal(redDe(plc.id, 'I2'), redDe(nivel.id, '14'));
      assert.equal(redDe(plc.id, 'I3'), redDe(gm.id, '22'));
      assert.equal(redDe(plc.id, 'I4'), redDe(por('baw-ptd2', 'TEMP.').id, '14'));
    }

    // tierra: acometida y bornes de cada unidad en la misma red, toda en verde-amarillo
    const pe = por('borne-acometida', 'PE');
    for (let i = 1; i <= n; i += 1) assert.equal(redDe(por('bornes-unidad', `UNIDAD ${i}`).id, '4'), redDe(pe.id, '1'), `unidad ${i}: tierra`);
    const tierras = t.cables.filter((c) => c.tipo === 'tierra');
    assert.ok(tierras.length >= n);
    assert.ok(tierras.every((c) => c.color === 'verde-amarillo'));
    assert.ok(t.cables.filter((c) => c.color === 'verde-amarillo').every((c) => c.tipo === 'tierra'));
    assert.ok(t.cables.filter((c) => c.tipo === 'neutro').every((c) => c.color === 'celeste'));
    assert.ok(t.cables.filter((c) => c.tipo === 'potencia').every((c) => ['marron', 'negro', 'rojo'].includes(c.color)));
    assert.ok(t.cables.filter((c) => c.tipo === 'mando').every((c) => !['marron', 'negro', 'rojo', 'celeste', 'verde-amarillo'].includes(c.color)));

    // idempotente: la segunda vez no agrega nada ni cambia lo que hay
    const foto = JSON.stringify(t.cables);
    const otra = cablearPreseleccion(t, cat);
    assert.equal(otra.agregados, 0);
    assert.equal(JSON.stringify(t.cables), foto);
    assert.deepEqual(otra.avisos, res.avisos);

    // y se puede dibujar entero
    const lista = listaDeCables(t, evaluar(t, cat), cat);
    assert.equal(lista.length, t.cables.length);
    assert.ok(lista.every((f) => !f.sinUbicar && f.largo > 0));
  });
}

test('cableado propuesto: repone lo borrado, respeta lo cargado a mano y se puede deshacer', () => {
  const t = enfriador(2);
  const gm = Object.values(t.items).find((it) => it.comp === 'gv2me08');
  const mio = nuevoCable(t, { item: gm.id, borne: '13' }, { item: gm.id, borne: '21' }, { etiqueta: 'MIO' }, cat);
  const res = cablearPreseleccion(t, cat);
  assert.equal(t.cables.length, res.agregados + 1);
  assert.equal(t.cables[0], mio);
  assert.equal(mio.propuesto, undefined);
  // se borran tres cables propuestos: la segunda pasada repone justo esos
  const borrados = [t.cables[5], t.cables[20], t.cables[t.cables.length - 1]];
  borrados.forEach((c) => quitarCable(t, c.id));
  assert.equal(cablearPreseleccion(t, cat).agregados, 3);
  assert.equal(t.cables.length, res.agregados + 1);
  assert.equal(cablearPreseleccion(t, cat).agregados, 0);
  // sobrevive a guardar y abrir
  const copia = JSON.parse(JSON.stringify(t));
  assert.equal(cablearPreseleccion(copia, cat).agregados, 0);
  assert.equal(copia.cables.length, t.cables.length);
  // deshacer la propuesta deja solo lo cargado a mano
  assert.equal(quitarCablesPropuestos(t), res.agregados);
  assert.deepEqual(t.cables, [mio]);
  assert.equal(t.cableadoPropuesto, false);
  assert.equal(quitarCablesPropuestos(t), 0);
});

test('cableado propuesto: con todas las opciones, con ninguna y hasta 12 unidades', () => {
  const casos = [
    [1, { fases: true, shelly: true, alarma: true, barraPE: true }],
    [3, { fases: false, shelly: false, alarma: false, barraPE: false }],
    [4, {}],
    [6, { alarma: true }],
    [12, {}],
  ];
  casos.forEach(([n, opciones]) => {
    const t = enfriador(n, opciones);
    const res = cablearPreseleccion(t, cat);
    assert.ok(res.agregados > 40 * n, `${n}u`);
    const rev = revisarCableado(t, cat);
    assert.deepEqual(rev.filter((x) => x.nivel === 'error').map((x) => x.texto), [], `${n}u ${JSON.stringify(opciones)}`);
    const con = conectados(t);
    Object.values(t.items).forEach((it) => {
      const m = modeloDe(cat[it.comp]);
      if (m.bobina) m.bobina.forEach((b) => assert.ok(con.has(`${it.id}|${b}`), `${n}u ${it.etiqueta}: bobina ${b}`));
      if (m.clase === 'logo') m.alimentacion.forEach((b) => assert.ok(con.has(`${it.id}|${b}`), `${n}u ${it.etiqueta}: ${b}`));
      if (m.clase === 'guardamotor' || m.clase === 'contactor') m.polos.flat().forEach((b) => assert.ok(con.has(`${it.id}|${b}`), `${n}u ${it.etiqueta}: ${b}`));
    });
    assert.equal(res.avisos.some((a) => /Shelly/.test(a)), !t.preseleccion.shelly, 'sin Shelly se avisa que falta la marcha');
    assert.equal(cablearPreseleccion(t, cat).agregados, 0);
  });
});

test('cableado propuesto: no depende de que los aparatos estén acomodados ni del orden de carga', () => {
  const t = generarDesdePreseleccion('enfriador', { unidades: 3 });
  // sin acomodar: todo en "sin ubicar"
  const res = cablearPreseleccion(t, cat);
  assert.ok(res.agregados > 120);
  assert.equal(errores(t).length, 0);
  const ev = evaluar(t, cat);
  assert.ok(listaDeCables(t, ev, cat).every((f) => f.sinUbicar && f.largo === 0));
  // al acomodar después, los mismos cables ya tienen recorrido
  acomodar(t, cat, 'equilibrado');
  assert.ok(listaDeCables(t, evaluar(t, cat), cat).every((f) => !f.sinUbicar && f.largo > 0));
  assert.equal(cablearPreseleccion(t, cat).agregados, 0);
});

test('cableado propuesto: asignación de entradas como en el relevamiento de fotos', () => {
  const t = enfriador(5);
  const res = cablearPreseleccion(t, cat, { asignacion: 'relevamiento' });
  assert.equal(res.asignacion, 'relevamiento');
  assert.equal(errores(t).length, 0);
  const con = conectados(t);
  const plc = Object.values(t.items).find((it) => it.comp === 'logo-230rce' && it.etiqueta === 'PLC 1');
  ['I1', 'I2', 'I3', 'I5', 'I6', 'I7', 'I8'].forEach((b) => assert.ok(con.has(`${plc.id}|${b}`), b));
  assert.ok(!con.has(`${plc.id}|I4`), 'I4 queda libre, como en las fotos');
  assert.ok(t.cables.some((c) => c.etiqueta === 'PE1-GMS1'));
  assert.ok(t.cables.some((c) => c.etiqueta === 'PQ4-A'));
  // una asignación desconocida (o heredada de Object) cae en la propuesta
  HEREDADAS.concat(['otra', null, 7]).forEach((asignacion) => {
    assert.equal(cablearPreseleccion(enfriador(1), cat, { asignacion }).asignacion, 'propuesta');
  });
  assert.ok(ASIGNACIONES_LOGO.propuesta.aVerificar && ASIGNACIONES_LOGO.relevamiento.aVerificar);
  assert.equal(ASIGNACIONES_LOGO.propuesta.salidas.length, 4);
  assert.match(NOTA_PROPUESTA, /PROPUESTO/);
  assert.ok(SUPUESTOS_CABLEADO.every((s) => typeof s === 'string' && s.length > 20));
});

test('cableado propuesto: si faltan aparatos cablea lo que puede y explica el resto', () => {
  const t = enfriador(2);
  const por = (comp, etiqueta) => Object.values(t.items).find((it) => it.comp === comp && it.etiqueta === etiqueta);
  quitarItem(t, por('lc1e0910', 'SOP2').id);
  quitarItem(t, por('logo-230rce', 'PLC 1').id);
  quitarItem(t, por('jieli-c4', 'MANDO').id);
  const res = cablearPreseleccion(t, cat);
  assert.ok(res.agregados > 30);
  assert.equal(t.cableadoPropuesto, true);
  assert.ok(res.avisos.some((a) => /MANDO/.test(a)));
  assert.ok(res.avisos.some((a) => /Unidad 2/.test(a) && /contactor SOP2/.test(a)));
  assert.ok(res.avisos.some((a) => /Unidad 1/.test(a) && /PLC 1/.test(a)));
  assert.equal(errores(t).length, 0);
  assert.equal(limpiarCables(t, cat), 0);
  assert.equal(cablearPreseleccion(t, cat).agregados, 0);
  // la unidad que sí está completa queda con su soplador cableado
  const con = conectados(t);
  const k1 = por('lc1e0910', 'SOP1');
  modeloDe(cat.lc1e0910).polos.flat().forEach((b) => assert.ok(con.has(`${k1.id}|${b}`), b));

  // rótulos duplicados: usa el primero y avisa
  const d = enfriador(1);
  const extra = agregarItem(d, 'gv2me08', 'SOP1');
  const rd = cablearPreseleccion(d, cat);
  assert.ok(rd.avisos.some((a) => /más de un aparato/.test(a)));
  assert.equal(cablesDe(d, extra.id).length, 0);
  assert.equal(errores(d).length, 0);
});

test('cableado propuesto: un tablero vacío o de otra preselección no rompe', () => {
  // tablero sin nada
  const vacio = tableroBase();
  let res = cablearPreseleccion(vacio, cat);
  assert.equal(res.agregados, 0);
  assert.ok(res.avisos.length > 0);
  assert.ok(!vacio.cableadoPropuesto);
  assert.deepEqual(revisarCableado(vacio, cat), []);

  // preselección "vacío": placa y rieles, sin aparatos
  const soloRieles = generarDesdePreseleccion('vacio', {});
  res = cablearPreseleccion(soloRieles, cat);
  assert.equal(res.agregados, 0);
  assert.ok(res.avisos.some((a) => /no se armó con la preselección/.test(a)));
  assert.ok(!soloRieles.cableadoPropuesto);

  // tablero de motores: cablea solo lo que reconoce (la cabecera) y lo dice
  const motores = generarDesdePreseleccion('motores', { motores: 6 });
  acomodar(motores, cat, 'equilibrado');
  res = cablearPreseleccion(motores, cat);
  assert.ok(res.avisos.some((a) => /no se armó con la preselección/.test(a)));
  assert.ok(res.agregados >= 0);
  assert.equal(motores.cables.length, res.agregados);
  assert.equal(errores(motores).length, 0);
  assert.equal(cablearPreseleccion(motores, cat).agregados, 0);
  listaDeCables(motores, evaluar(motores, cat), cat).forEach((f) => assert.ok(f.largo >= 0));

  // datos rotos u hostiles
  [null, undefined, 7, 'x', {}, { items: null }, { items: [] }, { items: { constructor: { comp: 'gv2me08', etiqueta: 'SOP1' } } },
    { preseleccion: { id: 'enfriador', unidades: 1e9 }, items: {} }, { preseleccion: { id: 'enfriador', unidades: 'x' }, items: { a: null, b: 7, c: { comp: '__proto__', etiqueta: 'GENERAL' } } },
  ].forEach((t) => {
    const r = cablearPreseleccion(t, cat);
    assert.equal(r.agregados, 0, JSON.stringify(t));
    assert.ok(Array.isArray(r.avisos) && r.avisos.length > 0);
    assert.ok(Array.isArray(revisarCableado(t, cat)));
    assert.ok(Array.isArray(redes(t, cat)));
    assert.equal(numerarCables(t, cat), 0);
  });

  // sin pasar el catálogo usa el de fábrica
  const t = enfriador(1);
  assert.ok(cablearPreseleccion(t).agregados > 40);
  assert.equal(revisarCableado(t).filter((x) => x.nivel === 'error').length, 0);
});

test('cableado propuesto con componentes cambiados por otros propios', () => {
  // el taller reemplaza el contactor por uno propio sin ficha: se cablea con los bornes de respaldo
  const propio = { ...cat, 'mi-contactor': { id: 'mi-contactor', nombre: 'Contactor 12 A', marca: 'Otra', ref: '', ancho: 54, alto: 80, prof: 80, grupo: 'contactor', color: '#444', medida: 'estimada' } };
  const t = generarDesdePreseleccion('enfriador', { unidades: 2 });
  Object.values(t.items).forEach((it) => { if (it.comp === 'lc1e0910') it.comp = 'mi-contactor'; });
  t.placa.ancho += 60;
  t.rieles.forEach((r) => { if (r.largo != null) r.largo += 60; });
  acomodar(t, propio, 'equilibrado');
  const res = cablearPreseleccion(t, propio);
  assert.ok(res.agregados > 80);
  assert.equal(revisarCableado(t, propio).filter((x) => x.nivel === 'error').length, 0);
  const con = conectados(t);
  Object.values(t.items).filter((it) => it.comp === 'mi-contactor').forEach((it) => {
    const m = modeloDe(propio['mi-contactor']);
    [...m.bobina, ...m.polos.flat()].forEach((b) => assert.ok(con.has(`${it.id}|${b}`), `${it.etiqueta}: ${b}`));
  });
  assert.equal(cablearPreseleccion(t, propio).agregados, 0);
});

// ---------------------------------------------------------------------------
// Casos adversos agregados en la revisión independiente (cada uno fallaba antes de la corrección)
// ---------------------------------------------------------------------------
test('revisión: un aparato cuyo id trae el separador interno no rompe revisar, redes ni numerar', () => {
  const t = enfriador(1);
  const raro = 'a\u0001b';
  t.items[raro] = { id: raro, comp: 'lc1e0910', etiqueta: 'RARO', sep: 0 };
  t.sinUbicar.push(raro);
  const otros = Object.values(t.items).filter((it) => it.comp === 'pln6-c10' || it.comp === 'jieli-c2' || it.comp === 'jieli-c4').slice(0, 3);
  assert.equal(otros.length, 3);
  t.cables = otros.map((it, i) => ({ id: `x${i}`, de: { item: raro, borne: '1/L1' }, a: { item: it.id, borne: '1' }, seccion: 1, color: 'gris', tipo: 'mando', etiqueta: '' }));
  const rev = revisarCableado(t, cat); // antes: TypeError al armar el aviso de "3 cables en el borne"
  assert.ok(rev.some((x) => x.item === raro && x.borne === '1/L1' && /3 cables/.test(x.texto)));
  const rs = redes(t, cat);
  assert.equal(rs.length, 1);
  assert.ok(rs[0].bornes.some((b) => b.item === raro && b.borne === '1/L1'), 'el aparato y el borne se separan bien');
  rs[0].bornes.forEach((b) => assert.ok(Object.prototype.hasOwnProperty.call(t.items, b.item), `aparato inexistente en la red: ${JSON.stringify(b.item)}`));
  assert.equal(numerarCables(t, cat), 3);
  assert.doesNotThrow(() => cablearPreseleccion(t, cat));
  assert.doesNotThrow(() => listaDeCables(t, evaluar(t, cat), cat));
});

test('posicionBorne y rutaDeCable aguantan una evaluación mal formada', () => {
  const malas = [{ rieles: [{}] }, { rieles: [null, 5, 'x'] }, { rieles: [{ items: [null, { id: 'a' }, { id: 'a', it: { comp: 'gv2me08' } }] }] },
    { rieles: [{ geo: {}, indice: 0, items: [{ id: 'a', it: { comp: 'gv2me08' }, x: 0, ancho: 45, alto: 89 }] }] }];
  malas.forEach((ev) => {
    assert.equal(posicionBorne(ev, cat, 'a', '13'), null);
    const r = rutaDeCable({}, ev, cat, { de: { item: 'a', borne: '13' }, a: { item: 'a', borne: '14' } });
    assert.deepEqual(r, { puntos: [], largo: 0, directo: true, sinUbicar: true });
  });
});

test('respaldo: un componente propio con medidas imposibles no da bornes sin posición', () => {
  [Infinity, -Infinity, NaN, '1e400', 0, -5, null, 'x', 1e12].forEach((ancho) => {
    ['bornera', 'cabecera', 'termica', 'contactor', 'rele', 'plc', 'control', 'guardamotor', 'otros', undefined].forEach((grupo) => {
      const comp = { id: 'propio', nombre: 'Propio', ancho, grupo };
      const bornes = bornesDe(comp);
      assert.ok(bornes.length > 0);
      bornes.forEach((b) => assert.ok(Number.isFinite(b.x) && b.x >= 0 && b.x <= 1, `ancho ${ancho}, grupo ${grupo}: x = ${b.x}`));
      const ids = new Set(bornes.map((b) => b.id));
      assert.equal(ids.size, bornes.length);
      const m = modeloDe(comp);
      [...m.polos.flat(), ...(m.bobina || []), ...(m.alimentacion || []), ...m.puentes.flat()].forEach((b) => assert.ok(ids.has(b)));
    });
  });
});

test('resumen de cables: cantidades imposibles y cables sin largo', () => {
  const lista = [
    { cable: { seccion: 1, color: 'gris' }, largoCorte: 250 },
    { cable: { seccion: 1, color: 'gris' }, largoCorte: 0, sinUbicar: true },
    { cable: { seccion: Infinity, color: {} }, largoCorte: NaN },
  ];
  [Infinity, -Infinity, 1e300].forEach((n) => {
    resumenDeCables(lista, n).forEach((f) => {
      assert.ok(Number.isFinite(f.cantidad) && Number.isFinite(f.metros) && Number.isFinite(f.seccion), `cantidad ${n}: ${JSON.stringify(f)}`);
    });
  });
  assert.deepEqual(resumenDeCables(lista, Infinity), resumenDeCables(lista, 1));
  const res = resumenDeCables(lista, 2);
  assert.deepEqual(res.find((f) => f.seccion === 1), { seccion: 1, color: 'gris', cantidad: 4, metros: 0.5, sinLargo: 2 });
  assert.deepEqual(res.find((f) => f.seccion === 0), { seccion: 0, color: '', cantidad: 2, metros: 0, sinLargo: 2 });
  // un tablero sin acomodar: todos los cables quedan avisados como sin largo, no como "0 metros" a secas
  const t = generarDesdePreseleccion('enfriador', { unidades: 2 });
  cablearPreseleccion(t, cat);
  const todo = resumenDeCables(listaDeCables(t, evaluar(t, cat), cat));
  assert.equal(todo.reduce((s, f) => s + f.sinLargo, 0), t.cables.length);
  assert.equal(todo.reduce((s, f) => s + f.metros, 0), 0);
});

test('quitarCable no saca nada si no se le da un id', () => {
  const t = { items: {}, cables: [{ de: {}, a: {} }, { id: undefined }, { id: 'c1' }] };
  [undefined, null, '', 5, {}].forEach((id) => assert.equal(quitarCable(t, id), false));
  assert.equal(t.cables.length, 3);
  assert.equal(quitarCable(t, 'c1'), true);
});

test('cableado propuesto: después de agregar una unidad queda igual que si se hubiera armado de entrada', () => {
  const firma = (t) => t.cables.map((c) => {
    const e = (x) => `${t.items[x.item].comp}/${t.items[x.item].etiqueta}/${x.borne}`;
    return `${[e(c.de), e(c.a)].sort().join(' = ')} | ${c.seccion} ${c.color} ${c.tipo}`;
  }).sort();
  [[2, 1, {}], [5, 4, {}], [1, 2, { fases: true, shelly: true, alarma: true, barraPE: true }]].forEach(([n, mas, op]) => {
    const t = enfriador(n, op);
    cablearPreseleccion(t, cat);
    for (let i = 0; i < mas; i += 1) agregarUnidad(t);
    acomodar(t, cat, 'equilibrado');
    const res = cablearPreseleccion(t, cat);
    assert.ok(res.agregados > 0);
    assert.ok(res.quitados > 0, 'saca los cables de la propuesta anterior que ya no van');
    assert.ok(res.avisos.some((a) => /pasada anterior/.test(a)));
    // antes quedaban mezclados los dos repartos: bornes con tres cables y secciones chicas
    assert.deepEqual(revisarCableado(t, cat), [], `${n}+${mas}`);
    const directo = enfriador(n + mas, { ...t.preseleccion, unidades: n + mas });
    cablearPreseleccion(directo, cat);
    assert.deepEqual(firma(t), firma(directo), `${n}+${mas}: mismos cables, secciones y colores que armado de entrada`);
    const otra = cablearPreseleccion(t, cat);
    assert.deepEqual([otra.agregados, otra.quitados, otra.ajustados], [0, 0, 0]);
  });
});

test('cableado propuesto: al sincronizar no toca los cables cargados a mano ni achica secciones', () => {
  const t = enfriador(2);
  cablearPreseleccion(t, cat);
  const gm = Object.values(t.items).find((it) => it.comp === 'gv2me08');
  const mio = nuevoCable(t, { item: gm.id, borne: '13' }, { item: gm.id, borne: '21' }, { etiqueta: 'MIO', seccion: 0.5 }, cat);
  // un cable propuesto que el usuario agrandó y otro que hizo suyo (sin la marca de propuesto)
  const grande = t.cables.find((c) => c.propuesto && c.seccion === 1);
  grande.seccion = 4;
  const suyo = t.cables.find((c) => c.propuesto && c.seccion === 1.5);
  delete suyo.propuesto;
  suyo.seccion = 0.75;
  agregarUnidad(t);
  const res = cablearPreseleccion(t, cat);
  assert.ok(res.quitados > 0);
  assert.ok(t.cables.includes(mio) && mio.seccion === 0.5);
  assert.equal(grande.seccion, 4, 'no se achica');
  assert.ok(t.cables.includes(suyo) && suyo.seccion === 0.75, 'lo cargado a mano no se toca');
  // cambiar la asignación de entradas reemplaza las de la anterior en vez de mezclarlas
  const antes = t.cables.length;
  const rel = cablearPreseleccion(t, cat, { asignacion: 'relevamiento' });
  assert.ok(rel.quitados > 0 && rel.agregados > 0);
  const limpio = enfriador(3, { ...t.preseleccion });
  cablearPreseleccion(limpio, cat, { asignacion: 'relevamiento' });
  assert.equal(t.cables.length, limpio.cables.length + 1, 'los del relevamiento más el cargado a mano');
  assert.notEqual(t.cables.length, antes);
  assert.equal(errores(t).length, 0);
});

test('cableado propuesto: dos redes distintas no comparten marca', () => {
  [[1, 'propuesta'], [5, 'propuesta'], [5, 'relevamiento'], [12, 'relevamiento']].forEach(([n, asignacion]) => {
    const t = enfriador(n);
    cablearPreseleccion(t, cat, { asignacion });
    numerarCables(t, cat);
    const porId = new Map(t.cables.map((c) => [c.id, c]));
    const marcas = redes(t, cat).map((r) => porId.get(r.cables[0]).etiqueta);
    const repetidas = marcas.filter((m, i) => marcas.indexOf(m) !== i);
    assert.deepEqual(repetidas, [], `${n}u ${asignacion}`); // antes: PQ1-S1 a los dos lados del auxiliar del guardamotor
    assert.equal(numerarCables(t, cat), 0);
  });
});

test('revisar: sin bornes de acometida igual se ve un cable de fase a tierra o de fase a neutro', () => {
  const { t, ids: [gen, barra, dist, plc, k, uni] } = armar([['easy9-mcb-4p', 'GENERAL'], ['barra-pe', 'PE'], ['jieli-407', 'DISTRIB.'], ['logo-230rce', 'PLC 1'], ['lc1e0910', 'BOM1'], ['bornes-unidad', 'UNIDAD 1']], { ancho: 1200 });
  const de = (a, b, c, d) => nuevoCable(t, { item: a, borne: b }, { item: c, borne: d }, {}, cat);
  const c1 = de(gen, '2', barra, 'PE1');
  const c2 = de(gen, '8/N', barra, 'PE2');
  const c3 = de(dist, 'L1.2', plc, 'N');
  const rev = revisarCableado(t, cat); // antes: ninguno de los tres se informaba
  const del = (c) => rev.filter((x) => x.cable === c.id);
  assert.equal(del(c1).length, 1);
  assert.equal(del(c1)[0].nivel, 'error');
  assert.match(del(c1)[0].texto, /fase.*tierra/);
  assert.equal(del(c2)[0].nivel, 'aviso');
  assert.match(del(c2)[0].texto, /neutro.*tierra/);
  assert.equal(del(c3)[0].nivel, 'error');
  assert.match(del(c3)[0].texto, /fase.*neutro/);
  // el neutro por un polo de contactor o por un borne de paso no es un error (así va la bomba en la propuesta)
  const t2 = armar([['jieli-407', 'DISTRIB.'], ['lc1e0910', 'BOM1'], ['bornes-unidad', 'UNIDAD 1']]);
  nuevoCable(t2.t, { item: t2.ids[0], borne: 'N.2' }, { item: t2.ids[1], borne: '3/L2' }, {}, cat);
  nuevoCable(t2.t, { item: t2.ids[1], borne: '4/T2' }, { item: t2.ids[2], borne: '6' }, {}, cat);
  assert.equal(errores(t2.t).length, 0);
  // con acometida rotulada el mismo cortocircuito se informa una sola vez
  const t3 = armar([['borne-acometida', 'R'], ['borne-acometida', 'PE'], ['easy9-mcb-4p', 'GENERAL'], ['barra-pe', 'PE']]);
  nuevoCable(t3.t, { item: t3.ids[0], borne: '1' }, { item: t3.ids[2], borne: '1' }, { seccion: 10 }, cat);
  const corto = nuevoCable(t3.t, { item: t3.ids[2], borne: '2' }, { item: t3.ids[3], borne: 'PE1' }, { seccion: 10 }, cat);
  assert.equal(revisarCableado(t3.t, cat).filter((x) => x.cable === corto.id && x.nivel === 'error').length, 1);
  void k; void uni;
});
