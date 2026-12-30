// Pruebas del simulador del tablero completo: tensión por los cables, aparatos que cierran, LOGO! y cargas.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CATALOGO_BASE } from '../js/catalogo.js';
import { generarDesdePreseleccion, tableroBase, agregarRiel, agregarItem } from '../js/plantillas.js';
import { acomodar } from '../js/layout.js';
import { cablearPreseleccion, nuevoCable } from '../js/cableado.js';
import { programaEnfriador, TIEMPOS_ENFRIADOR } from '../js/logo/ejemplos.js';
import { nuevoPrograma } from '../js/logo/bloques.js';
import { crearSimuladorTablero, CICLO_MS, TOPE_DE_VUELTAS, CARTEL_SIMULACION } from '../js/simulador.js';

const cat = Object.fromEntries(CATALOGO_BASE.map((c) => [c.id, c]));
const MOJADO = TIEMPOS_ENFRIADOR.mojadoPrevio * 1000;

function enfriador(unidades, extra = {}, cablear = true) {
  const t = generarDesdePreseleccion('enfriador', { unidades, ...extra });
  acomodar(t, cat, 'equilibrado');
  if (cablear) cablearPreseleccion(t, cat);
  return t;
}
const porRotulo = (t, etiqueta, comp = null) => Object.keys(t.items).find((id) => t.items[id].etiqueta === etiqueta && (!comp || t.items[id].comp === comp));
const carga = (e, tipo, unidad = 0) => e.cargas.find((c) => c.tipo === tipo && c.unidad === unidad);
const prendidas = (e) => e.cargas.filter((c) => c.encendida).map((c) => c.nombre);
/** Tablero suelto de un riel con los aparatos pedidos. */
function armar(lista) {
  const t = tableroBase('prueba');
  t.placa = { ancho: 900, alto: 300 };
  agregarRiel(t);
  const ids = lista.map(([comp, etiqueta]) => {
    const it = agregarItem(t, comp, etiqueta);
    t.sinUbicar = t.sinUbicar.filter((x) => x !== it.id);
    t.rieles[0].items.push(it.id);
    return it.id;
  });
  return { t, ids };
}
const cable = (t, a, ba, b, bb) => nuevoCable(t, { item: a, borne: ba }, { item: b, borne: bb }, {}, cat);

test('enfriador de 2 unidades: con marcha arranca la bomba y, después del mojado previo, el soplador', () => {
  const t = enfriador(2, { shelly: true });
  const antes = JSON.stringify(t);
  const sim = crearSimuladorTablero(t, cat);
  let e = sim.estado();
  assert.equal(e.tiempo, 0);
  assert.equal(e.programa.origen, 'ejemplo');
  assert.equal(e.programa.ejemplo, true);
  assert.ok(e.avisos.some((a) => /EJEMPLO/.test(a)), 'avisa que usa el programa de ejemplo');
  assert.equal(e.hayCables, true);
  assert.equal(e.unidades.length, 2);
  assert.ok(e.comunes.marcha && e.comunes.frio);
  assert.deepEqual(prendidas(e), [], 'al empezar no hay nada prendido');

  // sin marcha no pasa nada aunque corra el tiempo
  e = sim.paso(5000);
  assert.deepEqual(prendidas(e), []);
  Object.values(e.logos).forEach((l) => {
    assert.equal(l.alimentado, true, 'los LOGO! tienen tensión');
    assert.equal(l.entradas.I1, false);
    assert.equal(l.entradas.I2, true, 'hay agua');
    assert.equal(l.entradas.I3, false, 'sin falla');
    assert.equal(l.entradas.I4, true, 'pide frío');
  });

  assert.equal(sim.fijarControl(e.comunes.marcha, true), true);
  e = sim.paso(1000);
  [1, 2].forEach((u) => {
    assert.equal(carga(e, 'bomba', u).encendida, true, `bomba ${u} en marcha`);
    assert.equal(carga(e, 'soplador', u).encendida, false, `soplador ${u} espera el mojado previo`);
    assert.equal(carga(e, 'drenaje', u).encendida, false);
    assert.equal(carga(e, 'drenaje', u).detalle, 'cerrado');
  });
  assert.equal(carga(e, 'alarma').encendida, false);
  const logo1 = e.logos[e.unidades[0].logo];
  assert.equal(logo1.salidas.Q2, true);
  assert.equal(logo1.salidas.Q1, false);
  assert.ok(logo1.tiempos.some((x) => x.restante > 0 && x.restante < MOJADO), 'el retardo del soplador está corriendo');

  e = sim.paso(MOJADO - 2000);
  assert.equal(carga(e, 'soplador', 1).encendida, false, 'un segundo antes todavía no');
  e = sim.paso(2000);
  [1, 2].forEach((u) => assert.equal(carga(e, 'soplador', u).encendida, true, `soplador ${u} arrancó`));

  // aparatos: el contactor del soplador tiene la bobina con tensión y los polos cerrados
  const kSop = porRotulo(t, 'SOP1', 'lc1e0910');
  assert.equal(e.aparatos[kSop].bobina, true);
  assert.equal(e.aparatos[kSop].cerrado, true);
  assert.equal(e.aparatos[kSop].contactos[0].activo, true);
  assert.deepEqual([e.tension[kSop]['2/T1'], e.tension[kSop]['4/T2'], e.tension[kSop]['6/T3']], ['L1', 'L2', 'L3']);
  assert.equal(e.tension[porRotulo(t, 'N')]['1'], 'N');
  assert.equal(e.tension[porRotulo(t, 'PE', 'borne-acometida')]['1'], null, 'la tierra no lleva tensión');

  assert.equal(JSON.stringify(t), antes, 'la simulación no modifica el tablero');
});

test('abrir el guardamotor para el soplador y da alarma; al cerrarlo vuelve', () => {
  const t = enfriador(2, { shelly: true });
  const sim = crearSimuladorTablero(t, cat);
  let e = sim.estado();
  sim.fijarControl(e.comunes.marcha, true);
  e = sim.paso(MOJADO + 2000);
  assert.equal(carga(e, 'soplador', 1).encendida, true);
  const gm = e.unidades[0].guardamotor;
  assert.equal(e.aparatos[gm].cerrado, true);
  assert.equal(e.aparatos[gm].accionable, true);

  assert.equal(sim.accionar(gm), true);
  e = sim.estado();
  assert.equal(e.aparatos[gm].cerrado, false);
  assert.equal(carga(e, 'soplador', 1).encendida, false, 'sin guardamotor el soplador para en el acto, antes de que el LOGO! se entere');
  e = sim.paso(300);
  assert.equal(e.logos[e.unidades[0].logo].entradas.I3, true, 'el LOGO! ve la falla');
  assert.equal(carga(e, 'alarma').encendida, true, 'suena la alarma');
  assert.equal(carga(e, 'bomba', 1).encendida, false, 'la bomba de esa unidad para');
  assert.equal(carga(e, 'soplador', 2).encendida, true, 'la otra unidad sigue');
  assert.equal(carga(e, 'bomba', 2).encendida, true);

  sim.accionar(gm);
  e = sim.paso(300);
  assert.equal(carga(e, 'alarma').encendida, false, 'la alarma no queda retenida');
  assert.equal(carga(e, 'bomba', 1).encendida, true);
});

test('abrir la térmica general apaga todo y al cerrarla el programa arranca de cero', () => {
  const t = enfriador(2, { shelly: true });
  const sim = crearSimuladorTablero(t, cat);
  let e = sim.estado();
  sim.fijarControl(e.comunes.marcha, true);
  e = sim.paso(MOJADO + 5000);
  assert.ok(prendidas(e).length >= 4);

  const general = porRotulo(t, 'GENERAL');
  sim.accionar(general);
  e = sim.paso(200);
  assert.deepEqual(prendidas(e), [], 'no queda ninguna carga prendida');
  Object.values(e.logos).forEach((l) => {
    assert.equal(l.alimentado, false);
    assert.deepEqual(Object.values(l.salidas), [false, false, false, false]);
  });
  Object.keys(e.aparatos).forEach((id) => { if (e.aparatos[id].papel === 'bobina') assert.equal(e.aparatos[id].bobina, false); });
  assert.equal(e.tension[general]['1'], 'L1', 'arriba de la general sigue habiendo tensión');
  assert.equal(e.tension[general]['2'], null, 'abajo no');

  sim.accionar(general);
  e = sim.paso(1000);
  assert.equal(carga(e, 'bomba', 1).encendida, true);
  assert.equal(carga(e, 'soplador', 1).encendida, false, 'el mojado previo empieza otra vez');
  e = sim.paso(MOJADO);
  assert.equal(carga(e, 'soplador', 1).encendida, true);
});

test('condiciones de cada unidad: sin agua para la bomba; sin pedido de frío paran todas', () => {
  const t = enfriador(2, { shelly: true });
  const sim = crearSimuladorTablero(t, cat);
  let e = sim.estado();
  sim.fijarControl(e.comunes.marcha, true);
  e = sim.paso(2000);
  assert.equal(carga(e, 'bomba', 1).encendida, true);
  sim.fijarControl(e.unidades[0].nivel, false);
  e = sim.paso(300);
  assert.equal(carga(e, 'bomba', 1).encendida, false, 'sin agua la bomba 1 para');
  assert.equal(carga(e, 'bomba', 2).encendida, true, 'la 2 sigue');
  assert.equal(carga(e, 'alarma').encendida, false, 'la alarma por falta de agua tarda');
  e = sim.paso(TIEMPOS_ENFRIADOR.faltaDeAgua * 1000 + 500);
  assert.equal(carga(e, 'alarma').encendida, true, 'falta de agua sostenida');
  sim.fijarControl(e.unidades[0].nivel, true);
  sim.fijarControl(e.comunes.frio, false);
  e = sim.paso(300);
  assert.equal(carga(e, 'alarma').encendida, false);
  assert.equal(carga(e, 'bomba', 1).encendida, false);
  assert.equal(carga(e, 'bomba', 2).encendida, false);

  // al sacar la marcha el drenaje se abre un rato (purga al parar)
  sim.fijarControl(e.comunes.marcha, false);
  e = sim.paso(500);
  assert.equal(carga(e, 'drenaje', 1).encendida, true);
  assert.equal(carga(e, 'drenaje', 1).detalle, 'abierto (purgando)');
  e = sim.paso(TIEMPOS_ENFRIADOR.purgaAlParar * 1000 + 500);
  assert.equal(carga(e, 'drenaje', 1).encendida, false);
});

test('sin Shelly la marcha queda sin cable: se puede prender a mano en cada LOGO!', () => {
  const t = enfriador(2);
  const sim = crearSimuladorTablero(t, cat);
  let e = sim.estado();
  assert.equal(e.comunes.marcha, null);
  const ids = Object.keys(e.logos);
  assert.equal(ids.length, 2);
  ids.forEach((id) => assert.ok(e.logos[id].sueltas.includes('I1')));
  assert.equal(sim.fijarControl(ids[0], { I2: false }), false, 'una entrada con cable no se puede forzar');
  assert.equal(sim.fijarControl(ids[0], { I1: true }), true);
  assert.equal(sim.fijarControl(ids[0], { I1: true }), false, 'repetir no cambia nada');
  e = sim.paso(1000);
  assert.equal(e.logos[ids[0]].entradas.I1, true);
  assert.equal(e.logos[ids[0]].forzadas.I1, true);
  assert.equal(carga(e, 'bomba', e.logos[ids[0]].unidad).encendida, true);
  assert.equal(carga(e, 'bomba', e.logos[ids[1]].unidad).encendida, false);
});

test('sin cables no hay tensión en ningún aparato y lo avisa', () => {
  const t = enfriador(2, { shelly: true }, false);
  const sim = crearSimuladorTablero(t, cat);
  const e = sim.paso(60000);
  assert.equal(e.hayCables, false);
  assert.ok(e.avisos.some((a) => /no tiene cables/.test(a)));
  assert.deepEqual(prendidas(e), []);
  Object.keys(e.tension).forEach((id) => {
    const esAcometida = t.items[id].comp === 'borne-acometida';
    Object.values(e.tension[id]).forEach((v) => { if (!esAcometida) assert.equal(v, null); });
  });
  Object.values(e.logos).forEach((l) => assert.equal(l.alimentado, false));
  assert.equal(e.tension[porRotulo(t, 'R')]['1'], 'L1', 'solo los bornes de acometida');
});

test('tablero vacío, nulo o roto no rompe', () => {
  for (const t of [null, undefined, {}, { items: null, cables: 'x' }, tableroBase('vacío'), generarDesdePreseleccion('vacio', {})]) {
    const sim = crearSimuladorTablero(t, cat);
    const e = sim.paso(1000);
    assert.deepEqual(e.cargas, []);
    assert.deepEqual(e.tension, {});
    assert.equal(e.tiempo, 1000);
    assert.equal(sim.accionar('nada'), false);
    assert.equal(sim.accionar(null), false);
    assert.equal(sim.fijarControl('constructor', true), false);
    assert.ok(Array.isArray(sim.reiniciar().avisos));
  }
  // cables a cualquier lado y un programa que no se entiende
  const t = enfriador(1, { shelly: true });
  t.cables.push(null, { de: { item: 'x', borne: '1' }, a: { item: 'y', borne: '2' } }, { de: null, a: null }, 7);
  t.logo = { bloques: 'no' };
  const sim = crearSimuladorTablero(t);
  const e = sim.paso(500);
  assert.equal(e.programa.origen, 'ejemplo');
  assert.ok(e.programa.error);
  assert.ok(e.avisos.some((a) => /no se pudo usar/.test(a)));
  // tablero de motores, sin cablear: tampoco rompe
  const m = generarDesdePreseleccion('motores', { motores: 6 });
  acomodar(m, cat, 'equilibrado');
  const em = crearSimuladorTablero(m, cat).paso(1000);
  assert.equal(em.cargas.filter((c) => c.tipo === 'motor').length, 6);
});

test('da lo mismo con pasos de distinto largo', () => {
  const corrida = (pasos) => {
    const t = enfriador(2, { shelly: true });
    const sim = crearSimuladorTablero(t, cat);
    const marcha = sim.estado().comunes.marcha;
    const gm = sim.estado().unidades[1].guardamotor;
    const fotos = [];
    const avanzar = (ms) => { let falta = ms; while (falta > 0) { const d = Math.min(falta, pasos); sim.paso(d); falta -= d; } };
    const foto = () => { const e = sim.estado(); fotos.push([e.tiempo, e.cargas.map((c) => (c.encendida ? 1 : 0)).join(''), Object.values(e.logos).map((l) => JSON.stringify([l.entradas, l.salidas, l.tiempos]))]); };
    avanzar(3000); foto();
    sim.fijarControl(marcha, true);
    avanzar(12000); foto();
    avanzar(21000); foto();
    sim.accionar(gm);
    avanzar(6000); foto();
    sim.accionar(gm);
    avanzar(45000); foto();
    return fotos;
  };
  const a = corrida(CICLO_MS);
  assert.deepEqual(corrida(30), a, 'pasos más cortos que un ciclo');
  assert.deepEqual(corrida(250), a);
  assert.deepEqual(corrida(1000), a);
  assert.deepEqual(corrida(60000), a, 'todo de un saque');
  assert.deepEqual(corrida(CICLO_MS), a, 'dos corridas iguales dan lo mismo');
  assert.equal(a[2][1].slice(0, 2), '11', 'a los 33 s ya andan soplador y bomba de la unidad 1');
});

test('paso() ignora tiempos que no sirven y reiniciar() vuelve al principio', () => {
  const t = enfriador(1, { shelly: true });
  const sim = crearSimuladorTablero(t, cat);
  for (const dt of [NaN, -5, Infinity, '100', null, undefined]) assert.equal(sim.paso(dt).tiempo, 0);
  const e0 = sim.estado();
  sim.fijarControl(e0.comunes.marcha, true);
  sim.accionar(e0.unidades[0].guardamotor);
  let e = sim.paso(5000);
  assert.equal(e.tiempo, 5000);
  assert.equal(carga(e, 'alarma').encendida, true);
  e = sim.reiniciar();
  assert.equal(e.tiempo, 0);
  assert.equal(e.aparatos[e0.unidades[0].guardamotor].cerrado, true);
  assert.equal(e.aparatos[e0.comunes.marcha].condicion, false);
  assert.deepEqual(prendidas(sim.paso(5000)), []);
  assert.notEqual(sim.estado(), e0, 'cada cambio da una foto nueva');
  assert.equal(sim.estado(), sim.estado(), 'sin cambios devuelve la misma foto');
});

test('usa el programa guardado en el tablero o el que se pasa en opciones', () => {
  const t = enfriador(1, { shelly: true });
  t.logo = programaEnfriador({ tiempos: { mojadoPrevio: 5 } });
  const sim = crearSimuladorTablero(t, cat);
  let e = sim.estado();
  assert.equal(e.programa.origen, 'tablero');
  assert.equal(e.programa.ejemplo, true, 'sigue siendo el de ejemplo: se avisa');
  assert.ok(e.avisos.some((a) => /EJEMPLO/.test(a)));
  sim.fijarControl(e.comunes.marcha, true);
  e = sim.paso(6000);
  assert.equal(carga(e, 'soplador', 1).encendida, true, 'con el mojado previo de 5 s ya arrancó');

  const propio = programaEnfriador({ tiempos: { mojadoPrevio: 5 } });
  propio.ejemplo = false; propio.aVerificar = false;
  const e2 = crearSimuladorTablero({ ...t, logo: propio }, cat).estado();
  assert.equal(e2.programa.ejemplo, false);
  assert.ok(!e2.avisos.some((a) => /EJEMPLO/.test(a)));

  // un programa vacío es lo mismo que no tener programa
  const e3 = crearSimuladorTablero({ ...t, logo: nuevoPrograma('vacío') }, cat).estado();
  assert.equal(e3.programa.origen, 'ejemplo');
  const e4 = crearSimuladorTablero(t, cat, { programa: propio }).estado();
  assert.equal(e4.programa.origen, 'opciones');
});

test('circuitos sueltos: bobina, contacto, falta de fase, cortocircuito y circuito que no se estabiliza', () => {
  // R y N -> térmica -> bobina de un contactor modular
  const { t, ids: [r, n, term, k] } = armar([['borne-acometida', 'R'], ['borne-acometida', 'N'], ['pln6-c10', 'T1'], ['cmb025', 'K1']]);
  cable(t, r, '1', term, '1');
  cable(t, n, '1', term, '3/N');
  cable(t, term, '2', k, 'A1');
  cable(t, term, '4/N', k, 'A2');
  const sim = crearSimuladorTablero(t, cat);
  let e = sim.estado();
  assert.equal(e.aparatos[k].bobina, true);
  assert.equal(e.aparatos[term].cerrado, true);
  assert.equal(e.tension[k].A1, 'L1');
  assert.equal(e.tension[k].A2, 'N');
  assert.equal(e.estable, true);
  sim.accionar(term);
  e = sim.estado();
  assert.equal(e.aparatos[k].bobina, false, 'con la térmica abierta la bobina cae, sin esperar un paso');
  sim.accionar(term);
  assert.equal(sim.accionar(n), true, 'se puede cortar un borne de acometida');
  e = sim.estado();
  assert.equal(e.aparatos[n].cerrado, false);
  assert.equal(e.aparatos[k].bobina, false, 'sin neutro la bobina no tiene tensión');
  assert.equal(e.tension[k].A1, 'L1');
  assert.equal(e.tension[k].A2, null);

  // cortocircuito: la fase y el neutro unidos por un cable
  const corto = armar([['borne-acometida', 'R'], ['borne-acometida', 'N']]);
  cable(corto.t, corto.ids[0], '1', corto.ids[1], '1b');
  const ec = crearSimuladorTablero(corto.t, cat).estado();
  assert.ok(ec.avisos.some((a) => /Cortocircuito/.test(a) && /fase R/.test(a) && /neutro/.test(a)));

  // un contactor que se corta la bobina con su propio polo... no existe sin contacto cerrado; con un relé sí:
  // la bobina se alimenta por su propio contacto cerrado en reposo (11-12), como una chicharra
  const ch = armar([['borne-acometida', 'R'], ['borne-acometida', 'N'], ['rxm-zocalo', 'CH']]);
  cable(ch.t, ch.ids[0], '1', ch.ids[2], '11');
  cable(ch.t, ch.ids[2], '12', ch.ids[2], 'A1');
  cable(ch.t, ch.ids[1], '1', ch.ids[2], 'A2');
  const ech = crearSimuladorTablero(ch.t, cat).paso(1000);
  assert.equal(ech.estable, false);
  assert.ok(ech.avisos.some((a) => /no se estabiliza/.test(a) && a.includes(String(TOPE_DE_VUELTAS))));

  // motor trifásico: con dos fases no anda y lo dice
  const mo = armar([['borne-acometida', 'R'], ['borne-acometida', 'S'], ['borne-acometida', 'T'], ['gv2me08', 'M1'], ['bornes-motor', 'M1']]);
  const [mr, ms, mt, gm, bor] = mo.ids;
  cable(mo.t, mr, '1', gm, '1/L1'); cable(mo.t, ms, '1', gm, '3/L2'); cable(mo.t, mt, '1', gm, '5/L3');
  cable(mo.t, gm, '2/T1', bor, 'U'); cable(mo.t, gm, '4/T2', bor, 'V'); cable(mo.t, gm, '6/T3', bor, 'W');
  const sm = crearSimuladorTablero(mo.t, cat);
  assert.equal(sm.estado().cargas[0].encendida, true);
  sm.accionar(mt);
  const em = sm.estado();
  assert.equal(em.cargas[0].encendida, false);
  assert.match(em.cargas[0].detalle, /2 de los 3/);
  assert.ok(em.avisos.some((a) => /2 de los 3/.test(a)));
  sm.accionar(mt); sm.accionar(gm);
  assert.equal(sm.estado().cargas[0].encendida, false);
  assert.equal(sm.estado().aparatos[gm].contactos[1].activo, false, 'el auxiliar 21-22 sigue al guardamotor');
});

test('relé de control de fases: si falta una fase corta el mando (tablero de 5 unidades)', () => {
  const t = enfriador(5);
  const sim = crearSimuladorTablero(t, cat);
  let e = sim.estado();
  assert.equal(e.unidades.length, 5);
  sim.fijarControl(e.comunes.marcha, true);
  e = sim.paso(MOJADO + 2000);
  assert.equal(prendidas(e).length, 10, 'cinco bombas y cinco sopladores');
  assert.deepEqual(e.avisos.filter((a) => /Cortocircuito|estabiliza/.test(a)), []);
  const rel = porRotulo(t, 'REL. FASES');
  assert.equal(e.aparatos[rel].activo, true);
  sim.accionar(porRotulo(t, 'T', 'borne-acometida'));
  e = sim.paso(300);
  assert.equal(e.aparatos[rel].activo, false);
  Object.values(e.logos).forEach((l) => assert.equal(l.alimentado, false, 'sin mando los LOGO! se apagan'));
  assert.deepEqual(prendidas(e), []);
  assert.equal(typeof CARTEL_SIMULACION, 'string');
});
