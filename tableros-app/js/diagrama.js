// Diagramas del tablero, armados SOLO con lo que dicen los cables (t.cables) y el modelo de cada aparato (modeloDe):
//
//   arbolDePotencia(t, cat) -> unifilar: de la acometida hacia abajo, una rama por circuito
//   mandoDeLogos(t, cat)    -> qué hay en cada entrada y qué maneja cada salida de cada LOGO!
//   tablaDeBornera(t, cat)  -> borne por borne: número de cable y de dónde viene
//   crearDiagramas(ctx)     -> la pantalla: { pintar(contenedor), ocultar() }
//
// Las tres primeras son puras (no tocan el tablero ni la pantalla) y se prueban en node.
// Nada de esto inventa conexiones: si un cable no está, el diagrama se corta ahí y lo dice en "faltantes".
import * as S from './store.js';
import { compDe } from './layout.js';
import { bornesDe, modeloDe } from './bornes.js';
import { numerarCables, NOTA_PROPUESTA } from './cableado.js';

const SEP = '\u0001';
const K = (item, borne) => `${item}${SEP}${borne}`;
const propia = (o, k) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k);
const natural = (a, b) => String(a).localeCompare(String(b), 'es', { numeric: true });
const texto = (v, max = 60) => String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').slice(0, max);
const mm2 = (v) => String(Math.round(v * 100) / 100).replace('.', ',');
const unicos = (lista) => [...new Set(lista)];
const ORDEN_CONDUCTOR = ['R', 'S', 'T', 'L1', 'L2', 'L3', 'N'];
const ordenConductor = (a, b) => {
  const ia = ORDEN_CONDUCTOR.indexOf(a);
  const ib = ORDEN_CONDUCTOR.indexOf(b);
  return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || natural(a, b);
};

const QUE = {
  interruptor: 'térmica', diferencial: 'diferencial', guardamotor: 'guardamotor', contactor: 'contactor', rele: 'relé',
  logo: 'PLC', distribuidor: 'bloque de distribución', paso: 'bornes',
};

/** Qué es un aparato, en una o dos palabras: "térmica", "contactor", "protector"... */
function queEs(ap) {
  const clase = ap.modelo.clase;
  if (clase === 'distribuidor' && ap.bornes.length && ap.bornes.every((b) => b.tipo === 'tierra')) return 'barra de tierra';
  if (QUE[clase]) return QUE[clase];
  const nombre = texto(ap.comp.nombre || '', 60).trim();
  const primera = nombre.split(/\s+/)[0] || 'aparato';
  return primera.toLowerCase();
}

/** Nombre para leer en una frase: "térmica BOMBA 1", "contactor SOP1", "PLC 1". */
function nombreLargo(ap) {
  const rot = texto(ap.it.etiqueta || '', 40).trim();
  if (!rot) return texto(ap.comp.nombre || 'Aparato', 60);
  if (ap.modelo.clase === 'paso') return rot;
  const que = queEs(ap);
  if (rot.toLowerCase().includes(que.toLowerCase())) return rot;
  return `${que} ${rot}`;
}

/** "PLC 1, PLC 2, PLC 3, TEMP." -> "PLC 1 a 3, TEMP." */
export function compactarNombres(nombres) {
  const grupos = new Map();
  const sueltos = [];
  unicos(nombres).forEach((n) => {
    const m = /^(.*?)(\d{1,3})$/.exec(n);
    if (!m) { sueltos.push({ orden: n, texto: n }); return; }
    if (!grupos.has(m[1])) grupos.set(m[1], []);
    grupos.get(m[1]).push(Number(m[2]));
  });
  const out = [...sueltos];
  grupos.forEach((nums, pre) => {
    nums.sort((a, b) => a - b);
    let i = 0;
    while (i < nums.length) {
      let j = i;
      while (j + 1 < nums.length && nums[j + 1] === nums[j] + 1) j += 1;
      const txt = j - i >= 2 ? `${pre}${nums[i]} a ${nums[j]}` : nums.slice(i, j + 1).map((x) => `${pre}${x}`).join(', ');
      out.push({ orden: `${pre}${String(nums[i]).padStart(4, '0')}`, texto: txt });
      i = j + 1;
    }
  });
  return out.sort((a, b) => natural(a.orden, b.orden)).map((x) => x.texto);
}

// ---------------------------------------------------------------------------
// Lectura del tablero: aparatos, cables que sirven y redes (bornes unidos por cables y por puentes)
// ---------------------------------------------------------------------------
function leer(t, cat) {
  const c = cat && typeof cat === 'object' ? cat : {};
  const aps = new Map();
  if (t && t.items && typeof t.items === 'object') {
    Object.keys(t.items).forEach((id) => {
      if (!propia(t.items, id) || id in Object.prototype) return;
      const it = t.items[id];
      if (!it || typeof it !== 'object') return;
      const comp = compDe(c, it.comp);
      const bornes = bornesDe(comp, it);
      const porId = new Map();
      bornes.forEach((b) => porId.set(b.id, b));
      const modelo = modeloDe(comp);
      aps.set(id, { id, it, comp, modelo, bornes, porId, nombre: texto(it.etiqueta || comp.nombre || 'Aparato', 60) });
    });
  }
  const padre = new Map();
  const raiz = (k) => {
    if (!padre.has(k)) { padre.set(k, k); return k; }
    let r = k;
    while (padre.get(r) !== r) r = padre.get(r);
    let x = k;
    while (padre.get(x) !== r) { const s = padre.get(x); padre.set(x, r); x = s; }
    return r;
  };
  const unir = (a, b) => { const ra = raiz(a); const rb = raiz(b); if (ra !== rb) padre.set(rb, ra); };

  const cables = [];
  let rotos = 0;
  const enBorne = new Map(); // clave del borne -> cables que llegan
  const lista = t && Array.isArray(t.cables) ? t.cables : [];
  lista.forEach((cable) => {
    const ok = (x) => !!x && typeof x === 'object' && typeof x.item === 'string' && typeof x.borne === 'string' && aps.has(x.item) && aps.get(x.item).porId.has(x.borne);
    if (!cable || typeof cable !== 'object' || !ok(cable.de) || !ok(cable.a) || (cable.de.item === cable.a.item && cable.de.borne === cable.a.borne)) { rotos += 1; return; }
    cables.push(cable);
    [cable.de, cable.a].forEach((x) => {
      const k = K(x.item, x.borne);
      if (!enBorne.has(k)) enBorne.set(k, []);
      enBorne.get(k).push(cable);
    });
  });
  aps.forEach((ap) => {
    (Array.isArray(ap.modelo.puentes) ? ap.modelo.puentes : []).forEach((g) => {
      if (!Array.isArray(g)) return;
      const validos = g.filter((b) => ap.porId.has(b));
      for (let i = 1; i < validos.length; i += 1) unir(K(ap.id, validos[0]), K(ap.id, validos[i]));
    });
  });
  cables.forEach((cable) => unir(K(cable.de.item, cable.de.borne), K(cable.a.item, cable.a.borne)));

  // miembros de cada red
  const miembros = new Map();
  aps.forEach((ap) => ap.bornes.forEach((b) => {
    const r = raiz(K(ap.id, b.id));
    if (!miembros.has(r)) miembros.set(r, []);
    miembros.get(r).push({ ap, borne: b });
  }));

  const L = {
    aps, cables, rotos, enBorne,
    red: (item, borne) => raiz(K(item, borne)),
    miembros: (red) => miembros.get(red) || [],
    cablesDe: (item, borne) => enBorne.get(K(item, borne)) || [],
    /** El otro extremo de un cable visto desde un borne. */
    otroExtremo: (cable, item, borne) => (cable.de.item === item && cable.de.borne === borne ? cable.a : cable.de),
  };
  L.redConCables = (red) => L.miembros(red).some((m) => L.cablesDe(m.ap.id, m.borne.id).length > 0);
  return L;
}

/** Un borne de acometida es un borne de paso suelto (uno solo en el aparato). */
const esAcometida = (ap) => ap.modelo.clase === 'paso' && ap.bornes.length > 0 && ap.bornes.length <= 2;
const esTira = (ap) => ap.modelo.clase === 'paso' && ap.bornes.length > 2;
const rotuloDe = (ap) => texto(ap.it.etiqueta || '', 20).toUpperCase().replace(/\s+/g, ' ').trim();

/** Nombre del borne sin el número de adelante ni el lado: "5 · Bomba fase (arriba)" -> "Bomba fase". */
function nombreDeBorne(b) {
  return texto(b.nombre || '', 60).replace(/\s*\((arriba|abajo)\)\s*$/i, '').replace(/^\s*\S+\s*·\s*/, '').trim();
}
/** Id del borne de una tira sin distinguir el lado: "5b" y "5" son el mismo borne. */
function baseDeBorne(ap, borneId) {
  const g = (ap.modelo.puentes || []).find((p) => Array.isArray(p) && p.includes(borneId));
  return g ? g[0] : borneId;
}

/** Pares [a, b] por los que la potencia atraviesa un aparato: polos y contactos que llevan fase. */
function pasosDe(L, ap) {
  const m = ap.modelo;
  const out = [];
  if (m.clase === 'logo') return out;
  const hay = (b) => typeof b === 'string' && ap.porId.has(b);
  (Array.isArray(m.polos) ? m.polos : []).forEach((p) => { if (Array.isArray(p) && hay(p[0]) && hay(p[1])) out.push([p[0], p[1]]); });
  if (m.clase === 'rele' || m.clase === 'control') {
    const dePotencia = (b) => {
      const tipo = ap.porId.get(b).tipo;
      if (tipo === 'fase' || tipo === 'neutro') return true;
      return L.cablesDe(ap.id, b).some((c) => c.tipo === 'potencia' || c.tipo === 'neutro');
    };
    (Array.isArray(m.contactos) ? m.contactos : []).forEach((k) => {
      if (!k || !hay(k.comun)) return;
      [k.na, k.nc].forEach((x) => { if (hay(x) && dePotencia(k.comun) && dePotencia(x)) out.push([k.comun, x]); });
    });
  }
  return out;
}

/**
 * Sigue la potencia desde la acometida: a cada red le pone qué conductor lleva (R, S, T, N) y qué aparato la alimenta.
 * Devuelve { marcas: Map(red -> { conductor, productor, dist }), usados: Map(apId -> [{ entra, sale }]), fuentes, sinAcometida, inicio }.
 */
function seguirPotencia(L) {
  const marcas = new Map();
  const cola = [];
  const fuentes = [];
  L.aps.forEach((ap) => {
    if (!esAcometida(ap)) return;
    const b = ap.bornes[0];
    if (b.tipo !== 'fase' && b.tipo !== 'neutro') return;
    const conductor = rotuloDe(ap) || (b.tipo === 'neutro' ? 'N' : '?');
    fuentes.push({ ap, conductor });
  });
  fuentes.sort((a, b) => ordenConductor(a.conductor, b.conductor));
  let inicio = null;
  const sinAcometida = fuentes.length === 0;
  const marcar = (red, conductor, productor, dist) => {
    if (marcas.has(red)) return;
    marcas.set(red, { conductor, productor, dist });
    cola.push(red);
  };
  // sin acometida que sirva: se empieza por arriba de la térmica general, del diferencial o de la térmica más grande
  const empezarEnAparato = () => {
    const candidatos = [...L.aps.values()].filter((ap) => (ap.modelo.clase === 'interruptor' || ap.modelo.clase === 'diferencial') && ap.modelo.polos.length
      && ap.modelo.polos.some((p) => L.cablesDe(ap.id, p[0]).length || L.cablesDe(ap.id, p[1]).length));
    const puntos = (ap) => (rotuloDe(ap) === 'GENERAL' ? 1000 : 0) + (ap.modelo.clase === 'diferencial' ? 100 : 0) + ap.modelo.polos.length;
    candidatos.sort((a, b) => puntos(b) - puntos(a));
    inicio = candidatos[0] || null;
    if (inicio) {
      let f = 0;
      inicio.modelo.polos.forEach((p) => {
        const b = inicio.porId.get(p[0]);
        if (!b) return;
        const conductor = b.tipo === 'neutro' ? 'N' : `L${f += 1}`;
        marcar(L.red(inicio.id, p[0]), conductor, null, 0);
      });
    }
  };
  if (!sinAcometida) fuentes.forEach((f) => marcar(L.red(f.ap.id, f.ap.bornes[0].id), f.conductor, null, 0));
  else empezarEnAparato();

  // por dónde se puede cruzar cada aparato
  const cruces = new Map(); // red -> [{ ap, de, a, par }]
  L.aps.forEach((ap) => {
    pasosDe(L, ap).forEach(([a, b]) => {
      const par = { ap, usado: false };
      [[a, b], [b, a]].forEach(([de, hacia]) => {
        const r = L.red(ap.id, de);
        if (!cruces.has(r)) cruces.set(r, []);
        cruces.get(r).push({ ap, de, a: hacia, par });
      });
    });
  });
  const usados = new Map();
  const correr = () => {
    for (let i = 0; i < cola.length; i += 1) {
      const red = cola[i];
      const marca = marcas.get(red);
      (cruces.get(red) || []).forEach((x) => {
        if (x.par.usado) return;
        const destino = L.red(x.ap.id, x.a);
        if (destino === red) return;
        x.par.usado = true;
        if (!usados.has(x.ap.id)) usados.set(x.ap.id, []);
        usados.get(x.ap.id).push({ entra: x.de, sale: x.a, red, destino });
        marcar(destino, marca.conductor, x.ap.id, marca.dist + 1);
      });
    }
  };
  correr();
  // hay bornes de acometida pero desde ellos no se llega a ningún aparato (falta el cable a la térmica general):
  // en vez de dejar el diagrama vacío, se muestra lo que hay empezando por el primer aparato cableado
  let suelta = false;
  if (!sinAcometida && usados.size === 0) {
    const antes = new Map(marcas);
    marcas.clear();
    cola.length = 0;
    empezarEnAparato();
    if (inicio) { suelta = true; correr(); } else { antes.forEach((v, k) => marcas.set(k, v)); }
  }
  return { marcas, usados, fuentes, sinAcometida, inicio, suelta };
}

function seccionesDe(L, puntos) {
  const s = new Set();
  const marcasCable = new Set();
  puntos.forEach(([item, borne]) => L.cablesDe(item, borne).forEach((c) => {
    const v = Number(c.seccion);
    if (Number.isFinite(v) && v > 0) s.add(v);
    const e = texto(c.etiqueta || '', 40).trim();
    if (e) marcasCable.add(e);
  }));
  return { secciones: [...s].sort((a, b) => a - b), marcas: [...marcasCable].sort(natural) };
}

/** "2,5 mm²" o "1,5 a 2,5 mm²"; '' si no hay cables. */
export function textoSeccion(secciones) {
  if (!Array.isArray(secciones) || !secciones.length) return '';
  if (secciones.length === 1) return `${mm2(secciones[0])} mm²`;
  return `${mm2(secciones[0])} a ${mm2(secciones[secciones.length - 1])} mm²`;
}

/** De qué son los bornes de una tira: "Soplador", "Bomba", "Drenaje"... */
function detalleDeBornes(ap, ids) {
  const palabras = unicos(ids.map((id) => {
    const b = ap.porId.get(id);
    return b ? (nombreDeBorne(b).split(/\s+/)[0] || '') : '';
  }).filter(Boolean));
  return palabras.join(', ');
}

// ---------------------------------------------------------------------------
// 1. Unifilar de potencia
// ---------------------------------------------------------------------------
/**
 * Árbol de potencia leído de los cables. Devuelve
 * { hay, raiz, ramas, tierra, faltantes }
 *   hay       false si el tablero no tiene ningún cable que sirva
 *   raiz      nodo de la acometida; cada nodo = { tipo, item, nombre, que, clase, calibre, conductores, secciones, marcas, hijos, ... }
 *             tipo: 'acometida' | 'aparato' | 'distribucion' | 'bornes' (carga en una bornera: bornes, detalle) | 'consumo' (aparatos que alimenta)
 *   ramas     [[nodo, nodo, ...]] caminos de la acometida a cada punta
 *   tierra    { desde, barra, llegaA: [{ nombre, borne }], secciones } o null
 *   faltantes [textos] lo que no se pudo seguir
 */
export function arbolDePotencia(t, cat) {
  const L = leer(t, cat);
  const faltantes = [];
  const nodo = (tipo, extra) => ({ tipo, item: null, nombre: '', que: '', clase: '', calibre: null, conductores: [], secciones: [], marcas: [], hijos: [], ...extra });
  const raizNodo = nodo('acometida', { nombre: 'Acometida', que: 'entrada de la red' });
  if (!L.cables.length) {
    return { hay: false, raiz: raizNodo, ramas: [], tierra: null, faltantes: L.rotos ? [`Hay ${L.rotos} ${L.rotos === 1 ? 'cable que no se puede leer' : 'cables que no se pueden leer'} (apuntan a un aparato o a un borne que ya no existe).`] : [] };
  }
  const P = seguirPotencia(L);
  if (P.sinAcometida || P.suelta) {
    if (P.inicio) {
      faltantes.push(P.suelta
        ? `Los bornes de acometida (${P.fuentes.map((f) => f.conductor).join(', ')}) no están unidos con ningún aparato: el diagrama empieza en ${nombreLargo(P.inicio)} y nombra los conductores L1, L2, L3, N.`
        : `No se encontraron los bornes de acometida (R, S, T, N): el diagrama empieza en ${nombreLargo(P.inicio)}.`);
      raizNodo.nombre = 'Entrada';
      raizNodo.que = P.suelta ? 'falta unir con la acometida' : 'sin bornes de acometida';
      raizNodo.conductores = unicos([...P.marcas.values()].filter((m) => m.dist === 0).map((m) => m.conductor)).sort(ordenConductor);
    } else {
      faltantes.push('No se encontraron los bornes de acometida (R, S, T, N) ni una térmica cableada por donde empezar.');
    }
  } else {
    raizNodo.conductores = P.fuentes.map((f) => f.conductor);
    raizNodo.acometida = P.fuentes.map((f) => ({ item: f.ap.id, conductor: f.conductor }));
    const sueltas = P.fuentes.filter((f) => !L.cablesDe(f.ap.id, f.ap.bornes[0].id).length && !(f.ap.bornes[1] && L.cablesDe(f.ap.id, f.ap.bornes[1].id).length));
    if (sueltas.length) faltantes.push(`${sueltas.length === 1 ? 'El borne de acometida' : 'Los bornes de acometida'} ${sueltas.map((f) => f.conductor).join(', ')} no ${sueltas.length === 1 ? 'tiene' : 'tienen'} ningún cable.`);
  }

  // --- un nodo por aparato atravesado y uno por bloque de distribución ---
  const nodos = new Map(); // clave -> nodo
  const distDeRed = new Map();
  const distribuidorEn = (red) => {
    if (distDeRed.has(red)) return distDeRed.get(red);
    const m = L.miembros(red).find((x) => x.ap.modelo.clase === 'distribuidor' && x.borne.tipo !== 'tierra');
    const d = m ? m.ap : null;
    distDeRed.set(red, d);
    return d;
  };
  const nodoDeAparato = (ap) => {
    const k = `a:${ap.id}`;
    if (!nodos.has(k)) nodos.set(k, nodo('aparato', { item: ap.id, nombre: ap.nombre, que: queEs(ap), clase: ap.modelo.clase, calibre: ap.modelo.calibre || null, _ap: ap }));
    return nodos.get(k);
  };
  const nodoDeDistribuidor = (ap) => {
    const k = `d:${ap.id}`;
    if (!nodos.has(k)) nodos.set(k, nodo('distribucion', { item: ap.id, nombre: ap.nombre, que: 'bloque de distribución', clase: 'distribuidor', _ap: ap, _redes: [] }));
    return nodos.get(k);
  };
  /** Nodo del que cuelga lo que está conectado a una red ya marcada. */
  const duenoDeRed = (red) => {
    const d = distribuidorEn(red);
    if (d) {
      const n = nodoDeDistribuidor(d);
      if (!n._redes.includes(red)) n._redes.push(red);
      return n;
    }
    const m = P.marcas.get(red);
    if (!m || m.productor == null) return raizNodo;
    return nodoDeAparato(L.aps.get(m.productor));
  };

  P.marcas.forEach((m, red) => { if (distribuidorEn(red)) duenoDeRed(red); });

  const padreDe = new Map();
  const colgar = (hijo, padre) => {
    if (padreDe.has(hijo) || hijo === raizNodo || hijo === padre) return;
    // nunca un ciclo: si el padre ya cuelga del hijo, se lo cuelga de la acometida
    for (let x = padre; x; x = padreDe.get(x)) if (x === hijo) { padre = raizNodo; break; }
    padreDe.set(hijo, padre);
    padre.hijos.push(hijo);
  };

  const profundidad = (ap) => Math.min(...P.usados.get(ap.id).map((u) => P.marcas.get(u.red).dist));
  const atravesados = [...P.usados.keys()].map((id) => L.aps.get(id)).sort((a, b) => profundidad(a) - profundidad(b) || natural(a.nombre, b.nombre));
  atravesados.forEach((ap) => {
    const usos = P.usados.get(ap.id);
    // la rama la define la fase: el neutro puede llegar por otro camino más corto
    const conMarca = usos.map((u) => ({ u, m: P.marcas.get(u.red) }));
    // las entradas verdaderas son las redes que no fabricó el mismo aparato (el neutro en serie por dos polos)
    const deAfuera = conMarca.filter((x) => x.m.productor !== ap.id);
    const base = deAfuera.length ? deAfuera : conMarca;
    const elegido = base.filter((x) => x.m.conductor !== 'N').sort((a, b) => a.m.dist - b.m.dist)[0] || base.slice().sort((a, b) => a.m.dist - b.m.dist)[0];
    const n = nodoDeAparato(ap);
    n.conductores = unicos(base.map((x) => x.m.conductor)).sort(ordenConductor);
    const s = seccionesDe(L, base.map((x) => [ap.id, x.u.entra]));
    n.secciones = s.secciones;
    n.marcas = s.marcas;
    const padre = duenoDeRed(elegido.u.red);
    colgar(n, padre);
  });
  // los bloques de distribución cuelgan de quien alimenta sus barras
  nodos.forEach((n) => {
    if (n.tipo !== 'distribucion') return;
    const redes = n._redes.slice().sort((a, b) => P.marcas.get(a).dist - P.marcas.get(b).dist);
    const m = P.marcas.get(redes[0]);
    const padre = m.productor == null ? raizNodo : nodoDeAparato(L.aps.get(m.productor));
    n.conductores = unicos(n._redes.map((r) => P.marcas.get(r).conductor)).sort(ordenConductor);
    const entradas = [];
    n._ap.bornes.forEach((b) => { if (n._redes.includes(L.red(n._ap.id, b.id))) entradas.push([n._ap.id, b.id]); });
    // la sección del tramo que llega: la del cable más grueso de cada barra
    const s = seccionesDe(L, entradas);
    n.secciones = s.secciones.length ? [s.secciones[s.secciones.length - 1]] : [];
    colgar(n, padre);
  });
  // algún aparato atravesado cuyo padre todavía no quedó colgado (no debería pasar): a la acometida
  nodos.forEach((n) => { if (!padreDe.has(n)) colgar(n, raizNodo); });

  // --- puntas: bornes de salida y aparatos que solo consumen ---
  const hojasBornes = new Map(); // nodo -> Map(item -> hoja)
  const hojasConsumo = new Map(); // nodo -> hoja
  P.marcas.forEach((marca, red) => {
    const dueno = duenoDeRed(red);
    L.miembros(red).forEach(({ ap, borne }) => {
      if (esTira(ap)) {
        if (!L.redConCables(red)) return;
        if (!hojasBornes.has(dueno)) hojasBornes.set(dueno, new Map());
        const porItem = hojasBornes.get(dueno);
        if (!porItem.has(ap.id)) porItem.set(ap.id, nodo('bornes', { item: ap.id, nombre: ap.nombre, que: 'bornes', clase: 'paso', bornes: [], _ap: ap }));
        const h = porItem.get(ap.id);
        const base = baseDeBorne(ap, borne.id);
        if (!h.bornes.includes(base)) h.bornes.push(base);
        if (!h.conductores.includes(marca.conductor)) h.conductores.push(marca.conductor);
        return;
      }
      if (P.usados.has(ap.id) || ap.modelo.clase === 'paso' || ap.modelo.clase === 'distribuidor') return;
      const alim = [].concat(Array.isArray(ap.modelo.alimentacion) ? ap.modelo.alimentacion : [], Array.isArray(ap.modelo.vigila) ? ap.modelo.vigila : []);
      if (!alim.includes(borne.id) || !L.cablesDe(ap.id, borne.id).length) return;
      if (!hojasConsumo.has(dueno)) hojasConsumo.set(dueno, nodo('consumo', { nombre: 'Alimenta', que: 'mando y control', aparatos: [], _puntos: [] }));
      const h = hojasConsumo.get(dueno);
      if (!h.aparatos.some((x) => x.item === ap.id)) h.aparatos.push({ item: ap.id, nombre: nombreLargo(ap), clase: ap.modelo.clase });
      h._puntos.push([ap.id, borne.id]);
      if (!h.conductores.includes(marca.conductor)) h.conductores.push(marca.conductor);
    });
  });
  // una carga que recibe parte de sus bornes más arriba (el neutro directo de la térmica) se junta con la de más abajo
  const hojaAbajo = (n, item) => {
    for (const h of n.hijos) {
      if (h.tipo !== 'aparato' && h.tipo !== 'distribucion') continue;
      const mia = hojasBornes.has(h) ? hojasBornes.get(h).get(item) : null;
      const mas = hojaAbajo(h, item);
      if (mas) return mas;
      if (mia) return mia;
    }
    return null;
  };
  hojasBornes.forEach((porItem, dueno) => {
    [...porItem.entries()].forEach(([item, h]) => {
      const abajo = hojaAbajo(dueno, item);
      if (!abajo || abajo === h) return;
      h.bornes.forEach((b) => { if (!abajo.bornes.includes(b)) abajo.bornes.push(b); });
      h.conductores.forEach((x) => { if (!abajo.conductores.includes(x)) abajo.conductores.push(x); });
      porItem.delete(item);
    });
  });
  hojasBornes.forEach((porItem, dueno) => porItem.forEach((h) => {
    h.bornes.sort(natural);
    h.conductores.sort(ordenConductor);
    h.detalle = detalleDeBornes(h._ap, h.bornes);
    const puntos = [];
    h.bornes.forEach((b) => (h._ap.modelo.puentes.find((g) => g[0] === b) || [b]).forEach((x) => puntos.push([h._ap.id, x])));
    const s = seccionesDe(L, puntos);
    h.secciones = s.secciones;
    h.marcas = s.marcas;
    dueno.hijos.push(h);
  }));
  hojasConsumo.forEach((h, dueno) => {
    h.aparatos.sort((a, b) => natural(a.nombre, b.nombre));
    h.conductores.sort(ordenConductor);
    const s = seccionesDe(L, h._puntos);
    h.secciones = s.secciones;
    h.marcas = s.marcas;
    h.lista = compactarNombres(h.aparatos.map((x) => x.nombre));
    dueno.hijos.push(h);
  });

  // --- orden de las ramas, caminos y lo que quedó colgando ---
  const pesoTipo = { aparato: 0, distribucion: 0, bornes: 1, consumo: 2 };
  const ramas = [];
  const recorrer = (n, camino) => {
    n.hijos.sort((a, b) => pesoTipo[a.tipo] - pesoTipo[b.tipo] || natural(a.nombre, b.nombre) || natural(a.que, b.que));
    const aca = camino.concat(n);
    if (!n.hijos.length) {
      ramas.push(aca);
      if (n.tipo === 'aparato') faltantes.push(`De ${nombreLargo(n._ap)} no sigue ningún cable hacia abajo: la rama se corta ahí.`);
      if (n.tipo === 'distribucion') faltantes.push(`Del ${nombreLargo(n._ap)} no sale ningún cable.`);
      return;
    }
    n.hijos.forEach((h) => recorrer(h, aca));
  };
  recorrer(raizNodo, []);

  // aparatos de potencia a los que no se llegó
  const sinLlegar = [];
  const sinCables = [];
  L.aps.forEach((ap) => {
    if (!['interruptor', 'diferencial', 'guardamotor', 'contactor'].includes(ap.modelo.clase) || P.usados.has(ap.id)) return;
    if (P.inicio === ap) return;
    const tiene = ap.modelo.polos.some((p) => L.cablesDe(ap.id, p[0]).length || L.cablesDe(ap.id, p[1]).length);
    (tiene ? sinLlegar : sinCables).push(nombreLargo(ap));
  });
  if (sinLlegar.length) faltantes.push(`No se pudo seguir desde la acometida hasta: ${compactarNombres(sinLlegar).join(', ')}. Tienen cables, pero no los une ninguno con lo de arriba.`);
  if (sinCables.length) faltantes.push(`Sin cables de potencia: ${compactarNombres(sinCables).join(', ')}.`);
  if (L.rotos) faltantes.push(`Hay ${L.rotos} ${L.rotos === 1 ? 'cable que no se puede leer' : 'cables que no se pueden leer'} (apuntan a un aparato o a un borne que ya no existe).`);

  // --- tierra ---
  let tierra = null;
  const bornePE = [...L.aps.values()].find((ap) => esAcometida(ap) && ap.bornes[0].tipo === 'tierra');
  if (bornePE) {
    const red = L.red(bornePE.id, bornePE.bornes[0].id);
    const llegaA = [];
    let barra = null;
    const puntos = [];
    L.miembros(red).forEach(({ ap, borne }) => {
      if (ap === bornePE) { puntos.push([ap.id, borne.id]); return; }
      if (ap.modelo.clase === 'distribuidor') { barra = ap.nombre; return; }
      if (!L.cablesDe(ap.id, borne.id).length) return;
      puntos.push([ap.id, borne.id]);
      llegaA.push({ item: ap.id, nombre: ap.nombre, borne: esTira(ap) ? baseDeBorne(ap, borne.id) : borne.id });
    });
    llegaA.sort((a, b) => natural(a.nombre, b.nombre));
    tierra = { desde: bornePE.nombre, barra, llegaA, secciones: seccionesDe(L, puntos).secciones };
    if (!llegaA.length && !L.cablesDe(bornePE.id, bornePE.bornes[0].id).length) faltantes.push('El borne de tierra (PE) no tiene ningún cable.');
  }

  // limpia lo interno
  const limpiar = (n) => { delete n._ap; delete n._redes; delete n._puntos; n.hijos.forEach(limpiar); };
  limpiar(raizNodo);
  return { hay: true, raiz: raizNodo, ramas, tierra, faltantes };
}

// ---------------------------------------------------------------------------
// 2. Mando: entradas y salidas de cada LOGO!
// ---------------------------------------------------------------------------
/** Cargas (bornes de una tira) a las que llega lo que conmuta un aparato, siguiendo la potencia hacia abajo. */
function cargasDe(L, P, ap) {
  const vistos = new Set();
  const cola = [];
  const salidas = new Map(); // item -> { ap, bornes }
  const entrar = (red) => { if (!vistos.has(red)) { vistos.add(red); cola.push(red); } };
  const usos = P.usados.get(ap.id);
  if (usos) {
    // el aparato está en el unifilar: se sale por donde sale la potencia
    usos.forEach((u) => vistos.add(u.red));
    usos.forEach((u) => { vistos.delete(u.destino); });
    usos.forEach((u) => entrar(u.destino));
  } else {
    // no le llega potencia marcada (un relé que conmuta el mando): se mira qué hay del otro lado de sus contactos
    (ap.modelo.contactos || []).forEach((k) => {
      if (!k || !ap.porId.has(k.comun)) return;
      if (ap.modelo.clase !== 'rele' && ap.porId.get(k.comun).tipo === 'mando') return; // auxiliares de mando
      vistos.add(L.red(ap.id, k.comun));
      [k.na, k.nc].forEach((x) => { if (x && ap.porId.has(x)) entrar(L.red(ap.id, x)); });
    });
  }
  for (let i = 0; i < cola.length && i < 400; i += 1) {
    const red = cola[i];
    if (!L.redConCables(red)) continue;
    L.miembros(red).forEach(({ ap: otro, borne }) => {
      if (esTira(otro)) {
        if (!salidas.has(otro.id)) salidas.set(otro.id, { ap: otro, bornes: [] });
        const base = baseDeBorne(otro, borne.id);
        if (!salidas.get(otro.id).bornes.includes(base)) salidas.get(otro.id).bornes.push(base);
        return;
      }
      if (otro === ap) return;
      (P.usados.get(otro.id) || []).forEach((u) => { if (u.red === red) entrar(u.destino); });
    });
  }
  return [...salidas.values()].map((s) => {
    s.bornes.sort(natural);
    return { item: s.ap.id, nombre: s.ap.nombre, bornes: s.bornes, detalle: detalleDeBornes(s.ap, s.bornes) };
  }).sort((a, b) => natural(a.nombre, b.nombre));
}

const textoCarga = (c) => `${c.nombre}, ${c.bornes.length === 1 ? 'borne' : 'bornes'} ${c.bornes.join(', ')}${c.detalle ? ` (${c.detalle})` : ''}`;

/**
 * Qué hay en cada entrada y qué maneja cada salida de cada LOGO!, siguiendo los cables.
 * Devuelve { hay, logos: [{ item, nombre, alimentacion: { fase, neutro }, entradas: [...], salidas: [...] }], faltantes }
 *   entrada = { id: 'I1', usada, marca, origen: [{ item, nombre, borne, detalle }], comun, texto, sinSeguir }
 *   salida  = { id: 'Q1', usada, marca, comun, pasos: [{ item, nombre, detalle }], destinos: [{ item, nombre, borne, detalle }], maneja: [{ item, nombre, bornes, detalle }], texto, sinSeguir }
 */
export function mandoDeLogos(t, cat) {
  const L = leer(t, cat);
  const faltantes = [];
  const logos = [];
  const hay = L.cables.length > 0;
  const lista = [...L.aps.values()].filter((ap) => ap.modelo.clase === 'logo').sort((a, b) => natural(a.nombre, b.nombre));
  if (!hay) return { hay, logos: [], faltantes: [], cuantos: lista.length };
  const P = seguirPotencia(L);
  const marcaDe = (item, borne) => unicos(L.cablesDe(item, borne).map((c) => texto(c.etiqueta || '', 40).trim()).filter(Boolean)).join(' / ');
  const esEntradaDeLogo = (ap, borneId) => ap.modelo.clase === 'logo' && ap.modelo.entradas.includes(borneId);
  const esSalidaDeLogo = (ap, borneId) => ap.modelo.clase === 'logo' && ap.modelo.salidas.some((s) => s.includes(borneId));
  const contactoDe = (ap, borneId) => (Array.isArray(ap.modelo.contactos) ? ap.modelo.contactos : []).find((k) => k && (k.comun === borneId || k.na === borneId || k.nc === borneId)) || null;
  const nombreContacto = (k) => [k.comun, k.na || k.nc].filter(Boolean).join('-');

  /** De dónde sale la fase de una red: "la fase del mando", "la fase R"... o null. */
  const faseDe = (red, redMando) => {
    if (redMando != null && red === redMando) return 'la fase del mando';
    const m = P.marcas.get(red);
    if (m) return m.conductor === 'N' ? 'el neutro' : `la fase ${m.conductor}`;
    return null;
  };

  lista.forEach((plc) => {
    const m = plc.modelo;
    const alim = Array.isArray(m.alimentacion) ? m.alimentacion : [];
    const redMando = alim[0] && plc.porId.has(alim[0]) && L.cablesDe(plc.id, alim[0]).length ? L.red(plc.id, alim[0]) : null;
    const desde = (borne) => {
      if (!borne || !plc.porId.has(borne)) return { borne: borne || null, conectado: false, desde: '' };
      const conectado = L.cablesDe(plc.id, borne).length > 0;
      const marca = conectado ? P.marcas.get(L.red(plc.id, borne)) : null;
      const prod = marca && marca.productor != null ? nombreLargo(L.aps.get(marca.productor)) : '';
      return { borne, conectado, desde: prod, conductor: marca ? marca.conductor : '' };
    };
    const info = { item: plc.id, nombre: plc.nombre, alimentacion: { fase: desde(alim[0]), neutro: desde(alim[1]) }, entradas: [], salidas: [] };
    if (!info.alimentacion.fase.conectado || !info.alimentacion.neutro.conectado) faltantes.push(`${plc.nombre}: falta cablear la alimentación (${[!info.alimentacion.fase.conectado ? alim[0] || 'fase' : '', !info.alimentacion.neutro.conectado ? alim[1] || 'neutro' : ''].filter(Boolean).join(' y ')}).`);

    // --- entradas ---
    m.entradas.forEach((id) => {
      const e = { id, usada: L.cablesDe(plc.id, id).length > 0, marca: marcaDe(plc.id, id), origen: [], comun: '', texto: '', sinSeguir: '' };
      info.entradas.push(e);
      if (!e.usada) { e.texto = 'Libre'; return; }
      const vistas = new Set();
      const directos = [];
      const comunes = [];
      const seguir = (red, nivel) => {
        if (vistas.has(red) || nivel > 5) return;
        vistas.add(red);
        L.miembros(red).forEach(({ ap, borne }) => {
          if (ap.modelo.clase === 'logo') return;
          if (!L.cablesDe(ap.id, borne.id).length) return;
          const k = contactoDe(ap, borne.id);
          if (k && k.comun !== borne.id && ap.porId.has(k.comun)) {
            const nb = nombreDeBorne(borne);
            const detalle = borne.tipo === 'fase' || borne.tipo === 'neutro'
              ? `salida ${borne.id}`
              : `contacto ${k.comun}-${borne.id}, ${/:/.test(nb) ? nb.replace(/^[^:]*:\s*/, '') : (k.nc === borne.id ? 'cerrado en reposo' : 'abierto en reposo')}`;
            e.origen.push({ item: ap.id, nombre: nombreLargo(ap), borne: borne.id, detalle });
            const redComun = L.red(ap.id, k.comun);
            if (!L.cablesDe(ap.id, k.comun).length) { comunes.push({ falta: `el común ${k.comun} de ${nombreLargo(ap)} está sin cablear` }); return; }
            const f = faseDe(redComun, redMando);
            if (f) { comunes.push({ fase: f }); return; }
            const antes = e.origen.length;
            seguir(redComun, nivel + 1);
            if (e.origen.length === antes) comunes.push({ falta: `no se pudo seguir de dónde viene el común ${k.comun} de ${nombreLargo(ap)}` });
            return;
          }
          if (k) return; // el común de un contacto colgado de la entrada: no dice nada
          if (esTira(ap)) directos.push({ item: ap.id, nombre: ap.nombre, borne: baseDeBorne(ap, borne.id), detalle: `viene de afuera por el borne ${baseDeBorne(ap, borne.id)} de ${ap.nombre}` });
          else if (ap.modelo.clase !== 'paso') directos.push({ item: ap.id, nombre: nombreLargo(ap), borne: borne.id, detalle: `directo del borne ${borne.id}` });
        });
      };
      const red = L.red(plc.id, id);
      seguir(red, 0);
      if (!e.origen.length) {
        const f = faseDe(red, redMando);
        if (directos.length) {
          // sin contacto de por medio: se muestra de dónde cuelga
          const vistos = new Set();
          directos.forEach((d) => { if (!vistos.has(d.item)) { vistos.add(d.item); e.origen.push(d); } });
          if (f) e.comun = f;
        } else {
          e.sinSeguir = 'El cable de esta entrada solo llega a otras entradas: no se pudo seguir hasta un aparato.';
        }
      }
      const fases = unicos(comunes.filter((x) => x.fase).map((x) => x.fase));
      const faltas = unicos(comunes.filter((x) => x.falta).map((x) => x.falta));
      if (fases.length) e.comun = fases.join(' y ');
      if (faltas.length) e.sinSeguir = `${faltas.join('; ')}.`.replace(/^./, (c) => c.toUpperCase());
      if (e.origen.length) {
        const partes = e.origen.map((o) => `${o.nombre} (${o.detalle})`);
        e.texto = partes.length > 1 ? partes.reverse().join(' → ') : partes[0];
        if (e.comun) e.texto += `, con ${e.comun}`;
      } else {
        e.texto = 'No se pudo seguir';
      }
      if (e.sinSeguir) faltantes.push(`${plc.nombre}, entrada ${id}: ${e.sinSeguir}`);
    });

    // --- salidas ---
    m.salidas.forEach((par, i) => {
      const id = `Q${i + 1}`;
      const [q1, q2] = par;
      const s = { id, usada: false, marca: '', comun: '', pasos: [], destinos: [], maneja: [], texto: '', sinSeguir: '' };
      info.salidas.push(s);
      const c1 = plc.porId.has(q1) ? L.cablesDe(plc.id, q1).length : 0;
      const c2 = plc.porId.has(q2) ? L.cablesDe(plc.id, q2).length : 0;
      s.usada = c1 + c2 > 0;
      if (!s.usada) { s.texto = 'Libre'; return; }
      s.marca = marcaDe(plc.id, q2) || marcaDe(plc.id, q1);
      if (c1) s.comun = faseDe(L.red(plc.id, q1), redMando) || 'no se pudo seguir de dónde viene';
      if (!c2) {
        s.sinSeguir = `El borne ${q2} (hacia la carga) está sin cablear.`;
        s.texto = 'No se pudo seguir';
        faltantes.push(`${plc.nombre}, salida ${id}: ${s.sinSeguir}`);
        return;
      }
      const vistas = new Set();
      const seguir = (red, nivel) => {
        if (vistas.has(red) || nivel > 5) return;
        vistas.add(red);
        L.miembros(red).forEach(({ ap, borne }) => {
          if (ap === plc && (borne.id === q2 || borne.id === q1)) return;
          if (!L.cablesDe(ap.id, borne.id).length && !esTira(ap)) return;
          if (ap.modelo.clase === 'logo') {
            // otras salidas en paralelo (la alarma común) no son un destino
            if (!esSalidaDeLogo(ap, borne.id) && !esEntradaDeLogo(ap, borne.id)) return;
            if (esEntradaDeLogo(ap, borne.id)) s.destinos.push({ item: ap.id, nombre: ap.nombre, borne: borne.id, detalle: `entrada ${borne.id}` });
            return;
          }
          if (Array.isArray(ap.modelo.bobina) && ap.modelo.bobina.includes(borne.id)) {
            if (!s.destinos.some((d) => d.item === ap.id)) s.destinos.push({ item: ap.id, nombre: nombreLargo(ap), borne: borne.id, detalle: `bobina ${borne.id}`, bobina: true });
            return;
          }
          const k = contactoDe(ap, borne.id);
          if (k) {
            const otros = borne.id === k.comun ? [k.na, k.nc] : [k.comun];
            const con = otros.filter((x) => x && ap.porId.has(x) && L.cablesDe(ap.id, x).length);
            if (!con.length) return;
            s.pasos.push({ item: ap.id, nombre: nombreLargo(ap), detalle: `contacto ${nombreContacto(k)}` });
            con.forEach((x) => seguir(L.red(ap.id, x), nivel + 1));
            return;
          }
          if (esTira(ap)) {
            if (!L.redConCables(red)) return;
            const base = baseDeBorne(ap, borne.id);
            if (!s.destinos.some((d) => d.item === ap.id && d.borne === base)) s.destinos.push({ item: ap.id, nombre: ap.nombre, borne: base, detalle: `borne ${base}${nombreDeBorne(borne) ? ` (${nombreDeBorne(borne)})` : ''}` });
            return;
          }
          if (ap.modelo.clase === 'paso' || ap.modelo.clase === 'distribuidor') return;
          if (!s.destinos.some((d) => d.item === ap.id)) s.destinos.push({ item: ap.id, nombre: nombreLargo(ap), borne: borne.id, detalle: `borne ${borne.id}` });
        });
      };
      seguir(L.red(plc.id, q2), 0);
      s.destinos.sort((a, b) => (b.bobina ? 1 : 0) - (a.bobina ? 1 : 0) || natural(a.nombre, b.nombre));
      const conBobina = s.destinos.filter((d) => d.bobina);
      conBobina.forEach((d) => cargasDe(L, P, L.aps.get(d.item)).forEach((c) => {
        const ya = s.maneja.find((x) => x.item === c.item);
        if (ya) { c.bornes.forEach((b) => { if (!ya.bornes.includes(b)) ya.bornes.push(b); }); ya.bornes.sort(natural); ya.detalle = unicos(`${ya.detalle}, ${c.detalle}`.split(', ').filter(Boolean)).join(', '); } else s.maneja.push(c);
      }));
      if (!s.destinos.length) {
        s.sinSeguir = s.pasos.length ? `Pasa por ${s.pasos.map((p) => `${p.nombre} (${p.detalle})`).join(' y ')}, pero del otro lado no llega a ningún aparato.` : 'El cable de esta salida no llega a ningún aparato.';
        s.texto = 'No se pudo seguir';
        faltantes.push(`${plc.nombre}, salida ${id}: ${s.sinSeguir}`);
        return;
      }
      s.texto = s.destinos.map((d) => `${d.nombre} (${d.detalle})`).join(' y ');
      if (s.pasos.length) s.texto += `, pasando por ${unicos(s.pasos.map((p) => `${p.nombre} (${p.detalle})`)).join(' y ')}`;
      if (!c1) {
        s.sinSeguir = `El común de la salida (${q1}) está sin cablear.`;
        faltantes.push(`${plc.nombre}, salida ${id}: ${s.sinSeguir}`);
      }
    });
    logos.push(info);
  });
  return { hay, logos, faltantes, cuantos: lista.length };
}

// ---------------------------------------------------------------------------
// 3. Bornera
// ---------------------------------------------------------------------------
/**
 * Tabla de bornes de la acometida y de cada tira de bornes.
 * Devuelve { hay, grupos: [{ titulo, item, acometida, filas, libres }], sinNumero, faltantes }
 *   fila  = { item, borne, nombre, tipo, cables: [{ id, marca, seccion, color, lado, viene, vieneItem, vieneBorne, propuesto }] }
 *   libres = bornes del grupo sin ningún cable
 */
export function tablaDeBornera(t, cat) {
  const L = leer(t, cat);
  const grupos = [];
  let sinNumero = 0;
  const contados = new Set();
  const cablesDeFila = (ap, ids) => {
    const out = [];
    ids.forEach((id) => {
      const b = ap.porId.get(id);
      if (!b) return;
      L.cablesDe(ap.id, id).forEach((c) => {
        const otro = L.otroExtremo(c, ap.id, id);
        const apOtro = L.aps.get(otro.item);
        const marca = texto(c.etiqueta || '', 40).trim();
        if (!marca && !contados.has(c)) { contados.add(c); sinNumero += 1; }
        out.push({
          id: c.id, marca, seccion: Number(c.seccion) > 0 ? Number(c.seccion) : null, color: texto(c.color || '', 20), lado: b.lado,
          viene: `${nombreLargo(apOtro)}, borne ${otro.borne}`, vieneItem: otro.item, vieneBorne: otro.borne, propuesto: c.propuesto === true,
        });
      });
    });
    return out;
  };
  const TIPO = { fase: 'Fase', neutro: 'Neutro', tierra: 'Tierra', mando: 'Mando' };

  const sueltos = [...L.aps.values()].filter(esAcometida).sort((a, b) => ordenConductor(rotuloDe(a) || 'Z', rotuloDe(b) || 'Z') || natural(a.nombre, b.nombre));
  if (sueltos.length) {
    const g = { titulo: 'Acometida', item: null, acometida: true, filas: [], libres: [] };
    sueltos.forEach((ap) => {
      const ids = ap.bornes.map((b) => b.id);
      const tipo = ap.bornes[0].tipo;
      const rot = texto(ap.it.etiqueta || '', 20).trim() || '—';
      const fila = { item: ap.id, borne: rot, nombre: tipo === 'fase' ? `Fase ${rot}` : TIPO[tipo] || '', tipo, cables: cablesDeFila(ap, ids) };
      g.filas.push(fila);
      if (!fila.cables.length) g.libres.push(rot);
    });
    grupos.push(g);
  }
  [...L.aps.values()].filter(esTira).sort((a, b) => natural(a.nombre, b.nombre)).forEach((ap) => {
    const g = { titulo: ap.nombre, item: ap.id, acometida: false, filas: [], libres: [] };
    const hechos = new Set();
    ap.bornes.forEach((b) => {
      const base = baseDeBorne(ap, b.id);
      if (hechos.has(base)) return;
      hechos.add(base);
      const ids = (ap.modelo.puentes || []).find((p) => Array.isArray(p) && p[0] === base) || [base];
      const primero = ap.porId.get(base) || b;
      const fila = { item: ap.id, borne: base, nombre: nombreDeBorne(primero), tipo: primero.tipo, cables: cablesDeFila(ap, ids) };
      g.filas.push(fila);
      if (!fila.cables.length) g.libres.push(base);
    });
    grupos.push(g);
  });
  const faltantes = [];
  if (L.cables.length && !grupos.length) faltantes.push('Este tablero no tiene bornes de acometida ni borneras de salida.');
  if (L.rotos) faltantes.push(`Hay ${L.rotos} ${L.rotos === 1 ? 'cable que no se puede leer' : 'cables que no se pueden leer'} (apuntan a un aparato o a un borne que ya no existe).`);
  return { hay: L.cables.length > 0, grupos, sinNumero, faltantes };
}

// ---------------------------------------------------------------------------
// Dibujo del unifilar (SVG como texto; sirve igual en pantalla y en papel)
// ---------------------------------------------------------------------------
const COL = 112; // ancho de una rama
const NIVEL = 80; // alto de un escalón en pantalla
const NIVEL_IMPRESO = 72;
const MARGEN = 14;
const X_LINEA = 20; // dónde cae la línea dentro de su columna
const escXml = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Dibujo de un aparato sobre una línea vertical en x, centrado en cy. Devuelve { svg, corte: [desde, hasta] | null }. */
function simbolo(clase, x, cy) {
  const hoja = `<line x1="${x}" y1="${cy + 10}" x2="${x - 10}" y2="${cy - 9}"/>`;
  switch (clase) {
    case 'interruptor':
      return { corte: [cy - 10, cy + 10], svg: `${hoja}<path d="M${x - 3.5} ${cy - 13.5}l7 7m0 -7l-7 7"/>` };
    case 'diferencial':
      return { corte: [cy - 10, cy + 10], svg: `${hoja}<path d="M${x - 3.5} ${cy - 13.5}l7 7m0 -7l-7 7"/><ellipse cx="${x}" cy="${cy + 18}" rx="8" ry="4" class="dg-hueco"/><line x1="${x - 5}" y1="${cy + 1}" x2="${x - 8}" y2="${cy + 16}" class="dg-fina"/>` };
    case 'guardamotor':
      return { corte: [cy - 10, cy + 10], svg: `${hoja}<path d="M${x - 3.5} ${cy - 13.5}l7 7m0 -7l-7 7"/><rect x="${x - 6}" y="${cy + 13}" width="12" height="10" class="dg-relleno"/><path d="M${x - 3} ${cy + 21}v-6h6v6" class="dg-fina"/>` };
    case 'contactor':
      return { corte: [cy - 10, cy + 10], svg: `${hoja}<path d="M${x - 4.5} ${cy - 10}a4.5 4.5 0 0 0 9 0" class="dg-hueco"/>` };
    case 'rele':
      return { corte: [cy - 10, cy + 10], svg: `${hoja}<circle cx="${x}" cy="${cy - 10}" r="1.8" class="dg-punto"/><circle cx="${x}" cy="${cy + 10}" r="1.8" class="dg-punto"/>` };
    case 'bornes':
      return { corte: null, svg: `<circle cx="${x}" cy="${cy}" r="5" class="dg-relleno"/><path d="M${x} ${cy + 5}v12m-4 -5l4 5l4 -5" class="dg-hueco"/>` };
    case 'consumo':
      return { corte: null, svg: `<rect x="${x - 9}" y="${cy - 7}" width="18" height="14" rx="2" class="dg-relleno"/><path d="M${x - 5} ${cy - 2}h10m-10 4h10" class="dg-fina"/>` };
    case 'acometida':
      return { corte: null, svg: `<path d="M${x - 6} ${cy - 12}l6 10l6 -10z" class="dg-punto"/>` };
    case 'distribuidor':
      return { corte: null, svg: `<rect x="${x - 9}" y="${cy - 5}" width="18" height="10" class="dg-punto"/>` };
    default:
      return { corte: null, svg: `<rect x="${x - 10}" y="${cy - 11}" width="20" height="22" rx="2" class="dg-relleno"/>` };
  }
}

/** Parte un texto en renglones de hasta "ancho" letras, sin cortar palabras si se puede. */
function renglones(txt, ancho, max = 4) {
  const palabras = String(txt).split(/\s+/).filter(Boolean);
  const out = [];
  let actual = '';
  palabras.forEach((p) => {
    if (!actual) actual = p;
    else if (`${actual} ${p}`.length <= ancho) actual = `${actual} ${p}`;
    else { out.push(actual); actual = p; }
  });
  if (actual) out.push(actual);
  if (out.length > max) { const resto = out.splice(max - 1); out.push(`${resto[0].slice(0, ancho - 1)}…`); }
  return out;
}

const textoConductores = (n) => (n.conductores && n.conductores.length ? n.conductores.join(' ') : '');
function textoTramo(n) {
  const sec = n.secciones && n.secciones.length ? (n.secciones.length === 1 ? `${mm2(n.secciones[0])} mm²` : `${mm2(n.secciones[0])}–${mm2(n.secciones[n.secciones.length - 1])} mm²`) : '';
  return [textoConductores(n), sec].filter(Boolean).join(' · ');
}
function subtitulo(n) {
  if (n.tipo === 'aparato') return `${n.que}${n.calibre ? ` ${String(n.calibre).replace('.', ',')} A` : ''}`;
  if (n.tipo === 'bornes') return `${n.bornes.length === 1 ? 'borne' : 'bornes'} ${n.bornes.join('·')}`;
  return n.que || '';
}

/** Cuántas columnas ocupa cada nodo. */
function anchoDe(n, memo) {
  if (memo.has(n)) return memo.get(n);
  const a = n.hijos.length ? n.hijos.reduce((s, h) => s + anchoDe(h, memo), 0) : 1;
  memo.set(n, a);
  return a;
}

/**
 * Parte el árbol en pedazos de hasta maxCol ramas, para que entre en una hoja.
 * Cada pedazo es un árbol: el primero trae el tronco; los demás empiezan en "sigue de ...".
 */
function partir(raiz, maxCol) {
  const memo = new Map();
  if (!Number.isFinite(maxCol) || anchoDe(raiz, memo) <= maxCol) return [raiz];
  // el primer nodo del tronco que se abre en varias ramas
  const tronco = [];
  let n = raiz;
  while (n.hijos.length === 1) { tronco.push(n); n = n.hijos[0]; }
  if (n.hijos.length < 2) return [raiz];
  const grupos = [];
  let actual = [];
  let ancho = 0;
  n.hijos.forEach((h) => {
    const a = anchoDe(h, memo);
    if (actual.length && ancho + a > maxCol) { grupos.push(actual); actual = []; ancho = 0; }
    actual.push(h);
    ancho += a;
  });
  if (actual.length) grupos.push(actual);
  if (grupos.length < 2) return [raiz];
  const total = grupos.length;
  return grupos.map((g, i) => {
    if (i === 0) {
      let copia = { ...n, hijos: g, sigue: true };
      for (let k = tronco.length - 1; k >= 0; k -= 1) copia = { ...tronco[k], hijos: [copia] };
      return copia;
    }
    return { ...n, tipo: 'sigue', que: `sigue (parte ${i + 1} de ${total})`, secciones: [], conductores: [], hijos: g, sigue: i < total - 1 };
  });
}

/** SVG del unifilar de un árbol (o pedazo). Devuelve { svg, ancho, alto }. */
function dibujarArbol(raiz, titulo, NIVEL) {
  const memo = new Map();
  const cols = anchoDe(raiz, memo);
  const partes = [];
  let maxY = 0;
  const poner = (n, col, nivel) => {
    const x = MARGEN + col * COL + X_LINEA;
    const y = MARGEN + nivel * NIVEL;
    const cy = y + 42;
    const clase = n.tipo === 'aparato' ? n.clase : n.tipo === 'distribucion' || n.tipo === 'sigue' ? 'distribuidor' : n.tipo;
    const esHoja = n.tipo === 'bornes' || n.tipo === 'consumo';
    const s = simbolo(clase, x, esHoja ? y + 34 : n.tipo === 'acometida' ? y + 22 : cy);
    const fin = y + NIVEL;
    let lineas = '';
    if (n.tipo === 'acometida') lineas = `<line x1="${x}" y1="${y + 20}" x2="${x}" y2="${fin}"/>`;
    else if (esHoja) lineas = `<line x1="${x}" y1="${y}" x2="${x}" y2="${y + 28}"/>`;
    else if (s.corte) lineas = `<line x1="${x}" y1="${y}" x2="${x}" y2="${s.corte[0]}"/><line x1="${x}" y1="${s.corte[1]}" x2="${x}" y2="${fin}"/>`;
    else lineas = `<line x1="${x}" y1="${n.tipo === 'sigue' ? y + 30 : y}" x2="${x}" y2="${fin}"/>`;
    if (!n.hijos.length && !esHoja) lineas += `<path d="M${x - 6} ${fin}h12" class="dg-corta"/>`;
    // marca de varios conductores y sección del tramo que llega
    const tramo = n.tipo === 'acometida' || n.tipo === 'sigue' ? '' : textoTramo(n);
    let textos = '';
    const tx = x + 14;
    if (tramo) {
      lineas += `<path d="M${x - 4} ${y + 14}l8 -8" class="dg-fina"/>`;
      textos += `<text x="${tx - 4}" y="${y + 13}" class="dg-t-tramo">${escXml(tramo)}</text>`;
    }
    const ancho = n.hijos.length || nivel < 1 ? 60 : 15;
    if (n.tipo === 'consumo') {
      textos += `<text x="${tx}" y="${y + 32}" class="dg-t-nombre">Alimenta</text>`;
      const lista = renglones((n.lista || []).join(', '), 16, 6);
      lista.forEach((r, i) => { textos += `<text x="${tx}" y="${y + 45 + i * 12}" class="dg-t-sub">${escXml(r)}</text>`; });
      maxY = Math.max(maxY, y + 45 + lista.length * 12);
    } else if (esHoja) {
      textos += `<text x="${tx}" y="${y + 32}" class="dg-t-nombre">${escXml(texto(n.nombre, ancho))}</text>`;
      textos += `<text x="${tx}" y="${y + 45}" class="dg-t-sub">${escXml(subtitulo(n))}</text>`;
      const det = renglones(n.detalle || '', 16, 2);
      det.forEach((r, i) => { textos += `<text x="${tx}" y="${y + 58 + i * 12}" class="dg-t-sub">${escXml(r)}</text>`; });
      maxY = Math.max(maxY, y + 60 + det.length * 12);
    } else if (n.tipo === 'acometida') {
      textos += `<text x="${tx}" y="${y + 18}" class="dg-t-nombre">${escXml(n.nombre.toUpperCase())}</text>`;
      textos += `<text x="${tx}" y="${y + 31}" class="dg-t-sub">${escXml(textoConductores(n) || n.que)}</text>`;
      maxY = Math.max(maxY, fin);
    } else {
      const ny = n.tipo === 'sigue' ? y + 22 : cy - 1;
      textos += `<text x="${tx}" y="${ny}" class="dg-t-nombre">${escXml(texto(n.nombre, ancho))}</text>`;
      textos += `<text x="${tx}" y="${ny + 13}" class="dg-t-sub">${escXml(texto(subtitulo(n), ancho + 6))}</text>`;
      maxY = Math.max(maxY, fin);
    }
    partes.push(`<g class="dg-nodo dg-n-${escXml(clase)}">${lineas}${s.svg}${textos}</g>`);
    // hijos
    if (n.hijos.length) {
      let c = col;
      const xs = [];
      n.hijos.forEach((h) => { xs.push(MARGEN + c * COL + X_LINEA); poner(h, c, nivel + 1); c += anchoDe(h, memo); });
      const hasta = xs[xs.length - 1] + (n.sigue ? COL * 0.55 : 0);
      if (xs.length > 1 || n.sigue) {
        const barra = n.tipo === 'distribucion' || n.tipo === 'sigue';
        partes.push(`<line x1="${x - (barra ? 8 : 0)}" y1="${fin}" x2="${hasta + (barra ? 8 : 0)}" y2="${fin}" class="${barra ? 'dg-barra' : ''}"${n.sigue ? ' stroke-dasharray="none"' : ''}/>`);
        if (n.sigue) partes.push(`<text x="${hasta + 12}" y="${fin - 6}" class="dg-t-sub">sigue →</text>`);
        xs.forEach((hx) => { if (!barra) partes.push(`<circle cx="${hx}" cy="${fin}" r="2" class="dg-punto"/>`); });
      }
    }
  };
  poner(raiz, 0, 0);
  const ancho = MARGEN * 2 + cols * COL + 40;
  const alto = Math.ceil(maxY + MARGEN);
  const svg = `<svg class="dg-svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${ancho} ${alto}" preserveAspectRatio="xMinYMin meet" data-ancho="${ancho}" data-alto="${alto}" role="img" aria-label="${escXml(titulo)}">${partes.join('')}</svg>`;
  return { svg, ancho, alto };
}

/** Los SVG del unifilar. maxCol = ramas por dibujo (Infinity = todo en uno). */
export function svgUnifilar(arbol, maxCol = Infinity) {
  if (!arbol || !arbol.hay || !arbol.raiz || !arbol.raiz.hijos.length) return [];
  const nivel = Number.isFinite(maxCol) ? NIVEL_IMPRESO : NIVEL;
  return partir(arbol.raiz, maxCol).map((p, i) => dibujarArbol(p, `Unifilar de potencia${i ? `, parte ${i + 1}` : ''}`, nivel));
}

/** Cada rama del unifilar en una frase. */
export function ramasEnTexto(arbol) {
  if (!arbol || !Array.isArray(arbol.ramas)) return [];
  return arbol.ramas.filter((r) => r.length > 1).map((camino) => {
    const punta = camino[camino.length - 1];
    const pasos = camino.slice(1, punta.tipo === 'bornes' || punta.tipo === 'consumo' ? -1 : undefined)
      .map((n) => (n.tipo === 'distribucion' ? n.nombre : `${String(n.nombre).toLowerCase().includes(String(n.que).toLowerCase()) ? '' : `${n.que} `}${n.nombre}${n.calibre ? ` (${String(n.calibre).replace('.', ',')} A)` : ''}`));
    let destino = '';
    if (punta.tipo === 'bornes') destino = `${punta.nombre}, ${punta.bornes.length === 1 ? 'borne' : 'bornes'} ${punta.bornes.join(', ')}${punta.detalle ? ` (${punta.detalle})` : ''}`;
    else if (punta.tipo === 'consumo') destino = `alimenta ${punta.lista.join(', ')}`;
    else destino = 'se corta acá';
    return { pasos, destino, seccion: textoSeccion(punta.secciones), conductores: textoConductores(punta.tipo === 'consumo' || punta.tipo === 'bornes' ? punta : camino[camino.length - 1]), cortada: punta.tipo !== 'bornes' && punta.tipo !== 'consumo' };
  });
}

// ---------------------------------------------------------------------------
// La pantalla
// ---------------------------------------------------------------------------
const VISTAS = [
  { id: 'potencia', nombre: 'Potencia', titulo: 'Unifilar de potencia' },
  { id: 'mando', nombre: 'Mando', titulo: 'Mando: entradas y salidas de cada LOGO!' },
  { id: 'bornera', nombre: 'Bornera', titulo: 'Bornera' },
];
const LEYENDA = [
  ['interruptor', 'Térmica'], ['diferencial', 'Diferencial'], ['guardamotor', 'Guardamotor'], ['contactor', 'Contactor'],
  ['rele', 'Contacto de relé'], ['otro', 'Otro aparato'], ['bornes', 'Bornes de salida'], ['consumo', 'Alimenta el mando'],
];

export function crearDiagramas(ctx) {
  const esc = ctx.esc;
  const st = { cual: 'potencia', zoom: 1, entero: false, cont: null, firma: '', datos: null, desplazamiento: {} };

  const firmaDe = (t) => {
    if (!t) return 'nada';
    const items = t.items && typeof t.items === 'object' ? Object.keys(t.items).map((id) => { const it = t.items[id] || {}; return `${id}:${it.comp}:${it.etiqueta || ''}`; }).join('|') : '';
    let cables = '';
    try { cables = JSON.stringify(t.cables || []); } catch (e) { cables = String(Math.random()); }
    let cat = '';
    try {
      // el catálogo se rearma cuando se edita un componente: si es otro objeto, hay que volver a calcular
      const c = S.catalogo();
      if (c !== st.cat) { st.cat = c; st.catVez = (st.catVez || 0) + 1; }
      cat = `${Object.keys(c).length}.${st.catVez}`;
    } catch (e) { cat = ''; }
    return `${t.id}#${t.nombre}#${t.cableadoPropuesto ? 1 : 0}#${cat}#${items}#${cables}`;
  };

  function calcular(t) {
    const cat = S.catalogo();
    const seguro = (fn, vacio) => { try { return fn(); } catch (e) { console.warn('Diagramas', e); return { ...vacio, error: true }; } };
    return {
      potencia: seguro(() => arbolDePotencia(t, cat), { hay: true, raiz: null, ramas: [], tierra: null, faltantes: ['No se pudo armar el unifilar con este cableado.'] }),
      mando: seguro(() => mandoDeLogos(t, cat), { hay: true, logos: [], faltantes: ['No se pudo armar el diagrama de mando con este cableado.'], cuantos: 0 }),
      bornera: seguro(() => tablaDeBornera(t, cat), { hay: true, grupos: [], sinNumero: 0, faltantes: ['No se pudo armar la tabla de bornes con este cableado.'] }),
    };
  }

  const htmlFaltantes = (lista, titulo = 'Lo que no se pudo seguir') => (lista && lista.length
    ? `<div class="dg-faltan"><b>${esc(titulo)}</b><ul>${lista.map((f) => `<li>${esc(f)}</li>`).join('')}</ul></div>` : '');
  const htmlPropuesta = (t) => (t && t.cableadoPropuesto ? `<div class="dg-propuesta"><b>PROPUESTA A VERIFICAR</b><span>${esc(NOTA_PROPUESTA)}</span></div>` : '');

  // ---------- potencia ----------
  function htmlLeyenda() {
    return `<div class="dg-leyenda">${LEYENDA.map(([clase, nombre]) => {
      const s = simbolo(clase, 14, clase === 'bornes' ? 10 : 16);
      const linea = s.corte ? `<line x1="14" y1="0" x2="14" y2="${s.corte[0]}"/><line x1="14" y1="${s.corte[1]}" x2="14" y2="32"/>` : clase === 'bornes' || clase === 'consumo' ? `<line x1="14" y1="0" x2="14" y2="${clase === 'bornes' ? 5 : 9}"/>` : '<line x1="14" y1="0" x2="14" y2="32"/>';
      return `<span><svg class="dg-svg dg-mini" viewBox="-2 -2 32 44" width="26" height="34" aria-hidden="true"><g class="dg-nodo">${linea}${s.svg}</g></svg>${esc(nombre)}</span>`;
    }).join('')}</div>`;
  }
  function htmlRamas(arbol) {
    const ramas = ramasEnTexto(arbol);
    if (!ramas.length) return '';
    // lo que comparten todas las ramas (general, diferencial, distribución) se dice una sola vez
    let comun = 0;
    if (ramas.length > 2) {
      const primera = ramas[0].pasos;
      while (comun < primera.length && ramas.every((r) => r.pasos.length > comun && r.pasos[comun] === primera[comun])) comun += 1;
    }
    const flecha = ' <span class="dg-flecha">→</span> ';
    const tronco = comun ? `<p class="nota dg-tronco"><b>Todas las ramas vienen de:</b> ${ramas[0].pasos.slice(0, comun).map((p) => esc(p)).join(flecha)}. En la tabla, cada rama sigue desde ahí.</p>` : '';
    return `${tronco}<table class="bom dg-tabla dg-ramas"><thead><tr><th>Rama</th><th>Llega a</th><th class="num">Cable</th></tr></thead><tbody>${ramas.map((r) => `<tr${r.cortada ? ' class="dg-corte"' : ''}><td>${r.pasos.slice(comun).map((p) => esc(p)).join(flecha) || (comun ? 'directo' : '—')}</td><td>${esc(r.destino)}</td><td class="num">${esc([r.conductores, r.seccion].filter(Boolean).join(' · ')) || '—'}</td></tr>`).join('')}</tbody></table>`;
  }
  function htmlTierra(arbol) {
    const g = arbol.tierra;
    if (!g) return '';
    if (!g.llegaA.length) return '<p class="nota dg-tierra"><b>Tierra:</b> el borne PE todavía no tiene cables.</p>';
    const destinos = compactarNombres(g.llegaA.map((x) => x.nombre));
    return `<p class="nota dg-tierra"><b>Tierra (PE):</b> del borne ${esc(g.desde)}${g.barra ? `, por la barra ${esc(g.barra)},` : ''} a ${esc(destinos.join(', '))}${g.secciones.length ? ` · ${esc(textoSeccion(g.secciones))}` : ''}.</p>`;
  }
  function htmlPotencia(d, impreso) {
    const dibujos = svgUnifilar(d, impreso ? 11 : Infinity);
    if (!dibujos.length) {
      return `<p class="dg-vacio">Con los cables que hay no se puede armar el unifilar: no hay ningún aparato de potencia conectado a la acometida.</p>${htmlFaltantes(d.faltantes)}`;
    }
    if (impreso) {
      return `${dibujos.map((x) => `<div class="dg-dibujo">${x.svg}</div>`).join('')}${htmlTierra(d)}${htmlLeyenda()}${htmlFaltantes(d.faltantes)}`;
    }
    return `
      <div class="dg-barra-zoom">
        <button type="button" class="chico" data-dg-zoom="menos" aria-label="Achicar">−</button>
        <button type="button" class="chico" data-dg-zoom="mas" aria-label="Agrandar">+</button>
        <button type="button" class="chico" data-dg-zoom="entero" aria-pressed="${st.entero}">Ver entero</button>
        <span class="nota">Deslizá el dibujo.</span>
      </div>
      <div class="dg-marco" tabindex="0">${dibujos[0].svg}</div>
      ${htmlTierra(d)}
      ${htmlLeyenda()}
      ${htmlFaltantes(d.faltantes)}
      <h3>Rama por rama</h3>
      <div class="dg-ancho">${htmlRamas(d)}</div>`;
  }
  function aplicarZoom() {
    if (!st.cont) return;
    const svg = st.cont.querySelector('.dg-marco > svg');
    if (!svg) return;
    const ancho = Number(svg.dataset.ancho) || 600;
    const alto = Number(svg.dataset.alto) || 400;
    if (st.entero) {
      svg.style.width = '100%';
      svg.style.height = 'auto';
    } else {
      svg.style.width = `${Math.round(ancho * st.zoom)}px`;
      svg.style.height = `${Math.round(alto * st.zoom)}px`;
    }
    const b = st.cont.querySelector('[data-dg-zoom="entero"]');
    if (b) b.setAttribute('aria-pressed', String(st.entero));
  }

  // ---------- mando ----------
  function htmlLogo(l) {
    const a = l.alimentacion;
    const alim = (x, nombre) => (x.conectado ? `${nombre} ${esc(x.borne)}${x.desde ? ` desde ${esc(x.desde)}` : ''}` : `<span class="dg-mal">${nombre} ${esc(x.borne || '')} sin cablear</span>`);
    const fila = (x, usada) => `<tr class="${usada ? '' : 'dg-libre'}${x.sinSeguir ? ' dg-corte' : ''}"><td><span class="dg-borne">${esc(x.id)}</span></td><td>${x.marca ? esc(x.marca) : usada ? '<span class="nota">sin número</span>' : ''}</td><td>${esc(x.texto)}${x.maneja && x.maneja.length ? `<span class="dg-maneja">Maneja: ${esc(x.maneja.map(textoCarga).join('; '))}</span>` : ''}${x.sinSeguir ? `<span class="dg-mal">${esc(x.sinSeguir)}</span>` : ''}</td></tr>`;
    const comunes = unicos(l.salidas.filter((s) => s.usada && s.comun).map((s) => s.comun));
    return `<section class="dg-logo">
      <h4>${esc(l.nombre)}</h4>
      <p class="nota">Alimentación: ${`${alim(a.fase, 'fase')} · ${alim(a.neutro, 'neutro')}`.replace(/\.+$/, '')}.</p>
      <div class="dg-ancho"><table class="bom dg-tabla"><thead><tr><th>Entrada</th><th>Cable</th><th>Qué hay conectado</th></tr></thead><tbody>${l.entradas.map((e) => fila(e, e.usada)).join('')}</tbody></table></div>
      <div class="dg-ancho"><table class="bom dg-tabla"><thead><tr><th>Salida</th><th>Cable</th><th>Qué maneja</th></tr></thead><tbody>${l.salidas.map((s) => fila(s, s.usada)).join('')}</tbody></table></div>
      ${comunes.length ? `<p class="nota">Común de las salidas (borne 1 de cada Q): ${esc(comunes.join(' y '))}.</p>` : ''}
    </section>`;
  }
  function htmlMando(d) {
    if (!d.logos.length) return `<p class="dg-vacio">Este tablero no tiene ningún LOGO!: no hay diagrama de mando para mostrar.</p>${htmlFaltantes(d.faltantes)}`;
    return `<p class="nota dg-intro">Leído de los cables: en cada entrada, el contacto que le da señal; en cada salida, el aparato que acciona y lo que ese aparato maneja.</p>
      <div class="dg-logos">${d.logos.map(htmlLogo).join('')}</div>${htmlFaltantes(d.faltantes)}`;
  }

  // ---------- bornera ----------
  function htmlGrupo(g) {
    const filas = g.filas.map((f) => {
      const n = Math.max(1, f.cables.length);
      const primera = (c) => (c
        ? `<td>${c.marca ? `<b>${esc(c.marca)}</b>` : '<span class="nota">s/n</span>'}</td><td>${esc(c.viene)}</td><td class="num">${c.seccion ? esc(mm2(c.seccion)) : '—'}</td>`
        : '<td colspan="3" class="nota">sin cable</td>');
      let html = `<tr class="${f.cables.length ? '' : 'dg-libre'}"><td rowspan="${n}"><span class="dg-borne dg-tipo-${esc(f.tipo)}">${esc(f.borne)}</span></td><td rowspan="${n}">${esc(f.nombre)}</td>${primera(f.cables[0])}</tr>`;
      for (let i = 1; i < f.cables.length; i += 1) html += `<tr>${primera(f.cables[i])}</tr>`;
      return html;
    }).join('');
    return `<section class="dg-grupo"><h4>${esc(g.titulo)}</h4>
      <div class="dg-ancho"><table class="bom dg-tabla dg-bornes"><thead><tr><th>Borne</th><th>Para qué es</th><th>Cable</th><th>De dónde viene</th><th class="num">mm²</th></tr></thead><tbody>${filas}</tbody></table></div>
    </section>`;
  }
  function htmlBornera(d, impreso) {
    if (!d.grupos.length) return `<p class="dg-vacio">Este tablero no tiene bornes de acometida ni borneras de salida.</p>${htmlFaltantes(d.faltantes)}`;
    const numerar = d.sinNumero && !impreso
      ? `<div class="dg-numerar"><span>${d.sinNumero === 1 ? 'Hay 1 cable sin número' : `Hay ${d.sinNumero} cables sin número`} en estos bornes.</span><button type="button" class="chico" data-dg-numerar>Numerar los cables</button></div>` : '';
    return `<p class="nota dg-intro">Cada borne con el cable que le llega por dentro del tablero. El otro lado del borne sale al equipo.</p>${numerar}
      <div class="dg-grupos">${d.grupos.map(htmlGrupo).join('')}</div>${htmlFaltantes(d.faltantes)}`;
  }

  // ---------- armado ----------
  function esqueleto(cont) {
    cont.innerHTML = `<div class="dg">
      <div class="dg-cab">
        <div class="dg-selector" role="tablist" aria-label="Diagrama">${VISTAS.map((v) => `<button type="button" role="tab" data-dg-vista="${v.id}">${esc(v.nombre)}</button>`).join('')}</div>
        <button type="button" class="chico dg-imprimir" data-dg-imprimir aria-label="Imprimir diagramas"><span class="dg-largo">Imprimir diagramas</span><span class="dg-corto">Imprimir</span></button>
      </div>
      <div class="dg-estado"></div>
      <div class="dg-cuerpo"></div>
    </div>`;
    const raiz = cont.firstElementChild;
    raiz.addEventListener('click', (e) => {
      const v = e.target.closest('[data-dg-vista]');
      if (v) { cambiarVista(v.dataset.dgVista); return; }
      const z = e.target.closest('[data-dg-zoom]');
      if (z) {
        const marco = raiz.querySelector('.dg-marco');
        if (z.dataset.dgZoom === 'entero') st.entero = !st.entero;
        else {
          if (st.entero && marco) {
            // se sale de "ver entero" partiendo del tamaño que se está viendo
            const svg = marco.querySelector('svg');
            const ancho = svg ? Number(svg.dataset.ancho) || 600 : 600;
            st.zoom = Math.max(0.3, Math.min(2.5, marco.clientWidth / ancho));
          }
          st.entero = false;
          st.zoom = Math.max(0.3, Math.min(2.5, st.zoom * (z.dataset.dgZoom === 'mas' ? 1.25 : 0.8)));
        }
        // el punto que se estaba mirando sigue en el medio del marco
        const fx = marco && marco.scrollWidth ? (marco.scrollLeft + marco.clientWidth / 2) / marco.scrollWidth : 0;
        const fy = marco && marco.scrollHeight ? (marco.scrollTop + marco.clientHeight / 2) / marco.scrollHeight : 0;
        aplicarZoom();
        if (marco) {
          marco.scrollLeft = Math.max(0, fx * marco.scrollWidth - marco.clientWidth / 2);
          marco.scrollTop = Math.max(0, fy * marco.scrollHeight - marco.clientHeight / 2);
        }
        return;
      }
      if (e.target.closest('[data-dg-imprimir]')) { imprimir(); return; }
      if (e.target.closest('[data-dg-numerar]')) numerar();
    });
  }

  function cambiarVista(id) {
    if (!VISTAS.some((v) => v.id === id) || id === st.cual) return;
    guardarDesplazamiento();
    st.cual = id;
    st.firma = '';
    if (st.cont) pintar(st.cont);
  }
  function guardarDesplazamiento() {
    const marco = st.cont && st.cont.querySelector('.dg-marco');
    if (marco) st.desplazamiento.potencia = [marco.scrollLeft, marco.scrollTop];
  }

  function numerar() {
    if (!ctx.puedeEditar()) return;
    let cambios = 0;
    S.cambiar((t) => { cambios = numerarCables(t, S.catalogo()); }, { motivo: 'numerar cables' });
    ctx.aviso(cambios ? `Listo: ${cambios === 1 ? 'se numeró 1 cable' : `se numeraron ${cambios} cables`}. Los cables unidos entre sí llevan el mismo número.` : 'Los cables ya estaban numerados.', 'ok');
    if (st.cont) pintar(st.cont);
  }

  function imprimir() {
    const t = S.tablero();
    if (!t) return;
    const d = calcular(t);
    if (!d.potencia.hay) { ctx.aviso('Todavía no hay cables: primero hay que cablear el tablero.', 'justo'); return; }
    const propuesta = htmlPropuesta(t);
    const pagina = (titulo, cuerpo) => `<div class="pagina dg dg-impreso">${ctx.encabezado(t, `Diagramas · ${titulo}`)}${propuesta}${cuerpo}</div>`;
    const parte = (i, n) => (n > 1 ? ` (hoja ${i + 1} de ${n})` : '');
    // Cada hoja lleva su encabezado y su leyenda de propuesta: lo que no entra en una se reparte en varias.
    /** Reparte bloques que van de a dos por renglón en hojas, según el alto estimado (mm) de cada uno. */
    const enHojas = (bloques, alto, tope) => {
      const hojas = [];
      let actual = [];
      let usado = 0;
      for (let i = 0; i < bloques.length; i += 2) {
        const par = bloques.slice(i, i + 2);
        const h = Math.max(...par.map(alto));
        if (actual.length && usado + h > tope) { hojas.push(actual); actual = []; usado = 0; }
        actual = actual.concat(par);
        usado += h;
      }
      if (actual.length) hojas.push(actual);
      return hojas;
    };
    const paginas = [];
    // unifilar: un dibujo por hoja
    const dibujos = svgUnifilar(d.potencia, 11);
    if (!dibujos.length) paginas.push(pagina('Unifilar de potencia', htmlPotencia(d.potencia, true)));
    dibujos.forEach((x, i) => {
      const ultimo = i === dibujos.length - 1;
      paginas.push(pagina(`Unifilar de potencia${parte(i, dibujos.length)}`, `<div class="dg-dibujo">${x.svg}</div>${ultimo ? htmlTierra(d.potencia) : ''}${htmlLeyenda()}${ultimo ? htmlFaltantes(d.potencia.faltantes) : ''}`));
    });
    paginas.push(pagina('Unifilar de potencia, rama por rama', htmlRamas(d.potencia) || '<p>No hay ramas para listar.</p>'));
    // mando: dos PLC por hoja
    const hojasMando = enHojas(d.mando.logos, () => 1, 1);
    if (!hojasMando.length) paginas.push(pagina('Mando: entradas y salidas de cada LOGO!', htmlMando(d.mando)));
    hojasMando.forEach((logos, i) => {
      const ultimo = i === hojasMando.length - 1;
      paginas.push(pagina(`Mando: entradas y salidas de cada LOGO!${parte(i, hojasMando.length)}`, htmlMando({ ...d.mando, logos, faltantes: ultimo ? d.mando.faltantes : [] })));
    });
    // bornera: las tiras que entren en cada hoja
    const altoGrupo = (g) => 14 + 6.5 * g.filas.reduce((n, f) => n + Math.max(1, f.cables.length), 0);
    const hojasBornera = enHojas(d.bornera.grupos, altoGrupo, propuesta ? 144 : 157);
    if (!hojasBornera.length) paginas.push(pagina('Bornera', htmlBornera(d.bornera, true)));
    hojasBornera.forEach((grupos, i) => {
      const ultimo = i === hojasBornera.length - 1;
      paginas.push(pagina(`Bornera${parte(i, hojasBornera.length)}`, htmlBornera({ ...d.bornera, grupos, faltantes: ultimo ? d.bornera.faltantes : [] }, true)));
    });
    const html = paginas.join('');
    ctx.imprimir(html, 'apaisada');
  }

  function pintar(cont) {
    if (!cont) return;
    if (st.cont !== cont || !cont.firstElementChild || !cont.firstElementChild.classList.contains('dg')) {
      esqueleto(cont);
      st.cont = cont;
      st.firma = '';
    }
    const raiz = cont.firstElementChild;
    const t = S.tablero();
    const firma = `${st.cual}§${firmaDe(t)}`;
    if (firma === st.firma) return;
    const mismaVista = st.firma.split('§')[0] === st.cual;
    if (mismaVista) guardarDesplazamiento();
    st.firma = firma;
    raiz.querySelectorAll('[data-dg-vista]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.dgVista === st.cual)));
    const cuerpo = raiz.querySelector('.dg-cuerpo');
    const estado = raiz.querySelector('.dg-estado');
    const btnImprimir = raiz.querySelector('[data-dg-imprimir]');
    if (!t) {
      estado.innerHTML = '';
      cuerpo.innerHTML = '<p class="dg-vacio">No hay ningún tablero abierto.</p>';
      btnImprimir.disabled = true;
      return;
    }
    const d = calcular(t);
    st.datos = d;
    const hay = d.potencia.hay || d.mando.hay || d.bornera.hay;
    btnImprimir.disabled = !hay;
    estado.innerHTML = hay ? htmlPropuesta(t) : '';
    if (!hay) {
      cuerpo.innerHTML = `<div class="dg-vacio"><b>Todavía no hay cables.</b><span>Los diagramas se arman solos a partir de los cables: primero hay que cablear el tablero, a mano o con el cableado propuesto.</span></div>${htmlFaltantes(d.potencia.faltantes)}`;
      return;
    }
    const v = VISTAS.find((x) => x.id === st.cual);
    const contenido = st.cual === 'potencia' ? htmlPotencia(d.potencia, false) : st.cual === 'mando' ? htmlMando(d.mando) : htmlBornera(d.bornera, false);
    cuerpo.innerHTML = `<h3 class="dg-titulo">${esc(v.titulo)}</h3>${contenido}`;
    if (st.cual === 'potencia') {
      aplicarZoom();
      const marco = cuerpo.querySelector('.dg-marco');
      const guardado = st.desplazamiento.potencia;
      if (marco && guardado) { marco.scrollLeft = guardado[0]; marco.scrollTop = guardado[1]; }
    }
  }

  function ocultar() {
    guardarDesplazamiento();
  }

  return { pintar, ocultar };
}
