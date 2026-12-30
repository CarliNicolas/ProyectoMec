// Listado de un programa de LOGO! para imprimir y volver a armarlo a mano en LOGO!Soft Comfort.
// Esta app no puede grabar el programa en el equipo (desde una página web no se puede): lo que entrega
// es el programa simulado y este listado, en el orden que conviene cargarlo. Sin pantalla: datos y textos.
// Los textos llevan nombres y notas que escribió el usuario: al armar HTML hay que escaparlos.
import {
  MODELO, ENTRADAS, SALIDAS, MARCAS, MARCAS_ESPECIALES, AVISO_GRABAR, AVISO_A_VERIFICAR,
  bloqueDe, leerRef, nombreDe, esIdDeBloque, idBloque, parametrosDe, textoParametros,
  tiempoEnLogo, usosDelPrograma, validarPrograma,
} from './bloques.js';

export { AVISO_GRABAR, AVISO_A_VERIFICAR };

const propia = (o, k) => o != null && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k);

/** Una conexión escrita para leer: 'I1', 'B002 (negada)', 'hi (siempre prendida)'. */
function textoRef(ref) {
  const r = leerRef(ref);
  if (!r) return 'sin conectar';
  const base = r.clase === 'hi' ? 'hi (siempre prendida)' : r.clase === 'lo' ? 'lo (siempre apagada)' : r.de;
  return r.negada ? `${base} (negada)` : base;
}

/** A dónde llega una señal: 'B004', 'B003 (Trg)', 'B004 (negada)', 'Q1'. */
function textoUso(programa, uso) {
  const b = esIdDeBloque(uso.destino) ? programa.bloques.find((x) => x && x.id === uso.destino) : null;
  const def = b ? bloqueDe(b.tipo) : null;
  const detalle = [];
  if (def && def.clase === 'especial' && uso.entrada) detalle.push(uso.entrada);
  if (uso.negada) detalle.push('negada');
  return detalle.length ? `${uso.destino} (${detalle.join(', ')})` : uso.destino;
}

/** Cómo se carga cada tiempo de un bloque en el LOGO!: ['TH: 30:00 en segundos', 'TL: 05:00 en minutos']. */
function comoCargar(bloque, def) {
  const p = parametrosDe(def.id, bloque.parametros);
  return def.parametros.filter((d) => d.tipo === 'tiempo').map((d) => {
    const enLogo = tiempoEnLogo(p[d.id]);
    return `${d.id}: ${enLogo.valor} en ${enLogo.nombreBase}${enLogo.exacto ? '' : ' (redondeado: el equipo no puede guardar el valor exacto)'}`;
  });
}

/**
 * Todo lo necesario para imprimir un programa y volver a armarlo a mano en LOGO!Soft Comfort.
 * Devuelve:
 *   { nombre, equipo, ejemplo, aVerificar, cantidadDeBloques, maximoDeBloques, errores,
 *     avisos: [texto], supuestos: [texto],
 *     entradas: [{ id, nombre, usada, usadaEn: ['B001', 'B005 (En)'] }]            (las 8, usadas o libres)
 *     salidas:  [{ id, nombre, conectada, vieneDe: 'B004', usadaEn: [] }]           (las 4)
 *     marcas:   [{ id, nombre, conectada, vieneDe, usadaEn, especial }]             (solo las que se usan)
 *     bloques:  [{ id, tipo, nombre, nota, descripcion, entradas: ['I1', 'B002 (negada)'] o ['Trg: B002'],
 *                  conexiones: [{ entrada, nombre, ref, negada, conectada }],
 *                  parametros: 'T = 5 s', comoCargar: ['T: 05:00 en segundos'], salidaHacia: ['B004', 'Q1'] }]
 *     pasos: [texto] }
 * Los bloques van por número: LOGO!Soft Comfort los numera en el orden en que se colocan.
 */
export function listadoDelPrograma(programaDado) {
  // Lo que no es un programa se lista como un programa vacío, con el error a la vista: no rompe la pantalla.
  const esPrograma = programaDado != null && typeof programaDado === 'object' && Array.isArray(programaDado.bloques);
  const programa = esPrograma ? programaDado : { nombre: 'Programa', bloques: [], salidas: {} };
  const usos = usosDelPrograma(programa);
  const conNombre = (id) => { const n = nombreDe(programa, id); return n ? `${id} (${n})` : id; };
  const usadaEn = (id) => (usos.get(id) || []).map((u) => textoUso(programa, u));
  const salidasDelPrograma = programa.salidas && typeof programa.salidas === 'object' && !Array.isArray(programa.salidas) ? programa.salidas : {};
  const refDe = (s) => (propia(salidasDelPrograma, s) ? salidasDelPrograma[s] : null);
  const problemas = validarPrograma(programaDado);
  const errores = problemas.filter((x) => x.nivel === 'error');

  // --- tabla de entradas, salidas y marcas ---
  const entradas = ENTRADAS.map((id) => ({ id, nombre: nombreDe(programa, id), usada: usos.has(id), usadaEn: usadaEn(id) }));
  const filaDeSalida = (id) => ({ id, nombre: nombreDe(programa, id), conectada: leerRef(refDe(id)) != null, vieneDe: textoRef(refDe(id)), usadaEn: usadaEn(id) });
  const salidas = SALIDAS.map(filaDeSalida);
  const marcas = MARCAS.filter((m) => leerRef(refDe(m)) != null || usos.has(m))
    .map((m) => ({ ...filaDeSalida(m), especial: propia(MARCAS_ESPECIALES, m) ? MARCAS_ESPECIALES[m] : '' }));

  // --- bloques, por número ---
  const lista = programa.bloques.filter((b) => b && typeof b === 'object' && esIdDeBloque(b.id)).slice().sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const lugar = new Map(lista.map((b, i) => [b.id, i]));
  const bloques = lista.map((b) => {
    const def = bloqueDe(b.tipo);
    const refs = Array.isArray(b.entradas) ? b.entradas : [];
    const conexiones = (def ? def.entradas : []).map((e, i) => {
      const r = leerRef(refs[i]);
      return { entrada: e.id, nombre: e.nombre, ref: r ? r.de : null, negada: !!r && r.negada, conectada: !!r };
    });
    // En AND, OR y demás el lugar de cada entrada da lo mismo: se listan solo las conectadas.
    const basico = !!def && def.clase === 'basico';
    const textos = conexiones.map((c, i) => ({ c, t: textoRef(refs[i]) }))
      .filter((x) => !basico || x.c.conectada)
      .map((x) => (basico ? x.t : `${x.c.entrada}: ${x.t}`));
    return {
      id: b.id, tipo: b.tipo, clase: def ? def.clase : '', nombre: def ? def.nombre : 'Bloque desconocido', nota: typeof b.nota === 'string' ? b.nota : '',
      descripcion: def ? def.descripcion : '',
      entradas: textos, conexiones,
      parametros: textoParametros(b), comoCargar: def ? comoCargar(b, def) : [],
      salidaHacia: usadaEn(b.id),
    };
  });

  // --- avisos ---
  const avisos = [AVISO_GRABAR];
  if (programa.ejemplo === true || programa.aVerificar === true) avisos.push(AVISO_A_VERIFICAR);
  if (errores.length) avisos.push(`El programa tiene ${errores.length} ${errores.length === 1 ? 'error' : 'errores'} sin resolver. No lo cargues en un equipo así: ${errores[0].texto}`);
  const salteados = lista.some((b, i) => b.id !== idBloque(i + 1));
  if (salteados) avisos.push('Los números de bloque no van de corrido. LOGO!Soft Comfort numera los bloques solo, en el orden en que se colocan, así que algunos te van a quedar con otro número. Para que coincidan, renumerá el programa antes de imprimir.');
  const supuestos = Array.isArray(programa.supuestos) ? programa.supuestos.filter((s) => typeof s === 'string' && s) : [];

  // --- pasos para cargarlo a mano ---
  const pasos = [];
  pasos.push(`Abrí LOGO!Soft Comfort en la computadora y empezá un programa nuevo en diagrama de bloques (FBD). Elegí el equipo ${MODELO.familia} modelo ${MODELO.id}.`);
  const usadas = entradas.filter((e) => e.usada);
  if (usadas.length) pasos.push(`Colocá las entradas que usa el programa y escribile el nombre a cada una: ${usadas.map((e) => conNombre(e.id)).join(', ')}.`);
  if (bloques.length) {
    pasos.push(`Colocá los ${bloques.length} bloques en el orden de este listado, de ${bloques[0].id} a ${bloques[bloques.length - 1].id}. LOGO!Soft Comfort los numera solo a medida que se colocan: en ese orden deberían quedar con el mismo número. Si alguno queda con otro número, anotalo en esta hoja: lo que importa son las conexiones.`);
    if (bloques.some((b) => b.comoCargar.length)) pasos.push('Los tiempos se cargan con dos números y una base: en segundos son segundos y centésimas, en minutos son minutos y segundos, y en horas son horas y minutos.');
    if (bloques.some((b) => b.conexiones.some((c) => c.negada))) pasos.push('Una entrada negada se da vuelta sobre la misma entrada del bloque: en LOGO!Soft Comfort queda marcada con un punto. Un bloque NOT puesto antes hace lo mismo, pero corre los números de los bloques que siguen.');
  }
  bloques.forEach((b, i) => {
    const partes = [`${b.id} · ${b.nombre}${b.nota ? ` (${b.nota})` : ''}.`];
    const conectadas = b.conexiones.filter((c) => c.conectada);
    if (conectadas.length) {
      const texto = conectadas.map((c) => {
        const origen = `${c.ref === 'hi' || c.ref === 'lo' ? c.ref : conNombre(c.ref)}${c.negada ? ' negada' : ''}`;
        const despues = lugar.has(c.ref) && lugar.get(c.ref) > i ? ' (se une cuando esté colocado ese bloque)' : '';
        return `${b.clase === 'basico' ? '' : `${c.entrada} ← `}${origen}${despues}`;
      }).join('; ');
      partes.push(`Entradas: ${texto}.`);
    }
    if (b.parametros) partes.push(`Valores: ${b.parametros}.`);
    if (b.comoCargar.length) partes.push(`En el equipo: ${b.comoCargar.join('; ')}.`);
    pasos.push(partes.join(' '));
  });
  const conectadas = [...salidas, ...marcas].filter((s) => s.conectada);
  if (conectadas.length) {
    const texto = conectadas.map((s) => {
      const r = leerRef(refDe(s.id));
      const origen = r.clase === 'hi' || r.clase === 'lo' ? r.de : conNombre(r.de);
      return `${conNombre(s.id)} ← ${origen}${r.negada ? ' negada (poné un bloque NOT antes)' : ''}`;
    }).join('; ');
    pasos.push(`Colocá las salidas${marcas.some((m) => m.conectada) ? ' y las marcas' : ''}, escribiles el nombre y unilas: ${texto}.`);
  }
  pasos.push('Revisá bloque por bloque contra este listado: tipo, conexiones y valores.');
  pasos.push('Probá el programa en la simulación de LOGO!Soft Comfort y compará con la simulación de esta app: tienen que hacer lo mismo. Si no coinciden, vale lo que hace LOGO!Soft Comfort.');
  pasos.push('Pasá el programa al LOGO! desde LOGO!Soft Comfort, con el cable de red. Esta app no puede grabar el programa en el equipo: desde una página web no se puede.');
  if (programa.ejemplo === true || programa.aVerificar === true) pasos.push('Antes de dejarlo en una máquina: este programa es una propuesta a verificar. Revisalo contra el circuito real, probá cada entrada y cada salida, y reemplazalo por el programa real del taller.');

  return {
    nombre: typeof programa.nombre === 'string' ? programa.nombre : 'Programa',
    equipo: MODELO.nombre,
    ejemplo: programa.ejemplo === true,
    aVerificar: programa.ejemplo === true || programa.aVerificar === true,
    cantidadDeBloques: bloques.length,
    maximoDeBloques: MODELO.maxBloques,
    errores: errores.length,
    avisos, supuestos, entradas, salidas, marcas, bloques, pasos,
  };
}

/** El listado como texto corrido, para imprimir, copiar o mandar por mensaje. */
export function textoDelPrograma(programa) {
  const l = listadoDelPrograma(programa);
  const lineas = [`PROGRAMA DE LOGO! · ${l.nombre}`, `Equipo: ${l.equipo} · ${l.cantidadDeBloques} de ${l.maximoDeBloques} bloques`, ''];
  l.avisos.forEach((a) => lineas.push(`ATENCIÓN: ${a}`));
  lineas.push('', 'ENTRADAS');
  l.entradas.forEach((e) => lineas.push(`  ${e.id}  ${e.nombre || '(sin nombre)'} — ${e.usada ? `se usa en ${e.usadaEn.join(', ')}` : 'libre'}`));
  lineas.push('', 'SALIDAS');
  l.salidas.forEach((s) => lineas.push(`  ${s.id}  ${s.nombre || '(sin nombre)'} ← ${s.vieneDe}`));
  if (l.marcas.length) {
    lineas.push('', 'MARCAS');
    l.marcas.forEach((m) => lineas.push(`  ${m.id}  ${m.nombre || '(sin nombre)'} ← ${m.vieneDe}${m.usadaEn.length ? ` — se usa en ${m.usadaEn.join(', ')}` : ''}`));
  }
  lineas.push('', 'BLOQUES');
  l.bloques.forEach((b) => {
    lineas.push(`  ${b.id}  ${b.nombre}${b.nota ? ` — ${b.nota}` : ''}`);
    if (b.entradas.length) lineas.push(`        Entradas: ${b.entradas.join(', ')}`);
    if (b.parametros) lineas.push(`        Valores: ${b.parametros}`);
    if (b.comoCargar.length) lineas.push(`        En el equipo: ${b.comoCargar.join('; ')}`);
    lineas.push(`        Salida hacia: ${b.salidaHacia.length ? b.salidaHacia.join(', ') : 'nada'}`);
  });
  lineas.push('', 'CÓMO CARGARLO EN LOGO!Soft Comfort');
  l.pasos.forEach((p, i) => lineas.push(`  ${i + 1}. ${p}`));
  if (l.supuestos.length) {
    lineas.push('', 'A VERIFICAR ANTES DE USARLO');
    l.supuestos.forEach((s) => lineas.push(`  - ${s}`));
  }
  return lineas.join('\n');
}
