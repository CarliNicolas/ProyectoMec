// Junta el pedido con los materiales, la máquina y los precios: optimiza por material y arma la cotización.

import { optimizarPlacas } from './placas.js';
import { optimizarBarras } from './barras.js';
import { cotizar, metrosTapacanto } from './cotizador.js';

export function calcular(estado, fecha = new Date()) {
  const { pedido, materiales, barras: tiposBarra, maquina, precios, criterio } = estado;
  const grupos = [];
  const porMaterial = new Map();
  for (const p of pedido.piezas) {
    if (!porMaterial.has(p.material)) porMaterial.set(p.material, []);
    porMaterial.get(p.material).push(p);
  }
  for (const [id, piezas] of porMaterial) {
    const material = materiales.find((m) => m.id === id);
    if (!material) { grupos.push({ material: { id, nombre: `Material "${id}" no cargado` }, piezas, resultado: { ok: false, placas: [], errores: ['El material no está en la lista: elegí otro.'] } }); continue; }
    const resultado = optimizarPlacas(piezas, material, maquina, {
      criterio, retazoMinimo: { largo: maquina.retazoLargo, ancho: maquina.retazoAncho },
    });
    grupos.push({ material, piezas, resultado, resumen: resultado.resumen, metrosTapacanto: metrosTapacanto(piezas) });
  }
  const barras = [];
  const porBarra = new Map();
  for (const p of pedido.barras) {
    if (!porBarra.has(p.material)) porBarra.set(p.material, []);
    porBarra.get(p.material).push(p);
  }
  for (const [id, piezas] of porBarra) {
    const material = tiposBarra.find((b) => b.id === id);
    if (!material) continue;
    barras.push({ material, piezas, resultado: optimizarBarras(piezas, { sierra: maquina.sierra, despunte: maquina.despunte, largos: material.largos }) });
  }
  const errores = [...grupos.flatMap((g) => g.resultado.errores), ...barras.flatMap((b) => b.resultado.errores)];
  const cotizacion = errores.length ? null : cotizar({
    grupos: grupos.map((g) => ({ material: g.material, resumen: g.resumen, metrosTapacanto: g.metrosTapacanto })),
    barras: barras.map((b) => ({ material: b.material, resultado: b.resultado })),
    precios, lista: pedido.lista, fecha,
  });
  return { grupos, barras, errores, cotizacion };
}
