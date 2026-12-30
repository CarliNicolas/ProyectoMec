// Pruebas de la pantalla LOGO (js/logo/editor.js): lo que se puede probar sin navegador.
// Correr con:  cd tableros-app && node --test tests/logo-editor.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { nuevoPrograma, agregarBloque, conectar, negada } from '../js/logo/bloques.js';
import { crearMotor } from '../js/logo/motor.js';
import { programaEnfriador } from '../js/logo/ejemplos.js';
import {
  altoBloque, yPin, calcularPlano, rutaCable, cablesDelPlano, pasoMaximo, partirEnPasos,
  tiempoConUnidad, segundosDe, firmaLogica, resumenValores, textoFalta,
} from '../js/logo/editor.js';

test('el plano ubica entradas a la izquierda, bloques al medio y salidas a la derecha', () => {
  const p = programaEnfriador();
  const plano = calcularPlano(p);
  assert.equal(plano.entradas.size, 8);
  assert.equal(plano.bloques.size, p.bloques.length);
  assert.deepEqual([...plano.salidas.keys()].sort(), ['Q1', 'Q2', 'Q3', 'Q4']);
  const maxEntrada = Math.max(...[...plano.entradas.values()].map((e) => e.sx));
  const minBloque = Math.min(...[...plano.bloques.values()].map((g) => g.x));
  const maxBloque = Math.max(...[...plano.bloques.values()].map((g) => g.sx));
  const minSalida = Math.min(...[...plano.salidas.values()].map((s) => s.x));
  assert.ok(maxEntrada < minBloque, 'las entradas quedan a la izquierda de los bloques');
  assert.ok(maxBloque < minSalida, 'las salidas quedan a la derecha de los bloques');
  // las bajadas de las entradas no pisan los bloques
  [...plano.entradas.values()].forEach((e) => assert.ok(e.carril > e.sx && e.carril < minBloque - 6));
  // nada se sale del dibujo
  plano.salidas.forEach((s) => assert.ok(s.sx < plano.ancho && s.y + 10 < plano.alto));
  plano.bloques.forEach((g) => assert.ok(g.y + g.h < plano.alto));
});

test('las salidas no se enciman y quedan a la altura del bloque que las alimenta cuando se puede', () => {
  const p = programaEnfriador();
  const plano = calcularPlano(p);
  const ys = [...plano.salidas.values()].map((s) => s.y).sort((a, b) => a - b);
  for (let i = 1; i < ys.length; i += 1) assert.ok(ys[i] - ys[i - 1] >= 14, 'separadas');
  const q3 = plano.salidas.get('Q3');
  const origen = plano.bloques.get(p.salidas.Q3);
  assert.equal(q3.py, origen.sy);
});

test('una marca aparece en el plano solo cuando se usa', () => {
  const p = nuevoPrograma('x');
  const b = agregarBloque(p, 'OR', { entradas: ['I1'] });
  assert.equal(calcularPlano(p).salidas.has('M1'), false);
  conectar(p, 'M1', 0, b.id);
  assert.equal(calcularPlano(p).salidas.has('M1'), true);
  conectar(p, 'M1', 0, null);
  agregarBloque(p, 'AND', { entradas: ['M2'] });
  assert.equal(calcularPlano(p).salidas.has('M2'), true);
});

test('un programa vacío o con lugares raros igual se puede dibujar', () => {
  const p = nuevoPrograma('x');
  const vacio = calcularPlano(p);
  assert.ok(vacio.ancho > 100 && vacio.alto > 100);
  agregarBloque(p, 'AND', { x: -500, y: -500 });
  const g = [...calcularPlano(p).bloques.values()][0];
  assert.ok(g.x >= 60 && g.y >= 8, 'un bloque fuera de lugar se dibuja adentro');
});

test('los cables van en ángulos rectos y hay uno por conexión dibujable', () => {
  const p = programaEnfriador();
  conectar(p, 'M1', 0, 'B001');
  agregarBloque(p, 'AND', { entradas: ['Q1', 'M1', 'hi', negada('I5')], x: 300, y: 200 });
  const plano = calcularPlano(p);
  const cables = cablesDelPlano(p, plano);
  let esperados = 0;
  p.bloques.forEach((b) => b.entradas.forEach((r) => { const de = r && (r.de || r); if (de && /^[IB]/.test(de)) esperados += 1; }));
  Object.values(p.salidas).forEach((r) => { const de = r && (r.de || r); if (de && /^[IB]/.test(de)) esperados += 1; });
  assert.equal(cables.length, esperados, 'Q, M, hi y lo van con rótulo, sin cable');
  cables.forEach((c) => {
    assert.match(c.d, /^M-?[\d.]+ -?[\d.]+(?:[HV]-?[\d.]+)+$/, `camino de ${c.src} a ${c.dest}: ${c.d}`);
    assert.ok(!/NaN|Infinity/.test(c.d));
  });
  const negado = cables.find((c) => c.src === 'I5');
  assert.equal(negado.negada, true);
});

test('la ruta directa tiene un codo y la lejana pasa por el pasillo de arriba del destino', () => {
  const cerca = rutaCable({ x: 100, y: 20, turno: 0 }, { x: 120, y: 40, k: 0, techo: 32 });
  assert.equal(cerca, 'M100 20H103V40H120');
  const lejos = rutaCable({ x: 100, y: 20, turno: 0 }, { x: 220, y: 40, k: 1, techo: 32 });
  assert.equal(lejos, 'M100 20H103V28.6H216.6V40H220');
  const atras = rutaCable({ x: 200, y: 20, turno: 2 }, { x: 80, y: 40, k: 0, techo: 32 });
  assert.match(atras, /^M200 20H206V30H78V40H80$/);
});

test('medidas de un bloque: las entradas entran en el alto', () => {
  [0, 1, 2, 3, 4].forEach((n) => {
    const h = altoBloque(n);
    for (let k = 0; k < n; k += 1) { const y = yPin(n, k, h); assert.ok(y >= 1.5 && y <= h - 1.5); }
  });
});

test('el paso de la simulación nunca es más largo que el tiempo más corto del programa', () => {
  assert.equal(pasoMaximo(programaEnfriador()), 1000, 'con tiempos largos el paso tope es 1 s');
  const p = nuevoPrograma('x');
  agregarBloque(p, 'rele-barrido', { entradas: ['I1'], parametros: { T: 0.25 } });
  agregarBloque(p, 'retardo-conexion', { entradas: ['I1'], parametros: { T: 0 } });
  assert.equal(pasoMaximo(p), 250, 'un tiempo en cero no cuenta');
  const q = nuevoPrograma('x');
  agregarBloque(q, 'rele-barrido', { entradas: ['I1'], parametros: { T: 0.01 } });
  assert.equal(pasoMaximo(q), 10, 'nunca menos que una centésima');
});

test('partir en pasos conserva el tiempo total y respeta el tope', () => {
  const pasos = partirEnPasos(6000, 250);
  assert.equal(pasos.length, 24);
  assert.ok(pasos.every((d) => d <= 250));
  assert.equal(pasos.reduce((a, b) => a + b, 0), 6000);
  assert.deepEqual(partirEnPasos(100, 250), [100]);
  assert.deepEqual(partirEnPasos(0, 250), []);
  assert.equal(partirEnPasos(1e9, 10, 50).length, 50);
});

test('acelerada x60 no saltea un pulso corto', () => {
  // generador de 0,5 s prendido y 0,5 s apagado que alimenta un contador
  const p = nuevoPrograma('x');
  const gen = agregarBloque(p, 'generador-impulsos', { entradas: { En: 'I1' }, parametros: { TH: 0.5, TL: 0.5 } });
  const cnt = agregarBloque(p, 'contador', { entradas: { Cnt: gen.id }, parametros: { On: 999, Off: 999, Inicio: 0 } });
  conectar(p, 'Q1', 0, cnt.id);
  const motor = crearMotor(p);
  motor.paso(0, { I1: true });
  let est = null;
  // 10 latidos de 100 ms reales a x60 = 60 s simulados
  for (let i = 0; i < 10; i += 1) partirEnPasos(100 * 60, pasoMaximo(p)).forEach((d) => { est = motor.paso(d); });
  assert.ok(est.bloques[cnt.id].cuenta >= 59 && est.bloques[cnt.id].cuenta <= 61, `contó ${est.bloques[cnt.id].cuenta} pulsos en 60 s`);
});

test('tiempos con unidad: ida y vuelta', () => {
  assert.deepEqual(tiempoConUnidad(14400), { valor: 4, unidad: 'h' });
  assert.deepEqual(tiempoConUnidad(300), { valor: 5, unidad: 'min' });
  assert.deepEqual(tiempoConUnidad(90), { valor: 90, unidad: 's' });
  assert.deepEqual(tiempoConUnidad(0.5), { valor: 0.5, unidad: 's' });
  assert.deepEqual(tiempoConUnidad(0), { valor: 0, unidad: 's' });
  assert.equal(segundosDe('2,5', 'min'), 150);
  assert.equal(segundosDe('1.5', 'h'), 5400);
  assert.equal(segundosDe(' 0,25 ', 's'), 0.25);
  assert.equal(segundosDe('', 's'), null);
  assert.equal(segundosDe('abc', 's'), null);
  assert.equal(segundosDe(null, 's'), null);
});

test('la firma lógica no cambia al mover un bloque o ponerle nota, y sí al cambiar la lógica', () => {
  const p = programaEnfriador();
  const antes = firmaLogica(p);
  p.bloques[0].x += 50; p.bloques[0].nota = 'otra'; p.nombres.I1 = 'Llave';
  assert.equal(firmaLogica(p), antes);
  p.bloques[2].parametros.TH = 31;
  assert.notEqual(firmaLogica(p), antes);
});

test('textos cortos para escribir adentro del bloque', () => {
  const p = programaEnfriador();
  assert.equal(resumenValores(p.bloques[0]), '');
  assert.equal(resumenValores(p.bloques.find((b) => b.tipo === 'retardo-conexion-desconexion')), '30 s / 5 min');
  const q = nuevoPrograma('x');
  assert.equal(resumenValores(agregarBloque(q, 'contador', {})), 'On 5 · Off 5');
  assert.equal(resumenValores(agregarBloque(q, 'temporizador-semanal', {})), '08:00 a 18:00');
  assert.equal(textoFalta(2500), '2,5 s');
  assert.equal(textoFalta(12000), '12 s');
  assert.equal(textoFalta(185000), '3 min 05 s');
  assert.equal(textoFalta(4 * 3600000 - 90000), '3 h 58 min');
});
