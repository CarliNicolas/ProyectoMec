import { test } from 'node:test';
import assert from 'node:assert/strict';
import { leerLista } from '../js/lista.js';

test('lee filas de Excel, WhatsApp y CSV', () => {
  const texto = 'Nombre\tLargo\tAncho\tCant\nLateral\t1200\t980\t2\nEstante 1162 x 500 x 3\nPuerta;716;597\n1.200 x 600\nnota sin medidas';
  const p = leerLista(texto, 'fen15');
  assert.deepEqual(p.map((x) => [x.nombre, x.largo, x.ancho, x.cant]), [
    ['Lateral', 1200, 980, 2], ['Estante', 1162, 500, 3], ['Puerta', 716, 597, 1], ['Pieza 4', 1200, 600, 1],
  ]);
  assert.equal(p[0].material, 'fen15');
});
