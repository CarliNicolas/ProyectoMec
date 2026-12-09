// Optimizador de barras: listones, tirantes y perfiles con los largos que vende la maderera.
// Elige la combinación más barata (no la que menos metros usa), descontando sierra y despunte.
// Cada pieza consume su largo más el ancho de la sierra.

export function optimizarBarras(piezas, opciones = {}) {
  const sierra = Math.max(0, Math.round(opciones.sierra ?? 3));
  const despunte = Math.max(0, Math.round(opciones.despunte ?? 0));
  const largos = (opciones.largos || []).filter((b) => b.largo > despunte).map((b) => ({ largo: Math.round(b.largo), precio: Number(b.precio) || 0 }));
  const sueltas = [];
  piezas.forEach((p, i) => {
    for (let k = 0; k < Math.round(Number(p.cant) || 0); k++) sueltas.push({ ref: i, nombre: p.nombre || `Pieza ${i + 1}`, largo: Math.round(Number(p.largo)) });
  });
  if (!sueltas.length) return { ok: true, barras: [], errores: [], costo: 0 };
  if (!largos.length) return { ok: false, barras: [], errores: ['No hay largos de barra cargados.'], costo: 0 };
  const maximo = Math.max(...largos.map((b) => b.largo)) - despunte;
  const errores = [];
  const vistas = new Set();
  for (const p of sueltas) {
    if (vistas.has(p.ref)) continue;
    vistas.add(p.ref);
    if (!(p.largo > 0)) errores.push(`La pieza "${p.nombre}" tiene un largo inválido.`);
    else if (p.largo > maximo) errores.push(`La pieza "${p.nombre}" (${p.largo} mm) es más larga que la barra más larga (${maximo} mm útiles): se pasa ${p.largo - maximo} mm.`);
  }
  if (errores.length) return { ok: false, barras: [], errores, costo: 0 };

  const orden = [...sueltas].sort((a, b) => b.largo - a.largo);
  let mejor = null;
  const candidatos = [];
  // Una pasada con cada largo comercial, y otra mezclando: cada barra pasa al largo más barato donde entra.
  for (const b of largos) candidatos.push(primeraQueEntra(orden, [b], sierra, despunte));
  candidatos.push(primeraQueEntra(orden, [...largos].sort((a, b) => b.largo - a.largo), sierra, despunte));
  for (const c of [...candidatos]) if (c) candidatos.push(achicar(c, largos, sierra, despunte));
  for (const c of candidatos) {
    if (!c) continue;
    const costo = c.reduce((s, b) => s + b.precio, 0);
    const sobra = c.reduce((s, b) => s + b.sobra, 0);
    if (!mejor || costo < mejor.costo - 1e-9 || (Math.abs(costo - mejor.costo) < 1e-9 && (c.length < mejor.barras.length || (c.length === mejor.barras.length && sobra < mejor.sobra)))) {
      mejor = { barras: c, costo, sobra };
    }
  }
  const barras = mejor.barras.map((b, i) => ({ ...b, numero: i + 1 }));
  return { ok: true, barras, errores: [], costo: mejor.costo, metros: barras.reduce((s, b) => s + b.largo, 0) / 1000, sobra: mejor.sobra };
}

function usado(cortes, sierra) {
  return cortes.reduce((s, c) => s + c.largo + sierra, 0);
}

// Primera barra abierta donde entra; si no entra en ninguna, abre una del primer largo de la lista donde entre.
function primeraQueEntra(orden, largos, sierra, despunte) {
  const barras = [];
  for (const p of orden) {
    let barra = barras.find((b) => b.libre >= p.largo + sierra || b.libre === p.largo);
    if (!barra) {
      const tipo = largos.find((b) => b.largo - despunte >= p.largo);
      if (!tipo) return null;
      barra = { largo: tipo.largo, precio: tipo.precio, cortes: [], libre: tipo.largo - despunte };
      barras.push(barra);
    }
    barra.cortes.push(p);
    barra.libre = Math.max(0, barra.libre - p.largo - sierra);
  }
  return barras.map((b) => ({ largo: b.largo, precio: b.precio, cortes: b.cortes, sobra: Math.max(0, b.largo - despunte - usado(b.cortes, sierra)) }));
}

// Pasa cada barra al largo más barato donde entra todo lo que lleva.
function achicar(barras, largos, sierra, despunte) {
  return barras.map((b) => {
    const necesita = usado(b.cortes, sierra);
    const ultimaSinSierra = necesita - sierra; // el último corte puede llegar justo al final
    const opciones = largos.filter((t) => t.largo - despunte >= ultimaSinSierra).sort((x, y) => x.precio - y.precio || x.largo - y.largo);
    const t = opciones[0] || { largo: b.largo, precio: b.precio };
    return { largo: t.largo, precio: t.precio, cortes: b.cortes, sobra: Math.max(0, t.largo - despunte - necesita) };
  });
}
