// Plantilla de cajón de embalaje: de las medidas interiores salen los tableros, los listones y los patines.
// Medidas en milímetros. Reglas tomadas del cajón de 7 tableros de MEC (caso de oro):
//   cabeceras  = (ancho + 2 × listón) × alto
//   laterales  = (largo + 2 × espesor) × alto
//   piso y tapa = (ancho + 4 × listón + 2 × espesor) × (largo + 2 × espesor)
//   listones: 4 del largo del lateral, 4 del alto y 4 del ancho interior
//   patines: 3 del largo del lateral, en tirante

import { optimizarPlacas } from './placas.js';

export function despieceCajon({ largo, ancho, alto, espesor = 15, liston = 45, patines = 3 }) {
  const L = Math.round(largo), A = Math.round(ancho), H = Math.round(alto), e = Math.round(espesor), t = Math.round(liston);
  const lateral = L + 2 * e;
  return {
    tableros: [
      { nombre: 'Piso', largo: A + 4 * t + 2 * e, ancho: lateral, cant: 1 },
      { nombre: 'Tapa', largo: A + 4 * t + 2 * e, ancho: lateral, cant: 1 },
      { nombre: 'Lateral', largo: lateral, ancho: H, cant: 2 },
      { nombre: 'Cabecera', largo: A + 2 * t, ancho: H, cant: 2 },
    ].map((p) => ({ ...p, largo: Math.max(p.largo, p.ancho), ancho: Math.min(p.largo, p.ancho), veta: false })),
    listones: [
      { nombre: 'Listón largo', largo: lateral, cant: 4 },
      { nombre: 'Listón alto', largo: H, cant: 4 },
      { nombre: 'Listón ancho', largo: A, cant: 4 },
    ],
    patines: [{ nombre: 'Patín', largo: lateral, cant: patines }],
    exterior: { largo: lateral, ancho: A + 4 * t + 2 * e, alto: H + 2 * e + 90 },
  };
}

// Peso aproximado y volumen para el flete.
export function datosFlete(despiece, densidadKgM3 = 600, espesor = 15) {
  const area = despiece.tableros.reduce((s, p) => s + (p.largo * p.ancho * p.cant) / 1e6, 0);
  const { largo, ancho, alto } = despiece.exterior;
  return { kgTableros: area * (espesor / 1000) * densidadKgM3, m3: (largo * ancho * alto) / 1e9 };
}

// Asesor de ahorro: prueba girar el cajón (cambiar largo por ancho) y avisa si ahorra placas.
export function asesorCajon(medidas, placa, maquina) {
  const actual = optimizarPlacas(despieceCajon(medidas).tableros, placa, maquina);
  const giradas = { ...medidas, largo: medidas.ancho, ancho: medidas.largo };
  const girado = optimizarPlacas(despieceCajon(giradas).tableros, placa, maquina);
  const sugerencias = [];
  if (girado.ok && actual.ok && girado.resumen.placas < actual.resumen.placas) {
    const ahorro = actual.resumen.placas - girado.resumen.placas;
    sugerencias.push({
      tipo: 'girar',
      medidas: giradas,
      texto: `Si girás el cajón (interior ${giradas.largo / 10} × ${giradas.ancho / 10} × ${giradas.alto / 10} cm), entra en ${girado.resumen.placas} placas en vez de ${actual.resumen.placas}: ahorrás ${ahorro} placa${ahorro > 1 ? 's' : ''}.`,
      placasAntes: actual.resumen.placas,
      placasDespues: girado.resumen.placas,
    });
  }
  return { actual, sugerencias };
}
