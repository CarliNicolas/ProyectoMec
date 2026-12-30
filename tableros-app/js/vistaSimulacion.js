// Pantalla "Simular": el tablero completo funcionando. Plano con los cables pintados según la tensión que les llega,
// aparatos que se abren y cierran con un toque, condiciones de cada unidad y las cargas como luces grandes.
//
// Nunca modifica el tablero guardado: todo lo que se toca acá vive en el simulador (js/simulador.js) y se pierde
// al reiniciar. Es una simulación simplificada: no reemplaza la prueba con el tablero real.
import * as S from './store.js';
import { evaluar } from './layout.js';
import { crearVista2D } from './vista2d.js';
import { rutaDeCable, NOTA_PROPUESTA } from './cableado.js';
import { bornesDe } from './bornes.js';
import { AVISO_A_VERIFICAR, AVISO_GRABAR } from './logo/bloques.js';
import { crearSimuladorTablero, CARTEL_SIMULACION } from './simulador.js';

const NS = 'http://www.w3.org/2000/svg';
const VELOCIDADES = [1, 10, 60, 600];
const LETRA = { L1: 'R', L2: 'S', L3: 'T', N: 'N' };
const NOMBRE_CLASE = {
  interruptor: 'Térmica', diferencial: 'Diferencial', guardamotor: 'Guardamotor', contactor: 'Contactor', rele: 'Relé',
  logo: 'LOGO!', distribuidor: 'Bloque de distribución', paso: 'Bornes', control: 'Controlador', otro: 'Aparato',
};
const TOQUE_PX = 24; // un toque cerca de un aparato chico también vale

function svgEl(tag, attrs = {}, texto = null) {
  const e = document.createElementNS(NS, tag);
  Object.keys(attrs).forEach((k) => { if (attrs[k] != null) e.setAttribute(k, attrs[k]); });
  if (texto != null) e.textContent = texto;
  return e;
}
const dos = (v) => String(v).padStart(2, '0');
function reloj(ms) {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 3600)}:${dos(Math.floor(s / 60) % 60)}:${dos(s % 60)}`;
}
function falta(ms) {
  const s = Math.ceil(ms / 1000);
  if (s < 60) return `${s} s`;
  if (s < 3600) return `${Math.floor(s / 60)} min ${dos(s % 60)} s`;
  return `${Math.floor(s / 3600)} h ${dos(Math.floor(s / 60) % 60)} min`;
}
const ponerTexto = (el, txt) => { if (el && el.textContent !== txt) el.textContent = txt; };
const ponerClase = (el, clase, si) => { if (el && el.classList.contains(clase) !== !!si) el.classList.toggle(clase, !!si); };
const ponerAttr = (el, nombre, valor) => { if (el && el.getAttribute(nombre) !== valor) el.setAttribute(nombre, valor); };

export function crearSimulacion(ctx) {
  const { esc } = ctx;
  const st = { corriendo: true, velocidad: 1, zoom: 1, sel: null };
  let raiz = null; // esqueleto de la pantalla (uno por contenedor)
  let r = {}; // partes del esqueleto
  let vista2d = null;
  let sim = null;
  let firma = null; // todo el tablero: si cambia hay que volver a dibujar el plano
  let firmaCircuito = null; // lo que cambia el circuito: si cambia, la simulación empieza de nuevo
  let t = null;
  let cat = null;
  let ev = null;
  let visible = false;
  let cuadroPedido = 0;
  let ultimoCuadro = 0;
  let partes = null; // lo que se actualiza en cada cuadro
  let ubic = new Map(); // id -> { x, y, w, h } en mm

  // ------------------------------------------------------------------
  // Esqueleto (una sola vez por contenedor)
  // ------------------------------------------------------------------
  function armarEsqueleto(cont) {
    cont.innerHTML = `
      <div class="simt">
        <div class="simt-cabeza">
          <p class="simt-cartel" role="note"><b>Ojo:</b> ${esc(CARTEL_SIMULACION)}</p>
          <div class="simt-barra">
            <button type="button" class="primario simt-jugar" data-acc="jugar">⏸ Pausa</button>
            <button type="button" class="simt-reiniciar" data-acc="reiniciar" title="Volver todo al principio">↺ <span>Reiniciar</span></button>
            <div class="simt-vel" role="group" aria-label="Velocidad">
              ${VELOCIDADES.map((v) => `<button type="button" class="chico" data-acc="vel" data-v="${v}" aria-pressed="false" title="${v === 1 ? 'Tiempo real' : `${v} veces más rápido`}">×${v}</button>`).join('')}
            </div>
            <div class="simt-reloj" title="Tiempo simulado (horas:minutos:segundos)"><span class="simt-reloj-t">0:00:00</span><small class="simt-reloj-e">en pausa</small></div>
          </div>
        </div>
        <div class="simt-notas"></div>
        <div class="simt-vacio" hidden></div>
        <div class="simt-cuerpo">
          <section class="simt-col-plano" aria-label="Plano con tensión">
            <div class="simt-herr">
              <div class="simt-zoom">
                <button type="button" class="chico" data-acc="zoom" data-z="menos" aria-label="Alejar">−</button>
                <button type="button" class="chico" data-acc="zoom" data-z="todo">Ver todo</button>
                <button type="button" class="chico" data-acc="zoom" data-z="mas" aria-label="Acercar">+</button>
              </div>
              <div class="simt-leyenda" aria-label="Colores de los cables">
                <span><i class="simt-l L1"></i>R</span><span><i class="simt-l L2"></i>S</span><span><i class="simt-l L3"></i>T</span><span><i class="simt-l N"></i>N</span><span><i class="simt-l sin"></i>sin tensión</span>
              </div>
            </div>
            <div class="simt-lienzo"><svg class="simt-svg" xmlns="${NS}" role="img" aria-label="Plano del tablero con la tensión de cada cable"></svg></div>
            <div class="simt-detalle"></div>
          </section>
          <section class="simt-col-panel" aria-label="Condiciones y cargas">
            <div class="simt-panel"></div>
            <div class="simt-avisos avisos"></div>
          </section>
        </div>
      </div>`;
    raiz = cont.querySelector('.simt');
    const q = (s) => raiz.querySelector(s);
    r = {
      jugar: q('.simt-jugar'), relojT: q('.simt-reloj-t'), relojE: q('.simt-reloj-e'), vel: [...raiz.querySelectorAll('[data-acc="vel"]')],
      vacio: q('.simt-vacio'), cuerpo: q('.simt-cuerpo'), lienzo: q('.simt-lienzo'), svg: q('.simt-svg'), detalle: q('.simt-detalle'),
      notas: q('.simt-notas'), panel: q('.simt-panel'), avisos: q('.simt-avisos'),
    };
    vista2d = crearVista2D(r.svg, { alSeleccionar: () => {}, alSoltar: () => {}, esBandeja: () => false, estaBloqueado: () => true });
    raiz.addEventListener('click', alTocar);
    r.svg.addEventListener('click', alTocarPlano);
    window.addEventListener('resize', () => { if (visible && raiz && raiz.isConnected) ajustarAncho(); });
    firma = null; // el plano hay que dibujarlo en este contenedor
    firmaCircuito = null;
  }

  // ------------------------------------------------------------------
  // Tablero nuevo o cambiado: simulador nuevo, plano y panel de cero
  // ------------------------------------------------------------------
  function armarTodo() {
    sim = crearSimuladorTablero(t, cat);
    ev = evaluar(t, cat);
    const e = sim.estado();
    if (st.sel && !e.aparatos[st.sel]) st.sel = null;
    partes = { cables: [], aparatos: [], llaves: [], luces: [], logos: [], avisos: '', detalle: '', seleccion: null };
    armarPlano(e);
    armarNotas(e);
    armarPanel(e);
  }

  /** Cambió algo que no toca el circuito (un nombre, un aparato corrido, una marca de armado): plano nuevo, simulación igual. */
  function redibujarPlano() {
    ev = evaluar(t, cat);
    const e = sim.estado();
    partes.cables = [];
    partes.aparatos = [];
    partes.luces.forEach((l) => { l.plano = null; });
    armarPlano(e);
    armarNotas(e);
  }

  /** Lo que define el circuito: aparatos, cables (de dónde a dónde), programa del LOGO! y catálogo. */
  function firmaDelCircuito(catTxt) {
    const cables = (Array.isArray(t.cables) ? t.cables : []).map((c) => (c && c.de && c.a ? [c.de.item, c.de.borne, c.a.item, c.a.borne] : null));
    return `${JSON.stringify([t.items, cables, t.logo])}\u0001${catTxt}`;
  }

  function armarPlano(e) {
    vista2d.dibujar(t, ev, null, { cotas: false });
    ajustarAncho();
    ubic = new Map();
    ev.rieles.forEach((riel) => {
      if (!riel || !riel.geo || !Array.isArray(riel.items)) return;
      riel.items.forEach((x) => { ubic.set(x.id, { x: riel.geo.x0 + x.x, y: riel.geo.yCentro - x.alto / 2, w: x.ancho, h: x.alto, comp: x.comp, it: x.it }); });
    });
    r.svg.querySelectorAll('.ap').forEach((g) => { const a = e.aparatos[g.getAttribute('data-id')]; if (a && a.accionable) g.classList.add('simt-toca'); });

    const capa = svgEl('g', { class: 'simt-capa', 'pointer-events': 'none' });
    // cables
    const gc = svgEl('g', { class: 'simt-cables', 'pointer-events': 'none' });
    (Array.isArray(t.cables) ? t.cables : []).forEach((cable) => {
      if (!cable || !cable.de || !cable.a) return;
      let ruta = null;
      try { ruta = rutaDeCable(t, ev, cat, cable); } catch (err) { ruta = null; }
      if (!ruta || !ruta.puntos || ruta.puntos.length < 2) return;
      const el = svgEl('polyline', { points: ruta.puntos.map((p) => `${p[0]},${p[1]}`).join(' '), class: 'simt-c' });
      gc.appendChild(el);
      partes.cables.push({ el, item: cable.de.item, borne: cable.de.borne, ult: null });
    });
    // los cables van por debajo de los rieles y de los aparatos: se ven en los canales y llegando a cada borne
    const primerRiel = r.svg.querySelector('rect.riel');
    if (primerRiel) r.svg.insertBefore(gc, primerRiel); else capa.appendChild(gc);

    // marcas sobre cada aparato
    ubic.forEach((u, id) => {
      const a = e.aparatos[id];
      if (!a) return;
      const g = svgEl('g', { transform: `translate(${u.x} ${u.y})`, class: `simt-ap simt-${a.papel}` });
      const p = { id, g, papel: a.papel, ult: '' };
      if (a.papel === 'proteccion' || a.papel === 'fuente' || a.condicion !== null) {
        // palanca: verde con "I" = deja pasar, roja con "O" = corta
        const lado = Math.max(7, Math.min(13, u.w * 0.8));
        p.marco = g.appendChild(svgEl('rect', { x: -1, y: -1, width: u.w + 2, height: u.h + 2, rx: 2, class: 'simt-marco' }));
        p.palanca = g.appendChild(svgEl('rect', { x: u.w / 2 - lado / 2, y: u.h * 0.34 - lado / 2, width: lado, height: lado, rx: lado * 0.22, class: 'simt-palanca' }));
        p.letra = g.appendChild(svgEl('text', { x: u.w / 2, y: u.h * 0.34, 'font-size': lado * 0.78, class: 'simt-letra' }, 'I'));
      } else if (a.papel === 'bobina') {
        p.marco = g.appendChild(svgEl('rect', { x: -1, y: -1, width: u.w + 2, height: u.h + 2, rx: 2, class: 'simt-marco' }));
        const rr = Math.max(4, Math.min(7, u.w * 0.2));
        p.palanca = g.appendChild(svgEl('circle', { cx: u.w / 2, cy: u.h * 0.3, r: rr, class: 'simt-palanca' }));
        p.letra = g.appendChild(svgEl('text', { x: u.w / 2, y: u.h * 0.3, 'font-size': rr * 1.25, class: 'simt-letra' }, 'O'));
      } else if (a.papel === 'logo') {
        p.velo = g.appendChild(svgEl('rect', { x: 0, y: 0, width: u.w, height: u.h, rx: 1.5, class: 'simt-velo' }));
        p.puntos = {};
        const bornes = bornesDe(u.comp, u.it);
        const rr = Math.max(1.8, Math.min(3.2, u.w / 26));
        bornes.forEach((b) => {
          const esI = /^I\d$/.test(b.id);
          const mq = /^Q(\d)\.2$/.exec(b.id);
          if (!esI && !mq) return;
          const clave = esI ? b.id : `Q${mq[1]}`;
          const cx = b.x * u.w - (mq ? rr * 1.6 : 0);
          const cy = esI ? rr + 2.5 : u.h - rr - 2.5;
          p.puntos[clave] = g.appendChild(svgEl('circle', { cx, cy, r: rr, class: `simt-punto ${esI ? 'ent' : 'sal'}` }));
        });
      }
      if (p.marco || p.velo) { capa.appendChild(g); partes.aparatos.push(p); }
    });

    // luces sobre las borneras: una por carga
    e.cargas.forEach((c, i) => {
      const u = ubic.get(c.item);
      if (!u) return;
      const bornes = bornesDe(u.comp, u.it);
      const ids = { soplador: ['2'], bomba: ['5', '6'], drenaje: ['8'], alarma: ['3', '4'], motor: ['V'] }[c.tipo] || [];
      const xs = ids.map((id) => bornes.find((b) => b.id === id)).filter(Boolean).map((b) => b.x * u.w);
      if (!xs.length) return;
      const cx = u.x + xs.reduce((s, v) => s + v, 0) / xs.length;
      const rr = Math.max(3, Math.min(5.5, u.w / 12));
      const el = svgEl('circle', { cx, cy: u.y + u.h * 0.3, r: rr, class: `simt-foco ${c.tipo}` });
      capa.appendChild(el);
      const ya = partes.luces.find((x) => x.i === i);
      if (ya) ya.plano = el; else partes.luces.push({ plano: el, i });
    });

    partes.seleccion = capa.appendChild(svgEl('rect', { class: 'simt-sel', rx: 3, visibility: 'hidden' }));
    r.svg.appendChild(capa);
  }

  function armarNotas(e) {
    const titulos = [];
    const textos = [];
    const propuesto = !!t.cableadoPropuesto || (Array.isArray(t.cables) && t.cables.some((c) => c && c.propuesto === true));
    if (propuesto) {
      titulos.push('cableado propuesto');
      textos.push(`<p><b>Cableado propuesto.</b> ${esc(NOTA_PROPUESTA)}</p>`);
    }
    const hayLogo = Object.keys(e.logos).length > 0;
    if (hayLogo && (e.programa.ejemplo || e.programa.origen === 'ejemplo')) {
      const porque = e.programa.error ? `El programa guardado no se pudo usar (${esc(e.programa.error)}), así que se usa el de ejemplo.` : e.programa.origen === 'ejemplo' ? 'Este tablero no tiene un programa cargado: se usa el de ejemplo.' : 'El programa cargado es el de ejemplo.';
      titulos.push('programa de ejemplo');
      textos.push(`<p><b>Programa de ejemplo del LOGO!.</b> ${porque} ${esc(AVISO_A_VERIFICAR)}</p>`);
    }
    if (hayLogo) textos.push(`<p><b>El programa no se graba en el LOGO! desde acá.</b> ${esc(AVISO_GRABAR)} Se simula acá y se copia a mano en LOGO!Soft Comfort.</p>`);
    if (!textos.length) { r.notas.innerHTML = ''; return; }
    const titulo = titulos.length ? `${titulos.join(' y ')}` : '';
    r.notas.innerHTML = `<details class="simt-nota${titulos.length ? '' : ' simt-gris'}">
      <summary>${titulos.length ? `<span class="insignia">PROPUESTA A VERIFICAR</span> <span class="simt-nota-t">${esc(titulo.charAt(0).toUpperCase() + titulo.slice(1))}</span>` : '<span class="simt-nota-t">Sobre el programa del LOGO!</span>'} <span class="simt-nota-mas">ver</span></summary>
      ${textos.join('')}</details>`;
  }

  /** Ancho del plano: en el celular ocupa el ancho; en pantalla ancha entra entero en el alto que hay. Después, el zoom. */
  function ajustarAncho() {
    if (!r.svg) return;
    let ancho = `${st.zoom * 100}%`;
    const vb = r.svg.viewBox && r.svg.viewBox.baseVal;
    const l = r.lienzo;
    if (vb && vb.width > 0 && vb.height > 0 && l.clientHeight > 120 && window.matchMedia('(min-width: 1000px)').matches) {
      const libreAncho = l.clientWidth - 12;
      const base = Math.max(240, Math.min(libreAncho, ((l.clientHeight - 12) * vb.width) / vb.height));
      ancho = `${Math.round(base * st.zoom)}px`;
    }
    if (r.svg.style.width !== ancho) r.svg.style.width = ancho;
  }

  // --- piezas del panel ---
  const luzHTML = (i, c) => `<div class="simt-luz ${esc(c.tipo)}" data-luz="${i}"><i aria-hidden="true"></i><span class="simt-luz-n">${esc(c.unidad > 0 && c.tipo !== 'motor' ? c.nombre.replace(/\s\d+$/, '') : c.nombre)}</span><b class="simt-luz-e">—</b></div>`;
  const llaveHTML = (clave, nombre, ayuda = '') => `<button type="button" class="simt-llave" data-llave="${esc(clave)}" aria-pressed="false"${ayuda ? ` title="${esc(ayuda)}"` : ''}><span>${esc(nombre)}</span><b>NO</b></button>`;

  function armarPanel(e) {
    const html = [];
    const llaves = []; // { clave, valor(e), alTocar(), si, no, alerta }
    const enUnidad = new Set();
    const cargasDe = (u) => e.cargas.map((c, i) => ({ c, i })).filter((x) => x.c.unidad === u && x.c.tipo !== 'alarma' && x.c.tipo !== 'motor');
    const alarma = e.cargas.map((c, i) => ({ c, i })).filter((x) => x.c.tipo === 'alarma');
    const logoIds = Object.keys(e.logos);

    // --- general ---
    const gen = [];
    // marcha: el Shelly o, si no hay, la entrada "marcha" de cada LOGO! que quedó sin cable
    const marchaSuelta = logoIds.map((id) => {
      const l = e.logos[id];
      const ent = l.sueltas.find((x) => /marcha/i.test(l.nombres[x] || ''));
      return ent ? { id, ent } : null;
    }).filter(Boolean);
    let notaMarcha = '';
    if (e.comunes.marcha) {
      llaves.push({ clave: 'marcha', valor: (x) => x.aparatos[e.comunes.marcha].condicion === true, alTocar: () => sim.accionar(e.comunes.marcha) });
      gen.push(llaveHTML('marcha', 'Marcha', 'La orden de marcha (contacto del Shelly)'));
    } else if (marchaSuelta.length) {
      llaves.push({
        clave: 'marcha',
        valor: (x) => marchaSuelta.every((m) => x.logos[m.id].forzadas[m.ent] === true),
        alTocar: () => { const v = !marchaSuelta.every((m) => sim.estado().logos[m.id].forzadas[m.ent] === true); marchaSuelta.forEach((m) => sim.fijarControl(m.id, { [m.ent]: v })); },
      });
      gen.push(llaveHTML('marcha', 'Marcha'));
      notaMarcha = `<p class="nota simt-chica">La marcha no tiene cable (no hay Shelly ni llave): acá se prende directo la entrada ${esc(marchaSuelta[0].ent)} de cada LOGO!.</p>`;
    }
    if (e.comunes.frio) {
      llaves.push({ clave: 'frio', valor: (x) => x.aparatos[e.comunes.frio].condicion === true, alTocar: () => sim.accionar(e.comunes.frio) });
      gen.push(llaveHTML('frio', 'Pide frío', 'El controlador de temperatura pide frío'));
    }
    if (gen.length || alarma.length) {
      html.push(`<div class="simt-tarjeta"><h3>Todo el tablero</h3>
        ${gen.length ? `<div class="simt-llaves">${gen.join('')}</div>` : ''}${notaMarcha}
        ${alarma.length ? `<div class="simt-luces">${alarma.map((x) => luzHTML(x.i, x.c)).join('')}</div>` : ''}</div>`);
    }

    // --- unidades ---
    e.unidades.forEach((u) => {
      const cs = cargasDe(u.numero);
      const ll = [];
      if (u.nivel) {
        enUnidad.add(u.nivel);
        llaves.push({ clave: `nivel${u.numero}`, valor: (x) => x.aparatos[u.nivel].condicion === true, alTocar: () => sim.accionar(u.nivel) });
        ll.push(llaveHTML(`nivel${u.numero}`, 'Hay agua', 'El controlador de nivel ve agua en la batea'));
      }
      if (u.guardamotor) {
        llaves.push({ clave: `falla${u.numero}`, valor: (x) => x.aparatos[u.guardamotor].cerrado === false, alTocar: () => sim.accionar(u.guardamotor), alerta: true });
        ll.push(llaveHTML(`falla${u.numero}`, 'Falla del soplador', 'Salta el guardamotor del soplador'));
      }
      let plc = '';
      if (u.logo && e.logos[u.logo]) {
        const l = e.logos[u.logo];
        const chipI = Object.keys(l.entradas).map((id) => {
          const suelta = l.sueltas.includes(id);
          const nombre = l.nombres[id] || '';
          return `<button type="button" class="simt-chip ent${suelta ? ' suelta' : ''}" data-chip="${esc(id)}" ${suelta ? `data-acc="entrada" data-id="${esc(u.logo)}" data-e="${esc(id)}"` : 'tabindex="-1" aria-disabled="true"'} title="${esc(`${id}${nombre ? ` · ${nombre}` : ''}${suelta ? ' · sin cable: tocá para prenderla a mano' : ''}`)}">${esc(id)}</button>`;
        }).join('');
        const chipQ = Object.keys(l.salidas).map((id) => `<span class="simt-chip sal" data-chip="${esc(id)}" title="${esc(`${id}${l.nombres[id] ? ` · ${l.nombres[id]}` : ''}`)}">${esc(id)}</span>`).join('');
        plc = `<div class="simt-plc" data-logo="${esc(u.logo)}">
          <div class="simt-plc-t"><b>${esc(l.nombre)}</b> <span class="simt-plc-e nota">—</span></div>
          <div class="simt-chips">${chipI}</div>
          <div class="simt-chips">${chipQ}<span class="simt-plc-tiempos nota"></span></div>
        </div>`;
      }
      html.push(`<div class="simt-tarjeta"><h3>Unidad ${u.numero}</h3>
        ${cs.length ? `<div class="simt-luces">${cs.map((x) => luzHTML(x.i, x.c)).join('')}</div>` : ''}
        ${ll.length ? `<div class="simt-llaves">${ll.join('')}</div>` : ''}${plc}</div>`);
    });

    // --- cargas que no son de una unidad (motores sueltos) ---
    const numeros = new Set(e.unidades.map((u) => u.numero));
    const otras = e.cargas.map((c, i) => ({ c, i })).filter((x) => x.c.tipo === 'motor' || (x.c.tipo !== 'alarma' && !numeros.has(x.c.unidad)));
    if (otras.length) html.push(`<div class="simt-tarjeta simt-ancha"><h3>Cargas</h3><div class="simt-luces">${otras.map((x) => luzHTML(x.i, x.c)).join('')}</div></div>`);

    // --- todo lo que se acciona con la mano, también sin tocar el plano ---
    const prot = [];
    const cond = [];
    const fuentes = [];
    Object.keys(e.aparatos).forEach((id) => {
      const a = e.aparatos[id];
      if (!a.accionable) return;
      if (a.papel === 'proteccion') {
        llaves.push({ clave: `ap-${id}`, valor: (x) => x.aparatos[id].cerrado === true, alTocar: () => sim.accionar(id), si: 'CERRADO', no: 'ABIERTO', alReves: true });
        prot.push(llaveHTML(`ap-${id}`, a.nombre, NOMBRE_CLASE[a.clase] || ''));
      } else if (a.papel === 'fuente') {
        llaves.push({ clave: `ap-${id}`, valor: (x) => x.aparatos[id].cerrado === true, alTocar: () => sim.accionar(id), si: 'HAY', no: 'FALTA', alReves: true });
        fuentes.push(llaveHTML(`ap-${id}`, `Acometida ${a.nombre}`));
      } else if (id !== e.comunes.marcha && id !== e.comunes.frio && !enUnidad.has(id)) {
        llaves.push({ clave: `ap-${id}`, valor: (x) => x.aparatos[id].condicion === true, alTocar: () => sim.accionar(id), alReves: a.papel === 'protector' });
        cond.push(llaveHTML(`ap-${id}`, `${a.nombre}: ${a.nombreCondicion.toLowerCase()}`));
      }
    });
    if (prot.length || fuentes.length || cond.length) {
      html.push(`<details class="simt-tarjeta simt-ancha simt-manual"${prot.length + fuentes.length + cond.length <= 8 ? ' open' : ''}>
        <summary><h3>Protecciones y acometida</h3><span class="nota">abrir o cerrar a mano</span></summary>
        ${prot.length ? `<div class="simt-llaves">${prot.join('')}</div>` : ''}
        ${cond.length ? `<div class="simt-llaves">${cond.join('')}</div>` : ''}
        ${fuentes.length ? `<div class="simt-llaves">${fuentes.join('')}</div>` : ''}</details>`);
    }

    r.panel.innerHTML = html.join('');
    llaves.forEach((ll) => {
      ll.el = r.panel.querySelector(`[data-llave="${CSS.escape(ll.clave)}"]`);
      if (ll.el) { ll.b = ll.el.querySelector('b'); partes.llaves.push(ll); }
    });
    partes.luces.forEach((l) => { l.panel = null; });
    r.panel.querySelectorAll('[data-luz]').forEach((el) => {
      const i = Number(el.getAttribute('data-luz'));
      let l = partes.luces.find((x) => x.i === i);
      if (!l) { l = { plano: null, i }; partes.luces.push(l); }
      l.panel = el;
      l.estado = el.querySelector('.simt-luz-e');
    });
    r.panel.querySelectorAll('[data-logo]').forEach((el) => {
      const chips = {};
      el.querySelectorAll('[data-chip]').forEach((c) => { chips[c.getAttribute('data-chip')] = c; });
      partes.logos.push({ id: el.getAttribute('data-logo'), el, chips, estado: el.querySelector('.simt-plc-e'), tiempos: el.querySelector('.simt-plc-tiempos') });
    });
  }

  // ------------------------------------------------------------------
  // Actualizar por partes (en cada cuadro y después de cada toque)
  // ------------------------------------------------------------------
  function textoCarga(c) {
    if (c.tipo === 'drenaje') return c.encendida ? 'ABIERTO' : c.detalle === 'cerrado' ? 'cerrado' : 'sin tensión';
    if (c.tipo === 'alarma') return c.encendida ? 'ACTIVA' : 'apagada';
    if (c.encendida) return 'EN MARCHA';
    return c.problema ? 'NO ANDA' : 'parado';
  }

  function estadoDe(a, id, e) {
    switch (a.papel) {
      case 'proteccion': return a.cerrado ? 'Cerrado: deja pasar.' : 'ABIERTO: corta.';
      case 'fuente': return a.cerrado ? 'Con tensión.' : 'CORTADO: no llega tensión por este borne.';
      case 'bobina': return a.bobina ? 'Bobina con tensión: cerrado.' : 'Bobina sin tensión: abierto.';
      case 'logo': {
        const l = e.logos[id];
        if (!l.alimentado) return 'Apagado: no le llega alimentación.';
        const lista = (o) => Object.keys(o).filter((k) => o[k]).join(', ') || 'ninguna';
        return `Prendido. Entradas con señal: ${lista(l.entradas)}. Salidas cerradas: ${lista(l.salidas)}.`;
      }
      case 'fases': return a.activo ? 'Fases bien: contacto cerrado.' : 'Falta alguna fase o el neutro: contacto abierto.';
      case 'paso': case 'otro': return '';
      default:
        if (a.condicion === null) return '';
        return `${a.nombreCondicion}: ${a.condicion ? 'SÍ' : 'NO'}${a.alimentado === false ? ' · sin alimentación, su contacto no actúa' : ''}.`;
    }
  }

  function pintarDetalle(e) {
    let html = '<p class="nota simt-chica">Tocá una térmica, el diferencial o un guardamotor en el plano para abrirlo o cerrarlo. Tocá cualquier otro aparato para ver cómo está.</p>';
    const a = st.sel ? e.aparatos[st.sel] : null;
    if (a) {
      const tn = e.tension[st.sel] || {};
      const bornes = Object.keys(tn);
      const con = bornes.filter((b) => tn[b]);
      const boton = a.accionable
        ? `<button type="button" class="simt-accion" data-acc="item" data-id="${esc(st.sel)}">${a.papel === 'proteccion' ? (a.cerrado ? 'Abrir' : 'Cerrar') : a.papel === 'fuente' ? (a.cerrado ? 'Cortar' : 'Reponer') : 'Cambiar'}</button>` : '';
      html = `<div class="simt-det"><div class="simt-det-t"><b>${esc(a.nombre)}</b> <span class="nota">${esc(NOMBRE_CLASE[a.clase] || '')}</span><br><span>${esc(estadoDe(a, st.sel, e))}</span></div>${boton}</div>
        <p class="nota simt-chica">${con.length ? `Bornes con tensión: ${con.map((b) => `${esc(b)} <b class="simt-t ${tn[b]}">${LETRA[tn[b]]}</b>`).join(' · ')}` : 'Ningún borne con tensión.'}</p>`;
    }
    if (html !== partes.detalle) { partes.detalle = html; r.detalle.innerHTML = html; }
    const u = st.sel ? ubic.get(st.sel) : null;
    const s = partes.seleccion;
    if (s) {
      if (u) {
        ponerAttr(s, 'x', String(u.x - 3)); ponerAttr(s, 'y', String(u.y - 3)); ponerAttr(s, 'width', String(u.w + 6)); ponerAttr(s, 'height', String(u.h + 6));
        ponerAttr(s, 'visibility', 'visible');
      } else ponerAttr(s, 'visibility', 'hidden');
    }
  }

  function actualizar() {
    if (!sim || !partes) return;
    const e = sim.estado();
    // barra
    ponerTexto(r.relojT, reloj(e.tiempo));
    ponerTexto(r.relojE, st.corriendo ? (st.velocidad === 1 ? 'tiempo real' : `rápido ×${st.velocidad}`) : 'en pausa');
    ponerTexto(r.jugar, st.corriendo ? '⏸ Pausa' : '▶ Simular');
    ponerClase(raiz, 'simt-pausada', !st.corriendo);
    r.vel.forEach((b) => ponerAttr(b, 'aria-pressed', String(Number(b.dataset.v) === st.velocidad)));
    // cables
    partes.cables.forEach((c) => {
      const tn = (e.tension[c.item] && e.tension[c.item][c.borne]) || '';
      if (tn !== c.ult) { c.ult = tn; c.el.setAttribute('class', tn ? `simt-c ${tn}` : 'simt-c'); }
    });
    // aparatos del plano
    partes.aparatos.forEach((p) => {
      const a = e.aparatos[p.id];
      if (!a) return;
      if (p.papel === 'logo') {
        const l = e.logos[p.id];
        const clave = `${l.alimentado ? 1 : 0}${Object.keys(p.puntos).map((k) => ((k[0] === 'I' ? l.entradas[k] : l.salidas[k]) ? 1 : 0)).join('')}`;
        if (clave === p.ult) return;
        p.ult = clave;
        ponerClase(p.g, 'apagado', !l.alimentado);
        Object.keys(p.puntos).forEach((k) => ponerClase(p.puntos[k], 'on', k[0] === 'I' ? l.entradas[k] : l.salidas[k]));
        return;
      }
      const si = p.papel === 'bobina' ? a.bobina === true : p.papel === 'proteccion' || p.papel === 'fuente' ? a.cerrado === true : a.condicion === true;
      const clave = `${si ? 1 : 0}${a.alimentado === false ? 'x' : ''}`;
      if (clave === p.ult) return;
      p.ult = clave;
      ponerClase(p.g, 'on', si);
      ponerClase(p.g, 'sin-alim', a.alimentado === false && p.papel !== 'bobina');
      ponerTexto(p.letra, si ? 'I' : 'O');
    });
    // cargas
    partes.luces.forEach((l) => {
      const c = e.cargas[l.i];
      if (!c) return;
      if (l.plano) ponerClase(l.plano, 'on', c.encendida);
      if (l.panel) {
        ponerClase(l.panel, 'on', c.encendida);
        ponerClase(l.panel, 'mal', !c.encendida && c.problema);
        ponerTexto(l.estado, textoCarga(c));
      }
    });
    // llaves
    partes.llaves.forEach((ll) => {
      const v = !!ll.valor(e);
      ponerAttr(ll.el, 'aria-pressed', String(v));
      ponerTexto(ll.b, v ? ll.si || 'SÍ' : ll.no || 'NO');
      ponerClase(ll.el, 'alerta', ll.alerta ? v : ll.alReves ? !v : false);
    });
    // LOGO!
    partes.logos.forEach((p) => {
      const l = e.logos[p.id];
      if (!l) return;
      ponerClase(p.el, 'apagado', !l.alimentado);
      ponerTexto(p.estado, l.alimentado ? 'prendido' : 'apagado: sin alimentación');
      Object.keys(p.chips).forEach((k) => {
        const on = k[0] === 'I' ? l.entradas[k] : l.salidas[k];
        ponerClase(p.chips[k], 'on', on);
        if (k[0] === 'I' && l.sueltas.includes(k)) ponerAttr(p.chips[k], 'aria-pressed', String(!!on));
      });
      const ts = [...l.tiempos].sort((a, b) => a.restante - b.restante).slice(0, 2).map((x) => `${x.nota || x.bloque}: faltan ${falta(x.restante)}`).join(' · ');
      ponerTexto(p.tiempos, ts);
    });
    // avisos
    const graves = e.avisos.filter((a) => !/EJEMPLO|programa de ejemplo/.test(a));
    const clave = graves.join('\n');
    if (clave !== partes.avisos) {
      partes.avisos = clave;
      r.avisos.innerHTML = graves.map((a) => `<div${/Cortocircuito|estabiliza/.test(a) ? '' : ' class="amarillo"'}>${esc(a)}</div>`).join('');
    }
    pintarDetalle(e);
  }

  // ------------------------------------------------------------------
  // Reloj de la simulación
  // ------------------------------------------------------------------
  function cuadro(ahora) {
    cuadroPedido = 0;
    if (!visible || !st.corriendo || !sim) return;
    const real = ultimoCuadro ? Math.min(250, Math.max(0, ahora - ultimoCuadro)) : 0;
    ultimoCuadro = ahora;
    sim.paso(real * st.velocidad);
    actualizar();
    cuadroPedido = requestAnimationFrame(cuadro);
  }
  function arrancarReloj() {
    if (cuadroPedido || !visible || !st.corriendo || !sim) return;
    ultimoCuadro = 0;
    cuadroPedido = requestAnimationFrame(cuadro);
  }
  function frenarReloj() {
    if (cuadroPedido) cancelAnimationFrame(cuadroPedido);
    cuadroPedido = 0;
    ultimoCuadro = 0;
  }

  // ------------------------------------------------------------------
  // Toques
  // ------------------------------------------------------------------
  function accionarItem(id) {
    if (!sim) return;
    st.sel = id;
    sim.accionar(id);
    actualizar();
  }

  function alTocar(ev_) {
    const llave = ev_.target.closest('[data-llave]');
    if (llave && partes) {
      const ll = partes.llaves.find((x) => x.el === llave);
      if (ll) { ll.alTocar(); actualizar(); }
      return;
    }
    const b = ev_.target.closest('[data-acc]');
    if (!b) return;
    const acc = b.dataset.acc;
    if (acc === 'cableado') { ctx.irAVista('cableado'); return; }
    if (acc === 'jugar') {
      st.corriendo = !st.corriendo;
      if (st.corriendo) arrancarReloj(); else frenarReloj();
      actualizar();
    } else if (acc === 'reiniciar') {
      if (sim) sim.reiniciar();
      actualizar();
      ctx.aviso('La simulación volvió al principio.', 'ok');
    } else if (acc === 'vel') {
      st.velocidad = VELOCIDADES.includes(Number(b.dataset.v)) ? Number(b.dataset.v) : 1;
      if (!st.corriendo) { st.corriendo = true; arrancarReloj(); }
      actualizar();
    } else if (acc === 'zoom') {
      const z = b.dataset.z;
      const antes = st.zoom;
      st.zoom = z === 'mas' ? Math.min(5, st.zoom * 1.4) : z === 'menos' ? Math.max(1, st.zoom / 1.4) : 1;
      if (st.zoom < 1.05) st.zoom = 1;
      // se mantiene a la vista el mismo centro
      const l = r.lienzo;
      const cx = (l.scrollLeft + l.clientWidth / 2) / antes;
      const cy = (l.scrollTop + l.clientHeight / 2) / antes;
      ajustarAncho();
      l.scrollLeft = cx * st.zoom - l.clientWidth / 2;
      l.scrollTop = cy * st.zoom - l.clientHeight / 2;
    } else if (acc === 'item') {
      accionarItem(b.dataset.id);
    } else if (acc === 'entrada' && sim) {
      const l = sim.estado().logos[b.dataset.id];
      if (l) sim.fijarControl(b.dataset.id, { [b.dataset.e]: !(l.forzadas[b.dataset.e] === true) });
      actualizar();
    }
  }

  function alTocarPlano(ev_) {
    if (!sim) return;
    const m = r.svg.getScreenCTM();
    if (!m) return;
    const p = r.svg.createSVGPoint();
    p.x = ev_.clientX; p.y = ev_.clientY;
    const mm = p.matrixTransform(m.inverse());
    const tol = TOQUE_PX / Math.max(0.01, Math.abs(m.a));
    const e = sim.estado();
    let directo = null;
    let cerca = null;
    ubic.forEach((u, id) => {
      const dx = Math.max(u.x - mm.x, 0, mm.x - (u.x + u.w));
      const dy = Math.max(u.y - mm.y, 0, mm.y - (u.y + u.h));
      const d = Math.hypot(dx, dy);
      if (d === 0) directo = id;
      const a = e.aparatos[id];
      if (a && a.accionable && d <= tol && (!cerca || d < cerca.d)) cerca = { id, d };
    });
    const a = directo ? e.aparatos[directo] : null;
    if (directo && a && a.accionable) accionarItem(directo);
    else if (directo && a) { st.sel = directo; actualizar(); } // un aparato que no se acciona: solo se muestra cómo está
    else if (cerca) accionarItem(cerca.id);
    else { st.sel = null; actualizar(); }
  }

  // ------------------------------------------------------------------
  // Contrato con la app
  // ------------------------------------------------------------------
  function mostrarVacio(html) {
    r.vacio.hidden = !html;
    r.cuerpo.hidden = !!html;
    r.notas.hidden = !!html;
    raiz.classList.toggle('simt-sin', !!html);
    if (html && r.vacio.innerHTML !== html) r.vacio.innerHTML = html;
  }

  function pintar(cont) {
    visible = true;
    if (!raiz || raiz.parentElement !== cont) armarEsqueleto(cont);
    t = S.tablero();
    cat = S.catalogo();
    if (!t) {
      sim = null; firma = null; firmaCircuito = null; partes = null;
      frenarReloj();
      mostrarVacio('<div class="simt-tarjeta"><h3>No hay un tablero abierto</h3><p>Abrí o creá un tablero para poder simularlo.</p></div>');
      return;
    }
    const catTxt = JSON.stringify(cat);
    const nueva = `${JSON.stringify(t)}\u0001${catTxt}`;
    if (nueva !== firma) {
      const circuito = firmaDelCircuito(catTxt);
      if (sim && partes && firma !== null && circuito === firmaCircuito) {
        firma = nueva;
        redibujarPlano(); // la simulación sigue como estaba
      } else {
        const habia = firma !== null && sim && sim.estado().tiempo > 0;
        firma = nueva;
        firmaCircuito = circuito;
        armarTodo();
        if (habia) ctx.aviso('El circuito del tablero cambió: la simulación empezó de nuevo.', 'justo');
      }
    }
    const e = sim.estado();
    if (!Object.keys(e.aparatos).length) {
      mostrarVacio('<div class="simt-tarjeta"><h3>Todavía no hay nada para simular</h3><p>Este tablero no tiene aparatos con bornes. Agregá los componentes en la pestaña <b>Componentes</b> y después cablealos.</p></div>');
      frenarReloj();
      return;
    }
    if (!e.hayCables) {
      mostrarVacio(`<div class="simt-tarjeta"><h3>Falta el cableado</h3>
        <p>Para simular hay que saber qué cable va de cada borne a cada borne: sin cables la tensión no llega a ningún aparato.</p>
        <p>En la pestaña <b>Cableado</b> podés cargar los cables a mano o pedir el cableado propuesto y después volver acá.</p>
        <p><button type="button" class="primario" data-acc="cableado">Ir a Cableado</button></p></div>`);
      frenarReloj();
      return;
    }
    mostrarVacio('');
    ajustarAncho();
    actualizar();
    arrancarReloj();
  }

  function ocultar() {
    visible = false;
    frenarReloj();
  }

  return { pintar, ocultar };
}
