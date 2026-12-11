const { chromium } = require('/opt/node-tools/node_modules/playwright');
(async () => {
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome' });
  const ctx = await b.newContext({ viewport: { width: 1080, height: 1920 }, recordVideo: { dir: 'crudo', size: { width: 1080, height: 1920 } } });
  const t0 = Date.now();
  const pg = await ctx.newPage();
  const errs = []; pg.on('pageerror', (e) => errs.push(e.message));
  await pg.goto('http://localhost:8082/escena.html');
  const esperar = (ms) => pg.waitForTimeout(ms);
  // limpiar datos de la app y cargarla en el marco
  await pg.evaluate(() => { document.getElementById('app').src = 'http://localhost:8081/'; });
  await esperar(1200);
  const frame = pg.frame({ url: /localhost:8081/ });
  await frame.evaluate(() => { localStorage.clear(); localStorage.setItem('maderas-roca-pantalla', 'pedido'); });
  await frame.goto('http://localhost:8081/');
  await frame.waitForSelector('#contenido .tarjeta');
  await frame.addStyleTag({ content: 'html{scroll-behavior:smooth}' });
  const app = (sel) => frame.locator(sel).first();
  const centrar = async (sel) => { await frame.evaluate((s) => document.querySelector(s).scrollIntoView({ block: 'center', behavior: 'smooth' }), sel); await esperar(700); };
  const bajar = async (y) => { await frame.evaluate((v) => window.scrollTo({ top: v, behavior: 'smooth' }), y); await esperar(900); };
  const tocar = async (sel, pausa = 900) => {
    const l = app(sel);
    const bx = await l.boundingBox();
    await pg.evaluate(([x, y]) => window.dedo(x, y), [bx.x + bx.width / 2, bx.y + bx.height / 2]);
    await esperar(550);
    await pg.evaluate(() => window.toque());
    await esperar(150);
    await l.click();
    await esperar(pausa);
  };
  const sinDedo = () => pg.evaluate(() => window.dedo(540, 1100, false));
  const rotulo = (p, t, s) => pg.evaluate(([a, b2, c]) => window.rotulo(a, b2, c), [p, t, s]);
  const marcas = [];
  const marca = (n) => marcas.push([n, ((Date.now() - t0) / 1000).toFixed(1)]);

  // Intro
  marca('intro'); await esperar(3800);
  await rotulo('Paso 1', 'Instalala en el celu', 'Abrí el link y tocá Instalar. En iPhone: Compartir → Agregar a inicio.');
  await frame.evaluate(() => { document.getElementById('btn-instalar').hidden = false; });
  await pg.evaluate(() => window.tapa('intro', false)); await esperar(900);
  marca('instalar');
  const bi = await app('#btn-instalar').boundingBox();
  await pg.evaluate(([x, y]) => window.dedo(x, y), [bi.x + bi.width / 2, bi.y + bi.height / 2]); await esperar(700);
  await pg.evaluate(() => window.toque()); await esperar(2600);
  await frame.evaluate(() => { document.getElementById('btn-instalar').hidden = true; });

  // Pedido
  marca('pedido');
  await rotulo('Paso 2', 'Cargá el pedido', 'Cliente, lista de precios y las piezas en milímetros.');
  await tocar('[data-accion="ejemplo-mueble"]', 1300);
  await rotulo('Paso 2', 'Cada pieza, con veta y tapacanto', 'Largo, ancho y cantidad. La veta marcada no se gira.');
  await sinDedo();
  await centrar('.lista-piezas .fila-pieza:nth-child(5)'); await esperar(2200);
  await bajar(0);
  await rotulo('Paso 2', '¿Te mandaron la lista por WhatsApp?', 'Pegala tal cual: la app la entiende.');
  await tocar('[data-accion="pegar"]', 700);
  await sinDedo();
  await app('#texto-pegar').pressSequentially('Estante 764 x 540 x 2\nPuerta 716 x 397 x 2', { delay: 55 });
  await esperar(600);
  await tocar('#form-pegar button[value="ok"]', 1600);
  await sinDedo();

  // Plano
  marca('plano');
  await rotulo('Paso 3', 'Mirá el plano de corte', 'Menos placas, con disco, refilado y veta. Cortes que la máquina puede hacer.');
  await tocar('nav [data-ir="plano"]', 1500);
  await sinDedo();
  await centrar('.cifras'); await esperar(1500);
  await centrar('.placa'); await esperar(2200);
  await rotulo('Paso 3', 'Con los cortes numerados', 'Para pasarle el orden al taller, o imprimirlo.');
  await bajar(0);
  await tocar('[data-accion="ver-cortes"]', 600);
  await sinDedo();
  await centrar('.placa'); await esperar(2600);

  // Precio
  marca('precio');
  await rotulo('Paso 4', 'El presupuesto, listo', 'Placas, corte, tapacanto, lista de precios e IVA.');
  await tocar('nav [data-ir="precio"]', 2200);
  await sinDedo();
  await centrar('.tabla-precio tfoot'); await esperar(1800);
  await rotulo('Paso 4', 'Mandalo por WhatsApp', 'O guardalo en PDF. Queda con sus precios y su vencimiento.');
  await centrar('.btn-whatsapp');
  const bw = await app('.btn-whatsapp').boundingBox();
  await pg.evaluate(([x, y]) => window.dedo(x, y), [bw.x + bw.width / 2, bw.y + bw.height / 2]); await esperar(700);
  await pg.evaluate(() => window.toque()); await esperar(2400);
  await sinDedo();

  // Cajón
  marca('cajon');
  await rotulo('Paso 5', 'Cajones de embalaje', 'Poné las medidas interiores y sale todo el despiece.');
  await tocar('nav [data-ir="cajon"]', 1200);
  await tocar('[data-cajon="largo"]', 200);
  await app('[data-cajon="largo"]').fill(''); await app('[data-cajon="largo"]').pressSequentially('1080', { delay: 90 });
  await tocar('[data-cajon="ancho"]', 200);
  await app('[data-cajon="ancho"]').fill(''); await app('[data-cajon="ancho"]').pressSequentially('1170', { delay: 90 });
  await app('[data-cajon="ancho"]').press('Tab');
  await sinDedo(); await esperar(600);
  await rotulo('Paso 5', 'El asesor te avisa si ahorrás', 'Girando este cajón entra en 3 placas en vez de 4.');
  await bajar(0); await esperar(2400);
  await tocar('[data-accion="girar-cajon"]', 1500);
  await sinDedo();
  await centrar('.tabla-precio'); await esperar(1800);
  await tocar('[data-accion="cajon-a-pedido"]', 1500);
  await sinDedo();
  await rotulo('Paso 5', 'Listones y tirantes, al menor costo', 'Elige los largos comerciales más baratos y muestra la sobra.');
  await centrar('.fila-barra-plano'); await esperar(2800);

  // Taller
  marca('taller');
  await rotulo('Paso 6', 'En el taller, placa por placa', 'El operario toca cada pieza cuando la corta.');
  await tocar('nav [data-ir="taller"]', 1200);
  const piezas = frame.locator('.pieza-tocable rect');
  for (const k of [0, 1]) {
    const bx = await piezas.nth(k).boundingBox();
    await pg.evaluate(([x, y]) => window.dedo(x, y), [bx.x + bx.width / 2, bx.y + bx.height / 2]); await esperar(500);
    await pg.evaluate(() => window.toque()); await esperar(120);
    await piezas.nth(k).click({ position: { x: 8, y: 8 } }); await esperar(800);
  }
  await tocar('[data-accion="placa-siguiente"]', 1600);
  await sinDedo();
  await rotulo('Paso 6', 'Y los retazos, al stock', 'Con medida y ubicación, para venderlos o usarlos.');
  await centrar('.historial'); await esperar(2600);

  // Ajustes
  marca('ajustes');
  await rotulo('Paso 7', 'Sus precios, en Ajustes', 'Placas, listones, máquina, y aumento de todo con un porcentaje.');
  await tocar('nav [data-ir="ajustes"]', 1200);
  await sinDedo();
  await centrar('#aumento'); await esperar(1000);
  await tocar('[data-accion="aumento"]', 2000);
  await sinDedo();

  // Final
  marca('final');
  await pg.evaluate(() => window.tapa('final', true)); await esperar(5500);
  marca('fin');
  console.log(JSON.stringify(marcas), 'errores', errs);
  await ctx.close();
  await b.close();
})();
