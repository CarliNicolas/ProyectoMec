// Programa del PLC Siemens LOGO! 8 (modelo 230RCE) en bloques (FBD): el catálogo de bloques con su
// comportamiento y las funciones para armar, revisar y limpiar un programa. Sin pantalla.
//
// Un programa es JSON plano, se puede guardar tal cual:
//   { version: 1, nombre, modelo: '230RCE', ejemplo, aVerificar, supuestos: [texto],
//     nombres: { I1: 'Marcha', Q1: 'Soplador' },
//     bloques: [{ id: 'B001', tipo, entradas: [ref | null], parametros: {}, x, y, nota }],
//     salidas: { Q1: ref | null, ..., M1: ref } }
//   ref = 'I1'..'I8' | 'Q1'..'Q4' | 'M1'..'M64' | 'B001' | 'hi' | 'lo', o { de: ref, negada: true }.
//   x, y: lugar del bloque en el diagrama, en mm de hoja. Los tiempos van en segundos.
//
// De dónde sale el comportamiento: del manual del LOGO! 8, no de un equipo medido en el taller.
// Lo que no es igual al equipo está en DIFERENCIAS y en el campo "diferencias" de cada bloque.
// Esta app NO graba el programa en el equipo (desde una página web no se puede): se simula acá
// y se vuelve a cargar a mano en LOGO!Soft Comfort con el listado de documento.js.

export const MODELO = {
  id: '230RCE', nombre: 'Siemens LOGO! 230RCE', familia: 'LOGO! 8',
  entradas: 8, salidas: 4, marcas: 64, maxBloques: 400,
};

const serie = (letra, n) => Array.from({ length: n }, (_, i) => `${letra}${i + 1}`);
export const ENTRADAS = serie('I', MODELO.entradas);
export const SALIDAS = serie('Q', MODELO.salidas);
export const MARCAS = serie('M', MODELO.marcas);

/** Marcas que en el equipo hacen algo más que guardar un valor (según el manual del LOGO! 8). */
const LUZ = (m) => `${m} maneja una de las luces de fondo de la pantalla del LOGO! o de la pantalla de texto externa.`;
export const MARCAS_ESPECIALES = {
  M8: 'M8 es la marca de arranque: el equipo la prende sola durante el primer ciclo del programa.',
  M25: LUZ('M25'),
  M26: LUZ('M26'),
  M27: 'M27 cambia el juego de letras de los textos de aviso.',
  M28: LUZ('M28'),
  M29: LUZ('M29'),
  M30: LUZ('M30'),
  M31: LUZ('M31'),
};

export const AVISO_GRABAR = 'Esta app no puede grabar el programa en el LOGO!: desde una página web no se puede. Lo que te da es el programa simulado y un listado claro para volver a cargarlo en LOGO!Soft Comfort y pasarlo al equipo desde ahí.';
export const AVISO_A_VERIFICAR = 'PROPUESTA A VERIFICAR: este programa es un ejemplo, armado sin conocer el circuito ni el programa real del taller. Antes de usarlo en una máquina hay que revisarlo y reemplazarlo por el programa real.';

/** En qué se diferencia esta simulación de un LOGO! de verdad. Para mostrar junto al simulador. */
export const DIFERENCIAS = [
  'Cada paso de la simulación es un ciclo del programa. El equipo real hace un ciclo cada pocos milésimos de segundo; acá el ciclo dura lo que dure el paso, así que un tiempo puede cumplirse hasta un paso más tarde.',
  'Cuando un bloque lee una salida (Q) o una marca (M), recibe el valor que quedó al final del ciclo anterior, como dice el manual. Por eso cada marca intercalada atrasa un ciclo.',
  'No hay remanencia: al reiniciar la simulación, tiempos, contadores y relés arrancan de cero. En el equipo se puede elegir que algunos bloques conserven su estado después de un corte de luz.',
  'Los tiempos van en segundos, con centésimas. En el equipo se cargan con una base (segundos, minutos u horas) y llegan hasta 99:59 horas.',
  'M8 se prende sola en el primer ciclo, como en el equipo. Las marcas M25 a M31 (luces de pantalla y juego de letras) se simulan como marcas comunes.',
  'El temporizador semanal tiene una sola leva (el equipo tiene tres) y usa el reloj de la simulación, no el del equipo.',
  'Si una entrada ya está prendida en el primer ciclo, los bloques que trabajan con el cambio de 0 a 1 lo toman como un cambio.',
  'Están los bloques más usados. Faltan los analógicos, los textos de aviso, el registro de desplazamiento, las teclas del equipo, las entradas de red y los módulos de ampliación.',
  'Se controla la cantidad de bloques (400), pero no la memoria de programa que ocupa cada uno en el equipo.',
];

// ---------------------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------------------
const propia = (o, k) => o != null && typeof o === 'object' && typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k);
const campo = (o, k) => (propia(o, k) ? o[k] : undefined);
const texto = (v, max = 80) => (typeof v === 'string' || typeof v === 'number' ? String(v).replace(/[\u0000-\u001f]/g, ' ').slice(0, max).trim() : '');
const numero = (v, def, min = -100000, max = 100000) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : def);
/** Para nombrar en un mensaje algo que llegó de afuera, sin confiar en lo que es. */
const dicho = (v) => (typeof v === 'string' ? `"${texto(v, 24)}"` : typeof v === 'number' ? String(v) : 'un dato que no se entiende');

const RE_BLOQUE = /^B\d{3}$/;
const RE_REF = /^(?:I[1-8]|Q[1-4]|M(?:[1-9]|[1-5]\d|6[0-4])|B\d{3}|hi|lo)$/;

export const idBloque = (n) => `B${String(n).padStart(3, '0')}`;
export const esIdDeBloque = (id) => typeof id === 'string' && RE_BLOQUE.test(id) && id !== 'B000';
export const esEntrada = (id) => typeof id === 'string' && /^I[1-8]$/.test(id);
export const esSalida = (id) => typeof id === 'string' && /^Q[1-4]$/.test(id);
export const esMarca = (id) => typeof id === 'string' && /^M(?:[1-9]|[1-5]\d|6[0-4])$/.test(id);

/**
 * Lee una conexión. Devuelve { de, negada, clase } con clase 'I' | 'Q' | 'M' | 'B' | 'hi' | 'lo',
 * o null si no está conectada o no se entiende. Nunca acepta nombres heredados de Object.
 */
export function leerRef(ref) {
  let de = ref;
  let alReves = false;
  if (ref != null && typeof ref === 'object') {
    if (Array.isArray(ref) || !propia(ref, 'de')) return null;
    de = ref.de;
    const n = campo(ref, 'negada');
    // "negada" que no es sí o no (un texto, un número) no se adivina: sacarla en silencio cambiaría la lógica.
    if (n !== undefined && typeof n !== 'boolean') return null;
    alReves = n === true;
  }
  if (typeof de !== 'string' || !RE_REF.test(de) || de === 'B000') return null;
  return { de, negada: alReves, clase: de === 'hi' || de === 'lo' ? de : de[0] };
}

/** Deja una conexión en su forma guardable. null = sin conectar. Lanza Error si no se entiende. */
export function normalizarRef(ref) {
  if (ref == null) return null;
  const r = leerRef(ref);
  if (!r && typeof ref === 'object' && !Array.isArray(ref) && leerRef(campo(ref, 'de')) && typeof campo(ref, 'de') === 'string') throw new Error(`Conexión que no vale: en ${campo(ref, 'de')} no se entiende si va negada o no.`);
  if (!r) throw new Error(`Conexión que no vale: ${dicho(ref != null && typeof ref === 'object' ? campo(ref, 'de') : ref)}. Tiene que ser I1 a I8, Q1 a Q4, M1 a M64, un bloque (B001), hi o lo.`);
  return r.negada ? { de: r.de, negada: true } : r.de;
}

/** Conexión negada: el bloque recibe lo contrario de lo que vale la señal. */
export const negada = (ref) => {
  const r = leerRef(ref);
  if (!r) throw new Error(`Conexión que no vale: ${dicho(ref)}.`);
  return r.negada ? r.de : { de: r.de, negada: true };
};

/** Nombre que le puso el usuario a una entrada, salida o marca ('' si no tiene). */
export function nombreDe(programa, id) {
  return programa && (esEntrada(id) || esSalida(id) || esMarca(id)) ? texto(campo(programa.nombres, id), 40) : '';
}

// ---------------------------------------------------------------------------
// Tiempos, horas y días como texto
// ---------------------------------------------------------------------------
export const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']; // como Date.getDay()

const coma = (n) => String(n).replace('.', ',');
const dos = (n) => String(n).padStart(2, '0');

/** Un tiempo en segundos escrito para leer: '5 s', '0,5 s', '1 min 30 s', '4 h'. */
export function textoTiempo(seg) {
  const cent = Math.round(seg * 100);
  if (cent < 6000 || cent % 100 !== 0) return `${coma(cent / 100)} s`;
  const s = cent / 100;
  const partes = [[Math.floor(s / 3600), 'h'], [Math.floor((s % 3600) / 60), 'min'], [s % 60, 's']];
  return partes.filter((x) => x[0] > 0).map((x) => `${x[0]} ${x[1]}`).join(' ');
}

/**
 * Cómo se carga un tiempo en el LOGO!: dos números y una base.
 * En segundos son segundos:centésimas, en minutos son minutos:segundos y en horas son horas:minutos.
 * exacto = false si el equipo no puede guardar ese tiempo tal cual (se muestra el más cercano).
 */
export function tiempoEnLogo(seg) {
  const cerca = (a, b) => Math.abs(a - b) < 1e-6;
  const cent = Math.round(seg * 100);
  if (cent <= 9999) return { valor: `${dos(Math.floor(cent / 100))}:${dos(cent % 100)}`, base: 's', nombreBase: 'segundos', exacto: cerca(seg * 100, cent) };
  const s = Math.round(seg);
  if (s <= 5999) return { valor: `${dos(Math.floor(s / 60))}:${dos(s % 60)}`, base: 'm', nombreBase: 'minutos', exacto: cerca(seg, s) };
  const min = Math.min(5999, Math.round(seg / 60));
  return { valor: `${dos(Math.floor(min / 60))}:${dos(min % 60)}`, base: 'h', nombreBase: 'horas', exacto: cerca(seg, min * 60) };
}

/** Minutos desde la medianoche como 'hh:mm'. */
export const textoHora = (minutos) => (minutos == null ? 'sin hora' : `${dos(Math.floor(minutos / 60))}:${dos(minutos % 60)}`);

/** Lista de días (0 = domingo) escrita para leer: 'lunes a viernes', 'todos los días'. */
export function textoDias(dias) {
  const semana = [1, 2, 3, 4, 5, 6, 0]; // para leer, la semana empieza el lunes
  const lugares = semana.map((d, i) => (dias.indexOf(d) >= 0 ? i : -1)).filter((i) => i >= 0);
  const orden = lugares.map((i) => semana[i]);
  if (!orden.length) return 'ningún día';
  if (orden.length === 7) return 'todos los días';
  const seguidos = lugares.every((p, i) => i === 0 || p === lugares[i - 1] + 1);
  if (seguidos && orden.length > 2) return `${DIAS[orden[0]]} a ${DIAS[orden[orden.length - 1]]}`;
  const nombres = orden.map((d) => DIAS[d]);
  return nombres.length === 1 ? nombres[0] : `${nombres.slice(0, -1).join(', ')} y ${nombres[nombres.length - 1]}`;
}

// ---------------------------------------------------------------------------
// Parámetros de los bloques
// ---------------------------------------------------------------------------
const MAX_TIEMPO = 99 * 3600 + 59 * 60; // 99:59 horas, el tope del equipo
const MAX_CUENTA = 999999;

const pTiempo = (id, nombre, def, ayuda) => ({ id, nombre, tipo: 'tiempo', unidad: 's', min: 0, max: MAX_TIEMPO, def, ayuda });
const pCuenta = (id, nombre, def, ayuda) => ({ id, nombre, tipo: 'entero', unidad: 'pulsos', min: 0, max: MAX_CUENTA, def, ayuda });
const pHora = (id, nombre, def, ayuda) => ({ id, nombre, tipo: 'hora', unidad: 'hh:mm', min: 0, max: 1439, def, admiteNulo: true, ayuda });

/**
 * Lee un parámetro contra su definición. Devuelve { valor, ok }: valor es siempre uno que el bloque
 * puede usar; ok = false si lo que vino no servía y hubo que corregirlo o poner el valor por defecto.
 */
export function leerParametro(def, v) {
  const copia = (x) => (Array.isArray(x) ? [...x] : x);
  if (v === undefined) return { valor: copia(def.def), ok: true };
  if (def.tipo === 'tiempo' || def.tipo === 'entero') {
    if (typeof v !== 'number' || !Number.isFinite(v)) return { valor: def.def, ok: false };
    const redondo = def.tipo === 'entero' ? Math.round(v) : Math.round(v * 100) / 100;
    const valor = Math.min(def.max, Math.max(def.min, redondo));
    return { valor, ok: v >= def.min && v <= def.max && (def.tipo !== 'entero' || Number.isInteger(v)) };
  }
  if (def.tipo === 'opcion') {
    const ok = def.opciones.some((o) => o.id === v);
    return { valor: ok ? v : def.def, ok };
  }
  if (def.tipo === 'hora') {
    if (v === null) return { valor: def.admiteNulo ? null : def.def, ok: !!def.admiteNulo };
    if (typeof v === 'number' && Number.isInteger(v) && v >= def.min && v <= def.max) return { valor: v, ok: true };
    const m = typeof v === 'string' ? /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(v) : null; // también 'hh:mm'
    return m ? { valor: Number(m[1]) * 60 + Number(m[2]), ok: true } : { valor: def.def, ok: false };
  }
  if (def.tipo === 'dias') {
    if (!Array.isArray(v) || v.length > 7) return { valor: copia(def.def), ok: false };
    const dias = [0, 1, 2, 3, 4, 5, 6].filter((d) => v.indexOf(d) >= 0);
    return { valor: dias, ok: dias.length === v.length };
  }
  return { valor: copia(def.def), ok: false };
}

/** Los parámetros de un bloque completos y listos para usar: lo que falta o no sirve toma el valor por defecto. */
export function parametrosDe(tipo, parametros) {
  const def = bloqueDe(tipo);
  const res = {};
  if (def) def.parametros.forEach((p) => { res[p.id] = leerParametro(p, campo(parametros, p.id)).valor; });
  return res;
}

/** Un parámetro escrito para leer: 'T = 5 s', 'Días: lunes a viernes'. */
export function textoParametro(def, valor) {
  if (def.tipo === 'tiempo') return `${def.id} = ${textoTiempo(valor)}`;
  if (def.tipo === 'entero') return `${def.id} = ${valor}`;
  if (def.tipo === 'opcion') return `${def.nombre}: ${(def.opciones.find((o) => o.id === valor) || { nombre: valor }).nombre}`;
  if (def.tipo === 'hora') return `${def.nombre}: ${textoHora(valor)}`;
  if (def.tipo === 'dias') return `${def.nombre}: ${textoDias(valor)}`;
  return `${def.id} = ${valor}`;
}

/** Todos los parámetros de un bloque en un renglón: 'TH = 30 s; TL = 5 min'. '' si no tiene. */
export function textoParametros(bloque) {
  const def = bloqueDe(bloque && bloque.tipo);
  if (!def) return '';
  const p = parametrosDe(def.id, bloque.parametros);
  return def.parametros.map((d) => textoParametro(d, p[d.id])).join('; ');
}

// ---------------------------------------------------------------------------
// Catálogo de bloques
//   entradas: en el orden en que están dibujadas en el bloque, de arriba hacia abajo.
//     sinConectar = lo que vale la entrada si no se le conecta nada (así lo hace el equipo).
//   evaluar(e, p, m, dt, reloj) -> true / false. Se llama una vez por ciclo.
//     e = valor de cada entrada; p = parámetros; m = memoria del bloque (se modifica);
//     dt = ms que pasaron desde el ciclo anterior; reloj = { dia, minutos }.
//   Un tiempo que arranca en un ciclo empieza en cero: el dt de ese ciclo no cuenta.
// ---------------------------------------------------------------------------
const TOL = 1e-6; // ms: para que una suma con decimales no deje un tiempo un ciclo tarde
const aMs = (seg) => Math.round(seg * 1000);
const ent = (id, nombre, obligatoria, sinConectar = false) => ({ id, nombre, obligatoria, sinConectar });
const cuatro = (sinConectar) => [1, 2, 3, 4].map((n) => ent(`In${n}`, `Entrada ${n}`, false, sinConectar));
const sinMemoria = () => ({});
const conTiempo = () => ({ q: false, t: null, previa: false, restante: null });
const resto = (m, total) => { m.restante = m.t == null ? null : Math.max(0, total - m.t); return m.q; };

export const BLOQUES = [
  // ------------------------------ funciones básicas ------------------------------
  {
    id: 'AND', clase: 'basico', nombre: 'AND', simbolo: '&', salidaNegada: false,
    descripcion: 'Prende la salida solo si todas las entradas conectadas están prendidas. Es como poner contactos en serie.',
    entradas: cuatro(true), minimoConectadas: 1, parametros: [], memoria: sinMemoria,
    evaluar: (e) => e.every(Boolean),
    diferencias: 'Como en el equipo, una entrada sin conectar vale 1. No está la variante "AND con evaluación de flanco".',
  },
  {
    id: 'NAND', clase: 'basico', nombre: 'NAND', simbolo: '&', salidaNegada: true,
    descripcion: 'Lo contrario del AND: la salida se apaga solo cuando todas las entradas conectadas están prendidas.',
    entradas: cuatro(true), minimoConectadas: 1, parametros: [], memoria: sinMemoria,
    evaluar: (e) => !e.every(Boolean),
    diferencias: 'Como en el equipo, una entrada sin conectar vale 1. No está la variante "NAND con evaluación de flanco".',
  },
  {
    id: 'OR', clase: 'basico', nombre: 'OR', simbolo: '≥1', salidaNegada: false,
    descripcion: 'Prende la salida si al menos una entrada está prendida. Es como poner contactos en paralelo.',
    entradas: cuatro(false), minimoConectadas: 1, parametros: [], memoria: sinMemoria,
    evaluar: (e) => e.some(Boolean),
    diferencias: 'Como en el equipo, una entrada sin conectar vale 0.',
  },
  {
    id: 'NOR', clase: 'basico', nombre: 'NOR', simbolo: '≥1', salidaNegada: true,
    descripcion: 'Lo contrario del OR: la salida está prendida solo cuando todas las entradas están apagadas.',
    entradas: cuatro(false), minimoConectadas: 1, parametros: [], memoria: sinMemoria,
    evaluar: (e) => !e.some(Boolean),
    diferencias: 'Como en el equipo, una entrada sin conectar vale 0.',
  },
  {
    id: 'XOR', clase: 'basico', nombre: 'XOR', simbolo: '=1', salidaNegada: false,
    descripcion: 'Prende la salida cuando las dos entradas están distintas: una prendida y la otra apagada.',
    entradas: [ent('In1', 'Entrada 1', false, false), ent('In2', 'Entrada 2', false, false)], minimoConectadas: 1, parametros: [], memoria: sinMemoria,
    evaluar: (e) => e[0] !== e[1],
    diferencias: 'Como en el equipo, una entrada sin conectar vale 0.',
  },
  {
    id: 'NOT', clase: 'basico', nombre: 'NOT', simbolo: '1', salidaNegada: true,
    descripcion: 'Da vuelta la señal: si la entrada está prendida la salida se apaga, y al revés.',
    entradas: [ent('In1', 'Entrada', true, true)], minimoConectadas: 1, parametros: [], memoria: sinMemoria,
    evaluar: (e) => !e[0],
    diferencias: 'Según el manual, la entrada sin conectar vale 1 (la salida queda apagada). Acá además se marca como error, porque un NOT sin entrada no sirve.',
  },

  // ------------------------------ funciones especiales ------------------------------
  {
    id: 'retardo-conexion', clase: 'especial', nombre: 'Retardo a la conexión', simbolo: 'T↑',
    descripcion: 'La salida se prende recién cuando la entrada lleva prendida el tiempo T sin cortarse. Si la entrada se apaga, la salida se apaga en el acto.',
    entradas: [ent('Trg', 'Disparo', true)], minimoConectadas: 0,
    parametros: [pTiempo('T', 'Tiempo de espera para prender', 5, 'Cuánto tiene que estar prendida la entrada antes de que prenda la salida.')],
    memoria: conTiempo,
    evaluar: ([trg], p, m, dt) => {
      const T = aMs(p.T);
      if (!trg) { m.q = false; m.t = null; } else if (!m.q) {
        m.t = m.t == null ? 0 : m.t + dt;
        if (m.t >= T - TOL) { m.q = true; m.t = null; }
      }
      return resto(m, T);
    },
    diferencias: 'Sin remanencia. Con T = 0 la salida prende en el mismo ciclo que la entrada.',
  },
  {
    id: 'retardo-desconexion', clase: 'especial', nombre: 'Retardo a la desconexión', simbolo: 'T↓',
    descripcion: 'La salida se prende junto con la entrada y, cuando la entrada se apaga, sigue prendida el tiempo T. R la apaga en el acto.',
    entradas: [ent('Trg', 'Disparo', true), ent('R', 'Reset', false)], minimoConectadas: 0,
    parametros: [pTiempo('T', 'Tiempo que sigue prendida', 5, 'Cuánto sigue prendida la salida después de que se apaga la entrada.')],
    memoria: conTiempo,
    evaluar: ([trg, r], p, m, dt) => {
      const T = aMs(p.T);
      if (r) { m.q = false; m.t = null; } else if (trg) { m.q = true; m.t = null; } else if (m.q) {
        m.t = m.t == null ? 0 : m.t + dt; // la cuenta arranca en el ciclo en que se apaga la entrada
        if (m.t >= T - TOL) { m.q = false; m.t = null; }
      }
      return resto(m, T);
    },
    diferencias: 'Sin remanencia. Detalle sin confirmar con el equipo: si R se suelta mientras Trg sigue prendida, acá la salida vuelve a prender en el acto.',
  },
  {
    id: 'retardo-conexion-desconexion', clase: 'especial', nombre: 'Retardo a la conexión/desconexión', simbolo: 'T↑↓',
    descripcion: 'Tarda TH en prender después de que se prende la entrada y TL en apagar después de que se apaga. Los cambios más cortos que esos tiempos se ignoran.',
    entradas: [ent('Trg', 'Disparo', true)], minimoConectadas: 0,
    parametros: [
      pTiempo('TH', 'Tiempo de espera para prender', 5, 'Cuánto tiene que estar prendida la entrada antes de que prenda la salida.'),
      pTiempo('TL', 'Tiempo de espera para apagar', 5, 'Cuánto tiene que estar apagada la entrada antes de que se apague la salida.'),
    ],
    memoria: conTiempo,
    evaluar: ([trg], p, m, dt) => {
      const total = aMs(trg ? p.TH : p.TL);
      if (trg === m.q) m.t = null; // la salida ya está como la entrada: no hay nada contando
      else {
        m.t = m.t == null ? 0 : m.t + dt;
        if (m.t >= total - TOL) { m.q = trg; m.t = null; }
      }
      return resto(m, total);
    },
    diferencias: 'Sin remanencia.',
  },
  {
    id: 'retardo-conexion-memoria', clase: 'especial', nombre: 'Retardo a la conexión con memoria', simbolo: 'T↑M',
    descripcion: 'Con un pulso en la entrada empieza a contar y, pasado el tiempo T, prende la salida aunque la entrada ya se haya apagado. Solo se apaga con R.',
    entradas: [ent('Trg', 'Disparo', true), ent('R', 'Reset', true)], minimoConectadas: 0,
    parametros: [pTiempo('T', 'Tiempo de espera para prender', 5, 'Cuánto pasa entre el pulso de la entrada y el encendido de la salida.')],
    memoria: conTiempo,
    evaluar: ([trg, r], p, m, dt) => {
      const T = aMs(p.T);
      if (r) { m.q = false; m.t = null; } else if (!m.q) {
        if (m.t != null) m.t += dt; // otro pulso mientras cuenta no cambia nada
        else if (trg && !m.previa) m.t = 0;
        if (m.t != null && m.t >= T - TOL) { m.q = true; m.t = null; }
      }
      m.previa = trg;
      return resto(m, T);
    },
    diferencias: 'Sin remanencia. Arranca con el cambio de 0 a 1 de Trg: si R se suelta con Trg ya prendida, espera el próximo pulso.',
  },
  {
    id: 'rele-barrido', clase: 'especial', nombre: 'Relé de barrido (salida de impulsos)', simbolo: 'PULSO',
    descripcion: 'Cuando la entrada se prende, la salida da un pulso de duración T. Si la entrada se apaga antes, el pulso se corta.',
    entradas: [ent('Trg', 'Disparo', true)], minimoConectadas: 0,
    parametros: [pTiempo('T', 'Duración del pulso', 5, 'Cuánto dura prendida la salida.')],
    memoria: conTiempo,
    evaluar: ([trg], p, m, dt) => {
      const T = aMs(p.T);
      if (!trg) { m.q = false; m.t = null; } else if (!m.previa) {
        m.q = T > 0;
        m.t = m.q ? 0 : null;
      } else if (m.q) {
        m.t += dt;
        if (m.t >= T - TOL) { m.q = false; m.t = null; }
      }
      m.previa = trg;
      return resto(m, T);
    },
    diferencias: 'Sin remanencia. No está la variante "relé de barrido disparado por flanco".',
  },
  {
    id: 'generador-impulsos', clase: 'especial', nombre: 'Generador de impulsos asíncrono', simbolo: 'GEN',
    descripcion: 'Mientras En está prendida, la salida prende y apaga sola: TH prendida y TL apagada, empezando por prendida. Con Inv prendida sale al revés.',
    entradas: [ent('En', 'Habilitación', true), ent('Inv', 'Invertir', false)], minimoConectadas: 0,
    parametros: [
      pTiempo('TH', 'Tiempo prendida', 1, 'Cuánto dura cada pulso.'),
      pTiempo('TL', 'Tiempo apagada', 1, 'Cuánto dura la pausa entre dos pulsos.'),
    ],
    memoria: conTiempo,
    evaluar: ([en, inv], p, m, dt) => {
      const TH = aMs(p.TH);
      const periodo = TH + aMs(p.TL);
      if (!en) { m.q = false; m.t = null; m.restante = null; return false; }
      m.t = m.t == null ? 0 : m.t + dt;
      let pulso = false;
      m.restante = null;
      if (periodo > 0) {
        // Se guarda en qué parte de la vuelta está: así un paso largo cae en el mismo lugar que varios cortos.
        m.t %= periodo;
        if (periodo - m.t < TOL) m.t = 0;
        pulso = m.t < TH - TOL;
        m.restante = pulso ? TH - m.t : periodo - m.t;
      }
      m.q = inv ? !pulso : pulso;
      return m.q;
    },
    diferencias: 'Sin remanencia. Si un paso de la simulación dura más que TH o TL, se saltea pulsos: para verlos hay que dar pasos más cortos.',
  },
  {
    id: 'rele-autoenclavador', clase: 'especial', nombre: 'Relé autoenclavador', simbolo: 'RS',
    descripcion: 'Se prende con S y queda prendido hasta que llega R. Si llegan los dos juntos gana R: queda apagado.',
    entradas: [ent('S', 'Set (prende)', true), ent('R', 'Reset (apaga)', false)], minimoConectadas: 0,
    parametros: [], memoria: () => ({ q: false }),
    evaluar: ([s, r], p, m) => {
      if (r) m.q = false; else if (s) m.q = true;
      return m.q;
    },
    diferencias: 'Sin remanencia: al reiniciar arranca apagado.',
  },
  {
    id: 'rele-impulsos', clase: 'especial', nombre: 'Relé de impulsos', simbolo: 'RS↑',
    descripcion: 'Cada pulso en Trg da vuelta la salida: si estaba apagada la prende y si estaba prendida la apaga. S la prende y R la apaga directamente.',
    entradas: [ent('Trg', 'Disparo', false), ent('S', 'Set (prende)', false), ent('R', 'Reset (apaga)', false)], minimoConectadas: 1,
    parametros: [{
      id: 'prioridad', nombre: 'Si llegan S y R juntos', tipo: 'opcion', unidad: '', def: 'RS',
      opciones: [{ id: 'RS', nombre: 'gana R (queda apagado)' }, { id: 'SR', nombre: 'gana S (queda prendido)' }],
      ayuda: 'Qué pasa cuando S y R están prendidas al mismo tiempo.',
    }],
    memoria: () => ({ q: false, previa: false }),
    evaluar: ([trg, s, r], p, m) => {
      const pulso = trg && !m.previa;
      m.previa = trg;
      if (s && r) m.q = p.prioridad === 'SR';
      else if (r) m.q = false;
      else if (s) m.q = true;
      else if (pulso) m.q = !m.q; // Trg no hace nada mientras S o R estén prendidas
      return m.q;
    },
    diferencias: 'Sin remanencia: al reiniciar arranca apagado.',
  },
  {
    id: 'contador', clase: 'especial', nombre: 'Contador adelante/atrás', simbolo: '+/-',
    descripcion: 'Cuenta los pulsos de Cnt, para arriba o, con Dir prendida, para abajo. La salida se prende y se apaga según los valores On y Off. R vuelve la cuenta al valor inicial.',
    entradas: [ent('R', 'Reset (vuelve al valor inicial)', false), ent('Cnt', 'Pulsos a contar', true), ent('Dir', 'Dirección (prendida = cuenta para abajo)', false)], minimoConectadas: 0,
    parametros: [
      pCuenta('On', 'Valor de encendido', 5, 'Con On mayor o igual que Off: la salida prende cuando la cuenta llega a On.'),
      pCuenta('Off', 'Valor de apagado', 5, 'Con On mayor o igual que Off: la salida se apaga cuando la cuenta baja de Off. Con On menor que Off: la salida está prendida entre On y Off.'),
      pCuenta('Inicio', 'Valor inicial', 0, 'Desde dónde arranca la cuenta y a dónde vuelve con R.'),
    ],
    memoria: (p) => ({ q: false, n: p.Inicio, previa: false, cuenta: p.Inicio }),
    evaluar: ([r, cnt, dir], p, m) => {
      const pulso = cnt && !m.previa;
      m.previa = cnt;
      if (r) m.n = p.Inicio; // R gana sobre Cnt
      else if (pulso) m.n = dir ? Math.max(0, m.n - 1) : Math.min(MAX_CUENTA, m.n + 1);
      if (p.On >= p.Off) {
        if (m.n >= p.On) m.q = true; else if (m.n < p.Off) m.q = false; // en el medio queda como estaba
      } else m.q = m.n >= p.On && m.n < p.Off;
      m.cuenta = m.n;
      return m.q;
    },
    diferencias: 'Sin remanencia. La salida sigue la regla del manual: con Off = 0 y On mayor que 0, una vez prendida no se apaga ni con R. Conviene probarlo en LOGO!Soft Comfort.',
  },
  {
    id: 'temporizador-semanal', clase: 'especial', nombre: 'Temporizador semanal', simbolo: 'SEM',
    descripcion: 'Prende la salida los días elegidos a la hora de encendido y la apaga a la hora de apagado. No tiene entradas: usa el reloj.',
    entradas: [], minimoConectadas: 0,
    parametros: [
      { id: 'dias', nombre: 'Días', tipo: 'dias', unidad: '', def: [1, 2, 3, 4, 5], ayuda: 'Qué días de la semana trabaja (0 = domingo, 1 = lunes... 6 = sábado).' },
      pHora('enciende', 'Hora de encendido', 8 * 60, 'A qué hora prende, en minutos desde la medianoche. Vacío = no prende sola.'),
      pHora('apaga', 'Hora de apagado', 18 * 60, 'A qué hora apaga, en minutos desde la medianoche. Vacío = no apaga sola.'),
    ],
    memoria: () => ({ q: false }),
    evaluar: (e, p, m, dt, reloj) => {
      // Vale lo último que pasó mirando hacia atrás en la semana: un encendido o un apagado.
      const SEMANA = 7 * 1440;
      const ahora = reloj.dia * 1440 + reloj.minutos;
      let ultimo = null;
      p.dias.forEach((d) => {
        [[p.enciende, true], [p.apaga, false]].forEach(([hora, prende]) => {
          if (hora == null) return;
          const hace = (((ahora - (d * 1440 + hora)) % SEMANA) + SEMANA) % SEMANA;
          // si un encendido y un apagado caen en el mismo minuto, gana el apagado
          if (!ultimo || hace < ultimo.hace || (hace === ultimo.hace && !prende)) ultimo = { hace, prende };
        });
      });
      m.q = !!ultimo && ultimo.prende;
      return m.q;
    },
    diferencias: 'Una sola leva (el equipo tiene tres) y sin la opción de pulso. Si el apagado es más temprano que el encendido, queda prendido hasta el próximo día elegido a la hora de apagado: conviene confirmarlo en LOGO!Soft Comfort.',
  },
];

const POR_TIPO = new Map(BLOQUES.map((b) => [b.id, b]));

/** Definición de un tipo de bloque, o null si no existe. Un nombre heredado de Object no es un bloque. */
export function bloqueDe(tipo) {
  return (typeof tipo === 'string' && POR_TIPO.get(tipo)) || null;
}

// ---------------------------------------------------------------------------
// Armar un programa
// ---------------------------------------------------------------------------
export function nuevoPrograma(nombre = 'Programa nuevo') {
  const salidas = {};
  SALIDAS.forEach((q) => { salidas[q] = null; });
  return {
    version: 1,
    nombre: texto(nombre, 80) || 'Programa nuevo',
    modelo: MODELO.id,
    ejemplo: false, // true = programa de muestra que trae la app
    aVerificar: false, // true = propuesta sin confirmar con el tablero real
    supuestos: [], // qué hay que confirmar antes de usarlo
    nombres: {},
    bloques: [],
    salidas,
  };
}

/**
 * Agrega un bloque con el primer número libre. datos = { entradas, parametros, x, y, nota }.
 * Las entradas se pueden dar en orden (['I1', null, 'B002']) o por nombre ({ Trg: 'I1', R: 'I2' }).
 * Devuelve el bloque agregado. Lanza Error si el tipo no existe, si ya hay 400 bloques, si una conexión no
 * se entiende o si un valor de parametros no sirve (los que no se nombran toman el valor por defecto).
 */
export function agregarBloque(programa, tipo, datos = {}) {
  const def = bloqueDe(tipo);
  if (!def) throw new Error(`Bloque desconocido: ${dicho(tipo)}.`);
  if (programa.bloques.length >= MODELO.maxBloques) throw new Error(`El LOGO! admite hasta ${MODELO.maxBloques} bloques: no se puede agregar otro.`);
  const usados = new Set(programa.bloques.map((b) => b.id));
  let n = 1;
  while (usados.has(idBloque(n))) n += 1;
  const d = datos || {};
  const entradas = def.entradas.map(() => null);
  if (Array.isArray(d.entradas)) {
    if (d.entradas.length > def.entradas.length) throw new Error(`${def.nombre} tiene ${def.entradas.length} ${def.entradas.length === 1 ? 'entrada' : 'entradas'} y se le quisieron conectar ${d.entradas.length}.`);
    d.entradas.forEach((ref, i) => { entradas[i] = normalizarRef(ref); });
  } else if (d.entradas && typeof d.entradas === 'object') {
    Object.keys(d.entradas).forEach((k) => {
      const i = def.entradas.findIndex((e) => e.id === k);
      if (i < 0) throw new Error(`${def.nombre} no tiene una entrada ${dicho(k)}.`);
      entradas[i] = normalizarRef(d.entradas[k]);
    });
  }
  // Un valor que no sirve no se cambia en silencio por el de fábrica: quedaría un tiempo que nadie eligió.
  def.parametros.forEach((x) => {
    if (!leerParametro(x, campo(d.parametros, x.id)).ok) throw new Error(`${def.nombre}: el valor de "${x.nombre}" no vale.`);
  });
  const bloque = { id: idBloque(n), tipo: def.id, entradas, parametros: parametrosDe(def.id, d.parametros), x: numero(d.x, 0), y: numero(d.y, 0), nota: texto(d.nota, 120) };
  programa.bloques.push(bloque);
  return bloque;
}

/** Saca un bloque y desconecta todo lo que estaba conectado a su salida. Devuelve si lo encontró. */
export function quitarBloque(programa, id) {
  const k = programa.bloques.findIndex((b) => b.id === id);
  if (k < 0) return false;
  programa.bloques.splice(k, 1);
  const apuntaAca = (ref) => { const r = leerRef(ref); return !!r && r.de === id; };
  programa.bloques.forEach((b) => { b.entradas = b.entradas.map((ref) => (apuntaAca(ref) ? null : ref)); });
  Object.keys(programa.salidas).forEach((s) => {
    if (!apuntaAca(programa.salidas[s])) return;
    if (esMarca(s)) delete programa.salidas[s]; else programa.salidas[s] = null;
  });
  return true;
}

/**
 * Conecta una señal a una entrada. destino = número de bloque ('B003') o una salida o marca ('Q1', 'M2').
 * indiceEntrada = lugar de la entrada en el bloque (0 es la de arriba) o su nombre ('Trg'); en Q y M no se usa.
 * ref = de dónde viene la señal; null la desconecta. Lanza Error si el destino no existe o la señal no vale.
 */
export function conectar(programa, destino, indiceEntrada, ref) {
  const limpia = normalizarRef(ref);
  if (esSalida(destino) || esMarca(destino)) {
    if (limpia == null && esMarca(destino)) delete programa.salidas[destino]; else programa.salidas[destino] = limpia;
    return programa;
  }
  const b = esIdDeBloque(destino) ? programa.bloques.find((x) => x.id === destino) : null;
  if (!b) throw new Error(`En este programa no existe ${dicho(destino)}.`);
  const def = bloqueDe(b.tipo);
  if (!def) throw new Error(`${b.id} es de un tipo de bloque desconocido.`);
  const i = typeof indiceEntrada === 'string' ? def.entradas.findIndex((e) => e.id === indiceEntrada) : indiceEntrada;
  if (!Number.isInteger(i) || i < 0 || i >= def.entradas.length) throw new Error(`${b.id} (${def.nombre}) no tiene la entrada ${dicho(indiceEntrada)}.`);
  const entradas = Array.isArray(b.entradas) ? b.entradas : [];
  b.entradas = def.entradas.map((e, k) => (k === i ? limpia : entradas[k] == null ? null : entradas[k]));
  return programa;
}

/** Numera los bloques de corrido (B001, B002...) sin cambiar las conexiones. Devuelve cuántos cambiaron de número. */
export function renumerarBloques(programa) {
  const nuevo = new Map(programa.bloques.map((b) => b.id).sort().map((id, i) => [id, idBloque(i + 1)]));
  const pasar = (ref) => {
    const r = leerRef(ref);
    if (!r || r.clase !== 'B' || !nuevo.has(r.de)) return ref;
    return r.negada ? { de: nuevo.get(r.de), negada: true } : nuevo.get(r.de);
  };
  let cambios = 0;
  programa.bloques.forEach((b) => {
    b.entradas = b.entradas.map(pasar);
    if (nuevo.get(b.id) !== b.id) cambios += 1;
    b.id = nuevo.get(b.id);
  });
  Object.keys(programa.salidas).forEach((s) => { programa.salidas[s] = pasar(programa.salidas[s]); });
  programa.bloques.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return cambios;
}

// ---------------------------------------------------------------------------
// Recorrer un programa
// ---------------------------------------------------------------------------
const listaDeBloques = (programa) => (programa && Array.isArray(programa.bloques) ? programa.bloques.filter((b) => b && typeof b === 'object') : []);
const entradasDe = (b) => (Array.isArray(b.entradas) ? b.entradas : []);
const salidasDe = (programa) => (programa && programa.salidas && typeof programa.salidas === 'object' && !Array.isArray(programa.salidas) ? programa.salidas : {});

/**
 * Dónde se usa cada señal. Devuelve un Map: 'I1' | 'Q2' | 'M3' | 'B004' | 'hi' | 'lo' ->
 * [{ destino: 'B005' | 'Q1' | 'M2', entrada: 'Trg' | null, indice, negada }].
 */
export function usosDelPrograma(programa) {
  const usos = new Map();
  const anotar = (ref, destino, entrada, indice) => {
    const r = leerRef(ref);
    if (!r) return;
    if (!usos.has(r.de)) usos.set(r.de, []);
    usos.get(r.de).push({ destino, entrada, indice, negada: r.negada });
  };
  listaDeBloques(programa).forEach((b) => {
    const def = bloqueDe(b.tipo);
    entradasDe(b).forEach((ref, i) => anotar(ref, b.id, def && def.entradas[i] ? def.entradas[i].id : null, i));
  });
  const salidas = salidasDe(programa);
  Object.keys(salidas).forEach((s) => { if (esSalida(s) || esMarca(s)) anotar(salidas[s], s, null, 0); });
  return usos;
}

/**
 * En qué orden se calculan los bloques: cada uno después de los bloques de los que depende.
 * Una conexión que pasa por una Q o una M no cuenta, porque trae el valor del ciclo anterior.
 * Devuelve { orden: [id], lazos: [[id, id...]] }. Un lazo es una vuelta cerrada de bloque a bloque,
 * sin marca ni salida de por medio: el LOGO! no la acepta y los bloques que cuelgan de ella quedan fuera del orden.
 */
export function ordenDeEvaluacion(programa) {
  const ids = [];
  const fuentes = new Map(); // id -> bloques de los que depende
  listaDeBloques(programa).forEach((b) => {
    if (!esIdDeBloque(b.id) || fuentes.has(b.id)) return;
    ids.push(b.id);
    fuentes.set(b.id, entradasDe(b));
  });
  ids.sort();
  fuentes.forEach((refs, id) => {
    const de = new Set();
    refs.forEach((ref) => { const r = leerRef(ref); if (r && r.clase === 'B' && fuentes.has(r.de)) de.add(r.de); });
    fuentes.set(id, de);
  });
  const destinos = new Map(ids.map((id) => [id, []]));
  ids.forEach((id) => fuentes.get(id).forEach((f) => destinos.get(f).push(id)));

  // A igualdad, primero el de número más bajo: el orden sale siempre igual.
  const faltan = new Map(ids.map((id) => [id, fuentes.get(id).size]));
  const listos = ids.filter((id) => faltan.get(id) === 0);
  const orden = [];
  while (listos.length) {
    const id = listos.shift();
    orden.push(id);
    destinos.get(id).forEach((d) => {
      faltan.set(d, faltan.get(d) - 1);
      if (faltan.get(d) > 0) return;
      let k = 0;
      while (k < listos.length && listos[k] < d) k += 1;
      listos.splice(k, 0, d);
    });
  }

  // Lo que quedó sin ordenar está en un lazo o cuelga de uno. Se busca cada vuelta cerrada.
  const lazos = [];
  const sinOrden = new Set(ids.filter((id) => orden.indexOf(id) < 0));
  const enLazo = new Set();
  [...sinOrden].sort().forEach((inicio) => {
    if (enLazo.has(inicio)) return;
    // camino más corto de vuelta al mismo bloque, pasando solo por bloques sin ordenar
    const previo = new Map();
    const cola = [inicio];
    let cierre = null;
    while (cola.length && cierre == null) {
      const a = cola.shift();
      for (const d of destinos.get(a)) {
        if (!sinOrden.has(d)) continue;
        if (d === inicio) { cierre = a; break; }
        if (!previo.has(d)) { previo.set(d, a); cola.push(d); }
      }
    }
    if (cierre == null) return; // cuelga de un lazo, pero no forma parte de ninguno
    const vuelta = [cierre];
    while (vuelta[0] !== inicio) vuelta.unshift(previo.get(vuelta[0]));
    vuelta.forEach((id) => enLazo.add(id));
    lazos.push(vuelta);
  });
  return { orden, lazos };
}

/** Ubica los bloques en el diagrama por columnas: cada bloque a la derecha de los que lo alimentan. Modifica el programa. */
export function acomodarDiagrama(programa, opciones = {}) {
  const { pasoX = 50, pasoY = 30, x0 = 40, y0 = 10 } = opciones || {};
  const { orden } = ordenDeEvaluacion(programa);
  const porId = new Map(listaDeBloques(programa).map((b) => [b.id, b]));
  const columna = new Map();
  orden.forEach((id) => {
    let c = 0;
    entradasDe(porId.get(id)).forEach((ref) => { const r = leerRef(ref); if (r && r.clase === 'B' && columna.has(r.de)) c = Math.max(c, columna.get(r.de) + 1); });
    columna.set(id, c);
  });
  const ultima = orden.reduce((mx, id) => Math.max(mx, columna.get(id)), -1);
  const filas = new Map();
  listaDeBloques(programa).map((b) => b.id).sort().forEach((id) => {
    const b = porId.get(id);
    const c = columna.has(id) ? columna.get(id) : ultima + 1; // los que están en un lazo van al final
    const f = filas.get(c) || 0;
    filas.set(c, f + 1);
    b.x = x0 + c * pasoX;
    b.y = y0 + f * pasoY;
  });
  return programa;
}

// ---------------------------------------------------------------------------
// Revisión del programa
// ---------------------------------------------------------------------------
/**
 * Revisa el programa. Devuelve [{ nivel: 'error' | 'aviso', codigo, texto, bloque }], primero los errores.
 * bloque = a qué se refiere ('B003', 'Q1', 'M2') o null si es del programa entero.
 * Códigos de error: formato, demasiados, id, id-repetido, tipo, referencia, sin-conectar, parametro, salida, lazo.
 * Códigos de aviso: a-verificar, salida-sin-usar, bloque-sin-usar, marca-sin-usar, sin-escribir, marca-especial, parametro.
 */
export function validarPrograma(programa) {
  const res = [];
  const anotar = (nivel, codigo, txt, bloque = null) => res.push({ nivel, codigo, texto: txt, bloque });
  if (!programa || typeof programa !== 'object' || !Array.isArray(programa.bloques)) {
    anotar('error', 'formato', 'Esto no es un programa de LOGO! de esta app.');
    return res;
  }
  const salidas = salidasDe(programa);
  const conNombre = (id) => { const n = nombreDe(programa, id); return n ? `${id} (${n})` : id; };
  if (programa.salidas != null && salidas !== programa.salidas) anotar('error', 'formato', 'La lista de salidas del programa está en un formato que no se entiende.');

  if (programa.ejemplo === true || programa.aVerificar === true) anotar('aviso', 'a-verificar', AVISO_A_VERIFICAR);
  if (programa.bloques.length > MODELO.maxBloques) anotar('error', 'demasiados', `El programa tiene ${programa.bloques.length} bloques y el LOGO! admite hasta ${MODELO.maxBloques}.`);

  // --- números de bloque ---
  const porId = new Map();
  programa.bloques.forEach((b, i) => {
    if (!b || typeof b !== 'object' || !esIdDeBloque(b.id)) { anotar('error', 'id', `El bloque que está en el lugar ${i + 1} de la lista no tiene un número que valga (tiene que ser como B001).`); return; }
    if (porId.has(b.id)) { anotar('error', 'id-repetido', `Hay dos bloques con el número ${b.id}.`, b.id); return; }
    porId.set(b.id, b);
  });

  // Revisa una conexión. Devuelve true si está conectada a algo que existe.
  const revisarRef = (ref, donde, bloque) => {
    if (ref == null) return false;
    const r = leerRef(ref);
    if (!r) { anotar('error', 'referencia', `${donde} tiene una conexión que no se entiende.`, bloque); return false; }
    if (r.clase === 'B' && !porId.has(r.de)) { anotar('error', 'referencia', `${donde} está conectada a ${r.de}, que no existe.`, bloque); return false; }
    return true;
  };

  // --- cada bloque: tipo, entradas y parámetros ---
  porId.forEach((b, id) => {
    const def = bloqueDe(b.tipo);
    if (!def) { anotar('error', 'tipo', `${id} es de un tipo de bloque que esta app no conoce (${dicho(b.tipo)}).`, id); return; }
    const refs = entradasDe(b);
    if (b.entradas != null && !Array.isArray(b.entradas)) anotar('error', 'referencia', `${id} (${def.nombre}) tiene las entradas en un formato que no se entiende.`, id);
    if (b.parametros != null && (typeof b.parametros !== 'object' || Array.isArray(b.parametros))) anotar('error', 'parametro', `${id} (${def.nombre}) tiene los valores en un formato que no se entiende. Mientras tanto se usan los de fábrica.`, id);
    let conectadas = 0;
    def.entradas.forEach((e, i) => {
      const ok = revisarRef(refs[i], `La entrada ${e.id} de ${id} (${def.nombre})`, id);
      if (ok) conectadas += 1;
      else if (refs[i] == null && e.obligatoria) anotar('error', 'sin-conectar', `Falta conectar la entrada ${e.id} de ${id} (${def.nombre}): sin eso el bloque no hace nada.`, id);
    });
    if (refs.slice(def.entradas.length).some((r) => r != null)) anotar('error', 'referencia', `${id} (${def.nombre}) tiene más conexiones que entradas.`, id);
    if (def.minimoConectadas > 0 && conectadas < def.minimoConectadas && !def.entradas.some((e) => e.obligatoria)) anotar('error', 'sin-conectar', `${id} (${def.nombre}) no tiene ninguna entrada conectada.`, id);

    const p = {};
    def.parametros.forEach((d) => {
      const leido = leerParametro(d, campo(b.parametros, d.id));
      p[d.id] = leido.valor;
      if (!leido.ok) { anotar('error', 'parametro', `${id} (${def.nombre}): el valor de "${d.nombre}" no vale. Mientras tanto se usa ${textoParametro(d, leido.valor)}.`, id); return; }
      if (d.tipo === 'tiempo') {
        const enLogo = tiempoEnLogo(leido.valor);
        if (!enLogo.exacto) anotar('aviso', 'parametro', `${id} (${def.nombre}): ${textoParametro(d, leido.valor)} no se puede cargar tal cual en el LOGO!. Lo más cercano es ${enLogo.valor} en ${enLogo.nombreBase}.`, id);
      }
    });
    if (def.id === 'contador' && p.On > 0 && p.Off === 0) anotar('aviso', 'parametro', `${id} (${def.nombre}): con Off = 0 la salida, una vez prendida, no se apaga ni con R. Si tiene que apagarse, poné Off igual a On.`, id);
    if (def.id === 'generador-impulsos' && p.TH + p.TL === 0) anotar('aviso', 'parametro', `${id} (${def.nombre}): con los dos tiempos en cero la salida no hace pulsos.`, id);
    if (def.id === 'temporizador-semanal') {
      if (!p.dias.length) anotar('aviso', 'parametro', `${id} (${def.nombre}): no tiene ningún día elegido, así que nunca prende.`, id);
      else if (p.enciende == null) anotar('aviso', 'parametro', `${id} (${def.nombre}): no tiene hora de encendido, así que nunca prende.`, id);
      else if (p.apaga == null) anotar('aviso', 'parametro', `${id} (${def.nombre}): no tiene hora de apagado, así que queda siempre prendido.`, id);
      else if (p.enciende === p.apaga) anotar('aviso', 'parametro', `${id} (${def.nombre}): prende y apaga a la misma hora, así que nunca prende.`, id);
      else if (p.apaga != null && p.apaga < p.enciende) anotar('aviso', 'parametro', `${id} (${def.nombre}): apaga más temprano de lo que prende. Queda prendido hasta el próximo día elegido a las ${textoHora(p.apaga)}: confirmalo en LOGO!Soft Comfort.`, id);
    }
  });

  // --- salidas y marcas ---
  Object.keys(salidas).forEach((s) => {
    if (!esSalida(s) && !esMarca(s)) { anotar('error', 'salida', `${dicho(s)} no es una salida ni una marca del LOGO! (van de Q1 a Q4 y de M1 a M64).`); return; }
    revisarRef(salidas[s], `${esSalida(s) ? 'La salida' : 'La marca'} ${conNombre(s)}`, s);
  });
  const escrita = (s) => propia(salidas, s) && leerRef(salidas[s]) != null;
  SALIDAS.forEach((q) => { if (!escrita(q)) anotar('aviso', 'salida-sin-usar', `La salida ${conNombre(q)} no está conectada a nada: queda siempre apagada.`, q); });

  // --- lo que no se usa y lo que se lee sin que nadie lo escriba ---
  const usos = usosDelPrograma(programa);
  porId.forEach((b, id) => { if (bloqueDe(b.tipo) && !usos.has(id)) anotar('aviso', 'bloque-sin-usar', `La salida de ${id} (${bloqueDe(b.tipo).nombre}) no va a ningún lado: el bloque está de más o falta conectarlo.`, id); });
  MARCAS.forEach((m) => {
    const seLee = usos.has(m);
    if (escrita(m) && !seLee && !propia(MARCAS_ESPECIALES, m)) anotar('aviso', 'marca-sin-usar', `La marca ${conNombre(m)} se escribe pero nadie la lee.`, m);
    if (seLee && !escrita(m) && m !== 'M8') anotar('aviso', 'sin-escribir', `La marca ${conNombre(m)} se usa pero nada la escribe: vale siempre 0.`, m);
    if ((seLee || escrita(m)) && propia(MARCAS_ESPECIALES, m)) anotar('aviso', 'marca-especial', `${MARCAS_ESPECIALES[m]} Si la querés como marca común, usá otra.`, m);
  });
  SALIDAS.forEach((q) => { if (usos.has(q) && !escrita(q)) anotar('aviso', 'sin-escribir', `La salida ${conNombre(q)} se usa como señal pero no está conectada a nada: vale siempre 0.`, q); });

  // --- lazos ---
  ordenDeEvaluacion(programa).lazos.forEach((vuelta) => {
    anotar('error', 'lazo', `Lazo cerrado: ${[...vuelta, vuelta[0]].join(' → ')}. En el LOGO! una vuelta atrás tiene que pasar por una marca (M) o por una salida (Q).`, vuelta[0]);
  });

  return res.sort((a, b) => (a.nivel === 'error' ? 0 : 1) - (b.nivel === 'error' ? 0 : 1));
}

// ---------------------------------------------------------------------------
// Programas que llegan de afuera (archivo, enlace, copia de seguridad)
// ---------------------------------------------------------------------------
/**
 * Copia campo por campo un programa que no es de confianza y devuelve uno seguro.
 * Lanza Error si no es un programa o si trae algo que cambiaría la lógica al descartarlo
 * (un bloque desconocido, una conexión que no se entiende, un valor que no vale).
 * Un nombre heredado de Object ('constructor', '__proto__', 'toString'...) nunca pasa como número de bloque,
 * tipo, conexión, salida ni marca. No revisa que el programa esté completo: eso lo hace validarPrograma.
 */
export function sanearPrograma(o) {
  const NO_ES = 'El archivo no es un programa de LOGO! de esta app.';
  const objeto = (v) => v != null && typeof v === 'object' && !Array.isArray(v);
  if (!objeto(o) || !Array.isArray(campo(o, 'bloques'))) throw new Error(NO_ES);
  const version = campo(o, 'version');
  if (version !== undefined && version !== 1) throw new Error('El programa está guardado con una versión que esta app no conoce.');
  const modelo = campo(o, 'modelo');
  if (modelo !== undefined && modelo !== MODELO.id) throw new Error(`El programa es para otro equipo (${dicho(modelo)}). Esta app trabaja con el LOGO! ${MODELO.id}.`);
  const lista = campo(o, 'bloques');
  if (lista.length > 999) throw new Error('El programa trae demasiados bloques.');

  const vistos = new Set();
  const bloques = Array.from(lista, (b) => {
    if (!objeto(b)) throw new Error(NO_ES);
    const id = campo(b, 'id');
    if (!esIdDeBloque(id)) throw new Error(`El programa trae un bloque con un número que no vale: ${dicho(id)}.`);
    if (vistos.has(id)) throw new Error(`El programa trae dos bloques con el número ${id}.`);
    vistos.add(id);
    const def = bloqueDe(campo(b, 'tipo'));
    if (!def) throw new Error(`${id} es de un tipo de bloque que esta app no conoce: ${dicho(campo(b, 'tipo'))}.`);
    const refs = campo(b, 'entradas');
    if (refs !== undefined && !Array.isArray(refs)) throw new Error(`${id} trae las entradas en un formato que no se entiende.`);
    const dadas = refs || [];
    if (dadas.length > 16 || dadas.slice(def.entradas.length).some((r) => r != null)) throw new Error(`${id} (${def.nombre}) trae más conexiones que entradas.`);
    const entradas = def.entradas.map((e, i) => normalizarRef(dadas[i]));
    const crudos = campo(b, 'parametros');
    if (crudos !== undefined && !objeto(crudos)) throw new Error(`${id} trae los parámetros en un formato que no se entiende.`);
    const parametros = {};
    def.parametros.forEach((d) => {
      const leido = leerParametro(d, campo(crudos, d.id));
      if (!leido.ok) throw new Error(`${id} (${def.nombre}) trae un valor que no vale en "${d.nombre}".`);
      parametros[d.id] = leido.valor;
    });
    return { id, tipo: def.id, entradas, parametros, x: numero(campo(b, 'x'), 0), y: numero(campo(b, 'y'), 0), nota: texto(campo(b, 'nota'), 120) };
  });

  const salidas = {};
  SALIDAS.forEach((q) => { salidas[q] = null; });
  const crudas = campo(o, 'salidas');
  if (crudas !== undefined && !objeto(crudas)) throw new Error(NO_ES);
  if (crudas) {
    const claves = Object.keys(crudas);
    if (claves.length > SALIDAS.length + MARCAS.length) throw new Error(NO_ES);
    claves.forEach((s) => {
      if (!esSalida(s) && !esMarca(s)) throw new Error(`El programa trae una salida que no existe en el LOGO!: ${dicho(s)}.`);
      const ref = normalizarRef(crudas[s]);
      if (ref != null || esSalida(s)) salidas[s] = ref;
    });
  }

  const nombres = {};
  const crudos = campo(o, 'nombres');
  if (objeto(crudos)) [...ENTRADAS, ...SALIDAS, ...MARCAS].forEach((id) => { const n = texto(campo(crudos, id), 40); if (n) nombres[id] = n; });

  const supuestos = Array.isArray(campo(o, 'supuestos')) ? Array.from(o.supuestos.slice(0, 30), (s) => texto(s, 200)).filter(Boolean) : [];
  return {
    version: 1,
    nombre: texto(campo(o, 'nombre'), 80) || 'Programa',
    modelo: MODELO.id,
    ejemplo: campo(o, 'ejemplo') === true,
    aVerificar: campo(o, 'aVerificar') === true,
    supuestos,
    nombres,
    bloques,
    salidas,
  };
}
