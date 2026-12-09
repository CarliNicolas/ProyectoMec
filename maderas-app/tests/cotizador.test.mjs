import test from 'node:test';
import assert from 'node:assert/strict';
import { cotizar, metrosTapacanto } from '../js/cotizador.js';
import { pesos } from '../js/formato.js';

const PRECIOS = { corteMetro: 1000, tapacantoMetro: 500, iva: 0.21, minimo: 0, redondeo: 100, venta: 'placa', validezDias: 3 };
const MATERIAL = { id: 'f15', nombre: 'Fenólico 15 mm', precioPlaca: 80000, largo: 2440, ancho: 1220 };

test('cotización: placas + corte + listones, lista de carpintero, IVA y redondeo', () => {
  const c = cotizar({
    grupos: [{ material: MATERIAL, resumen: { placas: 3, metrosCorte: 10, m2Piezas: 7 }, metrosTapacanto: 0 }],
    barras: [{ material: { nombre: 'Listón' }, resultado: { barras: [{ largo: 2200, precio: 3000 }, { largo: 2200, precio: 3000 }] } }],
    precios: PRECIOS, lista: 'carpintero', fecha: new Date('2026-12-09T12:00:00Z'),
  });
  assert.equal(c.subtotal, 3 * 80000 + 10 * 1000 + 2 * 3000); // 256.000
  assert.equal(c.neto, 256000 * 0.9);
  assert.equal(c.total, Math.ceil((230400 * 1.21) / 100) * 100);
  assert.equal(c.vence.slice(0, 10), '2026-12-12');
  assert.equal(c.precios.corteMetro, 1000); // guarda los precios que usó
});

test('cotización: mínimo de cobro', () => {
  const c = cotizar({ grupos: [{ material: MATERIAL, resumen: { placas: 1, metrosCorte: 1, m2Piezas: 1 } }], precios: { ...PRECIOS, minimo: 200000 } });
  assert.equal(c.aplicaMinimo, true);
  assert.equal(c.neto, 200000);
});

test('tapacanto en metros y formato de pesos argentino', () => {
  assert.equal(metrosTapacanto([{ largo: 700, ancho: 400, cant: 2, cl: 2, ca: 1 }]), 3.6);
  assert.equal(pesos(58490), '$ 58.490');
});
