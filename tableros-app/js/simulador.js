// Simulador del tablero completo, sin pantalla: por dónde llega la tensión, qué aparatos cierran y qué cargas prenden.
//
//   const sim = crearSimuladorTablero(t, cat);
//   sim.paso(100);                 // pasaron 100 ms
//   sim.accionar(idDelGuardamotor) // lo abre (o lo cierra si estaba abierto)
//   sim.estado().cargas            // qué quedó prendido
//
// ES UNA SIMULACIÓN SIMPLIFICADA. No reemplaza la prueba con el tablero real ni la verificación eléctrica:
// - La tensión sale de los bornes de acometida rotulados R, S, T y N y pasa por cables, puentes permanentes
//   (barras, bornes de paso), polos de aparatos cerrados y contactos. No se calculan corrientes ni caídas:
//   una térmica no salta sola por un cortocircuito, solo se avisa.
// - Bobina o alimentación con tensión = a sus dos bornes llegan conductores distintos (fase y neutro, o dos fases).
// - Los contactores y relés cierran en el acto; no hay rebotes ni tiempos mecánicos.
// - Cada LOGO! corre su copia del programa (el de t.logo o, si no hay, el de ejemplo) en ciclos de 100 ms.
// - El simulador NUNCA modifica el tablero: lee t al crearse y guarda todo lo suyo aparte.
// Con los mismos pasos y las mismas acciones da siempre lo mismo (no usa la hora ni números al azar).
import { CATALOGO_BASE } from './catalogo.js';
import { compDe } from './layout.js';
import { bornesDe, modeloDe } from './bornes.js';
import { crearMotor } from './logo/motor.js';
import { sanearPrograma } from './logo/bloques.js';
import { programaEnfriador } from './logo/ejemplos.js';

/** Cada cuánto corre un ciclo de la simulación (ms). Los pasos más largos se parten en ciclos de este largo. */
export const CICLO_MS = 100;
/** Vueltas que se le dan al circuito para que se acomode antes de avisar que no se estabiliza. */
export const TOPE_DE_VUELTAS = 40;
/** Ciclos que se calculan como mucho en una sola llamada a paso() (10 minutos simulados). El resto se descarta. */
export const TOPE_DE_CICLOS = 6000;

export const CARTEL_SIMULACION = 'Simulación simplificada: no reemplaza la prueba con el tablero real ni la verificación eléctrica.';

const CONDUCTORES = ['L1', 'L2', 'L3', 'N'];
const NOMBRE_CONDUCTOR = { L1: 'la fase R', L2: 'la fase S', L3: 'la fase T', N: 'el neutro' };
const SEP = '\u0001';
const propia = (o, k) => o != null && typeof o === 'object' && typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k);
const rotulo = (s) => String(s == null ? '' : s).toUpperCase().replace(/\s+/g, ' ').trim();
const esFase = (v) => v === 'L1' || v === 'L2' || v === 'L3';
const hayTension = (a, b) => !!a && !!b && a !== b;

let BASE = null;
function catalogoBase() {
  if (!BASE) {
    BASE = {};
    CATALOGO_BASE.forEach((c) => { BASE[c.id] = c; });
  }
  return BASE;
}

function conductorDeRotulo(etiqueta) {
  const e = rotulo(etiqueta);
  if (e === 'R' || e === 'L1') return 'L1';
  if (e === 'S' || e === 'L2') return 'L2';
  if (e === 'T' || e === 'L3') return 'L3';
  if (e === 'N' || e === 'NEUTRO') return 'N';
  return null;
}

const numeroDe = (etiqueta) => { const m = /(\d{1,2})\s*$/.exec(rotulo(etiqueta)); return m ? Number(m[1]) : 0; };

/** Qué hace cada aparato en la simulación. */
function papelDe(ap) {
  const m = ap.modelo;
  const e = rotulo(ap.it.etiqueta);
  switch (m.clase) {
    case 'paso':
      return ap.bornes.length <= 2 && conductorDeRotulo(e) ? 'fuente' : 'paso';
    case 'interruptor': case 'diferencial': case 'guardamotor':
      return 'proteccion';
    case 'contactor': case 'rele':
      return m.bobina ? 'bobina' : 'otro';
    case 'logo':
      return 'logo';
    case 'control':
      if (Array.isArray(m.vigila)) return 'fases';
      if (Array.isArray(m.electrodos) || /^NIVEL/.test(e)) return 'nivel';
      if (Array.isArray(m.sonda) || /^TEMP/.test(e)) return 'frio';
      if (/^shelly/i.test(String(ap.comp.id || '')) || e === 'SHELLY' || e === 'MARCHA') return 'marcha';
      if (m.alimentacion && m.contactos.some((k) => m.alimentacion.includes(k.comun))) return 'protector';
      return 'control';
    case 'otro':
      return m.polos.length ? 'proteccion' : 'otro';
    default:
      return 'otro';
  }
}

// Cómo arranca cada condición de afuera: hay agua y hay pedido de frío, pero falta dar marcha.
const VALOR_INICIAL = { nivel: true, frio: true, marcha: false, protector: true, control: false };
const NOMBRE_CONDICION = {
  nivel: 'Hay agua', frio: 'Pide frío', marcha: 'Marcha', protector: 'Protector sin falla', control: 'Accionado',
};

/**
 * Prepara la simulación de un tablero.
 *   t   = tablero (no se modifica). cat = catálogo por id (sin él, el de fábrica).
 *   opciones.programa = programa del LOGO! a usar en lugar del de t.logo.
 *
 * Devuelve { paso(dtMs), accionar(itemId), fijarControl(itemId, valor), estado(), reiniciar() }.
 *   paso(dtMs)      avanza el tiempo. Los pasos largos se parten en ciclos de CICLO_MS; lo que sobra se guarda para
 *                   el paso siguiente, así el resultado no depende de cómo se reparta el tiempo. Devuelve estado().
 *   accionar(id)    da vuelta lo que se maneja con la mano: abre o cierra una térmica, un diferencial o un guardamotor,
 *                   corta o repone un borne de acometida, cambia la condición de un controlador. Devuelve true si hizo algo.
 *   fijarControl(id, valor)
 *                   lo mismo pero diciendo cómo queda: true = cerrado / con tensión / condición cumplida.
 *                   En un LOGO!, valor = { I1: true, ... } prende entradas que NO tienen cable (por ejemplo la marcha
 *                   cuando no hay Shelly): las que tienen cable siempre leen el cable.
 *   estado()        foto actual (no hay que modificarla):
 *     { tiempo (ms), tension: { [item]: { [borne]: 'L1'|'L2'|'L3'|'N'|null } },
 *       aparatos: { [item]: { papel, nombre, cerrado, bobina, alimentado, condicion, accionable, entradas, salidas,
 *                             contactos: [{ comun, na, nc, activo }] } },
 *       cargas: [{ item, unidad, tipo: 'soplador'|'bomba'|'drenaje'|'alarma'|'motor', nombre, encendida, detalle }],
 *       logos: { [item]: { unidad, alimentado, entradas, salidas, sueltas: ['I1'], forzadas: { I1: bool },
 *                          nombres, tiempos: [{ bloque, nota, restante (ms) }] } },
 *       unidades: [{ numero, guardamotor, nivel, logo, bornera }]  (ids o null), comunes: { marcha, frio } (ids o null),
 *       programa: { origen: 'tablero'|'ejemplo'|'opciones', ejemplo, aVerificar, nombre, error },
 *       hayCables, hayAcometida, estable, avisos: [textos] }
 *   reiniciar()     vuelve todo al principio: tiempo en cero, protecciones cerradas, condiciones como al abrir.
 */
export function crearSimuladorTablero(t, cat, opciones = {}) {
  const op = opciones || {};
  const c = cat && typeof cat === 'object' ? cat : catalogoBase();

  // ------------------------------------------------------------------
  // Lectura del tablero (una sola vez)
  // ------------------------------------------------------------------
  const aparatos = [];
  const porId = new Map();
  const nodoDe = new Map(); // "item\u0001borne" -> número de nodo
  const K = (item, borne) => `${item}${SEP}${borne}`;
  if (t && t.items && typeof t.items === 'object') {
    Object.keys(t.items).forEach((id) => {
      if (!propia(t.items, id) || id in Object.prototype) return;
      const it = t.items[id];
      if (!it || typeof it !== 'object') return;
      const comp = compDe(c, it.comp);
      const bornes = bornesDe(comp, it);
      if (!bornes.length) return;
      const ap = { id, it, comp, bornes, modelo: modeloDe(comp), nodos: new Map(), nombre: String(it.etiqueta || comp.nombre || 'Aparato').slice(0, 60) };
      bornes.forEach((b) => { const n = nodoDe.size; nodoDe.set(K(id, b.id), n); ap.nodos.set(b.id, n); });
      ap.papel = papelDe(ap);
      ap.numero = numeroDe(it.etiqueta);
      aparatos.push(ap);
      porId.set(id, ap);
    });
  }
  const N = nodoDe.size;
  const n = (ap, borne) => (typeof borne === 'string' && ap.nodos.has(borne) ? ap.nodos.get(borne) : -1);

  // uniones que no cambian nunca: cables y puentes permanentes
  const base = new Int32Array(N);
  for (let i = 0; i < N; i += 1) base[i] = i;
  const raizEn = (p, x) => {
    let r = x;
    while (p[r] !== r) r = p[r];
    while (p[x] !== r) { const s = p[x]; p[x] = r; x = s; }
    return r;
  };
  const unirEn = (p, a, b) => { if (a < 0 || b < 0) return; const ra = raizEn(p, a); const rb = raizEn(p, b); if (ra !== rb) p[rb < ra ? ra : rb] = rb < ra ? rb : ra; };
  const conCable = new Set();
  let cuantosCables = 0;
  (t && Array.isArray(t.cables) ? t.cables : []).forEach((cable) => {
    if (!cable || typeof cable !== 'object' || !cable.de || !cable.a) return;
    const a = nodoDe.get(K(cable.de.item, cable.de.borne));
    const b = nodoDe.get(K(cable.a.item, cable.a.borne));
    if (a == null || b == null || a === b) return;
    unirEn(base, a, b);
    conCable.add(a); conCable.add(b);
    cuantosCables += 1;
  });
  aparatos.forEach((ap) => ap.modelo.puentes.forEach((g) => { for (let i = 1; i < g.length; i += 1) unirEn(base, n(ap, g[0]), n(ap, g[i])); }));

  const fuentes = aparatos.filter((ap) => ap.papel === 'fuente');
  fuentes.forEach((ap) => { ap.conductor = conductorDeRotulo(ap.it.etiqueta); });
  const logosAp = aparatos.filter((ap) => ap.papel === 'logo');

  // ------------------------------------------------------------------
  // Programa del LOGO!
  // ------------------------------------------------------------------
  const programa = { origen: 'ejemplo', ejemplo: true, aVerificar: true, nombre: '', error: '' };
  let programaBase = null;
  const candidatos = [];
  if (op.programa) candidatos.push(['opciones', op.programa]);
  if (t && t.logo && typeof t.logo === 'object') candidatos.push(['tablero', t.logo]);
  for (const [origen, crudo] of candidatos) {
    try {
      const p = sanearPrograma(crudo);
      if (!p.bloques.length) continue; // un programa vacío es lo mismo que no tener programa
      crearMotor(p); // si no se puede simular, lanza
      programaBase = p;
      programa.origen = origen;
      programa.ejemplo = p.ejemplo === true;
      programa.aVerificar = p.aVerificar === true || p.ejemplo === true;
      break;
    } catch (e) {
      programa.error = String((e && e.message) || e).slice(0, 300);
    }
  }
  const programaPara = (ap) => programaBase || programaEnfriador({ unidad: ap.numero > 0 ? ap.numero : null });
  logosAp.forEach((ap) => {
    const p = programaPara(ap);
    ap.programa = p;
    ap.motor = crearMotor(p);
    ap.notas = new Map(p.bloques.map((b) => [b.id, String(b.nota || '')]));
    ap.sueltas = ap.modelo.entradas.filter((id) => !conCable.has(n(ap, id)));
    if (!programa.nombre) programa.nombre = String(p.nombre || '').slice(0, 80);
  });
  if (!programa.nombre) programa.nombre = String((programaBase || programaEnfriador()).nombre || '').slice(0, 80);

  // ------------------------------------------------------------------
  // Unidades y cargas (lo que cuelga de las borneras)
  // ------------------------------------------------------------------
  const cargasDef = [];
  const tiene = (ap, ids) => ids.every((id) => ap.nodos.has(id));
  const rotuloDe = (ap) => rotulo(ap.it.etiqueta);
  aparatos.forEach((ap) => {
    if (ap.modelo.clase !== 'paso') return;
    const e = rotuloDe(ap);
    if ((ap.comp.id === 'bornes-unidad' || /^UNIDAD/.test(e)) && tiene(ap, ['1', '2', '3', '5', '6'])) {
      const u = ap.numero;
      const de = u > 0 ? ` ${u}` : '';
      cargasDef.push({ ap, unidad: u, tipo: 'soplador', nombre: `Soplador${de}`, fases: ['1', '2', '3'] });
      cargasDef.push({ ap, unidad: u, tipo: 'bomba', nombre: `Bomba${de}`, fase: '5', neutro: '6' });
      if (tiene(ap, ['8', '9'])) cargasDef.push({ ap, unidad: u, tipo: 'drenaje', nombre: `Drenaje${de}`, fase: '8', neutro: '9', cierra: ap.nodos.has('7') ? '7' : null });
    } else if ((ap.comp.id === 'bornes-comunes' || e === 'COMUNES') && tiene(ap, ['3', '5'])) {
      cargasDef.push({ ap, unidad: 0, tipo: 'alarma', nombre: 'Alarma', fase: '3', neutro: '5' });
    } else if (tiene(ap, ['U', 'V', 'W'])) {
      cargasDef.push({ ap, unidad: ap.numero, tipo: 'motor', nombre: `Motor ${ap.it.etiqueta || ''}`.trim(), fases: ['U', 'V', 'W'] });
    }
  });
  const numeros = new Set();
  aparatos.forEach((ap) => {
    if (ap.numero > 0 && (ap.papel === 'logo' || ap.papel === 'nivel' || ap.modelo.clase === 'guardamotor' || cargasDef.some((x) => x.ap === ap && x.unidad > 0))) numeros.add(ap.numero);
  });
  const buscar = (f) => { const ap = aparatos.find(f); return ap ? ap.id : null; };
  const unidades = [...numeros].sort((a, b) => a - b).map((numero) => ({
    numero,
    guardamotor: buscar((ap) => ap.modelo.clase === 'guardamotor' && ap.numero === numero),
    nivel: buscar((ap) => ap.papel === 'nivel' && ap.numero === numero),
    logo: buscar((ap) => ap.papel === 'logo' && ap.numero === numero),
    bornera: buscar((ap) => ap.numero === numero && cargasDef.some((x) => x.ap === ap && x.tipo === 'soplador')),
  }));
  const comunes = { marcha: buscar((ap) => ap.papel === 'marcha'), frio: buscar((ap) => ap.papel === 'frio') };

  // ------------------------------------------------------------------
  // Estado
  // ------------------------------------------------------------------
  let tiempo = 0;
  let resto = 0;
  let sucio = true; // hay que volver a acomodar el circuito
  let estable = true;
  let cortos = [];
  let etiquetaDeRaiz = null; // conductor de cada red, por raíz
  let padres = base;
  let foto = null;

  function aCero() {
    tiempo = 0;
    resto = 0;
    aparatos.forEach((ap) => {
      ap.cerrado = true; // térmicas, diferencial y guardamotores arrancan cerrados; las fuentes, con tensión
      ap.condicion = propia(VALOR_INICIAL, ap.papel) ? VALOR_INICIAL[ap.papel] : null;
      ap.activo = false; // bobina con tensión / controlador con su contacto accionado
      ap.alimentado = false;
      if (ap.papel === 'logo') {
        ap.motor.reiniciar();
        ap.q = ap.modelo.salidas.map(() => false);
        ap.forzadas = {};
        ap.lectura = {};
      }
    });
    sucio = true;
    foto = null;
  }

  const tensionDe = (ap, borne) => {
    const x = n(ap, borne);
    if (x < 0 || !etiquetaDeRaiz) return null;
    return etiquetaDeRaiz[raizEn(padres, x)] || null;
  };

  /** Arma las redes con el estado de hoy de cada aparato y le pone a cada una el conductor que le llega. */
  function armarRedes() {
    const p = base.slice();
    aparatos.forEach((ap) => {
      const m = ap.modelo;
      const unir = (a, b) => unirEn(p, n(ap, a), n(ap, b));
      const contactos = (activo) => m.contactos.forEach((k) => { const otro = activo ? k.na : k.nc; if (otro) unir(k.comun, otro); });
      switch (ap.papel) {
        case 'proteccion':
          if (ap.cerrado) m.polos.forEach((x) => unir(x[0], x[1]));
          contactos(ap.cerrado);
          break;
        case 'bobina':
          if (ap.activo) m.polos.forEach((x) => unir(x[0], x[1]));
          contactos(ap.activo);
          break;
        case 'logo':
          m.salidas.forEach((s, i) => { if (ap.alimentado && ap.q[i]) unir(s[0], s[1]); });
          break;
        case 'fases': case 'nivel': case 'frio': case 'marcha': case 'protector': case 'control':
          contactos(ap.activo);
          break;
        default:
      }
    });
    const etiquetas = new Array(N).fill(null);
    const choques = [];
    fuentes.forEach((ap) => {
      if (!ap.cerrado) return;
      const r = raizEn(p, n(ap, ap.bornes[0].id));
      const ya = etiquetas[r];
      if (!ya) etiquetas[r] = ap.conductor;
      else if (ya !== ap.conductor) {
        const par = [ya, ap.conductor].sort().join('+');
        if (!choques.includes(par)) choques.push(par);
      }
    });
    padres = p;
    etiquetaDeRaiz = etiquetas;
    cortos = choques;
  }

  /** Con las redes armadas, cómo tiene que quedar cada aparato. Devuelve true si alguno cambió. */
  function actualizarAparatos() {
    let cambio = false;
    aparatos.forEach((ap) => {
      const m = ap.modelo;
      let alimentado = ap.alimentado;
      let activo = ap.activo;
      switch (ap.papel) {
        case 'bobina':
          alimentado = hayTension(tensionDe(ap, m.bobina[0]), tensionDe(ap, m.bobina[1]));
          activo = alimentado;
          break;
        case 'logo':
          alimentado = m.alimentacion ? hayTension(tensionDe(ap, m.alimentacion[0]), tensionDe(ap, m.alimentacion[1])) : true;
          break;
        case 'fases': {
          const v = m.vigila.slice(0, 3).map((b) => tensionDe(ap, b));
          alimentado = m.alimentacion ? hayTension(tensionDe(ap, m.alimentacion[0]), tensionDe(ap, m.alimentacion[1])) : true;
          activo = alimentado && v.every(esFase) && new Set(v).size === 3 && (m.vigila[3] ? tensionDe(ap, m.vigila[3]) === 'N' : true);
          break;
        }
        case 'nivel': case 'frio': case 'marcha': case 'protector': case 'control':
          alimentado = m.alimentacion ? hayTension(tensionDe(ap, m.alimentacion[0]), tensionDe(ap, m.alimentacion[1])) : true;
          activo = alimentado && ap.condicion === true;
          break;
        default:
      }
      if (alimentado !== ap.alimentado || activo !== ap.activo) cambio = true;
      ap.alimentado = alimentado;
      ap.activo = activo;
    });
    return cambio;
  }

  /** Da vueltas hasta que ningún aparato cambie más (o hasta el tope: un circuito que se enciende y se apaga solo). */
  function acomodar() {
    estable = false;
    for (let vuelta = 0; vuelta < TOPE_DE_VUELTAS; vuelta += 1) {
      armarRedes();
      if (!actualizarAparatos()) { estable = true; break; }
    }
    if (!estable) armarRedes();
    sucio = false;
    foto = null;
  }

  function leerEntradas(ap) {
    const lectura = {};
    ap.modelo.entradas.forEach((id) => {
      lectura[id] = ap.sueltas.includes(id) ? ap.forzadas[id] === true : esFase(tensionDe(ap, id));
    });
    ap.lectura = lectura;
    return lectura;
  }

  function ciclo() {
    if (sucio) acomodar();
    let cambio = false;
    logosAp.forEach((ap) => {
      let q;
      if (ap.alimentado) {
        const est = ap.motor.paso(CICLO_MS, leerEntradas(ap));
        q = ap.modelo.salidas.map((_, i) => est.salidas[`Q${i + 1}`] === true);
      } else {
        // sin tensión el equipo se apaga: al volver arranca el programa desde cero
        if (ap.motor.estado().ciclo > 0) ap.motor.reiniciar();
        leerEntradas(ap);
        q = ap.modelo.salidas.map(() => false);
      }
      if (q.some((v, i) => v !== ap.q[i])) cambio = true;
      ap.q = q;
    });
    tiempo += CICLO_MS;
    if (cambio) acomodar();
    foto = null;
  }

  function paso(dtMs) {
    const dt = typeof dtMs === 'number' && Number.isFinite(dtMs) && dtMs > 0 ? dtMs : 0;
    resto += dt;
    let ciclos = Math.floor((resto + 1e-6) / CICLO_MS);
    resto = Math.max(0, resto - ciclos * CICLO_MS);
    if (ciclos > TOPE_DE_CICLOS) ciclos = TOPE_DE_CICLOS;
    for (let i = 0; i < ciclos; i += 1) ciclo();
    return estado();
  }

  function fijarControl(itemId, valor) {
    const ap = typeof itemId === 'string' ? porId.get(itemId) : null;
    if (!ap) return false;
    if (ap.papel === 'logo') {
      if (!valor || typeof valor !== 'object') return false;
      let hizo = false;
      ap.sueltas.forEach((id) => {
        if (!propia(valor, id)) return;
        const v = valor[id] === true;
        if (ap.forzadas[id] !== v) { ap.forzadas[id] = v; hizo = true; }
      });
      if (hizo) foto = null;
      return hizo;
    }
    const v = valor === true;
    if (ap.papel === 'proteccion' || ap.papel === 'fuente') {
      if (ap.cerrado === v) return false;
      ap.cerrado = v;
    } else if (ap.condicion !== null) {
      if (ap.condicion === v) return false;
      ap.condicion = v;
    } else return false;
    sucio = true;
    foto = null;
    return true;
  }

  function accionar(itemId) {
    const ap = typeof itemId === 'string' ? porId.get(itemId) : null;
    if (!ap) return false;
    if (ap.papel === 'proteccion' || ap.papel === 'fuente') return fijarControl(itemId, !ap.cerrado);
    if (ap.condicion !== null) return fijarControl(itemId, !ap.condicion);
    return false;
  }

  function avisosDeHoy(cargas) {
    const avisos = [];
    if (!aparatos.length) avisos.push('El tablero no tiene aparatos con bornes: no hay nada para simular.');
    else if (!cuantosCables) avisos.push('El tablero no tiene cables: sin cables la tensión no llega a ningún lado.');
    if (aparatos.length && !fuentes.length) avisos.push('No se encontraron los bornes de acometida rotulados R, S, T y N: la simulación no sabe por dónde entra la tensión.');
    if (logosAp.length) {
      if (programa.error) avisos.push(`El programa guardado no se pudo usar (${programa.error}). Se simula con el programa de ejemplo.`);
      else if (programa.origen === 'ejemplo') avisos.push('Este tablero no tiene un programa cargado para el LOGO!: se simula con el programa de EJEMPLO, que es una propuesta a verificar.');
      else if (programa.ejemplo) avisos.push('El programa del LOGO! es el de EJEMPLO: una propuesta a verificar, no el programa real del taller.');
    }
    cortos.forEach((par) => {
      const [a, b] = par.split('+');
      avisos.push(`Cortocircuito: con los aparatos como están ahora quedan unidos ${NOMBRE_CONDUCTOR[a]} y ${NOMBRE_CONDUCTOR[b]}. En el tablero real saltaría la protección; acá solo se avisa.`);
    });
    if (!estable) avisos.push(`El circuito no se estabiliza: algún aparato se enciende y se apaga solo (se probaron ${TOPE_DE_VUELTAS} vueltas). Revisá el cableado de las bobinas.`);
    cargas.forEach((x) => { if (x.detalle && x.problema) avisos.push(`${x.nombre}: ${x.detalle}.`); });
    return avisos;
  }

  function estado() {
    if (sucio) acomodar();
    if (foto) return foto;
    logosAp.forEach(leerEntradas);
    const tension = {};
    const aps = {};
    aparatos.forEach((ap) => {
      const tn = {};
      ap.bornes.forEach((b) => { tn[b.id] = tensionDe(ap, b.id); });
      tension[ap.id] = tn;
      const m = ap.modelo;
      const esProt = ap.papel === 'proteccion';
      const mueve = esProt ? ap.cerrado : ap.activo;
      aps[ap.id] = {
        papel: ap.papel, nombre: ap.nombre, clase: m.clase,
        cerrado: esProt || ap.papel === 'fuente' ? ap.cerrado : ap.papel === 'bobina' ? ap.activo : null,
        bobina: ap.papel === 'bobina' ? ap.activo : null,
        alimentado: ap.papel === 'proteccion' || ap.papel === 'fuente' || ap.papel === 'paso' || ap.papel === 'otro' ? null : ap.alimentado,
        activo: ap.papel === 'fuente' ? ap.cerrado : mueve,
        condicion: ap.condicion,
        nombreCondicion: ap.condicion !== null ? NOMBRE_CONDICION[ap.papel] || '' : '',
        accionable: esProt || ap.papel === 'fuente' || ap.condicion !== null,
        entradas: ap.papel === 'logo' ? { ...ap.lectura } : null,
        salidas: ap.papel === 'logo' ? ap.modelo.salidas.reduce((o, _, i) => { o[`Q${i + 1}`] = ap.alimentado && ap.q[i]; return o; }, {}) : null,
        contactos: m.contactos.map((k) => ({ comun: k.comun, na: k.na, nc: k.nc, activo: !!mueve })),
      };
    });
    const cargas = cargasDef.map((d) => {
      const x = { item: d.ap.id, unidad: d.unidad, tipo: d.tipo, nombre: d.nombre, encendida: false, detalle: '', problema: false };
      if (d.fases) {
        const v = d.fases.map((b) => tensionDe(d.ap, b));
        const fases = v.filter(esFase);
        x.encendida = fases.length === 3 && new Set(fases).size === 3;
        if (!x.encendida && v.some(Boolean)) {
          x.problema = true;
          x.detalle = fases.length === 3 ? 'le llega la misma fase por más de un borne' : `le llegan ${v.filter(Boolean).length} de los 3 conductores (en la realidad quedaría en dos fases)`;
        }
      } else {
        const f = tensionDe(d.ap, d.fase);
        const nn = tensionDe(d.ap, d.neutro);
        x.encendida = hayTension(f, nn);
        if (d.tipo === 'drenaje') {
          const cierra = d.cierra ? hayTension(tensionDe(d.ap, d.cierra), nn) : false;
          x.detalle = x.encendida ? 'abierto (purgando)' : cierra ? 'cerrado' : 'sin tensión';
        } else if (!x.encendida && esFase(f) && !nn) {
          x.problema = true;
          x.detalle = 'le llega la fase pero no el neutro';
        }
      }
      return x;
    });
    const logos = {};
    logosAp.forEach((ap) => {
      const est = ap.motor.estado();
      const tiempos = [];
      Object.keys(est.bloques).forEach((id) => {
        const b = est.bloques[id];
        if (ap.alimentado && typeof b.restante === 'number' && b.restante > 0) tiempos.push({ bloque: id, nota: ap.notas.get(id) || '', restante: b.restante });
      });
      logos[ap.id] = {
        unidad: ap.numero, nombre: ap.nombre, alimentado: ap.alimentado, entradas: { ...ap.lectura }, salidas: aps[ap.id].salidas,
        sueltas: [...ap.sueltas], forzadas: { ...ap.forzadas }, nombres: { ...(ap.programa.nombres || {}) }, tiempos,
      };
    });
    foto = {
      tiempo, tension, aparatos: aps, cargas, logos,
      unidades: unidades.map((u) => ({ ...u })), comunes: { ...comunes }, programa: { ...programa },
      hayCables: cuantosCables > 0, hayAcometida: fuentes.length > 0, estable, avisos: avisosDeHoy(cargas),
    };
    return foto;
  }

  function reiniciar() {
    aCero();
    return estado();
  }

  aCero();
  return { paso, accionar, fijarControl, estado, reiniciar };
}
