// Pantalla "Cableado": el plano con los bornes y los cables, la lista para cortar y el diagrama.
//
//   crearCableado(ctx) -> { pintar(contenedor), ocultar() }
//
// pintar() se llama en cada redibujo de la app: arma el esqueleto una sola vez por contenedor y después
// actualiza solo lo que cambió (el plano y la lista se rehacen únicamente cuando cambia el tablero).
// Todo cambio al tablero pasa por S.cambiar y antes por ctx.puedeEditar().
import * as S from './store.js';
import { evaluar } from './layout.js';
import { crearVista2D } from './vista2d.js';
import { bornesDe } from './bornes.js';
import {
  SECCIONES, COLORES, TIPOS_DE_CABLE, NOTA_PROPUESTA, ASIGNACIONES_LOGO, HOLGURA_POR_EXTREMO,
  nuevoCable, quitarCable, quitarCablesPropuestos, posicionBorne, rutaDeCable, listaDeCables, resumenDeCables,
  numerarCables, revisarCableado, cablearPreseleccion,
} from './cableado.js';

const COLOR_BORNE = { fase: '#8a4b1d', neutro: '#1f7fc4', tierra: '#2f8f3e', mando: '#59616b' };
const NOMBRE_TIPO_BORNE = { fase: 'fase', neutro: 'neutro', tierra: 'tierra', mando: 'mando' };
const ORDEN_FILTROS = ['potencia', 'mando', 'neutro', 'tierra'];

/** Sección en mm² tal cual es (0,75 no se redondea a 0,8). */
export const seccionTexto = (s) => {
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? String(Math.round(n * 100) / 100).replace('.', ',') : '?';
};
const colorDe = (id) => COLORES.find((c) => c.id === id) || { id, nombre: String(id || '?'), hex: '#888888' };
const tipoDe = (id) => TIPOS_DE_CABLE.find((x) => x.id === id) || { id, nombre: String(id || '?') };
const mmTexto = (mm) => `${Math.round(mm).toLocaleString('es-AR')} mm`;
const metrosTexto = (m) => (Math.ceil(m * 10 - 1e-6) / 10).toLocaleString('es-AR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const marcaDe = (c) => String(c.etiqueta || '').trim();

/**
 * Planilla de cableado (CSV con ; y BOM, para abrir con Excel).
 * lista = listaDeCables(...); resumen = resumenDeCables(lista, cantidad).
 */
export function planillaDeCables(lista, resumen, { cantidad = 1, propuesto = false } = {}) {
  // un texto que empieza con = + - @ se abre como fórmula en la planilla: se le pone un apóstrofo adelante
  const q = (s) => { const v = String(s == null ? '' : s); return `"${(/^[=+\-@\t\r]/.test(v) ? `'${v}` : v).replace(/"/g, '""')}"`; };
  const lineas = [];
  if (propuesto) lineas.push([NOTA_PROPUESTA].map(q).join(';'), '');
  lineas.push(['Marca', 'Tipo', 'Desde', 'Borne desde', 'Hasta', 'Borne hasta', 'Sección mm²', 'Color', 'Largo de corte mm', 'Estado'].map(q).join(';'));
  lista.forEach((f) => {
    lineas.push([
      marcaDe(f.cable), tipoDe(f.cable.tipo).nombre, f.de.etiqueta, f.de.borne, f.a.etiqueta, f.a.borne,
      seccionTexto(f.cable.seccion), colorDe(f.cable.color).nombre, f.sinUbicar ? 'sin largo' : f.largoCorte,
      f.cable.propuesto ? 'Propuesto, a verificar' : 'Cargado a mano',
    ].map(q).join(';'));
  });
  lineas.push('', [`Cable a comprar (${cantidad === 1 ? '1 tablero' : `${cantidad} tableros`})`].map(q).join(';'));
  lineas.push(['Sección mm²', 'Color', 'Cables', 'Metros', 'Cables sin largo (no sumados)'].map(q).join(';'));
  resumen.forEach((g) => {
    lineas.push([seccionTexto(g.seccion), colorDe(g.color).nombre, g.cantidad, metrosTexto(g.metros), g.sinLargo || ''].map(q).join(';'));
  });
  return `\ufeff${lineas.join('\r\n')}\r\n`;
}

export function crearCableado(ctx) {
  const { esc } = ctx;
  const st = {
    cont: null, raiz: null, el: {},
    modo: 'cables', // 'cables' | 'diagrama'
    tableroId: null, firma: null, m: null, // m = lo calculado del tablero (bornes, lista, rutas)
    sel: null, // id del cable elegido
    origen: null, // { item, borne } del cable que se está haciendo
    foco: null, // { item, borne } que se quiere mostrar (viene de "Revisar")
    zoom: 1, escala: 1, escalaBase: 1, vb: null,
    filtros: { potencia: true, mando: true, neutro: true, tierra: true },
    compraAbierta: false,
    fichaDe: null,
    ultimoPuntero: 'mouse',
    vista: null, observador: null,
    diag: null, // { inst, cargando } del diagrama
    asignacion: 'propuesta',
  };
  const $ = (s, raiz = st.raiz) => raiz.querySelector(s);
  const $$ = (s, raiz = st.raiz) => [...raiz.querySelectorAll(s)];
  const clave = (item, borne) => `${item}\u0001${borne}`;

  // -------------------------------------------------------------------------
  // Esqueleto
  // -------------------------------------------------------------------------
  function armar(contenedor) {
    desmontar();
    st.cont = contenedor;
    contenedor.innerHTML = `<div class="cbl">
      <div class="cbl-modos" role="tablist" aria-label="Qué ver">
        <button type="button" data-modo="cables" role="tab">Cables</button>
        <button type="button" data-modo="diagrama" role="tab">Diagrama</button>
      </div>
      <div class="cbl-cables">
        <div class="cbl-propuesta" hidden>
          <p><b>Propuesta a verificar.</b> <span>${esc(NOTA_PROPUESTA)}</span></p>
          <button type="button" class="chico" data-acc="verificado">Ya lo verifiqué</button>
        </div>
        <div class="cbl-acciones">
          <button type="button" class="chico" data-acc="proponer">Cablear según la preselección</button>
          <button type="button" class="chico" data-acc="revisar">Revisar</button>
          <button type="button" class="chico" data-acc="numerar">Numerar cables</button>
          <button type="button" class="chico" data-acc="imprimir">Imprimir lista de cableado</button>
          <button type="button" class="chico" data-acc="planilla" title="Bajar la planilla para Excel">Planilla</button>
          <button type="button" class="chico peligro" data-acc="borrar-todos">Borrar todos</button>
        </div>
        <section class="cbl-col-plano" aria-label="Plano con bornes y cables">
          <div class="cbl-filtros" role="group" aria-label="Qué cables mostrar">
            ${ORDEN_FILTROS.map((id) => `<button type="button" class="chico" data-filtro="${id}" aria-pressed="true">${esc(tipoDe(id).nombre)} <small></small></button>`).join('')}
          </div>
          <div class="cbl-estado" role="status" aria-live="polite"></div>
          <div class="cbl-marco">
            <div class="cbl-lienzo">
              <div class="cbl-pila">
                <svg class="cbl-base" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"></svg>
                <svg class="cbl-capa" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Bornes y cables del tablero"></svg>
              </div>
            </div>
            <div class="cbl-zoom">
              <button type="button" data-acc="acercar" aria-label="Acercar" title="Acercar">+</button>
              <button type="button" data-acc="alejar" aria-label="Alejar" title="Alejar">−</button>
              <button type="button" data-acc="ver-todo" aria-label="Ver todo el tablero" title="Ver todo el tablero">Ver todo</button>
            </div>
          </div>
        </section>
        <div class="cbl-ficha" hidden></div>
        <section class="cbl-col-lista" aria-label="Lista de cables">
          <div class="cbl-vacio" hidden></div>
          <div class="cbl-resumen"></div>
          <div class="cbl-lista"></div>
          <p class="nota cbl-nada" hidden>No se ve ningún cable porque están apagados los botones Potencia, Mando, Neutro y Tierra de arriba del plano. Tocá alguno para volver a verlos.</p>
        </section>
      </div>
      <div class="cbl-diagrama" hidden></div>
    </div>`;
    st.raiz = contenedor.firstElementChild;
    st.el = {
      cables: $('.cbl-cables'), diagrama: $('.cbl-diagrama'), propuesta: $('.cbl-propuesta'), acciones: $('.cbl-acciones'),
      estado: $('.cbl-estado'), lienzo: $('.cbl-lienzo'), pila: $('.cbl-pila'), base: $('.cbl-base'), capa: $('.cbl-capa'),
      vacio: $('.cbl-vacio'), resumen: $('.cbl-resumen'), lista: $('.cbl-lista'), ficha: $('.cbl-ficha'), nada: $('.cbl-nada'),
    };
    st.vista = crearVista2D(st.el.base, { alSeleccionar: () => {}, alSoltar: () => {}, estaBloqueado: () => true });
    st.firma = null;
    st.fichaDe = null;

    st.raiz.addEventListener('click', alClick);
    st.el.capa.addEventListener('pointerdown', (e) => { st.ultimoPuntero = e.pointerType || 'mouse'; });
    st.el.capa.addEventListener('click', alTocarPlano);
    st.el.lienzo.addEventListener('wheel', (e) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      ponerZoom(st.zoom * (e.deltaY < 0 ? 1.25 : 0.8), e);
    }, { passive: false });
    // "toggle" no burbujea: se escucha en la captura para recordar si el resumen de compra quedó abierto
    st.el.resumen.addEventListener('toggle', (e) => { if (e.target.classList && e.target.classList.contains('cbl-compra')) st.compraAbierta = e.target.open; }, true);
    st.el.ficha.addEventListener('change', alCambiarFicha);
    st.el.ficha.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('input')) e.target.blur(); });
    if (typeof ResizeObserver === 'function') {
      st.observador = new ResizeObserver(() => ajustar());
      st.observador.observe(st.el.lienzo);
    }
  }

  function desmontar() {
    if (st.observador) { st.observador.disconnect(); st.observador = null; }
    frenarDiagrama();
    st.raiz = null;
    st.cont = null;
  }

  // -------------------------------------------------------------------------
  // Lo que se calcula del tablero (solo cuando cambia)
  // -------------------------------------------------------------------------
  /**
   * Los cables que comparten cablecanal se dibujan uno al lado del otro y no todos sobre el eje: cada uno se corre
   * un poco (siempre lo mismo para el mismo lugar de la lista). Las puntas no se mueven: siguen saliendo del borne.
   */
  function abanico(puntos, orden, canal) {
    const n = puntos.length;
    if (n < 4 || !(canal > 0)) return puntos;
    const d = (((orden * 0.6180339887) % 1) - 0.5) * canal * 0.62;
    return puntos.map((p, i) => {
      if (i === 0 || i === n - 1) return p;
      // el primer y el último codo quedan en la vertical del borne
      return [i === 1 || i === n - 2 ? p[0] : p[0] + d, p[1] + d];
    });
  }

  function calcular(t, ev, cat) {
    const lista = listaDeCables(t, ev, cat);
    const porId = new Map();
    const enBorne = new Map();
    lista.forEach((f) => {
      const r = f.sinUbicar ? { puntos: [] } : rutaDeCable(t, ev, cat, f.cable);
      f.puntos = r.directo ? r.puntos : abanico(r.puntos, porId.size, (ev.geo && ev.geo.c) || 0);
      porId.set(f.cable.id, f);
      [f.cable.de, f.cable.a].forEach((x) => { const k = clave(x.item, x.borne); enBorne.set(k, (enBorne.get(k) || 0) + 1); });
    });
    const bornes = [];
    const porClave = new Map();
    ev.rieles.forEach((r) => {
      if (!r || !Array.isArray(r.items)) return;
      r.items.forEach((e) => {
        if (!e || !e.it) return;
        const nombre = (e.it.etiqueta && String(e.it.etiqueta).trim()) || e.comp.nombre || 'Aparato';
        const delAparato = bornesDe(e.comp, e.it);
        delAparato.forEach((b) => {
          const p = posicionBorne(ev, cat, e.id, b.id);
          if (!p) return;
          // lugar que tiene el nombre del borne antes de pisarse con el del vecino del mismo lado
          let hueco = e.ancho;
          delAparato.forEach((v) => { if (v !== b && v.lado === b.lado) hueco = Math.min(hueco, Math.abs(v.x - b.x) * e.ancho); });
          const o = {
            tope: Math.max(0.9, Math.min(3.6, (hueco * 0.92) / Math.max(1.5, String(b.id).length * 0.6))), item: e.id, borne: b.id, x: p.x, y: p.y, lado: p.lado, tipo: b.tipo, aparato: nombre, nombreBorne: b.nombre || b.id, cables: enBorne.get(clave(e.id, b.id)) || 0, i: bornes.length };
          bornes.push(o);
          porClave.set(clave(e.id, b.id), o);
        });
      });
    });
    const cuenta = { potencia: 0, mando: 0, neutro: 0, tierra: 0 };
    lista.forEach((f) => { if (cuenta[f.cable.tipo] != null) cuenta[f.cable.tipo] += 1; });
    const cantidad = Math.max(1, Math.round(Number(t.cantidad) || 1));
    return {
      ev, cat, lista, porId, bornes, porClave, cuenta, cantidad,
      resumen: resumenDeCables(lista, cantidad),
      propuestos: lista.filter((f) => f.cable.propuesto === true).length,
      ubicados: ev.rieles.reduce((n, r) => n + (r && Array.isArray(r.items) ? r.items.length : 0), 0),
    };
  }

  // -------------------------------------------------------------------------
  // Pintado
  // -------------------------------------------------------------------------
  function pintar(contenedor) {
    const t = S.tablero();
    if (!t) { contenedor.innerHTML = '<p class="nota" style="padding:14px">No hay un tablero abierto.</p>'; st.raiz = null; return; }
    if (!st.raiz || st.cont !== contenedor || contenedor.firstElementChild !== st.raiz) armar(contenedor);
    if (st.tableroId !== t.id) {
      st.tableroId = t.id;
      st.sel = null; st.origen = null; st.foco = null; st.zoom = 1; st.firma = null;
    }
    $$('.cbl-modos button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.modo === st.modo)));
    st.el.cables.hidden = st.modo !== 'cables';
    st.el.diagrama.hidden = st.modo !== 'diagrama';
    if (st.modo === 'diagrama') { pintarDiagrama(); return; }

    const cat = S.catalogo();
    const ev = evaluar(t, cat);
    const firma = `${JSON.stringify(t)}|${ev.rieles.map((r) => r.items.map((e) => `${e.x},${e.ancho},${e.alto}`).join(' ')).join('/')}`;
    if (firma !== st.firma) {
      st.firma = firma;
      st.m = calcular(t, ev, cat);
      if (st.sel && !st.m.porId.has(st.sel)) st.sel = null;
      if (st.origen && !st.m.porClave.has(clave(st.origen.item, st.origen.borne))) st.origen = null;
      if (st.foco && !st.m.porClave.has(clave(st.foco.item, st.foco.borne))) st.foco = null;
      st.vista.dibujar(t, ev, null, { cotas: false });
      const vb = st.el.base.viewBox.baseVal;
      st.vb = { x: vb.x, y: vb.y, w: vb.width, h: vb.height };
      st.el.capa.setAttribute('viewBox', `${vb.x} ${vb.y} ${vb.width} ${vb.height}`);
      st.el.pila.style.aspectRatio = `${vb.width} / ${vb.height}`;
      pintarCapa();
      pintarLista(t);
    }
    st.el.propuesta.hidden = !t.cableadoPropuesto;
    const hay = st.m.lista.length > 0;
    const esEnfriador = !!(t.preseleccion && t.preseleccion.id === 'enfriador');
    const bProponer = $('[data-acc="proponer"]', st.el.acciones);
    bProponer.classList.toggle('primario', esEnfriador && !hay);
    bProponer.hidden = !esEnfriador && !hay && st.m.ubicados === 0;
    ['revisar', 'numerar', 'imprimir', 'planilla', 'borrar-todos'].forEach((a) => { $(`[data-acc="${a}"]`, st.el.acciones).disabled = !hay; });
    ORDEN_FILTROS.forEach((id) => {
      $(`[data-filtro="${id}"]`).lastElementChild.textContent = st.m.cuenta[id] ? String(st.m.cuenta[id]) : '';
    });
    filtroDeLoElegido();
    aplicarFiltros();
    st.raiz.classList.toggle('cbl-bloqueado', !!ctx.bloqueado());
    st.raiz.classList.toggle('cbl-sin-bornes', !st.m.bornes.length);
    ajustar();
    marcar();
    pintarEstado();
    pintarFicha();
  }

  /** Pone los botones de filtro como están y avisa si por ellos no queda ningún cable a la vista. */
  function aplicarFiltros() {
    ORDEN_FILTROS.forEach((id) => {
      $(`[data-filtro="${id}"]`).setAttribute('aria-pressed', String(st.filtros[id]));
      st.raiz.classList.toggle(`cbl-sin-${id}`, !st.filtros[id]);
    });
    const lista = st.m ? st.m.lista : [];
    st.el.nada.hidden = !lista.length || lista.some((f) => st.filtros[f.cable.tipo] !== false);
  }

  /** El cable elegido se ve siempre: si su tipo estaba apagado (cable recién hecho, o le cambiaron el tipo), se prende. */
  function filtroDeLoElegido() {
    const f = st.sel && st.m ? st.m.porId.get(st.sel) : null;
    if (!f || st.filtros[f.cable.tipo] !== false) return false;
    st.filtros[f.cable.tipo] = true;
    return true;
  }

  /** Bornes y cables sobre el plano. Se rehace solo cuando cambia el tablero. */
  function pintarCapa() {
    const m = st.m;
    const partes = ['<g class="cbl-g-cables">'];
    m.lista.forEach((f) => {
      if (!f.puntos || f.puntos.length < 2) return;
      const pts = f.puntos.map((p) => `${Math.round(p[0] * 10) / 10},${Math.round(p[1] * 10) / 10}`).join(' ');
      const c = colorDe(f.cable.color);
      const ancho = Math.max(1.6, Math.min(4.2, 1.5 + Math.sqrt(Number(f.cable.seccion) || 1) * 0.55));
      partes.push(`<g class="cbl-cable${f.cable.propuesto ? ' cbl-prop' : ''}" data-id="${esc(f.cable.id)}" data-tipo="${esc(f.cable.tipo)}">`
        + `<polyline class="cbl-c-borde" points="${pts}" style="stroke-width:${(ancho + 1.6).toFixed(1)}px"/>`
        + `<polyline class="cbl-c-color" points="${pts}" stroke="${esc(c.hex)}" style="stroke-width:${ancho.toFixed(1)}px"/>`
        + (c.hex2 ? `<polyline class="cbl-c-color cbl-c-raya" points="${pts}" stroke="${esc(c.hex2)}" style="stroke-width:${ancho.toFixed(1)}px"/>` : '')
        + '</g>');
    });
    partes.push('</g><g class="cbl-g-marcas"></g><g class="cbl-g-bornes">');
    m.bornes.forEach((b) => {
      partes.push(`<circle class="cbl-borne${b.cables ? ' cbl-con' : ''}" data-i="${b.i}" cx="${b.x.toFixed(1)}" cy="${b.y.toFixed(1)}" r="2.4" style="--c:${COLOR_BORNE[b.tipo] || '#59616b'}"/>`);
    });
    partes.push('</g><g class="cbl-g-nombres">');
    m.bornes.forEach((b) => {
      partes.push(`<text x="${b.x.toFixed(1)}" y="${(b.y + (b.lado === 'arriba' ? 1 : -1) * 6.2).toFixed(1)}" style="font-size:min(var(--cbl-letra, 3px), ${b.tope.toFixed(2)}px)">${esc(b.borne)}</text>`);
    });
    partes.push('</g>');
    st.el.capa.innerHTML = partes.join('');
    st.el.circulos = [...st.el.capa.querySelectorAll('.cbl-borne')];
    st.el.gCables = st.el.capa.querySelector('.cbl-g-cables');
    st.el.gMarcas = st.el.capa.querySelector('.cbl-g-marcas');
    st.el.gNombres = st.el.capa.querySelector('.cbl-g-nombres');
    st.radio = null;
  }

  function pintarLista(t) {
    const m = st.m;
    const hay = m.lista.length > 0;
    st.el.vacio.hidden = hay;
    st.el.resumen.hidden = !hay;
    st.el.lista.hidden = !hay;
    if (!hay) {
      const esEnfriador = !!(t.preseleccion && t.preseleccion.id === 'enfriador');
      st.el.vacio.innerHTML = `<h2>Todavía no hay cables</h2>
        ${m.ubicados === 0 ? '<p><b>Primero ubicá los aparatos en los rieles</b> (pestaña Plano). Los cables salen de los bornes de cada aparato.</p>' : `
        <p><b>Para hacer un cable se tocan dos bornes.</b> Los bornes son los puntos que aparecen arriba y abajo de cada aparato en el plano.</p>
        <ol>
          <li>Tocá el borne de donde sale el cable: queda marcado.</li>
          <li>Tocá el borne adonde llega: el cable se crea con una sección y un color de partida, que después podés cambiar.</li>
        </ol>
        <p class="nota">Si los bornes están muy juntos, el plano se acerca solo para que elijas bien. Tocar en un lugar vacío cancela.</p>`}
        ${esEnfriador && m.ubicados > 0 ? `<div class="cbl-oferta">
          <p><b>Este tablero salió de la preselección de enfriador.</b> La app puede armar una propuesta de cableado completa para empezar. Es una <b>propuesta a verificar</b>: hay que revisarla cable por cable.</p>
          <button type="button" class="primario" data-acc="proponer">Cablear según la preselección</button>
        </div>` : ''}`;
      st.el.resumen.innerHTML = '';
      st.el.lista.innerHTML = '';
      return;
    }
    const sinLargo = m.lista.filter((f) => f.sinUbicar).length;
    st.el.resumen.innerHTML = `<details class="cbl-compra"${st.compraAbierta ? ' open' : ''}>
      <summary><b>Cable a comprar</b> <span class="nota">${m.cantidad === 1 ? 'para 1 tablero' : `para ${m.cantidad} tableros`} · ${ctx.plural(m.lista.length, 'cable', 'cables')} por tablero</span></summary>
      ${tablaResumen(m.resumen)}
      <p class="nota">Largos aproximados: el recorrido por el cablecanal más ${HOLGURA_POR_EXTREMO} mm por punta. Comprá con margen.</p>
    </details>
    ${sinLargo ? `<p class="cbl-alerta">${sinLargo === 1 ? 'Hay 1 cable sin largo' : `Hay ${sinLargo} cables sin largo`}: alguno de sus aparatos no está ubicado en un riel. Sus metros <b>no están sumados</b>.</p>` : ''}`;
    let tipo = null;
    const filas = [];
    m.lista.forEach((f) => {
      const c = f.cable;
      if (c.tipo !== tipo) {
        tipo = c.tipo;
        filas.push(`<h3 data-tipo="${esc(tipo)}">${esc(tipoDe(tipo).nombre)} <small>${m.cuenta[tipo] != null ? m.cuenta[tipo] : ''}</small></h3>`);
      }
      const col = colorDe(c.color);
      filas.push(`<button type="button" class="cbl-fila" data-cable="${esc(c.id)}" data-tipo="${esc(c.tipo)}">
        ${muestra(col)}
        <span class="cbl-f-dat">
          <b>${marcaDe(c) ? esc(marcaDe(c)) : '<i>sin marca</i>'}${c.propuesto ? ' <span class="insignia">propuesto</span>' : ''}</b>
          <span>${esc(f.de.etiqueta)} <u>${esc(f.de.borne)}</u> → ${esc(f.a.etiqueta)} <u>${esc(f.a.borne)}</u></span>
        </span>
        <span class="cbl-f-med"><b>${seccionTexto(c.seccion)} mm²</b><span>${esc(col.nombre)}</span><span>${f.sinUbicar ? '<em>sin largo</em>' : mmTexto(f.largoCorte)}</span></span>
      </button>`);
    });
    st.el.lista.innerHTML = filas.join('');
  }

  const muestra = (col) => `<i class="cbl-muestra" style="background:${col.hex2 ? `repeating-linear-gradient(135deg, ${esc(col.hex)} 0 5px, ${esc(col.hex2)} 5px 10px)` : esc(col.hex)}"></i>`;

  function tablaResumen(resumen) {
    return `<table class="bom"><thead><tr><th>Sección</th><th>Color</th><th class="num">Cables</th><th class="num">Metros</th></tr></thead><tbody>
      ${resumen.map((g) => `<tr><td>${seccionTexto(g.seccion)} mm²</td><td>${muestra(colorDe(g.color))} ${esc(colorDe(g.color).nombre)}</td><td class="num">${g.cantidad}</td><td class="num">${metrosTexto(g.metros)} m${g.sinLargo ? ` <span class="insignia" title="Cables sin largo, no sumados">+${g.sinLargo} sin largo</span>` : ''}</td></tr>`).join('')}
    </tbody></table>`;
  }

  /** Marca en el plano y en la lista lo elegido (cable, borne de origen, borne a mostrar) sin rehacer nada. */
  function marcar() {
    const m = st.m;
    $$('.cbl-cable.cbl-sel', st.el.capa).forEach((g) => g.classList.remove('cbl-sel'));
    $$('.cbl-fila[aria-current]', st.el.lista).forEach((b) => b.removeAttribute('aria-current'));
    st.raiz.classList.toggle('cbl-hay-sel', !!st.sel);
    const marcas = [];
    const r = (st.radio || 2.4);
    const anillo = (b, clase) => { if (b) marcas.push(`<circle class="${clase}" cx="${b.x.toFixed(1)}" cy="${b.y.toFixed(1)}" r="${(r * 2.1).toFixed(2)}"/>`); };
    if (st.sel) {
      const f = m.porId.get(st.sel);
      const g = [...st.el.gCables.children].find((x) => x.getAttribute('data-id') === st.sel);
      if (g) { g.classList.add('cbl-sel'); st.el.gCables.appendChild(g); }
      const fila = $$('.cbl-fila', st.el.lista).find((b) => b.dataset.cable === st.sel);
      if (fila) fila.setAttribute('aria-current', 'true');
      if (f) {
        anillo(m.porClave.get(clave(f.cable.de.item, f.cable.de.borne)), 'cbl-m-extremo');
        anillo(m.porClave.get(clave(f.cable.a.item, f.cable.a.borne)), 'cbl-m-extremo');
      }
    }
    if (st.origen) anillo(m.porClave.get(clave(st.origen.item, st.origen.borne)), 'cbl-m-origen');
    if (st.foco) anillo(m.porClave.get(clave(st.foco.item, st.foco.borne)), 'cbl-m-foco');
    st.el.gMarcas.innerHTML = marcas.join('');
    st.raiz.classList.toggle('cbl-con-origen', !!st.origen);
  }

  function pintarEstado() {
    const m = st.m;
    let html;
    if (st.origen) {
      const b = m.porClave.get(clave(st.origen.item, st.origen.borne));
      html = `<span>Sale de <b>${esc(b.aparato)} · borne ${esc(b.borne)}</b>. Ahora tocá el borne adonde llega.</span><button type="button" class="chico" data-acc="cancelar-origen">Cancelar</button>`;
    } else if (st.foco) {
      const b = m.porClave.get(clave(st.foco.item, st.foco.borne));
      html = `<span>Marcado: <b>${esc(b.aparato)} · borne ${esc(b.borne)}</b> (${b.cables === 1 ? '1 cable' : `${b.cables} cables`}).</span><button type="button" class="chico" data-acc="quitar-foco">Listo</button>`;
    } else if (!m.bornes.length) {
      html = '<span>No hay aparatos con bornes ubicados en los rieles.</span>';
    } else if (ctx.bloqueado()) {
      html = '<span>Tablero bloqueado: se puede mirar, revisar e imprimir. Tocá un cable para ver sus datos.</span>';
    } else {
      html = '<span>Tocá un borne (los puntos) para empezar un cable, o un cable para cambiarlo.</span>';
    }
    if (st.el.estado.dataset.html !== html) { st.el.estado.dataset.html = html; st.el.estado.innerHTML = html; }
    st.el.estado.classList.toggle('cbl-activo', !!st.origen);
  }

  // -------------------------------------------------------------------------
  // Ficha del cable elegido
  // -------------------------------------------------------------------------
  function pintarFicha() {
    const f = st.sel ? st.m.porId.get(st.sel) : null;
    const caja = st.el.ficha;
    caja.hidden = !f;
    st.raiz.classList.toggle('cbl-con-ficha', !!f);
    if (!f) { st.fichaDe = null; medirLienzo(); return; }
    const c = f.cable;
    if (st.fichaDe !== c.id) {
      st.fichaDe = c.id;
      caja.innerHTML = `<div class="cbl-fi-cab">
          <i class="cbl-muestra" data-f="muestra"></i>
          <div class="cbl-fi-tit"><b><span data-f="titulo"></span> <span class="insignia" data-f="prop" title="Lo propuso la app. Si lo cambiás a mano deja de figurar como propuesto." hidden>propuesto, a verificar</span></b><span data-f="recorrido"></span><span data-f="largo"></span></div>
          <button type="button" class="chico peligro" data-acc="borrar-cable">Borrar</button>
          <button type="button" class="plano" data-acc="cerrar-ficha" aria-label="Cerrar">✕</button>
        </div>
        <div class="cbl-fi-campos">
          <div><label for="cblMarca">Marca del cable</label><input type="text" id="cblMarca" data-campo="etiqueta" maxlength="40" autocomplete="off" autocapitalize="characters" enterkeyhint="done" placeholder="sin marca"></div>
          <div><label for="cblSeccion">Sección</label><select id="cblSeccion" data-campo="seccion"></select></div>
          <div><label for="cblColor">Color</label><select id="cblColor" data-campo="color"></select></div>
          <div><label for="cblTipo">Tipo</label><select id="cblTipo" data-campo="tipo"></select></div>
        </div>`;
    }
    const q = (s) => caja.querySelector(s);
    const col = colorDe(c.color);
    q('[data-f="muestra"]').style.background = col.hex2 ? `repeating-linear-gradient(135deg, ${col.hex} 0 5px, ${col.hex2} 5px 10px)` : col.hex;
    q('[data-f="titulo"]').textContent = marcaDe(c) ? `Cable ${marcaDe(c)}` : 'Cable sin marca';
    q('[data-f="recorrido"]').textContent = `${f.de.etiqueta} (${f.de.borne}) → ${f.a.etiqueta} (${f.a.borne})`;
    q('[data-f="largo"]').textContent = f.sinUbicar ? 'Sin largo: hay un aparato sin ubicar en un riel.'
      : `Largo de corte: ${mmTexto(f.largoCorte)}${f.directo ? ' (en línea recta: no hay cablecanal que una los dos bornes)' : ''}`;
    q('[data-f="prop"]').hidden = !c.propuesto;
    const activo = document.activeElement;
    const poner = (sel, opciones, valor) => {
      const s = q(sel);
      if (s === activo) return; // no se toca un campo que se está usando
      const html = opciones.map((o) => `<option value="${esc(o[0])}">${esc(o[1])}</option>`).join('');
      if (s.dataset.html !== html) { s.dataset.html = html; s.innerHTML = html; }
      s.value = String(valor);
    };
    // un valor que no está en las listas (tablero recibido, dato viejo) se muestra igual, sin romper el campo
    const texto = (v) => (v == null ? '' : String(v));
    const sec = Number(c.seccion) > 0 ? Number(c.seccion) : null;
    const secciones = SECCIONES.map((s) => [String(s), `${seccionTexto(s)} mm²`]);
    if (sec == null) secciones.unshift(['', 'Sin sección']);
    else if (!SECCIONES.includes(sec)) { secciones.push([String(sec), `${seccionTexto(sec)} mm²`]); secciones.sort((a, b) => Number(a[0]) - Number(b[0])); }
    poner('#cblSeccion', secciones, sec == null ? '' : sec);
    const colores = COLORES.map((x) => [x.id, x.uso ? `${x.nombre} · ${x.uso}` : x.nombre]);
    if (!COLORES.some((x) => x.id === c.color)) colores.unshift([texto(c.color), c.color ? texto(c.color) : 'Sin color']);
    poner('#cblColor', colores, texto(c.color));
    const tipos = TIPOS_DE_CABLE.map((x) => [x.id, x.nombre]);
    if (!TIPOS_DE_CABLE.some((x) => x.id === c.tipo)) tipos.unshift([texto(c.tipo), c.tipo ? texto(c.tipo) : 'Sin tipo']);
    poner('#cblTipo', tipos, texto(c.tipo));
    const marca = q('#cblMarca');
    if (marca !== activo && marca.value !== (c.etiqueta || '')) marca.value = c.etiqueta || '';
    const bloq = !!ctx.bloqueado();
    $$('[data-campo]', caja).forEach((x) => { if (x !== activo) x.disabled = bloq; });
    q('[data-acc="borrar-cable"]').disabled = bloq;
    medirLienzo();
  }

  /**
   * En el celular el plano ocupa lo que queda a la vista: por encima de la ficha si hay un cable elegido y, si no,
   * hasta casi el borde de abajo (asoma el comienzo de la lista para que se note que sigue).
   */
  function medirLienzo() {
    const { lienzo, ficha } = st.el;
    let alto = '';
    if (!ctx.ancha() && st.cont && st.cont.clientHeight > 0) {
      const visible = st.cont.clientHeight;
      if (!ficha.hidden) {
        const filtros = $('.cbl-filtros');
        alto = `${Math.max(130, visible - ficha.offsetHeight - (filtros ? filtros.offsetHeight : 0))}px`;
      } else {
        const arriba = lienzo.getBoundingClientRect().top - st.cont.getBoundingClientRect().top + st.cont.scrollTop;
        // sin aparatos no hay nada que tocar en el plano: se achica para que se lea cómo seguir
        alto = st.m && !st.m.bornes.length ? '170px' : `${Math.round(Math.max(240, visible - arriba - 46))}px`;
      }
    }
    if (lienzo.style.height !== alto) lienzo.style.height = alto;
  }

  function alCambiarFicha(e) {
    const campo = e.target.dataset.campo;
    const id = st.sel;
    if (!campo || !id) return;
    const f = st.m.porId.get(id);
    if (!f) return;
    let valor = e.target.value;
    if (campo === 'etiqueta') valor = valor.replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 40);
    if (campo === 'seccion') valor = Number(valor);
    const igual = campo === 'etiqueta' ? valor === (f.cable.etiqueta || '') : valor === f.cable[campo];
    if (igual) { if (campo === 'etiqueta') e.target.value = valor; return; }
    if (!ctx.puedeEditar()) { e.target.value = String(f.cable[campo] == null ? '' : f.cable[campo]); return; }
    if (campo === 'seccion' && !(valor > 0)) return;
    if (campo === 'color' && !COLORES.some((c) => c.id === valor)) return;
    if (campo === 'tipo' && !TIPOS_DE_CABLE.some((x) => x.id === valor)) return;
    S.cambiar((t) => {
      const c = (t.cables || []).find((x) => x && x.id === id);
      if (!c) return;
      c[campo] = valor;
      delete c.propuesto; // editado a mano: ya no es lo que propuso la app
    }, { motivo: 'campo' }); // "campo": la app espera a que termine el toque en curso antes de redibujar
  }

  // -------------------------------------------------------------------------
  // Zoom y desplazamiento
  // -------------------------------------------------------------------------
  const zoomMax = () => Math.max(6, 5 / (st.escalaBase || 1));

  /** Ajusta el tamaño del plano al lugar disponible y al zoom. */
  function ajustar() {
    if (!st.raiz || !st.vb || st.modo !== 'cables') return;
    const { lienzo, pila } = st.el;
    const ancho = lienzo.clientWidth - 12;
    const alto = lienzo.clientHeight - 12;
    if (ancho <= 20 || alto <= 20) return;
    const base = Math.max(120, Math.min(ancho, alto * (st.vb.w / st.vb.h)));
    st.escalaBase = base / st.vb.w;
    st.zoom = Math.max(1, Math.min(zoomMax(), st.zoom));
    const w = Math.round(base * st.zoom);
    if (pila.style.width !== `${w}px`) pila.style.width = `${w}px`;
    st.escala = w / st.vb.w;
    // los puntos de los bornes se ven de un tamaño parecido con cualquier zoom, sin llegar a taparse entre sí
    const radio = Math.round(Math.max(1.7, Math.min(3.6, 4.6 / st.escala)) * 10) / 10;
    if (radio !== st.radio && st.el.circulos) {
      st.radio = radio;
      st.el.circulos.forEach((c) => c.setAttribute('r', radio));
      st.el.gNombres.style.setProperty('--cbl-letra', `${(Math.max(2.3, Math.min(3.6, 10 / st.escala))).toFixed(2)}px`);
      marcar();
    }
    st.raiz.classList.toggle('cbl-nombres', st.escala >= 2.3);
    const bMenos = $('[data-acc="alejar"]');
    const bMas = $('[data-acc="acercar"]');
    if (bMenos) bMenos.disabled = st.zoom <= 1.001;
    if (bMas) bMas.disabled = st.zoom >= zoomMax() - 0.001;
  }

  const aPantalla = (x, y) => ({ x: st.el.pila.offsetLeft + (x - st.vb.x) * st.escala, y: st.el.pila.offsetTop + (y - st.vb.y) * st.escala });

  /** Cambia el zoom dejando quieto el punto bajo el dedo (e = evento) o el centro de lo que se ve. */
  function ponerZoom(z, e = null, mm = null) {
    if (!st.vb) return;
    const { lienzo } = st.el;
    const caja = lienzo.getBoundingClientRect();
    const dx = e ? e.clientX - caja.left : lienzo.clientWidth / 2;
    const dy = e ? e.clientY - caja.top : lienzo.clientHeight / 2;
    const ancla = mm || {
      x: st.vb.x + (lienzo.scrollLeft + dx - st.el.pila.offsetLeft) / st.escala,
      y: st.vb.y + (lienzo.scrollTop + dy - st.el.pila.offsetTop) / st.escala,
    };
    st.zoom = Math.max(1, Math.min(zoomMax(), z));
    ajustar();
    const p = aPantalla(ancla.x, ancla.y);
    lienzo.scrollLeft = p.x - (mm ? lienzo.clientWidth / 2 : dx);
    lienzo.scrollTop = p.y - (mm ? lienzo.clientHeight / 2 : dy);
  }

  /**
   * Lleva un rectángulo del plano (mm) al centro de lo que se ve. Si queda muy chico para distinguirlo se acerca,
   * y si no entra se aleja lo justo.
   */
  function mostrar(x1, y1, x2, y2) {
    if (!st.vb) return;
    const { lienzo } = st.el;
    // en el celular la lista queda debajo del plano: se vuelve arriba para que se vea
    if (!ctx.ancha() && st.cont) st.cont.scrollTop = 0;
    ajustar();
    const w = Math.max(20, Math.abs(x2 - x1));
    const h = Math.max(20, Math.abs(y2 - y1));
    const lw = lienzo.clientWidth;
    const lh = lienzo.clientHeight;
    const entra = Math.min((lw * 0.86) / w, (lh * 0.8) / h); // escala con la que entra entero
    let escala = st.escala;
    if (escala > entra) escala = entra;
    else if (Math.max(w, h) * escala < 110) escala = Math.min(entra, 2.6, 150 / Math.max(w, h));
    if (Math.abs(escala - st.escala) > 0.01) { st.zoom = escala / st.escalaBase; ajustar(); }
    const p = aPantalla((x1 + x2) / 2, (y1 + y2) / 2);
    lienzo.scrollLeft = p.x - lw / 2;
    lienzo.scrollTop = p.y - lh / 2;
  }

  /** Sin tocar el zoom, deja a la vista un punto del plano (la ficha, al abrirse, achica el plano en el celular). */
  function asegurarVisible(x, y) {
    if (!st.vb) return;
    const { lienzo } = st.el;
    if (!ctx.ancha() && st.cont) st.cont.scrollTop = 0;
    ajustar();
    const p = aPantalla(x, y);
    const margen = 36;
    if (p.x < lienzo.scrollLeft + margen || p.x > lienzo.scrollLeft + lienzo.clientWidth - margen) lienzo.scrollLeft = p.x - lienzo.clientWidth / 2;
    if (p.y < lienzo.scrollTop + margen || p.y > lienzo.scrollTop + lienzo.clientHeight - margen) lienzo.scrollTop = p.y - lienzo.clientHeight / 2;
  }

  function mostrarCable(id) {
    const f = st.m.porId.get(id);
    if (!f || !f.puntos || !f.puntos.length) return;
    const xs = f.puntos.map((p) => p[0]);
    const ys = f.puntos.map((p) => p[1]);
    mostrar(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys));
  }

  // -------------------------------------------------------------------------
  // Toques sobre el plano
  // -------------------------------------------------------------------------
  function aMM(e) {
    const caja = st.el.capa.getBoundingClientRect();
    if (!caja.width) return null;
    return { x: st.vb.x + ((e.clientX - caja.left) / caja.width) * st.vb.w, y: st.vb.y + ((e.clientY - caja.top) / caja.height) * st.vb.h };
  }

  function distanciaARuta(p, puntos) {
    let mejor = Infinity;
    for (let i = 1; i < puntos.length; i += 1) {
      const ax = puntos[i - 1][0]; const ay = puntos[i - 1][1];
      const bx = puntos[i][0]; const by = puntos[i][1];
      const dx = bx - ax; const dy = by - ay;
      const l2 = dx * dx + dy * dy;
      const k = l2 > 0 ? Math.max(0, Math.min(1, ((p.x - ax) * dx + (p.y - ay) * dy) / l2)) : 0;
      const d = Math.hypot(p.x - (ax + k * dx), p.y - (ay + k * dy));
      if (d < mejor) mejor = d;
    }
    return mejor;
  }

  function alTocarPlano(e) {
    if (!st.m || !st.vb) return;
    const p = aMM(e);
    if (!p) return;
    const tipoPuntero = e.pointerType || st.ultimoPuntero;
    const dedo = tipoPuntero !== 'mouse';
    const esc_ = st.escala || 1;

    // 1) ¿un borne?
    const radio = (dedo ? 24 : 12) / esc_;
    const cerca = [];
    st.m.bornes.forEach((b) => { const d = Math.hypot(b.x - p.x, b.y - p.y); if (d <= radio) cerca.push({ b, d }); });
    cerca.sort((a, b) => a.d - b.d);
    if (cerca.length) {
      const elegido = cerca[0].b;
      // si hay otro borne casi encima, no se adivina: se acerca el plano y se pide tocar de nuevo
      let separacion = Infinity;
      cerca.slice(1).forEach((o) => { separacion = Math.min(separacion, Math.hypot(o.b.x - elegido.x, o.b.y - elegido.y) * esc_); });
      const minimo = dedo ? 32 : 11;
      if (separacion < minimo && st.zoom < zoomMax() - 0.01) {
        const objetivo = dedo ? 46 : 22;
        ponerZoom(st.zoom * Math.max(1.6, objetivo / Math.max(1, separacion)), null, { x: (elegido.x + p.x) / 2, y: (elegido.y + p.y) / 2 });
        ctx.aviso('Ahí hay bornes muy juntos: acerqué el plano. Tocá otra vez el borne que querés.', '');
        return;
      }
      tocarBorne(elegido);
      return;
    }

    // 2) ¿un cable? Si hay varios encimados en el canal, cada toque pasa al siguiente.
    const tolerancia = (dedo ? 14 : 7) / esc_;
    const tocados = [];
    st.m.lista.forEach((f) => {
      if (!f.puntos || f.puntos.length < 2 || st.filtros[f.cable.tipo] === false) return;
      const d = distanciaARuta(p, f.puntos);
      if (d <= tolerancia) tocados.push({ id: f.cable.id, d });
    });
    if (tocados.length && !st.origen) {
      tocados.sort((a, b) => a.d - b.d);
      const empatados = tocados.filter((x) => x.d <= tocados[0].d + 2.5 / esc_);
      const k = empatados.findIndex((x) => x.id === st.sel);
      const elegido = empatados[(k + 1) % empatados.length];
      seleccionar(elegido.id, 'plano');
      if (empatados.length > 1) ctx.aviso(`Por ahí pasan ${empatados.length} cables juntos: tocá de nuevo para pasar al siguiente (${((k + 1) % empatados.length) + 1} de ${empatados.length}).`, '');
      return;
    }

    // 3) en vacío: cancela lo que se estaba haciendo
    if (st.origen) { st.origen = null; ctx.aviso('Cable cancelado.', ''); } else if (st.sel || st.foco) { st.sel = null; st.foco = null; }
    refrescar();
  }

  function tocarBorne(b) {
    st.foco = null;
    if (!st.origen) {
      if (!ctx.puedeEditar()) return;
      st.sel = null;
      st.origen = { item: b.item, borne: b.borne };
      refrescar();
      return;
    }
    if (st.origen.item === b.item && st.origen.borne === b.borne) { st.origen = null; refrescar(); return; }
    if (!ctx.puedeEditar()) return;
    const de = st.origen;
    const a = { item: b.item, borne: b.borne };
    let creado = null;
    try {
      S.cambiar((t) => {
        creado = nuevoCable(t, de, a, {}, S.catalogo());
        // si ya había un cable del mismo tipo en alguno de los dos bornes, el nuevo sigue con su sección, color y marca
        const toca = (c, x) => (c.de.item === x.item && c.de.borne === x.borne) || (c.a.item === x.item && c.a.borne === x.borne);
        const vecino = t.cables.find((c) => c && c !== creado && c.de && c.a && c.tipo === creado.tipo && (toca(c, de) || toca(c, a)));
        if (vecino) {
          if (Number(vecino.seccion) > 0) creado.seccion = Number(vecino.seccion);
          if (COLORES.some((x) => x.id === vecino.color)) creado.color = vecino.color;
          if (vecino.etiqueta) creado.etiqueta = vecino.etiqueta;
        }
      });
    } catch (err) {
      ctx.aviso((err && err.message) || 'No se pudo hacer ese cable.', 'justo');
      return; // el origen sigue marcado para probar con otro borne
    }
    if (!creado) return;
    st.origen = null;
    st.sel = creado.id;
    ctx.aviso(`Cable hecho: ${seccionTexto(creado.seccion)} mm², ${colorDe(creado.color).nombre.toLowerCase()}, ${tipoDe(creado.tipo).nombre.toLowerCase()}. Lo podés cambiar en la ficha.`, 'ok');
    refrescar();
    asegurarVisible(b.x, b.y);
  }

  function seleccionar(id, desde) {
    st.origen = null;
    st.foco = null;
    st.sel = id;
    refrescar();
    if (!id) return;
    if (desde === 'lista') mostrarCable(id);
    else if (ctx.ancha()) {
      const fila = $$('.cbl-fila', st.el.lista).find((b) => b.dataset.cable === id);
      if (fila && fila.scrollIntoView) fila.scrollIntoView({ block: 'nearest' });
    }
  }

  /** Vuelve a pintar lo que depende de lo elegido (no rehace el plano ni la lista). */
  function refrescar() {
    if (!st.raiz || !st.m || st.modo !== 'cables') return;
    if (filtroDeLoElegido()) aplicarFiltros();
    marcar();
    pintarEstado();
    pintarFicha();
  }

  // -------------------------------------------------------------------------
  // Botones
  // -------------------------------------------------------------------------
  function alClick(e) {
    const modo = e.target.closest('[data-modo]');
    if (modo) { cambiarModo(modo.dataset.modo); return; }
    const filtro = e.target.closest('[data-filtro]');
    if (filtro) {
      const id = filtro.dataset.filtro;
      st.filtros[id] = !st.filtros[id];
      const f = st.sel && st.m ? st.m.porId.get(st.sel) : null;
      if (f && st.filtros[f.cable.tipo] === false) st.sel = null;
      aplicarFiltros();
      refrescar();
      return;
    }
    const fila = e.target.closest('.cbl-fila');
    if (fila) { seleccionar(fila.dataset.cable, 'lista'); return; }
    const b = e.target.closest('[data-acc]');
    if (!b || b.disabled) return;
    const acc = b.dataset.acc;
    if (acc === 'acercar') ponerZoom(st.zoom * 1.5);
    else if (acc === 'alejar') ponerZoom(st.zoom / 1.5);
    else if (acc === 'ver-todo') { st.zoom = 1; ajustar(); st.el.lienzo.scrollLeft = 0; st.el.lienzo.scrollTop = 0; }
    else if (acc === 'cancelar-origen') { st.origen = null; refrescar(); }
    else if (acc === 'quitar-foco') { st.foco = null; refrescar(); }
    else if (acc === 'cerrar-ficha') { st.sel = null; refrescar(); }
    else if (acc === 'borrar-cable') borrarCable();
    else if (acc === 'proponer') dlgProponer();
    else if (acc === 'verificado') dlgVerificado();
    else if (acc === 'numerar') numerar();
    else if (acc === 'revisar') dlgRevisar();
    else if (acc === 'borrar-todos') dlgBorrarTodos();
    else if (acc === 'imprimir') imprimir();
    else if (acc === 'planilla') planilla();
    else if (acc === 'reintentar-diagrama') { st.diag = null; pintarDiagrama(); }
  }

  function borrarCable() {
    const id = st.sel;
    if (!id || !ctx.puedeEditar()) return;
    st.sel = null;
    S.cambiar((t) => { quitarCable(t, id); });
    ctx.aviso('Cable borrado. Si fue sin querer, tocá la flecha de deshacer de arriba.', '');
    refrescar();
  }

  function numerar() {
    if (!ctx.puedeEditar()) return;
    let n = 0;
    S.cambiar((t) => { n = numerarCables(t, S.catalogo()); });
    ctx.aviso(n ? `Listo: ${n === 1 ? 'se cambió la marca de 1 cable' : `se cambió la marca de ${n} cables`}. Los cables unidos entre sí llevan la misma.` : 'Ya estaban todos numerados: no cambió nada.', 'ok');
  }

  function dlgProponer() {
    if (!ctx.puedeEditar()) return;
    const t = S.tablero();
    const esEnfriador = !!(t.preseleccion && t.preseleccion.id === 'enfriador');
    const manuales = st.m ? st.m.lista.length - st.m.propuestos : 0;
    ctx.abrir('Cablear según la preselección', `
      <p>La app arma un cableado completo reconociendo cada aparato por su rótulo (GENERAL, SOP1, BOMBA 1, PLC 1…).</p>
      <p class="cbl-cartel"><b>Es una propuesta a verificar.</b> ${esc(NOTA_PROPUESTA)}</p>
      ${esEnfriador ? '' : '<p class="cbl-alerta">Este tablero no se armó con la preselección de enfriador: se va a cablear solo lo que se reconozca por los rótulos.</p>'}
      ${manuales ? `<p class="nota">Los ${manuales === 1 ? 'cable cargado' : `${manuales} cables cargados`} a mano no se tocan.</p>` : ''}
      <div class="campo"><label for="cblAsig">Entradas del PLC</label>
        <select id="cblAsig">${Object.keys(ASIGNACIONES_LOGO).map((k) => `<option value="${esc(k)}"${k === st.asignacion ? ' selected' : ''}>${esc(ASIGNACIONES_LOGO[k].nombre)}</option>`).join('')}</select>
        <p class="nota" style="margin-top:6px">“Propuesta de la app” es la que usa el programa de ejemplo de la pestaña LOGO.</p>
      </div>`,
    '<button value="cancelar">Cancelar</button><button type="button" class="primario" id="cblHacer">Cablear</button>',
    (d) => {
      d.querySelector('#cblHacer').addEventListener('click', () => {
        const campo = d.querySelector('#cblAsig');
        if (!campo) return; // el diálogo ya cambió (segundo toque sobre el mismo botón)
        const elegida = campo.value;
        st.asignacion = Object.prototype.hasOwnProperty.call(ASIGNACIONES_LOGO, elegida) ? elegida : 'propuesta';
        let r = null;
        st.sel = null; st.origen = null;
        S.cambiar((tt) => { r = cablearPreseleccion(tt, S.catalogo(), { asignacion: st.asignacion }); });
        if (!r) { ctx.cerrar(); return; }
        const partes = [];
        partes.push(r.agregados ? (r.agregados === 1 ? 'Se agregó 1 cable.' : `Se agregaron ${r.agregados} cables.`) : 'No se agregó ningún cable nuevo.');
        if (r.quitados) partes.push(r.quitados === 1 ? 'Se sacó 1 que ya no correspondía.' : `Se sacaron ${r.quitados} que ya no correspondían.`);
        if (r.ajustados) partes.push(r.ajustados === 1 ? 'Se agrandó la sección de 1.' : `Se agrandó la sección de ${r.ajustados}.`);
        ctx.abrir('Cableado propuesto', `
          <p><b>${esc(partes.join(' '))}</b></p>
          <p class="cbl-cartel"><b>Propuesta a verificar.</b> ${esc(r.nota)}</p>
          ${r.avisos.length ? `<h3>Avisos</h3><div class="avisos">${r.avisos.map((a) => `<div class="amarillo">${esc(a)}</div>`).join('')}</div>` : ''}
          <details class="cbl-supuestos"><summary>Qué se supuso para armarla (${r.supuestos.length})</summary><ol>${r.supuestos.map((s) => `<li>${esc(s)}</li>`).join('')}</ol></details>
          <p class="nota" style="margin-top:10px">Después tocá “Revisar” para buscar problemas, y “Ya lo verifiqué” cuando lo hayas controlado contra el tablero real.</p>`,
        '<button value="ok" class="primario">Entendido</button>');
      });
    });
  }

  function dlgVerificado() {
    if (!ctx.puedeEditar()) return;
    const n = st.m ? st.m.propuestos : 0;
    ctx.abrir('¿Ya lo verificaste?', `
      <p>Al confirmar se saca el cartel de “propuesta a verificar” de la pantalla y de lo impreso${n ? `, y ${n === 1 ? 'el cable propuesto pasa' : `los ${n} cables propuestos pasan`} a figurar como propios del taller` : ''}.</p>
      <p><b>Hacelo solo si controlaste el cableado cable por cable</b> contra el esquema o el tablero real.</p>`,
    '<button value="cancelar">Todavía no</button><button type="button" class="primario" id="cblSi">Sí, ya lo verifiqué</button>',
    (d) => {
      d.querySelector('#cblSi').addEventListener('click', () => {
        S.cambiar((t) => {
          t.cableadoPropuesto = false;
          (t.cables || []).forEach((c) => { if (c && c.propuesto) delete c.propuesto; });
        });
        ctx.cerrar();
        ctx.aviso('Listo: el cableado quedó como verificado por el taller.', 'ok');
      });
    });
  }

  function dlgRevisar() {
    const t = S.tablero();
    const problemas = revisarCableado(t, S.catalogo());
    const errores = problemas.filter((x) => x.nivel === 'error').length;
    const cuerpo = problemas.length ? `
      <p><b>${errores ? `${ctx.plural(errores, 'error', 'errores')} y ` : ''}${ctx.plural(problemas.length - errores, 'aviso', 'avisos')}.</b> <span class="nota">Tocá uno para verlo en el plano.</span></p>
      ${problemas.map((x, i) => `<button type="button" class="problema${x.nivel === 'error' ? ' pasado' : ''}" data-i="${i}"><i class="p ${x.nivel === 'error' ? 'pasado' : 'justo'}"></i><span><b>${esc(x.texto)}</b><span>${x.nivel === 'error' ? 'Error' : 'Aviso'}${x.cable ? ' · ver el cable' : x.item ? ' · ver el borne' : ''}</span></span></button>`).join('')}`
      : '<p><b>No se encontraron problemas.</b></p>';
    ctx.abrir('Revisión del cableado', `${cuerpo}
      <p class="nota" style="margin-top:10px">La revisión busca cortocircuitos, bornes con más de dos cables, aparatos cableados a medias, secciones chicas y colores mal usados. No reemplaza el control del profesional responsable.</p>`,
    '<button value="ok" class="primario">Cerrar</button>',
    (d) => {
      d.querySelectorAll('.problema').forEach((b) => b.addEventListener('click', () => {
        const x = problemas[Number(b.dataset.i)];
        ctx.cerrar();
        irAProblema(x);
      }));
    });
  }

  function irAProblema(x) {
    if (!x || !st.m) return;
    if (x.cable && st.m.porId.has(x.cable)) {
      const f = st.m.porId.get(x.cable);
      seleccionar(x.cable, 'lista');
      return;
    }
    const b = x.item ? (st.m.porClave.get(clave(x.item, x.borne)) || st.m.bornes.find((o) => o.item === x.item)) : null;
    if (!b) { ctx.aviso('Ese aparato no está ubicado en un riel: no se puede mostrar en el plano.', 'justo'); return; }
    st.sel = null; st.origen = null;
    st.foco = { item: b.item, borne: b.borne };
    refrescar();
    mostrar(b.x - 25, b.y - 25, b.x + 25, b.y + 25);
  }

  function dlgBorrarTodos() {
    if (!ctx.puedeEditar()) return;
    const total = st.m.lista.length;
    const prop = st.m.propuestos;
    const mixto = prop > 0 && prop < total;
    ctx.abrir('Borrar los cables', `
      <p><b>Este tablero tiene ${ctx.plural(total, 'cable', 'cables')}.</b>${mixto ? ` ${prop} son de la propuesta de la app y ${total - prop} ${total - prop === 1 ? 'está cargado' : 'están cargados'} a mano.` : ''}</p>
      <p class="nota">Los aparatos no se tocan. Si te arrepentís, se puede deshacer con la flecha de arriba.</p>`,
    `<button value="cancelar">Cancelar</button>${mixto ? '<button type="button" class="peligro" id="cblSoloProp">Borrar solo los propuestos</button>' : ''}<button type="button" class="peligro" id="cblTodos">Borrar todos</button>`,
    (d) => {
      const hacer = (fn, texto) => {
        st.sel = null; st.origen = null; st.foco = null;
        S.cambiar(fn);
        ctx.cerrar();
        ctx.aviso(texto, '');
      };
      d.querySelector('#cblTodos').addEventListener('click', () => hacer((t) => { t.cables = []; t.cableadoPropuesto = false; }, 'Se borraron todos los cables.'));
      const solo = d.querySelector('#cblSoloProp');
      if (solo) solo.addEventListener('click', () => hacer((t) => { quitarCablesPropuestos(t); }, 'Se borraron los cables propuestos. Los cargados a mano quedaron.'));
    });
  }

  // -------------------------------------------------------------------------
  // Impresión y planilla
  // -------------------------------------------------------------------------
  function imprimir() {
    const t = S.tablero();
    const m = st.m;
    if (!m || !m.lista.length) return;
    const sinLargo = m.lista.filter((f) => f.sinUbicar).length;
    const grupos = TIPOS_DE_CABLE.map((x) => ({ tipo: x, filas: m.lista.filter((f) => f.cable.tipo === x.id) })).filter((g) => g.filas.length);
    const otros = m.lista.filter((f) => !TIPOS_DE_CABLE.some((x) => x.id === f.cable.tipo));
    if (otros.length) grupos.push({ tipo: { id: 'otro', nombre: 'Otros' }, filas: otros });
    const html = `${ctx.encabezado(t, 'Lista de cableado')}
      <div class="cbl-imp">
      ${t.cableadoPropuesto ? `<p class="cbl-imp-cartel"><b>PROPUESTA A VERIFICAR.</b> ${esc(NOTA_PROPUESTA)}</p>` : ''}
      ${grupos.map((g) => `<h3>${esc(g.tipo.nombre)} · ${ctx.plural(g.filas.length, 'cable', 'cables')}</h3>
        <table class="bom"><thead><tr><th>Marca</th><th>Desde</th><th>Borne</th><th>Hasta</th><th>Borne</th><th class="num">Sección</th><th>Color</th><th class="num">Largo de corte</th><th>Hecho</th></tr></thead><tbody>
        ${g.filas.map((f) => `<tr><td><b>${esc(marcaDe(f.cable)) || '—'}</b>${f.cable.propuesto ? ' <small>(propuesto)</small>' : ''}</td><td>${esc(f.de.etiqueta)}</td><td>${esc(f.de.borne)}</td><td>${esc(f.a.etiqueta)}</td><td>${esc(f.a.borne)}</td><td class="num">${seccionTexto(f.cable.seccion)} mm²</td><td>${esc(colorDe(f.cable.color).nombre)}</td><td class="num">${f.sinUbicar ? 'sin largo' : mmTexto(f.largoCorte)}</td><td><span class="cbl-imp-casilla"></span></td></tr>`).join('')}
        </tbody></table>`).join('')}
      <h3>Cable a comprar · ${m.cantidad === 1 ? '1 tablero' : `${m.cantidad} tableros`}</h3>
      ${tablaResumen(m.resumen)}
      <p class="cbl-imp-nota">Los largos son aproximados: recorrido por el cablecanal más ${HOLGURA_POR_EXTREMO} mm por punta, redondeado a 10 mm. Comprá con margen.${sinLargo ? ` ${sinLargo === 1 ? 'Hay 1 cable sin largo' : `Hay ${sinLargo} cables sin largo`} (algún aparato sin ubicar en un riel): sus metros no están sumados.` : ''}</p>
      </div>`;
    ctx.imprimir(html);
  }

  function planilla() {
    const t = S.tablero();
    const m = st.m;
    if (!m || !m.lista.length) return;
    ctx.descargar(`${ctx.nombreArchivo(t)}-cableado.csv`, planillaDeCables(m.lista, m.resumen, { cantidad: m.cantidad, propuesto: !!t.cableadoPropuesto }), 'text/csv;charset=utf-8');
    ctx.aviso('Planilla bajada: se abre con Excel o con las planillas de Google.', 'ok');
  }

  // -------------------------------------------------------------------------
  // Diagrama (otro módulo, cargado recién cuando se pide)
  // -------------------------------------------------------------------------
  function cambiarModo(modo) {
    if (modo !== 'cables' && modo !== 'diagrama') return;
    if (modo === st.modo) return;
    if (st.modo === 'diagrama') frenarDiagrama();
    st.modo = modo;
    if (st.cont) pintar(st.cont);
  }

  function frenarDiagrama() {
    if (st.diag && st.diag.inst && st.diag.visible) {
      st.diag.visible = false;
      try { if (st.diag.inst.ocultar) st.diag.inst.ocultar(); } catch (e) { console.warn(e); }
    }
  }

  function sinDiagrama() {
    st.el.diagrama.innerHTML = `<div class="cbl-sin-diagrama">
      <p><b>El diagrama todavía no está disponible.</b></p>
      <p class="nota">La lista de cables y el plano funcionan igual.</p>
      <button type="button" class="chico" data-acc="reintentar-diagrama">Probar de nuevo</button>
    </div>`;
  }

  function pintarDiagrama() {
    const caja = st.el.diagrama;
    if (!st.diag) {
      const d = { inst: null, cargando: true, visible: false, fallo: false };
      st.diag = d;
      caja.innerHTML = '<p class="nota" style="padding:14px">Abriendo el diagrama…</p>';
      import('./diagrama.js').then((mod) => {
        if (typeof mod.crearDiagramas !== 'function') throw new Error('diagrama.js no exporta crearDiagramas');
        d.inst = mod.crearDiagramas(ctx);
      }).catch((e) => {
        console.warn('No se pudo cargar el diagrama', e);
        d.fallo = true;
      }).then(() => {
        d.cargando = false;
        if (st.diag !== d || !st.raiz) return;
        if (d.fallo) { sinDiagrama(); return; }
        caja.innerHTML = '';
        if (st.modo === 'diagrama' && !caja.hidden) pintarDiagrama();
      });
      return;
    }
    if (st.diag.cargando) return;
    if (st.diag.fallo || !st.diag.inst) { if (!caja.querySelector('.cbl-sin-diagrama')) sinDiagrama(); return; }
    try {
      st.diag.visible = true;
      st.diag.inst.pintar(caja);
    } catch (e) {
      console.warn('El diagrama falló al pintar', e);
      st.diag.fallo = true;
      sinDiagrama();
    }
  }

  function ocultar() {
    frenarDiagrama();
    if (st.origen) { st.origen = null; if (st.raiz && st.m && st.modo === 'cables') refrescar(); }
  }

  return { pintar, ocultar };
}
