// Dibujos en SVG: la placa con sus piezas, retazos y cortes, y las barras de listones.
// La placa se dibuja con el largo en horizontal (sentido de la veta), igual que en el optimizador.

const COLORES = ['#CFE3C8', '#E8DCC4', '#D6E6E0', '#EED9C9', '#DDE7C1', '#E3D5E6', '#C9DCE8', '#F0E3B8'];

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function colorPieza(ref) {
  return COLORES[ref % COLORES.length];
}

// opciones: { cortadas: Set de índices de pieza ya cortadas, cortes: true para numerar los cortes, interactivo: true }
export function svgPlaca(placa, opciones = {}) {
  const { cortadas = new Set(), cortes = false, interactivo = false } = opciones;
  const L = placa.largo, A = placa.ancho;
  const base = Math.max(L, A) / 48; // tamaño de letra de referencia
  const partes = [];
  partes.push(`<rect x="0" y="0" width="${L}" height="${A}" fill="#F7F4EA" stroke="#504037" stroke-width="${base / 4}"/>`);
  if (placa.refilado > 0) {
    const r = placa.refilado;
    partes.push(`<rect x="${r}" y="${r}" width="${L - 2 * r}" height="${A - 2 * r}" fill="none" stroke="#917E67" stroke-dasharray="${base / 2}" stroke-width="${base / 8}"/>`);
  }
  for (const h of placa.retazos || []) {
    partes.push(`<rect x="${h.x}" y="${h.y}" width="${h.l}" height="${h.w}" fill="url(#rayado)" stroke="#917E67" stroke-width="${base / 10}"/>`);
    if (h.l > base * 6 && h.w > base * 2) {
      partes.push(`<text x="${h.x + h.l / 2}" y="${h.y + h.w / 2}" font-size="${base * 0.9}" fill="#6B5A48" text-anchor="middle" dominant-baseline="middle">retazo ${h.l} × ${h.w}</text>`);
    }
  }
  placa.piezas.forEach((p, i) => {
    const hecha = cortadas.has(i);
    const fill = hecha ? '#427139' : colorPieza(p.ref);
    const texto = hecha ? '#FFFFFF' : '#1C2E1A';
    const attrs = interactivo ? ` data-accion="cortar" data-indice="${i}" class="pieza-tocable"` : '';
    partes.push(`<g${attrs}><rect x="${p.x}" y="${p.y}" width="${p.l}" height="${p.w}" fill="${fill}" stroke="#1C2E1A" stroke-width="${base / 8}"/>`);
    const fs = Math.min(base * 2.3, p.w / 3, p.l / (Math.max(String(p.nombre).length, 9) * 0.62));
    if (fs >= base * 0.6) {
      const cx = p.x + p.l / 2, cy = p.y + p.w / 2;
      partes.push(`<text x="${cx}" y="${cy - fs * 0.15}" font-size="${fs}" font-weight="600" fill="${texto}" text-anchor="middle">${esc(p.nombre)}${hecha ? ' ✓' : ''}</text>`);
      partes.push(`<text x="${cx}" y="${cy + fs * 1.05}" font-size="${fs * 0.85}" fill="${texto}" text-anchor="middle">${p.largo} × ${p.ancho}${p.girada ? ' ↻' : ''}</text>`);
    }
    partes.push('</g>');
  });
  if (cortes) {
    for (const c of placa.cortes) {
      partes.push(`<line x1="${c.x1}" y1="${c.y1}" x2="${c.x2}" y2="${c.y2}" stroke="#E30613" stroke-width="${base / 6}"/>`);
      const mx = (c.x1 + c.x2) / 2, my = (c.y1 + c.y2) / 2;
      partes.push(`<circle cx="${mx}" cy="${my}" r="${base * 0.75}" fill="#E30613"/><text x="${mx}" y="${my}" font-size="${base * 0.85}" font-weight="700" fill="#fff" text-anchor="middle" dominant-baseline="central">${c.numero}</text>`);
    }
  }
  const defs = `<defs><pattern id="rayado" width="${base}" height="${base}" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="${base}" height="${base}" fill="#EFE8D8"/><line x1="0" y1="0" x2="0" y2="${base}" stroke="#D5C7AE" stroke-width="${base / 3}"/></pattern></defs>`;
  const m = base * 0.5;
  return `<svg class="plano-svg" viewBox="${-m} ${-m} ${L + 2 * m} ${A + 2 * m}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Placa ${placa.numero}: ${placa.piezas.length} piezas" font-family="Inter, Arial, sans-serif">${defs}${partes.join('')}</svg>`;
}

// Barra de listón o tirante en HTML (se lee mejor que un SVG tan alargado): cada corte es un tramo, la sobra va rayada.
export function htmlBarra(barra, sierra = 3) {
  const total = barra.largo;
  const tramos = barra.cortes.map((c, i) => {
    const ancho = ((c.largo + (i < barra.cortes.length - 1 ? sierra : 0)) / total) * 100;
    return `<span class="tramo" style="width:${ancho}%;background:${colorPieza(c.ref ?? i)}" title="${esc(c.nombre)} ${c.largo} mm">${c.largo}</span>`;
  });
  return `<div class="barra" role="img" aria-label="Barra de ${total} mm">${tramos.join('')}<span class="sobra"></span></div>`;
}
