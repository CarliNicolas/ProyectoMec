// Datos de ejemplo: medidas de placas argentinas comunes y precios de muestra.
// Se editan en Ajustes y quedan guardados en el dispositivo. Hay que reemplazarlos por los de Maderas Roca.

import { despieceCajon } from './cajon.js';

export const MATERIALES = [
  { id: 'fen18', nombre: 'Fenólico 18 mm', largo: 2440, ancho: 1220, precioPlaca: 98000 },
  { id: 'fen15', nombre: 'Fenólico 15 mm', largo: 2440, ancho: 1220, precioPlaca: 85000 },
  { id: 'mel18', nombre: 'Melamina blanca 18 mm (Faplac)', largo: 2750, ancho: 1830, precioPlaca: 115000 },
  { id: 'melsad', nombre: 'Melamina 18 mm (Sadepan)', largo: 2820, ancho: 1830, precioPlaca: 118000 },
  { id: 'mdf18', nombre: 'MDF 18 mm', largo: 2600, ancho: 1830, precioPlaca: 99000 },
  { id: 'osb15', nombre: 'OSB 15 mm', largo: 2440, ancho: 1220, precioPlaca: 48000 },
];

export const BARRAS = [
  { id: 'liston', nombre: 'Listón pino 1×2', largos: [{ largo: 2200, precio: 3300 }, { largo: 3050, precio: 4600 }, { largo: 3660, precio: 5500 }, { largo: 4270, precio: 6400 }] },
  { id: 'tirante', nombre: 'Tirante pino 2×4', largos: [{ largo: 3050, precio: 15200 }, { largo: 3660, precio: 18300 }, { largo: 4270, precio: 21300 }] },
];

export const MAQUINA = { disco: 4, refilado: 0, sierra: 3, despunte: 0, retazoLargo: 300, retazoAncho: 300 };

export const PRECIOS = {
  corteMetro: 1200, tapacantoMetro: 950, iva: 0.21, minimo: 15000, redondeo: 100,
  venta: 'placa', desperdicioM2: 0.15, validezDias: 3, retazoPorcentaje: 0.5,
};

export const MADERERA = { nombre: 'Maderas Roca', whatsapp: '', web: 'maderasroca.com.ar' };

// Stock de retazos de muestra, para mostrar el panel.
export const RETAZOS_EJEMPLO = [
  { id: 'R-0101', material: 'mel18', largo: 1210, ancho: 640, ubicacion: 'Estante A2' },
  { id: 'R-0102', material: 'fen18', largo: 900, ancho: 620, ubicacion: 'Estante B1' },
  { id: 'R-0103', material: 'mdf18', largo: 1830, ancho: 410, ubicacion: 'Estante A4' },
  { id: 'R-0104', material: 'osb15', largo: 700, ancho: 520, ubicacion: 'Piso, junto a la seccionadora' },
];

export const CAJON_MEC = { largo: 1170, ancho: 1080, alto: 980, espesor: 15, liston: 45, patines: 3, material: 'fen15' };

// El pedido de ejemplo: el cajón de 7 tableros de MEC.
export function pedidoCajon(medidas = CAJON_MEC, cliente = 'MEC') {
  const d = despieceCajon(medidas);
  return {
    cliente, telefono: '', lista: 'final', numero: 1,
    piezas: d.tableros.map((p) => ({ ...p, material: medidas.material || 'fen15', veta: false, cl: 0, ca: 0 })),
    barras: [
      ...d.listones.map((p) => ({ ...p, material: 'liston' })),
      ...d.patines.map((p) => ({ ...p, material: 'tirante' })),
    ],
  };
}

// Un bajo mesada de melamina, con veta y tapacanto, para mostrar la lista de piezas.
export function pedidoBajoMesada() {
  return {
    cliente: 'Carpintería Ejemplo', telefono: '', lista: 'carpintero', numero: 2,
    piezas: [
      { nombre: 'Lateral', largo: 820, ancho: 560, cant: 2, material: 'mel18', veta: true, cl: 1, ca: 0 },
      { nombre: 'Piso', largo: 1164, ancho: 560, cant: 1, material: 'mel18', veta: false, cl: 1, ca: 0 },
      { nombre: 'Estante', largo: 1162, ancho: 500, cant: 1, material: 'mel18', veta: false, cl: 1, ca: 0 },
      { nombre: 'Travesaño', largo: 1164, ancho: 100, cant: 2, material: 'mel18', veta: false, cl: 1, ca: 0 },
      { nombre: 'Puerta', largo: 716, ancho: 597, cant: 2, material: 'mel18', veta: true, cl: 2, ca: 2 },
      { nombre: 'Zócalo', largo: 1200, ancho: 100, cant: 1, material: 'mel18', veta: false, cl: 1, ca: 0 },
      { nombre: 'Fondo', largo: 1190, ancho: 810, cant: 1, material: 'mdf18', veta: false, cl: 0, ca: 0 },
    ],
    barras: [],
  };
}
