// Bornes y modelo eléctrico de cada componente, sin pantalla.
//
//   bornesDe(comp)  -> dónde está cada borne sobre el frente del aparato y de qué tipo es
//   modeloDe(comp)  -> qué hace el aparato por dentro: qué bornes une y cuándo
//
// QUÉ ES CIERTO Y QUÉ ES PROPUESTA
// - Las designaciones siguen la norma (1/L1, 2/T1, A1, A2, 13-14, 11-12-14, I1..I8, Q1..Q4).
// - La POSICIÓN de cada borne (x) es aproximada en todos los aparatos: sirve para dibujar y para calcular
//   largos de cable, no para perforar.
// - En los aparatos sin ficha confiable (controlador de nivel, de temperatura, protector, Shelly, zócalo de relé,
//   bloque de distribución, bornes) los bornes son una PROPUESTA A VERIFICAR contra el aparato real:
//   modeloDe(comp).verificar === true y el motivo está en modeloDe(comp).nota.
// - Los interruptores marcan el neutro solo con "N" arriba y abajo. Acá se los distingue siguiendo la numeración
//   impar/par de los polos (7/N arriba y 8/N abajo en los de 4 polos; 3/N y 4/N en los de 1P+N).
// - Los bornes de paso tienen dos lados unidos: el de arriba (id "5") y el de abajo (id "5b").
//
// Las listas que devuelven estas funciones se comparten entre llamadas: no hay que modificarlas.

export const TIPOS_DE_BORNE = ['fase', 'neutro', 'tierra', 'mando'];
export const CLASES = ['fuente', 'interruptor', 'diferencial', 'guardamotor', 'contactor', 'rele', 'logo', 'distribuidor', 'paso', 'control', 'otro'];

const B = (id, nombre, lado, x, tipo) => ({ id, nombre, lado, x, tipo });
const centros = (n) => Array.from({ length: n }, (_, k) => (k + 0.5) / n);
const modelo = (clase, extra) => ({
  clase, polos: [], bobina: null, contactos: [], alimentacion: null, entradas: [], salidas: [], puentes: [],
  calibre: null, verificar: true, nota: '', ...extra,
});
const SIN_BORNES = () => ({ bornes: [], modelo: modelo('otro', { verificar: false, nota: 'No tiene bornes.' }) });

// ---------------------------------------------------------------------------
// Calibre de la protección (A), para saber qué cable la puede seguir
// ---------------------------------------------------------------------------
const CALIBRES = new Map([
  ['easy9-mcb-4p', 40], ['c60n-4p', 6], ['pln6-c10', 10], ['jieli-c2', 2], ['jieli-c4', 4],
  ['gv2me08', 4], // guardamotor de 2,5 a 4 A: se toma el tope de la regulación
]);

/** Calibre en A de una térmica o guardamotor: de la tabla o, si es un componente propio, leído del nombre ("C10", "2,5–4 A"). */
export function calibreDe(comp) {
  if (!comp || typeof comp !== 'object') return null;
  if (typeof comp.id === 'string' && CALIBRES.has(comp.id)) return CALIBRES.get(comp.id);
  const txt = `${comp.nombre || ''} ${comp.ref || ''}`;
  const rango = /(\d+(?:[.,]\d+)?)\s*(?:–|-|a)\s*(\d+(?:[.,]\d+)?)\s*A\b/.exec(txt);
  if (rango) return Number(rango[2].replace(',', '.')) || null;
  const curva = /(?:^|[^A-Za-z0-9])[BCD]\s?(\d{1,3})(?![A-Za-z0-9])/.exec(txt);
  if (curva) return Number(curva[1]) || null;
  const amperes = /(?:^|[^0-9.,])(\d{1,3})\s?A\b/.exec(txt); // "16 A", pero no "4500 A" (poder de corte)
  if (amperes) return Number(amperes[1]) || null;
  return null;
}

// ---------------------------------------------------------------------------
// Familias de aparatos
// ---------------------------------------------------------------------------
/** Térmica o diferencial de n polos: entra por arriba (impares) y sale por abajo (pares). */
function interruptor(n, { neutro = false, clase = 'interruptor', verificar = true, nota = '' } = {}) {
  const xs = centros(n);
  const bornes = [];
  const polos = [];
  for (let k = 0; k < n; k += 1) {
    const esN = neutro && k === n - 1;
    const arriba = `${2 * k + 1}${esN ? '/N' : ''}`;
    const abajo = `${2 * k + 2}${esN ? '/N' : ''}`;
    const tipo = esN ? 'neutro' : 'fase';
    bornes.push(B(arriba, esN ? 'Neutro, entrada' : `Polo ${k + 1}, entrada`, 'arriba', xs[k], tipo));
    bornes.push(B(abajo, esN ? 'Neutro, salida' : `Polo ${k + 1}, salida`, 'abajo', xs[k], tipo));
    polos.push([arriba, abajo]);
  }
  return { bornes, modelo: modelo(clase, { polos, verificar, nota }) };
}

/** Guardamotor trifásico con bloque auxiliar frontal (13-14 abre con el disparo, 21-22 cierra con el disparo). */
function guardamotor({ verificar = false, nota = '' } = {}) {
  const bornes = [
    B('1/L1', 'Entrada fase 1', 'arriba', 0.2, 'fase'), B('3/L2', 'Entrada fase 2', 'arriba', 0.5, 'fase'), B('5/L3', 'Entrada fase 3', 'arriba', 0.8, 'fase'),
    B('2/T1', 'Salida al motor 1', 'abajo', 0.2, 'fase'), B('4/T2', 'Salida al motor 2', 'abajo', 0.5, 'fase'), B('6/T3', 'Salida al motor 3', 'abajo', 0.8, 'fase'),
    B('13', 'Auxiliar abierto (13-14)', 'arriba', 0.35, 'mando'), B('14', 'Auxiliar abierto (13-14)', 'abajo', 0.35, 'mando'),
    B('21', 'Auxiliar cerrado (21-22)', 'arriba', 0.65, 'mando'), B('22', 'Auxiliar cerrado (21-22)', 'abajo', 0.65, 'mando'),
  ];
  return {
    bornes,
    modelo: modelo('guardamotor', {
      polos: [['1/L1', '2/T1'], ['3/L2', '4/T2'], ['5/L3', '6/T3']],
      contactos: [{ comun: '13', na: '14', nc: null }, { comun: '21', na: null, nc: '22' }],
      verificar, nota: nota || 'Designaciones de norma. Los auxiliares 13-14 y 21-22 son del bloque frontal: si el guardamotor no lo lleva, no existen.',
    }),
  };
}

/** Contactor tripolar con un auxiliar abierto (13-14). */
function contactor3({ verificar = false, nota = '' } = {}) {
  const bornes = [
    B('A1', 'Bobina A1', 'arriba', 0.06, 'mando'),
    B('1/L1', 'Entrada polo 1', 'arriba', 0.2, 'fase'), B('3/L2', 'Entrada polo 2', 'arriba', 0.4, 'fase'), B('5/L3', 'Entrada polo 3', 'arriba', 0.6, 'fase'),
    B('13', 'Auxiliar abierto (13-14)', 'arriba', 0.8, 'mando'),
    B('A2', 'Bobina A2', 'arriba', 0.94, 'mando'),
    B('2/T1', 'Salida polo 1', 'abajo', 0.2, 'fase'), B('4/T2', 'Salida polo 2', 'abajo', 0.4, 'fase'), B('6/T3', 'Salida polo 3', 'abajo', 0.6, 'fase'),
    B('14', 'Auxiliar abierto (13-14)', 'abajo', 0.8, 'mando'),
  ];
  return {
    bornes,
    modelo: modelo('contactor', {
      polos: [['1/L1', '2/T1'], ['3/L2', '4/T2'], ['5/L3', '6/T3']], bobina: ['A1', 'A2'],
      contactos: [{ comun: '13', na: '14', nc: null }],
      verificar, nota: nota || 'Designaciones de norma; la posición de la bobina en el dibujo es aproximada.',
    }),
  };
}

/** Contactor modular de n polos: bobina A1 arriba y A2 abajo, polos numerados 1-2, 3-4... */
function contactorModular(n, { verificar = true, nota = '' } = {}) {
  const bornes = [B('A1', 'Bobina A1', 'arriba', 0.1, 'mando'), B('A2', 'Bobina A2', 'abajo', 0.1, 'mando')];
  const polos = [];
  for (let k = 0; k < n; k += 1) {
    const x = 0.2 + (0.8 * (k + 0.5)) / n;
    const arriba = `${2 * k + 1}`;
    const abajo = `${2 * k + 2}`;
    bornes.push(B(arriba, `Entrada polo ${k + 1}`, 'arriba', x, 'fase'));
    bornes.push(B(abajo, `Salida polo ${k + 1}`, 'abajo', x, 'fase'));
    polos.push([arriba, abajo]);
  }
  return { bornes, modelo: modelo('contactor', { polos, bobina: ['A1', 'A2'], verificar, nota: nota || 'A verificar: de qué lado quedan A1 y A2 y el orden de los polos.' }) };
}

/** Relé enchufable con zócalo: bobina A1-A2 y n contactos inversores (11-12-14, 21-22-24...). */
function rele(n, { nota = '' } = {}) {
  const bornes = [B('A1', 'Bobina A1', 'abajo', 0.12, 'mando'), B('A2', 'Bobina A2', 'abajo', 0.88, 'mando')];
  const contactos = [];
  for (let k = 0; k < n; k += 1) {
    const d = k + 1;
    const medio = (k + 0.5) / n;
    const ancho = 0.5 / n;
    bornes.push(B(`${d}2`, `Contacto ${d}: cerrado en reposo`, 'arriba', 0.1 + 0.8 * (medio - ancho / 2), 'mando'));
    bornes.push(B(`${d}4`, `Contacto ${d}: abierto en reposo`, 'arriba', 0.1 + 0.8 * (medio + ancho / 2), 'mando'));
    bornes.push(B(`${d}1`, `Contacto ${d}: común`, 'abajo', 0.25 + 0.5 * medio, 'mando'));
    contactos.push({ comun: `${d}1`, na: `${d}4`, nc: `${d}2` });
  }
  return {
    bornes,
    modelo: modelo('rele', { bobina: ['A1', 'A2'], contactos, nota: nota || 'A verificar: cantidad de contactos (2 o 4 inversores según el relé) y dónde queda cada borne en el zócalo.' }),
  };
}

/** PLC LOGO! 230RCE: alimentación y 8 entradas arriba, 4 salidas a relé (dos bornes cada una) abajo. */
function logo({ verificar = false, nota = '' } = {}) {
  const arriba = ['L1', 'N', 'I1', 'I2', 'I3', 'I4', 'I5', 'I6', 'I7', 'I8'];
  const xa = centros(arriba.length);
  const bornes = arriba.map((id, k) => B(id, k === 0 ? 'Alimentación: fase' : k === 1 ? 'Alimentación: neutro' : `Entrada ${id}`, 'arriba', xa[k], k === 0 ? 'fase' : k === 1 ? 'neutro' : 'mando'));
  const salidas = [];
  const xb = centros(8);
  for (let q = 1; q <= 4; q += 1) {
    bornes.push(B(`Q${q}.1`, `Salida Q${q}: común (1)`, 'abajo', xb[2 * (q - 1)], 'mando'));
    bornes.push(B(`Q${q}.2`, `Salida Q${q}: hacia la carga (2)`, 'abajo', xb[2 * (q - 1) + 1], 'mando'));
    salidas.push([`Q${q}.1`, `Q${q}.2`]);
  }
  return {
    bornes,
    modelo: modelo('logo', {
      alimentacion: ['L1', 'N'], entradas: arriba.slice(2), salidas,
      verificar, nota: nota || 'Bornes del LOGO! 230RCE: L1, N, I1 a I8 arriba; Q1 a Q4 abajo, cada salida es un contacto de relé entre sus bornes 1 y 2.',
    }),
  };
}

/** Controlador genérico: alimentación A1-A2 y un contacto inversor 11-12-14. */
function controlGenerico() {
  return {
    bornes: [
      B('A1', 'Alimentación: fase', 'arriba', 0.25, 'fase'), B('A2', 'Alimentación: neutro', 'arriba', 0.75, 'neutro'),
      B('11', 'Contacto: común', 'abajo', 0.2, 'mando'), B('12', 'Contacto: cerrado en reposo', 'abajo', 0.5, 'mando'), B('14', 'Contacto: abierto en reposo', 'abajo', 0.8, 'mando'),
    ],
    modelo: modelo('control', { alimentacion: ['A1', 'A2'], contactos: [{ comun: '11', na: '14', nc: '12' }], nota: 'Componente sin ficha de bornes: se supone alimentación A1-A2 y un contacto inversor 11-12-14.' }),
  };
}

/**
 * Tira de bornes de paso. grupos = [[{ id, nombre, tipo }, ...], ...]; entre grupo y grupo va un separador.
 * Cada borne tiene dos lados unidos: arriba (id) y abajo (id + "b").
 */
function tira(grupos, ancho, paso, nota) {
  const cuantos = grupos.reduce((s, g) => s + g.length, 0);
  const sep = Math.max(0, (ancho - cuantos * paso) / grupos.length);
  const escala = Math.max(ancho, cuantos * paso);
  const bornes = [];
  const puentes = [];
  let x = 0;
  grupos.forEach((g) => {
    g.forEach((d) => {
      const centro = (x + paso / 2) / escala;
      bornes.push(B(d.id, `${d.nombre} (arriba)`, 'arriba', centro, d.tipo));
      bornes.push(B(`${d.id}b`, `${d.nombre} (abajo)`, 'abajo', centro, d.tipo));
      puentes.push([d.id, `${d.id}b`]);
      x += paso;
    });
    x += sep;
  });
  return { bornes, modelo: modelo('paso', { puentes, nota: nota || 'Bornes de paso: el lado de arriba y el de abajo de cada borne están unidos.' }) };
}

/** Aparato genérico de n polos, sin más datos: entra por arriba y sale por abajo. */
function generico(n) {
  const d = interruptor(n, { clase: 'otro', nota: 'Componente sin ficha de bornes: se le supone un polo cada 18 mm, con entrada arriba y salida abajo.' });
  return d;
}

// ---------------------------------------------------------------------------
// Componentes del catálogo semilla
// ---------------------------------------------------------------------------
const NOTA_NEUTRO = 'A verificar: de qué lado queda el polo del neutro (acá, el de la derecha).';
const DEFINICIONES = new Map([
  ['easy9-mcb-4p', () => interruptor(4, { neutro: true, nota: NOTA_NEUTRO })],
  ['c60n-4p', () => interruptor(4, { neutro: true, nota: NOTA_NEUTRO })],
  ['easy9-rccb-4p', () => interruptor(4, { neutro: true, clase: 'diferencial', nota: 'A verificar: en algunos diferenciales el neutro va a la izquierda. No protege contra sobrecarga.' })],
  ['pln6-c10', () => interruptor(2, { neutro: true, nota: NOTA_NEUTRO })],
  ['jieli-c2', () => interruptor(2, { neutro: true, nota: NOTA_NEUTRO })],
  ['jieli-c4', () => interruptor(2, { neutro: true, nota: NOTA_NEUTRO })],

  // Bloque de distribución de 4 barras (L1, L2, L3, N) con 7 agujeros cada una: el 1 es la entrada.
  ['jieli-407', () => {
    const barras = ['L1', 'L2', 'L3', 'N'];
    const porBarra = 7;
    const arriba = 4;
    const abajo = porBarra - arriba;
    const bornes = [];
    const puentes = [];
    barras.forEach((nombre, i) => {
      const grupo = [];
      for (let k = 1; k <= porBarra; k += 1) {
        const esArriba = k <= arriba;
        const x = esArriba ? (i * arriba + (k - 1) + 0.5) / (barras.length * arriba) : (i * abajo + (k - arriba - 1) + 0.5) / (barras.length * abajo);
        const id = `${nombre}.${k}`;
        bornes.push(B(id, k === 1 ? `Barra ${nombre}: entrada` : `Barra ${nombre}: salida ${k - 1}`, esArriba ? 'arriba' : 'abajo', x, nombre === 'N' ? 'neutro' : 'fase'));
        grupo.push(id);
      }
      puentes.push(grupo);
    });
    return { bornes, modelo: modelo('distribuidor', { puentes, nota: 'A verificar: cantidad de agujeros por barra (se suponen 7: una entrada y seis salidas) y su posición real.' }) };
  }],

  ['gv2me08', () => guardamotor()],

  // Relé de control de fases: mide L1, L2, L3 y N; contactos 11-12 (cerrado en reposo) y 13-14 (cierra con las fases bien).
  ['rut34', () => ({
    bornes: [
      B('L1', 'Fase 1 a vigilar', 'arriba', 0.125, 'fase'), B('L2', 'Fase 2 a vigilar', 'arriba', 0.375, 'fase'), B('L3', 'Fase 3 a vigilar', 'arriba', 0.625, 'fase'), B('N', 'Neutro', 'arriba', 0.875, 'neutro'),
      B('11', 'Contacto 11-12: común', 'abajo', 0.125, 'mando'), B('12', 'Contacto 11-12: cerrado en reposo', 'abajo', 0.375, 'mando'),
      B('13', 'Contacto 13-14: común', 'abajo', 0.625, 'mando'), B('14', 'Contacto 13-14: cierra con las fases bien', 'abajo', 0.875, 'mando'),
    ],
    modelo: modelo('control', {
      alimentacion: ['L1', 'N'], vigila: ['L1', 'L2', 'L3', 'N'],
      contactos: [{ comun: '11', na: null, nc: '12' }, { comun: '13', na: '14', nc: null }],
      nota: 'Bornes leídos en las fotos (L1 L2 L3 N; 11-12 y 13-14). A verificar: en qué estado cierra cada contacto y de qué lado queda cada borne.',
    }),
  })],

  ['cmb025', () => contactorModular(2)],
  ['txch8-63', () => contactorModular(4)],
  ['logo-230rce', () => logo()],

  // Controlador con sonda. No hay ficha confiable (en una foto parece un temporizador digital).
  ['baw-ptd2', () => ({
    bornes: [
      B('L', 'Alimentación: fase', 'arriba', 0.125, 'fase'), B('N', 'Alimentación: neutro', 'arriba', 0.375, 'neutro'),
      B('T1', 'Sonda de temperatura', 'arriba', 0.625, 'mando'), B('T2', 'Sonda de temperatura', 'arriba', 0.875, 'mando'),
      B('11', 'Contacto: común', 'abajo', 0.2, 'mando'), B('12', 'Contacto: cerrado en reposo', 'abajo', 0.5, 'mando'), B('14', 'Contacto: cierra con pedido de frío', 'abajo', 0.8, 'mando'),
    ],
    modelo: modelo('control', {
      alimentacion: ['L', 'N'], contactos: [{ comun: '11', na: '14', nc: '12' }], sonda: ['T1', 'T2'],
      nota: 'PROPUESTA: no hay ficha de este aparato. En las fotos se leen T1, T2 y "Alarma"; el resto de los bornes es un supuesto.',
    }),
  })],

  // Protector de tensión y corriente: va en serie con la bomba. Corta la fase; el neutro pasa de largo.
  ['tvps1-40c', () => ({
    bornes: [
      B('Lin', 'Entrada: fase', 'arriba', 0.25, 'fase'), B('Nin', 'Entrada: neutro', 'arriba', 0.75, 'neutro'),
      B('Lout', 'Salida: fase', 'abajo', 0.25, 'fase'), B('Nout', 'Salida: neutro', 'abajo', 0.75, 'neutro'),
    ],
    modelo: modelo('control', {
      alimentacion: ['Lin', 'Nin'], contactos: [{ comun: 'Lin', na: 'Lout', nc: null }], puentes: [['Nin', 'Nout']],
      nota: 'PROPUESTA: entrada arriba y salida abajo, fase a la izquierda. A verificar con el aparato (algunos entran por abajo o cortan también el neutro).',
    }),
  })],

  // Controlador de nivel por electrodos: relé de salida y tres electrodos.
  ['ag-cn3r', () => ({
    bornes: [
      B('L', 'Alimentación: fase', 'arriba', 0.1, 'fase'), B('N', 'Alimentación: neutro', 'arriba', 0.3, 'neutro'),
      B('11', 'Contacto: común', 'arriba', 0.5, 'mando'), B('12', 'Contacto: cerrado sin agua', 'arriba', 0.7, 'mando'), B('14', 'Contacto: cierra con agua', 'arriba', 0.9, 'mando'),
      B('E1', 'Electrodo corto', 'abajo', 0.25, 'mando'), B('E2', 'Electrodo largo 1', 'abajo', 0.5, 'mando'), B('E3', 'Electrodo largo 2', 'abajo', 0.75, 'mando'),
    ],
    modelo: modelo('control', {
      alimentacion: ['L', 'N'], contactos: [{ comun: '11', na: '14', nc: '12' }], electrodos: ['E1', 'E2', 'E3'],
      nota: 'PROPUESTA: el fabricante no publica la ficha. Se sabe que tiene relé inversor y tres electrodos; los nombres y el lugar de los bornes hay que leerlos del aparato.',
    }),
  })],

  // Shelly de un canal: contacto seco entre I y O.
  ['shelly-gen4', () => {
    const ids = ['O', 'I', 'SW', '12V', 'L', 'N'];
    const nombres = ['Salida del contacto', 'Entrada del contacto', 'Entrada para llave', 'Alimentación en 12 V', 'Alimentación: fase', 'Alimentación: neutro'];
    const tipos = ['mando', 'mando', 'mando', 'mando', 'fase', 'neutro'];
    const xs = centros(ids.length);
    return {
      bornes: ids.map((id, k) => B(id, nombres[k], 'abajo', xs[k], tipos[k])),
      modelo: modelo('control', {
        alimentacion: ['L', 'N'], contactos: [{ comun: 'I', na: 'O', nc: null }],
        nota: 'Bornes del Shelly de un canal (O, I, SW, 12V, L, N). A verificar: el modelo exacto y hacia qué lado quedan los bornes en el soporte.',
      }),
    };
  }],

  ['rxm-zocalo', () => rele(2)],

  // Barra de tierra: todos los agujeros están unidos.
  ['barra-pe', () => {
    const n = 12;
    const mitad = n / 2;
    const xs = centros(mitad);
    const ids = Array.from({ length: n }, (_, k) => `PE${k + 1}`);
    return {
      bornes: ids.map((id, k) => B(id, `Tierra ${k + 1}`, k < mitad ? 'arriba' : 'abajo', xs[k % mitad], 'tierra')),
      modelo: modelo('distribuidor', { puentes: [ids], nota: 'A verificar: cantidad de agujeros de la barra (se suponen 12).' }),
    };
  }],

  ['lc1e0910', () => contactor3()],

  // Borne de acometida: uno solo. El tipo (fase, neutro o tierra) sale del rótulo del aparato: ver bornesDe(comp, item).
  ['borne-acometida', () => tira([[{ id: '1', nombre: 'Borne', tipo: 'fase' }]], 12.2, 12.2)],

  // Bornes de una unidad, según la leyenda del tablero terminado.
  ['bornes-unidad', () => tira([
    [{ id: '1', nombre: '1 · Soplador R', tipo: 'fase' }, { id: '2', nombre: '2 · Soplador S', tipo: 'fase' }, { id: '3', nombre: '3 · Soplador T', tipo: 'fase' }, { id: '4', nombre: '4 · Tierra', tipo: 'tierra' }],
    [{ id: '5', nombre: '5 · Bomba fase', tipo: 'fase' }, { id: '6', nombre: '6 · Bomba neutro', tipo: 'neutro' }],
    [{ id: '7', nombre: '7 · Drenaje cierra', tipo: 'fase' }, { id: '8', nombre: '8 · Drenaje abre', tipo: 'fase' }, { id: '9', nombre: '9 · Drenaje común', tipo: 'neutro' }],
    [{ id: '10', nombre: '10 · Electrodo corto', tipo: 'mando' }, { id: '11', nombre: '11 · Electrodo largo 1', tipo: 'mando' }, { id: '12', nombre: '12 · Electrodo largo 2', tipo: 'mando' }],
  ], 77, 5.2, 'Numeración tomada de la leyenda del tablero de 2 unidades. A verificar: qué hilo de la válvula de drenaje es el común y si es neutro.')],

  ['bornes-comunes', () => tira([
    [{ id: '1', nombre: '1 · Sonda de temperatura', tipo: 'mando' }, { id: '2', nombre: '2 · Sonda de temperatura', tipo: 'mando' }],
    [{ id: '3', nombre: '3 · Alarma (con alarma)', tipo: 'fase' }, { id: '4', nombre: '4 · Alarma (sin alarma)', tipo: 'fase' }, { id: '5', nombre: '5 · Alarma neutro', tipo: 'neutro' }],
  ], 30, 5.2, 'PROPUESTA: la leyenda dice "sonda de temperatura (2) y alarma 220 V (3)" pero no qué es cada borne de la alarma.')],

  ['bornes-motor', () => tira([
    [{ id: 'U', nombre: 'U', tipo: 'fase' }, { id: 'V', nombre: 'V', tipo: 'fase' }, { id: 'W', nombre: 'W', tipo: 'fase' }, { id: 'PE', nombre: 'Tierra', tipo: 'tierra' }],
  ], 23, 5.2)],

  ['tope-riel', SIN_BORNES],

  // Temporizador: alimentación A1-A2 y contacto inversor 15-16-18.
  ['timer-digital', () => ({
    bornes: [
      B('A1', 'Alimentación: fase', 'arriba', 0.3, 'fase'), B('15', 'Contacto: común', 'arriba', 0.7, 'mando'),
      B('16', 'Contacto: cerrado en reposo', 'abajo', 0.2, 'mando'), B('18', 'Contacto: abierto en reposo', 'abajo', 0.5, 'mando'), B('A2', 'Alimentación: neutro', 'abajo', 0.8, 'neutro'),
    ],
    modelo: modelo('control', { alimentacion: ['A1', 'A2'], contactos: [{ comun: '15', na: '18', nc: '16' }], nota: 'PROPUESTA: bornes habituales de un temporizador (A1-A2 y 15-16-18). A verificar con el aparato.' }),
  })],

  // Piloto triple: una luz por fase contra el neutro.
  ['piloto-triple', () => ({
    bornes: [
      B('L1', 'Fase 1', 'arriba', 0.2, 'fase'), B('L2', 'Fase 2', 'arriba', 0.5, 'fase'), B('L3', 'Fase 3', 'arriba', 0.8, 'fase'),
      B('N', 'Neutro', 'abajo', 0.5, 'neutro'),
    ],
    modelo: modelo('otro', { alimentacion: ['L1', 'N'], nota: 'PROPUESTA: tres fases arriba y neutro abajo. A verificar con el aparato.' }),
  })],
]);

// ---------------------------------------------------------------------------
// Respaldo para componentes propios o desconocidos: por función (grupo) y ancho
// ---------------------------------------------------------------------------
function respaldo(comp) {
  const ancho = Number.isFinite(Number(comp.ancho)) && Number(comp.ancho) > 0 ? Number(comp.ancho) : 18;
  const n = Math.max(1, Math.min(8, Math.round(ancho / 18)));
  const nombre = `${comp.nombre || ''}`;
  let d;
  switch (comp.grupo) {
    case 'cabecera':
    case 'termica':
    case 'fases':
      d = interruptor(n, {
        clase: /diferencial|disyuntor|rccb/i.test(nombre) ? 'diferencial' : 'interruptor',
        nota: 'Componente sin ficha de bornes: se le supone un polo cada 18 mm, con entrada arriba y salida abajo.',
      });
      break;
    case 'guardamotor':
      d = guardamotor({ verificar: true, nota: 'Componente sin ficha de bornes: se suponen los de un guardamotor trifásico con auxiliares 13-14 y 21-22.' });
      break;
    case 'contactor':
      d = n === 3
        ? contactor3({ verificar: true, nota: 'Componente sin ficha de bornes: se suponen los de un contactor tripolar con auxiliar 13-14.' })
        : contactorModular(n, { nota: 'Componente sin ficha de bornes: se supone un contactor con un polo cada 18 mm.' });
      break;
    case 'rele':
      d = rele(ancho >= 20 ? 2 : 1, { nota: 'Componente sin ficha de bornes: se supone un relé con bobina A1-A2 y contactos inversores.' });
      break;
    case 'plc':
      d = logo({ verificar: true, nota: 'Componente sin ficha de bornes: se suponen los de un LOGO! de 8 entradas y 4 salidas.' });
      break;
    case 'control':
      d = controlGenerico();
      break;
    case 'bornera': {
      if (/tope|separador|tapa/i.test(nombre)) return SIN_BORNES();
      const cuantos = Math.max(1, Math.min(60, Math.round(ancho / 6)));
      const grupo = Array.from({ length: cuantos }, (_, k) => ({ id: `${k + 1}`, nombre: `Borne ${k + 1}`, tipo: 'fase' }));
      d = tira([grupo], ancho, ancho / cuantos, 'Componente sin ficha de bornes: se supone un borne de paso cada 6 mm.');
      break;
    }
    default:
      d = generico(n);
  }
  d.modelo.respaldo = true;
  return d;
}

// ---------------------------------------------------------------------------
// API
// ---------------------------------------------------------------------------
const HECHAS = new WeakMap();

function definicion(comp) {
  if (!comp || typeof comp !== 'object') return SIN_BORNES();
  let d = HECHAS.get(comp);
  if (d) return d;
  if (comp.hueco) d = SIN_BORNES(); // una reserva es lugar libre: no tiene bornes
  else if (typeof comp.id === 'string' && DEFINICIONES.has(comp.id)) d = DEFINICIONES.get(comp.id)();
  else d = respaldo(comp);
  if (d.modelo.clase === 'interruptor' || d.modelo.clase === 'guardamotor') d.modelo.calibre = calibreDe(comp);
  HECHAS.set(comp, d);
  return d;
}

/** De qué tipo es un borne suelto según el rótulo del aparato (R, S, T, N, PE). null si el rótulo no lo dice. */
export function tipoPorRotulo(etiqueta) {
  const e = String(etiqueta == null ? '' : etiqueta).trim().toUpperCase();
  if (/^(N|NEUTRO)$/.test(e)) return 'neutro';
  if (/^(PE|TIERRA|GND|⏚)$/.test(e)) return 'tierra';
  if (/^(R|S|T|L1|L2|L3|U|V|W)$/.test(e)) return 'fase';
  return null;
}

/**
 * Bornes de un componente: [{ id, nombre, lado: 'arriba'|'abajo', x (0..1 del ancho), tipo: 'fase'|'neutro'|'tierra'|'mando' }].
 * item es opcional: en un borne suelto (acometida) el tipo sale de su rótulo (N = neutro, PE = tierra).
 */
export function bornesDe(comp, item) {
  const d = definicion(comp);
  if (item && typeof item === 'object' && d.modelo.clase === 'paso' && d.bornes.length === 2) {
    const tipo = tipoPorRotulo(item.etiqueta);
    if (tipo && tipo !== d.bornes[0].tipo) return d.bornes.map((b) => ({ ...b, tipo }));
  }
  return d.bornes;
}

/**
 * Modelo eléctrico de un componente:
 * { clase, polos, bobina, contactos, alimentacion, entradas, salidas, puentes, calibre, verificar, nota }
 *   clase        'interruptor' | 'diferencial' | 'guardamotor' | 'contactor' | 'rele' | 'logo' | 'distribuidor' | 'paso' | 'control' | 'otro' ('fuente' queda reservada)
 *   polos        [[entrada, salida], ...] conducen con el aparato cerrado
 *   bobina       [a1, a2] o null
 *   contactos    [{ comun, na, nc }] (na o nc pueden ser null); los mueve la bobina o el estado del aparato
 *   alimentacion [fase, neutro] o null
 *   entradas     ['I1', ...] y salidas [['Q1.1', 'Q1.2'], ...]: solo en el PLC
 *   puentes      [[b1, b2, ...]] bornes unidos siempre
 *   calibre      A de la térmica o del guardamotor (null si no se sabe)
 *   verificar    true si los bornes son una propuesta sin confirmar; nota dice qué hay que mirar
 */
export function modeloDe(comp) {
  return definicion(comp).modelo;
}
