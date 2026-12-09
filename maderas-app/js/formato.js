// Formato argentino: $ 58.490, coma decimal y fechas dd/mm/aaaa.

const pesosFmt = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 });
const numFmt = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 });

export const pesos = (n) => `$ ${pesosFmt.format(Math.round(n))}`;
export const numero = (n, dec = 2) => new Intl.NumberFormat('es-AR', { maximumFractionDigits: dec }).format(n);
export const num = (n) => numFmt.format(n);
export const porcentaje = (f) => `${new Intl.NumberFormat('es-AR', { maximumFractionDigits: 1 }).format(f * 100)}%`;

export function fecha(iso) {
  const d = new Date(iso);
  const dd = String(d.getDate()).padStart(2, '0'), mm = String(d.getMonth() + 1).padStart(2, '0');
  return `${dd}/${mm}/${d.getFullYear()}`;
}

export function fechaHora(iso) {
  const d = new Date(iso);
  return `${fecha(iso)} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
