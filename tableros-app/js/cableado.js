// Cableado del tablero, sin pantalla: cables entre bornes, recorrido por el cablecanal, lista de cables,
// redes (bornes unidos entre sí), numeración, revisión y un cableado PROPUESTO para el enfriador evaporativo.
// Medidas en mm; secciones en mm².
//
// Los cables viven en t.cables = [{ id, de: { item, borne }, a: { item, borne }, seccion, color, tipo, etiqueta }].
// Los que genera cablearPreseleccion() llevan además propuesto: true.
//
// HONESTIDAD: el circuito real del taller no se conoce. Todo lo que arma cablearPreseleccion() es una
// PROPUESTA A VERIFICAR (ver NOTA_PROPUESTA y SUPUESTOS_CABLEADO), y la tabla de secciones es orientativa.
import { CATALOGO_BASE } from './catalogo.js';
import { compDe, fmt } from './layout.js';
import { nuevoId } from './plantillas.js';
import { bornesDe, modeloDe } from './bornes.js';

const EPS = 0.05;
const SEP = '\u0001'; // separa aparato y borne en las claves internas

// ---------------------------------------------------------------------------
// Secciones, colores y tipos
// ---------------------------------------------------------------------------
export const SECCIONES = [0.5, 0.75, 1, 1.5, 2.5, 4, 6, 10, 16, 25, 35];

// Colores AEA / IRAM para instalaciones fijas: fases marrón, negro y rojo; neutro celeste; tierra verde-amarillo.
// El mando es a elección: acá gris para el común y las salidas, y blanco para las entradas del PLC.
export const COLORES = [
  { id: 'marron', nombre: 'Marrón', hex: '#7b4a25', uso: 'Fase R (L1)' },
  { id: 'negro', nombre: 'Negro', hex: '#1d1d1f', uso: 'Fase S (L2)' },
  { id: 'rojo', nombre: 'Rojo', hex: '#d62828', uso: 'Fase T (L3)' },
  { id: 'celeste', nombre: 'Celeste', hex: '#4ea8de', uso: 'Neutro' },
  { id: 'verde-amarillo', nombre: 'Verde-amarillo', hex: '#3fa34d', hex2: '#f2d024', uso: 'Tierra' },
  { id: 'gris', nombre: 'Gris', hex: '#8b949e', uso: 'Mando' },
  { id: 'blanco', nombre: 'Blanco', hex: '#f4f4f0', uso: 'Mando' },
  { id: 'azul', nombre: 'Azul', hex: '#1f4fbf', uso: 'Mando' },
  { id: 'naranja', nombre: 'Naranja', hex: '#f08c00', uso: 'Mando' },
  { id: 'violeta', nombre: 'Violeta', hex: '#7b2cbf', uso: 'Mando' },
  { id: 'amarillo', nombre: 'Amarillo', hex: '#f2c200', uso: 'Mando' },
];

export const TIPOS_DE_CABLE = [
  { id: 'potencia', nombre: 'Potencia' },
  { id: 'neutro', nombre: 'Neutro' },
  { id: 'tierra', nombre: 'Tierra' },
  { id: 'mando', nombre: 'Mando' },
];
const ORDEN_TIPO = TIPOS_DE_CABLE.map((x) => x.id);
const SECCION_POR_TIPO = { potencia: 2.5, neutro: 2.5, tierra: 2.5, mando: 1 };
const COLOR_POR_TIPO = { potencia: 'marron', neutro: 'celeste', tierra: 'verde-amarillo', mando: 'gris' };
const COLOR_FASE = ['marron', 'negro', 'rojo'];

/** mm de cable que se suman en cada extremo para llegar al borne, pelar y poner la puntera. */
export const HOLGURA_POR_EXTREMO = 60;

// Calibre máximo de la protección (A) que admite cada sección de cable de cobre con aislación de PVC dentro
// del cablecanal. Tabla simple y CONSERVADORA, armada de memoria a partir de la tabla 6 de IEC 60204-1
// (método B1, 40 °C: 0,75→8,6 A · 1→10,3 · 1,5→13,5 · 2,5→18,3 · 4→24 · 6→31 · 10→44 · 16→59 · 25→77 · 35→96)
// bajando cada valor al calibre comercial anterior. El de 0,5 mm² es un criterio propio (solo mando).
// A VERIFICAR por el profesional responsable contra la norma vigente (AEA 90364) antes de usarla para decidir.
export const CALIBRE_MAXIMO = [
  { seccion: 0.5, amperes: 2 }, { seccion: 0.75, amperes: 6 }, { seccion: 1, amperes: 10 }, { seccion: 1.5, amperes: 13 },
  { seccion: 2.5, amperes: 16 }, { seccion: 4, amperes: 20 }, { seccion: 6, amperes: 25 }, { seccion: 10, amperes: 40 },
  { seccion: 16, amperes: 50 }, { seccion: 25, amperes: 63 }, { seccion: 35, amperes: 80 },
];

/** Sección más chica (mm²) que admite una protección de esos amperes, según CALIBRE_MAXIMO. null si la tabla no alcanza. */
export function seccionMinima(amperes) {
  const f = CALIBRE_MAXIMO.find((x) => x.amperes >= amperes - 1e-9);
  return f ? f.seccion : null;
}

// ---------------------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------------------
const propia = (o, k) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k);
const texto = (v, max = 40) => String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').slice(0, max);
const rotulo = (s) => String(s == null ? '' : s).toUpperCase().replace(/\s+/g, ' ').trim();
const K = (item, borne) => `${item}${SEP}${borne}`;
// se corta por el ÚLTIMO separador: ningún borne lo lleva, pero el id de un aparato de un archivo roto podría
const itemDeClave = (k) => k.slice(0, k.lastIndexOf(SEP));
const borneDeClave = (k) => k.slice(k.lastIndexOf(SEP) + 1);
const listaCables = (t) => (t && Array.isArray(t.cables) ? t.cables : []);
const esExtremo = (x) => !!x && typeof x === 'object' && typeof x.item === 'string' && typeof x.borne === 'string';
const esCable = (c) => !!c && typeof c === 'object' && esExtremo(c.de) && esExtremo(c.a);
const parDe = (de, a) => [K(de.item, de.borne), K(a.item, a.borne)].sort().join(`${SEP}${SEP}`);
const natural = (a, b) => String(a).localeCompare(String(b), 'es', { numeric: true });
/** Sección en mm² para mostrar, con dos decimales como mucho: 0,75 no puede salir como 0,8. */
const mm2 = (v) => String(Math.round(v * 100) / 100).replace('.', ',');

let BASE = null;
/** Catálogo semilla como objeto por id, para cuando no se pasa el catálogo del usuario. */
function catalogoBase() {
  if (!BASE) {
    BASE = {};
    CATALOGO_BASE.forEach((c) => { BASE[c.id] = c; });
  }
  return BASE;
}

/** Aparato del tablero por id. Solo claves propias: "constructor" o "__proto__" nunca son un aparato. */
function itemDe(t, id) {
  if (!t || !t.items || typeof t.items !== 'object' || !propia(t.items, id) || id in Object.prototype) return null;
  const it = t.items[id];
  return it && typeof it === 'object' ? it : null;
}

const nombreDe = (it, comp) => texto((it && it.etiqueta) || comp.nombre || 'Aparato', 60);

// ---------------------------------------------------------------------------
// Alta, baja y limpieza de cables
// ---------------------------------------------------------------------------
function extremoValidado(t, cat, x, cual) {
  if (!esExtremo(x) || !x.borne) throw new Error(`Falta el ${cual} del cable: hay que indicar el aparato y el borne.`);
  const it = itemDe(t, x.item);
  if (!it) throw new Error(`El aparato de ${cual} del cable no existe en este tablero.`);
  const comp = compDe(cat || catalogoBase(), it.comp);
  const nombre = nombreDe(it, comp);
  if (comp.hueco) throw new Error(`"${nombre}" es una reserva de lugar: no tiene bornes.`);
  // sin el catálogo del usuario no se puede saber qué bornes tiene un componente propio: se acepta el que venga
  const sinFicha = !cat && comp.desconocido;
  const bornes = bornesDe(comp, it);
  const b = bornes.find((y) => y.id === x.borne) || null;
  if (!b && !sinFicha) {
    throw new Error(bornes.length ? `"${nombre}" no tiene un borne "${texto(x.borne, 20)}". Tiene: ${bornes.map((y) => y.id).join(', ')}.` : `"${nombre}" no tiene bornes.`);
  }
  return { item: x.item, borne: x.borne, b, nombre };
}

function tipoSugerido(a, b) {
  const ta = a ? a.tipo : null;
  const tb = b ? b.tipo : null;
  if (ta === 'tierra' || tb === 'tierra') return 'tierra';
  if (ta === 'mando' || tb === 'mando') return 'mando';
  if (ta === 'neutro' && tb === 'neutro') return 'neutro';
  return 'potencia';
}

/**
 * Agrega un cable entre dos bornes y lo devuelve. de y a = { item, borne }.
 * datos (opcional) = { seccion, color, tipo, etiqueta }; lo que falte se completa según el tipo de borne.
 * cat (opcional) = catálogo del usuario; sin él solo se conocen los bornes de los componentes de fábrica.
 * Lanza Error con un texto para mostrar si falta el aparato o el borne, si es el mismo borne o si el cable ya existe.
 */
export function nuevoCable(t, de, a, datos = {}, cat = null) {
  if (!t || typeof t !== 'object') throw new Error('No hay un tablero abierto.');
  const d = datos && typeof datos === 'object' ? datos : {};
  const A = extremoValidado(t, cat, de, 'origen');
  const Z = extremoValidado(t, cat, a, 'destino');
  if (A.item === Z.item && A.borne === Z.borne) throw new Error('Un cable no puede empezar y terminar en el mismo borne.');
  if (!Array.isArray(t.cables)) t.cables = [];
  const par = parDe(A, Z);
  if (t.cables.some((c) => esCable(c) && parDe(c.de, c.a) === par)) throw new Error(`Ya hay un cable entre ${A.nombre} (${A.borne}) y ${Z.nombre} (${Z.borne}).`);

  const tipo = d.tipo != null ? d.tipo : tipoSugerido(A.b, Z.b);
  if (!ORDEN_TIPO.includes(tipo)) throw new Error(`Tipo de cable desconocido: "${texto(tipo, 20)}". Tiene que ser potencia, neutro, tierra o mando.`);
  const seccion = d.seccion != null ? Number(d.seccion) : SECCION_POR_TIPO[tipo];
  if (!Number.isFinite(seccion) || seccion <= 0 || seccion > 1000) throw new Error('La sección del cable tiene que ser un número de mm² mayor que cero.');
  const color = d.color != null ? d.color : COLOR_POR_TIPO[tipo];
  if (!COLORES.some((c) => c.id === color)) throw new Error(`Color de cable desconocido: "${texto(color, 20)}".`);

  const cable = {
    id: nuevoId('c'),
    de: { item: A.item, borne: A.borne },
    a: { item: Z.item, borne: Z.borne },
    seccion, color, tipo, etiqueta: texto(d.etiqueta).trim(),
  };
  if (d.propuesto === true) cable.propuesto = true;
  t.cables.push(cable);
  return cable;
}

/** Saca un cable por id. Devuelve true si estaba. */
export function quitarCable(t, id) {
  const antes = listaCables(t).length;
  if (!antes || typeof id !== 'string' || !id) return false;
  t.cables = t.cables.filter((c) => !(c && c.id === id));
  return t.cables.length < antes;
}

/** Cables que llegan a un aparato (en cualquiera de sus bornes). */
export function cablesDe(t, itemId) {
  return listaCables(t).filter((c) => esCable(c) && (c.de.item === itemId || c.a.item === itemId));
}

/**
 * Saca los cables que quedaron colgando: los de aparatos que ya no existen, los de bornes que el aparato no tiene
 * y los que no se pueden leer. Devuelve cuántos sacó.
 * cat (opcional) = catálogo del usuario; sin él, a los componentes propios solo se les controla que el aparato exista.
 */
export function limpiarCables(t, cat = null) {
  if (!t || typeof t !== 'object') return 0;
  if (t.cables == null) return 0;
  if (!Array.isArray(t.cables)) { t.cables = []; return 0; }
  const sirve = (x) => {
    const it = itemDe(t, x.item);
    if (!it) return false;
    const comp = compDe(cat || catalogoBase(), it.comp);
    if (!cat && comp.desconocido) return true;
    return bornesDe(comp, it).some((b) => b.id === x.borne);
  };
  const antes = t.cables.length;
  t.cables = t.cables.filter((c) => esCable(c) && !(c.de.item === c.a.item && c.de.borne === c.a.borne) && sirve(c.de) && sirve(c.a));
  return antes - t.cables.length;
}

/** Saca todos los cables que generó cablearPreseleccion() y deja los cargados a mano. Devuelve cuántos sacó. */
export function quitarCablesPropuestos(t) {
  const antes = listaCables(t).length;
  if (!antes) return 0;
  t.cables = t.cables.filter((c) => !(c && c.propuesto === true));
  if (!t.cables.some((c) => c && c.propuesto === true)) t.cableadoPropuesto = false;
  return antes - t.cables.length;
}

// ---------------------------------------------------------------------------
// Dónde queda cada borne sobre la placa
// ---------------------------------------------------------------------------
const UBICACIONES = new WeakMap();
function ubicaciones(ev) {
  let m = UBICACIONES.get(ev);
  if (!m) {
    m = new Map();
    ev.rieles.forEach((r) => {
      if (!r || typeof r !== 'object' || !Array.isArray(r.items) || !r.geo) return;
      r.items.forEach((e) => { if (e && typeof e === 'object' && !m.has(e.id)) m.set(e.id, { e, riel: r }); });
    });
    UBICACIONES.set(ev, m);
  }
  return m;
}

/**
 * Posición de un borne sobre la placa, en mm: { x, y, lado, riel } (riel = índice del riel, desde 0).
 * ev = evaluar(t, cat). Devuelve null si el aparato no está en un riel o no tiene ese borne.
 */
export function posicionBorne(ev, cat, itemId, borneId) {
  if (!ev || !Array.isArray(ev.rieles) || typeof itemId !== 'string') return null;
  const u = ubicaciones(ev).get(itemId);
  if (!u || !u.e.it) return null;
  const comp = u.e.comp || compDe(cat || catalogoBase(), u.e.it.comp);
  const b = bornesDe(comp, u.e.it).find((x) => x.id === borneId);
  if (!b) return null;
  const g = u.riel.geo;
  const x = g.x0 + u.e.x + b.x * u.e.ancho;
  const y = b.lado === 'arriba' ? g.yCentro - u.e.alto / 2 : g.yCentro + u.e.alto / 2;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null; // medidas rotas: no hay dónde dibujarlo
  return { x, y, lado: b.lado, riel: u.riel.indice };
}

// ---------------------------------------------------------------------------
// Recorrido por el cablecanal
// ---------------------------------------------------------------------------
const REDES_DE_CANAL = new WeakMap();

/** Ejes de los canales: los horizontales con su altura y los verticales con los horizontales que tocan. */
function redDeCanales(geo) {
  if (!geo || typeof geo !== 'object') return { hs: [], vs: [] };
  let red = REDES_DE_CANAL.get(geo);
  if (red) return red;
  const canales = Array.isArray(geo.canales) ? geo.canales : [];
  const hs = canales.filter((c) => c.tipo === 'h' && c.w > 0 && c.h > 0)
    .map((c) => ({ fila: c.fila, x1: c.x, x2: c.x + c.w, y: c.y + c.h / 2, y1: c.y, y2: c.y + c.h }));
  const vs = [];
  canales.filter((c) => c.tipo === 'v' && c.w > 0 && c.h > 0).forEach((c) => {
    const x = c.x + c.w / 2;
    const cruces = [];
    hs.forEach((h, k) => {
      const pegado = Math.abs(h.y2 - c.y) < 0.5 || Math.abs(h.y1 - (c.y + c.h)) < 0.5;
      if (pegado && x >= h.x1 - 0.5 && x <= h.x2 + 0.5) cruces.push(k);
    });
    if (cruces.length > 1) vs.push({ x, cruces: cruces.sort((a, b) => hs[a].y - hs[b].y) });
  });
  red = { hs, vs };
  REDES_DE_CANAL.set(geo, red);
  return red;
}

/** Punto donde el cable de un borne entra al canal de su lado: el de encima de la fila o el de abajo. */
function entradaACanal(red, p) {
  const fila = p.lado === 'arriba' ? p.riel : p.riel + 1;
  const k = red.hs.findIndex((h) => h.fila === fila);
  if (k < 0) return null;
  const h = red.hs[k];
  return { k, x: Math.min(h.x2, Math.max(h.x1, p.x)), y: h.y };
}

/** Camino más corto entre dos puntos de entrada, siguiendo los ejes de los canales. null si no están comunicados. */
function caminoPorCanales(red, ea, eb) {
  const nodos = [];
  const ady = [];
  const nodo = (x, y, k) => { nodos.push({ x, y, k }); ady.push([]); return nodos.length - 1; };
  const unir = (i, j) => {
    const d = Math.abs(nodos[i].x - nodos[j].x) + Math.abs(nodos[i].y - nodos[j].y);
    ady[i].push([j, d]);
    ady[j].push([i, d]);
  };
  red.vs.forEach((v) => {
    let ant = -1;
    v.cruces.forEach((k) => {
      const i = nodo(v.x, red.hs[k].y, k);
      if (ant >= 0) unir(ant, i);
      ant = i;
    });
  });
  const ia = nodo(ea.x, ea.y, ea.k);
  const ib = nodo(eb.x, eb.y, eb.k);
  red.hs.forEach((h, k) => {
    const enEste = nodos.map((n, i) => i).filter((i) => nodos[i].k === k).sort((p, q) => nodos[p].x - nodos[q].x || p - q);
    for (let i = 1; i < enEste.length; i += 1) unir(enEste[i - 1], enEste[i]);
  });
  const dist = nodos.map(() => Infinity);
  const previo = nodos.map(() => -1);
  const hecho = nodos.map(() => false);
  dist[ia] = 0;
  for (;;) {
    let u = -1;
    for (let i = 0; i < nodos.length; i += 1) if (!hecho[i] && dist[i] < Infinity && (u < 0 || dist[i] < dist[u])) u = i;
    if (u < 0 || u === ib) break;
    hecho[u] = true;
    ady[u].forEach(([v, d]) => { if (dist[u] + d < dist[v]) { dist[v] = dist[u] + d; previo[v] = u; } });
  }
  if (dist[ib] === Infinity) return null;
  const camino = [];
  for (let i = ib; i >= 0; i = previo[i]) camino.push([nodos[i].x, nodos[i].y]);
  return camino.reverse();
}

/** Saca los puntos repetidos y los que quedan en medio de un tramo recto. */
function simplificar(puntos) {
  const igual = (p, q) => Math.abs(p[0] - q[0]) < 1e-6 && Math.abs(p[1] - q[1]) < 1e-6;
  const sinRepetir = puntos.filter((p, i) => i === 0 || !igual(p, puntos[i - 1]));
  const entre = (a, m, b) => (m >= Math.min(a, b) - 1e-6 && m <= Math.max(a, b) + 1e-6);
  const res = [];
  sinRepetir.forEach((p, i) => {
    const ant = res[res.length - 1];
    const sig = sinRepetir[i + 1];
    if (ant && sig) {
      const enX = Math.abs(ant[0] - p[0]) < 1e-6 && Math.abs(p[0] - sig[0]) < 1e-6 && entre(ant[1], p[1], sig[1]);
      const enY = Math.abs(ant[1] - p[1]) < 1e-6 && Math.abs(p[1] - sig[1]) < 1e-6 && entre(ant[0], p[0], sig[0]);
      if (enX || enY) return;
    }
    res.push(p);
  });
  return res;
}

/**
 * Recorrido de un cable: { puntos: [[x, y], ...], largo (mm), directo }.
 * Sale del borne hacia el cablecanal de su lado (el de encima de la fila si el borne está arriba, el de abajo si
 * está abajo), sigue los canales por el camino más corto y entra al borne de destino. Si alguno de los dos bornes
 * no tiene canal de su lado, o los canales no se comunican, va en línea recta y en escuadra, con directo: true.
 * El largo suma opciones.holgura (60 mm si no se indica) por cada extremo.
 * Si alguno de los dos aparatos no está en un riel no hay recorrido: puntos vacío, largo 0 y sinUbicar: true.
 */
export function rutaDeCable(t, ev, cat, cable, opciones = {}) {
  const pedida = opciones && Number(opciones.holgura);
  const holgura = Number.isFinite(pedida) && pedida >= 0 && opciones.holgura != null ? pedida : HOLGURA_POR_EXTREMO;
  const pa = esCable(cable) ? posicionBorne(ev, cat, cable.de.item, cable.de.borne) : null;
  const pb = esCable(cable) ? posicionBorne(ev, cat, cable.a.item, cable.a.borne) : null;
  if (!pa || !pb) return { puntos: [], largo: 0, directo: true, sinUbicar: true };
  const red = redDeCanales(ev.geo);
  const ea = entradaACanal(red, pa);
  const eb = entradaACanal(red, pb);
  let puntos = null;
  if (ea && eb) {
    const medio = caminoPorCanales(red, ea, eb);
    if (medio) puntos = [[pa.x, pa.y], [pa.x, ea.y], ...medio, [pb.x, eb.y], [pb.x, pb.y]];
  }
  const directo = !puntos;
  if (directo) puntos = [[pa.x, pa.y], [pa.x, pb.y], [pb.x, pb.y]];
  let largo = 2 * holgura;
  for (let i = 1; i < puntos.length; i += 1) largo += Math.abs(puntos[i][0] - puntos[i - 1][0]) + Math.abs(puntos[i][1] - puntos[i - 1][1]);
  return { puntos: simplificar(puntos), largo, directo };
}

// ---------------------------------------------------------------------------
// Lista de cables y resumen para comprar
// ---------------------------------------------------------------------------
/**
 * Lista de cables para cortar: [{ cable, de: { item, etiqueta, borne, riel }, a: {...}, largo, largoCorte, directo, sinUbicar }].
 * riel = índice del riel (desde 0) o null si el aparato no está ubicado. largoCorte = largo redondeado hacia arriba a 10 mm.
 * Un cable con algún aparato sin ubicar sale con largo 0 y sinUbicar: true.
 * Orden estable: por tipo (potencia, neutro, tierra, mando), etiqueta, origen y destino.
 */
export function listaDeCables(t, ev, cat, opciones = {}) {
  const c = cat || catalogoBase();
  const extremo = (x) => {
    const it = itemDe(t, x.item);
    const p = posicionBorne(ev, cat, x.item, x.borne);
    return { item: x.item, etiqueta: it ? nombreDe(it, compDe(c, it.comp)) : '?', borne: x.borne, riel: p ? p.riel : null };
  };
  const filas = listaCables(t).filter(esCable).map((cable, orden) => {
    const r = rutaDeCable(t, ev, cat, cable, opciones);
    return {
      cable, de: extremo(cable.de), a: extremo(cable.a),
      largo: r.largo, largoCorte: Math.ceil((r.largo - 1e-6) / 10) * 10 || 0,
      directo: r.directo, sinUbicar: !!r.sinUbicar, orden,
    };
  });
  const tipo = (f) => { const k = ORDEN_TIPO.indexOf(f.cable.tipo); return k < 0 ? ORDEN_TIPO.length : k; };
  filas.sort((p, q) => tipo(p) - tipo(q) || natural(p.cable.etiqueta || '', q.cable.etiqueta || '')
    || natural(p.de.etiqueta, q.de.etiqueta) || natural(p.de.borne, q.de.borne)
    || natural(p.a.etiqueta, q.a.etiqueta) || natural(p.a.borne, q.a.borne) || p.orden - q.orden);
  filas.forEach((f) => { delete f.orden; });
  return filas;
}

/**
 * Cable a comprar, por sección y color: [{ seccion, color, cantidad, metros, sinLargo }].
 * lista = listaDeCables(...); cantidadTableros = cuántos tableros iguales se arman.
 * sinLargo = cuántos de esos cables no tienen largo (algún aparato sin ubicar en un riel): sus metros NO están sumados.
 */
export function resumenDeCables(lista, cantidadTableros = 1) {
  const pedidos = Math.round(Number(cantidadTableros));
  const veces = Number.isFinite(pedidos) ? Math.max(1, Math.min(100000, pedidos)) : 1;
  const grupos = new Map();
  (Array.isArray(lista) ? lista : []).forEach((f) => {
    if (!f || !f.cable) return;
    const s = Number(f.cable.seccion);
    const seccion = Number.isFinite(s) && s > 0 ? s : 0;
    const color = typeof f.cable.color === 'string' ? f.cable.color : '';
    const k = `${seccion}|${color}`;
    const g = grupos.get(k) || { seccion, color, cantidad: 0, mm: 0, sinLargo: 0 };
    const largo = Number(f.largoCorte);
    g.cantidad += veces;
    if (Number.isFinite(largo) && largo > 0) g.mm += largo * veces;
    else g.sinLargo += veces;
    grupos.set(k, g);
  });
  const ordenColor = (id) => { const k = COLORES.findIndex((c) => c.id === id); return k < 0 ? COLORES.length : k; };
  return [...grupos.values()]
    .sort((a, b) => b.seccion - a.seccion || ordenColor(a.color) - ordenColor(b.color) || natural(a.color, b.color))
    .map((g) => ({ seccion: g.seccion, color: g.color, cantidad: g.cantidad, metros: Math.round(g.mm) / 1000, sinLargo: g.sinLargo }));
}

// ---------------------------------------------------------------------------
// Lectura del tablero para las cuentas eléctricas
// ---------------------------------------------------------------------------
function crearUnion() {
  const padre = new Map();
  const raiz = (k) => {
    if (!padre.has(k)) { padre.set(k, k); return k; }
    let r = k;
    while (padre.get(r) !== r) r = padre.get(r);
    let x = k;
    while (padre.get(x) !== r) { const s = padre.get(x); padre.set(x, r); x = s; }
    return r;
  };
  const unir = (a, b) => { const ra = raiz(a); const rb = raiz(b); if (ra !== rb) padre.set(rb, ra); return ra; };
  return { raiz, unir, claves: () => [...padre.keys()] };
}

/** Aparatos con su modelo y cables separados en válidos y rotos. */
function contexto(t, cat) {
  const c = cat || catalogoBase();
  const aparatos = new Map();
  if (t && t.items && typeof t.items === 'object') {
    Object.keys(t.items).forEach((id) => {
      const it = itemDe(t, id);
      if (!it) return;
      const comp = compDe(c, it.comp);
      const bornes = bornesDe(comp, it);
      const porId = new Map();
      bornes.forEach((b) => porId.set(b.id, b));
      aparatos.set(id, { id, it, comp, modelo: modeloDe(comp), bornes, porId, nombre: nombreDe(it, comp) });
    });
  }
  const validos = [];
  const rotos = [];
  listaCables(t).forEach((cable) => {
    const roto = (texto_, item = null, borne = null) => rotos.push({ cable, texto: texto_, item, borne });
    if (!esCable(cable)) { roto('Hay un cable que no se puede leer. Usá "limpiar cables" para sacarlo.'); return; }
    for (const [x, cual] of [[cable.de, 'origen'], [cable.a, 'destino']]) {
      const ap = aparatos.get(x.item);
      if (!ap) { roto(`El aparato de ${cual} de este cable ya no existe.`); return; }
      if (!ap.porId.has(x.borne)) { roto(`"${ap.nombre}" no tiene un borne "${texto(x.borne, 20)}".`, ap.id, null); return; }
    }
    if (cable.de.item === cable.a.item && cable.de.borne === cable.a.borne) { roto('Este cable empieza y termina en el mismo borne.', cable.de.item, cable.de.borne); return; }
    validos.push({ cable, ka: K(cable.de.item, cable.de.borne), kb: K(cable.a.item, cable.a.borne) });
  });
  return { aparatos, validos, rotos };
}

const unirPuentes = (u, ap) => ap.modelo.puentes.forEach((g) => { for (let i = 1; i < g.length; i += 1) u.unir(K(ap.id, g[0]), K(ap.id, g[i])); });

/** Redes del contexto: bornes unidos por cables y por puentes permanentes. Cada red con sus cables (objetos). */
function redesDe(ctx) {
  const u = crearUnion();
  ctx.aparatos.forEach((ap) => unirPuentes(u, ap));
  ctx.validos.forEach((v) => u.unir(v.ka, v.kb));
  const porRaiz = new Map();
  const redes = [];
  ctx.validos.forEach((v) => {
    const r = u.raiz(v.ka);
    let red = porRaiz.get(r);
    if (!red) {
      red = { claves: new Set(), cables: [] };
      porRaiz.set(r, red);
      redes.push(red);
    }
    red.cables.push(v.cable);
    red.claves.add(v.ka);
    red.claves.add(v.kb);
  });
  // los bornes que solo llegan por un puente (el otro lado de un borne de paso, el resto de una barra)
  u.claves().forEach((k) => { const red = porRaiz.get(u.raiz(k)); if (red) red.claves.add(k); });
  return redes;
}

/**
 * Redes: grupos de bornes que quedan unidos entre sí por cables y por los puentes permanentes de los aparatos
 * (barras de un bloque de distribución, barra de tierra, los dos lados de un borne de paso).
 * Los polos de térmicas y contactores NO unen: antes y después de un polo son redes distintas.
 * Devuelve [{ id, bornes: [{ item, borne }], cables: [ids] }], en el orden del primer cable de cada red.
 */
export function redes(t, cat) {
  return redesDe(contexto(t, cat)).map((red, i) => ({
    id: `red${i + 1}`,
    bornes: [...red.claves].map((k) => ({ item: itemDeClave(k), borne: borneDeClave(k) })),
    cables: red.cables.map((c) => c.id),
  }));
}

/**
 * Numera los cables: todos los de una misma red quedan con la misma etiqueta. Devuelve cuántas etiquetas cambió.
 * - Una red que ya tiene una marca propia (no numérica, como PQ1-S1 o R) la conserva y la extiende a todos sus cables.
 * - Una red que ya tiene número lo conserva si no lo usa otra red anterior; las demás reciben el primer número libre.
 * Llamarla dos veces seguidas no cambia nada la segunda vez.
 * opciones.soloNumeros = true pisa también las marcas propias.
 */
export function numerarCables(t, cat, opciones = {}) {
  const soloNumeros = !!(opciones && opciones.soloNumeros);
  const lasRedes = redesDe(contexto(t, cat));
  const esNumero = (s) => /^\d{1,6}$/.test(s);
  const marca = (c) => texto(c.etiqueta).trim();
  const usados = new Set();
  const destino = new Map();
  lasRedes.forEach((red) => {
    const marcas = red.cables.map(marca);
    if (!soloNumeros) {
      const propia_ = marcas.find((m) => m && !esNumero(m));
      if (propia_) { destino.set(red, propia_); return; }
    }
    const num = marcas.find((m) => esNumero(m) && !usados.has(String(Number(m))));
    if (num) { const n = String(Number(num)); usados.add(n); destino.set(red, n); }
  });
  let n = 1;
  lasRedes.forEach((red) => {
    if (destino.has(red)) return;
    while (usados.has(String(n))) n += 1;
    usados.add(String(n));
    destino.set(red, String(n));
  });
  let cambios = 0;
  lasRedes.forEach((red) => {
    const nueva = destino.get(red);
    red.cables.forEach((c) => { if (c.etiqueta !== nueva) { c.etiqueta = nueva; cambios += 1; } });
  });
  return cambios;
}

// ---------------------------------------------------------------------------
// Revisión del cableado
// ---------------------------------------------------------------------------
const M_R = 1;
const M_S = 2;
const M_T = 4;
const M_N = 8;
const M_PE = 16;
const M_FASES = M_R | M_S | M_T;
const NOMBRE_IDENTIDAD = [[M_R, 'la fase R'], [M_S, 'la fase S'], [M_T, 'la fase T'], [M_N, 'el neutro'], [M_PE, 'la tierra']];
const PROTECCIONES = new Set(['interruptor', 'diferencial', 'guardamotor']);
const CON_CALIBRE = new Set(['interruptor', 'guardamotor']);
const TIPO_CONFIABLE = new Set(['interruptor', 'diferencial', 'guardamotor', 'distribuidor', 'logo']);

/** Qué conductor de la acometida es un borne, si se sabe: los bornes sueltos rotulados R, S, T o N y todo borne de tierra. */
function identidadDe(ap, borne) {
  if (borne.tipo === 'tierra') return M_PE;
  if (ap.modelo.clase !== 'paso' || ap.bornes.length > 2) return 0;
  const e = rotulo(ap.it.etiqueta);
  if (e === 'R' || e === 'L1') return M_R;
  if (e === 'S' || e === 'L2') return M_S;
  if (e === 'T' || e === 'L3') return M_T;
  if (e === 'N' || e === 'NEUTRO') return M_N;
  return 0;
}

const nombresDe = (mascara) => {
  const ns = NOMBRE_IDENTIDAD.filter(([m]) => mascara & m).map(([, n]) => n);
  return ns.length > 1 ? `${ns.slice(0, -1).join(', ')} y ${ns[ns.length - 1]}` : ns[0] || '';
};

/**
 * Busca cortocircuitos agregando los cables de a uno sobre lo que ya une cada aparato por dentro.
 * alcance 1 = puentes y protecciones cerradas; 2 = también los contactores cerrados; 3 = también los contactos.
 * Cada par (por ejemplo fase R con neutro) se informa una sola vez, en el cable que lo cierra.
 */
function buscarCortos(ctx, alcance, informados, salida) {
  const u = crearUnion();
  ctx.aparatos.forEach((ap) => {
    const m = ap.modelo;
    unirPuentes(u, ap);
    if (alcance >= 2 || PROTECCIONES.has(m.clase)) m.polos.forEach(([a, b]) => u.unir(K(ap.id, a), K(ap.id, b)));
    if (alcance >= 3) {
      m.contactos.forEach((c) => {
        if (c.na) u.unir(K(ap.id, c.comun), K(ap.id, c.na));
        if (c.nc) u.unir(K(ap.id, c.comun), K(ap.id, c.nc));
      });
      m.salidas.forEach(([a, b]) => u.unir(K(ap.id, a), K(ap.id, b)));
    }
  });
  const mascara = new Map();
  ctx.aparatos.forEach((ap) => ap.bornes.forEach((b) => {
    const id = identidadDe(ap, b);
    if (!id) return;
    const r = u.raiz(K(ap.id, b.id));
    mascara.set(r, (mascara.get(r) || 0) | id);
  }));
  const gravedad = (par) => {
    const fases = par & M_FASES;
    const dosFases = fases !== 0 && (fases & (fases - 1)) !== 0;
    if (dosFases) return alcance === 1 ? 'error' : alcance === 2 ? 'aviso' : null;
    if (fases) return alcance <= 2 ? 'error' : 'aviso';
    return alcance <= 2 ? 'aviso' : null; // neutro con tierra
  };
  ctx.validos.forEach((v) => {
    const ra = u.raiz(v.ka);
    const rb = u.raiz(v.kb);
    if (ra === rb) return;
    const ma = mascara.get(ra) || 0;
    const mb = mascara.get(rb) || 0;
    const r = u.unir(v.ka, v.kb);
    mascara.delete(ra);
    mascara.delete(rb);
    if (ma | mb) mascara.set(r, ma | mb);
    if (!ma || !mb) return;
    let nivel = null;
    let soloNeutroTierra = true;
    NOMBRE_IDENTIDAD.forEach(([i]) => NOMBRE_IDENTIDAD.forEach(([j]) => {
      if (i === j || !(ma & i) || !(mb & j)) return;
      const par = i | j;
      if (informados.has(par)) return;
      const g = gravedad(par);
      if (!g) return;
      informados.add(par);
      if (par & M_FASES) soloNeutroTierra = false;
      if (g === 'error' || !nivel) nivel = g;
    }));
    if (!nivel) return;
    const que = `une ${nombresDe(ma)} con ${nombresDe(mb)}`;
    let txt;
    if (soloNeutroTierra) txt = 'Este cable une el neutro con la tierra. Revisalo: después del diferencial no se tienen que tocar.';
    else if (alcance === 1) txt = `Cortocircuito: este cable ${que}.`;
    else if (alcance === 2 && nivel === 'error') txt = `Cortocircuito cuando cierran los contactores: este cable ${que}.`;
    else if (alcance === 2) txt = `Si todos los contactores cierran a la vez, este cable ${que}. Revisá que no puedan cerrar juntos.`;
    else txt = `Posible cortocircuito cuando cierra un contacto: este cable ${que}.`;
    salida.push({ nivel, texto: txt, item: v.cable.de.item, borne: v.cable.de.borne, cable: v.cable.id });
  });
  return { u, mascara };
}

/**
 * Para cada cable, cuántos amperes puede llegar a llevar: lo que deja pasar la protección que tiene aguas arriba
 * o, si es menos, lo que suman las protecciones que alimenta. Devuelve Map(cable -> { amperes, arriba, abajo }).
 * Solo se puede saber en los cables que llegan desde los bornes de acometida rotulados R, S, T o N.
 */
function analizarCorrientes(ctx) {
  const u = crearUnion();
  ctx.aparatos.forEach((ap) => { ap.bornes.forEach((b) => u.raiz(K(ap.id, b.id))); unirPuentes(u, ap); });
  ctx.validos.forEach((v) => u.unir(v.ka, v.kb));
  const agregarA = (mapa, k, v) => { const l = mapa.get(k); if (l) l.push(v); else mapa.set(k, [v]); };
  const miembros = new Map();
  u.claves().forEach((k) => agregarA(miembros, u.raiz(k), k));
  const cablesDeRed = new Map();
  ctx.validos.forEach((v) => agregarA(cablesDeRed, u.raiz(v.ka), v));
  const puentesDeRed = new Map();
  // por dónde sigue la corriente dentro de cada aparato: polos (con el calibre si es una protección) y contactos
  const enlaces = new Map();
  const enlazar = (ka, kb, calibre, polo) => {
    agregarA(enlaces, ka, { a: kb, calibre, polo });
    agregarA(enlaces, kb, { a: ka, calibre, polo });
  };
  ctx.aparatos.forEach((ap) => {
    const m = ap.modelo;
    m.puentes.forEach((g) => { for (let i = 1; i < g.length; i += 1) agregarA(puentesDeRed, u.raiz(K(ap.id, g[0])), [K(ap.id, g[i - 1]), K(ap.id, g[i])]); });
    const calibre = CON_CALIBRE.has(m.clase) && m.calibre > 0 ? m.calibre : null;
    m.polos.forEach(([a, b]) => enlazar(K(ap.id, a), K(ap.id, b), calibre, true));
    m.contactos.forEach((c) => {
      if (c.na) enlazar(K(ap.id, c.comun), K(ap.id, c.na), null, false);
      if (c.nc) enlazar(K(ap.id, c.comun), K(ap.id, c.nc), null, false);
    });
    m.salidas.forEach(([a, b]) => enlazar(K(ap.id, a), K(ap.id, b), null, false));
  });

  // se avanza desde la acometida, red por red: profundidad, protección más cercana aguas arriba y por dónde entra
  const prof = new Map();
  const arriba = new Map();
  const entradas = new Map();
  const cola = [];
  ctx.aparatos.forEach((ap) => ap.bornes.forEach((b) => {
    const id = identidadDe(ap, b);
    if (!id || id === M_PE) return;
    const k = K(ap.id, b.id);
    const r = u.raiz(k);
    if (!prof.has(r)) { prof.set(r, 0); arriba.set(r, Infinity); entradas.set(r, new Set()); cola.push(r); }
    entradas.get(r).add(k);
  }));
  for (let i = 0; i < cola.length; i += 1) {
    const r = cola[i];
    (miembros.get(r) || []).forEach((k) => (enlaces.get(k) || []).forEach((e) => {
      const r2 = u.raiz(e.a);
      if (r2 === r) return;
      const cal = e.calibre != null ? e.calibre : arriba.get(r);
      if (!prof.has(r2)) {
        prof.set(r2, prof.get(r) + 1);
        arriba.set(r2, cal);
        entradas.set(r2, new Set([e.a]));
        cola.push(r2);
      } else if (prof.get(r2) === prof.get(r) + 1) {
        entradas.get(r2).add(e.a);
        if (cal > arriba.get(r2)) arriba.set(r2, cal);
      }
    }));
  }

  // dentro de cada red, lo que suman las protecciones que cuelgan de cada cable (solo si la red es un árbol)
  const memo = new Map();
  const abiertas = new Set();
  const demanda = (r) => {
    if (memo.has(r)) return memo.get(r);
    if (abiertas.has(r)) return null;
    abiertas.add(r);
    let res = null;
    const E = entradas.get(r);
    const nodos = miembros.get(r) || [];
    const unicaEntrada = E && E.size > 0 && new Set([...E].map(itemDeClave)).size === 1
      && (E.size === 1 || ctx.aparatos.get(itemDeClave([...E][0])).modelo.clase === 'paso');
    if (unicaEntrada) {
      const ady = new Map();
      nodos.forEach((k) => ady.set(k, []));
      let aristas = 0;
      const arista = (a, b, cable) => { ady.get(a).push({ k: b, cable }); ady.get(b).push({ k: a, cable }); aristas += 1; };
      (cablesDeRed.get(r) || []).forEach((v) => arista(v.ka, v.kb, v.cable));
      (puentesDeRed.get(r) || []).forEach(([a, b]) => arista(a, b, null));
      if (aristas === nodos.length - 1) {
        const propio = (k) => {
          if (E.has(k)) return 0;
          if (ctx.aparatos.get(itemDeClave(k)).modelo.clase === 'distribuidor') return 0;
          let suma = 0;
          let sigue = false;
          (enlaces.get(k) || []).forEach((e) => {
            const r2 = u.raiz(e.a);
            if (r2 === r) return;
            sigue = true;
            if (!e.polo || !(prof.get(r2) > prof.get(r))) { suma = Infinity; return; }
            if (e.calibre != null) { suma += e.calibre; return; }
            const d = demanda(r2);
            suma += d && d.total > 0 ? d.total : Infinity;
          });
          return sigue ? suma : Infinity; // un borne del que no se sabe qué cuelga (una carga, un borne de salida)
        };
        const porCable = new Map();
        const vistos = new Set();
        const bajar = (k) => {
          vistos.add(k);
          let s = propio(k);
          ady.get(k).forEach((x) => {
            if (vistos.has(x.k)) return;
            const sub = bajar(x.k);
            if (x.cable) porCable.set(x.cable, sub);
            s += sub;
          });
          return s;
        };
        res = { total: bajar([...E][0]), porCable };
      }
    }
    abiertas.delete(r);
    memo.set(r, res);
    return res;
  };

  const resultado = new Map();
  ctx.validos.forEach((v) => {
    const r = u.raiz(v.ka);
    if (!prof.has(r)) return;
    const U = arriba.get(r);
    const d = demanda(r);
    const sub = d && d.porCable.has(v.cable) ? d.porCable.get(v.cable) : Infinity;
    const D = sub > 0 ? sub : Infinity; // si todavía no cuelga nada, no se sabe
    const amperes = Math.min(U, D);
    if (Number.isFinite(amperes) && amperes > 0) resultado.set(v.cable, { amperes, arriba: U, abajo: D });
  });
  return resultado;
}

/**
 * Revisa el cableado. Devuelve [{ nivel: 'error'|'aviso', texto, item, borne, cable }] (lo que no aplica va en null),
 * con los errores primero.
 * Errores: cable a un aparato o borne que no existe; cortocircuito (una fase unida al neutro, a la tierra o a otra fase,
 *   directamente o a través de térmicas y contactores cerrados).
 * Avisos: más de dos cables en un borne; aparato con parte de sus bornes de potencia sin conectar; sección menor a la
 *   que pide la tabla CALIBRE_MAXIMO para lo que el cable puede llegar a llevar; cable repetido; color de tierra mal
 *   usado; neutro unido a tierra; posible cortocircuito al cerrar un contacto.
 * Los cortocircuitos a través de varios aparatos y las secciones solo se pueden revisar si el tablero tiene los bornes
 * de acometida rotulados R, S, T, N. Sin ellos se revisa cable por cable: fase con tierra, neutro con tierra y, entre
 * térmicas, diferencial, guardamotor, bloque de distribución y PLC de fábrica, fase con neutro.
 */
export function revisarCableado(t, cat) {
  const ctx = contexto(t, cat);
  const res = [];
  const sumar = (nivel, txt, item = null, borne = null, cable = null) => res.push({ nivel, texto: txt, item, borne, cable });

  ctx.rotos.forEach((r) => sumar('error', r.texto, r.item, r.borne, r.cable && typeof r.cable === 'object' && r.cable.id != null ? r.cable.id : null));

  // cortocircuitos, de lo más seguro a lo más condicional
  const informados = new Set();
  const cortos = [];
  buscarCortos(ctx, 1, informados, cortos);
  const conPolos = buscarCortos(ctx, 2, informados, cortos);
  buscarCortos(ctx, 3, informados, cortos);
  cortos.forEach((c) => res.push(c));

  // Lo que se ve en el cable mismo, aunque el tablero no tenga los bornes de acometida rotulados: un cable que va
  // de un borne de fase a uno de tierra, o de uno de fase a uno de neutro. Lo segundo solo se mira entre aparatos
  // cuyos bornes se conocen bien (térmicas, diferencial, guardamotor, bloque de distribución y PLC de fábrica): en un
  // contactor o en un borne de paso, un polo "de fase" puede llevar el neutro sin que esté mal.
  const yaInformado = new Set(cortos.map((c) => c.cable));
  ctx.validos.forEach((v) => {
    if (yaInformado.has(v.cable.id)) return;
    const extremos = [v.cable.de, v.cable.a].map((x) => { const ap = ctx.aparatos.get(x.item); return { ap, b: ap.porId.get(x.borne) }; });
    const con = (tipo) => extremos.find((e) => e.b.tipo === tipo) || null;
    const f = con('fase');
    const n = con('neutro');
    const pe = con('tierra');
    const donde = (e) => `"${e.ap.nombre}" (borne ${e.b.id})`;
    const confiable = (e) => TIPO_CONFIABLE.has(e.ap.modelo.clase) && !e.ap.modelo.respaldo;
    if (pe && f) sumar('error', `Cortocircuito: este cable une un borne de fase de ${donde(f)} con la tierra de ${donde(pe)}.`, v.cable.de.item, v.cable.de.borne, v.cable.id);
    else if (pe && n) sumar('aviso', `Este cable une el neutro de ${donde(n)} con la tierra de ${donde(pe)}. Revisalo: después del diferencial no se tienen que tocar.`, v.cable.de.item, v.cable.de.borne, v.cable.id);
    else if (f && n && confiable(f) && confiable(n)) sumar('error', `Cortocircuito: este cable une un borne de fase de ${donde(f)} con el neutro de ${donde(n)}.`, v.cable.de.item, v.cable.de.borne, v.cable.id);
  });

  // cables repetidos y cuántos cables llegan a cada borne
  const pares = new Set();
  const cuenta = new Map();
  ctx.validos.forEach((v) => {
    const par = parDe(v.cable.de, v.cable.a);
    if (pares.has(par)) sumar('aviso', 'Este cable está repetido: ya hay otro entre los mismos dos bornes.', v.cable.de.item, v.cable.de.borne, v.cable.id);
    pares.add(par);
    cuenta.set(v.ka, (cuenta.get(v.ka) || 0) + 1);
    cuenta.set(v.kb, (cuenta.get(v.kb) || 0) + 1);
  });
  cuenta.forEach((n, k) => {
    if (n <= 2) return;
    const ap = ctx.aparatos.get(itemDeClave(k));
    sumar('aviso', `"${ap.nombre}" tiene ${n} cables en el borne ${borneDeClave(k)}: en un borne entran dos como mucho. Repartí con un borne de reparto o un peine.`, ap.id, borneDeClave(k));
  });

  // aparatos con la potencia cableada a medias
  ctx.aparatos.forEach((ap) => {
    const potencia = [];
    ap.modelo.polos.forEach((p) => p.forEach((b) => { if (!potencia.includes(b)) potencia.push(b); }));
    if (!potencia.length) return;
    const libres = potencia.filter((b) => !cuenta.has(K(ap.id, b)));
    if (!libres.length || libres.length === potencia.length) return;
    sumar('aviso', `"${ap.nombre}" quedó cableado a medias: ${libres.length === 1 ? 'falta conectar el borne' : 'faltan conectar los bornes'} ${libres.join(', ')}.`, ap.id, libres[0]);
  });

  // sección contra lo que el cable puede llegar a llevar
  analizarCorrientes(ctx).forEach((d, cable) => {
    const pide = seccionMinima(d.amperes);
    const tiene = Number(cable.seccion);
    if (pide == null || !(tiene > 0) || tiene >= pide - 1e-9) return;
    const motivo = d.abajo < d.arriba ? `las protecciones que alimenta suman ${fmt(d.amperes)} A` : `la protección que tiene aguas arriba es de ${fmt(d.amperes)} A`;
    sumar('aviso', `Sección chica: este cable es de ${mm2(tiene)} mm² y ${motivo}. La tabla pide al menos ${mm2(pide)} mm².`, cable.de.item, cable.de.borne, cable.id);
  });

  // el verde-amarillo es solo para la tierra, y la tierra va solo en verde-amarillo
  ctx.validos.forEach((v) => {
    const m = conPolos.mascara.get(conPolos.u.raiz(v.ka)) || 0;
    if (!m) return;
    if (m === M_PE && v.cable.color !== 'verde-amarillo') sumar('aviso', 'Este cable es de tierra: tiene que ser verde-amarillo.', v.cable.de.item, v.cable.de.borne, v.cable.id);
    else if (!(m & M_PE) && v.cable.color === 'verde-amarillo') sumar('aviso', 'El verde-amarillo es solo para la tierra: este cable lleva fase o neutro.', v.cable.de.item, v.cable.de.borne, v.cable.id);
  });

  return res.filter((x) => x.nivel === 'error').concat(res.filter((x) => x.nivel !== 'error'));
}

// ---------------------------------------------------------------------------
// Cableado PROPUESTO para la preselección "enfriador"
// ---------------------------------------------------------------------------
export const NOTA_PROPUESTA = 'Cableado PROPUESTO, a verificar por el taller: se armó con lo que se ve en las fotos y con criterios habituales, no con el esquema real. Revisalo cable por cable antes de usarlo.';

/**
 * Qué señal va a cada entrada del LOGO!. Las dos son propuestas a verificar:
 * - propuesta: la que usa el programa de ejemplo de la app (I1 marcha, I2 nivel, I3 falla del soplador, I4 pedido de frío).
 * - relevamiento: la que se deduce de los marcadores de cable de las fotos (PE1-GMS, PE2-GMB, PE3-AG, PE5, PE6, PE7, PE8-T).
 * Las salidas son las mismas en las dos: Q1 soplador, Q2 bomba, Q3 drenaje, Q4 alarma.
 */
export const ASIGNACIONES_LOGO = {
  propuesta: {
    id: 'propuesta', nombre: 'Propuesta de la app', aVerificar: true,
    entradas: [
      { numero: 1, senal: 'marcha', sigla: 'M', comun: true, nombre: 'Marcha (contacto del Shelly o llave de marcha)' },
      { numero: 2, senal: 'nivel', sigla: 'AG', comun: false, nombre: 'Nivel de agua correcto (contacto del controlador de nivel)' },
      { numero: 3, senal: 'fallaSoplador', sigla: 'GMS', comun: false, nombre: 'Falla del soplador (auxiliar 21-22 del guardamotor: prendida = guardamotor abierto)' },
      { numero: 4, senal: 'frio', sigla: 'T', comun: true, nombre: 'Pedido de frío (contacto del controlador de temperatura)' },
    ],
  },
  relevamiento: {
    id: 'relevamiento', nombre: 'Como en las fotos del tablero de 5 unidades', aVerificar: true,
    entradas: [
      { numero: 1, senal: 'fallaSoplador', sigla: 'GMS', comun: false, nombre: 'Auxiliar 21-22 del guardamotor del soplador' },
      { numero: 2, senal: 'protector', sigla: 'GMB', comun: false, nombre: 'Salida del protector de la bomba' },
      { numero: 3, senal: 'nivel', sigla: 'AG', comun: false, nombre: 'Contacto del controlador de nivel' },
      { numero: 5, senal: 'marchaSoplador', sigla: '⊗S', comun: false, nombre: 'Auxiliar 13-14 del contactor del soplador' },
      { numero: 6, senal: 'marchaBomba', sigla: '⊗B', comun: false, nombre: 'Auxiliar 13-14 del contactor de la bomba' },
      { numero: 7, senal: 'drenaje', sigla: '⊗D', comun: false, nombre: 'Segundo contacto del relé de drenaje' },
      { numero: 8, senal: 'frioYMarcha', sigla: 'T', comun: true, unidades: true, nombre: 'Señal común: pasa por el controlador de temperatura y por el Shelly' },
    ],
  },
};
const SALIDAS_LOGO = [
  { numero: 1, sigla: 'S', comun: false, nombre: 'Contactor del soplador (pasando por el auxiliar 13-14 del guardamotor)' },
  { numero: 2, sigla: 'B', comun: false, nombre: 'Contactor de la bomba' },
  { numero: 3, sigla: 'D', comun: false, nombre: 'Relé de drenaje' },
  { numero: 4, sigla: 'A', comun: true, nombre: 'Relé de alarma (uno para todo el tablero)' },
];
Object.keys(ASIGNACIONES_LOGO).forEach((k) => { ASIGNACIONES_LOGO[k].salidas = SALIDAS_LOGO; });

/** Supuestos del cableado propuesto, para mostrar junto al diagrama. Ninguno está confirmado con un tablero real. */
export const SUPUESTOS_CABLEADO = [
  'La acometida entra por los bornes R, S, T y N, pasa por la térmica general, después por el diferencial y llega al bloque de distribución. En el tablero de 2 unidades de las fotos el diferencial va primero.',
  'Se supone un bloque de distribución de 4 barras con una entrada y seis salidas por barra.',
  'El reparto va en cadena, de un aparato al siguiente y con dos cables por borne como mucho, porque en las fotos no hay peines. La sección de cada cadena se eligió para lo que suman las térmicas que alimenta, con la tabla CALIBRE_MAXIMO.',
  'Sopladores: bloque de distribución, guardamotor, contactor y bornes 1, 2 y 3 de la unidad, en 2,5 mm². Los guardamotores se alimentan en cadenas de hasta 4.',
  'Bombas: repartidas de a dos por fase (1 y 2 en R, 3 y 4 en S, 5 y 6 en T, y vuelve a empezar), como se ve en el tablero de 5 unidades. Térmica, protector, contactor y bornes 5 y 6.',
  'El contactor de la bomba corta la fase con un polo y el neutro con los otros dos en serie, para que no quede ningún borne de potencia libre.',
  'Drenaje: las térmicas de drenaje (y la de alarma, si está) cuelgan de la fase S. El relé manda la fase al borne 8 (abre) cuando está accionado y al borne 7 (cierra) cuando está en reposo; el borne 9 es el neutro.',
  'Mando: sale de la fase R y del neutro, pasa por la térmica MANDO y alimenta todos los PLC, el común de sus salidas y los controladores.',
  'Control de fases: la térmica FASES alimenta el relé de control de fases; su contacto 13-14 acciona el contactor CONT., que corta la fase y el neutro del mando.',
  'Salidas del PLC: Q1 pasa por el auxiliar 13-14 del guardamotor antes de la bobina del contactor del soplador (así se ve en las fotos); Q2 va a la bobina del contactor de la bomba; Q3 a la del relé de drenaje; las Q4 de todos los PLC van juntas a la bobina del relé de alarma.',
  'Entradas del PLC: I1 marcha (contacto del Shelly), I2 nivel de agua, I3 falla del soplador (auxiliar 21-22 del guardamotor) e I4 pedido de frío (contacto del controlador de temperatura, común a todas las unidades). En las fotos las entradas parecen usarse de otra manera: está disponible como asignación "relevamiento".',
  'Colores: fases marrón, negro y rojo; neutro celeste; tierra verde-amarillo; mando gris; entradas del PLC en blanco; electrodos en amarillo. En las fotos el taller usa otros colores de fase.',
  'Secciones de partida: acometida según la térmica general (10 mm² con 40 A), sopladores 2,5, bombas y drenajes 1,5 y mando 1 mm². Salen del color de las punteras de las fotos, no de una medición.',
  'Los bornes del controlador de nivel, del de temperatura, del protector de la bomba, del Shelly, del zócalo de relé y de los bornes comunes son supuestos: hay que leerlos del aparato.',
];

const SEC = { soplador: 2.5, bomba: 1.5, drenaje: 1.5, reparto: 1.5, mando: 1 };

/** Qué papel cumple un aparato en el enfriador, según su clase y su rótulo: [rol, unidad] o null. */
function rolDe(clase, etiqueta, ap) {
  const e = rotulo(etiqueta);
  const n = (re) => { const m = re.exec(e); const v = m ? Number(m[1]) : 0; return v >= 1 && v <= 99 ? v : 0; };
  let u;
  switch (clase) {
    case 'interruptor':
      if (e === 'GENERAL') return ['general', 0];
      if (e === 'FASES') return ['fases', 0];
      if (e === 'MANDO') return ['mando', 0];
      if (e === 'ALARMA') return ['termAlarma', 0];
      if ((u = n(/^BOMBA ?(\d+)$/))) return ['termBomba', u];
      if ((u = n(/^DREN\.? ?(\d+)$/))) return ['termDren', u];
      return null;
    case 'diferencial':
      return /^DIF/.test(e) ? ['dif', 0] : null;
    case 'distribuidor':
      if (/^DISTRIB/.test(e)) return ['dist', 0];
      if (e === 'PE' || e === 'TIERRA') return ap.bornes.some((b) => b.tipo === 'tierra') ? ['barraPE', 0] : null;
      return null;
    case 'guardamotor':
      return (u = n(/^SOP ?(\d+)$/)) ? ['gm', u] : null;
    case 'contactor':
      if ((u = n(/^SOP ?(\d+)$/))) return ['kSop', u];
      if ((u = n(/^BOM ?(\d+)$/))) return ['kBom', u];
      return /^CONT\.?$/.test(e) ? ['cont', 0] : null;
    case 'control':
      if (/^REL\.? ?FASES$/.test(e)) return ['relFases', 0];
      if (/^TEMP\.?$/.test(e)) return ['temp', 0];
      if (e === 'SHELLY') return ['shelly', 0];
      if ((u = n(/^BOM ?(\d+)$/))) return ['prot', u];
      if ((u = n(/^NIVEL ?(\d+)$/))) return ['nivel', u];
      return null;
    case 'rele':
      if ((u = n(/^DREN\.? ?(\d+)$/))) return ['relDren', u];
      return e === 'ALARMA' ? ['relAlarma', 0] : null;
    case 'logo':
      return (u = n(/^PLC ?(\d+)$/)) ? ['plc', u] : null;
    case 'paso':
      if (/^[RSTN]$/.test(e) || e === 'PE') return ap.bornes.length <= 2 ? [`acom${e}`, 0] : null;
      if ((u = n(/^UNIDAD ?(\d+)$/))) return ['unidad', u];
      return e === 'COMUNES' ? ['comunes', 0] : null;
    default:
      return null;
  }
}

/**
 * Genera el cableado PROPUESTO de un tablero hecho con la preselección "enfriador" (cualquier cantidad de unidades).
 * Encuentra cada aparato por su rótulo (GENERAL, SOP1, BOMBA 1, PLC 1, UNIDAD 1...) y por lo que es.
 * Devuelve { agregados, quitados, ajustados, avisos: [textos], nota, supuestos, asignacion }.
 * - Es una PROPUESTA A VERIFICAR: marca t.cableadoPropuesto = true y cada cable con propuesto: true.
 * - Se puede llamar dos veces: la segunda no duplica nada (y repone los cables propuestos que se hayan borrado).
 * - Si el tablero cambió desde la pasada anterior (una unidad más, un aparato menos, otra asignación), saca los cables
 *   propuestos que ya no corresponden (quitados), agranda la sección de los que quedaron chicos (ajustados) y agrega
 *   los que faltan. Los cables cargados a mano no se tocan.
 * - Si el tablero no es de esa preselección o le faltan aparatos, cablea lo que reconoce y explica el resto en avisos.
 * opciones.asignacion = 'propuesta' (por defecto) o 'relevamiento': qué señal va a cada entrada del PLC (ver ASIGNACIONES_LOGO).
 */
export function cablearPreseleccion(t, cat, opciones = {}) {
  const avisos = [];
  const avisar = (s) => { if (!avisos.includes(s)) avisos.push(s); };
  const idAsig = opciones && propia(ASIGNACIONES_LOGO, opciones.asignacion) ? opciones.asignacion : 'propuesta';
  const asignacion = ASIGNACIONES_LOGO[idAsig];
  const fin = (agregados, quitados = 0, ajustados = 0) => ({ agregados, quitados, ajustados, avisos, nota: NOTA_PROPUESTA, supuestos: SUPUESTOS_CABLEADO, asignacion: idAsig });
  if (!t || typeof t !== 'object') { avisar('No hay un tablero abierto.'); return fin(0); }

  const c = cat || catalogoBase();
  const ctx = contexto(t, c);
  const esEnfriador = !!(t.preseleccion && t.preseleccion.id === 'enfriador');
  if (!esEnfriador) avisar('Este tablero no se armó con la preselección "Enfriador evaporativo": se cablea solo lo que se reconoce por los rótulos (GENERAL, SOP1, PLC 1...).');

  // --- quién es quién ---
  const porRol = new Map();
  let maxUnidad = 0;
  ctx.aparatos.forEach((ap) => {
    const r = rolDe(ap.modelo.clase, ap.it.etiqueta, ap);
    if (!r) return;
    const k = `${r[0]}|${r[1]}`;
    if (porRol.has(k)) { avisar(`Hay más de un aparato rotulado "${ap.nombre}" con la misma función: se usó el primero.`); return; }
    porRol.set(k, ap);
    if (r[1] > maxUnidad) maxUnidad = r[1];
  });
  const ap = (rol, unidad = 0) => porRol.get(`${rol}|${unidad}`) || null;
  const pedidas = esEnfriador ? Math.max(0, Math.min(99, Math.round(Number(t.preseleccion.unidades) || 0))) : 0;
  const cuantas = Math.max(maxUnidad, pedidas);
  const unidades = Array.from({ length: cuantas }, (_, i) => i + 1);
  if (!porRol.size) {
    avisar('No se encontró ningún aparato conocido para cablear.');
    return fin(0);
  }

  // --- bornes de cada aparato, a través de su modelo (así sirve también si se cambió el modelo del componente) ---
  const P = (a, borne) => (a && typeof borne === 'string' && a.porId.has(borne) ? { item: a.id, borne } : null);
  const polo = (a, k, lado) => (a && a.modelo.polos[k] ? P(a, a.modelo.polos[k][lado]) : null);
  const bobina = (a, k) => (a && a.modelo.bobina ? P(a, a.modelo.bobina[k]) : null);
  const alim = (a, k) => (a && a.modelo.alimentacion ? P(a, a.modelo.alimentacion[k]) : null);
  const conNA = (a, cual = 0) => (a ? a.modelo.contactos.filter((x) => x.na)[cual] || null : null);
  const conNC = (a) => (a ? a.modelo.contactos.find((x) => x.nc && !x.na) || a.modelo.contactos.find((x) => x.nc) || null : null);
  const borneDeTira = (a, k) => (a && a.modelo.clase === 'paso' && a.modelo.puentes[k] ? P(a, a.modelo.puentes[k][0]) : null);
  const entrada = (a, numero) => (a && a.modelo.entradas[numero - 1] ? P(a, a.modelo.entradas[numero - 1]) : null);
  const salida = (a, numero, lado) => (a && a.modelo.salidas[numero - 1] ? P(a, a.modelo.salidas[numero - 1][lado]) : null);

  // --- alta de cables sin duplicar ---
  const existentes = new Map(); // par de bornes -> cable que ya los une
  listaCables(t).forEach((x) => { if (esCable(x) && !existentes.has(parDe(x.de, x.a))) existentes.set(parDe(x.de, x.a), x); });
  let ajustados = 0;
  const vigentes = new Set(); // todo lo que pide la propuesta de hoy, esté ya puesto o no
  let agregados = 0;
  const conectar = (de, a, datos) => {
    if (!de || !a || (de.item === a.item && de.borne === a.borne)) return;
    const par = parDe(de, a);
    vigentes.add(par);
    const ya = existentes.get(par);
    if (ya) {
      // un cable propuesto que quedó chico porque ahora alimenta más cosas (una unidad más en la cadena) se agranda;
      // nunca se achica ni se toca uno cargado a mano
      if (ya.propuesto === true && datos && datos.seccion > 0 && !(Number(ya.seccion) >= datos.seccion)) { ya.seccion = datos.seccion; ajustados += 1; }
      return;
    }
    try {
      existentes.set(par, nuevoCable(t, de, a, { ...datos, propuesto: true }, c));
      agregados += 1;
    } catch (e) {
      avisar(`No se pudo agregar un cable: ${e.message}`);
    }
  };
  const cadena = (puntos, datos) => {
    const ps = puntos.filter(Boolean);
    for (let i = 1; i < ps.length; i += 1) conectar(ps[i - 1], ps[i], datos);
  };
  const fase = (k, seccion, etiqueta = '') => ({ tipo: 'potencia', color: COLOR_FASE[k], seccion, etiqueta });
  const neutro = (seccion, etiqueta = '') => ({ tipo: 'neutro', color: 'celeste', seccion, etiqueta });
  const conductor = (k, seccion, etiqueta = '') => (k < 3 ? fase(k, seccion, etiqueta) : neutro(seccion, etiqueta));
  const tierra = (seccion) => ({ tipo: 'tierra', color: 'verde-amarillo', seccion, etiqueta: 'PE' });
  const mando = (color, etiqueta = '') => ({ tipo: 'mando', color, seccion: SEC.mando, etiqueta });
  const neutroMando = () => ({ tipo: 'neutro', color: 'celeste', seccion: SEC.mando, etiqueta: '' });

  // --- aparatos comunes ---
  const general = ap('general');
  const dif = ap('dif');
  const dist = ap('dist');
  const fases = ap('fases');
  const relFases = ap('relFases');
  const cont = ap('cont');
  const termMando = ap('mando');
  const termAlarma = ap('termAlarma');
  const relAlarma = ap('relAlarma');
  const temp = ap('temp');
  const shelly = ap('shelly');
  const barraPE = ap('barraPE');
  const comunes = ap('comunes');
  const faltanComunes = [];
  if (!general) faltanComunes.push('la térmica general (GENERAL)');
  if (!dif) faltanComunes.push('el diferencial (DIFERENCIAL)');
  if (!dist) faltanComunes.push('el bloque de distribución (DISTRIB.)');
  if (!termMando && cuantas > 0) faltanComunes.push('la térmica de mando (MANDO)');
  ['R', 'S', 'T', 'N', 'PE'].forEach((s) => { if (!ap(`acom${s}`)) faltanComunes.push(`el borne de acometida ${s}`); });
  if (faltanComunes.length) avisar(`No se encontró ${faltanComunes.join(', ')}: lo que depende de eso quedó sin cablear.`);

  // secciones según lo que cada cable puede llegar a llevar
  const tope = general && general.modelo.calibre > 0 ? general.modelo.calibre : Infinity;
  const seccionPara = (amperes, base) => {
    if (!Number.isFinite(amperes)) return base;
    const s = seccionMinima(amperes);
    return Math.max(base, s == null ? SECCIONES[SECCIONES.length - 1] : s);
  };
  const sumaDe = (aps) => aps.reduce((s, a) => s + (a.modelo.calibre > 0 ? a.modelo.calibre : Infinity), 0);
  const seccionDeCadena = (aps, base) => seccionPara(Math.min(tope, sumaDe(aps)), base);
  const secAcometida = Number.isFinite(tope) ? seccionPara(tope, SEC.soplador) : 10;

  // --- acometida, térmica general, diferencial y bloque de distribución ---
  const SIGLA = ['R', 'S', 'T', 'N'];
  const puntas = SIGLA.map((s) => borneDeTira(ap(`acom${s}`), 0));
  const rotular = puntas.map((p) => !!p);
  [general, dif].forEach((aparato) => {
    if (!aparato) return;
    for (let k = 0; k < 4; k += 1) {
      const ent = polo(aparato, k, 0);
      if (!ent) continue;
      conectar(puntas[k], ent, conductor(k, secAcometida, rotular[k] ? SIGLA[k] : ''));
      rotular[k] = false;
      puntas[k] = polo(aparato, k, 1);
    }
  });
  const barras = dist ? dist.modelo.puentes : [];
  if (dist) for (let k = 0; k < 4; k += 1) if (barras[k]) conectar(puntas[k], P(dist, barras[k][0]), conductor(k, secAcometida));
  const usoBarra = [0, 0, 0, 0];
  let faltanSalidas = false;
  /** Próxima salida libre de una barra del bloque (0 = R, 1 = S, 2 = T, 3 = N). Sin bloque, lo que venga de la cabecera. */
  const toma = (k) => {
    if (!dist) return puntas[k];
    const g = barras[k];
    if (!g || g.length < 2) return null;
    const i = usoBarra[k];
    usoBarra[k] += 1;
    if (i >= g.length - 1) faltanSalidas = true;
    return P(dist, g[1 + (i % (g.length - 1))]);
  };

  // --- tierra ---
  const tierraDe = (a) => { const b = a ? a.bornes.find((x) => x.tipo === 'tierra' && x.lado === 'arriba') : null; return b ? P(a, b.id) : null; };
  const puntoPE = borneDeTira(ap('acomPE'), 0);
  const tierras = unidades.map((i) => tierraDe(ap('unidad', i))).filter(Boolean);
  if (barraPE && barraPE.modelo.puentes[0]) {
    const agujeros = barraPE.modelo.puentes[0];
    conectar(puntoPE, P(barraPE, agujeros[0]), tierra(Math.min(secAcometida, 16)));
    tierras.forEach((p, j) => {
      if (j + 1 < agujeros.length) conectar(P(barraPE, agujeros[j + 1]), p, tierra(SEC.soplador));
      else conectar(tierras[j - 1], p, tierra(SEC.soplador)); // no quedan agujeros: sigue en cadena
    });
  } else {
    cadena([puntoPE, ...tierras], tierra(SEC.soplador));
  }

  // --- guardamotores: alimentación en cadenas ---
  const gms = unidades.map((i) => ap('gm', i)).filter(Boolean);
  if (gms.length) {
    const calibre = Math.max(0, ...gms.map((g) => g.modelo.calibre || 0));
    const admite = CALIBRE_MAXIMO.find((x) => x.seccion === SEC.soplador).amperes;
    const porCadena = calibre > 0 ? Math.max(1, Math.floor(admite / calibre)) : 4;
    const salidasLibres = dist ? Math.max(1, Math.min(...[0, 1, 2].map((k) => (barras[k] ? barras[k].length - 1 : 1))) - 3) : 1;
    const cadenas = Math.max(1, Math.min(Math.ceil(gms.length / porCadena), salidasLibres));
    const largo = Math.ceil(gms.length / cadenas);
    for (let i = 0; i < gms.length; i += largo) {
      const grupo = gms.slice(i, i + largo);
      const seccion = seccionDeCadena(grupo, SEC.soplador);
      for (let k = 0; k < 3; k += 1) cadena([toma(k), ...grupo.map((g) => polo(g, k, 0))], fase(k, seccion));
    }
  }

  // --- vigilancia de fases ---
  if (fases) {
    for (let k = 0; k < 4; k += 1) conectar(toma(k), polo(fases, k, 0), conductor(k, seccionDeCadena([fases], SEC.reparto)));
    const vigila = relFases && Array.isArray(relFases.modelo.vigila) ? relFases.modelo.vigila : null;
    if (vigila) for (let k = 0; k < 4; k += 1) conectar(polo(fases, k, 1), P(relFases, vigila[k]), conductor(k, SEC.reparto));
    else avisar('Está la térmica FASES pero no se encontró el relé de control de fases (REL. FASES): quedó sin cablear.');
  } else if (relFases || cont) {
    avisar('Falta la térmica FASES: el relé de control de fases quedó sin alimentar.');
  }

  // --- mando: térmica MANDO y, si está, el contactor que lo corta cuando fallan las fases ---
  let LM = null; // fase del mando
  let NM = null; // neutro del mando
  if (termMando) {
    conectar(toma(0), polo(termMando, 0, 0), fase(0, seccionDeCadena([termMando], SEC.reparto)));
    conectar(toma(3), polo(termMando, 1, 0), neutro(seccionDeCadena([termMando], SEC.reparto)));
    LM = polo(termMando, 0, 1);
    NM = polo(termMando, 1, 1);
    if (!NM) avisar('La térmica de mando no corta el neutro: el neutro del mando quedó sin cablear.');
    if (cont) {
      const k = conNA(relFases);
      conectar(LM, polo(cont, 0, 0), mando('gris'));
      conectar(NM, polo(cont, 1, 0), neutroMando());
      if (k) {
        conectar(LM, P(relFases, k.comun), mando('gris'));
        conectar(P(relFases, k.na), bobina(cont, 0), mando('gris'));
      } else {
        avisar('No se encontró el relé de control de fases: la bobina del contactor CONT. quedó sin su orden.');
      }
      conectar(bobina(cont, 1), NM, neutroMando());
      LM = polo(cont, 0, 1) || LM;
      NM = polo(cont, 1, 1) || NM;
    }
  }

  // --- bombas: térmicas repartidas de a dos por fase, cada grupo con su cadena de fase y de neutro ---
  const faseDeBomba = (i) => Math.floor((i - 1) / 2) % 3;
  for (let f = 0; f < 3; f += 1) {
    const grupo = unidades.filter((i) => faseDeBomba(i) === f).map((i) => ap('termBomba', i)).filter(Boolean);
    if (!grupo.length) continue;
    const seccion = seccionDeCadena(grupo, SEC.bomba);
    cadena([toma(f), ...grupo.map((g) => polo(g, 0, 0))], fase(f, seccion));
    cadena([toma(3), ...grupo.map((g) => polo(g, 1, 0))], neutro(seccion));
  }

  // --- drenajes (y térmica de alarma): todas en la fase S ---
  const FASE_DREN = 1;
  const termDrenes = unidades.map((i) => ap('termDren', i)).filter(Boolean);
  if (termAlarma) termDrenes.push(termAlarma);
  if (termDrenes.length) {
    const seccion = seccionDeCadena(termDrenes, SEC.drenaje);
    cadena([toma(FASE_DREN), ...termDrenes.map((g) => polo(g, 0, 0))], fase(FASE_DREN, seccion));
    cadena([toma(3), ...termDrenes.map((g) => polo(g, 1, 0))], neutro(seccion));
  }
  if (faltanSalidas) avisar('No alcanzan las salidas del bloque de distribución: algunos cables comparten agujero. Conviene un bloque más grande o repartir con peines.');

  // --- señales del PLC ---
  const usa = (senal) => asignacion.entradas.find((x) => x.senal === senal) || null;
  const marcaE = (x, i) => `PE${x.numero}-${x.sigla}${x.comun ? (x.unidades ? unidades.join('-') : '') : i}`;
  const marcaQ = (numero, i) => { const q = SALIDAS_LOGO[numero - 1]; return `PQ${numero}-${q.sigla}${q.comun ? '' : i}`; };
  const plcs = unidades.map((i) => ap('plc', i)).filter(Boolean);
  const comunPLC = [LM]; // fase del mando: alimentación de cada PLC y común de sus salidas
  const comunControl = [LM]; // fase del mando: controladores y contactos que dan señal
  const neutroControl = [NM]; // neutro de los PLC y de los controladores
  const neutroBobinas = [NM]; // neutro de las bobinas

  const kTemp = conNA(temp);
  const kShelly = conNA(shelly);
  const eFrio = usa('frio');
  const eMarcha = usa('marcha');
  const eSerie = usa('frioYMarcha');
  if (temp) {
    comunControl.push(alim(temp, 0));
    neutroControl.push(alim(temp, 1));
    if (kTemp && (eFrio || eSerie)) comunControl.push(P(temp, kTemp.comun));
    const sonda = Array.isArray(temp.modelo.sonda) ? temp.modelo.sonda : [];
    sonda.forEach((b, j) => conectar(P(temp, b), borneDeTira(comunes, j), mando('gris')));
  }
  if (shelly) {
    comunControl.push(alim(shelly, 0));
    neutroControl.push(alim(shelly, 1));
    if (kShelly && (eMarcha || (eSerie && !kTemp))) comunControl.push(P(shelly, kShelly.comun));
  }
  if (plcs.length) {
    if (eFrio) {
      if (kTemp) cadena([P(temp, kTemp.na), ...plcs.map((p) => entrada(p, eFrio.numero))], mando('blanco', marcaE(eFrio)));
      else avisar(`No se encontró el controlador de temperatura (TEMP.): la entrada I${eFrio.numero} de cada PLC quedó sin cablear.`);
    }
    if (eMarcha) {
      if (kShelly) cadena([P(shelly, kShelly.na), ...plcs.map((p) => entrada(p, eMarcha.numero))], mando('blanco', marcaE(eMarcha)));
      else avisar(`No hay Shelly: la entrada I${eMarcha.numero} (marcha) de cada PLC quedó sin cablear. Conectá ahí la llave o el selector de marcha.`);
    }
    if (eSerie) {
      let origen = null;
      if (kTemp && kShelly) {
        conectar(P(temp, kTemp.na), P(shelly, kShelly.comun), mando('blanco')); // otra red: sin la marca de la entrada
        origen = P(shelly, kShelly.na);
      } else if (kTemp) origen = P(temp, kTemp.na);
      else if (kShelly) origen = P(shelly, kShelly.na);
      if (origen) cadena([origen, ...plcs.map((p) => entrada(p, eSerie.numero))], mando('blanco', marcaE(eSerie)));
      else avisar(`No se encontró el controlador de temperatura ni el Shelly: la entrada I${eSerie.numero} de cada PLC quedó sin cablear.`);
    }
    if (usa('protector')) avisar('La entrada del protector de la bomba toma la fase de cada bomba, que puede no ser la del mando. Verificá con el manual del LOGO! si las entradas de un mismo grupo (I1 a I4) admiten fases distintas.');
  }

  // --- alarma: un relé para todo el tablero ---
  const kAlarma = relAlarma ? relAlarma.modelo.contactos[0] || null : null;
  if (relAlarma) {
    neutroBobinas.push(bobina(relAlarma, 1));
    cadena([...plcs.map((p) => salida(p, 4, 1)), bobina(relAlarma, 0)], mando('gris', marcaQ(4)));
    if (kAlarma) {
      const conTermica = !!termAlarma;
      const datos = conTermica ? fase(FASE_DREN, SEC.drenaje) : mando('gris');
      if (conTermica) {
        conectar(polo(termAlarma, 0, 1), P(relAlarma, kAlarma.comun), datos);
        conectar(polo(termAlarma, 1, 1), borneDeTira(comunes, 4), neutro(SEC.drenaje));
      }
      if (kAlarma.na) conectar(P(relAlarma, kAlarma.na), borneDeTira(comunes, 2), datos);
      if (kAlarma.nc) conectar(P(relAlarma, kAlarma.nc), borneDeTira(comunes, 3), datos);
    }
  } else if (plcs.length) {
    avisar('No se encontró el relé de alarma (ALARMA): la salida Q4 de cada PLC quedó sin cablear.');
  }

  // --- cada unidad ---
  unidades.forEach((i) => {
    const faltan = [];
    const pedir = (rol, nombre) => { const a = ap(rol, i); if (!a) faltan.push(nombre); return a; };
    const gm = pedir('gm', `el guardamotor SOP${i}`);
    const kSop = pedir('kSop', `el contactor SOP${i}`);
    const termBomba = pedir('termBomba', `la térmica BOMBA ${i}`);
    const prot = pedir('prot', `el protector BOM${i}`);
    const kBom = pedir('kBom', `el contactor BOM${i}`);
    const termDren = pedir('termDren', `la térmica DREN. ${i}`);
    const relDren = pedir('relDren', `el relé DREN. ${i}`);
    const plc = pedir('plc', `el PLC ${i}`);
    const nivel = pedir('nivel', `el controlador NIVEL ${i}`);
    const uni = pedir('unidad', `los bornes UNIDAD ${i}`);
    if (faltan.length) avisar(`Unidad ${i}: no se encontró ${faltan.join(', ')}. Esa parte quedó sin cablear.`);

    // soplador: guardamotor, contactor y bornes 1, 2 y 3
    for (let k = 0; k < 3; k += 1) {
      conectar(polo(gm, k, 1), polo(kSop, k, 0), fase(k, SEC.soplador));
      conectar(polo(kSop, k, 1), borneDeTira(uni, k), fase(k, SEC.soplador));
    }

    // bomba: térmica, protector, contactor y bornes 5 y 6
    const f = faseDeBomba(i);
    const nProt = alim(prot, 1);
    const kProt = conNA(prot);
    const puenteN = prot && nProt ? prot.modelo.puentes.find((g) => g.includes(nProt.borne)) : null;
    const salidaN = puenteN ? P(prot, puenteN.find((b) => b !== nProt.borne)) : null;
    conectar(polo(termBomba, 0, 1), alim(prot, 0), fase(f, SEC.bomba));
    conectar(polo(termBomba, 1, 1), nProt, neutro(SEC.bomba));
    const faseBomba = prot ? (kProt ? P(prot, kProt.na) : null) : polo(termBomba, 0, 1);
    let neutroBomba = prot ? salidaN : polo(termBomba, 1, 1);
    conectar(faseBomba, polo(kBom, 0, 0), fase(f, SEC.bomba));
    conectar(polo(kBom, 0, 1), borneDeTira(uni, 4), fase(f, SEC.bomba));
    if (kBom) {
      // el neutro recorre en serie los polos que quedan: baja por uno, sube por el siguiente...
      kBom.modelo.polos.slice(1).forEach((p, j) => {
        const [entra, sale] = j % 2 === 0 ? p : [p[1], p[0]];
        conectar(neutroBomba, P(kBom, entra), neutro(SEC.bomba));
        neutroBomba = P(kBom, sale);
      });
      conectar(neutroBomba, borneDeTira(uni, 5), neutro(SEC.bomba));
    }

    // drenaje: térmica, contacto inversor del relé y bornes 7 (cierra), 8 (abre) y 9 (neutro)
    const kDren = relDren ? relDren.modelo.contactos[0] || null : null;
    if (kDren) {
      conectar(polo(termDren, 0, 1), P(relDren, kDren.comun), fase(FASE_DREN, SEC.drenaje));
      if (kDren.nc) conectar(P(relDren, kDren.nc), borneDeTira(uni, 6), fase(FASE_DREN, SEC.drenaje));
      if (kDren.na) conectar(P(relDren, kDren.na), borneDeTira(uni, 7), fase(FASE_DREN, SEC.drenaje));
    }
    conectar(polo(termDren, 1, 1), borneDeTira(uni, 8), neutro(SEC.drenaje));

    // electrodos del controlador de nivel: bornes 10, 11 y 12
    const electrodos = nivel && Array.isArray(nivel.modelo.electrodos) ? nivel.modelo.electrodos : [];
    electrodos.forEach((b, j) => conectar(P(nivel, b), borneDeTira(uni, 9 + j), mando('amarillo')));

    // alimentación del PLC, del controlador de nivel y neutro de las bobinas
    comunPLC.push(alim(plc, 0), salida(plc, 1, 0), salida(plc, 2, 0), salida(plc, 3, 0), salida(plc, 4, 0));
    neutroControl.push(alim(plc, 1));
    comunControl.push(alim(nivel, 0));
    neutroControl.push(alim(nivel, 1));
    neutroBobinas.push(bobina(relDren, 1), bobina(kSop, 1), bobina(kBom, 1));

    // salidas: Q1 soplador (pasando por el auxiliar del guardamotor), Q2 bomba, Q3 drenaje
    const auxGm = conNA(gm);
    if (auxGm) {
      conectar(salida(plc, 1, 1), P(gm, auxGm.comun), mando('gris', marcaQ(1, i)));
      // del otro lado del auxiliar es otra red: va sin marca propia (numerarCables le da un número)
      conectar(P(gm, auxGm.na), bobina(kSop, 0), mando('gris'));
    } else {
      conectar(salida(plc, 1, 1), bobina(kSop, 0), mando('gris', marcaQ(1, i)));
    }
    conectar(salida(plc, 2, 1), bobina(kBom, 0), mando('gris', marcaQ(2, i)));
    conectar(salida(plc, 3, 1), bobina(relDren, 0), mando('gris', marcaQ(3, i)));

    // entradas propias de la unidad
    const senal = (nombre, aparato, k, falta) => {
      const x = usa(nombre);
      if (!x || !plc) return;
      if (!aparato || !k || !(k.na || k.nc)) { if (aparato) avisar(`Unidad ${i}: ${falta}; la entrada I${x.numero} quedó sin cablear.`); return; }
      comunControl.push(P(aparato, k.comun));
      conectar(P(aparato, nombre === 'fallaSoplador' ? k.nc : k.na), entrada(plc, x.numero), mando('blanco', marcaE(x, i)));
    };
    senal('nivel', nivel, conNA(nivel), 'el controlador de nivel no tiene contacto');
    senal('fallaSoplador', gm, conNC(gm), 'el guardamotor no tiene auxiliar cerrado (21-22)');
    senal('marchaSoplador', kSop, conNA(kSop), 'el contactor del soplador no tiene auxiliar');
    senal('marchaBomba', kBom, conNA(kBom), 'el contactor de la bomba no tiene auxiliar');
    senal('drenaje', relDren, conNA(relDren, 1), 'el relé de drenaje no tiene un segundo contacto');
    const eProt = usa('protector');
    if (eProt && plc && faseBomba) conectar(faseBomba, entrada(plc, eProt.numero), mando('blanco', marcaE(eProt, i)));
  });

  // --- alarma sin térmica propia: se alimenta del mando ---
  if (relAlarma && kAlarma && !termAlarma) {
    comunControl.push(P(relAlarma, kAlarma.comun));
    neutroControl.push(borneDeTira(comunes, 4));
  }

  // --- las cuatro cadenas del mando ---
  cadena(comunPLC, mando('gris'));
  cadena(comunControl, mando('gris'));
  cadena(neutroControl, neutroMando());
  cadena(neutroBobinas, neutroMando());

  // Los cables de una propuesta anterior que la de hoy ya no pide (se agregó una unidad, se sacó un aparato, se
  // cambió la asignación de entradas) se sacan: si quedaran, se mezclarían dos repartos y habría bornes con tres cables.
  // Los cargados a mano (sin propuesto: true) no se tocan nunca.
  const antes = listaCables(t).length;
  if (antes) t.cables = t.cables.filter((x) => !(esCable(x) && x.propuesto === true && !vigentes.has(parDe(x.de, x.a))));
  const quitados = antes - listaCables(t).length;
  if (quitados) avisar(`Se ${quitados === 1 ? 'sacó 1 cable propuesto' : `sacaron ${quitados} cables propuestos`} de una pasada anterior que ya no ${quitados === 1 ? 'corresponde' : 'corresponden'} a este tablero.`);

  if (listaCables(t).some((x) => x && x.propuesto === true)) t.cableadoPropuesto = true;
  if (ajustados) avisar(`Se agrandó la sección de ${ajustados === 1 ? '1 cable propuesto' : `${ajustados} cables propuestos`} porque ahora ${ajustados === 1 ? 'alimenta' : 'alimentan'} más aparatos.`);
  return fin(agregados, quitados, ajustados);
}
