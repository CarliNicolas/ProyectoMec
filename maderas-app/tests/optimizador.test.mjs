import test from 'node:test';
import assert from 'node:assert/strict';
import { optimizarPlacas } from '../js/placas.js';
import { optimizarBarras } from '../js/barras.js';
import { validarPlaca } from '../js/validador.js';
import { despieceCajon, asesorCajon } from '../js/cajon.js';

// Casos de oro: fenólico de 15 mm en placas de 1220 × 2440, listón de 45 mm, disco de 4 mm, sierra de 3 mm.
const PLACA = { largo: 2440, ancho: 1220 };
const MAQUINA = { disco: 4, refilado: 0 };
const CAJON = { largo: 1170, ancho: 1080, alto: 980, espesor: 15, liston: 45 }; // interior 108 × 117 × 98 cm

test('cajón: despiece igual al revisado a mano', () => {
  const d = despieceCajon(CAJON);
  const medidas = Object.fromEntries(d.tableros.map((p) => [p.nombre, [p.largo, p.ancho, p.cant]]));
  assert.deepEqual(medidas.Piso, [1290, 1200, 1]);
  assert.deepEqual(medidas.Tapa, [1290, 1200, 1]);
  assert.deepEqual(medidas.Lateral, [1200, 980, 2]);
  assert.deepEqual(medidas.Cabecera, [1170, 980, 2]);
});

test('cajón, placas: entra en 3 placas (piso con cabecera, tapa con cabecera, 2 laterales)', () => {
  const r = optimizarPlacas(despieceCajon(CAJON).tableros, PLACA, MAQUINA);
  assert.equal(r.ok, true, r.errores.join('\n'));
  assert.equal(r.resumen.placas, 3);
  for (const p of r.placas) assert.equal(p.validacion.ok, true);
});

test('cajón, listones: 6 barras de 2,20 m (4 con 1200 + 980, sobran 14 mm, y 2 con 1080 + 1080)', () => {
  const r = optimizarBarras(despieceCajon(CAJON).listones, { sierra: 3, largos: [{ largo: 2200, precio: 1 }] });
  assert.equal(r.ok, true);
  assert.equal(r.barras.length, 6);
  const combos = r.barras.map((b) => b.cortes.map((c) => c.largo).sort((a, b) => b - a).join('+')).sort();
  assert.deepEqual(combos, ['1080+1080', '1080+1080', '1200+980', '1200+980', '1200+980', '1200+980']);
  for (const b of r.barras.filter((b) => b.cortes.some((c) => c.largo === 1200))) assert.equal(b.sobra, 14);
});

test('cajón, patines: 1 tirante de 3,66 m, sobran 51 mm', () => {
  const r = optimizarBarras(despieceCajon(CAJON).patines, { sierra: 3, largos: [{ largo: 3660, precio: 1 }] });
  assert.equal(r.barras.length, 1);
  assert.equal(r.barras[0].sobra, 51);
});

test('asesor de ahorro: sin girar son 4 placas y propone girarlo para bajar a 3', () => {
  const sinGirar = { ...CAJON, largo: 1080, ancho: 1170 };
  const a = asesorCajon(sinGirar, PLACA, MAQUINA);
  assert.equal(a.actual.resumen.placas, 4);
  assert.equal(a.sugerencias.length, 1);
  assert.equal(a.sugerencias[0].placasDespues, 3);
});

test('pieza que no entra: error claro con el nombre y cuánto se pasa', () => {
  const r = optimizarPlacas([{ nombre: 'Mesada', largo: 2600, ancho: 600, cant: 1 }], PLACA, MAQUINA);
  assert.equal(r.ok, false);
  assert.match(r.errores[0], /Mesada/);
  assert.match(r.errores[0], /se pasa 160 mm/);
});

test('veta: ninguna pieza con veta aparece girada', () => {
  const piezas = [
    { nombre: 'Puerta', largo: 700, ancho: 400, cant: 6, veta: true },
    { nombre: 'Lateral', largo: 900, ancho: 550, cant: 4, veta: true },
    { nombre: 'Estante', largo: 560, ancho: 300, cant: 8 },
  ];
  const r = optimizarPlacas(piezas, { largo: 2750, ancho: 1830 }, { disco: 4, refilado: 10 });
  assert.equal(r.ok, true, r.errores.join('\n'));
  for (const p of r.placas) for (const q of p.piezas) if (q.veta) assert.equal(q.girada, false, q.nombre);
});

test('validador: detecta piezas encimadas y cortes que no van de lado a lado', () => {
  const util = { largo: 1000, ancho: 1000 };
  const encimadas = validarPlaca([{ nombre: 'A', x: 0, y: 0, l: 500, w: 500 }, { nombre: 'B', x: 400, y: 0, l: 500, w: 500 }], util, 4);
  assert.equal(encimadas.ok, false);
  // Molinete: cuatro piezas que se trancan entre sí, sin un corte que cruce la placa.
  const molinete = [
    { nombre: '1', x: 0, y: 0, l: 600, w: 396 },
    { nombre: '2', x: 604, y: 0, l: 396, w: 600 },
    { nombre: '3', x: 404, y: 604, l: 596, w: 396 },
    { nombre: '4', x: 0, y: 400, l: 400, w: 600 },
  ];
  const r = validarPlaca(molinete, util, 4);
  assert.equal(r.ok, false);
  assert.match(r.errores.join(' '), /lado a lado/);
});

test('lista grande: 200 piezas al azar pasan el validador en menos de 2 segundos', () => {
  let s = 12345;
  const azar = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
  const piezas = Array.from({ length: 200 }, (_, i) => ({
    nombre: `P${i + 1}`, largo: 150 + Math.floor(azar() * 1100), ancho: 100 + Math.floor(azar() * 600), cant: 1, veta: azar() < 0.3,
  }));
  const t0 = performance.now();
  const r = optimizarPlacas(piezas, { largo: 2750, ancho: 1830 }, { disco: 4, refilado: 10 });
  const ms = performance.now() - t0;
  assert.equal(r.ok, true, r.errores.join('\n'));
  assert.equal(r.resumen.piezas, 200);
  assert.ok(ms < 2000, `tardó ${Math.round(ms)} ms`);
});
