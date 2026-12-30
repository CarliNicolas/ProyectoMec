// Pantalla "LOGO": el programa del PLC como diagrama de bloques, para verlo, armarlo, simularlo e imprimirlo.
// El programa vive en t.logo (uno por tablero) y se guarda solo con S.cambiar.
// Esta app NO graba el programa en el equipo: se simula acá y se copia a mano en LOGO!Soft Comfort.
import * as S from '../store.js';
import {
  ENTRADAS, SALIDAS, MARCAS, MARCAS_ESPECIALES, BLOQUES, DIFERENCIAS, DIAS, AVISO_GRABAR, AVISO_A_VERIFICAR,
  bloqueDe, leerRef, negada, nombreDe, nuevoPrograma, agregarBloque, quitarBloque, conectar, renumerarBloques,
  acomodarDiagrama, validarPrograma, sanearPrograma, parametrosDe, leerParametro, textoParametros, textoTiempo, textoHora,
  usosDelPrograma, esSalida, esMarca, esEntrada, esIdDeBloque,
} from './bloques.js';
import { crearMotor } from './motor.js';
import { programaEnfriador } from './ejemplos.js';
import { listadoDelPrograma } from './documento.js';

// ---------------------------------------------------------------------------
// Medidas del diagrama (mm de hoja, como x e y de cada bloque)
// ---------------------------------------------------------------------------
const DX = 24; // corrimiento de los bloques a la derecha, para dejar lugar a las entradas y sus bajadas
const BW = 32; // ancho de un bloque
const PASO_PIN = 4;
const TW = 34; // ancho de una entrada o salida
const TALTO = 10;
const TX = 2;
const CARRIL0 = 39;
const CARRIL_PASO = 1.6;
const X_MIN = 40; // x guardada mínima de un bloque (a la derecha de las bajadas)
const Y_MIN = 8;
const GRILLA = 5;
const LEJOS = 2000; // lo más lejos que puede estar un bloque, en mm

const propia = (o, k) => o != null && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k);
const r1 = (n) => Math.round(n * 10) / 10;
const corta = (s, n) => { const x = String(s || ''); return x.length > n ? `${x.slice(0, n - 1).trim()}…` : x; };

export const altoBloque = (n) => Math.max(16, n * PASO_PIN + 2);
export const yPin = (n, k, alto) => alto / 2 + (k - (n - 1) / 2) * PASO_PIN;

/** Dónde va cada cosa del diagrama: bloques, entradas a la izquierda, salidas y marcas a la derecha. */
export function calcularPlano(p, extra = 0) {
  const bloques = new Map();
  let maxX = 0;
  let maxY = 0;
  p.bloques.forEach((b, i) => {
    const def = bloqueDe(b.tipo);
    if (!def) return;
    const n = def.entradas.length;
    const h = altoBloque(n);
    // con tope: un archivo con un bloque a kilómetros dejaría un diagrama imposible de recorrer
    const x = Math.min(LEJOS, Math.max(X_MIN, b.x)) + DX;
    const y = Math.min(LEJOS, Math.max(Y_MIN, b.y));
    bloques.set(b.id, { b, def, x, y, h, i, pins: def.entradas.map((e, k) => y + yPin(n, k, h)), sx: x + BW, sy: y + h / 2 });
    maxX = Math.max(maxX, x + BW);
    maxY = Math.max(maxY, y + h + 5);
  });
  const entradas = new Map();
  ENTRADAS.forEach((id, i) => {
    const y = Y_MIN + i * 14;
    entradas.set(id, { id, x: TX, y, sx: TX + TW, sy: y + TALTO / 2, carril: CARRIL0 + i * CARRIL_PASO });
    maxY = Math.max(maxY, y + TALTO);
  });
  // Salidas y marcas: cada una a la altura del bloque que la alimenta, sin encimarse.
  const usos = usosDelPrograma(p);
  const ids = [...SALIDAS, ...MARCAS.filter((m) => (propia(p.salidas, m) && leerRef(p.salidas[m])) || usos.has(m))];
  const xs = Math.max(maxX + 22, X_MIN + DX + 60);
  const deseo = (id) => {
    const r = leerRef(propia(p.salidas, id) ? p.salidas[id] : null);
    const g = r && r.clase === 'B' ? bloques.get(r.de) : null;
    return g ? g.sy - TALTO / 2 : null;
  };
  const con = ids.map((id) => ({ id, y: deseo(id) }));
  const fijas = con.filter((c) => c.y != null).sort((a, b) => a.y - b.y);
  const sueltas = con.filter((c) => c.y == null);
  const salidas = new Map();
  let piso = Y_MIN - TALTO - 4;
  [...fijas, ...sueltas].forEach((c) => {
    const y = Math.max(c.y == null ? Y_MIN : c.y, piso + TALTO + 4);
    piso = y;
    salidas.set(c.id, { id: c.id, x: xs, y, px: xs, py: y + TALTO / 2, sx: xs + TW, sy: y + TALTO / 2 });
    maxY = Math.max(maxY, y + TALTO);
  });
  return { bloques, entradas, salidas, ancho: xs + TW + 6 + extra, alto: maxY + 8 + extra };
}

/**
 * Camino de un cable en ángulos rectos, como texto de un <path>.
 * a = de dónde sale { x, y, carril (solo entradas), turno }, b = a dónde llega { x, y, k, techo }.
 * Si el destino está en la columna de al lado va directo; si está lejos, pasa por el pasillo de arriba del destino.
 */
export function rutaCable(a, b) {
  const bajada = a.carril != null ? a.carril : a.x + 3 + ((a.turno || 0) % 6) * 1.5;
  const cerca = b.x - bajada >= 1 && b.x - bajada <= 31;
  if (cerca) return `M${r1(a.x)} ${r1(a.y)}H${r1(bajada)}V${r1(b.y)}H${r1(b.x)}`;
  const k = b.k || 0;
  const pasillo = b.techo - 2 - k * 1.4;
  const codo = b.x - 2 - k * 1.4;
  return `M${r1(a.x)} ${r1(a.y)}H${r1(bajada)}V${r1(pasillo)}H${r1(codo)}V${r1(b.y)}H${r1(b.x)}`;
}

/** Los cables del programa con su camino: [{ src, dest, k, negada, d }]. Lo que viene de Q, M, hi o lo no lleva cable: va con un rótulo. */
export function cablesDelPlano(p, plano) {
  const res = [];
  const origen = (r) => {
    if (r.clase === 'I') { const e = plano.entradas.get(r.de); return e ? { x: e.sx, y: e.sy, carril: e.carril } : null; }
    if (r.clase === 'B') { const g = plano.bloques.get(r.de); return g ? { x: g.sx, y: g.sy, turno: g.i } : null; }
    return null;
  };
  plano.bloques.forEach((g) => {
    (Array.isArray(g.b.entradas) ? g.b.entradas : []).forEach((ref, k) => {
      const r = leerRef(ref);
      const a = r && k < g.pins.length ? origen(r) : null;
      if (a) res.push({ src: r.de, dest: g.b.id, k, negada: r.negada, d: rutaCable(a, { x: g.x, y: g.pins[k], k, techo: g.y }) });
    });
  });
  plano.salidas.forEach((s) => {
    const r = leerRef(propia(p.salidas, s.id) ? p.salidas[s.id] : null);
    const a = r ? origen(r) : null;
    if (a) res.push({ src: r.de, dest: s.id, k: 0, negada: r.negada, d: rutaCable(a, { x: s.px, y: s.py, k: 0, techo: s.y }) });
  });
  return res;
}

/** Los tiempos del programa que no son cero, en ms. */
function tiemposDe(p) {
  const res = [];
  p.bloques.forEach((b) => {
    const def = bloqueDe(b.tipo);
    if (!def) return;
    const v = parametrosDe(def.id, b.parametros);
    def.parametros.forEach((d) => { if (d.tipo === 'tiempo' && v[d.id] > 0) res.push(Math.round(v[d.id] * 1000)); });
  });
  return res;
}

/** Paso más largo de la simulación, en ms: nunca más que el tiempo más corto del programa, para no saltear pulsos. */
export function pasoMaximo(p) {
  const masCorto = tiemposDe(p).reduce((m, x) => Math.min(m, x), 1000);
  return Math.max(10, Math.min(1000, masCorto));
}

/** Parte un tiempo simulado en pasos cortos: [ms, ms...]. Corta en "tope" pasos para no trabar la pantalla. */
export function partirEnPasos(ms, pasoMax, tope = 4000) {
  const res = [];
  let resto = ms;
  while (resto > 0.0001 && res.length < tope) {
    const d = Math.min(resto, pasoMax);
    res.push(d);
    resto -= d;
  }
  return res;
}

/** Un tiempo en segundos en la unidad más cómoda: { valor, unidad: 's' | 'min' | 'h' }. */
export function tiempoConUnidad(seg) {
  if (seg >= 3600 && seg % 3600 === 0) return { valor: seg / 3600, unidad: 'h' };
  if (seg >= 60 && seg % 60 === 0) return { valor: seg / 60, unidad: 'min' };
  return { valor: seg, unidad: 's' };
}

/** Lo que se escribió en un campo de tiempo, en segundos. null si no es un número. */
export function segundosDe(textoValor, unidad) {
  const n = Number(String(textoValor == null ? '' : textoValor).trim().replace(',', '.'));
  if (String(textoValor == null ? '' : textoValor).trim() === '' || !Number.isFinite(n)) return null;
  return Math.round(n * (unidad === 'h' ? 3600 : unidad === 'min' ? 60 : 1) * 100) / 100;
}

/** Solo lo que cambia la lógica (sin lugares, notas ni nombres): si esto cambia, hace falta un motor nuevo. */
export function firmaLogica(p) {
  return JSON.stringify([p.bloques.map((b) => [b.id, b.tipo, b.entradas, b.parametros]), p.salidas]);
}

/** Los valores de un bloque en pocas letras, para escribir adentro del bloque. */
export function resumenValores(b) {
  const def = bloqueDe(b.tipo);
  if (!def || !def.parametros.length) return '';
  const v = parametrosDe(def.id, b.parametros);
  if (def.id === 'contador') return `On ${v.On} · Off ${v.Off}`;
  if (def.id === 'temporizador-semanal') return `${textoHora(v.enciende)} a ${textoHora(v.apaga)}`;
  const tiempos = def.parametros.filter((d) => d.tipo === 'tiempo').map((d) => textoTiempo(v[d.id]));
  if (tiempos.length) return tiempos.join(' / ');
  return def.parametros.map((d) => String(v[d.id])).join(' ');
}

/** Tiempo que falta, corto: '12 s', '3 min 05 s', '1 h 20 min'. */
export function textoFalta(ms) {
  const s = Math.ceil(ms / 1000 - 1e-9);
  if (ms < 10000) return `${(Math.ceil(ms / 100 - 1e-9) / 10).toFixed(1).replace('.', ',')} s`;
  if (s < 60) return `${s} s`;
  if (s < 3600) return `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s`;
  return `${Math.floor(s / 3600)} h ${String(Math.floor((s % 3600) / 60)).padStart(2, '0')} min`;
}

const textoReloj = (ms) => {
  const s = Math.floor(ms / 1000);
  const dos = (n) => String(n).padStart(2, '0');
  return `${Math.floor(s / 3600)}:${dos(Math.floor((s % 3600) / 60))}:${dos(s % 60)}`;
};

// ---------------------------------------------------------------------------
// Dibujo del diagrama (texto SVG). Sirve para la pantalla y para la hoja impresa.
// ---------------------------------------------------------------------------
function svgRotulo(esc, x, y, src, ladoDerecho) {
  // Señal que viene de una salida, una marca o un valor fijo: se escribe al lado de la entrada en vez de tirar un cable largo.
  const w = src.length > 2 ? 9.5 : 8;
  const x0 = ladoDerecho ? x + 3 : x - 3 - w;
  return `<g class="lg-rot" data-src="${esc(src)}"><line x1="${r1(ladoDerecho ? x : x - 3)}" x2="${r1(ladoDerecho ? x + 3 : x)}" y1="${r1(y)}" y2="${r1(y)}"/><rect x="${r1(x0)}" y="${r1(y - 1.9)}" width="${w}" height="3.8" rx="1.2"/><text x="${r1(x0 + w / 2)}" y="${r1(y + 0.95)}" text-anchor="middle">${esc(src)}</text></g>`;
}

function svgBloque(esc, g, clases) {
  const { b, def, x, y, h } = g;
  const especial = def.clase === 'especial';
  const refs = Array.isArray(b.entradas) ? b.entradas : [];
  let s = `<g class="lg-bloque ${clases || ''}" data-tipo="bloque" data-id="${b.id}" transform="translate(${r1(x)} ${r1(y)})">`;
  s += `<rect class="lg-caja" width="${BW}" height="${h}" rx="1.8"/>`;
  s += `<text class="lg-num" x="${BW - 1.5}" y="3.7" text-anchor="end">${b.id}</text>`;
  const valores = resumenValores(b);
  s += `<text class="lg-simb" x="${especial ? BW / 2 + 3 : BW / 2}" y="${r1(valores ? h / 2 + 1.4 : h / 2 + 2)}" text-anchor="middle">${esc(def.simbolo)}</text>`;
  s += `<text class="lg-par" x="${BW - 1.5}" y="${r1(h - 1.6)}" text-anchor="end">${esc(corta(valores, 18))}</text>`;
  s += `<text class="lg-vivo" x="${BW - 1.5}" y="${r1(h - 1.6)}" text-anchor="end"></text>`;
  def.entradas.forEach((e, k) => {
    const py = r1(g.pins[k] - y);
    const r = leerRef(refs[k]);
    if (!r) s += `<line class="lg-pin${e.obligatoria ? ' falta' : ''}" x1="-3" x2="0" y1="${py}" y2="${py}"/>`;
    else if (r.clase !== 'I' && r.clase !== 'B') s += svgRotulo(esc, 0, py, r.de, false);
    if (especial) s += `<text class="lg-pinn" x="1.3" y="${r1(py + 0.85)}">${esc(e.id)}</text>`;
    if (r && r.negada) s += `<circle class="lg-neg" cx="-1.4" cy="${py}" r="1.3"/>`;
    s += `<circle class="lg-toque" data-tipo="pin" data-id="${b.id}" data-k="${k}" cx="-1.2" cy="${py}" r="2.3"/>`;
  });
  s += `<line class="lg-pin" x1="${BW}" x2="${BW + 3}" y1="${h / 2}" y2="${h / 2}"/>`;
  if (def.salidaNegada) s += `<circle class="lg-neg" cx="${BW + 1.4}" cy="${h / 2}" r="1.3"/>`;
  s += `<circle class="lg-toque" data-tipo="salida" data-id="${b.id}" cx="${BW + 1.6}" cy="${h / 2}" r="2.6"/>`;
  if (b.nota) s += `<text class="lg-nota" x="0" y="${r1(h + 3.3)}">${esc(corta(b.nota, 34))}</text>`;
  return `${s}</g>`;
}

function svgTerminal(esc, p, t, clase, clases) {
  const nombre = nombreDe(p, t.id);
  let s = `<g class="lg-term ${clase} ${clases || ''}" data-tipo="term" data-id="${t.id}" transform="translate(${r1(t.x)} ${r1(t.y)})">`;
  s += `<rect class="lg-caja" width="${TW}" height="${TALTO}" rx="2.2"/>`;
  s += `<circle class="lg-luz" cx="${TW - 3.6}" cy="3.4" r="1.9"/>`;
  s += `<text class="lg-tid" x="2" y="4.5">${t.id}</text>`;
  s += `<text class="lg-tnom" x="2" y="8.4">${esc(corta(nombre || (clase === 'lg-mar' ? 'marca' : 'sin nombre'), 23))}</text>`;
  if (clase !== 'lg-ent') {
    const r = leerRef(propia(p.salidas, t.id) ? p.salidas[t.id] : null);
    if (!r) s += `<line class="lg-pin" x1="-3" x2="0" y1="${TALTO / 2}" y2="${TALTO / 2}"/>`;
    else if (r.clase !== 'I' && r.clase !== 'B') s += svgRotulo(esc, 0, TALTO / 2, r.de, false);
    if (r && r.negada) s += `<circle class="lg-neg" cx="-1.4" cy="${TALTO / 2}" r="1.3"/>`;
  }
  return `${s}</g>`;
}

function svgCables(esc, cables, resaltar) {
  return cables.map((c) => {
    const cl = resaltar && resaltar(c) ? ' resalte' : '';
    return `<g class="lg-cable${cl}" data-tipo="cable" data-src="${esc(c.src)}" data-id="${esc(c.dest)}" data-k="${c.k}"><path class="lg-toque" d="${c.d}"/><path class="lg-linea" d="${c.d}"/></g>`;
  }).join('');
}

/** El diagrama completo como un <svg> suelto, para la hoja impresa. */
function svgParaImprimir(esc, p) {
  const plano = calcularPlano(p);
  const cuerpo = svgCables(esc, cablesDelPlano(p, plano))
    + [...plano.entradas.values()].map((t) => svgTerminal(esc, p, t, 'lg-ent')).join('')
    + [...plano.salidas.values()].map((t) => svgTerminal(esc, p, t, esMarca(t.id) ? 'lg-mar' : 'lg-sal')).join('')
    + [...plano.bloques.values()].map((g) => svgBloque(esc, g)).join('');
  return `<svg class="lg-svg lg-svg-impreso" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${r1(plano.ancho)} ${r1(plano.alto)}">${cuerpo}</svg>`;
}

// ---------------------------------------------------------------------------
// La pantalla
// ---------------------------------------------------------------------------
export function crearLogo(ctx) {
  const { esc } = ctx;
  const ui = {
    cont: null, raiz: null, el: {}, tablero: null,
    crudo: null, p: null, error: null, problemas: [],
    modo: 'armar', sel: null, conectando: null, escala: null,
    plano: null, claves: {}, arrastre: null, sinClic: 0, destello: null,
  };
  const sim = {
    motor: null, firma: null, error: null, est: null, entradas: {}, corriendo: false, vel: 1,
    reloj: null, ultimo: 0, pasoMax: 100, pendienteReloj: null, enPausaPorOcultar: false,
  };
  ENTRADAS.forEach((id) => { sim.entradas[id] = false; });

  const q = (sel, raiz) => (raiz || ui.raiz).querySelector(sel);
  const qq = (sel, raiz) => Array.from((raiz || ui.raiz).querySelectorAll(sel));
  const conNombre = (id) => { const n = ui.p ? nombreDe(ui.p, id) : ''; return n ? `${id} (${n})` : id; };
  const angosta = () => (ui.cont ? ui.cont.clientWidth : window.innerWidth) < 700;

  // -------------------------------------------------------------------------
  // Cambios al programa: siempre por acá
  // -------------------------------------------------------------------------
  /** Modifica el programa con fn(programa). Si fn lanza un Error, no se guarda nada y se muestra el mensaje. */
  function editar(fn) {
    if (!ctx.puedeEditar()) return false;
    let error = null;
    S.cambiar((t) => {
      let p;
      if (t.logo == null) { error = new Error('Este tablero ya no tiene programa: no hay nada que cambiar.'); return; }
      try { p = sanearPrograma(t.logo); fn(p); } catch (e) { error = e; return; }
      t.logo = p;
    });
    if (error) { ctx.aviso(error.message || 'No se pudo hacer el cambio.', 'pasado'); return false; }
    refrescar();
    return true;
  }

  function ponerPrograma(p, texto) {
    if (!ctx.puedeEditar()) return false;
    S.cambiar((t) => { t.logo = p; });
    ui.sel = null;
    ui.conectando = null;
    ui.escala = null;
    ui.claves.dibujo = null;
    refrescar();
    if (ui.el.marco) { ui.el.marco.scrollLeft = 0; ui.el.marco.scrollTop = 0; }
    if (texto) ctx.aviso(texto, 'ok');
    return true;
  }

  // -------------------------------------------------------------------------
  // Esqueleto: se arma una sola vez por contenedor
  // -------------------------------------------------------------------------
  function montar(cont) {
    pararReloj();
    ui.cont = cont;
    cont.innerHTML = `<div class="lg">
      <div class="lg-roto" hidden></div>
      <div class="lg-vacio" hidden>
        <h2>Programa del LOGO!</h2>
        <p class="nota">Este tablero todavía no tiene programa. Acá lo podés armar con bloques, probarlo con interruptores y luces, e imprimirlo.</p>
        <div class="lg-opciones">
          <button type="button" class="tarjeta lg-opcion" data-a="ejemplo"><span class="lg-icono">▶</span><span><b>Empezar con el programa de ejemplo del enfriador</b><span>Bomba, soplador, drenaje y alarma ya armados. Es una <b class="lg-inline">propuesta a verificar</b>: sirve para probar y como punto de partida.</span></span></button>
          <button type="button" class="tarjeta lg-opcion" data-a="vacio"><span class="lg-icono">＋</span><span><b>Empezar vacío</b><span>Solo las 8 entradas y las 4 salidas. Los bloques los agregás vos.</span></span></button>
          <button type="button" class="tarjeta lg-opcion" data-a="abrir"><span class="lg-icono">↥</span><span><b>Abrir un programa</b><span>Un archivo guardado antes desde esta pantalla.</span></span></button>
        </div>
        <p class="nota lg-grabar">${esc(AVISO_GRABAR)}</p>
      </div>
      <div class="lg-prog" hidden>
        <div class="lg-barra">
          <div class="lg-modos" role="group" aria-label="Qué querés hacer">
            <button type="button" data-modo="armar" aria-pressed="true">Armar</button>
            <button type="button" data-modo="simular" aria-pressed="false">Simular</button>
          </div>
          <button type="button" class="primario lg-b-agregar" data-a="agregar">＋ Bloque</button>
          <span class="lg-hueco"></span>
          <button type="button" data-a="menu">Más</button>
        </div>
        <button type="button" class="lg-cinta" data-a="verificar" hidden></button>
        <div class="lg-guia" hidden></div>
        <div class="lg-cuerpo">
          <div class="lg-lienzo">
            <div class="lg-marco" tabindex="0" aria-label="Diagrama de bloques del programa"><svg class="lg-svg" xmlns="http://www.w3.org/2000/svg"><g class="lg-c-cables"></g><g class="lg-c-term"></g><g class="lg-c-bloques"></g></svg></div>
            <div class="lg-zoom" role="group" aria-label="Tamaño del diagrama">
              <button type="button" data-a="menos" aria-label="Achicar">−</button>
              <button type="button" data-a="ajustar" aria-label="Ver todo el diagrama">⤢</button>
              <button type="button" data-a="mas-zoom" aria-label="Agrandar">＋</button>
            </div>
          </div>
          <div class="lg-lado">
            <div class="lg-sim" hidden></div>
            <div class="lg-ficha" hidden></div>
            <div class="lg-revision"></div>
            <p class="nota lg-grabar">${esc(AVISO_GRABAR)}</p>
          </div>
        </div>
      </div>
      <input type="file" class="lg-archivo" accept=".json,application/json" hidden>
    </div>`;
    ui.raiz = cont.firstElementChild;
    ui.claves = {};
    const el = {};
    ['roto', 'vacio', 'prog', 'cinta', 'guia', 'sim', 'marco', 'svg', 'ficha', 'revision', 'archivo'].forEach((n) => { el[n] = q(`.lg-${n}`); });
    el.cables = q('.lg-c-cables');
    el.term = q('.lg-c-term');
    el.bloques = q('.lg-c-bloques');
    ui.el = el;

    ui.raiz.addEventListener('click', alTocar);
    el.archivo.addEventListener('change', alElegirArchivo);
    el.marco.addEventListener('pointerdown', alBajar);
    el.marco.addEventListener('pointermove', alMover);
    el.marco.addEventListener('pointerup', alSoltar);
    el.marco.addEventListener('pointercancel', alCancelar);
    // mientras se mueve un bloque con el dedo, la pantalla no se desplaza
    el.marco.addEventListener('touchmove', (e) => { if (ui.arrastre && ui.arrastre.clase === 'bloque' && e.cancelable) e.preventDefault(); }, { passive: false });
    el.marco.addEventListener('wheel', (e) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      zoom(e.deltaY < 0 ? 1.15 : 1 / 1.15);
    }, { passive: false });
    el.marco.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && ui.conectando) { ui.conectando = null; refrescar(); }
      if ((e.key === 'Delete' || e.key === 'Backspace') && ui.modo === 'armar' && ui.sel && !ui.conectando) { e.preventDefault(); borrarSeleccion(); }
    });
  }

  // -------------------------------------------------------------------------
  // Redibujo por partes
  // -------------------------------------------------------------------------
  function pintar(cont) {
    if (cont !== ui.cont || !ui.raiz || !cont.contains(ui.raiz)) montar(cont);
    refrescar();
    if (sim.enPausaPorOcultar) { sim.enPausaPorOcultar = false; if (ui.modo === 'simular' && sim.motor) marcha(true); }
  }

  function ocultar() {
    if (sim.corriendo) { sim.enPausaPorOcultar = true; marcha(false); }
    pararReloj();
    cancelarArrastre();
  }

  function refrescar() {
    if (!ui.raiz) return;
    const t = S.tablero();
    if (!t) return;
    if (t.id !== ui.tablero) {
      ui.tablero = t.id;
      ui.sel = null; ui.conectando = null; ui.escala = null; ui.modo = 'armar'; ui.crudo = null;
      ui.claves.dibujo = null; // aunque el programa sea igual al del otro tablero, el tamaño se calcula de nuevo
      if (ui.el.marco) { ui.el.marco.scrollLeft = 0; ui.el.marco.scrollTop = 0; }
      marcha(false);
      sim.firma = null; sim.motor = null; sim.est = null;
      ENTRADAS.forEach((id) => { sim.entradas[id] = false; });
    }
    const crudo = t.logo == null ? '' : JSON.stringify(t.logo);
    if (crudo !== ui.crudo) {
      ui.crudo = crudo;
      ui.p = null;
      ui.error = null;
      if (t.logo != null) {
        try { ui.p = sanearPrograma(t.logo); } catch (e) { ui.error = (e && e.message) || 'El programa guardado no se entiende.'; }
      }
      ui.problemas = ui.p ? validarPrograma(ui.p) : [];
    }
    const { el } = ui;
    const p = ui.p;
    el.prog.hidden = !p;
    el.vacio.hidden = !!p;
    el.roto.hidden = !ui.error;
    if (ui.error && ui.claves.roto !== ui.error) {
      ui.claves.roto = ui.error;
      el.roto.innerHTML = `<div class="avisos"><div><b>El programa guardado en este tablero no se puede abrir.</b> ${esc(ui.error)} Podés empezar uno nuevo acá abajo: reemplaza al que está guardado.</div></div>`;
    }
    if (!p) {
      // sin programa no queda nada de la prueba anterior: el que venga arranca en "Armar" y con todo apagado
      marcha(false);
      ui.sel = null; ui.conectando = null; ui.modo = 'armar';
      sim.firma = null; sim.motor = null; sim.est = null;
      ENTRADAS.forEach((id) => { sim.entradas[id] = false; });
      return;
    }

    // lo elegido tiene que seguir existiendo
    if (ui.sel && !existe(ui.sel)) ui.sel = null;
    if (ui.conectando && !existeSenal(ui.conectando)) ui.conectando = null;
    if (ui.modo !== 'armar') ui.conectando = null;

    // barra
    const claveBarra = `${ui.modo}|${ctx.bloqueado() ? 1 : 0}`;
    if (ui.claves.barra !== claveBarra) {
      ui.claves.barra = claveBarra;
      qq('.lg-modos button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.modo === ui.modo)));
      q('.lg-b-agregar').hidden = ui.modo !== 'armar';
      ui.raiz.dataset.lgModo = ui.modo;
    }
    pintarCinta();
    pintarGuia();
    if (ui.modo === 'simular') asegurarMotor();
    pintarPanelSim();
    dibujar();
    pintarFicha();
    pintarRevision();
    if (ui.modo === 'simular') pintarEstado();
  }

  function existe(sel) {
    const p = ui.p;
    if (sel.tipo === 'bloque') return p.bloques.some((b) => b.id === sel.id);
    if (sel.tipo === 'term') return esEntrada(sel.id) || esSalida(sel.id) || (ui.plano ? ui.plano.salidas.has(sel.id) : esMarca(sel.id)) || (propia(p.salidas, sel.id) && !!leerRef(p.salidas[sel.id]));
    if (sel.tipo === 'cable') return !!refDe(sel.id, sel.k);
    return false;
  }
  const existeSenal = (id) => esEntrada(id) || esSalida(id) || esMarca(id) || ui.p.bloques.some((b) => b.id === id);

  /** Lo que está conectado a una entrada de bloque (k) o a una salida o marca. */
  function refDe(dest, k) {
    const p = ui.p;
    if (esIdDeBloque(dest)) {
      const b = p.bloques.find((x) => x.id === dest);
      return b ? leerRef(b.entradas[k]) : null;
    }
    return leerRef(propia(p.salidas, dest) ? p.salidas[dest] : null);
  }

  function pintarCinta() {
    const p = ui.p;
    const aVerificar = p.ejemplo || p.aVerificar;
    const clave = `${aVerificar}|${p.nombre}`;
    if (ui.claves.cinta === clave) return;
    ui.claves.cinta = clave;
    ui.el.cinta.hidden = !aVerificar;
    ui.el.cinta.innerHTML = `<b>PROPUESTA A VERIFICAR</b><span>${esc(p.ejemplo ? 'Programa de ejemplo. No es el programa real del taller.' : 'Programa sin confirmar con el tablero real.')} <u>Ver qué hay que revisar</u></span>`;
  }

  function pintarGuia() {
    const clave = ui.conectando || '';
    if (ui.claves.guia === clave) return;
    ui.claves.guia = clave;
    ui.el.guia.hidden = !ui.conectando;
    if (!ui.conectando) return;
    ui.el.guia.innerHTML = `<span><b>¿A dónde va ${esc(conNombre(ui.conectando))}?</b> Tocá el bloque o la salida que la recibe.</span>
      <span class="lg-guia-bot"><button type="button" class="chico" data-a="a-marca">A una marca nueva</button><button type="button" class="chico" data-a="cancelar-conexion">Cancelar</button></span>`;
    // en el celular la pregunta queda arriba y el diagrama justo abajo, a la vista
    if (angosta() && ui.el.guia.scrollIntoView) ui.el.guia.scrollIntoView({ block: 'start' });
  }

  // ------------------------------- diagrama -------------------------------
  function escalaInicial(plano) {
    const ancho = ui.el.marco.clientWidth || 360;
    const entero = (ancho - 4) / plano.ancho;
    return angosta() ? 3.4 : Math.min(4.6, Math.max(3, entero));
  }

  function ponerTamano() {
    const { svg } = ui.el;
    const pl = ui.plano;
    svg.setAttribute('viewBox', `0 0 ${r1(pl.ancho)} ${r1(pl.alto)}`);
    svg.style.width = `${Math.round(pl.ancho * ui.escala)}px`;
    svg.style.height = `${Math.round(pl.alto * ui.escala)}px`;
  }

  function dibujar() {
    const p = ui.p;
    const sel = ui.sel;
    const clave = `${ui.crudo}|${ui.modo}|${ui.conectando || ''}|${sel ? `${sel.tipo}:${sel.id}:${sel.k}` : ''}`;
    if (ui.claves.dibujo === clave) return;
    ui.claves.dibujo = clave;
    const plano = calcularPlano(p, ui.modo === 'armar' ? 30 : 0);
    ui.plano = plano;
    if (ui.escala == null) ui.escala = escalaInicial(plano);
    ponerTamano();
    const { el } = ui;
    el.svg.classList.toggle('lg-conectando', !!ui.conectando);
    el.svg.classList.toggle('lg-simulando', ui.modo === 'simular');
    const esSel = (tipo, id) => (sel && sel.tipo === tipo && sel.id === id ? 'sel' : '');
    el.term.innerHTML = [...plano.entradas.values()].map((t) => svgTerminal(esc, p, t, 'lg-ent', `${esSel('term', t.id)}${ui.conectando === t.id ? ' origen' : ''}`)).join('')
      + [...plano.salidas.values()].map((t) => svgTerminal(esc, p, t, esMarca(t.id) ? 'lg-mar' : 'lg-sal', `${esSel('term', t.id)}${ui.conectando === t.id ? ' origen' : ''}`)).join('');
    el.bloques.innerHTML = [...plano.bloques.values()].map((g) => svgBloque(esc, g, `${esSel('bloque', g.b.id)}${ui.conectando === g.b.id ? ' origen' : ''}`)).join('');
    dibujarCables();
    ui.claves.estado = null; // los elementos son nuevos: hay que volver a marcar lo prendido
  }

  function dibujarCables() {
    const sel = ui.sel;
    const resaltar = (c) => !!sel && ((sel.tipo === 'cable' && sel.id === c.dest && Number(sel.k) === c.k) || (sel.tipo !== 'cable' && (sel.id === c.src || sel.id === c.dest)));
    ui.el.cables.innerHTML = svgCables(esc, cablesDelPlano(ui.p, ui.plano), resaltar);
  }

  function zoom(factor, absoluto) {
    if (!ui.plano) return;
    const m = ui.el.marco;
    const antes = ui.escala;
    const minimo = Math.max(0.8, Math.min(2.2, (m.clientWidth - 4) / ui.plano.ancho));
    const nueva = Math.max(minimo, Math.min(9, absoluto != null ? absoluto : antes * factor));
    if (nueva === antes) return;
    const cx = (m.scrollLeft + m.clientWidth / 2) / antes;
    const cy = (m.scrollTop + m.clientHeight / 2) / antes;
    ui.escala = nueva;
    ponerTamano();
    m.scrollLeft = cx * nueva - m.clientWidth / 2;
    m.scrollTop = cy * nueva - m.clientHeight / 2;
  }

  function verTodo() {
    if (!ui.plano) return;
    const m = ui.el.marco;
    const e = Math.min((m.clientWidth - 4) / ui.plano.ancho, (m.clientHeight - 4) / ui.plano.alto);
    zoom(1, Math.max(0.8, e));
    m.scrollLeft = 0;
    m.scrollTop = 0;
  }

  /** Lleva la vista a un bloque, una salida o una marca, y lo deja elegido. */
  function irA(id) {
    const pl = ui.plano;
    if (!pl || !id) return;
    const g = pl.bloques.get(id);
    const t = pl.entradas.get(id) || pl.salidas.get(id);
    if (!g && !t) return;
    ui.sel = { tipo: g ? 'bloque' : 'term', id };
    ui.conectando = null;
    refrescar();
    const m = ui.el.marco;
    if (ui.escala < 2.6) zoom(1, 3.2);
    const cx = (g ? g.x + BW / 2 : t.x + TW / 2) * ui.escala;
    const cy = (g ? g.y + g.h / 2 : t.y + TALTO / 2) * ui.escala;
    m.scrollLeft = cx - m.clientWidth / 2;
    m.scrollTop = cy - m.clientHeight / 2;
    if (m.scrollIntoView) m.scrollIntoView({ block: 'nearest' });
    const nodo = q(`.lg-svg [data-tipo="${g ? 'bloque' : 'term'}"][data-id="${id}"]`);
    if (nodo) {
      nodo.classList.add('destello');
      clearTimeout(ui.destello);
      ui.destello = setTimeout(() => nodo.classList.remove('destello'), 1600);
    }
  }

  // ------------------------------- ficha de lo elegido -------------------------------
  function pintarFicha() {
    const p = ui.p;
    const sel = ui.sel;
    const armar = ui.modo === 'armar';
    const clave = !sel || ui.conectando ? '' : `${sel.tipo}:${sel.id}:${sel.k}|${ui.modo}|${ui.crudo}`;
    if (ui.claves.ficha === clave) return;
    ui.claves.ficha = clave;
    const f = ui.el.ficha;
    f.hidden = !clave;
    if (!clave) return;
    let titulo = '';
    let detalle = '';
    let botones = '';
    if (sel.tipo === 'bloque') {
      const b = p.bloques.find((x) => x.id === sel.id);
      const def = bloqueDe(b.tipo);
      titulo = `${b.id} · ${def.nombre}`;
      const valores = textoParametros(b);
      // los valores van antes de la explicación: en el celular la ficha muestra dos renglones y lo que se corta es el final
      detalle = `${b.nota ? `<b>${esc(b.nota)}.</b> ` : ''}${valores ? `<b>${esc(valores)}.</b> ` : ''}${esc(def.descripcion)}`;
      if (armar) botones = `<button type="button" class="primario" data-a="conectar">Conectar la salida…</button><button type="button" data-a="abrir-bloque">Valores y entradas</button><button type="button" class="peligro" data-a="borrar">Borrar</button>`;
    } else if (sel.tipo === 'term') {
      const id = sel.id;
      const nombre = nombreDe(p, id);
      titulo = `${id}${nombre ? ` · ${nombre}` : ''}`;
      if (esEntrada(id)) {
        const usos = usosDelPrograma(p).get(id) || [];
        detalle = usos.length ? `Entrada. Va a ${esc(usos.map((u) => u.destino).join(', '))}.` : 'Entrada libre: todavía no se usa en el programa.';
        if (armar) botones = `<button type="button" class="primario" data-a="conectar">Conectar a…</button><button type="button" data-a="nombre">Ponerle nombre</button>`;
      } else {
        const r = refDe(id);
        const especial = propia(MARCAS_ESPECIALES, id) ? ` ${MARCAS_ESPECIALES[id]}` : '';
        detalle = `${esMarca(id) ? 'Marca (guarda un valor para usarlo en otra parte del programa).' : 'Salida.'} ${r ? `Le llega ${esc(conNombre(r.de))}${r.negada ? ', negada' : ''}.` : 'No tiene nada conectado.'}${esc(especial)}`;
        if (armar) botones = `<button type="button" class="primario" data-a="abrir-salida">Nombre y conexión</button><button type="button" data-a="conectar">Usarla como señal…</button>${r ? '<button type="button" class="peligro" data-a="borrar">Desconectar</button>' : ''}`;
      }
    } else {
      const r = refDe(sel.id, sel.k);
      const b = esIdDeBloque(sel.id) ? p.bloques.find((x) => x.id === sel.id) : null;
      const def = b ? bloqueDe(b.tipo) : null;
      const entrada = def && def.clase === 'especial' ? ` (entrada ${def.entradas[sel.k].id})` : '';
      titulo = `Conexión: ${conNombre(r.de)} → ${sel.id}${entrada}`;
      detalle = r.negada ? 'Está negada: el bloque recibe lo contrario de la señal.' : 'El bloque recibe la señal tal cual.';
      if (armar) botones = `<button type="button" data-a="negar">${r.negada ? 'Sacar la negación' : 'Negar'}</button><button type="button" class="peligro" data-a="borrar">Borrar la conexión</button>`;
    }
    f.innerHTML = `<div class="lg-ficha-cab"><b>${esc(titulo)}</b><button type="button" class="plano chico" data-a="soltar" aria-label="Dejar de elegir">✕</button></div>
      <p class="nota">${detalle}</p>
      ${botones ? `<div class="lg-ficha-bot">${botones}</div>` : ''}
      ${armar && sel.tipo === 'bloque' ? '<p class="nota lg-ayuda-mover">Para moverlo, arrastralo.</p>' : ''}`;
  }

  // ------------------------------- revisión -------------------------------
  function pintarRevision() {
    if (ui.claves.revision === ui.crudo) return;
    ui.claves.revision = ui.crudo;
    const lista = ui.problemas.filter((x) => x.codigo !== 'a-verificar');
    const errores = lista.filter((x) => x.nivel === 'error').length;
    const avisos = lista.length - errores;
    const resumen = !lista.length ? 'Sin errores ni avisos.'
      : [errores ? ctx.plural(errores, 'error', 'errores') : '', avisos ? ctx.plural(avisos, 'aviso', 'avisos') : ''].filter(Boolean).join(' y ');
    ui.el.revision.innerHTML = `<h3>Revisión del programa</h3>
      <p class="lg-rev-resumen ${errores ? 'pasado' : avisos ? 'justo' : 'ok'}"><span class="p ${errores ? 'pasado' : avisos ? 'justo' : 'ok'}"></span> ${esc(resumen)}${errores ? '. Con errores no conviene cargarlo en un equipo.' : ''}</p>
      ${lista.map((x) => `<button type="button" class="lg-prob ${x.nivel === 'error' ? 'pasado' : 'justo'}" data-a="ir" data-id="${esc(x.bloque || '')}"><span class="p ${x.nivel === 'error' ? 'pasado' : 'justo'}"></span><span><b>${x.nivel === 'error' ? 'Error' : 'Aviso'}${x.bloque ? ` en ${esc(x.bloque)}` : ''}</b><span>${esc(x.texto)}</span></span></button>`).join('')}`;
  }

  // -------------------------------------------------------------------------
  // Toques en la pantalla
  // -------------------------------------------------------------------------
  function alTocar(e) {
    const boton = e.target.closest('[data-a], [data-modo], [data-s], [data-v], [data-e]');
    if (boton && ui.raiz.contains(boton)) {
      const d = boton.dataset;
      if (d.modo) cambiarModo(d.modo);
      else if (d.s) accionSim(d.s);
      else if (d.v) { sim.vel = Number(d.v) || 1; ui.claves.estado = null; pintarEstado(); } else if (d.e) alternarEntrada(d.e);
      else accion(d.a, boton);
      return;
    }
    if (ui.el.marco && ui.el.marco.contains(e.target)) tocarDiagrama(e);
  }

  function accion(a, boton) {
    if (a === 'ejemplo') ponerPrograma(programaEnfriador(), 'Listo: es un programa de ejemplo, una propuesta a verificar.');
    else if (a === 'vacio') ponerPrograma(nuevoPrograma('Programa del tablero'), 'Programa vacío. Agregá bloques con “＋ Bloque”.');
    else if (a === 'abrir') { if (ctx.puedeEditar()) { ui.el.archivo.value = ''; ui.el.archivo.click(); } } else if (a === 'agregar') dlgAgregar();
    else if (a === 'menos') zoom(1 / 1.3);
    else if (a === 'mas-zoom') zoom(1.3);
    else if (a === 'ajustar') verTodo();
    else if (a === 'menu') dlgMenu();
    else if (a === 'verificar') dlgVerificar();
    else if (a === 'cancelar-conexion') { ui.conectando = null; refrescar(); } else if (a === 'a-marca') conectarAMarcaNueva();
    else if (a === 'soltar') { ui.sel = null; refrescar(); } else if (a === 'conectar') { if (ui.sel && ctx.puedeEditar()) { ui.conectando = ui.sel.id; refrescar(); } } else if (a === 'abrir-bloque') dlgBloque(ui.sel.id);
    else if (a === 'abrir-salida') dlgSalida(ui.sel.id);
    else if (a === 'nombre') dlgNombres(ui.sel.id);
    else if (a === 'borrar') borrarSeleccion();
    else if (a === 'negar') negarSeleccion();
    else if (a === 'ir') { if (boton.dataset.id) irA(boton.dataset.id); }
  }

  function cambiarModo(modo) {
    if (modo === ui.modo) return;
    ui.modo = modo;
    ui.conectando = null;
    cancelarArrastre();
    if (modo === 'simular') {
      ui.sel = null;
      refrescar();
      if (sim.motor) marcha(true);
    } else {
      marcha(false);
      refrescar();
    }
  }

  function objetivo(e) {
    const n = e.target.closest ? e.target.closest('[data-tipo]') : null;
    if (!n || !ui.el.svg.contains(n)) return null;
    return { tipo: n.dataset.tipo, id: n.dataset.id, k: n.dataset.k != null ? Number(n.dataset.k) : undefined, nodo: n };
  }

  function tocarDiagrama(e) {
    if (Date.now() < ui.sinClic) return;
    const o = objetivo(e);
    if (ui.modo === 'simular') {
      if (o && o.tipo === 'term' && esEntrada(o.id)) { alternarEntrada(o.id); return; }
      const elegido = o && (o.tipo === 'pin' || o.tipo === 'salida') ? { tipo: 'bloque', id: o.id } : o && o.tipo !== 'cable' ? { tipo: o.tipo, id: o.id } : null;
      ui.sel = elegido;
      refrescar();
      return;
    }
    if (ui.conectando) {
      if (!o) return;
      if (o.tipo === 'pin') conectarA(o.id, o.k);
      else if (o.tipo === 'bloque' || o.tipo === 'salida') { if (o.id !== ui.conectando) elegirEntrada(o.id); else ctx.aviso('Un bloque no se puede conectar a sí mismo. Tocá otro bloque o una salida.', 'justo'); } else if (o.tipo === 'term') {
        if (esEntrada(o.id)) ctx.aviso('Las entradas I solo dan señal: no reciben conexiones. Tocá un bloque o una salida.', 'justo');
        else if (o.id !== ui.conectando) conectarA(o.id, 0);
      } else if (o.tipo === 'cable') { if (esIdDeBloque(o.id)) elegirEntrada(o.id); else conectarA(o.id, 0); }
      return;
    }
    if (!o) { if (ui.sel) { ui.sel = null; refrescar(); } return; }
    if (o.tipo === 'salida') {
      ui.sel = { tipo: 'bloque', id: o.id };
      if (!ctx.bloqueado()) ui.conectando = o.id;
    } else if (o.tipo === 'pin') {
      ui.sel = refDe(o.id, o.k) ? { tipo: 'cable', id: o.id, k: o.k } : { tipo: 'bloque', id: o.id };
    } else if (o.tipo === 'cable') ui.sel = { tipo: 'cable', id: o.id, k: o.k };
    else ui.sel = { tipo: o.tipo, id: o.id };
    refrescar();
  }

  // ------------------------------- conectar -------------------------------
  function conectarA(dest, k) {
    const src = ui.conectando;
    if (!src) return;
    const previa = refDe(dest, k);
    const ok = editar((p) => { conectar(p, dest, k, src); });
    if (!ok) return;
    ui.conectando = null;
    ui.sel = { tipo: 'cable', id: dest, k: esIdDeBloque(dest) ? k : 0 };
    if (!existe(ui.sel)) ui.sel = null; // lo que viene de una Q o una M va con rótulo, pero la conexión existe igual
    refrescar();
    ctx.aviso(`${src} quedó conectada a ${dest}${previa ? ` (antes llegaba ${previa.de})` : ''}.`, 'ok');
  }

  /** Se tocó un bloque como destino: si alcanza con una entrada libre se conecta ahí; si no, se pregunta cuál. */
  function elegirEntrada(id) {
    const b = ui.p.bloques.find((x) => x.id === id);
    const def = b && bloqueDe(b.tipo);
    if (!def) return;
    if (!def.entradas.length) { ctx.aviso(`${def.nombre} no tiene entradas: trabaja solo con el reloj.`, 'justo'); return; }
    const libres = def.entradas.map((e, k) => k).filter((k) => !leerRef(b.entradas[k]));
    if (def.clase === 'basico' && libres.length) { conectarA(id, libres[0]); return; }
    if (def.entradas.length === 1 && libres.length) { conectarA(id, 0); return; }
    const src = ui.conectando;
    ctx.abrir(`¿A qué entrada de ${id}?`, `<p class="nota">${esc(def.nombre)}. Elegí dónde entra ${esc(conNombre(src))}.</p>
      <div class="lista-menu">${def.entradas.map((e, k) => {
    const r = leerRef(b.entradas[k]);
    return `<button type="button" data-k="${k}"><span><b>${esc(e.id)} · ${esc(e.nombre)}</b><small>${r ? `Ahora le llega ${esc(conNombre(r.de))}: se reemplaza.` : 'Libre.'}</small></span></button>`;
  }).join('')}</div>`, '<button value="cancel">Cancelar</button>', (d) => {
      ctx.$$('[data-k]', d).forEach((bt) => bt.addEventListener('click', () => { ctx.cerrar(); conectarA(id, Number(bt.dataset.k)); }));
    });
  }

  function conectarAMarcaNueva() {
    const p = ui.p;
    const usos = usosDelPrograma(p);
    const libre = MARCAS.find((m) => !propia(MARCAS_ESPECIALES, m) && !(propia(p.salidas, m) && leerRef(p.salidas[m])) && !usos.has(m));
    if (!libre) { ctx.aviso('No quedan marcas libres.', 'pasado'); return; }
    conectarA(libre, 0);
  }

  function borrarSeleccion() {
    const sel = ui.sel;
    if (!sel) return;
    if (sel.tipo === 'bloque') {
      const usos = (usosDelPrograma(ui.p).get(sel.id) || []).length;
      if (!ctx.puedeEditar()) return;
      if (usos && !window.confirm(`¿Borrar ${sel.id}? También se sacan las ${usos === 1 ? 'conexión que sale' : `${usos} conexiones que salen`} de él.`)) return;
      if (editar((p) => { quitarBloque(p, sel.id); })) { ui.sel = null; refrescar(); }
    } else if (sel.tipo === 'cable') {
      if (editar((p) => { conectar(p, sel.id, sel.k, null); })) { ui.sel = null; refrescar(); }
    } else if (!esEntrada(sel.id)) editar((p) => { conectar(p, sel.id, 0, null); });
  }

  function negarSeleccion() {
    const sel = ui.sel;
    if (!sel || sel.tipo !== 'cable') return;
    const r = refDe(sel.id, sel.k);
    if (!r) return;
    editar((p) => { conectar(p, sel.id, sel.k, r.negada ? r.de : negada(r.de)); });
  }

  // ------------------------------- mover bloques y correr la vista -------------------------------
  function alBajar(e) {
    if (e.button != null && e.button > 0) return;
    const o = objetivo(e);
    const mouse = e.pointerType === 'mouse';
    const m = ui.el.marco;
    const bloque = o && (o.tipo === 'bloque') ? o.id : null;
    const sePuedeMover = bloque && ui.modo === 'armar' && !ui.conectando && !ctx.bloqueado() && (mouse || (ui.sel && ui.sel.tipo === 'bloque' && ui.sel.id === bloque));
    if (sePuedeMover) {
      const g = ui.plano.bloques.get(bloque);
      ui.arrastre = { clase: 'bloque', id: bloque, puntero: e.pointerId, px: e.clientX, py: e.clientY, x0: Math.min(LEJOS, Math.max(X_MIN, g.b.x)), y0: Math.min(LEJOS, Math.max(Y_MIN, g.b.y)), x: null, y: null, movido: false };
    } else if (mouse && (!o || o.tipo === 'cable')) {
      ui.arrastre = { clase: 'vista', puntero: e.pointerId, px: e.clientX, py: e.clientY, sl: m.scrollLeft, st: m.scrollTop, movido: false };
    }
  }

  function alMover(e) {
    const a = ui.arrastre;
    if (!a || a.puntero !== e.pointerId) return;
    const dx = e.clientX - a.px;
    const dy = e.clientY - a.py;
    if (!a.movido && Math.hypot(dx, dy) < 5) return;
    const m = ui.el.marco;
    if (a.clase === 'vista') {
      if (!a.movido) { a.movido = true; try { m.setPointerCapture(e.pointerId); } catch (err) { /* nada */ } m.classList.add('lg-corriendo'); }
      m.scrollLeft = a.sl - dx;
      m.scrollTop = a.st - dy;
      return;
    }
    if (!a.movido) {
      // La captura se pide recién al empezar a mover: si se pidiera al apoyar, el toque simple dejaría de llegarle al bloque.
      a.movido = true;
      try { m.setPointerCapture(e.pointerId); } catch (err) { /* sin captura igual funciona mientras el puntero no salga del marco */ }
      m.classList.add('lg-moviendo');
    }
    const escala = ui.escala || 3.4;
    const x = Math.min(LEJOS, Math.max(X_MIN, Math.round((a.x0 + dx / escala) / GRILLA) * GRILLA));
    const y = Math.min(LEJOS, Math.max(Y_MIN, Math.round((a.y0 + dy / escala) / GRILLA) * GRILLA));
    if (x === a.x && y === a.y) return;
    a.x = x; a.y = y;
    const g = ui.plano.bloques.get(a.id);
    const n = g.def.entradas.length;
    g.x = x + DX; g.y = y;
    g.pins = g.def.entradas.map((en, k) => y + yPin(n, k, g.h));
    g.sx = g.x + BW; g.sy = y + g.h / 2;
    const nodo = q(`.lg-c-bloques [data-tipo="bloque"][data-id="${a.id}"]`);
    if (nodo) nodo.setAttribute('transform', `translate(${r1(g.x)} ${r1(g.y)})`);
    dibujarCables();
    ui.claves.estado = null;
    // si se lo lleva contra el borde, la vista acompaña
    const r = m.getBoundingClientRect();
    if (e.clientX > r.right - 28) m.scrollLeft += 14; else if (e.clientX < r.left + 28) m.scrollLeft -= 14;
    if (e.clientY > r.bottom - 28) m.scrollTop += 14; else if (e.clientY < r.top + 28) m.scrollTop -= 14;
  }

  function alSoltar(e) {
    const a = ui.arrastre;
    if (!a || a.puntero !== e.pointerId) return;
    ui.arrastre = null;
    const m = ui.el.marco;
    m.classList.remove('lg-moviendo', 'lg-corriendo');
    try { m.releasePointerCapture(e.pointerId); } catch (err) { /* nada */ }
    if (!a.movido) return;
    ui.sinClic = Date.now() + 350; // el toque que termina un arrastre no elige ni conecta nada
    if (a.clase !== 'bloque' || a.x == null) return;
    ui.sel = { tipo: 'bloque', id: a.id };
    ui.claves.dibujo = null;
    if (!editar((p) => { const b = p.bloques.find((x) => x.id === a.id); if (b) { b.x = a.x; b.y = a.y; } })) refrescar();
  }

  function alCancelar(e) {
    if (ui.arrastre && ui.arrastre.puntero === e.pointerId) cancelarArrastre();
  }

  function cancelarArrastre() {
    if (!ui.arrastre) return;
    const movido = ui.arrastre.movido && ui.arrastre.clase === 'bloque';
    ui.arrastre = null;
    if (ui.el.marco) ui.el.marco.classList.remove('lg-moviendo', 'lg-corriendo');
    if (movido) { ui.claves.dibujo = null; refrescar(); }
  }

  // -------------------------------------------------------------------------
  // Diálogos
  // -------------------------------------------------------------------------
  function dlgAgregar() {
    if (!ctx.puedeEditar()) return;
    const grupo = (clase, titulo) => `<h3>${titulo}</h3><div class="lista-menu">${BLOQUES.filter((b) => b.clase === clase).map((b) => `<button type="button" class="lg-tipo" data-tipo-bloque="${esc(b.id)}"><span class="lg-simbolo">${esc(b.simbolo)}</span><span><b>${esc(b.nombre)}</b><small>${esc(b.descripcion)}</small></span></button>`).join('')}</div>`;
    ctx.abrir('Agregar un bloque', `<p class="nota">Tocá el bloque que querés. Aparece en el diagrama y después lo conectás.</p>${grupo('basico', 'Funciones básicas')}${grupo('especial', 'Tiempos, memorias y contadores')}`, '<button value="cancel">Cancelar</button>', (d) => {
      ctx.$$('[data-tipo-bloque]', d).forEach((bt) => bt.addEventListener('click', () => {
        ctx.cerrar();
        agregar(bt.dataset.tipoBloque);
      }));
    });
  }

  function agregar(tipo) {
    const m = ui.el.marco;
    const e = ui.escala || 3.4;
    // en el medio de lo que se está viendo, sin caer encima de otro bloque
    let x = Math.max(X_MIN, Math.round(((m.scrollLeft + m.clientWidth / 2) / e - DX - BW / 2) / GRILLA) * GRILLA);
    let y = Math.max(Y_MIN + 2, Math.round(((m.scrollTop + m.clientHeight / 2) / e - 9) / GRILLA) * GRILLA);
    const tapa = () => ui.p.bloques.some((b) => Math.abs(Math.max(X_MIN, b.x) - x) < BW + 8 && Math.abs(Math.max(Y_MIN, b.y) - y) < 26);
    for (let i = 0; i < 60 && tapa(); i += 1) y += 30;
    let nuevo = null;
    if (!editar((p) => { nuevo = agregarBloque(p, tipo, { x, y }); })) return;
    irA(nuevo.id);
    const def = bloqueDe(tipo);
    ctx.aviso(`Se agregó ${nuevo.id} (${def.nombre}). ${def.parametros.length ? 'Cargale los valores en “Valores y entradas”.' : 'Ahora conectalo.'}`, 'ok');
  }

  /** Opciones de dónde puede venir una señal, para una lista desplegable. */
  function opcionesDeOrigen(actual, propio) {
    const p = ui.p;
    const usos = usosDelPrograma(p);
    const marcas = MARCAS.filter((m, i) => i < 4 || m === actual || usos.has(m) || (propia(p.salidas, m) && leerRef(p.salidas[m])));
    const op = (v, texto) => `<option value="${esc(v)}"${v === actual ? ' selected' : ''}>${esc(texto)}</option>`;
    const grupo = (titulo, cuerpo) => (cuerpo ? `<optgroup label="${esc(titulo)}">${cuerpo}</optgroup>` : '');
    const nombreBloque = (b) => { const def = bloqueDe(b.tipo); return `${b.id} · ${def ? def.nombre : ''}${b.nota ? ` (${corta(b.nota, 30)})` : ''}`; };
    return `<option value=""${actual ? '' : ' selected'}>Sin conectar</option>`
      + grupo('Entradas', ENTRADAS.map((id) => op(id, conNombre(id))).join(''))
      + grupo('Bloques', p.bloques.filter((b) => b.id !== propio).slice().sort((a, b) => (a.id < b.id ? -1 : 1)).map((b) => op(b.id, nombreBloque(b))).join(''))
      + grupo('Salidas (valor del ciclo anterior)', SALIDAS.filter((id) => id !== propio).map((id) => op(id, conNombre(id))).join(''))
      + grupo('Marcas', marcas.filter((id) => id !== propio).map((id) => op(id, conNombre(id))).join(''))
      + grupo('Valores fijos', op('hi', 'hi · siempre prendida') + op('lo', 'lo · siempre apagada'));
  }

  function campoParametro(d, valor) {
    const id = `lgP_${d.id}`;
    const ayuda = d.ayuda ? `<p class="nota lg-ayuda">${esc(d.ayuda.replace(', en minutos desde la medianoche', '').replace(' (0 = domingo, 1 = lunes... 6 = sábado)', ''))}</p>` : '';
    if (d.tipo === 'tiempo') {
      const t = tiempoConUnidad(valor);
      return `<div class="campo"><label for="${id}">${esc(d.id)} · ${esc(d.nombre)}</label><div class="lg-tiempo"><input id="${id}" type="text" inputmode="decimal" autocomplete="off" value="${esc(String(t.valor).replace('.', ','))}">
        <select id="${id}_u" aria-label="Unidad de ${esc(d.nombre)}"><option value="s"${t.unidad === 's' ? ' selected' : ''}>segundos</option><option value="min"${t.unidad === 'min' ? ' selected' : ''}>minutos</option><option value="h"${t.unidad === 'h' ? ' selected' : ''}>horas</option></select></div>${ayuda}</div>`;
    }
    if (d.tipo === 'entero') return `<div class="campo"><label for="${id}">${esc(d.id)} · ${esc(d.nombre)}</label><input id="${id}" type="number" inputmode="numeric" min="${d.min}" max="${d.max}" step="1" value="${valor}">${ayuda}</div>`;
    if (d.tipo === 'opcion') return `<div class="campo"><label for="${id}">${esc(d.nombre)}</label><select id="${id}">${d.opciones.map((o) => `<option value="${esc(o.id)}"${o.id === valor ? ' selected' : ''}>${esc(o.nombre)}</option>`).join('')}</select>${ayuda}</div>`;
    if (d.tipo === 'hora') return `<div class="campo"><label for="${id}">${esc(d.nombre)}</label><input id="${id}" class="lg-hora" type="time" value="${valor == null ? '' : textoHora(valor)}">${ayuda}</div>`;
    if (d.tipo === 'dias') {
      const orden = [1, 2, 3, 4, 5, 6, 0];
      return `<div class="campo"><label>${esc(d.nombre)}</label><div class="lg-dias">${orden.map((n) => `<label class="lg-dia"><input type="checkbox" data-dia="${n}"${valor.indexOf(n) >= 0 ? ' checked' : ''}><span>${esc(DIAS[n].slice(0, 2))}</span></label>`).join('')}</div>${ayuda}</div>`;
    }
    return '';
  }

  /** Lee los campos de parámetros de un diálogo. Devuelve { valores } o { error }. */
  function leerParametros(def, d) {
    const valores = {};
    for (let i = 0; i < def.parametros.length; i += 1) {
      const x = def.parametros[i];
      const campo = ctx.$(`#lgP_${x.id}`, d);
      let v;
      if (x.tipo === 'tiempo') {
        v = segundosDe(campo.value, ctx.$(`#lgP_${x.id}_u`, d).value);
        if (v == null) return { error: `${x.nombre}: escribí un número.` };
        if (v < x.min || v > x.max) return { error: `${x.nombre}: el LOGO! admite tiempos entre 0 y 99 horas 59 minutos.` };
      } else if (x.tipo === 'entero') {
        v = campo.value.trim() === '' ? NaN : Number(campo.value);
        if (!Number.isInteger(v) || v < x.min || v > x.max) return { error: `${x.nombre}: tiene que ser un número entero entre ${x.min} y ${x.max}.` };
      } else if (x.tipo === 'opcion') v = campo.value;
      else if (x.tipo === 'hora') v = campo.value ? campo.value.slice(0, 5) : null;
      else if (x.tipo === 'dias') v = ctx.$$('[data-dia]', d).filter((c) => c.checked).map((c) => Number(c.dataset.dia)).sort();
      const leido = leerParametro(x, v);
      if (!leido.ok) return { error: `${x.nombre}: ese valor no vale.` };
      valores[x.id] = leido.valor;
    }
    return { valores };
  }

  function dlgBloque(id) {
    const b = ui.p.bloques.find((x) => x.id === id);
    const def = b && bloqueDe(b.tipo);
    if (!def) return;
    const v = parametrosDe(def.id, b.parametros);
    const fijo = ctx.bloqueado();
    const entradas = def.entradas.map((e, k) => {
      const r = leerRef(b.entradas[k]);
      return `<div class="lg-entrada"><label for="lgE_${k}">${esc(def.clase === 'especial' ? `${e.id} · ${e.nombre}` : e.nombre)}${e.obligatoria ? ' (hace falta)' : ''}</label>
        <div class="lg-entrada-fila"><select id="lgE_${k}">${opcionesDeOrigen(r ? r.de : '', id)}</select>
        <label class="opcion lg-negar"><input type="checkbox" id="lgN_${k}"${r && r.negada ? ' checked' : ''}> Negada</label></div></div>`;
    }).join('');
    ctx.abrir(`${id} · ${def.nombre}`, `<p class="nota">${esc(def.descripcion)}</p>
      ${def.parametros.length ? `<h3>Valores</h3>${def.parametros.map((d) => campoParametro(d, v[d.id])).join('')}` : ''}
      ${def.entradas.length ? `<h3>Entradas</h3><p class="nota">De dónde viene cada señal. “Negada” da vuelta la señal antes de entrar al bloque.</p>${entradas}` : ''}
      <h3>Nota</h3><div class="campo"><label for="lgNota">Para qué está este bloque (se ve en el diagrama y en la hoja impresa)</label><input id="lgNota" type="text" maxlength="120" autocomplete="off" value="${esc(b.nota || '')}"></div>
      ${def.diferencias ? `<p class="nota"><b>Distinto del equipo real:</b> ${esc(def.diferencias)}</p>` : ''}
      <p class="lg-error-dlg" hidden></p>`,
    fijo ? '<button value="cancel">Cerrar</button>' : '<button value="cancel">Cancelar</button><button type="button" id="lgGuardar" class="primario">Guardar</button>', (d) => {
      if (fijo) { ctx.$$('.cuerpo input, .cuerpo select', d).forEach((c) => { c.disabled = true; }); return; }
      ctx.$('#lgGuardar', d).addEventListener('click', () => {
        const error = ctx.$('.lg-error-dlg', d);
        const leido = leerParametros(def, d);
        if (leido.error) { error.textContent = leido.error; error.hidden = false; error.scrollIntoView({ block: 'nearest' }); return; }
        const refs = def.entradas.map((e, k) => { const de = ctx.$(`#lgE_${k}`, d).value; return !de ? null : ctx.$(`#lgN_${k}`, d).checked ? negada(de) : de; });
        const nota = ctx.$('#lgNota', d).value;
        const ok = editar((p) => {
          const x = p.bloques.find((y) => y.id === id);
          if (!x) throw new Error(`${id} ya no está en el programa.`);
          refs.forEach((ref, k) => conectar(p, id, k, ref));
          x.parametros = parametrosDe(def.id, leido.valores);
          x.nota = nota.replace(/\s+/g, ' ').trim().slice(0, 120);
        });
        if (ok) ctx.cerrar();
      });
    });
  }

  function dlgSalida(id) {
    const r = refDe(id);
    const fijo = ctx.bloqueado();
    const especial = propia(MARCAS_ESPECIALES, id) ? `<p class="nota">${esc(MARCAS_ESPECIALES[id])}</p>` : '';
    ctx.abrir(`${esMarca(id) ? 'Marca' : 'Salida'} ${id}`, `${especial}
      <div class="campo"><label for="lgNom">Nombre (qué maneja)</label><input id="lgNom" type="text" maxlength="40" autocomplete="off" value="${esc(nombreDe(ui.p, id))}"></div>
      <div class="lg-entrada"><label for="lgE_0">Qué la prende</label><div class="lg-entrada-fila"><select id="lgE_0">${opcionesDeOrigen(r ? r.de : '', id)}</select>
      <label class="opcion lg-negar"><input type="checkbox" id="lgN_0"${r && r.negada ? ' checked' : ''}> Negada</label></div></div>
      <p class="nota">Una salida negada no existe en el LOGO!: al cargarlo en LOGO!Soft Comfort hay que poner un bloque NOT antes. El listado impreso lo avisa.</p>`,
    fijo ? '<button value="cancel">Cerrar</button>' : '<button value="cancel">Cancelar</button><button type="button" id="lgGuardar" class="primario">Guardar</button>', (d) => {
      if (fijo) { ctx.$$('.cuerpo input, .cuerpo select', d).forEach((c) => { c.disabled = true; }); return; }
      ctx.$('#lgGuardar', d).addEventListener('click', () => {
        const de = ctx.$('#lgE_0', d).value;
        const ref = !de ? null : ctx.$('#lgN_0', d).checked ? negada(de) : de;
        const nombre = ctx.$('#lgNom', d).value.replace(/\s+/g, ' ').trim().slice(0, 40);
        if (editar((p) => { conectar(p, id, 0, ref); if (nombre) p.nombres[id] = nombre; else delete p.nombres[id]; })) ctx.cerrar();
      });
    });
  }

  function dlgNombres(foco) {
    const p = ui.p;
    const fijo = ctx.bloqueado();
    const fila = (id) => `<div class="lg-nombre"><label for="lgNm_${id}">${id}</label><input id="lgNm_${id}" data-nombre="${id}" type="text" maxlength="40" autocomplete="off" value="${esc(nombreDe(p, id))}" placeholder="${esEntrada(id) ? 'qué hay conectado' : 'qué maneja'}"></div>`;
    const marcas = ui.plano ? [...ui.plano.salidas.keys()].filter(esMarca) : [];
    ctx.abrir('Nombres del programa', `<div class="campo"><label for="lgProg">Nombre del programa</label><input id="lgProg" type="text" maxlength="80" autocomplete="off" value="${esc(p.nombre)}"></div>
      <h3>Entradas</h3>${ENTRADAS.map(fila).join('')}
      <h3>Salidas</h3>${SALIDAS.map(fila).join('')}
      ${marcas.length ? `<h3>Marcas</h3>${marcas.map(fila).join('')}` : ''}`,
    fijo ? '<button value="cancel">Cerrar</button>' : '<button value="cancel">Cancelar</button><button type="button" id="lgGuardar" class="primario">Guardar</button>', (d) => {
      if (fijo) { ctx.$$('.cuerpo input', d).forEach((c) => { c.disabled = true; }); return; }
      const campo = foco ? ctx.$(`#lgNm_${foco}`, d) : null;
      if (campo) { campo.scrollIntoView({ block: 'center' }); if (!angosta()) campo.focus(); }
      ctx.$('#lgGuardar', d).addEventListener('click', () => {
        const nombres = {};
        ctx.$$('[data-nombre]', d).forEach((c) => { const n = c.value.replace(/\s+/g, ' ').trim().slice(0, 40); if (n) nombres[c.dataset.nombre] = n; });
        const nombre = ctx.$('#lgProg', d).value.replace(/\s+/g, ' ').trim().slice(0, 80);
        if (editar((x) => {
          // se conservan los nombres de marcas que no están en este diálogo
          Object.keys(x.nombres).forEach((k) => { if (!ctx.$(`#lgNm_${k}`, d)) nombres[k] = x.nombres[k]; });
          x.nombres = nombres;
          if (nombre) x.nombre = nombre;
        })) ctx.cerrar();
      });
    });
  }

  function dlgVerificar() {
    const p = ui.p;
    const fijo = ctx.bloqueado();
    ctx.abrir('Propuesta a verificar', `<div class="avisos"><div class="amarillo">${esc(AVISO_A_VERIFICAR)}</div></div>
      ${p.supuestos.length ? `<h3>Qué hay que confirmar</h3><ul class="lg-lista">${p.supuestos.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>` : ''}
      <p class="nota">Mientras esté marcado así, el aviso sale en pantalla y en la hoja impresa.</p>`,
    `<button value="cancel">Cerrar</button>${fijo ? '' : '<button type="button" id="lgReal" data-sin-enter>Ya lo revisé: es el programa real</button>'}`, (d) => {
      const b = ctx.$('#lgReal', d);
      if (b) b.addEventListener('click', () => {
        if (!window.confirm('¿Seguro? Se saca el aviso de “propuesta a verificar” de la pantalla y de la hoja impresa. Hacelo solo si el programa ya está revisado contra el tablero real.')) return;
        if (editar((x) => { x.ejemplo = false; x.aVerificar = false; x.supuestos = []; x.nombre = x.nombre.replace(/\s*\(ejemplo\)\s*$/, '') || x.nombre; })) ctx.cerrar();
      });
    });
  }

  function dlgDiferencias() {
    ctx.abrir('Simulación y equipo real', `<p>La simulación sirve para probar la lógica. No reemplaza la prueba con el LOGO! de verdad.</p><ul class="lg-lista">${DIFERENCIAS.map((s) => `<li>${esc(s)}</li>`).join('')}</ul><p class="nota">${esc(AVISO_GRABAR)}</p>`, '<button value="ok" class="primario">Entendido</button>');
  }

  function dlgMenu() {
    const item = (a, titulo, detalle, clase = '') => `<button type="button" data-m="${a}" class="${clase}"><span><b>${esc(titulo)}</b><small>${esc(detalle)}</small></span></button>`;
    ctx.abrir('Programa del LOGO!', `<div class="lista-menu">
      ${item('imprimir', 'Imprimir el programa', 'Diagrama, entradas, salidas, bloques con sus valores y los pasos para cargarlo en LOGO!Soft Comfort.')}
      ${item('guardar', 'Guardar el programa en un archivo', 'Para pasarlo a otro tablero o tener una copia.')}
      ${item('abrir', 'Abrir un programa', 'Reemplaza al programa de este tablero por uno guardado en un archivo.')}
      ${item('nombres', 'Nombres de entradas y salidas', 'Qué hay conectado en cada I y qué maneja cada Q.')}
      ${item('acomodar', 'Acomodar el diagrama', 'Ordena los bloques en columnas, cada uno a la derecha de los que lo alimentan.')}
      ${item('renumerar', 'Numerar los bloques de corrido', 'B001, B002… sin saltos, como los numera LOGO!Soft Comfort.')}
      ${item('diferencias', 'En qué se diferencia del equipo real', 'Lo que la simulación no hace igual que un LOGO! de verdad.')}
      ${item('ejemplo', 'Cambiar por el programa de ejemplo', 'Reemplaza todo por el ejemplo del enfriador (propuesta a verificar).')}
      ${item('quitar', 'Borrar el programa', 'Deja el tablero sin programa.', 'peligro')}
    </div><p class="nota">${esc(AVISO_GRABAR)}</p>`, '<button value="cancel">Cerrar</button>', (d) => {
      ctx.$$('[data-m]', d).forEach((bt) => bt.addEventListener('click', () => {
        const a = bt.dataset.m;
        ctx.cerrar();
        if (a === 'imprimir') imprimir();
        else if (a === 'guardar') guardarArchivo();
        else if (a === 'abrir') accion('abrir');
        else if (a === 'nombres') dlgNombres();
        else if (a === 'diferencias') dlgDiferencias();
        else if (a === 'acomodar') { if (editar((p) => { acomodarDiagrama(p); })) { ui.sel = null; refrescar(); ui.el.marco.scrollLeft = 0; ui.el.marco.scrollTop = 0; } } else if (a === 'renumerar') {
          let n = 0;
          if (!ctx.puedeEditar()) return;
          ui.sel = null;
          editar((p) => { n = renumerarBloques(p); });
          ctx.aviso(n ? `${ctx.plural(n, 'bloque cambió', 'bloques cambiaron')} de número.` : 'Los bloques ya estaban numerados de corrido.', 'ok');
        } else if (a === 'ejemplo') {
          if (ctx.puedeEditar() && window.confirm('¿Reemplazar el programa de este tablero por el de ejemplo? Se puede volver atrás con Deshacer.')) ponerPrograma(programaEnfriador(), 'Se cargó el programa de ejemplo: es una propuesta a verificar.');
        } else if (a === 'quitar') {
          if (!ctx.puedeEditar() || !window.confirm('¿Borrar el programa de este tablero? Se puede volver atrás con Deshacer.')) return;
          marcha(false);
          S.cambiar((t) => { delete t.logo; });
          ui.sel = null; ui.modo = 'armar';
          refrescar();
        }
      }));
    });
  }

  // -------------------------------------------------------------------------
  // Archivo e impresión
  // -------------------------------------------------------------------------
  function guardarArchivo() {
    const t = S.tablero();
    const nombre = `${ctx.nombreArchivo({ nombre: `${t.nombre} programa logo` })}.json`;
    ctx.descargar(nombre, JSON.stringify(ui.p, null, 2), 'application/json');
    ctx.aviso(`Se guardó ${nombre}. Es para esta app: no se abre en LOGO!Soft Comfort.`, 'ok');
  }

  function alElegirArchivo() {
    const archivo = ui.el.archivo.files && ui.el.archivo.files[0];
    if (!archivo) return;
    if (archivo.size > 2000000) { ctx.aviso('El archivo es demasiado grande para ser un programa.', 'pasado'); return; }
    const lector = new FileReader();
    lector.onerror = () => ctx.aviso('No se pudo leer el archivo.', 'pasado');
    lector.onload = () => {
      let p;
      try {
        const dato = JSON.parse(String(lector.result));
        p = sanearPrograma(dato && typeof dato === 'object' && !Array.isArray(dato.bloques) && dato.logo ? dato.logo : dato);
      } catch (e) {
        ctx.aviso(e instanceof SyntaxError ? 'El archivo no es un programa de LOGO! de esta app.' : (e.message || 'El archivo no se pudo abrir.'), 'pasado');
        return;
      }
      if (ui.p && ui.p.bloques.length && !window.confirm(`¿Reemplazar el programa de este tablero por “${p.nombre}”? Se puede volver atrás con Deshacer.`)) return;
      const errores = validarPrograma(p).filter((x) => x.nivel === 'error').length;
      ponerPrograma(p, errores ? `Se abrió “${p.nombre}”. Tiene ${ctx.plural(errores, 'error', 'errores')}: miralos en la revisión.` : `Se abrió “${p.nombre}”.`);
    };
    lector.readAsText(archivo);
  }

  function htmlImpreso() {
    const p = ui.p;
    const l = listadoDelPrograma(p);
    const o = (s) => esc(s || '—');
    return `${ctx.encabezado(S.tablero(), `Programa del LOGO! · ${l.nombre}`)}
      <div class="lg-imp">
      ${l.aVerificar ? '<p class="lg-imp-sello">PROPUESTA A VERIFICAR</p>' : ''}
      ${l.avisos.map((a) => `<p class="lg-imp-aviso">${esc(a)}</p>`).join('')}
      <p>Equipo: <b>${esc(l.equipo)}</b> · ${l.cantidadDeBloques} de ${l.maximoDeBloques} bloques</p>
      <div class="lg-imp-dos"><div><h3>Entradas</h3><table class="bom"><thead><tr><th>Entrada</th><th>Nombre</th><th>Se usa en</th></tr></thead><tbody>
        ${l.entradas.map((e) => `<tr><td><b>${e.id}</b></td><td>${o(e.nombre)}</td><td>${e.usada ? esc(e.usadaEn.join(', ')) : 'libre'}</td></tr>`).join('')}</tbody></table></div>
      <div><h3>Salidas${l.marcas.length ? ' y marcas' : ''}</h3><table class="bom"><thead><tr><th>Salida</th><th>Nombre</th><th>Le llega</th><th>Se usa en</th></tr></thead><tbody>
        ${[...l.salidas, ...l.marcas].map((s) => `<tr><td><b>${s.id}</b></td><td>${o(s.nombre)}</td><td>${esc(s.vieneDe)}</td><td>${s.usadaEn.length ? esc(s.usadaEn.join(', ')) : '—'}</td></tr>`).join('')}</tbody></table></div></div>
      <div class="lg-imp-diagrama"><h3>Diagrama</h3>${svgParaImprimir(esc, p)}</div>
      <h3>Bloques</h3><table class="bom"><thead><tr><th>N.º</th><th>Bloque</th><th>Entradas</th><th>Valores</th><th>En el equipo</th><th>Salida hacia</th></tr></thead><tbody>
        ${l.bloques.map((b) => `<tr><td><b>${b.id}</b></td><td>${esc(b.nombre)}${b.nota ? `<br><span class="nota">${esc(b.nota)}</span>` : ''}</td><td>${b.entradas.length ? b.entradas.map(esc).join('<br>') : '—'}</td><td>${o(b.parametros)}</td><td>${b.comoCargar.length ? b.comoCargar.map(esc).join('<br>') : '—'}</td><td>${b.salidaHacia.length ? esc(b.salidaHacia.join(', ')) : 'nada'}</td></tr>`).join('')}</tbody></table>
      <h3>Cómo cargarlo en LOGO!Soft Comfort</h3><ol class="lg-imp-pasos">${l.pasos.map((x) => `<li>${esc(x)}</li>`).join('')}</ol>
      ${l.supuestos.length ? `<h3>A verificar antes de usarlo</h3><ul class="lg-imp-pasos">${l.supuestos.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
      <h3>En qué se diferencia la simulación de un LOGO! de verdad</h3><ul class="lg-imp-pasos">${DIFERENCIAS.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
      </div>`;
  }

  function imprimir() {
    if (!ui.p) return;
    ctx.imprimir(htmlImpreso(), 'apaisada');
  }

  // -------------------------------------------------------------------------
  // Simulación (no modifica el tablero)
  // -------------------------------------------------------------------------
  function asegurarMotor() {
    const firma = firmaLogica(ui.p);
    if (sim.firma === firma) return;
    sim.firma = firma;
    sim.pasoMax = pasoMaximo(ui.p);
    try {
      sim.motor = crearMotor(ui.p);
      sim.error = null;
      sim.est = ENTRADAS.some((id) => sim.entradas[id]) ? sim.motor.paso(0, sim.entradas) : sim.motor.estado();
    } catch (e) {
      sim.motor = null;
      sim.est = null;
      sim.error = (e && e.message) || 'No se puede simular el programa.';
      marcha(false);
    }
    ui.claves.estado = null;
  }

  function pararReloj() {
    if (sim.reloj) { clearInterval(sim.reloj); sim.reloj = null; }
  }

  function marcha(prender) {
    const va = !!prender && !!sim.motor && ui.modo === 'simular';
    sim.corriendo = va;
    if (va && !sim.reloj) {
      sim.ultimo = performance.now();
      sim.reloj = setInterval(latido, 100);
    } else if (!va) pararReloj();
    ui.claves.estado = null;
    if (ui.raiz && ui.p && ui.modo === 'simular') pintarEstado();
  }

  function latido() {
    if (!sim.motor || !sim.corriendo || !ui.raiz || !ui.raiz.isConnected) { pararReloj(); sim.corriendo = false; return; }
    const ahora = performance.now();
    const real = Math.min(400, Math.max(0, ahora - sim.ultimo));
    sim.ultimo = ahora;
    const pasos = partirEnPasos(real * sim.vel, sim.pasoMax);
    let reloj = sim.pendienteReloj;
    sim.pendienteReloj = null;
    for (let i = 0; i < pasos.length; i += 1) {
      sim.est = reloj ? sim.motor.paso(pasos[i], null, reloj) : sim.motor.paso(pasos[i]);
      reloj = null;
    }
    pintarEstado();
  }

  function alternarEntrada(id) {
    if (!esEntrada(id) || ui.modo !== 'simular') return;
    sim.entradas[id] = !sim.entradas[id];
    if (sim.motor) sim.est = sim.motor.paso(0, { [id]: sim.entradas[id] });
    pintarEstado();
  }

  function accionSim(a) {
    if (a === 'marcha') marcha(!sim.corriendo);
    else if (a === 'reiniciar') {
      ENTRADAS.forEach((id) => { sim.entradas[id] = false; });
      if (sim.motor) sim.est = sim.motor.reiniciar();
      sim.ultimo = performance.now();
      ui.claves.estado = null;
      pintarEstado();
      ctx.aviso('Simulación en cero: entradas apagadas, tiempos y contadores como recién prendido.', '');
    } else if (a === 'paso') {
      if (sim.motor) { sim.est = sim.motor.paso(sim.pasoMax >= 1000 ? 1000 : sim.pasoMax); pintarEstado(); }
    } else if (a === 'reloj') dlgReloj();
    else if (a === 'diferencias') dlgDiferencias();
  }

  function dlgReloj() {
    if (!sim.est) return;
    const r = sim.est.reloj;
    ctx.abrir('Reloj de la simulación', `<p class="nota">El temporizador semanal mira este reloj, no el de tu dispositivo. Ponelo un rato antes de la hora que querés probar.</p>
      <div class="fila"><div><label for="lgDia">Día</label><select id="lgDia">${[1, 2, 3, 4, 5, 6, 0].map((n) => `<option value="${n}"${n === r.dia ? ' selected' : ''}>${esc(DIAS[n])}</option>`).join('')}</select></div>
      <div><label for="lgHora">Hora</label><input id="lgHora" class="lg-hora" type="time" value="${textoHora(r.minutos)}"></div></div>`,
    '<button value="cancel">Cancelar</button><button type="button" id="lgGuardar" class="primario">Poner el reloj</button>', (d) => {
      ctx.$('#lgGuardar', d).addEventListener('click', () => {
        const m = /^(\d\d):(\d\d)/.exec(ctx.$('#lgHora', d).value || '');
        if (!m) { ctx.aviso('Escribí la hora.', 'justo'); return; }
        const reloj = { dia: Number(ctx.$('#lgDia', d).value), minutos: Number(m[1]) * 60 + Number(m[2]) };
        if (sim.motor) { sim.est = sim.motor.paso(0, null, reloj); sim.pendienteReloj = null; }
        ctx.cerrar();
        pintarEstado();
      });
    });
  }

  /** El tablero de interruptores y luces. Se rearma solo si cambian los nombres o el programa. */
  function pintarPanelSim() {
    const el = ui.el.sim;
    const activo = ui.modo === 'simular';
    el.hidden = !activo;
    if (!activo) return;
    const p = ui.p;
    const usos = usosDelPrograma(p);
    const marcas = sim.est ? Object.keys(sim.est.marcas) : [];
    const conReloj = p.bloques.some((b) => b.tipo === 'temporizador-semanal');
    const clave = `${JSON.stringify(p.nombres)}|${sim.firma}|${sim.error || ''}`;
    if (ui.claves.panel === clave) return;
    ui.claves.panel = clave;
    ui.claves.estado = null;
    if (sim.error) {
      el.innerHTML = `<div class="avisos"><div><b>Así no se puede simular.</b> ${esc(sim.error)} Arreglalo en “Armar” y volvé.</div></div>`;
      return;
    }
    el.innerHTML = `<div class="lg-sim-ctl">
        <button type="button" class="primario lg-b-marcha" data-s="marcha">Pausa</button>
        <button type="button" data-s="paso" class="lg-b-paso" title="Avanza un paso con la simulación en pausa">Un paso</button>
        <button type="button" data-s="reiniciar">Reiniciar</button>
        <div class="lg-vel" role="group" aria-label="Velocidad">${[1, 10, 60].map((v) => `<button type="button" data-v="${v}" aria-pressed="false">x${v}</button>`).join('')}</div>
        <span class="lg-tiempo-sim" aria-live="off"><b data-t="tiempo">0:00:00</b><small data-t="detalle"></small></span>
        ${conReloj ? '<button type="button" class="chico" data-s="reloj" data-t="reloj">Reloj</button>' : ''}
      </div>
      <h3>Entradas <small>tocá para prender y apagar</small></h3>
      <div class="lg-llaves" role="group" aria-label="Entradas: tocá para prender y apagar">${ENTRADAS.map((id) => `<button type="button" class="lg-llave${usos.has(id) ? '' : ' libre'}" data-e="${id}" aria-pressed="false" title="${esc(nombreDe(p, id) || id)}"><i></i><b>${id}</b><span>${esc(nombreDe(p, id) || (usos.has(id) ? 'sin nombre' : 'libre'))}</span></button>`).join('')}</div>
      <h3>Salidas</h3>
      <div class="lg-luces">${[...SALIDAS, ...marcas].map((id) => `<div class="lg-lampara${esMarca(id) ? ' marca' : ''}" data-q="${id}" title="${esc(nombreDe(p, id) || id)}"><i></i><b>${id}</b><span>${esc(nombreDe(p, id) || (esMarca(id) ? 'marca' : 'sin nombre'))}</span></div>`).join('')}</div>
      <p class="nota lg-sim-pie">Es una simulación para probar la lógica: no cambia nada del tablero ni graba nada en el equipo. <button type="button" class="plano chico lg-enlace" data-s="diferencias">En qué se diferencia del LOGO! de verdad</button></p>`;
  }

  /** Marca lo prendido en el panel y en el diagrama. Barato: solo cambia clases y textos. */
  function pintarEstado() {
    if (ui.modo !== 'simular' || !ui.raiz) return;
    const est = sim.est;
    const panel = ui.el.sim;
    if (!est) return;
    if (ui.claves.estado == null) {
      // se vuelve a buscar cada cosa después de un redibujo
      ui.claves.estado = 1;
      ui.nodos = {
        marchaB: q('.lg-b-marcha', panel), pasoB: q('.lg-b-paso', panel), vel: qq('[data-v]', panel),
        tiempo: q('[data-t="tiempo"]', panel), detalle: q('[data-t="detalle"]', panel), reloj: q('[data-t="reloj"]', panel),
        llaves: qq('[data-e]', panel), luces: qq('[data-q]', panel),
        bloques: qq('.lg-c-bloques [data-tipo="bloque"]').map((n) => ({ n, id: n.dataset.id, vivo: n.querySelector('.lg-vivo'), rot: Array.from(n.querySelectorAll('.lg-rot')) })),
        term: qq('.lg-c-term [data-tipo="term"]').map((n) => ({ n, id: n.dataset.id, rot: Array.from(n.querySelectorAll('.lg-rot')) })),
        cables: qq('.lg-c-cables .lg-cable').map((n) => ({ n, src: n.dataset.src })),
      };
      const nd = ui.nodos;
      if (nd.marchaB) { nd.marchaB.textContent = sim.corriendo ? 'Pausa' : 'Marcha'; nd.marchaB.setAttribute('aria-pressed', String(sim.corriendo)); }
      if (nd.pasoB) nd.pasoB.hidden = sim.corriendo;
      nd.vel.forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.v) === sim.vel)));
    }
    const nd = ui.nodos;
    const vale = (src) => {
      if (src === 'hi') return true;
      if (src === 'lo') return false;
      if (propia(est.entradas, src)) return est.entradas[src];
      if (propia(est.salidas, src)) return est.salidas[src];
      if (propia(est.marcas, src)) return est.marcas[src];
      return propia(est.bloques, src) ? est.bloques[src].salida : false;
    };
    const poner = (n, clase, si) => { if (n.classList.contains(clase) !== si) n.classList.toggle(clase, si); };
    const texto = (n, t) => { if (n && n.textContent !== t) n.textContent = t; };
    texto(nd.tiempo, textoReloj(est.tiempo));
    texto(nd.detalle, sim.corriendo ? (sim.vel > 1 ? `${sim.vel} veces más rápido` : 'tiempo real') : 'en pausa');
    if (nd.reloj) texto(nd.reloj, `${DIAS[est.reloj.dia]} ${textoHora(Math.floor(est.reloj.minutos))}`);
    nd.llaves.forEach((b) => { const v = String(!!est.entradas[b.dataset.e]); if (b.getAttribute('aria-pressed') !== v) b.setAttribute('aria-pressed', v); });
    nd.luces.forEach((l) => poner(l, 'on', !!vale(l.dataset.q)));
    nd.bloques.forEach((x) => {
      const e = est.bloques[x.id];
      if (!e) return;
      poner(x.n, 'on', e.salida);
      const vivo = e.restante != null ? `faltan ${textoFalta(e.restante)}` : e.cuenta != null ? `cuenta ${e.cuenta}` : '';
      texto(x.vivo, vivo);
      poner(x.n, 'con-vivo', !!vivo);
      x.rot.forEach((r) => poner(r, 'on', !!vale(r.dataset.src)));
    });
    nd.term.forEach((x) => { poner(x.n, 'on', !!vale(x.id)); x.rot.forEach((r) => poner(r, 'on', !!vale(r.dataset.src))); });
    nd.cables.forEach((c) => poner(c.n, 'on', !!vale(c.src)));
  }

  return { pintar, ocultar };
}
