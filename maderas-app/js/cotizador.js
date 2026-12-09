// Reglas de cotización.
// Total = materiales + servicios (corte, tapacanto) + listones; después lista de precios, mínimo, IVA y redondeo.
// La cotización guarda los precios que usó, así no cambia aunque después cambie la lista.

export const LISTAS = {
  final: { nombre: 'Consumidor final', ajuste: 0 },
  carpintero: { nombre: 'Carpintero', ajuste: -0.10 },
  mayorista: { nombre: 'Mayorista', ajuste: -0.15 },
};

// grupos: [{ material: {id,nombre,precioPlaca,largo,ancho}, resumen: {placas, metrosCorte, m2Piezas}, metrosTapacanto }]
// barras: [{ material: {nombre}, resultado: { barras, costo } }]
// precios: { corteMetro, tapacantoMetro, iva, minimo, redondeo, venta: 'placa' | 'm2', desperdicioM2, validezDias }
export function cotizar({ grupos = [], barras = [], precios, lista = 'final', fecha = new Date() }) {
  const items = [];
  for (const g of grupos) {
    if (!g.resumen || !g.resumen.placas) continue;
    if (precios.venta === 'm2') {
      const m2Placa = (g.material.largo * g.material.ancho) / 1e6;
      const m2 = g.resumen.m2Piezas * (1 + (precios.desperdicioM2 ?? 0.15));
      items.push(item(`${g.material.nombre} (por m², con ${Math.round((precios.desperdicioM2 ?? 0.15) * 100)}% de desperdicio)`, redondear2(m2), 'm²', g.material.precioPlaca / m2Placa));
    } else {
      items.push(item(`${g.material.nombre} ${g.material.largo} × ${g.material.ancho}`, g.resumen.placas, g.resumen.placas === 1 ? 'placa' : 'placas', g.material.precioPlaca));
    }
    items.push(item(`Corte ${g.material.nombre}`, redondear2(g.resumen.metrosCorte), 'm', precios.corteMetro));
    if (g.metrosTapacanto > 0) items.push(item(`Tapacanto ${g.material.nombre}`, redondear2(g.metrosTapacanto), 'm', precios.tapacantoMetro));
  }
  for (const b of barras) {
    if (!b.resultado || !b.resultado.barras.length) continue;
    const porLargo = new Map();
    for (const barra of b.resultado.barras) {
      const k = barra.largo;
      const v = porLargo.get(k) || { cant: 0, precio: barra.precio };
      v.cant++;
      porLargo.set(k, v);
    }
    for (const [largo, v] of [...porLargo].sort((x, y) => y[0] - x[0])) {
      items.push(item(`${b.material.nombre} de ${(largo / 1000).toFixed(2).replace('.', ',')} m`, v.cant, v.cant === 1 ? 'barra' : 'barras', v.precio));
    }
  }
  const subtotal = items.reduce((s, i) => s + i.importe, 0);
  const l = LISTAS[lista] || LISTAS.final;
  const ajuste = subtotal * l.ajuste;
  let neto = subtotal + ajuste;
  const aplicaMinimo = neto > 0 && neto < (precios.minimo || 0);
  if (aplicaMinimo) neto = precios.minimo;
  const iva = neto * (precios.iva ?? 0.21);
  const paso = precios.redondeo || 1;
  const total = Math.ceil((neto + iva) / paso) * paso;
  const vence = new Date(fecha.getTime() + (precios.validezDias ?? 3) * 86400000);
  return {
    items, subtotal, lista: l.nombre, listaId: lista, ajuste, aplicaMinimo, neto, iva, total,
    fecha: fecha.toISOString(), vence: vence.toISOString(),
    precios: JSON.parse(JSON.stringify(precios)), // precios congelados
  };
}

function item(detalle, cantidad, unidad, unitario) {
  return { detalle, cantidad, unidad, unitario, importe: cantidad * unitario };
}

function redondear2(n) {
  return Math.round(n * 100) / 100;
}

// Metros de tapacanto de una lista de piezas: cl = cantos largos (0 a 2), ca = cantos anchos (0 a 2).
export function metrosTapacanto(piezas) {
  return piezas.reduce((s, p) => s + ((Number(p.cl) || 0) * p.largo + (Number(p.ca) || 0) * p.ancho) * (Number(p.cant) || 0), 0) / 1000;
}
