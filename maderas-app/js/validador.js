// Validador obligatorio de cada placa: ningún plano se muestra sin pasarlo.
// Revisa que no haya piezas encimadas, que todo quede dentro de la placa útil,
// que el disco quede entre piezas y que cada corte vaya de lado a lado (guillotina).
// Las coordenadas son de la placa útil: x a lo largo (0..util.largo), y a lo ancho (0..util.ancho).

export function validarPlaca(piezas, util, disco) {
  const errores = [];
  for (const p of piezas) {
    if (p.x < 0 || p.y < 0 || p.x + p.l > util.largo || p.y + p.w > util.ancho) {
      errores.push(`"${p.nombre}" queda fuera de la placa útil.`);
    }
    if (p.veta && p.girada) errores.push(`"${p.nombre}" tiene veta y quedó girada.`);
  }
  for (let i = 0; i < piezas.length; i++) {
    for (let j = i + 1; j < piezas.length; j++) {
      const a = piezas[i], b = piezas[j];
      const separadas = a.x + a.l + disco <= b.x || b.x + b.l + disco <= a.x || a.y + a.w + disco <= b.y || b.y + b.w + disco <= a.y;
      if (!separadas) errores.push(`"${a.nombre}" y "${b.nombre}" se enciman o no dejan lugar para el disco.`);
    }
  }
  const cortes = [];
  if (!errores.length && !guillotina(piezas, { x: 0, y: 0, l: util.largo, w: util.ancho }, disco, cortes)) {
    errores.push('Hay un corte que no va de lado a lado.');
  }
  return { ok: errores.length === 0, errores, cortes: errores.length ? null : cortes };
}

// Busca una secuencia de cortes de lado a lado que separe todas las piezas.
// Si la encuentra, deja los cortes en orden de ejecución y devuelve true.
function guillotina(piezas, r, disco, cortes) {
  if (!piezas.length) return true;
  if (piezas.length === 1) {
    const p = piezas[0];
    if (p.x === r.x && p.y === r.y && p.l === r.l && p.w === r.w) return true;
  }
  const opciones = [];
  for (const eje of ['x', 'y']) {
    const tam = eje === 'x' ? 'l' : 'w';
    const inicio = r[eje], fin = r[eje] + r[tam];
    const candidatos = new Set();
    for (const p of piezas) {
      candidatos.add(p[eje] + p[tam]); // corte justo después de la pieza
      candidatos.add(p[eje] - disco); // corte justo antes de la pieza
    }
    for (const c of candidatos) {
      if (c <= inicio || c >= fin) continue;
      const antes = [], despues = [];
      let valido = true;
      for (const p of piezas) {
        if (p[eje] + p[tam] <= c) antes.push(p);
        else if (p[eje] >= c + disco) despues.push(p);
        else { valido = false; break; }
      }
      if (!valido) continue;
      // Preferimos cortes que separan piezas de los dos lados; después, el que deja más sobrante junto.
      const parte = antes.length > 0 && despues.length > 0 ? 0 : 1;
      opciones.push({ eje, c, antes, despues, parte, prioridad: eje === 'x' ? 0 : 1 });
    }
  }
  opciones.sort((a, b) => a.parte - b.parte || a.prioridad - b.prioridad || a.c - b.c);
  for (const o of opciones) {
    const linea = o.eje === 'x'
      ? { sentido: 'transversal', x1: o.c, y1: r.y, x2: o.c, y2: r.y + r.w }
      : { sentido: 'longitudinal', x1: r.x, y1: o.c, x2: r.x + r.l, y2: o.c };
    const marca = cortes.length;
    cortes.push(linea);
    const r1 = o.eje === 'x' ? { x: r.x, y: r.y, l: o.c - r.x, w: r.w } : { x: r.x, y: r.y, l: r.l, w: o.c - r.y };
    const r2 = o.eje === 'x'
      ? { x: o.c + disco, y: r.y, l: Math.max(0, r.x + r.l - o.c - disco), w: r.w }
      : { x: r.x, y: o.c + disco, l: r.l, w: Math.max(0, r.y + r.w - o.c - disco) };
    if (guillotina(o.antes, r1, disco, cortes) && guillotina(o.despues, r2, disco, cortes)) return true;
    cortes.length = marca; // este camino no sirvió: se descartan sus cortes
  }
  return false;
}
