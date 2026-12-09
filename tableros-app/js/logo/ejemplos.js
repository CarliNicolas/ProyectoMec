// Programas de EJEMPLO para el LOGO!. Sirven para probar el simulador y como punto de partida.
//
// PROPUESTA A VERIFICAR: el programa real del taller no se conoce. Lo que hay acá es una lógica razonable
// para un enfriador evaporativo, armada sobre el cableado que propone esta app. Antes de cargarla en un
// equipo, el taller la tiene que revisar y reemplazar por su programa real. Por eso el programa sale con
// ejemplo: true, aVerificar: true y la lista de supuestos adentro.
import { nuevoPrograma, agregarBloque, conectar, negada, acomodarDiagrama } from './bloques.js';

/** Tiempos del ejemplo, en segundos. Son valores de muestra: los reales salen de probar la máquina. */
export const TIEMPOS_ENFRIADOR = {
  mojadoPrevio: 30, // la bomba moja los paneles antes de que arranque el soplador
  secado: 300, // el soplador sigue después de parar la bomba, para secar los paneles
  entrePurgas: 4 * 3600, // cada cuánto se abre el drenaje con la unidad en marcha
  purga: 120, // cuánto dura abierta cada purga
  purgaAlParar: 180, // cuánto queda abierto el drenaje después de sacar la marcha
  faltaDeAgua: 180, // cuánto se espera sin agua antes de dar alarma
};

const TIEMPO_MAXIMO = 99 * 3600 + 59 * 60; // 99:59 horas, el tope del equipo

/**
 * Programa de ejemplo para UNA unidad de enfriador evaporativo (cada unidad tiene su propio LOGO!).
 *
 * Entradas (prendida = lo que dice el nombre):
 *   I1 Marcha · I2 Nivel de agua correcto · I3 Falla del soplador · I4 Pedido de frío
 * Salidas:
 *   Q1 Contactor del soplador · Q2 Contactor de la bomba · Q3 Válvula de drenaje (prendida = abre) · Q4 Alarma
 *
 * Qué hace:
 *   1. La bomba trabaja cuando hay marcha, no hay falla del soplador, hay agua y hay pedido de frío.
 *   2. El soplador arranca un rato después que la bomba (así los paneles ya están mojados) y sigue un rato
 *      después de que para la bomba (así los paneles se secan). Si salta su guardamotor, se corta en el acto.
 *   3. El drenaje se abre cada varias horas de marcha, un par de minutos (purga), y también unos minutos
 *      después de sacar la marcha.
 *   4. La alarma se prende con la falla del soplador o si, estando en marcha, falta agua durante un buen rato.
 *
 * opciones.unidad = número de unidad, solo para el nombre. opciones.tiempos = tiempos distintos a los de muestra.
 */
export function programaEnfriador(opciones = {}) {
  const { unidad = null } = opciones || {};
  const tiempos = (opciones && opciones.tiempos) || {};
  const t = { ...TIEMPOS_ENFRIADOR };
  // Un tiempo que no es un número que sirva (negativo, infinito, un texto) no se usa: queda el de muestra.
  Object.keys(TIEMPOS_ENFRIADOR).forEach((k) => {
    const v = Object.prototype.hasOwnProperty.call(tiempos, k) ? tiempos[k] : undefined;
    if (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= TIEMPO_MAXIMO) t[k] = v;
  });

  const p = nuevoPrograma(`Enfriador evaporativo${Number.isInteger(unidad) && unidad > 0 ? ` · unidad ${unidad}` : ''} (ejemplo)`);
  p.ejemplo = true;
  p.aVerificar = true;
  p.nombres = {
    I1: 'Marcha', I2: 'Nivel de agua correcto', I3: 'Falla del soplador', I4: 'Pedido de frío',
    Q1: 'Contactor del soplador', Q2: 'Contactor de la bomba', Q3: 'Válvula de drenaje', Q4: 'Alarma',
  };
  // Cada renglón entra en 200 letras: es el tope de un texto al compartir un tablero (store.js).
  p.supuestos = [
    'Entradas y salidas según el cableado que propone esta app: I1 marcha, I2 nivel de agua, I3 falla del soplador, I4 pedido de frío; Q1 soplador, Q2 bomba, Q3 drenaje, Q4 alarma. Sin confirmar.',
    'En las fotos de los tableros del taller las entradas parecen usarse distinto: I1 guardamotor del soplador, I2 protector de la bomba, I3 nivel de agua, I5 a I7 confirmaciones, I8 temperatura.',
    'Lo de las fotos es una deducción a partir de los rótulos de los cables: hay que confirmarlo con el tablero real y adaptar el programa.',
    'I3 prendida quiere decir "hay falla". Si el contacto del guardamotor está cableado al revés (prendido cuando está todo bien), hay que dar vuelta I3 en todos los bloques donde se usa.',
    'Q3 prendida quiere decir "drenaje abierto".',
    'Todos los tiempos son de muestra: mojado previo, secado, purgas y espera de la alarma hay que ajustarlos probando la máquina.',
    'El soplador sigue un rato después de sacar la marcha, para secar los paneles. Si la llave de marcha tiene que parar todo en el acto, hay que sumar I1 al bloque del soplador.',
    'La alarma no queda retenida: se apaga sola cuando vuelve el agua o cuando se repone el guardamotor.',
    'La purga periódica cuenta el tiempo con la llave en marcha, trabaje o no la bomba, y vuelve a empezar cada vez que se saca la marcha.',
  ];

  // --- 1. Bomba ---
  // Permiso general: llave en marcha y guardamotor del soplador sin falla.
  const permiso = agregarBloque(p, 'AND', { entradas: ['I1', negada('I3')], nota: 'Permiso: marcha y soplador sin falla' });
  // La bomba trabaja con permiso, agua en la batea y pedido de frío. Sin agua para en el acto, para no girar en seco.
  const bomba = agregarBloque(p, 'AND', { entradas: [permiso.id, 'I2', 'I4'], nota: 'Bomba: permiso, agua y pedido de frío' });
  conectar(p, 'Q2', 0, bomba.id);

  // --- 2. Soplador ---
  // Sigue a la bomba con dos esperas: TH para prender (mojado previo) y TL para apagar (secado).
  // Si la bomba trabaja menos que TH, el soplador no llega a arrancar.
  const esperas = agregarBloque(p, 'retardo-conexion-desconexion', { entradas: { Trg: bomba.id }, parametros: { TH: t.mojadoPrevio, TL: t.secado }, nota: 'Mojado previo (TH) y secado (TL)' });
  // Durante el secado la bomba ya está parada, así que la falla se vuelve a mirar acá: corta el soplador en el acto.
  const soplador = agregarBloque(p, 'AND', { entradas: [esperas.id, negada('I3')], nota: 'Soplador: se corta si hay falla' });
  conectar(p, 'Q1', 0, soplador.id);

  // --- 3. Drenaje ---
  // Purga periódica. El generador, mientras hay marcha, da vueltas de TH prendido + TL apagado y arranca por
  // la parte prendida. Se usa al revés: la purga es la parte APAGADA, así el drenaje no abre apenas se da marcha.
  const vueltas = agregarBloque(p, 'generador-impulsos', { entradas: { En: 'I1' }, parametros: { TH: t.entrePurgas, TL: t.purga }, nota: 'Espera entre purgas (TH) y purga (TL)' });
  const purga = agregarBloque(p, 'AND', { entradas: ['I1', negada(vueltas.id)], nota: 'Purga periódica, solo en marcha' });
  // Purga al parar. El retardo queda prendido un rato después de sacar la marcha; con "y no hay marcha" queda
  // solo ese rato. Al dar tensión con la llave apagada no purga, porque el retardo arranca apagado.
  const trasMarcha = agregarBloque(p, 'retardo-desconexion', { entradas: { Trg: 'I1' }, parametros: { T: t.purgaAlParar }, nota: 'Sigue un rato después de sacar la marcha' });
  const purgaAlParar = agregarBloque(p, 'AND', { entradas: [trasMarcha.id, negada('I1')], nota: 'Purga al parar' });
  const drenaje = agregarBloque(p, 'OR', { entradas: [purga.id, purgaAlParar.id], nota: 'Drenaje: purga periódica o al parar' });
  conectar(p, 'Q3', 0, drenaje.id);

  // --- 4. Alarma ---
  // Falta de agua sostenida: en marcha y sin nivel durante todo el tiempo de espera. Si el agua vuelve antes, no avisa.
  const sinAgua = agregarBloque(p, 'AND', { entradas: ['I1', negada('I2')], nota: 'En marcha y sin agua' });
  const faltaAgua = agregarBloque(p, 'retardo-conexion', { entradas: { Trg: sinAgua.id }, parametros: { T: t.faltaDeAgua }, nota: 'Falta de agua sostenida' });
  const alarma = agregarBloque(p, 'OR', { entradas: ['I3', faltaAgua.id], nota: 'Alarma: falla del soplador o falta de agua' });
  conectar(p, 'Q4', 0, alarma.id);

  return acomodarDiagrama(p);
}

/** Lista de ejemplos para ofrecer en pantalla. */
export const EJEMPLOS = [
  {
    id: 'enfriador',
    nombre: 'Enfriador evaporativo (una unidad)',
    descripcion: 'Bomba con nivel y pedido de frío, soplador con mojado previo y secado, purgas de drenaje y alarma. Es una propuesta a verificar: hay que reemplazarla por el programa real del taller.',
    generar: programaEnfriador,
  },
];
