// Interfaz de la app: pedido, plano de corte, precio, cajón, taller y ajustes.
// Todo corre en el dispositivo: los datos se guardan en el navegador y la app funciona sin conexión.

import { cargar, guardar, estadoInicial } from './estado.js';
import { calcular } from './calculo.js';
import { pedidoCajon, pedidoBajoMesada, CAJON_MEC } from './datos.js';
import { despieceCajon, datosFlete, asesorCajon } from './cajon.js';
import { LISTAS } from './cotizador.js';
import { svgPlaca, htmlBarra, colorPieza } from './plano.js';
import { pesos, num, porcentaje, fecha, fechaHora } from './formato.js';
import { leerLista } from './lista.js';

let estado = cargar();
let pantalla = localStorage.getItem('maderas-roca-pantalla') || 'pedido';
let resultado = null;
let taller = { grupo: 0, placa: 0 };
let cajon = { ...CAJON_MEC, ...(estado.cajon || {}) };
let instalar = null;

const $ = (sel) => document.querySelector(sel);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const numero = (v) => {
  const n = Number(String(v).trim().replace(/\./g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
};
const numeroDecimal = (v) => {
  const n = Number(String(v).trim().replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
};

const PANTALLAS = [
  { id: 'pedido', nombre: 'Pedido', icono: '<path d="M6 3h9l4 4v14H6z M14 3v5h5 M9 12h7 M9 16h7"/>' },
  { id: 'plano', nombre: 'Plano', icono: '<path d="M3 5h18v14H3z M12 5v14 M3 12h9"/>' },
  { id: 'precio', nombre: 'Precio', icono: '<path d="M12 3v18 M16.5 7.5c0-1.9-2-3-4.5-3s-4.5 1.1-4.5 3 2 2.6 4.5 3.2 4.5 1.4 4.5 3.3-2 3.3-4.5 3.3-4.5-1.2-4.5-3"/>' },
  { id: 'cajon', nombre: 'Cajón', icono: '<path d="M3 8l9-4 9 4v9l-9 4-9-4z M3 8l9 4 9-4 M12 12v9"/>' },
  { id: 'taller', nombre: 'Taller', icono: '<path d="M4 20l7-7 M14.5 3.5a4 4 0 0 0-1 4.2L4 17.2 6.8 20l9.5-9.5a4 4 0 0 0 4.2-1l-2.6-.6-.6-2.6z"/>' },
  { id: 'ajustes', nombre: 'Ajustes', icono: '<path d="M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z M4 12h2 M18 12h2 M12 4v2 M12 18v2 M6.3 6.3l1.4 1.4 M16.3 16.3l1.4 1.4 M6.3 17.7l1.4-1.4 M16.3 7.7l1.4-1.4"/>' },
];

const CRITERIOS = { placas: 'Menos placas, retazo más grande', cortes: 'Menos placas, menos cortes' };

function icono(path, clase = 'ico') {
  return `<svg class="${clase}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
}

function cambio() {
  guardar(estado);
  resultado = null;
  render();
}

function res() {
  if (!resultado) resultado = calcular(estado);
  return resultado;
}

function nombreMaterial(id) {
  return estado.materiales.find((m) => m.id === id)?.nombre || id;
}

function opcionesMaterial(sel, lista = estado.materiales) {
  return lista.map((m) => `<option value="${esc(m.id)}"${m.id === sel ? ' selected' : ''}>${esc(m.nombre)}</option>`).join('');
}

function campo(etiqueta, nombre, valor, extra = '') {
  return `<label class="campo"><span>${etiqueta}</span><input name="${nombre}" value="${esc(valor)}" ${extra}></label>`;
}

// ---------- Pedido ----------

function vistaPedido() {
  const p = estado.pedido;
  const r = res();
  const filas = p.piezas.map((x, i) => `
    <div class="fila-pieza" style="--marca:${colorPieza(i)}">
      <input class="f-nombre" data-pieza="${i}" data-campo="nombre" value="${esc(x.nombre)}" aria-label="Nombre">
      <label class="mini"><span>Largo</span><input data-pieza="${i}" data-campo="largo" value="${x.largo}" inputmode="numeric"></label>
      <label class="mini"><span>Ancho</span><input data-pieza="${i}" data-campo="ancho" value="${x.ancho}" inputmode="numeric"></label>
      <label class="mini"><span>Cant.</span><input data-pieza="${i}" data-campo="cant" value="${x.cant}" inputmode="numeric"></label>
      <label class="f-material"><span>Material</span><select data-pieza="${i}" data-campo="material">${opcionesMaterial(x.material)}</select></label>
      <label class="chk"><input type="checkbox" data-pieza="${i}" data-campo="veta"${x.veta ? ' checked' : ''}> Veta</label>
      <label class="mini"><span>Canto L</span><select data-pieza="${i}" data-campo="cl">${[0, 1, 2].map((n) => `<option${n === Number(x.cl) ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
      <label class="mini"><span>Canto A</span><select data-pieza="${i}" data-campo="ca">${[0, 1, 2].map((n) => `<option${n === Number(x.ca) ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
      <button class="btn-icono" data-accion="borrar-pieza" data-indice="${i}" aria-label="Borrar pieza">✕</button>
    </div>`).join('');
  const filasBarra = p.barras.map((x, i) => `
    <div class="fila-pieza fila-barra">
      <input class="f-nombre" data-barra="${i}" data-campo="nombre" value="${esc(x.nombre)}" aria-label="Nombre">
      <label class="mini"><span>Largo</span><input data-barra="${i}" data-campo="largo" value="${x.largo}" inputmode="numeric"></label>
      <label class="mini"><span>Cant.</span><input data-barra="${i}" data-campo="cant" value="${x.cant}" inputmode="numeric"></label>
      <label class="f-material"><span>Material</span><select data-barra="${i}" data-campo="material">${opcionesMaterial(x.material, estado.barras)}</select></label>
      <button class="btn-icono" data-accion="borrar-barra" data-indice="${i}" aria-label="Borrar">✕</button>
    </div>`).join('');
  const totalPiezas = p.piezas.reduce((s, x) => s + (Number(x.cant) || 0), 0);
  const placas = r.grupos.reduce((s, g) => s + (g.resumen?.placas || 0), 0);
  return `
    <section class="tarjeta">
      <div class="grilla-3">
        ${campo('Cliente', 'cliente', p.cliente, 'data-pedido="cliente" autocomplete="off"')}
        ${campo('WhatsApp del cliente', 'telefono', p.telefono, 'data-pedido="telefono" inputmode="tel" placeholder="11 2345 6789"')}
        <label class="campo"><span>Lista de precios</span><select data-pedido="lista">${Object.entries(LISTAS).map(([k, v]) => `<option value="${k}"${k === p.lista ? ' selected' : ''}>${v.nombre}${v.ajuste ? ` (${Math.round(v.ajuste * 100)}%)` : ''}</option>`).join('')}</select></label>
      </div>
      <div class="acciones">
        <button class="btn" data-accion="ejemplo-cajon">Ejemplo: cajón</button>
        <button class="btn" data-accion="ejemplo-mueble">Ejemplo: bajo mesada</button>
        <button class="btn" data-accion="pegar">Pegar desde Excel</button>
        <label class="btn">Abrir CSV<input type="file" accept=".csv,.txt,text/csv" data-accion="csv" hidden></label>
        <button class="btn btn-suave" data-accion="nuevo">Pedido nuevo</button>
      </div>
    </section>
    <section class="tarjeta">
      <div class="titulo-fila"><h2>Piezas de placa <small>${totalPiezas} piezas</small></h2><button class="btn btn-principal" data-accion="agregar-pieza">+ Pieza</button></div>
      <p class="ayuda">Medidas en milímetros. Largo = sentido de la veta. Veta marcada: la pieza no se gira. Canto L y Canto A: cuántos cantos largos y anchos llevan tapacanto.</p>
      <div class="lista-piezas">${filas || '<p class="vacio">Sin piezas. Agregá una, pegá una lista o usá un ejemplo.</p>'}</div>
    </section>
    <section class="tarjeta">
      <div class="titulo-fila"><h2>Listones y tirantes</h2><button class="btn" data-accion="agregar-barra">+ Corte</button></div>
      <div class="lista-piezas">${filasBarra || '<p class="vacio">Sin listones ni tirantes.</p>'}</div>
    </section>
    ${errores(r)}
    <div class="barra-total">
      <div><strong>${placas}</strong> ${placas === 1 ? 'placa' : 'placas'} · ${r.cotizacion ? `<strong>${pesos(r.cotizacion.total)}</strong>` : 'revisá los errores'}</div>
      <button class="btn btn-principal" data-ir="plano">Ver plano de corte</button>
    </div>`;
}

function errores(r) {
  if (!r.errores.length) return '';
  return `<section class="alerta"><strong>Hay que corregir:</strong><ul>${r.errores.map((e) => `<li>${esc(e)}</li>`).join('')}</ul></section>`;
}

// ---------- Plano ----------

function vistaPlano() {
  const r = res();
  const grupos = r.grupos.map((g) => {
    if (!g.resultado.ok) return `<section class="tarjeta"><h2>${esc(g.material.nombre)}</h2></section>`;
    const s = g.resumen;
    const placas = g.resultado.placas.map((pl) => `
      <figure class="placa">
        <figcaption><strong>Placa ${pl.numero} de ${s.placas}</strong> · ${pl.piezas.length} piezas · aprovechamiento ${porcentaje(pl.aprovechamiento)}${pl.retazos.length ? ` · ${pl.retazos.length} retazo${pl.retazos.length > 1 ? 's' : ''}` : ''}</figcaption>
        ${svgPlaca(pl, { cortes: estado.verCortes })}
      </figure>`).join('');
    return `
      <section class="tarjeta">
        <h2>${esc(g.material.nombre)} <small>${g.material.largo} × ${g.material.ancho}</small></h2>
        <div class="cifras">
          <div><strong>${s.placas}</strong><span>${s.placas === 1 ? 'placa' : 'placas'}</span></div>
          <div><strong>${porcentaje(s.aprovechamiento)}</strong><span>aprovechamiento</span></div>
          <div><strong>${num(s.metrosCorte)} m</strong><span>${s.cortes} cortes</span></div>
          <div><strong>${Math.ceil(s.minutosMaquina)} min</strong><span>de máquina, aprox.</span></div>
        </div>
        ${placas}
      </section>`;
  }).join('');
  const barras = r.barras.map((b) => {
    if (!b.resultado.ok) return '';
    const sobra = b.resultado.barras.reduce((s, x) => s + x.sobra, 0);
    return `
      <section class="tarjeta">
        <h2>${esc(b.material.nombre)} <small>${b.resultado.barras.length} barras · ${pesos(b.resultado.costo)}</small></h2>
        <p class="ayuda">Combinación de largos comerciales más barata. Sobra en total ${num(sobra / 1000)} m.</p>
        ${b.resultado.barras.map((x) => `<div class="fila-barra-plano"><span class="largo-barra">${num(x.largo / 1000)} m</span>${htmlBarra(x, estado.maquina.sierra)}<span class="sobra-txt">sobra ${x.sobra}</span></div>`).join('')}
      </section>`;
  }).join('');
  const sinNada = !r.grupos.length && !r.barras.length;
  return `
    <section class="tarjeta acciones-plano no-imprimir">
      <label class="campo"><span>Criterio</span><select data-accion="criterio">${Object.entries(CRITERIOS).map(([k, v]) => `<option value="${k}"${k === estado.criterio ? ' selected' : ''}>${v}</option>`).join('')}</select></label>
      <label class="chk"><input type="checkbox" data-accion="ver-cortes"${estado.verCortes ? ' checked' : ''}> Numerar los cortes</label>
      <button class="btn" data-accion="imprimir">Imprimir o PDF</button>
    </section>
    <div class="solo-imprimir encabezado-impresion"><img src="img/logo.png" alt=""><div><strong>Plano de corte</strong><br>${esc(estado.pedido.cliente)} · ${fecha(new Date().toISOString())}</div></div>
    ${errores(r)}
    ${sinNada ? '<p class="vacio tarjeta">Cargá piezas en Pedido para ver el plano.</p>' : grupos + barras}
    <p class="ayuda no-imprimir">Disco ${estado.maquina.disco} mm · refilado ${estado.maquina.refilado} mm · cortes de guillotina de lado a lado, como en seccionadora o escuadradora. Cada placa se revisa sola: sin piezas superpuestas, con el espesor del disco y sin girar piezas con veta.</p>`;
}

// ---------- Precio ----------

function textoWhatsApp(c) {
  const p = estado.pedido;
  const lineas = [
    `*${estado.maderera.nombre}* · Presupuesto${p.cliente ? ` para ${p.cliente}` : ''}`,
    `Fecha ${fecha(c.fecha)} · válido hasta ${fecha(c.vence)}`,
    '',
    ...c.items.map((i) => `• ${i.detalle}: ${num(i.cantidad)} ${i.unidad} → ${pesos(i.importe)}`),
    '',
    c.ajuste ? `Lista ${c.lista}: ${pesos(c.ajuste)}` : null,
    c.aplicaMinimo ? `Mínimo de pedido: ${pesos(c.precios.minimo)}` : null,
    `IVA ${Math.round(c.precios.iva * 100)}%: ${pesos(c.iva)}`,
    `*Total: ${pesos(c.total)}*`,
    '',
    `Piezas cortadas a medida con plano optimizado. ${estado.maderera.web || ''}`.trim(),
  ];
  return lineas.filter((l) => l !== null).join('\n');
}

function linkWhatsApp(c) {
  const tel = String(estado.pedido.telefono || '').replace(/\D/g, '');
  const numero = tel ? (tel.startsWith('54') ? tel : `549${tel.replace(/^0/, '').replace(/^(\d{2,4})15/, '$1')}`) : '';
  return `https://wa.me/${numero}?text=${encodeURIComponent(textoWhatsApp(c))}`;
}

function vistaPrecio() {
  const r = res();
  const c = r.cotizacion;
  if (!c) return `${errores(r)}<p class="vacio tarjeta">Cuando el pedido no tenga errores, acá aparece el presupuesto.</p>`;
  const p = estado.pedido;
  const historial = estado.historial.slice(0, 8).map((h) => `<li><span>${fechaHora(h.fecha)} · ${esc(h.cliente || 'Sin nombre')}</span><strong>${pesos(h.total)}</strong></li>`).join('');
  return `
    <section class="tarjeta presupuesto">
      <div class="presupuesto-cabeza">
        <img src="img/logo.png" alt="${esc(estado.maderera.nombre)}">
        <div><h2>Presupuesto Nº ${p.numero}</h2><p>${esc(p.cliente || 'Cliente')} · ${esc(c.lista)}<br>Fecha ${fecha(c.fecha)} · válido hasta ${fecha(c.vence)}</p></div>
      </div>
      <table class="tabla-precio">
        <thead><tr><th>Detalle</th><th class="n col-det">Cantidad</th><th class="n col-det">Unitario</th><th class="n">Importe</th></tr></thead>
        <tbody>${c.items.map((i) => `<tr><td>${esc(i.detalle)}<small class="solo-movil">${num(i.cantidad)} ${i.unidad} × ${pesos(i.unitario)}</small></td><td class="n col-det">${num(i.cantidad)} ${i.unidad}</td><td class="n col-det">${pesos(i.unitario)}</td><td class="n">${pesos(i.importe)}</td></tr>`).join('')}</tbody>
        <tfoot>
          <tr><td colspan="3" class="col-pie">Subtotal</td><td class="n">${pesos(c.subtotal)}</td></tr>
          ${c.ajuste ? `<tr><td colspan="3" class="col-pie">Lista ${esc(c.lista)}</td><td class="n">${pesos(c.ajuste)}</td></tr>` : ''}
          ${c.aplicaMinimo ? `<tr><td colspan="3" class="col-pie">Se aplica el mínimo de pedido</td><td class="n">${pesos(c.precios.minimo)}</td></tr>` : ''}
          <tr><td colspan="3" class="col-pie">IVA ${Math.round(c.precios.iva * 100)}%</td><td class="n">${pesos(c.iva)}</td></tr>
          <tr class="total"><td colspan="3" class="col-pie">Total</td><td class="n">${pesos(c.total)}</td></tr>
        </tfoot>
      </table>
      <p class="ayuda">Los precios de este presupuesto quedan guardados: si después cambia la lista, este no cambia.</p>
    </section>
    <div class="acciones no-imprimir">
      <a class="btn btn-whatsapp" href="${linkWhatsApp(c)}" target="_blank" rel="noopener" data-accion="whatsapp">Enviar por WhatsApp</a>
      <button class="btn" data-accion="imprimir">PDF o imprimir</button>
      <button class="btn" data-accion="guardar-presupuesto">Guardar en el historial</button>
    </div>
    ${historial ? `<section class="tarjeta no-imprimir"><h2>Últimos presupuestos</h2><ul class="historial">${historial}</ul></section>` : ''}`;
}

// ---------- Cajón ----------

function vistaCajon() {
  const d = despieceCajon(cajon);
  const placa = estado.materiales.find((m) => m.id === cajon.material) || estado.materiales[0];
  const asesor = asesorCajon(cajon, placa, estado.maquina);
  const flete = datosFlete(d, 600, cajon.espesor);
  const placas = asesor.actual.ok ? asesor.actual.resumen.placas : '—';
  const fila = (x) => `<tr><td>${esc(x.nombre)}</td><td class="n">${x.cant}</td><td class="n">${x.largo}${x.ancho ? ` × ${x.ancho}` : ''}</td></tr>`;
  return `
    <section class="tarjeta">
      <h2>Cajón de embalaje</h2>
      <p class="ayuda">Cargá las medidas interiores en milímetros: salen los tableros, los listones y los patines.</p>
      <div class="grilla-3">
        ${campo('Largo interior', 'largo', cajon.largo, 'data-cajon="largo" inputmode="numeric"')}
        ${campo('Ancho interior', 'ancho', cajon.ancho, 'data-cajon="ancho" inputmode="numeric"')}
        ${campo('Alto interior', 'alto', cajon.alto, 'data-cajon="alto" inputmode="numeric"')}
        ${campo('Espesor de placa', 'espesor', cajon.espesor, 'data-cajon="espesor" inputmode="numeric"')}
        ${campo('Listón', 'liston', cajon.liston, 'data-cajon="liston" inputmode="numeric"')}
        ${campo('Patines', 'patines', cajon.patines, 'data-cajon="patines" inputmode="numeric"')}
        <label class="campo"><span>Placa</span><select data-cajon="material">${opcionesMaterial(cajon.material)}</select></label>
      </div>
    </section>
    ${asesor.sugerencias.map((s) => `<section class="consejo"><strong>Asesor de ahorro</strong><p>${esc(s.texto)}</p><button class="btn btn-principal" data-accion="girar-cajon">Girar el cajón</button></section>`).join('')}
    <section class="tarjeta">
      <div class="cifras">
        <div><strong>${placas}</strong><span>placas de ${placa.largo} × ${placa.ancho}</span></div>
        <div><strong>${num(d.exterior.largo / 10)} × ${num(d.exterior.ancho / 10)} × ${num(d.exterior.alto / 10)}</strong><span>cm exterior aprox.</span></div>
        <div><strong>${num(Math.round(flete.kgTableros))} kg</strong><span>de tableros, aprox.</span></div>
        <div><strong>${num(Math.round(flete.m3 * 100) / 100)} m³</strong><span>para el flete</span></div>
      </div>
      <table class="tabla-precio">
        <thead><tr><th>Pieza</th><th class="n">Cant.</th><th class="n">Medida (mm)</th></tr></thead>
        <tbody>${d.tableros.map(fila).join('')}${d.listones.map(fila).join('')}${d.patines.map(fila).join('')}</tbody>
      </table>
      <div class="acciones"><button class="btn btn-principal" data-accion="cajon-a-pedido">Pasar al pedido</button></div>
    </section>`;
}

// ---------- Taller ----------

function vistaTaller() {
  const r = res();
  const todas = r.grupos.filter((g) => g.resultado.ok).flatMap((g) => g.resultado.placas.map((pl) => ({ g, pl })));
  if (!todas.length) return '<p class="vacio tarjeta">Cuando haya un plano, acá se sigue placa por placa.</p>';
  taller.placa = Math.min(taller.placa, todas.length - 1);
  const { g, pl } = todas[taller.placa];
  const clave = `${estado.pedido.numero}-${g.material.id}-${pl.numero}`;
  const hechas = new Set(estado.cortadas[clave] || []);
  const totalPiezas = todas.reduce((s, x) => s + x.pl.piezas.length, 0);
  const totalHechas = todas.reduce((s, x) => s + (estado.cortadas[`${estado.pedido.numero}-${x.g.material.id}-${x.pl.numero}`] || []).length, 0);
  const cortes = pl.cortes.map((c) => `<li><span class="num-corte">${c.numero}</span> ${c.sentido === 'transversal' ? 'Transversal' : 'Longitudinal'} a ${c.sentido === 'transversal' ? c.x1 : c.y1} mm, de ${num(Math.hypot(c.x2 - c.x1, c.y2 - c.y1))} mm</li>`).join('');
  const stock = estado.retazos.map((x, i) => `<li><span><strong>${esc(x.id)}</strong> · ${esc(nombreMaterial(x.material))} · ${x.largo} × ${x.ancho}<br><small>${esc(x.ubicacion || '')}</small></span><button class="btn-icono" data-accion="borrar-retazo" data-indice="${i}" aria-label="Sacar del stock">✕</button></li>`).join('');
  return `
    <section class="tarjeta">
      <div class="paso-placa">
        <button class="btn" data-accion="placa-anterior" ${taller.placa === 0 ? 'disabled' : ''}>‹</button>
        <div><strong>Placa ${taller.placa + 1} de ${todas.length}</strong><br><small>${esc(g.material.nombre)} · ${hechas.size} de ${pl.piezas.length} piezas cortadas</small></div>
        <button class="btn" data-accion="placa-siguiente" ${taller.placa === todas.length - 1 ? 'disabled' : ''}>›</button>
      </div>
      <div class="progreso"><span style="width:${(totalHechas / totalPiezas) * 100}%"></span></div>
      <p class="ayuda">Tocá cada pieza cuando la cortás. Pedido: ${totalHechas} de ${totalPiezas} piezas.</p>
      ${svgPlaca(pl, { cortadas: hechas, cortes: true, interactivo: true })}
    </section>
    <section class="tarjeta"><h2>Orden de cortes</h2><ol class="cortes">${cortes}</ol></section>
    <section class="tarjeta">
      <h2>Retazos</h2>
      ${pl.retazos.length ? `<p class="ayuda">De esta placa quedan ${pl.retazos.length} retazos aprovechables.</p><div class="acciones">${pl.retazos.map((x, i) => `<button class="btn" data-accion="guardar-retazo" data-indice="${i}">Guardar ${x.l} × ${x.w}</button>`).join('')}</div>` : '<p class="ayuda">Esta placa no deja retazos aprovechables.</p>'}
      <h3>En stock</h3>
      <ul class="historial">${stock || '<li>Sin retazos guardados.</li>'}</ul>
    </section>`;
}

// ---------- Ajustes ----------

function vistaAjustes() {
  const m = estado.maquina, pr = estado.precios, md = estado.maderera;
  const materiales = estado.materiales.map((x, i) => `
    <div class="fila-pieza fila-material">
      <input class="f-nombre" data-material="${i}" data-campo="nombre" value="${esc(x.nombre)}" aria-label="Nombre">
      <label class="mini"><span>Largo</span><input data-material="${i}" data-campo="largo" value="${x.largo}" inputmode="numeric"></label>
      <label class="mini"><span>Ancho</span><input data-material="${i}" data-campo="ancho" value="${x.ancho}" inputmode="numeric"></label>
      <label class="f-material"><span>Precio por placa</span><input data-material="${i}" data-campo="precioPlaca" value="${x.precioPlaca}" inputmode="numeric"></label>
      <button class="btn-icono" data-accion="borrar-material" data-indice="${i}" aria-label="Borrar material">✕</button>
    </div>`).join('');
  const barras = estado.barras.map((b, i) => `
    <div class="sub-bloque"><input class="f-nombre" data-tipobarra="${i}" value="${esc(b.nombre)}" aria-label="Nombre">
      <div class="largos">${b.largos.map((l, k) => `<label class="mini"><span>${num(l.largo / 1000)} m</span><input data-largobarra="${i}" data-k="${k}" value="${l.precio}" inputmode="numeric"></label>`).join('')}</div>
    </div>`).join('');
  return `
    <section class="tarjeta aviso-ejemplo"><strong>Datos de ejemplo.</strong> Los precios y medidas son de muestra: en la puesta en marcha se cargan los de Maderas Roca.</section>
    <section class="tarjeta">
      <h2>Maderera</h2>
      <div class="grilla-3">
        ${campo('Nombre', 'nombre', md.nombre, 'data-maderera="nombre"')}
        ${campo('WhatsApp de ventas', 'whatsapp', md.whatsapp, 'data-maderera="whatsapp" inputmode="tel"')}
        ${campo('Web', 'web', md.web, 'data-maderera="web"')}
      </div>
    </section>
    <section class="tarjeta">
      <div class="titulo-fila"><h2>Placas</h2><button class="btn" data-accion="agregar-material">+ Placa</button></div>
      <div class="lista-piezas">${materiales}</div>
    </section>
    <section class="tarjeta"><h2>Listones y tirantes <small>precio por largo</small></h2>${barras}</section>
    <section class="tarjeta">
      <h2>Aumento de precios</h2>
      <p class="ayuda">Sube o baja todos los precios de placas y barras de una vez. Los presupuestos guardados no cambian.</p>
      <div class="acciones"><label class="mini"><span>Porcentaje</span><input id="aumento" value="10" inputmode="decimal"></label><button class="btn btn-principal" data-accion="aumento">Aplicar</button></div>
    </section>
    <section class="tarjeta">
      <h2>Máquina</h2>
      <div class="grilla-3">
        ${campo('Disco de la seccionadora (mm)', 'disco', m.disco, 'data-maquina="disco" inputmode="decimal"')}
        ${campo('Refilado por canto (mm)', 'refilado', m.refilado, 'data-maquina="refilado" inputmode="decimal"')}
        ${campo('Sierra de listones (mm)', 'sierra', m.sierra, 'data-maquina="sierra" inputmode="decimal"')}
        ${campo('Despunte de barra (mm)', 'despunte', m.despunte, 'data-maquina="despunte" inputmode="decimal"')}
        ${campo('Retazo mínimo, largo (mm)', 'retazoLargo', m.retazoLargo, 'data-maquina="retazoLargo" inputmode="numeric"')}
        ${campo('Retazo mínimo, ancho (mm)', 'retazoAncho', m.retazoAncho, 'data-maquina="retazoAncho" inputmode="numeric"')}
      </div>
    </section>
    <section class="tarjeta">
      <h2>Precios y reglas</h2>
      <div class="grilla-3">
        ${campo('Corte, por metro', 'corteMetro', pr.corteMetro, 'data-precio="corteMetro" inputmode="numeric"')}
        ${campo('Tapacanto, por metro', 'tapacantoMetro', pr.tapacantoMetro, 'data-precio="tapacantoMetro" inputmode="numeric"')}
        ${campo('Pedido mínimo', 'minimo', pr.minimo, 'data-precio="minimo" inputmode="numeric"')}
        ${campo('IVA (%)', 'iva', Math.round(pr.iva * 1000) / 10, 'data-precio="iva" inputmode="decimal"')}
        ${campo('Redondear a', 'redondeo', pr.redondeo, 'data-precio="redondeo" inputmode="numeric"')}
        ${campo('Validez (días)', 'validezDias', pr.validezDias, 'data-precio="validezDias" inputmode="numeric"')}
        <label class="campo"><span>Venta de placa</span><select data-precio="venta"><option value="placa"${pr.venta === 'placa' ? ' selected' : ''}>Placa entera</option><option value="m2"${pr.venta === 'm2' ? ' selected' : ''}>Por m² con desperdicio</option></select></label>
        ${campo('Desperdicio por m² (%)', 'desperdicioM2', Math.round(pr.desperdicioM2 * 100), 'data-precio="desperdicioM2" inputmode="decimal"')}
      </div>
    </section>
    <section class="tarjeta">
      <h2>Instalar en el celular</h2>
      <p><strong>Android:</strong> en Chrome, tocá el botón <em>Instalar</em> de arriba o el menú ⋮ → <em>Instalar app</em>.</p>
      <p><strong>iPhone:</strong> en Safari, tocá <em>Compartir</em> → <em>Agregar a inicio</em>.</p>
      <p class="ayuda">Una vez instalada, abre como una app y funciona sin conexión. Los datos quedan en el dispositivo.</p>
    </section>
    <div class="acciones"><button class="btn btn-suave" data-accion="reiniciar">Volver a los datos de ejemplo</button></div>`;
}

// ---------- Render ----------

const VISTAS = { pedido: vistaPedido, plano: vistaPlano, precio: vistaPrecio, cajon: vistaCajon, taller: vistaTaller, ajustes: vistaAjustes };

function render() {
  if (!VISTAS[pantalla]) pantalla = 'pedido';
  document.body.dataset.pantalla = pantalla;
  const scroll = window.scrollY;
  $('#contenido').innerHTML = VISTAS[pantalla]();
  document.querySelectorAll('[data-ir]').forEach((b) => b.setAttribute('aria-current', b.dataset.ir === pantalla && b.closest('nav') ? 'page' : 'false'));
  $('#titulo-pantalla').textContent = PANTALLAS.find((p) => p.id === pantalla).nombre;
  window.scrollTo(0, scroll);
}

function ir(id) {
  pantalla = id;
  localStorage.setItem('maderas-roca-pantalla', id);
  render();
  window.scrollTo(0, 0);
}

function aviso(texto) {
  const a = $('#aviso');
  a.textContent = texto;
  a.hidden = false;
  clearTimeout(aviso.t);
  aviso.t = setTimeout(() => { a.hidden = true; }, 2600);
}

function nuevoNumero() {
  return Math.max(estado.pedido.numero || 0, ...estado.historial.map((h) => h.numero || 0)) + 1;
}

// Cambios en campos: se aplican al salir del campo (evento change) para no perder el foco al escribir.
document.addEventListener('change', (e) => {
  const t = e.target, d = t.dataset;
  const valor = t.type === 'checkbox' ? t.checked : t.value;
  if (d.pieza !== undefined) {
    const p = estado.pedido.piezas[d.pieza];
    p[d.campo] = ['largo', 'ancho', 'cant', 'cl', 'ca'].includes(d.campo) ? numero(valor) : valor;
  } else if (d.barra !== undefined) {
    const p = estado.pedido.barras[d.barra];
    p[d.campo] = ['largo', 'cant'].includes(d.campo) ? numero(valor) : valor;
  } else if (d.pedido) {
    estado.pedido[d.pedido] = valor;
  } else if (d.cajon) {
    cajon[d.cajon] = d.cajon === 'material' ? valor : numero(valor);
    estado.cajon = cajon;
  } else if (d.material !== undefined) {
    const m = estado.materiales[d.material];
    m[d.campo] = d.campo === 'nombre' ? valor : numero(valor);
  } else if (d.tipobarra !== undefined) {
    estado.barras[d.tipobarra].nombre = valor;
  } else if (d.largobarra !== undefined) {
    estado.barras[d.largobarra].largos[d.k].precio = numero(valor);
  } else if (d.maderera) {
    estado.maderera[d.maderera] = valor;
  } else if (d.maquina) {
    estado.maquina[d.maquina] = numeroDecimal(valor);
  } else if (d.precio) {
    const v = d.precio === 'venta' ? valor : numeroDecimal(valor);
    estado.precios[d.precio] = ['iva', 'desperdicioM2'].includes(d.precio) ? v / 100 : v;
  } else if (d.accion === 'criterio') {
    estado.criterio = valor;
  } else if (d.accion === 'ver-cortes') {
    estado.verCortes = valor;
  } else if (d.accion === 'csv') {
    const archivo = t.files[0];
    if (!archivo) return;
    archivo.text().then((texto) => {
      const piezas = leerLista(texto, estado.pedido.piezas[0]?.material || estado.materiales[0].id);
      estado.pedido.piezas.push(...piezas);
      aviso(`Se agregaron ${piezas.length} piezas.`);
      cambio();
    });
    return;
  } else {
    return;
  }
  cambio();
});

document.addEventListener('click', (e) => {
  const destino = e.target.closest('[data-ir]');
  if (destino) { ir(destino.dataset.ir); return; }
  const b = e.target.closest('[data-accion]');
  if (!b || b.tagName === 'SELECT' || b.type === 'checkbox' || b.type === 'file') return;
  const i = Number(b.dataset.indice);
  const p = estado.pedido;
  switch (b.dataset.accion) {
    case 'agregar-pieza': {
      const ultima = p.piezas[p.piezas.length - 1];
      p.piezas.push({ nombre: `Pieza ${p.piezas.length + 1}`, largo: 600, ancho: 400, cant: 1, material: ultima?.material || estado.materiales[0].id, veta: false, cl: 0, ca: 0 });
      break;
    }
    case 'borrar-pieza': p.piezas.splice(i, 1); break;
    case 'agregar-barra': p.barras.push({ nombre: `Corte ${p.barras.length + 1}`, largo: 1000, cant: 1, material: estado.barras[0].id }); break;
    case 'borrar-barra': p.barras.splice(i, 1); break;
    case 'ejemplo-cajon': estado.pedido = { ...pedidoCajon(), numero: nuevoNumero() }; aviso('Cargado el cajón de 7 tableros.'); break;
    case 'ejemplo-mueble': estado.pedido = { ...pedidoBajoMesada(), numero: nuevoNumero() }; aviso('Cargado un bajo mesada de melamina.'); break;
    case 'nuevo': estado.pedido = { cliente: '', telefono: '', lista: 'final', numero: nuevoNumero(), piezas: [], barras: [] }; break;
    case 'pegar': $('#dialogo-pegar').showModal(); return;
    case 'imprimir': window.print(); return;
    case 'whatsapp': return; // el link abre WhatsApp
    case 'guardar-presupuesto': {
      const c = res().cotizacion;
      estado.historial.unshift({ numero: p.numero, cliente: p.cliente, fecha: c.fecha, total: c.total, cotizacion: c });
      estado.historial = estado.historial.slice(0, 50);
      aviso('Presupuesto guardado.');
      break;
    }
    case 'girar-cajon': cajon = { ...cajon, largo: cajon.ancho, ancho: cajon.largo }; estado.cajon = cajon; aviso('Cajón girado.'); break;
    case 'cajon-a-pedido': estado.pedido = { ...pedidoCajon(cajon, p.cliente || 'Cliente'), numero: nuevoNumero(), telefono: p.telefono, lista: p.lista }; aviso('El cajón pasó al pedido.'); guardar(estado); resultado = null; ir('plano'); return;
    case 'placa-anterior': taller.placa = Math.max(0, taller.placa - 1); render(); return;
    case 'placa-siguiente': taller.placa += 1; render(); return;
    case 'cortar': {
      const r = res();
      const todas = r.grupos.filter((g) => g.resultado.ok).flatMap((g) => g.resultado.placas.map((pl) => ({ g, pl })));
      const { g, pl } = todas[taller.placa];
      const clave = `${p.numero}-${g.material.id}-${pl.numero}`;
      const hechas = new Set(estado.cortadas[clave] || []);
      if (hechas.has(i)) hechas.delete(i); else hechas.add(i);
      estado.cortadas[clave] = [...hechas];
      guardar(estado);
      render();
      return;
    }
    case 'guardar-retazo': {
      const r = res();
      const todas = r.grupos.filter((g) => g.resultado.ok).flatMap((g) => g.resultado.placas.map((pl) => ({ g, pl })));
      const { g, pl } = todas[taller.placa];
      const x = pl.retazos[i];
      const nro = 101 + estado.retazos.length + estado.historial.length;
      estado.retazos.unshift({ id: `R-${String(nro).padStart(4, '0')}`, material: g.material.id, largo: Math.max(x.l, x.w), ancho: Math.min(x.l, x.w), ubicacion: `Pedido ${p.numero}` });
      aviso('Retazo guardado en el stock.');
      break;
    }
    case 'borrar-retazo': estado.retazos.splice(i, 1); break;
    case 'agregar-material': estado.materiales.push({ id: `m${Date.now()}`, nombre: 'Placa nueva', largo: 2750, ancho: 1830, precioPlaca: 100000 }); break;
    case 'borrar-material':
      if (estado.materiales.length === 1) { aviso('Tiene que quedar al menos una placa.'); return; }
      estado.materiales.splice(i, 1);
      break;
    case 'aumento': {
      const f = 1 + numeroDecimal($('#aumento').value) / 100;
      for (const m of estado.materiales) m.precioPlaca = Math.round(m.precioPlaca * f);
      for (const b2 of estado.barras) for (const l of b2.largos) l.precio = Math.round(l.precio * f);
      aviso(`Precios actualizados ${numeroDecimal($('#aumento').value)}%.`);
      break;
    }
    case 'reiniciar':
      if (!confirm('¿Volver a los datos de ejemplo? Se borran los precios y pedidos cargados en este dispositivo.')) return;
      estado = estadoInicial();
      cajon = { ...CAJON_MEC };
      break;
    case 'instalar':
      if (instalar) { instalar.prompt(); instalar.userChoice.finally(() => { instalar = null; $('#btn-instalar').hidden = true; }); } else $('#dialogo-ios').showModal();
      return;
    default: return;
  }
  cambio();
});

$('#form-pegar').addEventListener('submit', (e) => {
  if (e.submitter?.value !== 'ok') return;
  const texto = $('#texto-pegar').value;
  const piezas = leerLista(texto, estado.pedido.piezas[0]?.material || estado.materiales[0].id);
  estado.pedido.piezas.push(...piezas);
  $('#texto-pegar').value = '';
  aviso(piezas.length ? `Se agregaron ${piezas.length} piezas.` : 'No se encontraron piezas: cada fila necesita largo y ancho.');
  cambio();
});

// Navegación
$('#nav').innerHTML = PANTALLAS.map((p) => `<button data-ir="${p.id}">${icono(p.icono)}<span>${p.nombre}</span></button>`).join('');

// Instalación como app
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  instalar = e;
  $('#btn-instalar').hidden = false;
});
const esIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
const instalada = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
if (esIOS && !instalada) $('#btn-instalar').hidden = false;

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

render();
