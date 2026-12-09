// Optimizador de placas con cortes de guillotina (de lado a lado), como corta una seccionadora o una escuadradora.
// Medidas en milímetros enteros. La placa se mira con el largo en x (el sentido de la veta) y el ancho en y.
// Cada pieza se ubica dentro de la placa útil (la placa menos el refilado de cada canto).

import { validarPlaca } from './validador.js';

// Expande la lista de piezas (con cantidad) en piezas sueltas numeradas.
export function expandirPiezas(piezas) {
  const sueltas = [];
  piezas.forEach((p, i) => {
    const cant = Math.max(0, Math.round(Number(p.cant) || 0));
    for (let k = 0; k < cant; k++) {
      sueltas.push({
        ref: i, n: k + 1, nombre: p.nombre || `Pieza ${i + 1}`,
        largo: Math.round(Number(p.largo)), ancho: Math.round(Number(p.ancho)), veta: !!p.veta,
      });
    }
  });
  return sueltas;
}

// Revisa que cada pieza entre en la placa útil; si no entra, explica por cuánto se pasa.
export function piezasQueNoEntran(sueltas, util) {
  const errores = [];
  const vistas = new Set();
  for (const p of sueltas) {
    if (vistas.has(p.ref)) continue;
    vistas.add(p.ref);
    if (!(p.largo > 0 && p.ancho > 0)) { errores.push(`La pieza "${p.nombre}" tiene medidas inválidas.`); continue; }
    const derecha = p.largo <= util.largo && p.ancho <= util.ancho;
    const girada = !p.veta && p.ancho <= util.largo && p.largo <= util.ancho;
    if (derecha || girada) continue;
    const exceso = Math.min(
      Math.max(0, p.largo - util.largo) + Math.max(0, p.ancho - util.ancho),
      p.veta ? Infinity : Math.max(0, p.ancho - util.largo) + Math.max(0, p.largo - util.ancho),
    );
    errores.push(`La pieza "${p.nombre}" (${p.largo} × ${p.ancho}) no entra en la placa útil de ${util.largo} × ${util.ancho}: se pasa ${exceso} mm${p.veta ? ' (tiene veta, no se puede girar)' : ''}.`);
  }
  return errores;
}

const ORDENES = {
  area: (a, b) => b.largo * b.ancho - a.largo * a.ancho,
  ladoMayor: (a, b) => Math.max(b.largo, b.ancho) - Math.max(a.largo, a.ancho) || b.largo * b.ancho - a.largo * a.ancho,
  ladoMenor: (a, b) => Math.min(b.largo, b.ancho) - Math.min(a.largo, a.ancho) || b.largo * b.ancho - a.largo * a.ancho,
  perimetro: (a, b) => b.largo + b.ancho - (a.largo + a.ancho),
  largo: (a, b) => b.largo - a.largo || b.ancho - a.ancho,
};

// Cómo elegir el hueco libre donde va cada pieza (menor puntaje gana).
const ELECCION = {
  area: (h, w, l) => h.w * h.l - w * l,
  ladoCorto: (h, w, l) => Math.min(h.w - w, h.l - l),
  ladoLargo: (h, w, l) => Math.max(h.w - w, h.l - l),
};

// Cómo partir el hueco que queda después de ubicar la pieza.
const PARTICION = {
  ejeCorto: (h, w, l) => (h.l - l < h.w - w),
  ejeLargo: (h, w, l) => (h.l - l >= h.w - w),
  areaMenor: (h, w, l) => (h.l - l) * w < (h.w - w) * l,
  areaMayor: (h, w, l) => (h.l - l) * w >= (h.w - w) * l,
};

// Generador pseudoaleatorio con semilla, para que el resultado sea siempre el mismo.
function azar(semilla) {
  let s = semilla >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

// Una pasada de acomodo: devuelve las placas con sus piezas y los huecos libres que quedaron.
function acomodar(orden, util, disco, eleccion, particion) {
  const placas = [];
  for (const p of orden) {
    let mejor = null;
    const probar = (placa, hueco, idx, l, w, girada) => {
      if (l > hueco.l || w > hueco.w) return;
      const puntaje = ELECCION[eleccion](hueco, w, l);
      if (!mejor || puntaje < mejor.puntaje) mejor = { placa, hueco, idx, l, w, girada, puntaje };
    };
    for (const placa of placas) {
      placa.huecos.forEach((h, idx) => {
        probar(placa, h, idx, p.largo, p.ancho, false);
        if (!p.veta && p.largo !== p.ancho) probar(placa, h, idx, p.ancho, p.largo, true);
      });
      if (mejor) break; // primero se completa la placa más vieja que tenga lugar
    }
    if (!mejor) {
      const placa = { piezas: [], huecos: [{ x: 0, y: 0, l: util.largo, w: util.ancho }] };
      placas.push(placa);
      probar(placa, placa.huecos[0], 0, p.largo, p.ancho, false);
      if (!p.veta && p.largo !== p.ancho) probar(placa, placa.huecos[0], 0, p.ancho, p.largo, true);
      if (!mejor) return null; // no entra en una placa vacía
    }
    const { placa, hueco: h, idx, l, w, girada } = mejor;
    placa.piezas.push({ ...p, x: h.x, y: h.y, l, w, girada });
    placa.huecos.splice(idx, 1);
    const restoL = h.l - l - disco; // lo que queda a lo largo, después del corte
    const restoW = h.w - w - disco; // lo que queda a lo ancho
    const cortarALoAncho = PARTICION[particion](h, w, l);
    // Corte a lo ancho primero: el hueco de la derecha ocupa todo el ancho; el de arriba, solo el largo de la pieza.
    const derecha = { x: h.x + l + disco, y: h.y, l: restoL, w: cortarALoAncho ? h.w : w };
    const arriba = { x: h.x, y: h.y + w + disco, l: cortarALoAncho ? l : h.l, w: restoW };
    if (derecha.l > 0 && derecha.w > 0) placa.huecos.push(derecha);
    if (arriba.l > 0 && arriba.w > 0) placa.huecos.push(arriba);
  }
  return placas;
}

// Optimiza un grupo de piezas del mismo material.
// placa: { largo, ancho }  ·  maquina: { disco, refilado }  ·  criterio: 'placas' | 'cortes' | 'retazo'
export function optimizarPlacas(piezas, placa, maquina = {}, opciones = {}) {
  const disco = Math.max(0, Math.round(maquina.disco ?? 4));
  const refilado = Math.max(0, Math.round(maquina.refilado ?? 0));
  const util = { largo: placa.largo - 2 * refilado, ancho: placa.ancho - 2 * refilado };
  const retazoMinimo = opciones.retazoMinimo ?? { largo: 300, ancho: 300 };
  const criterio = opciones.criterio || 'placas';
  const sueltas = expandirPiezas(piezas);
  if (!sueltas.length) return { ok: true, placas: [], errores: [], resumen: resumir([], placa, util, disco, refilado) };
  const errores = piezasQueNoEntran(sueltas, util);
  if (errores.length) return { ok: false, placas: [], errores };

  const ordenes = Object.values(ORDENES).map((f) => [...sueltas].sort(f));
  if (sueltas.length <= 80) {
    const r = azar(sueltas.length * 7919);
    for (let i = 0; i < 24; i++) {
      const o = [...ordenes[i % ordenes.length]];
      for (let k = 0; k < o.length / 3; k++) { // mezcla parcial: cambia algunos vecinos de lugar
        const a = Math.floor(r() * o.length), b = Math.min(o.length - 1, a + 1 + Math.floor(r() * 3));
        [o[a], o[b]] = [o[b], o[a]];
      }
      ordenes.push(o);
    }
  }

  let mejor = null;
  for (const orden of ordenes) {
    for (const eleccion of Object.keys(ELECCION)) {
      for (const particion of Object.keys(PARTICION)) {
        const placas = acomodar(orden, util, disco, eleccion, particion);
        if (!placas) continue;
        const nota = puntuar(placas, criterio, util, disco);
        if (!mejor || comparar(nota, mejor.nota) < 0) mejor = { placas, nota };
      }
    }
  }

  const resultado = mejor.placas.map((p, i) => armarPlaca(p, i, placa, util, disco, refilado, retazoMinimo));
  const fallas = resultado.flatMap((p) => p.validacion.errores.map((e) => `Placa ${p.numero}: ${e}`));
  return { ok: fallas.length === 0, placas: resultado, errores: fallas, resumen: resumir(resultado, placa, util, disco, refilado) };
}

function mayorHueco(placa) {
  return placa.huecos.reduce((m, h) => Math.max(m, h.l * h.w), 0);
}

function puntuar(placas, criterio, util, disco) {
  const cortes = placas.reduce((s, p) => s + (validarPlaca(p.piezas, util, disco).cortes?.length ?? 999), 0);
  const ultima = placas[placas.length - 1];
  const usadaUltima = ultima.piezas.reduce((s, p) => s + p.l * p.w, 0);
  const retazo = Math.max(...placas.map(mayorHueco));
  return { placas: placas.length, cortes, retazo, usadaUltima, criterio };
}

// Menos placas primero; después, según el criterio, el sobrante más grande o menos cortes.
function comparar(a, b) {
  if (a.placas !== b.placas) return a.placas - b.placas;
  if (a.criterio === 'cortes') return a.cortes - b.cortes || b.retazo - a.retazo;
  return b.retazo - a.retazo || a.cortes - b.cortes;
}

function armarPlaca(p, i, placa, util, disco, refilado, minimo) {
  const validacion = validarPlaca(p.piezas, util, disco);
  const areaPiezas = p.piezas.reduce((s, q) => s + q.l * q.w, 0);
  const retazos = p.huecos
    .filter((h) => Math.max(h.l, h.w) >= Math.max(minimo.largo, minimo.ancho) && Math.min(h.l, h.w) >= Math.min(minimo.largo, minimo.ancho))
    .map((h) => ({ x: h.x + refilado, y: h.y + refilado, l: h.l, w: h.w }))
    .sort((a, b) => b.l * b.w - a.l * a.w);
  const cortes = (validacion.cortes || []).map((c, k) => ({ ...c, numero: k + 1, x1: c.x1 + refilado, x2: c.x2 + refilado, y1: c.y1 + refilado, y2: c.y2 + refilado }));
  return {
    numero: i + 1,
    largo: placa.largo, ancho: placa.ancho, refilado,
    piezas: p.piezas.map((q) => ({ ...q, x: q.x + refilado, y: q.y + refilado })),
    retazos,
    cortes,
    aprovechamiento: areaPiezas / (placa.largo * placa.ancho),
    metrosCorte: cortes.reduce((s, c) => s + Math.hypot(c.x2 - c.x1, c.y2 - c.y1), 0) / 1000,
    validacion,
  };
}

function resumir(placas, placa, util, disco, refilado) {
  const areaPlaca = placa.largo * placa.ancho;
  const areaPiezas = placas.reduce((s, p) => s + p.piezas.reduce((t, q) => t + q.l * q.w, 0), 0);
  const metrosCorte = placas.reduce((s, p) => s + p.metrosCorte, 0) + (refilado > 0 ? placas.length * 2 * (placa.largo + placa.ancho) / 1000 : 0);
  const cortes = placas.reduce((s, p) => s + p.cortes.length, 0) + (refilado > 0 ? placas.length * 4 : 0);
  return {
    placas: placas.length,
    piezas: placas.reduce((s, p) => s + p.piezas.length, 0),
    aprovechamiento: placas.length ? areaPiezas / (areaPlaca * placas.length) : 0,
    m2Piezas: areaPiezas / 1e6,
    m2Desperdicio: (areaPlaca * placas.length - areaPiezas) / 1e6,
    metrosCorte,
    cortes,
    // Tiempo de máquina estimado: 20 s por corte más el avance a 20 m por minuto.
    minutosMaquina: (cortes * 20) / 60 + metrosCorte / 20,
    retazos: placas.reduce((s, p) => s + p.retazos.length, 0),
    util, disco, refilado,
  };
}
