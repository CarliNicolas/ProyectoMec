// Lee una lista pegada desde Excel, WhatsApp o un CSV. Cada fila: nombre (opcional), largo, ancho y cantidad (opcional).
// Acepta "Lateral 1200 x 980 x 2", "Lateral;1200;980;2", columnas de Excel o "1.200 980". Filas sin dos medidas se saltean.
const NUMERO = /\d{1,3}(?:\.\d{3})+(?!\d)|\d+(?:,\d+)?/g;

export function leerLista(texto, material) {
  const piezas = [];
  for (const linea of String(texto).split(/\r?\n/)) {
    const primera = linea.search(/\d/);
    if (primera < 0) continue;
    const nombre = linea.slice(0, primera).replace(/[\t;,|:\-–]+$/g, '').trim();
    const nums = (linea.slice(primera).match(NUMERO) || []).map((c) => Number(c.replace(/\./g, '').replace(',', '.')));
    if (nums.length < 2) continue;
    piezas.push({
      nombre: nombre || `Pieza ${piezas.length + 1}`,
      largo: Math.round(nums[0]), ancho: Math.round(nums[1]), cant: Math.max(1, Math.round(nums[2] || 1)),
      material, veta: false, cl: 0, ca: 0,
    });
  }
  return piezas;
}
