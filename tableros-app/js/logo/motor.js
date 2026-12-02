// Simulador del LOGO! por ciclos, sin pantalla. Hace lo mismo que el equipo en cada vuelta:
// lee las entradas, calcula todos los bloques y recién al final actualiza las salidas y las marcas.
//
//   const motor = crearMotor(programa);
//   const estado = motor.paso(100, { I1: true });   // pasaron 100 ms y se prendió I1
//
// - Cada paso es un ciclo. dtMs dice cuánto tiempo pasó desde el paso anterior: con pasos de 100 ms la
//   simulación va en tiempo real y con pasos de 10 s se acelera. Los tiempos de los bloques avanzan con dtMs.
// - Los bloques se calculan en orden: cada uno después de los que lo alimentan. Lo que un bloque lee de
//   una salida (Q) o de una marca (M) es el valor que quedó al final del ciclo anterior, como en el equipo.
// - No usa la hora de la computadora ni números al azar: con las mismas entradas y los mismos dtMs da siempre lo mismo.
// - El motor copia el programa al crearse. Si el programa cambia, hay que crear otro motor.
// - Es una simulación para probar la lógica. No reemplaza la prueba con el equipo real (ver DIFERENCIAS en bloques.js).
import { ENTRADAS, SALIDAS, MARCAS, bloqueDe, leerRef, parametrosDe, ordenDeEvaluacion, validarPrograma, esMarca, esSalida } from './bloques.js';

const MIN_SEMANA = 7 * 24 * 60;
const MS_SEMANA = MIN_SEMANA * 60000;
// Errores con los que no se puede simular. Una entrada sin conectar o un valor fuera de rango no frenan:
// la entrada vale lo que vale en el equipo sin conectar y el valor toma el más cercano que sirve.
const IMPIDEN_SIMULAR = ['formato', 'id', 'id-repetido', 'tipo', 'referencia', 'salida', 'lazo'];

const propia = (o, k) => o != null && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k);

/** Minutos desde el domingo a las 0:00 para un reloj { dia: 0..6 (0 = domingo), minutos: 0..1439 }, o null si no vale. */
function minutosDeSemana(reloj) {
  if (!propia(reloj, 'dia') || !propia(reloj, 'minutos')) return null;
  const { dia, minutos } = reloj;
  if (!Number.isInteger(dia) || dia < 0 || dia > 6 || typeof minutos !== 'number' || !(minutos >= 0 && minutos < 1440)) return null;
  return dia * 1440 + minutos;
}

/**
 * Prepara la simulación de un programa.
 * opciones.reloj = { dia, minutos }: día y hora en que arranca el reloj de la simulación (por defecto, lunes 0:00).
 * opciones.marcaDeArranque = false: M8 no se prende sola en el primer ciclo.
 * Lanza Error si el programa tiene un lazo, un bloque desconocido o una conexión a algo que no existe.
 *
 * Devuelve:
 *   paso(dtMs, entradas, reloj) -> estado. Avanza un ciclo.
 *     entradas = { I1: true, ... }: las que no se nombran quedan como estaban (arrancan apagadas).
 *     reloj = { dia, minutos }: pone el reloj en esa hora; si no se pasa, el reloj avanza solo con dtMs.
 *   estado() -> estado actual, sin avanzar.
 *   reiniciar() -> estado. Vuelve todo a cero, como recién creado.
 *   orden: números de bloque en el orden en que se calculan.
 *
 * estado = { ciclo, tiempo, reloj: { dia, minutos }, entradas: { I1: bool... }, salidas: { Q1: bool... },
 *            marcas: { M1: bool... } (solo las que usa el programa),
 *            bloques: { B001: { salida: bool, restante: ms | null, cuenta: n | null } } }
 *   restante = ms que le faltan a un tiempo que está corriendo; cuenta = valor de un contador.
 */
export function crearMotor(programa, opciones = {}) {
  const graves = validarPrograma(programa).filter((x) => x.nivel === 'error' && IMPIDEN_SIMULAR.indexOf(x.codigo) >= 0);
  if (graves.length) throw new Error(`No se puede simular el programa. ${graves[0].texto}`);
  const op = opciones || {};
  const conArranque = op.marcaDeArranque !== false;
  const relojInicial = minutosDeSemana(op.reloj);
  const msInicial = (relojInicial == null ? 1440 : relojInicial) * 60000;

  // --- se copia del programa lo que hace falta para simular ---
  const porId = new Map(programa.bloques.map((b) => [b.id, b]));
  const orden = ordenDeEvaluacion(programa).orden;
  const bloques = orden.map((id) => {
    const b = porId.get(id);
    const def = bloqueDe(b.tipo);
    const refs = Array.isArray(b.entradas) ? b.entradas : [];
    return { id, def, p: parametrosDe(b.tipo, b.parametros), entradas: def.entradas.map((e, i) => ({ ref: leerRef(refs[i]), sinConectar: e.sinConectar })) };
  });
  const porNumero = [...orden].sort();
  const cables = []; // lo que está conectado a cada salida y a cada marca
  const enUso = new Set(); // marcas que el programa escribe o lee
  const anotarMarca = (r) => { if (r && r.clase === 'M') enUso.add(r.de); };
  Object.keys(programa.salidas || {}).forEach((s) => {
    const ref = leerRef(programa.salidas[s]);
    if (!ref || (!esSalida(s) && !esMarca(s))) return;
    cables.push({ destino: s, ref });
    if (esMarca(s)) enUso.add(s);
    anotarMarca(ref);
  });
  bloques.forEach((b) => b.entradas.forEach((e) => anotarMarca(e.ref)));
  const marcas = MARCAS.filter((m) => enUso.has(m));
  const escribeM8 = cables.some((c) => c.destino === 'M8');

  // --- estado ---
  const entradas = new Map();
  const q = new Map();
  const marca = new Map();
  const salida = new Map();
  const memoria = new Map();
  let ciclo = 0;
  let tiempo = 0;
  let relojMs = msInicial;

  const leer = (r) => {
    let v;
    if (r.clase === 'I') v = entradas.get(r.de);
    else if (r.clase === 'Q') v = q.get(r.de); // valor del ciclo anterior
    else if (r.clase === 'M') v = marca.get(r.de) === true; // valor del ciclo anterior
    else if (r.clase === 'B') v = salida.get(r.de); // ya calculado en este ciclo
    else v = r.clase === 'hi';
    return r.negada ? !v : v;
  };

  const relojActual = () => {
    const minutos = Math.floor(relojMs / 60000) % MIN_SEMANA;
    return { dia: Math.floor(minutos / 1440), minutos: minutos % 1440 };
  };

  function foto() {
    const est = { ciclo, tiempo, reloj: relojActual(), entradas: {}, salidas: {}, marcas: {}, bloques: {} };
    ENTRADAS.forEach((id) => { est.entradas[id] = entradas.get(id); });
    SALIDAS.forEach((id) => { est.salidas[id] = q.get(id); });
    marcas.forEach((id) => { est.marcas[id] = marca.get(id) === true; });
    porNumero.forEach((id) => {
      const m = memoria.get(id);
      est.bloques[id] = { salida: salida.get(id), restante: typeof m.restante === 'number' ? m.restante : null, cuenta: typeof m.cuenta === 'number' ? m.cuenta : null };
    });
    return est;
  }

  function reiniciar() {
    ENTRADAS.forEach((id) => entradas.set(id, false));
    SALIDAS.forEach((id) => q.set(id, false));
    marca.clear();
    marcas.forEach((id) => marca.set(id, false));
    if (conArranque) marca.set('M8', true); // el primer ciclo la lee prendida
    bloques.forEach((b) => { salida.set(b.id, false); memoria.set(b.id, b.def.memoria(b.p)); });
    ciclo = 0;
    tiempo = 0;
    relojMs = msInicial;
    return foto();
  }

  function paso(dtMs, nuevas, reloj) {
    const dt = typeof dtMs === 'number' && Number.isFinite(dtMs) && dtMs > 0 ? dtMs : 0;
    if (nuevas != null && typeof nuevas === 'object') {
      ENTRADAS.forEach((id) => { if (propia(nuevas, id)) entradas.set(id, nuevas[id] === true || nuevas[id] === 1); });
    }
    const fijado = minutosDeSemana(reloj);
    relojMs = fijado != null ? fijado * 60000 : (relojMs + dt) % MS_SEMANA;
    tiempo += dt;
    const ahora = relojActual();

    bloques.forEach((b) => {
      const e = b.entradas.map((x) => (x.ref ? leer(x.ref) : x.sinConectar));
      salida.set(b.id, b.def.evaluar(e, b.p, memoria.get(b.id), dt, ahora) === true);
    });
    // Primero se leen todos los valores y después se guardan: una salida conectada a otra
    // salida o a una marca también recibe el valor del ciclo anterior.
    const valores = cables.map((c) => leer(c.ref));
    cables.forEach((c, i) => (esMarca(c.destino) ? marca : q).set(c.destino, valores[i]));
    if (ciclo === 0 && conArranque && !escribeM8) marca.set('M8', false);
    ciclo += 1;
    return foto();
  }

  reiniciar();
  return { paso, estado: foto, reiniciar, orden: [...orden] };
}
