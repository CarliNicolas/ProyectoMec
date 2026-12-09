// Estado de la app guardado en el dispositivo (localStorage).

import { MATERIALES, BARRAS, MAQUINA, PRECIOS, MADERERA, RETAZOS_EJEMPLO, pedidoCajon } from './datos.js';

const CLAVE = 'maderas-roca-v1';

export function estadoInicial() {
  return {
    pedido: pedidoCajon(),
    materiales: structuredClone(MATERIALES),
    barras: structuredClone(BARRAS),
    maquina: { ...MAQUINA },
    precios: { ...PRECIOS },
    maderera: { ...MADERERA },
    retazos: structuredClone(RETAZOS_EJEMPLO),
    criterio: 'placas',
    cortadas: {},
    historial: [],
  };
}

export function cargar() {
  try {
    const guardado = JSON.parse(localStorage.getItem(CLAVE));
    if (guardado && guardado.pedido) return { ...estadoInicial(), ...guardado };
  } catch { /* datos dañados: se empieza de nuevo */ }
  return estadoInicial();
}

export function guardar(estado) {
  try { localStorage.setItem(CLAVE, JSON.stringify(estado)); } catch { /* sin lugar: se sigue sin guardar */ }
}
