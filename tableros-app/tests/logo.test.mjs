// Pruebas del LOGO!: bloques, simulador, programa de ejemplo y listado.
// Correr con:  cd tableros-app && node --test tests/logo.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BLOQUES, DIFERENCIAS, MODELO, AVISO_GRABAR, bloqueDe, leerRef, negada, nuevoPrograma, agregarBloque, quitarBloque, conectar,
  renumerarBloques, acomodarDiagrama, ordenDeEvaluacion, usosDelPrograma, validarPrograma, sanearPrograma, parametrosDe, textoTiempo, tiempoEnLogo, textoDias,
} from '../js/logo/bloques.js';
import { crearMotor } from '../js/logo/motor.js';
import { programaEnfriador, TIEMPOS_ENFRIADOR, EJEMPLOS } from '../js/logo/ejemplos.js';
import { listadoDelPrograma, textoDelPrograma } from '../js/logo/documento.js';

// ---------------------------------------------------------------------------
// Ayudas
// ---------------------------------------------------------------------------
/** Programa de un solo bloque, con su salida en Q1. */
function unBloque(tipo, entradas, parametros) {
  const p = nuevoPrograma('prueba');
  const b = agregarBloque(p, tipo, { entradas, parametros });
  conectar(p, 'Q1', 0, b.id);
  return p;
}
const motorDe = (tipo, entradas, parametros) => crearMotor(unBloque(tipo, entradas, parametros));

/** Da pasos de dt hasta juntar "total" ms. Devuelve el último estado. */
function avanzar(m, total, dt = 100, entradas) {
  let est = m.estado();
  for (let t = 0; t < total; t += dt) est = m.paso(Math.min(dt, total - t), entradas);
  return est;
}

/** Arranca con unas entradas y da los pasos indicados. Devuelve a los cuántos ms se prendió Q1 (null si no prendió). */
function prendeA(programa, entradas, pasos) {
  const m = crearMotor(programa);
  if (m.paso(0, entradas).salidas.Q1) return 0;
  let t = 0;
  for (const dt of pasos) {
    t += dt;
    if (m.paso(dt).salidas.Q1) return t;
  }
  return null;
}

/** Q1 mirada cada "cada" ms durante "total" ms, dando pasos de dt: '1100110...'. La primera letra es el instante 0. */
function onda(m, entradas, total, cada, dt) {
  let s = m.paso(0, entradas).salidas.Q1 ? '1' : '0';
  for (let t = cada; t <= total; t += cada) s += avanzar(m, cada, dt).salidas.Q1 ? '1' : '0';
  return s;
}

/**
 * Corre un guion [{ t, entradas }] con pasos de dt hasta "hasta" ms.
 * Devuelve cuándo cambió cada salida: ['0 Q2=1', '30000 Q1=1'].
 */
function cambios(programa, guion, hasta, dt) {
  const m = crearMotor(programa);
  const lista = [];
  let antes = m.estado().salidas;
  for (let t = 0; t <= hasta; t += dt) {
    const ahora = guion.find((g) => g.t === t);
    const est = m.paso(t === 0 ? 0 : dt, ahora ? ahora.entradas : undefined);
    Object.keys(est.salidas).forEach((q) => { if (est.salidas[q] !== antes[q]) lista.push(`${t} ${q}=${est.salidas[q] ? 1 : 0}`); });
    antes = est.salidas;
  }
  return lista;
}

const errores = (p) => validarPrograma(p).filter((x) => x.nivel === 'error');
const codigos = (p, nivel) => validarPrograma(p).filter((x) => x.nivel === nivel).map((x) => x.codigo);
const SEG = 1000;
const MIN = 60 * SEG;
const HORA = 60 * MIN;

// ---------------------------------------------------------------------------
// Catálogo
// ---------------------------------------------------------------------------
test('el catálogo tiene los bloques pedidos, con nombre, descripción y parámetros completos', () => {
  const ids = BLOQUES.map((b) => b.id);
  assert.equal(new Set(ids).size, ids.length);
  ['AND', 'NAND', 'OR', 'NOR', 'XOR', 'NOT', 'retardo-conexion', 'retardo-desconexion', 'retardo-conexion-desconexion', 'retardo-conexion-memoria',
    'rele-barrido', 'generador-impulsos', 'rele-autoenclavador', 'rele-impulsos', 'contador', 'temporizador-semanal'].forEach((id) => assert.ok(bloqueDe(id), id));
  BLOQUES.forEach((b) => {
    assert.ok(b.nombre && b.descripcion && b.diferencias, b.id);
    assert.equal(typeof b.evaluar, 'function');
    b.entradas.forEach((e) => { assert.ok(e.id && e.nombre, b.id); assert.equal(typeof e.sinConectar, 'boolean'); });
    b.parametros.forEach((p) => {
      assert.ok(p.id && p.nombre && p.tipo && typeof p.unidad === 'string', `${b.id} ${p.id}`);
      assert.notEqual(p.def, undefined, `${b.id} ${p.id} tiene valor por defecto`);
      if (p.tipo === 'tiempo' || p.tipo === 'entero') { assert.equal(p.min, 0); assert.ok(p.max > p.min); assert.ok(p.def >= p.min && p.def <= p.max); }
    });
  });
  assert.equal(bloqueDe('retardo-conexion').nombre, 'Retardo a la conexión');
  assert.equal(bloqueDe('rele-autoenclavador').nombre, 'Relé autoenclavador');
  assert.equal(bloqueDe('contador').nombre, 'Contador adelante/atrás');
  assert.deepEqual(bloqueDe('contador').entradas.map((e) => e.id), ['R', 'Cnt', 'Dir']);
  assert.deepEqual(MODELO, { id: '230RCE', nombre: 'Siemens LOGO! 230RCE', familia: 'LOGO! 8', entradas: 8, salidas: 4, marcas: 64, maxBloques: 400 });
  assert.ok(DIFERENCIAS.length >= 5);
});

test('un nombre heredado de Object no es un bloque ni una conexión', () => {
  for (const raro of ['constructor', 'toString', '__proto__', 'hasOwnProperty', 'valueOf', '', null, undefined, 7, {}]) {
    assert.equal(bloqueDe(raro), null);
    assert.equal(leerRef(raro), null);
  }
  assert.equal(leerRef({ de: 'constructor', negada: true }), null);
  assert.equal(leerRef(Object.create({ de: 'I1' })), null, 'un "de" heredado no vale');
  assert.deepEqual(leerRef('M64'), { de: 'M64', negada: false, clase: 'M' });
  assert.deepEqual(leerRef({ de: 'B007', negada: true }), { de: 'B007', negada: true, clase: 'B' });
  for (const mala of ['I0', 'I9', 'Q5', 'M0', 'M65', 'B000', 'B01', 'B0001', 'b001', 'HI', 'I1 ']) assert.equal(leerRef(mala), null, mala);
});

// ---------------------------------------------------------------------------
// Bloques básicos
// ---------------------------------------------------------------------------
test('AND, NAND, OR y NOR: tabla de verdad completa con las cuatro entradas', () => {
  const esperado = {
    AND: (v) => v.every(Boolean), NAND: (v) => !v.every(Boolean),
    OR: (v) => v.some(Boolean), NOR: (v) => !v.some(Boolean),
  };
  Object.keys(esperado).forEach((tipo) => {
    const m = motorDe(tipo, ['I1', 'I2', 'I3', 'I4']);
    for (let n = 0; n < 16; n += 1) {
      const v = [0, 1, 2, 3].map((k) => (n & (1 << k)) !== 0);
      const q = m.paso(100, { I1: v[0], I2: v[1], I3: v[2], I4: v[3] }).salidas.Q1;
      assert.equal(q, esperado[tipo](v), `${tipo} con ${v.map(Number).join('')}`);
    }
  });
});

test('XOR y NOT: tabla de verdad', () => {
  const x = motorDe('XOR', ['I1', 'I2']);
  [[false, false, false], [true, false, true], [false, true, true], [true, true, false]].forEach(([a, b, q]) => {
    assert.equal(x.paso(100, { I1: a, I2: b }).salidas.Q1, q, `XOR ${a} ${b}`);
  });
  const n = motorDe('NOT', ['I1']);
  assert.equal(n.paso(100, { I1: false }).salidas.Q1, true);
  assert.equal(n.paso(100, { I1: true }).salidas.Q1, false);
});

test('entradas sin conectar: valen 1 en AND y NAND, y 0 en OR, NOR y XOR', () => {
  const tabla = (m) => [[false, false], [true, false], [false, true], [true, true]].map(([a, b]) => Number(m.paso(100, { I1: a, I2: b }).salidas.Q1)).join('');
  // con dos de las cuatro entradas libres, el bloque se comporta como uno de dos entradas
  assert.equal(tabla(motorDe('AND', ['I1', null, 'I2'])), '0001');
  assert.equal(tabla(motorDe('NAND', [null, 'I1', null, 'I2'])), '1110');
  assert.equal(tabla(motorDe('OR', ['I1', null, 'I2'])), '0111');
  assert.equal(tabla(motorDe('NOR', [null, 'I1', null, 'I2'])), '1000');
  // con una sola entrada conectada
  assert.equal(tabla(motorDe('AND', ['I1'])), '0101');
  assert.equal(tabla(motorDe('NAND', ['I1'])), '1010');
  assert.equal(tabla(motorDe('OR', ['I1'])), '0101');
  assert.equal(tabla(motorDe('NOR', ['I1'])), '1010');
  assert.equal(tabla(motorDe('XOR', ['I1'])), '0101', 'XOR con la otra entrada en 0 copia la señal');
  assert.equal(tabla(motorDe('XOR', [null, 'I2'])), '0011');
  // sin nada conectado (el programa queda marcado con error, pero se puede simular)
  assert.equal(motorDe('AND', []).paso(100).salidas.Q1, true);
  assert.equal(motorDe('NAND', []).paso(100).salidas.Q1, false);
  assert.equal(motorDe('OR', []).paso(100).salidas.Q1, false);
  assert.equal(motorDe('NOR', []).paso(100).salidas.Q1, true);
  assert.equal(motorDe('XOR', []).paso(100).salidas.Q1, false);
  assert.equal(motorDe('NOT', []).paso(100).salidas.Q1, false, 'NOT sin conectar: la entrada vale 1');
});

test('entradas negadas y señales fijas hi y lo', () => {
  const tabla = (m) => [[false, false], [true, false], [false, true], [true, true]].map(([a, b]) => Number(m.paso(100, { I1: a, I2: b }).salidas.Q1)).join('');
  assert.equal(tabla(motorDe('AND', ['I1', negada('I2')])), '0100');
  assert.equal(tabla(motorDe('NAND', ['I1', negada('I2')])), '1011');
  assert.equal(tabla(motorDe('OR', [negada('I1'), negada('I2')])), '1110');
  assert.equal(tabla(motorDe('NOR', [negada('I1'), 'I2'])), '0100');
  assert.equal(tabla(motorDe('XOR', ['I1', negada('I2')])), '1001');
  assert.equal(tabla(motorDe('NOT', [negada('I1')])), '0101');
  assert.equal(tabla(motorDe('AND', ['I1', 'hi'])), '0101');
  assert.equal(tabla(motorDe('AND', ['I1', 'lo'])), '0000');
  assert.equal(tabla(motorDe('AND', ['I1', negada('lo')])), '0101');
  assert.equal(tabla(motorDe('OR', ['I1', 'hi'])), '1111');
  // una salida también puede recibir la señal negada
  const p = unBloque('AND', ['I1', 'I2']);
  conectar(p, 'Q1', 0, negada('B001'));
  assert.equal(tabla(crearMotor(p)), '1110');
  // negar dos veces deja la señal como estaba
  assert.equal(negada(negada('I3')), 'I3');
  assert.deepEqual(negada('I3'), { de: 'I3', negada: true });
});

// ---------------------------------------------------------------------------
// Temporizadores
// ---------------------------------------------------------------------------
test('retardo a la conexión: prende a los T justos y se corta con la entrada', () => {
  const m = motorDe('retardo-conexion', ['I1'], { T: 5 });
  let est = m.paso(0, { I1: true });
  assert.equal(est.salidas.Q1, false);
  assert.equal(est.bloques.B001.restante, 5000);
  est = avanzar(m, 4900);
  assert.equal(est.salidas.Q1, false);
  assert.equal(est.bloques.B001.restante, 100);
  est = m.paso(100);
  assert.equal(est.salidas.Q1, true, 'a los 5 s');
  assert.equal(est.bloques.B001.restante, null);
  assert.equal(avanzar(m, 60 * SEG, 1000).salidas.Q1, true, 'sigue prendida mientras dure la entrada');
  assert.equal(m.paso(100, { I1: false }).salidas.Q1, false, 'se apaga en el acto');
  // si la entrada se corta antes de tiempo, la cuenta vuelve a empezar
  m.paso(100, { I1: true });
  avanzar(m, 4000);
  m.paso(100, { I1: false });
  m.paso(100, { I1: true });
  assert.equal(avanzar(m, 4900).salidas.Q1, false);
  assert.equal(m.paso(100).salidas.Q1, true);
});

test('retardo a la conexión: pasos de distinto largo dan el mismo instante', () => {
  const p = unBloque('retardo-conexion', ['I1'], { T: 5 });
  const veces = (dt, n) => new Array(n).fill(dt);
  assert.equal(prendeA(p, { I1: true }, veces(10, 600)), 5000);
  assert.equal(prendeA(p, { I1: true }, veces(100, 60)), 5000);
  assert.equal(prendeA(p, { I1: true }, veces(250, 30)), 5000);
  assert.equal(prendeA(p, { I1: true }, veces(1000, 10)), 5000);
  assert.equal(prendeA(p, { I1: true }, [5000, 1000]), 5000);
  assert.equal(prendeA(p, { I1: true }, [1, 4999, 1000]), 5000);
  assert.equal(prendeA(p, { I1: true }, [1200, 800, 2500, 500, 1000]), 5000);
  // con centésimas y pasos con decimales tampoco se atrasa un ciclo
  const fino = unBloque('retardo-conexion', ['I1'], { T: 0.3 });
  assert.equal(prendeA(fino, { I1: true }, veces(100, 5)), 300);
  assert.ok(Math.abs(prendeA(fino, { I1: true }, veces(0.1, 4000)) - 300) < 1e-6);
  // si los pasos no caen justo, prende en el primer ciclo que se pasa del tiempo (como el equipo)
  assert.equal(prendeA(p, { I1: true }, veces(3000, 3)), 6000);
  // T = 0: prende en el mismo ciclo
  assert.equal(prendeA(unBloque('retardo-conexion', ['I1'], { T: 0 }), { I1: true }, [100]), 0);
});

test('retardo a la desconexión: sigue prendida T después de la entrada, y R la corta', () => {
  const m = motorDe('retardo-desconexion', ['I1', 'I2'], { T: 3 });
  assert.equal(m.paso(0, { I1: true }).salidas.Q1, true, 'prende junto con la entrada');
  assert.equal(avanzar(m, 20 * SEG, 500).salidas.Q1, true);
  let est = m.paso(100, { I1: false });
  assert.equal(est.salidas.Q1, true);
  assert.equal(est.bloques.B001.restante, 3000);
  assert.equal(avanzar(m, 2900).salidas.Q1, true);
  assert.equal(m.paso(100).salidas.Q1, false, 'a los 3 s de apagarse la entrada');
  // si la entrada vuelve antes de tiempo, la cuenta vuelve a empezar
  m.paso(100, { I1: true });
  m.paso(100, { I1: false });
  avanzar(m, 2000);
  m.paso(100, { I1: true });
  m.paso(100, { I1: false });
  assert.equal(avanzar(m, 2900).salidas.Q1, true);
  assert.equal(m.paso(100).salidas.Q1, false);
  // R corta la espera y gana sobre la entrada
  m.paso(100, { I1: true });
  m.paso(100, { I1: false });
  est = m.paso(100, { I2: true });
  assert.equal(est.salidas.Q1, false);
  assert.equal(est.bloques.B001.restante, null);
  assert.equal(m.paso(100, { I1: true }).salidas.Q1, false, 'con R prendida no prende');
  // distintos pasos, mismo instante
  const apagaA = (pasos) => {
    const k = motorDe('retardo-desconexion', ['I1'], { T: 3 });
    k.paso(0, { I1: true });
    k.paso(700, { I1: false });
    let t = 0;
    for (const dt of pasos) { t += dt; if (!k.paso(dt).salidas.Q1) return t; }
    return null;
  };
  assert.equal(apagaA(new Array(40).fill(100)), 3000);
  assert.equal(apagaA(new Array(4).fill(1000)), 3000);
  assert.equal(apagaA([3000, 100]), 3000);
  assert.equal(apagaA([250, 750, 1500, 500, 100]), 3000);
});

test('retardo a la conexión/desconexión: espera TH para prender y TL para apagar', () => {
  const m = motorDe('retardo-conexion-desconexion', ['I1'], { TH: 2, TL: 4 });
  assert.equal(m.paso(0, { I1: true }).salidas.Q1, false);
  assert.equal(avanzar(m, 1900).salidas.Q1, false);
  assert.equal(m.paso(100).salidas.Q1, true, 'prende a los 2 s');
  let est = m.paso(100, { I1: false });
  assert.equal(est.salidas.Q1, true);
  assert.equal(est.bloques.B001.restante, 4000);
  assert.equal(avanzar(m, 3900).salidas.Q1, true);
  assert.equal(m.paso(100).salidas.Q1, false, 'apaga a los 4 s');
  // un pulso más corto que TH no llega a prender
  m.paso(100, { I1: true });
  avanzar(m, 1500);
  m.paso(100, { I1: false });
  assert.equal(avanzar(m, 10 * SEG).salidas.Q1, false);
  // un corte más corto que TL no llega a apagar
  m.paso(100, { I1: true });
  avanzar(m, 2000);
  m.paso(100, { I1: false });
  avanzar(m, 3000);
  est = m.paso(100, { I1: true });
  assert.equal(est.salidas.Q1, true);
  assert.equal(est.bloques.B001.restante, null);
  // distintos pasos, misma forma de onda (mirada cada medio segundo)
  const forma = (dt) => {
    const k = motorDe('retardo-conexion-desconexion', ['I1'], { TH: 2, TL: 4 });
    const a = onda(k, { I1: true }, 3000, 500, dt);
    return a + onda(k, { I1: false }, 5000, 500, dt);
  };
  assert.equal(forma(500), '0000111' + '11111111000');
  assert.equal(forma(100), forma(500));
  assert.equal(forma(50), forma(500));
  assert.equal(forma(250), forma(500));
});

test('retardo a la conexión con memoria: alcanza un pulso y solo se apaga con R', () => {
  const m = motorDe('retardo-conexion-memoria', ['I1', 'I2'], { T: 3 });
  m.paso(0, { I1: true });
  assert.equal(m.paso(100, { I1: false }).salidas.Q1, false, 'la entrada ya se apagó y sigue contando');
  avanzar(m, 1000);
  // otro pulso mientras cuenta no vuelve a empezar
  m.paso(100, { I1: true });
  m.paso(100, { I1: false });
  assert.equal(avanzar(m, 1600).salidas.Q1, false);
  assert.equal(m.paso(100).salidas.Q1, true, 'a los 3 s del primer pulso');
  assert.equal(avanzar(m, 60 * SEG, 1000).salidas.Q1, true, 'queda prendida');
  assert.equal(m.paso(100, { I2: true }).salidas.Q1, false, 'R la apaga');
  // con R prendida un pulso no hace nada
  m.paso(100, { I1: true });
  m.paso(100, { I1: false });
  assert.equal(avanzar(m, 5 * SEG).salidas.Q1, false);
  // R en medio de la cuenta la anula
  m.paso(100, { I2: false });
  m.paso(100, { I1: true });
  m.paso(100, { I1: false, I2: true });
  m.paso(100, { I2: false });
  assert.equal(avanzar(m, 5 * SEG).salidas.Q1, false);
  // distintos pasos, mismo instante
  const p = unBloque('retardo-conexion-memoria', ['I1', 'I2'], { T: 3 });
  assert.equal(prendeA(p, { I1: true }, new Array(40).fill(100)), 3000);
  assert.equal(prendeA(p, { I1: true }, [1000, 1000, 1000, 1000]), 3000);
  assert.equal(prendeA(p, { I1: true }, [3000]), 3000);
});

test('relé de barrido: un pulso de duración T, que se corta si se apaga la entrada', () => {
  const m = motorDe('rele-barrido', ['I1'], { T: 2 });
  let est = m.paso(0, { I1: true });
  assert.equal(est.salidas.Q1, true, 'prende junto con la entrada');
  assert.equal(est.bloques.B001.restante, 2000);
  assert.equal(avanzar(m, 1900).salidas.Q1, true);
  assert.equal(m.paso(100).salidas.Q1, false, 'a los 2 s se apaga aunque la entrada siga');
  assert.equal(avanzar(m, 10 * SEG).salidas.Q1, false, 'no vuelve a prender sola');
  // hace falta que la entrada baje y vuelva a subir
  m.paso(100, { I1: false });
  assert.equal(m.paso(100, { I1: true }).salidas.Q1, true);
  avanzar(m, 500);
  assert.equal(m.paso(100, { I1: false }).salidas.Q1, false, 'se corta con la entrada');
  // distintos pasos, misma forma de onda
  const forma = (dt) => onda(motorDe('rele-barrido', ['I1'], { T: 2 }), { I1: true }, 4000, 500, dt);
  assert.equal(forma(500), '111100000');
  assert.equal(forma(100), forma(500));
  assert.equal(forma(20), forma(500));
});

test('generador de impulsos asíncrono: TH prendido y TL apagado mientras dure En', () => {
  const forma = (dt, entradas = { I1: true }) => onda(motorDe('generador-impulsos', ['I1', 'I2'], { TH: 1, TL: 2 }), entradas, 9000, 500, dt);
  //                       0s    1s    2s    3s    4s    5s    6s    7s    8s    9s
  assert.equal(forma(500), '11' + '00' + '00' + '11' + '00' + '00' + '11' + '00' + '00' + '1');
  assert.equal(forma(100), forma(500), 'pasos de 100 ms');
  assert.equal(forma(250), forma(500), 'pasos de 250 ms');
  assert.equal(forma(10), forma(500), 'pasos de 10 ms');
  // con Inv sale al revés
  const alReves = forma(500).split('').map((c) => (c === '1' ? '0' : '1')).join('');
  assert.equal(forma(500, { I1: true, I2: true }), alReves);
  assert.equal(forma(100, { I1: true, I2: true }), alReves);
  // sin En queda apagado, también con Inv, y al volver arranca de nuevo por la parte prendida
  const m = motorDe('generador-impulsos', ['I1', 'I2'], { TH: 1, TL: 2 });
  m.paso(0, { I1: true });
  avanzar(m, 1500);
  assert.equal(m.paso(100, { I1: false }).salidas.Q1, false);
  assert.equal(m.paso(100, { I2: true }).salidas.Q1, false);
  const est = m.paso(100, { I1: true, I2: false });
  assert.equal(est.salidas.Q1, true);
  assert.equal(est.bloques.B001.restante, 1000);
  // un paso largo cae en el mismo lugar de la vuelta que muchos cortos
  const largo = motorDe('generador-impulsos', ['I1'], { TH: 1, TL: 2 });
  largo.paso(0, { I1: true });
  assert.equal(largo.paso(30500).salidas.Q1, true, '30,5 s = 10 vueltas y medio segundo');
  let vuelta = largo.paso(1000);
  assert.equal(vuelta.salidas.Q1, false);
  assert.equal(vuelta.bloques.B001.restante, 1500, 'está a 1,5 s de volver a prender');
  vuelta = largo.paso(31000);
  assert.equal(vuelta.salidas.Q1, false, 'otras 10 vueltas y un segundo: sigue en la parte apagada');
  assert.equal(vuelta.bloques.B001.restante, 500);
  assert.equal(largo.paso(500).salidas.Q1, true);
});

// ---------------------------------------------------------------------------
// Relés, contador y temporizador semanal
// ---------------------------------------------------------------------------
test('relé autoenclavador: queda prendido con S y, si llegan S y R juntos, gana R', () => {
  const m = motorDe('rele-autoenclavador', ['I1', 'I2']);
  const q = (ent) => m.paso(100, ent).salidas.Q1;
  assert.equal(q({}), false);
  assert.equal(q({ I1: true }), true);
  assert.equal(q({ I1: false }), true, 'queda prendido al soltar S');
  assert.equal(q({ I2: true }), false);
  assert.equal(q({ I2: false }), false, 'queda apagado al soltar R');
  assert.equal(q({ I1: true, I2: true }), false, 'los dos juntos: gana R');
  assert.equal(q({ I2: false }), true, 'S seguía prendida');
  assert.equal(q({ I2: true }), false, 'R apaga aunque S siga prendida');
});

test('relé de impulsos: cada pulso da vuelta la salida; S y R mandan', () => {
  const m = motorDe('rele-impulsos', ['I1', 'I2', 'I3']);
  const q = (ent) => m.paso(100, ent).salidas.Q1;
  const pulso = () => { const v = q({ I1: true }); q({ I1: false }); return v; };
  assert.equal(pulso(), true);
  assert.equal(q({}), true, 'no cambia sin otro pulso');
  assert.equal(pulso(), false);
  assert.equal(pulso(), true);
  // mantener apretado no vuelve a cambiar
  assert.equal(q({ I1: true }), false);
  assert.equal(q({}), false);
  assert.equal(q({}), false);
  q({ I1: false });
  // S prende y R apaga; con cualquiera de las dos prendidas, Trg no hace nada
  assert.equal(q({ I2: true }), true);
  assert.equal(q({ I1: true }), true, 'pulso con S prendida: no cambia');
  q({ I1: false, I2: false });
  assert.equal(q({ I3: true }), false);
  assert.equal(q({ I1: true }), false, 'pulso con R prendida: no cambia');
  q({ I1: false });
  // S y R juntos: por defecto gana R
  assert.equal(q({ I2: true, I3: true }), false);
  // con la otra prioridad gana S
  const sr = motorDe('rele-impulsos', ['I1', 'I2', 'I3'], { prioridad: 'SR' });
  assert.equal(sr.paso(100, { I2: true, I3: true }).salidas.Q1, true);
  assert.equal(sr.paso(100, { I2: false }).salidas.Q1, false);
});

test('contador adelante/atrás: cuenta pulsos y prende según On y Off', () => {
  // entradas en el orden del bloque: R, Cnt, Dir
  const armar = (parametros) => motorDe('contador', ['I1', 'I2', 'I3'], parametros);
  const pulso = (m) => { const est = m.paso(100, { I2: true }); m.paso(100, { I2: false }); return est; };
  const cuenta = (est) => [est.bloques.B001.cuenta, est.salidas.Q1];

  // On = Off: prende al llegar y se apaga al bajar
  let m = armar({ On: 3, Off: 3 });
  assert.deepEqual(cuenta(m.estado()), [0, false]);
  assert.deepEqual(cuenta(pulso(m)), [1, false]);
  assert.deepEqual(cuenta(m.paso(100, { I2: true })), [2, false]);
  assert.deepEqual(cuenta(m.paso(100)), [2, false], 'mantener prendida Cnt no cuenta de nuevo');
  m.paso(100, { I2: false });
  assert.deepEqual(cuenta(pulso(m)), [3, true]);
  assert.deepEqual(cuenta(pulso(m)), [4, true]);
  m.paso(100, { I3: true }); // ahora cuenta para abajo
  assert.deepEqual(cuenta(pulso(m)), [3, true]);
  assert.deepEqual(cuenta(pulso(m)), [2, false]);
  // R vuelve a cero y gana sobre los pulsos
  m.paso(100, { I3: false });
  pulso(m); pulso(m); pulso(m);
  assert.deepEqual(cuenta(m.paso(100, { I1: true })), [0, false]);
  assert.deepEqual(cuenta(m.paso(100, { I2: true })), [0, false], 'con R prendida no cuenta');
  m.paso(100, { I1: false, I2: false });
  // no baja de cero
  m.paso(100, { I3: true });
  assert.deepEqual(cuenta(pulso(m)), [0, false]);

  // On mayor que Off: entre los dos valores la salida queda como estaba
  m = armar({ On: 3, Off: 1 });
  pulso(m); pulso(m);
  assert.deepEqual(cuenta(m.estado()), [2, false], 'subiendo, en 2 todavía está apagada');
  assert.deepEqual(cuenta(pulso(m)), [3, true]);
  m.paso(100, { I3: true });
  assert.deepEqual(cuenta(pulso(m)), [2, true], 'bajando, en 2 sigue prendida');
  assert.deepEqual(cuenta(pulso(m)), [1, true]);
  assert.deepEqual(cuenta(pulso(m)), [0, false], 'se apaga recién por debajo de Off');

  // On menor que Off: prendida solo entre On y Off
  m = armar({ On: 2, Off: 4 });
  assert.deepEqual([1, 2, 3, 4, 5].map(() => pulso(m).salidas.Q1), [false, true, true, false, false]);

  // valor inicial: arranca ahí y R vuelve ahí
  m = armar({ On: 12, Off: 12, Inicio: 10 });
  assert.deepEqual(cuenta(m.estado()), [10, false]);
  pulso(m);
  assert.deepEqual(cuenta(pulso(m)), [12, true]);
  assert.deepEqual(cuenta(m.paso(100, { I1: true })), [10, false]);
});

test('temporizador semanal: prende y apaga los días elegidos', () => {
  const p = unBloque('temporizador-semanal', [], { dias: [1, 2, 3, 4, 5], enciende: 8 * 60, apaga: 18 * 60 });
  const m = crearMotor(p);
  const q = (dia, hora, minuto = 0) => m.paso(1000, {}, { dia, minutos: hora * 60 + minuto }).salidas.Q1;
  assert.equal(q(1, 7, 59), false, 'lunes 7:59');
  assert.equal(q(1, 8), true, 'lunes 8:00');
  assert.equal(q(1, 17, 59), true);
  assert.equal(q(1, 18), false, 'lunes 18:00');
  assert.equal(q(3, 12), true, 'miércoles al mediodía');
  assert.equal(q(5, 17), true, 'viernes 17:00');
  assert.equal(q(6, 12), false, 'sábado');
  assert.equal(q(0, 12), false, 'domingo');
  assert.equal(q(1, 0), false, 'lunes 0:00');
  // la hora también se puede cargar como texto
  assert.deepEqual(parametrosDe('temporizador-semanal', { dias: [6, 0], enciende: '07:30', apaga: '9:05' }), { dias: [0, 6], enciende: 450, apaga: 545 });

  // sin reloj en cada paso, el de la simulación avanza solo con el tiempo
  const solo = crearMotor(p, { reloj: { dia: 1, minutos: 7 * 60 + 58 } });
  assert.deepEqual(solo.estado().reloj, { dia: 1, minutos: 478 });
  assert.equal(solo.paso(MIN).salidas.Q1, false, '7:59');
  assert.equal(solo.paso(MIN).salidas.Q1, true, '8:00');
  const est = solo.paso(10 * HORA);
  assert.equal(est.salidas.Q1, false, '18:00');
  assert.deepEqual(est.reloj, { dia: 1, minutos: 18 * 60 });
  assert.deepEqual(solo.paso(6 * 24 * HORA).reloj, { dia: 0, minutos: 18 * 60 }, 'seis días después es domingo');
  assert.equal(solo.paso(14 * HORA).salidas.Q1, true, 'lunes 8:00 de la semana siguiente');

  // de noche: prende a las 22 y apaga a las 6 del próximo día elegido
  const noche = crearMotor(unBloque('temporizador-semanal', [], { dias: [1, 2, 3, 4, 5], enciende: 22 * 60, apaga: 6 * 60 }));
  const qn = (dia, hora) => noche.paso(1000, {}, { dia, minutos: hora * 60 }).salidas.Q1;
  assert.equal(qn(1, 21), false);
  assert.equal(qn(1, 23), true);
  assert.equal(qn(2, 5), true);
  assert.equal(qn(2, 6), false);
  assert.equal(qn(6, 3), true, 'el viernes a la noche quedó prendido: el próximo apagado es el lunes');
  assert.equal(qn(1, 6), false);

  // casos límite: sin días, sin hora de encendido y con las dos horas iguales
  const fijo = (parametros) => crearMotor(unBloque('temporizador-semanal', [], parametros)).paso(1000, {}, { dia: 2, minutos: 600 }).salidas.Q1;
  assert.equal(fijo({ dias: [] }), false);
  assert.equal(fijo({ enciende: null }), false);
  assert.equal(fijo({ enciende: 600, apaga: 600 }), false);
  assert.equal(fijo({ dias: [0, 1, 2, 3, 4, 5, 6], enciende: 0, apaga: null }), true, 'sin hora de apagado queda prendido');
});

// ---------------------------------------------------------------------------
// Ciclo del equipo: realimentaciones por marca y por salida
// ---------------------------------------------------------------------------
test('una marca trae el valor del ciclo anterior', () => {
  // M1 copia a I1. "I1 y no M1" da un pulso de un solo ciclo cuando se prende I1.
  const p = nuevoPrograma('flanco');
  const y = agregarBloque(p, 'AND', { entradas: ['I1', negada('M1')] });
  conectar(p, 'M1', 0, 'I1');
  conectar(p, 'Q1', 0, y.id);
  conectar(p, 'Q2', 0, 'M1');
  assert.deepEqual(errores(p), []);
  const m = crearMotor(p);
  let est = m.paso(100, { I1: true });
  assert.equal(est.salidas.Q1, true, 'primer ciclo: M1 todavía vale 0');
  assert.equal(est.marcas.M1, true, 'la marca se actualiza al final del ciclo');
  assert.equal(est.salidas.Q2, false, 'Q2 lee la marca del ciclo anterior');
  est = m.paso(100);
  assert.equal(est.salidas.Q1, false, 'segundo ciclo: el pulso terminó');
  assert.equal(est.salidas.Q2, true, 'un ciclo después llega a Q2');
  assert.equal(m.paso(100).salidas.Q1, false);
  m.paso(100, { I1: false });
  m.paso(100);
  assert.equal(m.paso(100, { I1: true }).salidas.Q1, true, 'otro flanco, otro pulso');
});

test('un lazo por marca se resuelve con un ciclo de atraso, y por salida también', () => {
  // M1 = NOT M1: cambia en cada ciclo
  const p = nuevoPrograma('oscila');
  const no = agregarBloque(p, 'NOT', { entradas: ['M1'] });
  conectar(p, 'M1', 0, no.id);
  conectar(p, 'Q1', 0, no.id);
  assert.deepEqual(errores(p), [], 'pasa por una marca: no es un lazo');
  const m = crearMotor(p);
  assert.deepEqual([1, 2, 3, 4, 5, 6].map(() => m.paso(100).marcas.M1), [true, false, true, false, true, false]);

  // marcha y parada con retención por la propia salida: Q1 = (I1 o Q1) y no I2
  const r = nuevoPrograma('retención');
  const o = agregarBloque(r, 'OR', { entradas: ['I1', 'Q1'] });
  const y = agregarBloque(r, 'AND', { entradas: [o.id, negada('I2')] });
  conectar(r, 'Q1', 0, y.id);
  assert.deepEqual(errores(r), []);
  const k = crearMotor(r);
  assert.equal(k.paso(100, { I1: true }).salidas.Q1, true);
  assert.equal(k.paso(100, { I1: false }).salidas.Q1, true, 'se sostiene sola');
  assert.equal(avanzar(k, 5 * SEG).salidas.Q1, true);
  assert.equal(k.paso(100, { I2: true }).salidas.Q1, false);
  assert.equal(k.paso(100, { I2: false }).salidas.Q1, false);
});

test('M8 se prende sola durante el primer ciclo', () => {
  const p = nuevoPrograma('arranque');
  const rs = agregarBloque(p, 'rele-autoenclavador', { entradas: ['M8', 'I1'] });
  conectar(p, 'Q1', 0, rs.id);
  const m = crearMotor(p);
  assert.equal(m.estado().marcas.M8, true);
  let est = m.paso(100);
  assert.equal(est.salidas.Q1, true, 'el relé se enclavó en el primer ciclo');
  assert.equal(est.marcas.M8, false);
  assert.equal(m.paso(100).salidas.Q1, true);
  assert.equal(m.paso(100, { I1: true }).salidas.Q1, false);
  assert.equal(m.paso(100, { I1: false }).salidas.Q1, false, 'M8 no vuelve a prender');
  est = m.reiniciar();
  assert.equal(est.marcas.M8, true, 'al reiniciar vuelve a ser el primer ciclo');
  assert.equal(m.paso(100).salidas.Q1, true);
  assert.equal(crearMotor(p, { marcaDeArranque: false }).paso(100).salidas.Q1, false);
  assert.ok(codigos(p, 'aviso').includes('marca-especial'));
});

test('el simulador da siempre lo mismo y no comparte estados', () => {
  const p = programaEnfriador();
  // entradas y pasos "al voleo" pero fijos: un generador de números sin azar
  let semilla = 12345;
  const azar = () => { semilla = (semilla * 1103515245 + 12345) % 2147483648; return semilla / 2147483648; };
  const guion = Array.from({ length: 600 }, () => ({ dt: Math.round(azar() * 20000), ent: { I1: azar() > 0.2, I2: azar() > 0.3, I3: azar() > 0.95, I4: azar() > 0.3 } }));
  const correr = (m) => guion.map((g) => m.paso(g.dt, g.ent));
  const a = crearMotor(p);
  const primera = correr(a);
  const segunda = correr(crearMotor(p));
  assert.deepEqual(primera, segunda, 'dos motores, mismo guion, mismos estados');
  const inicio = a.reiniciar();
  assert.deepEqual(inicio, crearMotor(p).estado());
  assert.deepEqual(correr(a), primera, 'después de reiniciar repite lo mismo');
  assert.notEqual(primera[10], primera[11]);
  assert.equal(primera[10].ciclo, 11);
  assert.ok(primera.some((e) => e.salidas.Q1) && primera.some((e) => e.salidas.Q4), 'el guion mueve las salidas');

  // forma del estado
  const est = crearMotor(p).paso(250, { I1: true });
  assert.deepEqual(Object.keys(est).sort(), ['bloques', 'ciclo', 'entradas', 'marcas', 'reloj', 'salidas', 'tiempo']);
  assert.deepEqual(Object.keys(est.salidas), ['Q1', 'Q2', 'Q3', 'Q4']);
  assert.deepEqual(Object.keys(est.entradas), ['I1', 'I2', 'I3', 'I4', 'I5', 'I6', 'I7', 'I8']);
  assert.deepEqual(Object.keys(est.bloques), p.bloques.map((b) => b.id));
  Object.values(est.bloques).forEach((b) => {
    assert.equal(typeof b.salida, 'boolean');
    assert.ok(b.restante === null || typeof b.restante === 'number');
    assert.ok(b.cuenta === null || typeof b.cuenta === 'number');
  });
  assert.equal(est.tiempo, 250);
  assert.equal(est.entradas.I1, true);

  // las entradas que no se nombran quedan como estaban; un dt que no vale cuenta como cero
  const m = crearMotor(p);
  m.paso(100, { I1: true, I2: true, I4: true });
  assert.equal(m.paso(100).entradas.I1, true);
  assert.equal(m.paso(100, { I1: false }).entradas.I2, true);
  assert.equal(m.paso(-50).tiempo, 300);
  assert.equal(m.paso(NaN).tiempo, 300);
  assert.equal(m.paso('100').tiempo, 300);
  // claves raras en las entradas no rompen ni cambian nada
  assert.equal(m.paso(100, JSON.parse('{"__proto__": true, "constructor": true, "I9": true, "I2": "sí"}')).entradas.I2, false);

  // el motor trabaja con una copia: cambiar el programa después no lo afecta
  const copia = programaEnfriador();
  const fijo = crearMotor(copia);
  copia.bloques.length = 0;
  copia.salidas.Q2 = null;
  assert.equal(fijo.paso(100, { I1: true, I2: true, I4: true }).salidas.Q2, true);
});

// ---------------------------------------------------------------------------
// Armar un programa
// ---------------------------------------------------------------------------
test('agregar, conectar y quitar bloques', () => {
  const p = nuevoPrograma('armado');
  assert.deepEqual(p.salidas, { Q1: null, Q2: null, Q3: null, Q4: null });
  assert.equal(p.version, 1);
  assert.equal(p.modelo, '230RCE');
  assert.equal(p.ejemplo, false);
  const a = agregarBloque(p, 'AND', { entradas: ['I1', negada('I2')], x: 10, y: 20, nota: 'permiso' });
  const t = agregarBloque(p, 'retardo-desconexion', { entradas: { Trg: a.id }, parametros: { T: 12 } });
  const o = agregarBloque(p, 'OR');
  assert.deepEqual([a.id, t.id, o.id], ['B001', 'B002', 'B003']);
  assert.deepEqual(a, { id: 'B001', tipo: 'AND', entradas: ['I1', { de: 'I2', negada: true }, null, null], parametros: {}, x: 10, y: 20, nota: 'permiso' });
  assert.deepEqual(t.entradas, ['B001', null]);
  assert.deepEqual(t.parametros, { T: 12 });
  assert.deepEqual(agregarBloque(nuevoPrograma(), 'retardo-conexion').parametros, { T: 5 }, 'valor por defecto');

  // conectar por lugar, por nombre, a salidas y a marcas; null desconecta
  conectar(p, 'B003', 0, t.id);
  conectar(p, 'B003', 3, negada('M2'));
  conectar(p, 'B002', 'R', 'I3');
  conectar(p, 'Q1', 0, o.id);
  conectar(p, 'M2', 0, { de: 'B001', negada: true });
  assert.deepEqual(o.entradas, ['B002', null, null, { de: 'M2', negada: true }]);
  assert.deepEqual(t.entradas, ['B001', 'I3']);
  assert.deepEqual(p.salidas, { Q1: 'B003', Q2: null, Q3: null, Q4: null, M2: { de: 'B001', negada: true } });
  conectar(p, 'B002', 'R', null);
  assert.deepEqual(t.entradas, ['B001', null]);
  assert.deepEqual(usosDelPrograma(p).get('B001'), [{ destino: 'B002', entrada: 'Trg', indice: 0, negada: false }, { destino: 'M2', entrada: null, indice: 0, negada: true }]);

  // lo que no vale se rechaza sin tocar el programa
  const antes = JSON.stringify(p);
  assert.throws(() => agregarBloque(p, 'constructor'), /desconocido/);
  assert.throws(() => agregarBloque(p, 'AND', { entradas: ['I1', 'I2', 'I3', 'I4', 'I5'] }), /4 entradas/);
  assert.throws(() => agregarBloque(p, 'AND', { entradas: ['toString'] }), /no vale/);
  assert.throws(() => agregarBloque(p, 'retardo-conexion', { entradas: { R: 'I1' } }), /no tiene una entrada/);
  assert.throws(() => conectar(p, 'B009', 0, 'I1'), /no existe/);
  assert.throws(() => conectar(p, 'constructor', 0, 'I1'), /no existe/);
  assert.throws(() => conectar(p, 'B001', 4, 'I1'), /no tiene la entrada/);
  assert.throws(() => conectar(p, 'B002', 'Inv', 'I1'), /no tiene la entrada/);
  assert.throws(() => conectar(p, 'Q1', 0, 'I9'), /no vale/);
  assert.throws(() => conectar(p, 'B001', 0, { de: { de: 'I1' } }), /no vale/);
  assert.equal(JSON.stringify(p), antes);

  // quitar un bloque limpia todo lo que colgaba de su salida
  assert.equal(quitarBloque(p, 'B001'), true);
  assert.deepEqual(p.bloques.map((b) => b.id), ['B002', 'B003']);
  assert.deepEqual(t.entradas, [null, null]);
  assert.equal(Object.prototype.hasOwnProperty.call(p.salidas, 'M2'), false, 'la marca que quedó sin señal se borra');
  assert.equal(quitarBloque(p, 'B001'), false);
  assert.equal(quitarBloque(p, 'B003'), true);
  assert.equal(p.salidas.Q1, null);
  assert.deepEqual(codigos(p, 'error'), ['sin-conectar']);
  // el número libre más bajo se vuelve a usar
  assert.equal(agregarBloque(p, 'OR').id, 'B001');
  assert.equal(agregarBloque(p, 'OR').id, 'B003');

  // el programa se puede guardar como texto y vuelve igual
  const q = programaEnfriador();
  assert.deepEqual(JSON.parse(JSON.stringify(q)), q);
});

test('el programa entra en la copia segura con que la app comparte un tablero', () => {
  // store.js copia el programa con estos topes antes de que lo revise sanearPrograma:
  // textos de hasta 200 letras, nombres de campo simples, listas de hasta 2000 y no más de 8 niveles.
  const copiaComoStore = (v, nivel = 0) => {
    if (v === null || typeof v === 'boolean') return v;
    if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
    if (typeof v === 'string') return v.replace(/[\u0000-\u001f]/g, ' ').slice(0, 200);
    if (nivel > 8 || typeof v !== 'object') return null;
    if (Array.isArray(v)) return v.slice(0, 2000).map((x) => copiaComoStore(x, nivel + 1));
    const o = {};
    Object.keys(v).slice(0, 500).forEach((k) => { if (/^[\w.\- ]{1,40}$/.test(k) && !(k in Object.prototype)) o[k] = copiaComoStore(v[k], nivel + 1); });
    return o;
  };
  const ejemplo = programaEnfriador();
  assert.deepEqual(sanearPrograma(copiaComoStore({ logo: ejemplo }).logo), ejemplo, 'el ejemplo pasa sin recortes');
  ejemplo.supuestos.forEach((s) => assert.ok(s.length <= 200, s));
  // el programa más grande posible: 400 bloques con todo conectado, todas las marcas y todos los nombres
  const grande = nuevoPrograma('x'.repeat(80));
  for (let i = 1; i <= 400; i += 1) {
    const tipo = BLOQUES[i % BLOQUES.length].id;
    const ref = i === 1 ? 'I1' : `B${String(i - 1).padStart(3, '0')}`;
    agregarBloque(grande, tipo, { entradas: bloqueDe(tipo).entradas.map(() => negada(ref)), nota: 'n'.repeat(120), x: i, y: -i });
  }
  for (let n = 1; n <= 64; n += 1) { conectar(grande, `M${n}`, 0, negada('B400')); grande.nombres[`M${n}`] = 'm'.repeat(40); }
  ['Q1', 'Q2', 'Q3', 'Q4'].forEach((s) => conectar(grande, s, 0, negada('M64')));
  grande.supuestos = new Array(30).fill('s'.repeat(200));
  assert.deepEqual(sanearPrograma(copiaComoStore(grande)), grande);
  assert.deepEqual(sanearPrograma(JSON.parse(JSON.stringify(grande))), grande);
});

test('renumerar deja los bloques de corrido sin cambiar la lógica', () => {
  const p = programaEnfriador();
  quitarBloque(p, 'B010');
  quitarBloque(p, 'B011');
  quitarBloque(p, 'B012');
  conectar(p, 'Q4', 0, 'I3');
  quitarBloque(p, 'B001');
  const y = agregarBloque(p, 'AND', { entradas: ['I1', negada('I3')] }); // toma el B001 libre
  conectar(p, 'B002', 0, y.id);
  quitarBloque(p, 'B006');
  const purga = agregarBloque(p, 'AND', { entradas: ['I1', negada('B005')] });
  conectar(p, 'B009', 0, purga.id);
  assert.deepEqual(errores(p), []);
  const guion = [{ t: 0, entradas: { I1: true, I2: true, I4: true } }, { t: 600000, entradas: { I1: false } }];
  const antes = cambios(p, guion, 900000, 1000);
  // se saca uno del medio para que queden números salteados
  const q = JSON.parse(JSON.stringify(p));
  quitarBloque(q, 'B004');
  conectar(q, 'Q1', 0, 'B003');
  assert.deepEqual(q.bloques.map((b) => b.id).sort(), ['B001', 'B002', 'B003', 'B005', 'B006', 'B007', 'B008', 'B009']);
  assert.match(listadoDelPrograma(q).avisos.join(' '), /no van de corrido/);
  assert.equal(renumerarBloques(q), 5);
  assert.deepEqual(q.bloques.map((b) => b.id), ['B001', 'B002', 'B003', 'B004', 'B005', 'B006', 'B007', 'B008']);
  assert.deepEqual(errores(q), []);
  assert.equal(q.salidas.Q3, 'B008');
  assert.doesNotMatch(listadoDelPrograma(q).avisos.join(' '), /no van de corrido/);
  assert.equal(renumerarBloques(q), 0);
  // sin el bloque que cortaba por falla, sin falla en el guion: mismas salidas que antes
  assert.deepEqual(cambios(q, guion, 900000, 1000), antes);
});

// ---------------------------------------------------------------------------
// Revisión
// ---------------------------------------------------------------------------
test('validar: un programa sano no tiene errores y cada resultado dice a qué se refiere', () => {
  const p = unBloque('AND', ['I1', 'I2']);
  assert.deepEqual(errores(p), []);
  const res = validarPrograma(p);
  res.forEach((x) => {
    assert.ok(x.nivel === 'error' || x.nivel === 'aviso');
    assert.ok(typeof x.texto === 'string' && x.texto.length > 10);
    assert.ok(typeof x.codigo === 'string');
    assert.ok(x.bloque === null || typeof x.bloque === 'string');
  });
  // las salidas sin usar son un aviso, una por cada una
  assert.deepEqual(res.filter((x) => x.codigo === 'salida-sin-usar').map((x) => [x.nivel, x.bloque]), [['aviso', 'Q2'], ['aviso', 'Q3'], ['aviso', 'Q4']]);
  assert.match(res.find((x) => x.bloque === 'Q2').texto, /Q2 no está conectada/);
  // un bloque cuya salida no va a ningún lado, también
  const b = agregarBloque(p, 'OR', { entradas: ['I3'] });
  const sobra = validarPrograma(p).find((x) => x.codigo === 'bloque-sin-usar');
  assert.deepEqual([sobra.nivel, sobra.bloque], ['aviso', b.id]);
  assert.deepEqual(errores(p), []);
  assert.deepEqual(codigos(null, 'error'), ['formato']);
  assert.deepEqual(codigos({ bloques: 'no' }, 'error'), ['formato']);
});

test('validar: conexiones a algo que no existe', () => {
  const p = unBloque('AND', ['I1', 'B007']);
  let e = errores(p);
  assert.deepEqual(e.map((x) => [x.codigo, x.bloque]), [['referencia', 'B001']]);
  assert.match(e[0].texto, /B007, que no existe/);
  assert.throws(() => crearMotor(p), /No se puede simular/);
  // en una salida y en una marca
  const q = unBloque('AND', ['I1']);
  q.salidas.Q2 = 'B050';
  q.salidas.M3 = { de: 'B051', negada: true };
  e = errores(q);
  assert.deepEqual(e.map((x) => [x.codigo, x.bloque]), [['referencia', 'Q2'], ['referencia', 'M3']]);
  // una conexión escrita a mano que no se entiende
  const r = unBloque('AND', ['I1']);
  r.bloques[0].entradas[1] = 'X1';
  assert.deepEqual(errores(r).map((x) => x.codigo), ['referencia']);
  r.bloques[0].entradas[1] = 'constructor';
  assert.deepEqual(errores(r).map((x) => x.codigo), ['referencia']);
  // una salida que no existe en el equipo
  const s = unBloque('AND', ['I1']);
  s.salidas.Q5 = 'B001';
  assert.deepEqual(errores(s).map((x) => x.codigo), ['salida']);
  assert.throws(() => crearMotor(s), /No se puede simular/);
  // más conexiones que entradas
  const t = unBloque('NOT', ['I1']);
  t.bloques[0].entradas.push('I2');
  assert.deepEqual(errores(t).map((x) => x.codigo), ['referencia']);
});

test('validar: entradas obligatorias sin conectar', () => {
  const sinTrg = unBloque('retardo-conexion', []);
  let e = errores(sinTrg);
  assert.deepEqual(e.map((x) => [x.codigo, x.bloque]), [['sin-conectar', 'B001']]);
  assert.match(e[0].texto, /Falta conectar la entrada Trg de B001 \(Retardo a la conexión\)/);
  // un bloque básico o un relé de impulsos sin ninguna entrada
  assert.deepEqual(codigos(unBloque('AND', []), 'error'), ['sin-conectar']);
  assert.deepEqual(codigos(unBloque('XOR', [null, null]), 'error'), ['sin-conectar']);
  assert.deepEqual(codigos(unBloque('NOT', []), 'error'), ['sin-conectar']);
  assert.deepEqual(codigos(unBloque('rele-impulsos', []), 'error'), ['sin-conectar']);
  assert.deepEqual(codigos(unBloque('contador', ['I1']), 'error'), ['sin-conectar'], 'el contador necesita Cnt');
  assert.deepEqual(codigos(unBloque('retardo-conexion-memoria', ['I1']), 'error'), ['sin-conectar'], 'sin R no se apagaría nunca');
  // las que no son obligatorias pueden quedar libres
  assert.deepEqual(codigos(unBloque('retardo-desconexion', ['I1']), 'error'), []);
  assert.deepEqual(codigos(unBloque('generador-impulsos', ['I1']), 'error'), []);
  assert.deepEqual(codigos(unBloque('rele-autoenclavador', ['I1']), 'error'), []);
  assert.deepEqual(codigos(unBloque('rele-impulsos', [null, 'I1', 'I2']), 'error'), []);
  assert.deepEqual(codigos(unBloque('contador', [null, 'I1']), 'error'), []);
  assert.deepEqual(codigos(unBloque('temporizador-semanal', []), 'error'), []);
  assert.deepEqual(codigos(unBloque('OR', [null, null, 'I1']), 'error'), []);
  // aunque le falte una entrada obligatoria, se puede simular: la entrada vale como en el equipo sin conectar
  assert.equal(crearMotor(sinTrg).paso(10 * SEG).salidas.Q1, false);
});

test('validar: lazos sin marca ni salida de por medio', () => {
  const p = nuevoPrograma('lazo');
  const a = agregarBloque(p, 'AND', { entradas: ['I1', 'B002'] });
  const b = agregarBloque(p, 'OR', { entradas: [a.id, 'I2'] });
  const c = agregarBloque(p, 'NOT', { entradas: [b.id] }); // cuelga del lazo, pero no es parte
  conectar(p, 'Q1', 0, c.id);
  let e = errores(p);
  assert.deepEqual(e.map((x) => [x.codigo, x.bloque]), [['lazo', 'B001']]);
  assert.match(e[0].texto, /B001 → B002 → B001/);
  assert.match(e[0].texto, /marca \(M\) o por una salida \(Q\)/);
  assert.deepEqual(ordenDeEvaluacion(p), { orden: [], lazos: [['B001', 'B002']] });
  assert.throws(() => crearMotor(p), /Lazo cerrado/);
  // un bloque conectado a sí mismo
  const solo = unBloque('OR', ['I1', 'B001']);
  e = errores(solo);
  assert.deepEqual(e.map((x) => x.codigo), ['lazo']);
  assert.match(e[0].texto, /B001 → B001/);
  // dos lazos separados y una vuelta de tres
  const dos = nuevoPrograma('dos lazos');
  agregarBloque(dos, 'OR', { entradas: ['I1', 'B002'] });
  agregarBloque(dos, 'OR', { entradas: ['B001'] });
  agregarBloque(dos, 'AND', { entradas: ['B005', 'B002'] });
  agregarBloque(dos, 'AND', { entradas: ['B003'] });
  agregarBloque(dos, 'AND', { entradas: ['B004'] });
  conectar(dos, 'Q1', 0, 'B005');
  assert.deepEqual(ordenDeEvaluacion(dos).lazos, [['B001', 'B002'], ['B003', 'B004', 'B005']]);
  assert.equal(errores(dos).filter((x) => x.codigo === 'lazo').length, 2);
  // el mismo lazo pasando por una marca o por una salida vale
  conectar(p, 'B001', 1, 'M1');
  conectar(p, 'M1', 0, b.id);
  assert.deepEqual(errores(p), []);
  assert.deepEqual(ordenDeEvaluacion(p), { orden: ['B001', 'B002', 'B003'], lazos: [] });
  conectar(p, 'M1', 0, null);
  conectar(p, 'B001', 1, 'Q2');
  conectar(p, 'Q2', 0, b.id);
  assert.deepEqual(errores(p), []);
  // el orden respeta las dependencias aunque los números estén al revés
  const alReves = nuevoPrograma('al revés');
  agregarBloque(alReves, 'OR', { entradas: ['B002'] });
  agregarBloque(alReves, 'OR', { entradas: ['B003'] });
  agregarBloque(alReves, 'OR', { entradas: ['I1'] });
  conectar(alReves, 'Q1', 0, 'B001');
  assert.deepEqual(ordenDeEvaluacion(alReves).orden, ['B003', 'B002', 'B001']);
  assert.equal(crearMotor(alReves).paso(100, { I1: true }).salidas.Q1, true, 'llega a la salida en el mismo ciclo');
});

test('validar: más de 400 bloques', () => {
  const p = nuevoPrograma('grande');
  for (let i = 0; i < 400; i += 1) agregarBloque(p, 'OR', { entradas: [i === 0 ? 'I1' : `B${String(i).padStart(3, '0')}`] });
  conectar(p, 'Q1', 0, 'B400');
  assert.deepEqual(errores(p), []);
  assert.equal(crearMotor(p).paso(100, { I1: true }).salidas.Q1, true, 'una cadena de 400 bloques se resuelve en un ciclo');
  assert.throws(() => agregarBloque(p, 'OR'), /hasta 400 bloques/);
  p.bloques.push({ id: 'B401', tipo: 'OR', entradas: ['B400', null, null, null], parametros: {}, x: 0, y: 0, nota: '' });
  p.salidas.Q1 = 'B401';
  const e = errores(p);
  assert.deepEqual(e.map((x) => x.codigo), ['demasiados']);
  assert.match(e[0].texto, /401 bloques y el LOGO! admite hasta 400/);
});

test('validar: tipo desconocido, números repetidos y valores que no valen', () => {
  const p = unBloque('AND', ['I1']);
  p.bloques.push({ id: 'B002', tipo: 'toString', entradas: [], parametros: {} });
  assert.deepEqual(errores(p).map((x) => [x.codigo, x.bloque]), [['tipo', 'B002']]);
  assert.throws(() => crearMotor(p), /No se puede simular/);
  const q = unBloque('AND', ['I1']);
  q.bloques.push({ id: 'B001', tipo: 'OR', entradas: ['I2'], parametros: {} });
  q.bloques.push({ id: 'constructor', tipo: 'OR', entradas: ['I2'], parametros: {} });
  assert.deepEqual(errores(q).map((x) => x.codigo).sort(), ['id', 'id-repetido']);
  assert.throws(() => crearMotor(q), /No se puede simular/);
  // valores
  const t = unBloque('retardo-conexion', ['I1'], { T: 5 });
  for (const malo of [-1, NaN, Infinity, '5', null, 400000]) {
    t.bloques[0].parametros.T = malo;
    assert.deepEqual(errores(t).map((x) => x.codigo), ['parametro'], String(malo));
  }
  t.bloques[0].parametros.T = 5;
  assert.deepEqual(errores(t), []);
  // un tiempo que el equipo no puede guardar exacto es un aviso
  t.bloques[0].parametros.T = 100.5;
  let aviso = validarPrograma(t).find((x) => x.codigo === 'parametro');
  assert.equal(aviso.nivel, 'aviso');
  assert.match(aviso.texto, /01:41 en minutos|01:40 en minutos/);
  // contador con Off = 0: aviso
  const c = unBloque('contador', [null, 'I1'], { On: 5, Off: 0 });
  aviso = validarPrograma(c).find((x) => x.codigo === 'parametro');
  assert.equal(aviso.nivel, 'aviso');
  assert.deepEqual(errores(c), []);
  // temporizador semanal que apaga antes de prender: aviso
  const s = unBloque('temporizador-semanal', [], { enciende: 22 * 60, apaga: 6 * 60 });
  assert.match(validarPrograma(s).find((x) => x.codigo === 'parametro').texto, /06:00/);
});

test('validar: marcas que se leen sin escribir, que se escriben sin leer y marcas especiales', () => {
  const p = unBloque('AND', ['I1', 'M5']);
  let avisos = validarPrograma(p).filter((x) => x.nivel === 'aviso');
  assert.ok(avisos.some((x) => x.codigo === 'sin-escribir' && x.bloque === 'M5'));
  conectar(p, 'M5', 0, 'I2');
  conectar(p, 'M6', 0, 'I2');
  avisos = validarPrograma(p).filter((x) => x.nivel === 'aviso');
  assert.ok(!avisos.some((x) => x.bloque === 'M5'));
  assert.ok(avisos.some((x) => x.codigo === 'marca-sin-usar' && x.bloque === 'M6'));
  conectar(p, 'M25', 0, 'I2');
  assert.ok(validarPrograma(p).some((x) => x.codigo === 'marca-especial' && x.bloque === 'M25'));
  // una salida usada como señal sin estar conectada
  const q = unBloque('AND', ['I1', 'Q3']);
  assert.ok(validarPrograma(q).some((x) => x.codigo === 'sin-escribir' && x.bloque === 'Q3'));
  assert.deepEqual(errores(q), []);
});

// ---------------------------------------------------------------------------
// Programas que llegan de afuera
// ---------------------------------------------------------------------------
test('sanear: un programa bueno pasa igual y uno a medio armar también', () => {
  const p = programaEnfriador();
  const limpio = sanearPrograma(JSON.parse(JSON.stringify(p)));
  assert.deepEqual(limpio, p);
  assert.notEqual(limpio.bloques, p.bloques);
  assert.deepEqual(sanearPrograma(limpio), limpio, 'pasarlo dos veces da lo mismo');
  // a medio armar: entradas libres y una conexión a un bloque que todavía no está
  const medio = sanearPrograma({ bloques: [{ id: 'B002', tipo: 'retardo-conexion' }, { id: 'B005', tipo: 'AND', entradas: ['B009'] }] });
  assert.deepEqual(medio.bloques[0], { id: 'B002', tipo: 'retardo-conexion', entradas: [null], parametros: { T: 5 }, x: 0, y: 0, nota: '' });
  assert.deepEqual(medio.bloques[1].entradas, ['B009', null, null, null]);
  assert.deepEqual(medio.salidas, { Q1: null, Q2: null, Q3: null, Q4: null });
  assert.equal(medio.nombre, 'Programa');
  assert.equal(medio.ejemplo, false);
  assert.ok(errores(medio).length > 0, 'la revisión marca lo que falta');
  // textos largos o con caracteres de control se recortan; lo desconocido se descarta
  const sucio = sanearPrograma({
    version: 1, modelo: '230RCE', nombre: `uno\u0000dos${'x'.repeat(200)}`, ejemplo: 'sí', aVerificar: true, otra: { cosa: 1 },
    supuestos: ['confirmar', 7, { a: 1 }, ''], nombres: { I1: 'Marcha', I9: 'no existe', constructor: 'x', Q1: 12, M64: 'última' },
    bloques: [{ id: 'B001', tipo: 'OR', entradas: ['I1', { de: 'M64', negada: true, extra: 1 }, { de: 'I2', negada: false }], x: 1e9, y: 'abajo', nota: 5, raro: true }],
    salidas: { Q1: 'B001', M3: null, M64: 'B001' },
  });
  assert.equal(sucio.nombre.length, 80);
  assert.ok(sucio.nombre.startsWith('uno dos'));
  assert.equal(sucio.ejemplo, false);
  assert.equal(sucio.aVerificar, true);
  assert.deepEqual(sucio.supuestos, ['confirmar', '7']);
  assert.deepEqual(sucio.nombres, { I1: 'Marcha', Q1: '12', M64: 'última' });
  assert.deepEqual(sucio.bloques, [{ id: 'B001', tipo: 'OR', entradas: ['I1', { de: 'M64', negada: true }, 'I2', null], parametros: {}, x: 100000, y: 0, nota: '5' }]);
  assert.deepEqual(sucio.salidas, { Q1: 'B001', Q2: null, Q3: null, Q4: null, M64: 'B001' });
  assert.deepEqual(Object.keys(sucio).sort(), ['aVerificar', 'bloques', 'ejemplo', 'modelo', 'nombre', 'nombres', 'salidas', 'supuestos', 'version']);
});

test('sanear: rechaza lo que no es un programa', () => {
  for (const basura of [null, undefined, 5, 'hola', true, [], {}, { bloques: 'x' }, { bloques: {} }, { bloques: [1] }, { bloques: [null] }, { bloques: [[]] },
    { bloques: [], salidas: [] }, { bloques: [], salidas: 'Q1' }, { bloques: [], version: 2 }, { bloques: [], modelo: '12/24RCE' },
    Object.create({ bloques: [] }), { bloques: new Array(3) }, { bloques: new Array(1000).fill({ id: 'B001', tipo: 'OR' }) }]) {
    assert.throws(() => sanearPrograma(basura), Error);
  }
  const con = (bloque, salidas) => () => sanearPrograma({ bloques: [bloque], salidas });
  // números de bloque
  for (const id of ['constructor', '__proto__', 'toString', 'hasOwnProperty', 'B000', 'B1', 'b001', 'B0001', 1, null, undefined, {}]) assert.throws(con({ id, tipo: 'OR' }), /número que no vale/);
  assert.throws(() => sanearPrograma({ bloques: [{ id: 'B001', tipo: 'OR' }, { id: 'B001', tipo: 'AND' }] }), /dos bloques/);
  // tipos
  for (const tipo of ['constructor', '__proto__', 'toString', 'valueOf', 'and', '', null, undefined, 3, {}]) assert.throws(con({ id: 'B001', tipo }), /no conoce/);
  // conexiones
  for (const ref of ['constructor', 'toString', '__proto__', 'I9', 'Q5', 'M65', 'B000', 'x', 7, true, [], ['I1'], {}, { de: 'toString' }, { de: { de: 'I1' } }, { negada: true }]) {
    assert.throws(con({ id: 'B001', tipo: 'OR', entradas: [ref] }), /no vale/, JSON.stringify(ref));
    assert.throws(con({ id: 'B001', tipo: 'OR' }, { Q1: ref }), /no vale/, JSON.stringify(ref));
  }
  assert.throws(con({ id: 'B001', tipo: 'OR', entradas: 'I1' }), /no se entiende/);
  assert.throws(con({ id: 'B001', tipo: 'NOT', entradas: ['I1', 'I2'] }), /más conexiones que entradas/);
  // salidas y marcas
  for (const s of ['constructor', 'toString', 'Q5', 'Q0', 'M65', 'I1', 'B001']) assert.throws(con({ id: 'B001', tipo: 'OR' }, { [s]: 'B001' }), /no existe en el LOGO!/);
  assert.throws(() => sanearPrograma(JSON.parse('{"bloques": [], "salidas": {"__proto__": "I1"}}')), /no existe en el LOGO!/);
  // valores
  for (const T of [-1, '5', null, 1e9, {}]) assert.throws(con({ id: 'B001', tipo: 'retardo-conexion', entradas: ['I1'], parametros: { T } }), /valor que no vale/);
  assert.throws(con({ id: 'B001', tipo: 'retardo-conexion', parametros: 'T=5' }), /no se entiende/);
  assert.throws(con({ id: 'B001', tipo: 'rele-impulsos', parametros: { prioridad: 'constructor' } }), /valor que no vale/);
  assert.throws(con({ id: 'B001', tipo: 'temporizador-semanal', parametros: { dias: [1, 9] } }), /valor que no vale/);
  // un "__proto__" metido en los parámetros o en el programa no contamina nada
  const p = sanearPrograma(JSON.parse('{"__proto__": {"contaminado": 1}, "bloques": [{"id": "B001", "tipo": "retardo-conexion", "entradas": ["I1"], "parametros": {"__proto__": {"T": 99}, "T": 7}}], "nombres": {"__proto__": {"I1": "x"}}}'));
  assert.equal(p.bloques[0].parametros.T, 7);
  assert.deepEqual(p.nombres, {});
  assert.equal({}.contaminado, undefined);
  assert.equal(Object.getPrototypeOf(p), Object.prototype);
  assert.equal(Object.getPrototypeOf(p.bloques[0].parametros), Object.prototype);
});

// ---------------------------------------------------------------------------
// Programa de ejemplo del enfriador
// ---------------------------------------------------------------------------
test('ejemplo del enfriador: es una propuesta marcada como tal y pasa la revisión sin errores', () => {
  const p = programaEnfriador();
  assert.equal(p.ejemplo, true);
  assert.equal(p.aVerificar, true);
  assert.ok(p.supuestos.length >= 5);
  assert.match(p.nombre, /ejemplo/);
  assert.deepEqual(p.nombres, {
    I1: 'Marcha', I2: 'Nivel de agua correcto', I3: 'Falla del soplador', I4: 'Pedido de frío',
    Q1: 'Contactor del soplador', Q2: 'Contactor de la bomba', Q3: 'Válvula de drenaje', Q4: 'Alarma',
  });
  const res = validarPrograma(p);
  assert.deepEqual(res.filter((x) => x.nivel === 'error'), []);
  assert.deepEqual(res.map((x) => x.codigo), ['a-verificar'], 'el único aviso es que hay que verificarlo');
  assert.match(res[0].texto, /PROPUESTA A VERIFICAR/);
  assert.ok(p.bloques.length <= MODELO.maxBloques);
  assert.ok(p.bloques.every((b) => b.nota), 'cada bloque dice para qué está');
  assert.deepEqual(TIEMPOS_ENFRIADOR, { mojadoPrevio: 30, secado: 300, entrePurgas: 14400, purga: 120, purgaAlParar: 180, faltaDeAgua: 180 });
  // cada llamada da un programa nuevo e igual
  assert.deepEqual(programaEnfriador(), p);
  assert.notEqual(programaEnfriador(), p);
  assert.match(programaEnfriador({ unidad: 3 }).nombre, /unidad 3/);
  assert.equal(programaEnfriador({ tiempos: { mojadoPrevio: 45 } }).bloques.find((b) => b.tipo === 'retardo-conexion-desconexion').parametros.TH, 45);
  assert.equal(EJEMPLOS[0].generar().ejemplo, true);
  // los bloques no quedan encimados en el diagrama
  assert.equal(new Set(p.bloques.map((b) => `${b.x},${b.y}`)).size, p.bloques.length);
});

test('ejemplo del enfriador: arranque de la bomba, espera del soplador y parada', () => {
  const p = programaEnfriador();
  const m = crearMotor(p);
  assert.deepEqual(m.estado().salidas, { Q1: false, Q2: false, Q3: false, Q4: false });
  // solo marcha: no arranca nada
  assert.deepEqual(m.paso(100, { I1: true }).salidas, { Q1: false, Q2: false, Q3: false, Q4: false });
  // marcha y pedido de frío pero sin agua: tampoco
  assert.equal(m.paso(100, { I4: true }).salidas.Q2, false);
  // con agua, la bomba arranca en el acto y el soplador espera el mojado previo
  let est = m.paso(100, { I2: true });
  assert.deepEqual(est.salidas, { Q1: false, Q2: true, Q3: false, Q4: false });
  est = avanzar(m, 29900);
  assert.equal(est.salidas.Q1, false, 'a los 29,9 s el soplador sigue parado');
  est = m.paso(100);
  assert.deepEqual(est.salidas, { Q1: true, Q2: true, Q3: false, Q4: false }, 'a los 30 s arranca el soplador');
  assert.deepEqual(avanzar(m, 10 * MIN, 1000).salidas, { Q1: true, Q2: true, Q3: false, Q4: false });
  // se va el pedido de frío: para la bomba y el soplador sigue 5 minutos secando
  est = m.paso(100, { I4: false });
  assert.deepEqual(est.salidas, { Q1: true, Q2: false, Q3: false, Q4: false });
  assert.equal(avanzar(m, 5 * MIN - 100).salidas.Q1, true);
  assert.equal(m.paso(100).salidas.Q1, false, 'a los 5 minutos para el soplador');
  // vuelve el pedido y, antes de que arranque el soplador, falta el agua: la bomba para en el acto
  m.paso(100, { I4: true });
  avanzar(m, 10 * SEG);
  est = m.paso(100, { I2: false });
  assert.equal(est.salidas.Q2, false);
  assert.equal(avanzar(m, 2 * MIN).salidas.Q1, false, 'la bomba trabajó menos que el mojado previo: el soplador no arranca');
});

test('ejemplo del enfriador: la secuencia es la misma con pasos cortos o largos', () => {
  const p = programaEnfriador();
  const guion = [
    { t: 0, entradas: { I1: true, I2: true, I4: true } },
    { t: 10 * MIN, entradas: { I4: false } },
    { t: 20 * MIN, entradas: { I1: false } },
  ];
  const esperado = [
    '0 Q2=1', // la bomba arranca con marcha, agua y pedido de frío
    '30000 Q1=1', // el soplador, 30 s después
    '600000 Q2=0', // sin pedido de frío para la bomba
    '900000 Q1=0', // el soplador seca 5 minutos más
    '1200000 Q3=1', // al sacar la marcha abre el drenaje
    '1380000 Q3=0', // y lo cierra a los 3 minutos
  ];
  assert.deepEqual(cambios(p, guion, 30 * MIN, 1000), esperado);
  assert.deepEqual(cambios(p, guion, 30 * MIN, 100), esperado);
  assert.deepEqual(cambios(p, guion, 30 * MIN, 5000), esperado);
  assert.deepEqual(cambios(p, guion, 30 * MIN, 30000), esperado);
});

test('ejemplo del enfriador: purgas de drenaje', () => {
  const p = programaEnfriador();
  // purga periódica: cada 4 horas de marcha, 2 minutos
  const guion = [{ t: 0, entradas: { I1: true, I2: true, I4: true } }];
  const purgas = cambios(p, guion, 9 * HORA, 30 * SEG).filter((c) => / Q3=/.test(c));
  assert.deepEqual(purgas, [`${4 * HORA} Q3=1`, `${4 * HORA + 2 * MIN} Q3=0`, `${8 * HORA + 2 * MIN} Q3=1`, `${8 * HORA + 4 * MIN} Q3=0`]);
  // al dar marcha no abre el drenaje, y al dar tensión con la llave apagada tampoco
  const m = crearMotor(p);
  assert.equal(avanzar(m, 10 * MIN, 1000).salidas.Q3, false, 'con la llave apagada no purga');
  assert.equal(m.paso(100, { I1: true }).salidas.Q3, false);
  assert.equal(avanzar(m, MIN, 1000).salidas.Q3, false);
  // al sacar la marcha purga 3 minutos; si se vuelve a dar marcha, cierra en el acto
  assert.equal(m.paso(100, { I1: false }).salidas.Q3, true);
  assert.equal(avanzar(m, MIN, 1000).salidas.Q3, true);
  assert.equal(m.paso(100, { I1: true }).salidas.Q3, false);
  m.paso(100, { I1: false });
  assert.equal(avanzar(m, 3 * MIN - 100).salidas.Q3, true);
  assert.equal(m.paso(100).salidas.Q3, false);
});

test('ejemplo del enfriador: alarma por falta de agua sostenida y por falla del soplador', () => {
  const p = programaEnfriador();
  const m = crearMotor(p);
  // en marcha, con pedido de frío y sin agua: la bomba no arranca y a los 3 minutos da alarma
  let est = m.paso(0, { I1: true, I4: true, I2: false });
  assert.deepEqual(est.salidas, { Q1: false, Q2: false, Q3: false, Q4: false });
  assert.equal(avanzar(m, 3 * MIN - 100).salidas.Q4, false);
  assert.equal(m.paso(100).salidas.Q4, true, 'alarma a los 3 minutos sin agua');
  // vuelve el agua: se apaga la alarma y arranca la bomba
  est = m.paso(100, { I2: true });
  assert.deepEqual(est.salidas, { Q1: false, Q2: true, Q3: false, Q4: false });
  // una falta de agua corta no da alarma, pero para la bomba
  avanzar(m, MIN, 1000);
  est = m.paso(100, { I2: false });
  assert.equal(est.salidas.Q2, false);
  assert.equal(avanzar(m, 2 * MIN, 1000).salidas.Q4, false);
  m.paso(100, { I2: true });
  m.paso(100, { I2: false });
  assert.equal(avanzar(m, 3 * MIN - 100).salidas.Q4, false, 'la espera volvió a empezar');
  assert.equal(m.paso(100).salidas.Q4, true);
  // con la llave apagada no hay alarma por falta de agua
  assert.equal(m.paso(100, { I1: false }).salidas.Q4, false);
  assert.equal(avanzar(m, 10 * MIN, 1000).salidas.Q4, false);

  // falla del soplador: alarma en el acto, y paran el soplador y la bomba
  const k = crearMotor(p);
  k.paso(0, { I1: true, I2: true, I4: true });
  avanzar(k, MIN, 1000);
  assert.deepEqual(k.estado().salidas, { Q1: true, Q2: true, Q3: false, Q4: false });
  assert.deepEqual(k.paso(100, { I3: true }).salidas, { Q1: false, Q2: false, Q3: false, Q4: true });
  assert.deepEqual(avanzar(k, MIN, 1000).salidas, { Q1: false, Q2: false, Q3: false, Q4: true });
  // se repone el guardamotor: se va la alarma y vuelve a arrancar
  est = k.paso(100, { I3: false });
  assert.equal(est.salidas.Q4, false);
  assert.equal(est.salidas.Q2, true);
  // la falla durante el secado también corta el soplador
  const s = crearMotor(p);
  s.paso(0, { I1: true, I2: true, I4: true });
  avanzar(s, MIN, 1000);
  assert.equal(s.paso(100, { I4: false }).salidas.Q1, true, 'secando');
  assert.equal(s.paso(100, { I3: true }).salidas.Q1, false);
});

// ---------------------------------------------------------------------------
// Listado para volver a cargarlo
// ---------------------------------------------------------------------------
test('listado del ejemplo: nombra todos los bloques, con sus conexiones y valores', () => {
  const p = programaEnfriador();
  const l = listadoDelPrograma(p);
  assert.deepEqual(l.bloques.map((b) => b.id), p.bloques.map((b) => b.id));
  assert.equal(l.cantidadDeBloques, 12);
  assert.equal(l.maximoDeBloques, 400);
  assert.equal(l.errores, 0);
  assert.equal(l.equipo, 'Siemens LOGO! 230RCE');
  l.bloques.forEach((b) => {
    assert.equal(b.nombre, bloqueDe(b.tipo).nombre);
    assert.ok(b.entradas.length > 0, `${b.id} tiene entradas`);
    assert.ok(b.salidaHacia.length > 0, `${b.id} va a algún lado`);
    assert.equal(typeof b.parametros, 'string');
  });
  const por = (id) => l.bloques.find((b) => b.id === id);
  assert.deepEqual(por('B001').entradas, ['I1', 'I3 (negada)']);
  assert.deepEqual(por('B002').salidaHacia, ['B003 (Trg)', 'Q2']);
  assert.deepEqual(por('B003'), {
    id: 'B003', tipo: 'retardo-conexion-desconexion', clase: 'especial', nombre: 'Retardo a la conexión/desconexión', nota: 'Mojado previo (TH) y secado (TL)',
    descripcion: bloqueDe('retardo-conexion-desconexion').descripcion,
    entradas: ['Trg: B002'], conexiones: [{ entrada: 'Trg', nombre: 'Disparo', ref: 'B002', negada: false, conectada: true }],
    parametros: 'TH = 30 s; TL = 5 min', comoCargar: ['TH: 30:00 en segundos', 'TL: 05:00 en minutos'], salidaHacia: ['B004'],
  });
  assert.equal(por('B005').parametros, 'TH = 4 h; TL = 2 min');
  assert.deepEqual(por('B005').comoCargar, ['TH: 04:00 en horas', 'TL: 02:00 en minutos']);
  assert.deepEqual(por('B005').entradas, ['En: I1', 'Inv: sin conectar']);
  assert.deepEqual(por('B005').salidaHacia, ['B006 (negada)']);
  assert.equal(por('B011').parametros, 'T = 3 min');
  assert.equal(por('B012').parametros, '');
  // entradas y salidas
  assert.deepEqual(l.entradas.map((e) => [e.id, e.nombre, e.usada]), [
    ['I1', 'Marcha', true], ['I2', 'Nivel de agua correcto', true], ['I3', 'Falla del soplador', true], ['I4', 'Pedido de frío', true],
    ['I5', '', false], ['I6', '', false], ['I7', '', false], ['I8', '', false],
  ]);
  assert.deepEqual(l.entradas[2].usadaEn, ['B001 (negada)', 'B004 (negada)', 'B012']);
  assert.deepEqual(l.salidas.map((s) => [s.id, s.nombre, s.vieneDe, s.conectada]), [
    ['Q1', 'Contactor del soplador', 'B004', true], ['Q2', 'Contactor de la bomba', 'B002', true],
    ['Q3', 'Válvula de drenaje', 'B009', true], ['Q4', 'Alarma', 'B012', true],
  ]);
  assert.deepEqual(l.marcas, []);
  // avisos y pasos
  assert.equal(l.avisos[0], AVISO_GRABAR);
  assert.match(l.avisos[0], /no puede grabar el programa en el LOGO!/);
  assert.match(l.avisos[0], /LOGO!Soft Comfort/);
  assert.match(l.avisos[1], /PROPUESTA A VERIFICAR/);
  assert.equal(l.aVerificar, true);
  assert.deepEqual(l.supuestos, p.supuestos);
  const pasos = l.pasos.join('\n');
  p.bloques.forEach((b) => assert.ok(pasos.includes(`${b.id} · `), `los pasos nombran ${b.id}`));
  ['Q1', 'Q2', 'Q3', 'Q4', 'I1', 'I2', 'I3', 'I4'].forEach((id) => assert.ok(pasos.includes(id), id));
  assert.match(l.pasos[0], /LOGO!Soft Comfort/);
  assert.match(pasos, /no puede grabar el programa en el equipo/);
  assert.match(pasos, /propuesta a verificar/);
  assert.match(pasos, /Trg ← B002/);
  assert.match(pasos, /I3 \(Falla del soplador\) negada/);
  assert.ok(l.pasos.every((t) => typeof t === 'string' && t.length > 20));
  // los bloques aparecen en los pasos en el orden en que hay que colocarlos
  const lugares = p.bloques.map((b) => pasos.indexOf(`${b.id} · `));
  assert.deepEqual(lugares, [...lugares].sort((a, b) => a - b));

  // como texto corrido
  const txt = textoDelPrograma(p);
  p.bloques.forEach((b) => assert.ok(txt.includes(`  ${b.id}  ${bloqueDe(b.tipo).nombre}`), b.id));
  assert.match(txt, /ATENCIÓN: Esta app no puede grabar/);
  assert.match(txt, /I1 {2}Marcha/);
  assert.match(txt, /I5 {2}\(sin nombre\) — libre/);
  assert.match(txt, /Q3 {2}Válvula de drenaje ← B009/);
  assert.match(txt, /A VERIFICAR ANTES DE USARLO/);
  // el listado no modifica el programa
  assert.deepEqual(p, programaEnfriador());
});

test('listado: marcas, salidas negadas, bloques por colocar y programas con errores', () => {
  const p = nuevoPrograma('con marcas');
  p.nombres = { M1: 'Recuerdo', I1: 'Pulsador' };
  const o = agregarBloque(p, 'OR', { entradas: ['I1', 'B002'] }); // B002 todavía no existe
  const y = agregarBloque(p, 'AND', { entradas: ['M1', 'hi'] });
  conectar(p, 'M1', 0, o.id);
  conectar(p, 'M8', 0, 'I2');
  conectar(p, 'Q1', 0, negada(y.id));
  let l = listadoDelPrograma(p);
  assert.deepEqual(l.marcas.map((m) => [m.id, m.nombre, m.vieneDe, m.usadaEn, !!m.especial]), [['M1', 'Recuerdo', 'B001', ['B002'], false], ['M8', '', 'I2', [], true]]);
  assert.deepEqual(l.bloques[1].entradas, ['M1', 'hi (siempre prendida)']);
  assert.deepEqual(l.bloques[1].salidaHacia, ['B001', 'Q1 (negada)']);
  const pasos = l.pasos.join('\n');
  assert.match(pasos, /B002 \(se une cuando esté colocado ese bloque\)/);
  assert.match(pasos, /M1 \(Recuerdo\) ← B001/);
  assert.match(pasos, /Q1 ← B002 negada \(poné un bloque NOT antes\)/);
  assert.match(pasos, /y las marcas/);
  assert.doesNotMatch(l.avisos.join(' '), /PROPUESTA A VERIFICAR/);
  assert.equal(l.aVerificar, false);
  assert.match(textoDelPrograma(p), /MARCAS\n {2}M1 {2}Recuerdo ← B001 — se usa en B002/);
  // con errores, el listado lo dice bien arriba
  conectar(p, 'B002', 1, 'B009');
  l = listadoDelPrograma(p);
  assert.equal(l.errores, 1);
  assert.match(l.avisos.join(' '), /1 error sin resolver/);
  // un programa vacío también se puede listar
  const vacio = listadoDelPrograma(nuevoPrograma());
  assert.deepEqual(vacio.bloques, []);
  assert.ok(vacio.pasos.length >= 3);
  assert.equal(vacio.salidas.every((s) => s.vieneDe === 'sin conectar'), true);
});

test('tiempos y días escritos para leer y para cargar en el equipo', () => {
  assert.equal(textoTiempo(5), '5 s');
  assert.equal(textoTiempo(0.5), '0,5 s');
  assert.equal(textoTiempo(59.99), '59,99 s');
  assert.equal(textoTiempo(60), '1 min');
  assert.equal(textoTiempo(90), '1 min 30 s');
  assert.equal(textoTiempo(75.5), '75,5 s');
  assert.equal(textoTiempo(3600), '1 h');
  assert.equal(textoTiempo(5430), '1 h 30 min 30 s');
  assert.equal(textoTiempo(0), '0 s');
  assert.deepEqual(tiempoEnLogo(5), { valor: '05:00', base: 's', nombreBase: 'segundos', exacto: true });
  assert.deepEqual(tiempoEnLogo(0.25), { valor: '00:25', base: 's', nombreBase: 'segundos', exacto: true });
  assert.deepEqual(tiempoEnLogo(99.99), { valor: '99:99', base: 's', nombreBase: 'segundos', exacto: true });
  assert.deepEqual(tiempoEnLogo(100), { valor: '01:40', base: 'm', nombreBase: 'minutos', exacto: true });
  assert.deepEqual(tiempoEnLogo(5999), { valor: '99:59', base: 'm', nombreBase: 'minutos', exacto: true });
  assert.deepEqual(tiempoEnLogo(6000), { valor: '01:40', base: 'h', nombreBase: 'horas', exacto: true });
  assert.deepEqual(tiempoEnLogo(14400), { valor: '04:00', base: 'h', nombreBase: 'horas', exacto: true });
  assert.deepEqual(tiempoEnLogo(359940), { valor: '99:59', base: 'h', nombreBase: 'horas', exacto: true });
  assert.equal(tiempoEnLogo(6030).exacto, false, '1 h 40 min 30 s no entra en horas:minutos');
  assert.equal(tiempoEnLogo(150.5).exacto, false, 'pasados los 100 s no hay centésimas');
  assert.equal(textoDias([1, 2, 3, 4, 5]), 'lunes a viernes');
  assert.equal(textoDias([0, 1, 2, 3, 4, 5, 6]), 'todos los días');
  assert.equal(textoDias([6, 0]), 'sábado y domingo');
  assert.equal(textoDias([1, 3, 5]), 'lunes, miércoles y viernes');
  assert.equal(textoDias([2]), 'martes');
  assert.equal(textoDias([]), 'ningún día');
  assert.equal(textoDias([5, 6, 0]), 'viernes a domingo');
});

// ---------------------------------------------------------------------------
// Casos adversos agregados en la revisión
// ---------------------------------------------------------------------------
test('revisión: una conexión con "negada" que no es sí o no se rechaza, no se pierde en silencio', () => {
  for (const n of ['si', 'true', 1, 0, null, {}, []]) {
    const ref = { de: 'I1', negada: n };
    assert.equal(leerRef(ref), null, `negada: ${JSON.stringify(n)}`);
    assert.throws(() => sanearPrograma({ bloques: [{ id: 'B001', tipo: 'AND', entradas: [ref] }] }), /negada/);
    assert.throws(() => sanearPrograma({ bloques: [], salidas: { Q1: ref } }), /negada/);
    const p = nuevoPrograma();
    agregarBloque(p, 'AND');
    assert.throws(() => conectar(p, 'B001', 0, ref), /negada/);
    p.bloques[0].entradas[0] = ref; // puesta a mano, sin pasar por conectar
    assert.ok(errores(p).some((x) => x.codigo === 'referencia'));
    assert.throws(() => crearMotor(p), /No se puede simular/);
  }
  assert.deepEqual(leerRef({ de: 'I1', negada: false }), { de: 'I1', negada: false, clase: 'I' });
  assert.deepEqual(leerRef({ de: 'I1' }), { de: 'I1', negada: false, clase: 'I' });
});

test('revisión: el listado de algo que no es un programa no rompe y deja el error a la vista', () => {
  for (const cosa of [null, undefined, 0, '', 'hola', [], {}, { bloques: null }, { bloques: {} }, { bloques: 'B001' }]) {
    const l = listadoDelPrograma(cosa);
    assert.equal(l.cantidadDeBloques, 0);
    assert.equal(l.errores, 1);
    assert.deepEqual(l.bloques, []);
    assert.equal(l.entradas.length, 8);
    assert.equal(l.salidas.length, 4);
    assert.ok(l.avisos.some((a) => /no es un programa/.test(a)));
    assert.ok(l.avisos.indexOf(AVISO_GRABAR) >= 0);
    assert.ok(textoDelPrograma(cosa).includes('no es un programa'));
  }
  // bloques que no son bloques dentro de la lista: se saltean y cuentan como error
  const raro = listadoDelPrograma({ bloques: [null, 5, 'B001', {}, { id: 'constructor', tipo: 'AND' }], salidas: [] });
  assert.equal(raro.cantidadDeBloques, 0);
  assert.ok(raro.errores >= 5);
});

test('revisión: validar marca entradas, valores y salidas en un formato que no se entiende', () => {
  const base = () => unBloque('retardo-conexion', ['I1'], { T: 2 });
  let p = base();
  p.bloques[0].entradas = 'I1';
  assert.ok(errores(p).some((x) => x.codigo === 'referencia' && x.bloque === 'B001'));
  assert.throws(() => crearMotor(p), /No se puede simular/);
  p = base();
  p.bloques[0].parametros = 'T=2';
  assert.ok(errores(p).some((x) => x.codigo === 'parametro' && x.bloque === 'B001'));
  p = base();
  p.bloques[0].parametros = [2];
  assert.ok(errores(p).some((x) => x.codigo === 'parametro'));
  p = base();
  p.salidas = ['B001'];
  assert.ok(errores(p).some((x) => x.codigo === 'formato'));
  assert.throws(() => crearMotor(p), /No se puede simular/);
  // sin lista de salidas se puede simular: todas quedan apagadas
  p = base();
  delete p.salidas;
  assert.ok(!errores(p).some((x) => x.codigo === 'formato'));
  assert.deepEqual(crearMotor(p).paso(100, { I1: true }).salidas, { Q1: false, Q2: false, Q3: false, Q4: false });
});

test('revisión: temporizador semanal sin hora de apagado avisa que queda siempre prendido', () => {
  const p = unBloque('temporizador-semanal', [], { dias: [3], enciende: 600, apaga: null });
  const avisos = validarPrograma(p).filter((x) => x.nivel === 'aviso' && x.codigo === 'parametro');
  assert.equal(avisos.length, 1);
  assert.match(avisos[0].texto, /siempre prendido/);
  const m = crearMotor(p);
  assert.equal(m.paso(0, {}, { dia: 1, minutos: 0 }).salidas.Q1, true, 'el lunes, antes del primer encendido, ya está prendido');
  assert.equal(m.paso(0, {}, { dia: 3, minutos: 599 }).salidas.Q1, true);
});

test('revisión: el ejemplo aguanta opciones mal formadas y no toma tiempos que no sirven', () => {
  const normal = JSON.stringify(programaEnfriador());
  for (const op of [null, undefined, {}, { tiempos: null }, { tiempos: 'x' }, { tiempos: [] }, { unidad: '3' }, { unidad: 0 }, { unidad: -1 }, { unidad: 1.5 },
    { tiempos: { secado: Infinity, purga: NaN, mojadoPrevio: -1, faltaDeAgua: '10', entrePurgas: 1e12, otra: 5 } }]) {
    assert.equal(JSON.stringify(programaEnfriador(op)), normal, JSON.stringify(op));
  }
  const heredado = Object.create({ secado: 1 });
  assert.equal(JSON.stringify(programaEnfriador({ tiempos: heredado })), normal, 'un tiempo heredado no cuenta');
  // tableros de 1 y de 12 unidades: mismo programa, cambia solo el nombre
  const una = programaEnfriador({ unidad: 1 });
  const doce = programaEnfriador({ unidad: 12 });
  assert.match(una.nombre, /unidad 1 /);
  assert.match(doce.nombre, /unidad 12 /);
  assert.deepEqual(doce.bloques, una.bloques);
  assert.deepEqual(errores(doce), []);
  // tiempos en cero: valen, el programa sigue sin errores y no se cuelga
  const ceros = programaEnfriador({ tiempos: { mojadoPrevio: 0, secado: 0, entrePurgas: 0, purga: 0, purgaAlParar: 0, faltaDeAgua: 0 } });
  assert.deepEqual(errores(ceros), []);
  const m = crearMotor(ceros);
  const est = m.paso(100, { I1: true, I2: true, I4: true });
  assert.equal(est.salidas.Q2, true);
  assert.equal(est.salidas.Q1, true, 'sin mojado previo el soplador arranca con la bomba');
  assert.equal(m.paso(100, { I2: false }).salidas.Q4, true, 'sin espera la alarma es inmediata');
  // llamadas repetidas: cada una da un programa nuevo, sin datos compartidos
  const a = programaEnfriador();
  a.bloques[0].entradas[0] = 'I8';
  a.supuestos.push('x');
  a.nombres.I1 = 'otra';
  assert.equal(JSON.stringify(programaEnfriador()), normal);
});

test('revisión: el simulador aguanta pasos y relojes mal formados y da lo mismo con pasos irregulares', () => {
  const m = crearMotor(programaEnfriador());
  assert.equal(m.paso().ciclo, 1);
  assert.equal(m.paso(-5).tiempo, 0);
  assert.equal(m.paso(NaN, 'x').tiempo, 0);
  assert.equal(m.paso('100', null, 'x').tiempo, 0);
  assert.equal(m.paso(Infinity).tiempo, 0);
  const est = m.paso(10, { I1: 'true', I2: 1, I3: 'sí', toString: true, I9: true, constructor: true });
  assert.deepEqual(est.entradas, { I1: false, I2: true, I3: false, I4: false, I5: false, I6: false, I7: false, I8: false });
  // tocar el estado devuelto no cambia el simulador
  est.salidas.Q1 = true;
  est.bloques.B001.salida = 'x';
  assert.equal(m.estado().salidas.Q1, false);
  assert.equal(m.estado().bloques.B001.salida, false);
  // reloj que no vale: se ignora y sigue el propio
  const r = crearMotor(nuevoPrograma(), { reloj: { dia: 7, minutos: 0 } });
  assert.deepEqual(r.estado().reloj, { dia: 1, minutos: 0 });
  assert.deepEqual(r.paso(0, {}, { dia: '2', minutos: 0 }).reloj, { dia: 1, minutos: 0 });
  assert.deepEqual(r.paso(0, {}, { dia: 2, minutos: 1440 }).reloj, { dia: 1, minutos: 0 });
  assert.deepEqual(r.paso(60000, {}, { dia: 6, minutos: 1439 }).reloj, { dia: 6, minutos: 1439 });
  assert.deepEqual(r.paso(60000).reloj, { dia: 0, minutos: 0 }, 'del sábado a la noche pasa al domingo');
  // el programa cambia después de crear el motor: el motor sigue con su copia
  const p = programaEnfriador();
  const copia = crearMotor(p);
  p.bloques.length = 0;
  p.salidas = {};
  assert.equal(copia.paso(10, { I1: true, I2: true, I4: true }).salidas.Q2, true);
  // misma secuencia del ejemplo con pasos parejos y con pasos irregulares (todos caen en segundos enteros)
  const guion = [[0, { I1: true, I2: true, I4: true }], [100000, { I2: false }], [500000, { I2: true }], [900000, { I1: false }]];
  const correr = (dts) => {
    const mm = crearMotor(programaEnfriador());
    const ev = [];
    let antes = '';
    let t = 0;
    let k = 0;
    let dt = 0;
    while (t <= 1300000) {
      const g = guion.find((x) => x[0] === t);
      const s = mm.paso(dt, g ? g[1] : undefined).salidas;
      const ahora = Object.keys(s).filter((q) => s[q]).join('');
      if (ahora !== antes) { ev.push(`${t} ${ahora}`); antes = ahora; }
      dt = dts[k % dts.length];
      k += 1;
      t += dt;
    }
    return ev;
  };
  const esperado = ['0 Q2', '30000 Q1Q2', '100000 Q1', '280000 Q1Q4', '400000 Q4', '500000 Q2', '530000 Q1Q2', '900000 Q1Q3', '1080000 Q1', '1200000 '];
  assert.deepEqual(correr([1000]), esperado);
  assert.deepEqual(correr([100]), esperado);
  assert.deepEqual(correr([250, 750, 1000, 500, 500]), esperado);
});

test('revisión: acomodar el diagrama aguanta opciones vacías y programas con lazos', () => {
  const p = programaEnfriador();
  const antes = JSON.stringify(p);
  assert.equal(JSON.stringify(acomodarDiagrama(p, null)), antes);
  assert.equal(JSON.stringify(acomodarDiagrama(p, undefined)), antes);
  const lazo = nuevoPrograma();
  agregarBloque(lazo, 'NOT', { entradas: ['B002'] });
  agregarBloque(lazo, 'NOT', { entradas: ['B001'] });
  acomodarDiagrama(lazo, null);
  lazo.bloques.forEach((b) => { assert.ok(Number.isFinite(b.x) && Number.isFinite(b.y)); });
});

test('revisión: agregar un bloque con un valor que no sirve da error y no agrega nada', () => {
  const p = nuevoPrograma();
  for (const parametros of [{ T: '30' }, { T: -1 }, { T: NaN }, { T: null }, { T: 1e9 }]) {
    assert.throws(() => agregarBloque(p, 'retardo-conexion', { entradas: ['I1'], parametros }), /no vale/, JSON.stringify(parametros));
  }
  assert.throws(() => agregarBloque(p, 'contador', { parametros: { On: 2.5 } }), /no vale/);
  assert.throws(() => agregarBloque(p, 'rele-impulsos', { parametros: { prioridad: 'toString' } }), /no vale/);
  assert.throws(() => agregarBloque(p, 'temporizador-semanal', { parametros: { dias: [7] } }), /no vale/);
  assert.equal(p.bloques.length, 0);
  // lo que no se nombra toma el valor por defecto, y el cero vale
  assert.deepEqual(agregarBloque(p, 'retardo-conexion', { parametros: {} }).parametros, { T: 5 });
  assert.deepEqual(agregarBloque(p, 'retardo-conexion', { parametros: { T: 0 } }).parametros, { T: 0 });
  assert.deepEqual(agregarBloque(p, 'retardo-conexion', { parametros: null }).parametros, { T: 5 });
});
