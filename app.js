// App para celular de Casa Nube. Los datos viven en Google; aquí solo se guarda una copia y lo que falta por enviar.
const $ = i => document.getElementById(i), pesos = n => '$' + Math.round(n).toLocaleString('es-CO');
const h = (t, p, ...c) => { const e = document.createElement(t); for (const k in p || {}) k === 'on' ? e.onclick = p.on : k in e && k !== 'list' ? e[k] = p[k] : e.setAttribute(k, p[k]); e.append(...c.flat().filter(x => x != null && x !== false)); return e; };
const icono = n => { const N = 'http://www.w3.org/2000/svg', s = document.createElementNS(N, 'svg'), u = document.createElementNS(N, 'use'); s.setAttribute('class', 'ic'); s.setAttribute('aria-hidden', 'true'); u.setAttribute('href', '#i-' + n); s.append(u); return s; };
const norm = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim().replace(/\s+/g, ' ');
const num = s => Number(String(s).replace(/\D/g, '')) || 0;
const nid = () => Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const dia = n => { const d = new Date(); d.setDate(d.getDate() + n); return iso(d); };
const domingo = t => { const d = new Date(t ?? Date.now()); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - d.getDay()); return d; };
const fecha = s => { if (!s) return 'sin fecha'; const [a, m, d] = s.split('-'); return new Date(a, m - 1, d).toLocaleDateString('es-CO', { weekday: 'short', day: 'numeric', month: 'short' }); };
const hora = t => new Date(t).toLocaleString('es-CO', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

// ---------- Memoria del celular ----------
let db = null; const ram = { cola: new Map(), fotos: new Map(), kv: new Map() };
const abrir = () => new Promise(r => { try { const q = indexedDB.open('casa-nube', 1);
  q.onupgradeneeded = () => ['cola', 'fotos', 'kv'].forEach(s => q.result.createObjectStore(s));
  q.onsuccess = () => { db = q.result; r(); }; q.onerror = q.onblocked = () => r(); } catch (e) { r(); } });
const op = (s, modo, f) => new Promise((ok, no) => { const t = db.transaction(s, modo), q = f(t.objectStore(s)); t.oncomplete = () => ok(q.result); t.onerror = t.onabort = () => no(t.error); });
const poner = async (s, k, v) => db ? op(s, 'readwrite', o => o.put(v, k)) : void ram[s].set(k, v);
const leer = async (s, k) => db ? op(s, 'readonly', o => o.get(k)) : ram[s].get(k);
const todo = async s => db ? op(s, 'readonly', o => o.getAll()) : [...ram[s].values()];
const claves = async s => db ? op(s, 'readonly', o => o.getAllKeys()) : [...ram[s].keys()];
const quitar = async (s, k) => db ? op(s, 'readwrite', o => o.delete(k)) : void ram[s].delete(k);

// ---------- Conexión ----------
// La dirección de Google no va escrita aquí porque este código es público: llega en el link y el celular la guarda.
// Queda como ?c= para que el ícono instalado también la lleve, aunque el celular borre lo guardado.
const MARCO = window.top !== window.self; // abierta dentro del link de siempre, sin instalar
const VINO = /&i=1$/.test(location.search); // viene del botón Descargar
let API_URL = '', PIDE = VINO;
async function direccion() {
  const m = /^(?:#|\?c=)([\w-]{40,120})(?:&i=1)?$/.exec(location.hash || location.search);
  if (m) await poner('kv', 'conexion', m[1]);
  const id = m ? m[1] : await leer('kv', 'conexion');
  if (id) { API_URL = 'https://script.google.com/macros/s/' + id + '/exec'; history.replaceState(null, '', './?c=' + id); }
  return !!id;
}
class SinRed extends Error {}
const ultimo = {};
async function api(quien, accion, datos) {
  let r;
  try {
    const c = new AbortController(), t = setTimeout(() => c.abort(), 90000);
    // Sin encabezados propios: así Google acepta el envío desde otra página.
    const q = await fetch(API_URL, { method: 'POST', body: JSON.stringify({ llave: quien ? await leer('kv', 'llave-' + quien) : '', accion, datos }), signal: c.signal });
    r = await q.json(); clearTimeout(t);
  } catch (e) { throw new SinRed(/^(estado|perfiles|entrar|foto|pdf|piezasDe|avisos)$/.test(accion) ? 'No hay internet. Intenta cuando vuelva.' : 'La señal falló y no se pudo confirmar. Toca el botón otra vez: no queda repetido.'); }
  if (!r.ok) { const e = Error(r.error || 'No se pudo guardar.'); e.codigo = r.codigo; throw e; }
  // Una respuesta que se demoró no tapa a otra más nueva: si no, lo recién guardado desaparecería de la pantalla.
  if (r.estado && !(r.estado.ahora < ultimo[r.estado.perfil])) { ultimo[r.estado.perfil] = r.estado.ahora; await poner('kv', 'estado-' + r.estado.perfil, r.estado); if (r.estado.perfil === yo) E = r.estado; }
  return r;
}
// Para el panel: guarda en Google y vuelve a pintar con lo que quedó.
const mandar = async (accion, datos) => { const r = await api(yo, accion, datos); await pintar(); return r; };

let yo = null, E = null, red = navigator.onLine, enviando = false;
const esTaller = () => E && E.rol === 'taller';

// La cola guarda piezas y borrados. Cada pieza lleva un id propio: si se envía dos veces, el Excel la reconoce.
const cola = async () => (await todo('cola')).sort((a, b) => a.n - b.n);
async function encolar(accion, datos) { const n = Date.now() + Math.random(), k = String(n); await poner('cola', k, { k, n, quien: yo, accion, datos }); }
async function sincronizar() {
  if (enviando) return;
  enviando = true;
  try {
    for (const c of await cola()) {
      const d = { ...c.datos }; if (c.accion === 'pieza') d.foto = await leer('fotos', d.id);
      try { await api(c.quien, c.accion, d); red = true; await quitar('cola', c.k); await pintar(); }
      catch (e) {
        if (e instanceof SinRed) { red = false; break; }
        await poner('cola', c.k, { ...c, error: e.message });
        if (e.codigo === 'llave' && c.quien === yo) { pedirCodigo(yo); break; }
      }
    }
    // Refresca lo que hicieron los demás.
    if (yo && red !== false || yo && !(await cola()).length) try { await api(yo, 'estado'); red = true; } catch (e) { if (e instanceof SinRed) red = false; else if (e.codigo === 'llave') pedirCodigo(yo); }
  } finally { enviando = false; }
  await pintar(); limpiarFotos();
}
// Las fotos ya enviadas se borran del celular después de 10 días. Las que faltan por enviar nunca.
async function limpiarFotos() {
  const espera = new Set((await cola()).map(c => c.datos.id));
  for (const k of await claves('fotos')) { const t = parseInt(String(k).split('-')[0], 36); if (!espera.has(k) && !(t > Date.now() - 864e6)) await quitar('fotos', k); }
}
addEventListener('online', () => { red = true; sincronizar(); }); addEventListener('offline', () => { red = false; pintar(); });
document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && yo && sincronizar());
setInterval(async () => { if (document.visibilityState !== 'visible' || !yo || $('hoja').open) return; if ((await cola()).length || Date.now() - ultima > 60000) { ultima = Date.now(); sincronizar(); } }, 20000);
let ultima = Date.now();

// Fotos: primero la del celular; si no está, se pide a Google de a una.
let turno = Promise.resolve();
function verFoto(img, clave, datos) {
  leer('fotos', clave).then(f => { if (f) { img.src = f; return; }
    turno = turno.then(async () => { if (!img.isConnected) return; try { const r = await api(yo, 'foto', datos); img.src = r.foto; await poner('fotos', clave, r.foto); } catch (e) {} }); });
  return img;
}
const mini = (p, clase) => { if (!p.conFoto) { const s = h('span', { className: 'nofoto' }, icono('cama')); return s; }
  const i = h('img', { alt: 'Foto de ' + p.prod, className: clase || '', src: 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg"/%3E' }); i.onclick = () => abrirHoja(p.prod + ' ' + p.med, h('img', { src: i.src, alt: i.alt, style: 'width:100%;border-radius:14px' })); return verFoto(i, p.id.replace(/^([^-]+-[^-]+)-n\d+$/, '$1'), { id: p.id }); };
const referencia = o => { const i = h('img', { alt: 'Ejemplo de ' + o.prod, style: 'width:100%;border-radius:14px;min-height:120px' }); abrirHoja('Foto de referencia', i); verFoto(i, 'ref' + o.id, { pedido: o.id }); };

const ver = s => { for (const x of ['quien', 'casa', 'form', 'admin']) $('s-' + x).hidden = x !== s; scrollTo(0, 0); };
async function pintar() { if (!yo || !E) return; if (esTaller()) return pintarTaller(); if (!$('a-cuerpo').contains(document.activeElement) || !/INPUT|SELECT/.test(document.activeElement.tagName)) return pintarPanel(); }

// Una pieza está en la cuenta abierta hasta que Harvey marque que la pagó.
const abierta = p => p.ab ?? p.ts >= +domingo();
// ---------- Pantalla de los muchachos ----------
async function pintarTaller() {
  const c = (await cola()).filter(x => x.quien === yo), borradas = new Set(c.filter(x => x.accion === 'borrarPieza').map(x => x.datos.id));
  const porEnviar = c.filter(x => x.accion === 'pieza').flatMap(x => Array.from({ length: x.datos.cant || 1 }, (_, i) => ({ ...x.datos, id: x.datos.id + (i ? '-n' + (i + 1) : ''), conFoto: true, espera: true, error: x.error }))), ids = new Set(porEnviar.map(p => p.id));
  const mias = [...porEnviar, ...(E.piezas || []).filter(p => !ids.has(p.id))].filter(p => !borradas.has(p.id) && (p.espera || abierta(p))).sort((a, b) => b.ts - a.ts);
  const cta = E.cuenta || {}, suma = mias.reduce((a, p) => a + p.valor, 0) + (cta.ajuste || 0), pc = Math.min(100, Math.round(suma / E.meta * 100)), faltan = c.length;
  $('hola').textContent = 'Hola, ' + yo; $('gana').textContent = pesos(suma);
  $('cuenta').textContent = mias.length + (mias.length === 1 ? ' pieza' : ' piezas') + (cta.ultimo ? ' desde tu último pago, el ' + fecha(iso(new Date(cta.ultimo.ts))) : ' esta semana') + (cta.ajuste ? ' · Ajuste de ' + pesos(cta.ajuste) : '');
  $('barra').style.width = pc + '%'; $('meta').textContent = pc >= 100 ? '¡Meta cumplida!' : 'Vas en el ' + pc + '% de la meta';
  const n = $('net'), cuantas = faltan === 1 ? '1 cambio guardado en este celular' : faltan + ' cambios guardados en este celular', malo = c.find(x => x.error);
  n.hidden = !faltan && red && !!db; n.className = 'net wait';
  n.replaceChildren(icono('espera'), h('span', {}, !db ? 'Aquí no se puede guardar sin internet. No cierres la app hasta que se envíe.' : !red ? 'Sin internet. ' + (faltan ? cuantas + (faltan === 1 ? '. Se envía solo' : '. Se envían solos') + ' cuando vuelva.' : 'Puedes seguir registrando.') : malo ? 'Falta enviar ' + faltan + '. ' + malo.error : 'Enviando. ' + cuantas + '.'));
  $('lista').replaceChildren(...mias.map(p => {
    const b = h('button', { 'aria-label': 'Borrar ' + p.prod + ' ' + p.med }, 'Borrar');
    b.onclick = async () => { if (!b.dataset.s) { b.dataset.s = 1; b.textContent = '¿Seguro?'; setTimeout(() => { delete b.dataset.s; b.textContent = 'Borrar'; }, 3000); return; } await encolar('borrarPieza', { id: p.id }); await pintar(); sincronizar(); };
    return h('li', {}, mini(p), h('div', {}, h('b', {}, p.prod + ' ·\u00a0' + p.med), h('small', {}, pesos(p.valor) + (p.obs ? ' · ' + p.obs : '')), p.espera ? h('div', {}, h('small', { className: 'wait' }, 'Falta enviarla')) : medidasDe(p.prod).length > 1 && E.catalogo.some(c => norm(c.n) === norm(p.prod)) ? h('div', {}, h('button', { className: 'txt', style: 'padding-left:0', on: () => cambiarMedida(p) }, 'Cambiar medida')) : null), b);
  }));
  if (!mias.length) $('lista').append(h('li', { style: 'display:block' }, 'Aún no has registrado nada.'));
  const ts = (E.pedidos || []).map(o => ({ ...o, hecho: o.hecho + porEnviar.filter(p => p.pedido === o.id && !(E.piezas || []).some(x => x.id === p.id)).length })).filter(o => o.hecho < o.cant).sort(porEntrega);
  $('compras').replaceChildren(...bloqueCompras());
  pendientes = ts; $('porhacer').hidden = !ts.length;
  $('n-lista').textContent = piezas(mias.length);
  $('tareas').replaceChildren(...porCliente(ts).map(g => grupo('t', g[0].cliente, pill(g.length + (g.length === 1 ? ' trabajo' : ' trabajos'), 'esp'), g.map(o => h('li', { className: 'row' }, h('div', {}, h('b', {}, o.prod + (o.med ? ' ·\u00a0' + o.med : '')), h('br'), h('small', {}, o.hecho + ' de ' + o.cant + ' hechas · Entrega ' + fecha(o.entrega)),
    o.telas || o.detalles ? h('div', {}, h('small', {}, [o.telas && 'Tela: ' + o.telas, o.detalles].filter(Boolean).join(' · '))) : null, o.conFoto ? h('button', { className: 'txt', on: () => referencia(o) }, 'Ver foto de ejemplo') : null),
    h('button', { style: 'font-weight:600', on: () => { f = { ...VACIO }; ver('form'); tomarPedido(o); } }, 'Registrar'))))));
}
// Un grupo por cliente. Va primero el que tenga la entrega más cercana.
const porCliente = l => { const m = new Map(); l.forEach(o => { const k = norm(o.cliente || ''); m.has(k) ? m.get(k).push(o) : m.set(k, [o]); }); return [...m.values()]; };
const porEntrega = (a, b) => (a.entrega || '9') < (b.entrega || '9') ? -1 : 1;

const VACIO = { foto: '', prod: '', med: '', valor: '', obs: '', pedido: '', otra: false, cant: 1 }; let f = { ...VACIO };
const borrador = () => poner('kv', 'borrador-' + yo, { ...f }).catch(() => {});
const elegido = () => E.catalogo.find(c => norm(c.n) === norm(f.prod));
const precio = () => { const c = elegido(), i = c ? c.m.findIndex(m => norm(m) === norm(f.med)) : -1; return i < 0 ? 0 : c.v[i]; };
function medidas() { const c = elegido(), libre = !c && !!f.prod.trim();
  $('meds').replaceChildren(...(c ? c.m : []).map(m => h('button', { 'aria-pressed': String(f.med === m), on: () => { f.med = m; medidas(); borrador(); } }, m)));
  if (!c && !libre) $('meds').append(h('small', {}, 'Primero elige el producto.'));
  $('med').hidden = $('manual').hidden = !libre; cuantos(); }
// Los somieres se hacen de a varios: una sola foto y la cantidad. Lo demás va de a una pieza, cada una con su foto.
const esSomier = () => /somm?ier/.test(norm(f.prod)), cant = () => esSomier() ? Math.max(1, Math.min(30, f.cant || 1)) : 1;
function cuantos() { const v = precio() || num(f.valor), n = cant(); $('cuantos').hidden = !esSomier(); $('n-cant').textContent = n; $('menos').disabled = n < 2; $('mas').disabled = n > 29; $('t-cant').textContent = n > 1 && v ? n + ' × ' + pesos(v) + ' = ' + pesos(n * v) : 'Con una sola foto basta.'; $('guardar').textContent = n > 1 ? 'Guardar los ' + n + ' somieres' : 'Guardar pieza'; }
for (const [k, d] of [['menos', -1], ['mas', 1]]) $(k).onclick = () => { f.cant = cant() + d; cuantos(); borrador(); };
// Lo que Harvey le asignó: al tocarlo se llena solo y, al guardar, el pedido queda hecho.
let pendientes = [];
function deQuePedido() { $('depedido').hidden = !pendientes.length;
  $('delista').replaceChildren(...[...porCliente(pendientes).flat(), null].map(o => h('button', { type: 'button', 'aria-pressed': String(o ? o.id === f.pedido : !!f.otra && !f.pedido), on: () => { tomarPedido(o); } },
    o ? h('span', {}, o.cliente ? h('b', { className: 'cli' }, o.cliente) : null, h('b', {}, o.prod + (o.med ? ' ·\u00a0' + o.med : '')), h('small', {}, [o.cant > 1 ? o.hecho + ' de ' + o.cant + ' hechas' : '', o.telas && 'Tela: ' + o.telas, 'Entrega ' + fecha(o.entrega)].filter(Boolean).join(' · '))) : h('span', {}, 'Otra pieza que no está aquí')))); }
function tomarPedido(o) { if (o) { const c = E.catalogo.find(c => norm(c.n) === norm(o.prod)); f = { ...f, prod: c ? c.n : o.prod, med: c ? c.m.find(m => norm(m) === norm(o.med)) || '' : o.med, valor: '', pedido: o.id, otra: false }; } else f = { ...f, ...f.pedido ? { prod: '', med: '', valor: '' } : {}, pedido: '', otra: true }; llenar(); borrador(); }
function fotoVer() { $('fotov').replaceChildren(...f.foto ? [h('img', { src: f.foto, alt: 'Foto de la pieza' })] : [icono('cam'), 'Tomar la foto de la pieza']); }
function llenar() { $('prod').value = f.prod; $('med').value = f.med; $('valor').value = f.valor; $('obs').value = f.obs; $('foto').value = ''; $('err').textContent = ''; $('ops').hidden = true; if (f.pedido && !pendientes.some(o => o.id === f.pedido)) f.pedido = ''; fotoVer(); medidas(); deQuePedido(); }
function opciones() { const q = norm($('prod').value), l = E.catalogo.filter(c => norm(c.n).includes(q));
  $('ops').replaceChildren(...l.map(c => h('button', { on: () => { f.prod = c.n; f.med = ''; f.pedido = ''; llenar(); borrador(); } }, c.n))); $('ops').hidden = !l.length || !!elegido(); }
$('prod').onfocus = opciones; $('prod').oninput = () => { f.prod = $('prod').value; f.med = ''; f.pedido = ''; $('med').value = ''; opciones(); medidas(); deQuePedido(); borrador(); };
for (const k of ['med', 'valor', 'obs']) $(k).oninput = () => { f[k] = $(k).value; cuantos(); borrador(); };
const comprimir = a => new Promise((ok, no) => { const u = URL.createObjectURL(a), i = new Image();
  i.onload = () => { const k = Math.min(1, 1280 / Math.max(i.width, i.height)), c = h('canvas'); c.width = Math.round(i.width * k); c.height = Math.round(i.height * k); c.getContext('2d').drawImage(i, 0, 0, c.width, c.height); URL.revokeObjectURL(u); ok(c.toDataURL('image/jpeg', .72)); }; i.onerror = () => { URL.revokeObjectURL(u); no(); }; i.src = u; });
$('foto').onchange = async () => { const a = $('foto').files[0]; if (!a) return; try { f.foto = await comprimir(a); $('err').textContent = ''; fotoVer(); borrador(); } catch (e) { $('err').textContent = 'No se pudo leer esa foto. Intenta con otra.'; } };
$('guardar').onclick = async () => {
  const valor = precio() || num(f.valor), c = elegido();
  const e = !f.foto ? 'Falta la foto.' : pendientes.length && !f.pedido && !f.otra ? 'Toca arriba cuál de tus pedidos es, u "Otra pieza".' : !f.prod.trim() ? 'Falta el producto.' : !f.med.trim() ? 'Falta la medida.' : c && !precio() ? 'Elige una medida de la lista.' : !valor ? 'Falta el valor.' : '';
  $('err').textContent = e; if (e) return; $('guardar').disabled = true;
  try { const id = nid(); await poner('fotos', id, f.foto); await encolar('pieza', { id, prod: f.prod.trim(), med: f.med.trim(), pedido: f.pedido, cant: cant(), valor, obs: f.obs.trim(), ts: Date.now() });
    f = { ...VACIO }; await borrador(); ver('casa'); await pintar(); sincronizar();
  } catch (x) { $('err').textContent = 'No se pudo guardar en el celular. Revisa si tiene espacio e intenta de nuevo.'; }
  $('guardar').disabled = false; };
$('nueva').onclick = () => { ver('form'); llenar(); }; $('volver').onclick = () => { ver('casa'); pintar(); };
$('cambiar').onclick = $('a-cambiar').onclick = () => { cerrarTodo(); $('semana').open = false; yo = null; E = null; elegir(false); };

// ---------- Perfiles ----------
const OTROS = { Harvey: ['casa', 'Harvey'], Pedidos: ['lista', 'Pedidos'], Facturas: ['fac', 'Facturas'], Cobros: ['cobro', 'Cuentas por cobrar'] };
const TALLER = ['Willy', 'Jonathan', 'Juan'];
const perfiles = async () => await leer('kv', 'perfiles') || [];
async function elegir(agregando) {
  const mios = await perfiles(), nuevos = agregando || !mios.length, lista = nuevos ? [...TALLER, ...Object.keys(OTROS)].filter(n => !mios.includes(n)) : mios;
  $('pregunta').textContent = nuevos ? (mios.length ? '¿Quién más va a entrar?' : '¿Quién va a usar este celular?') : '¿Quién eres?';
  $('nota').textContent = nuevos ? 'Escribes tu código una sola vez. Este celular lo recuerda.' : 'Toca tu nombre para entrar.';
  $('agregar').hidden = !mios.length; $('agregar').textContent = nuevos ? 'Volver' : 'Entrar con otro nombre'; $('agregar').onclick = () => elegir(!nuevos);
  $('personas').replaceChildren(...lista.map(n => h('div', { className: 'fila' }, h('button', { on: () => nuevos ? pedirCodigo(n) : entrar(n) }, h('span', { className: 'av' }, OTROS[n] ? icono(OTROS[n][0]) : n[0]), h('span', {}, OTROS[n] ? OTROS[n][1] : n)),
    nuevos ? null : h('button', { className: 'quitar', 'aria-label': 'Quitar ' + n + ' de este celular', on: () => quitarPerfil(n) }, 'Quitar'))));
  ver('quien');
}
async function quitarPerfil(n) {
  if ((await cola()).some(c => c.quien === n)) return abrirHoja('Todavía no', h('p', {}, n + ' tiene piezas que no se han enviado. Conéctate a internet y espera a que se envíen antes de quitar el perfil.'));
  const s = await suscripcion();
  api(n, 'salir', { destino: s?.endpoint || '' }).catch(() => {}).finally(async () => { await quitar('kv', 'llave-' + n); await quitar('kv', 'estado-' + n); await quitar('kv', 'aviso-' + n); });
  await poner('kv', 'perfiles', (await perfiles()).filter(x => x !== n)); elegir(false);
}
async function pedirCodigo(n, crear = false) {
  if (!crear && $('hoja').open && $('hoja').dataset.codigo) return;
  const g = { a: '', b: '' }, er = error(), adm = n === 'Harvey';
  // El cuadro sale de una vez; mientras se escribe, Google va despertando y dice si la clave de Harvey ya existe.
  if (!crear) api('', 'perfiles').then(r => { if (adm && !r.adminListo && $('hoja').open && $('hoja').dataset.codigo) pedirCodigo(n, true); }).catch(() => {});
  const entra = async () => { er.textContent = !g.a.trim() ? 'Escribe el código.' : crear && g.a.trim().length < 4 ? 'Usa 4 números o más.' : crear && g.a !== g.b ? 'Las dos claves no son iguales.' : ''; if (er.textContent) return;
    const r = await api('', 'entrar', { perfil: n, codigo: g.a.trim() });
    await poner('kv', 'llave-' + n, r.llave); const m = await perfiles(); if (!m.includes(n)) await poner('kv', 'perfiles', [...m, n]);
    $('hoja').close(); entrar(n); };
  const b = boton(crear ? 'Crear clave y entrar' : 'Entrar', er, entra), cl = (t, k) => campo(t, g, k, { a: { type: adm ? 'password' : 'text', inputMode: adm ? 'text' : 'numeric', autocomplete: 'off', onkeydown: e => { if (e.key === 'Enter') b.click(); } } });
  abrirHoja(crear ? 'Crea la clave de Harvey' : OTROS[n] ? OTROS[n][1] : n, h('p', {}, crear ? 'Inventa una clave de 4 números o más y escríbela dos veces. Con ella Harvey entra desde cualquier celular.' : adm ? 'Escribe la clave de Harvey. Este celular la recuerda.' : 'Escribe tu código de siempre. Este celular lo recuerda.'), cl(adm ? 'Clave' : 'Código', 'a'), crear ? cl('Repite la clave', 'b') : null, er, b);
  $('hoja').dataset.codigo = 1;  $('hoja').querySelector('input').focus();
}
async function entrar(n) {
  yo = n; E = await leer('kv', 'estado-' + n);
  const nuevo = !E; if (!E) { try { await api(n, 'estado'); E = await leer('kv', 'estado-' + n); } catch (e) { yo = null; return e.codigo === 'llave' ? pedirCodigo(n) : abrirHoja('Sin conexión', h('p', {}, e.message)); } }
  f = await leer('kv', 'borrador-' + n) || { ...VACIO }; tab = TABS.filter(t => t[3].includes(E.rol))[0]?.[0]; busca = '';
  ver(esTaller() ? 'casa' : 'admin'); await pintar(); tutorial(); if (!nuevo || (await cola()).length) sincronizar(); avisar();
}

// ---------- Tutorial. Para anunciar algo nuevo, agrega un paso con un id que no exista. ----------
// Cada paso señala el botón de verdad: s lo busca, y t dice en qué sección está. Si ahora no sale en la pantalla, el paso se deja para cuando salga.
const elBoton = t => [...document.querySelectorAll('button')].find(b => b.offsetParent && !b.closest('details:not([open])') && b.textContent.trim().startsWith(t)), uno = q => { const e = document.querySelector(q); return e?.offsetParent ? e : null; };
const PASOS = [
  { id: 'registrar', r: ['taller'], ic: 'cam', s: () => $('nueva'), t: 'Cuando termines una pieza, toca aquí', x: 'Le tomas la foto y dices qué hiciste.' },
  { id: 'form-foto', r: ['taller'], ic: 'cam', t: 'Primero la foto', x: 'Toca aquí y se abre la cámara.', v: 'form', s: () => uno('.foto') },
  { id: 'form-prod', r: ['taller'], ic: 'cama', t: 'Después di qué hiciste', x: 'Toca aquí y escoge de la lista. Abajo tocas la medida.', v: 'form', s: () => $('prod') },
  { id: 'form-listo', r: ['taller'], ic: 'ok', t: 'Y al final toca aquí', x: 'Listo. Ya queda anotada para tu pago.', v: 'form', s: () => $('guardar') },
  { id: 'por-hacer', r: ['taller'], ic: 'lista', s: () => uno('#tareas summary'), t: 'Esto es lo que te toca hacer', x: 'Toca el nombre del cliente y se abre. Cuando termines el trabajo, toca "Registrar".' },
  { id: 'varios-somieres', r: ['taller'], ic: 'cama', s: () => $('nueva'), t: '¿Hiciste varios somieres?', x: 'Toca aquí y escoge el somier. Con el botón + dices cuántos hiciste. Una sola foto sirve para todos.' },
  { id: 'falta', r: ['taller'], ic: 'compra', s: () => elBoton('Avisar que falta'), t: '¿Falta madera, tela u otra cosa?', x: 'Toca aquí, escoge qué falta y a Harvey le llega.' },
  { id: 'sin-internet', r: ['taller'], ic: 'espera', t: '¿No hay internet? Sigue igual', x: 'Todo queda guardado en tu celular. Cuando vuelva el internet, abre la app y se manda solo.' },
  { id: 'hablar', r: ['admin'], tab: 'resumen', ic: 'mic', s: () => elBoton('Hablar'), t: 'Toca aquí y di lo que necesitas', x: 'Por ejemplo: "Dos combos 3D de 1.40 para Carlos, que los haga Juan". Se llena solo.' },
  { id: 'preguntar', r: ['admin'], tab: 'resumen', ic: 'mic', s: () => elBoton('Hablar'), t: 'Aquí también puedes preguntar', x: 'Por ejemplo: "¿Cuánto gasté hoy?", "¿Quién me debe?" o "¿Dónde hago una factura?".' },
  { id: 'resumen-dia', r: ['admin'], tab: 'resumen', ic: 'casa', s: () => uno('#c-dia'), t: 'Así va tu día', x: 'Lo que gastaste, lo que te pagaron y lo que hicieron los muchachos.' },
  { id: 'hora', r: ['admin'], tab: 'resumen', ic: 'camp', s: () => uno('#a-avisos') || uno('#l-avisos'), t: 'Todos los días te llega el resumen', x: 'Te suena el celular a las 7 de la noche. Toca la campana si quieres otra hora.' },
  { id: 'adm-panel', r: ['admin'], tab: 'resumen', ic: 'casa', s: () => uno('#c-deudas'), t: 'Así van tus cuentas', x: 'Quién te debe y cuánto les debes a los muchachos.' },
  { id: 'hoy-hacer', r: ['admin'], tab: 'resumen', ic: 'lista', s: () => uno('#c-hacer .cab2'), t: 'Esto es lo que tienes por hacer', x: 'Lo más urgente sale de primero. Toca el botón de al lado para resolverlo.' },
  { id: 'nuevo', r: ['admin'], tab: 'resumen', ic: 'mas', s: () => elBoton('Nuevo'), t: '¿Vas a anotar algo? Toca aquí', x: 'Sale una lista: pedido, factura, pago, gasto y más. Tocas lo que necesitas.' },
  { id: 'calendario', r: ['admin'], tab: 'resumen', ic: 'cal', s: () => uno('#c-semana'), t: 'Aquí están las entregas', x: 'Toca un día para ver qué se entrega. Con "Ver calendario" ves todo el mes.' },
  { id: 'compras', r: ['admin'], tab: 'resumen', ic: 'compra', s: () => elBoton('Agregar algo por comprar'), t: '¿Hay que comprar algo? Toca aquí', x: 'Abajo también sale lo que piden los muchachos. Cuando lo compres, toca "Ya lo compré".' },
  { id: 'adm-pedido', r: ['admin', 'pedidos'], tab: 'produccion', ic: 'lista', s: () => elBoton('Subir pedido'), t: 'Aquí mandas un trabajo', x: 'Escribes qué hay que hacer y escoges quién lo hace. Le sale en su celular.' },
  { id: 'abrir-cliente', r: ['admin', 'pedidos'], tab: 'produccion', ic: 'lista', s: () => uno('.porcli summary'), t: 'Toca un cliente para ver lo suyo', x: 'Todos salen cerrados. Lo tocas y se abre. Lo tocas otra vez y se cierra.' },
  { id: 'adm-venta', r: ['admin', 'facturas'], tab: 'ventas', ic: 'fac', s: () => elBoton('Nueva cotización'), t: 'Aquí haces una factura', x: 'Escoges el cliente y pones el precio. Lo demás sale solo. Después la mandas por WhatsApp.' },
  { id: 'pago-cliente', r: ['admin', 'cobros'], tab: 'ventas', ic: 'cobro', s: () => elBoton('Registrar pago de un cliente'), t: '¿Un cliente te pagó? Toca aquí', x: 'Escoges el cliente y escribes cuánto te dio. Si pagó una sola factura, también la puedes escoger.' },
  { id: 'pagadas', r: ['admin', 'facturas', 'cobros'], tab: 'ventas', ic: 'fac', s: () => elBoton('Ver las pagadas'), t: 'Las facturas pagadas se guardan aquí', x: 'Ya no salen en la lista. Toca aquí cuando quieras verlas.' },
  { id: 'clientes', r: ['admin', 'facturas', 'pedidos', 'cobros'], ic: 'perfil', s: () => elBoton('Clientes'), t: 'Aquí están tus clientes', x: 'Los escribes una sola vez. Después salen solos en las facturas y los pedidos.' },
  { id: 'pagos', r: ['admin'], tab: 'pagos', ic: 'cobro', s: () => uno('#a-cuerpo .grupo'), t: 'Aquí ves cuánto pagarle a cada uno', x: 'Toca el nombre para ver más. Abajo anotas tus gastos.' },
  { id: 'cuenta-abierta', r: ['admin'], tab: 'pagos', ic: 'cobro', s: () => uno('#a-cuerpo .grupo'), t: '¿Ya le pagaste a uno?', x: 'Toca su nombre y luego "Marcar como pagado". Su cuenta vuelve a empezar desde cero.' },
  { id: 'anteriores', r: ['admin'], tab: 'pagos', ic: 'lista', s: () => elBoton('Ver semanas'), t: '¿Quieres ver algo de antes?', x: 'Toca aquí. Escoges la semana o el mes, y lo comparas con otro.' },
  { id: 'perfiles', r: ['taller', 'admin', 'pedidos', 'facturas', 'cobros'], tab: 'resumen', ic: 'perfil', s: () => esTaller() ? $('cambiar') : uno('#a-cambiar') || uno('#l-cambiar'), t: '¿Va a entrar otra persona?', x: 'Toca aquí para cambiar. Tu código no se borra.' }];
let pasos = [], paso = 0, tabAntes = '', vistos = [];
// Pone la pantalla del paso y devuelve lo que hay que señalar.
function irPaso(p) { if (esTaller()) { const s = p.v || 'casa'; if ($('s-' + s).hidden) { ver(s); if (s === 'form') llenar(); } } else if (p.tab && p.tab !== tab && TABS.some(t => t[0] === p.tab && t[3].includes(E.rol))) irA(p.tab); return p.s?.(); }
function senalar() { const e = pasos[paso]?.s?.(), fo = $('t-foco'), c = $('t-caja'); $('tuto').classList.toggle('con', !!e); fo.hidden = !e; c.style.top = ''; if (!e) return;
  const alto = innerHeight, m = c.offsetHeight + 40; let q = e.getBoundingClientRect(); const fijo = e.closest('header,#lado') && q.top >= 0; if (!fijo) { scrollBy({ top: q.top - Math.max(16, (alto - m - Math.min(q.height, alto - m)) / 2), behavior: 'instant' }); q = e.getBoundingClientRect(); }
  const abajo = q.bottom + 24 > alto - c.offsetHeight, y1 = Math.max(6, q.top - 7), y2 = Math.min(alto - 6, q.bottom + 7), fin = abajo ? y2 : Math.min(y2, alto - c.offsetHeight - 30);
  if (abajo && q.top > m) c.style.top = '0'; fo.className = c.style.top ? 'sube' : ''; Object.assign(fo.style, { left: Math.max(5, q.left - 7) + 'px', width: Math.min(innerWidth - 10, q.width + 14) + 'px', top: y1 + 'px', height: (c.style.top ? y2 : fin) - y1 + 'px' }); }
function pintarPaso() { while (paso < pasos.length) { const p = pasos[paso]; if (!irPaso(p) && p.s) { pasos.splice(paso, 1); continue; } break; }
  const p = pasos[paso]; if (!p) return false; vistos.push(p.id); $('t-ic').replaceChildren(icono(p.ic)); $('t-tit').textContent = p.t; $('t-txt').textContent = p.x;
  $('t-pasos').replaceChildren(...pasos.map((_, i) => h('i', { className: i <= paso ? 'on' : '' }))); $('t-pasos').hidden = pasos.length < 2; $('t-sig').textContent = paso < pasos.length - 1 ? 'Siguiente' : 'Listo'; if ($('tuto').open) senalar(); return true; }
async function tutorial(todos) { const v = await leer('kv', 'tutorial2-' + yo) || []; if (!yo || !E || $('tuto').open || $('hoja').open || $('instala').open || !$('s-form').hidden) return; pasos = PASOS.filter(p => p.r.includes(E.rol) && (todos || !v.includes(p.id))); paso = 0; vistos = []; tabAntes = tab; $('t-omitir').hidden = false;
  if (pasos.length && pintarPaso()) { $('tuto').showModal(); senalar(); $('t-sig').focus(); } else cerrarTuto(); }
function cerrarTuto() { if (!yo || !E) return; if (esTaller()) { if (!$('s-form').hidden) { ver('casa'); pintar(); } } else if (tabAntes && tab !== tabAntes) irA(tabAntes); }
$('t-sig').onclick = () => { if (++paso >= pasos.length || !pintarPaso()) $('tuto').close(); }; $('t-omitir').onclick = () => { vistos = pasos.map(p => p.id).concat(vistos); $('tuto').close(); }; addEventListener('resize', () => { if ($('tuto').open) senalar(); });
$('tuto').onclose = async () => { const q = yo; cerrarTuto(); scrollTo(0, 0); if (q) await poner('kv', 'tutorial2-' + q, [...new Set([...await leer('kv', 'tutorial2-' + q) || [], ...vistos])]); avisar(); }; $('vertuto').onclick = () => tutorial(true);

// ---------- Panel de Harvey y accesos separados ----------
let tab = 'resumen', busca = '';
const TABS = [['resumen', 'casa', 'Hoy', ['admin']], ['produccion', 'lista', 'Producción', ['admin', 'pedidos']], ['ventas', 'fac', 'Ventas', ['admin', 'facturas', 'cobros']], ['pagos', 'cobro', 'Pagos y gastos', ['admin']], ['calendario', 'cal', 'Calendario', ['admin'], 1], ['compras', 'compra', 'Por comprar', ['admin'], 1], ['buscar', 'lupa', 'Lo que buscas', ['admin'], 1]];
const LISTOS = ['En stock (terminado)', 'Entregado'], ESTADOS = ['No empezado', 'En Proceso', 'Urgente', ...LISTOS];
const COLORES = { 'No empezado': '#6B7280', 'En Proceso': '#16A34A', Urgente: '#EA580C', [LISTOS[0]]: '#7C3AED', Entregado: '#2563EB' };
const nomEstado = e => e === LISTOS[0] ? 'Terminado' : e, colorDe = e => (E.colores || COLORES)[e] || '#0EA5E9';
const estados = () => (E.estados || ESTADOS).map(e => [e, nomEstado(e)]);
const punto = c => h('i', { className: 'punto', style: 'background:' + c, 'aria-hidden': 'true' });
let quien = '', enEstado = '', ayer = false;
const pill = (t, c) => h('span', { className: 'pill ' + c }, t);
const pillEstado = e => h('span', { className: 'pill est', style: '--c:' + colorDe(e) }, nomEstado(e));
const irA = (t, s = '') => { cerrarTodo(); verPagadas = s === 'facturas'; pagadasDe.clear(); tab = t; sub = s; mesVer = 0; busca = quien = enEstado = ''; pintarPanel(); scrollTo(0, 0); };
const saldo = d => d.tipo === 'fac' ? Math.max(0, d.valor - d.abono) : 0;
const listo = o => LISTOS.includes(o.estado) || o.hecho >= o.cant;
const puede = (...r) => r.includes(E.rol);
const semanaDe = n => { const d = domingo(); d.setDate(d.getDate() - 7 * n); return iso(d); };
const cuentas = () => E.taller.map(n => { const p = (E.piezas || []).filter(x => x.quien === n && abierta(x)), gana = p.reduce((a, x) => a + x.valor, 0), c = (E.cuentas || []).find(x => x.n === n) || { valor: gana, ajuste: 0 }; return { n, piezas: p, gana, ajuste: c.ajuste, valor: c.valor, debe: Math.max(0, c.valor), ultimo: c.ultimo }; });

const estadoDe = o => listo(o) ? (o.estado === 'Entregado' ? o.estado : LISTOS[0]) : o.hecho && o.estado === 'No empezado' ? 'En Proceso' : o.estado;
// Un cliente que se abre y se cierra tocándolo. Siempre sale cerrado al entrar a una sección, y se queda abierto mientras se trabaja en él.
const plegado = {}, cerrarTodo = () => Object.keys(plegado).forEach(k => delete plegado[k]);
const grupo = (t, n, marca, filas, abierto, fijo) => { const k = t + norm(n || ''), d = h('details', { className: 'card grupo', open: fijo || (plegado[k] ?? abierto) }, h('summary', {}, h('span', { className: 'cli' }, n || 'Sin cliente'), marca), h('ul', { className: 'li2' }, filas)); d.querySelector('summary').onclick = () => { if (!fijo) plegado[k] = !d.open; }; return d; };
// Asignar con un toque: al muchacho solo le sale por hacer lo que tenga su nombre.
const asignar = (o, n) => mandar('pedido', { ...o, resp: n });
const cambiarQuien = o => abrirHoja('¿Quién lo hace?', h('p', {}, o.cant + ' × ' + o.prod + ' ' + o.med + ' de ' + o.cliente), h('div', { className: 'chips' }, ...[...E.taller, ''].map(n => { const b = accion(n || 'Nadie todavía', async () => { await asignar(o, n); $('hoja').close(); }); b.setAttribute('aria-pressed', String(o.resp === n)); return b; })));
const filaPedido = (o, solo) => { const l = listo(o), tarde = !l && o.entrega && o.entrega < dia(0);
  return h('li', {}, h('div', { className: 'row' }, solo === true ? h('b', {}, o.cant + ' × ' + o.prod + (o.med ? ' ·\u00a0' + o.med : '')) : h('b', { className: 'cli' }, o.cliente || 'Sin cliente'), h('span', { className: 'pills' }, tarde ? pill('Atrasado', 'mal') : null, pillEstado(estadoDe(o)))),
    solo === true ? null : h('div', { className: 'que' }, o.cant + ' × ' + o.prod + (o.med ? ' ·\u00a0' + o.med : '')), h('small', {}, l ? o.resp || 'Sin asignar' : (o.resp ? 'Lo hace ' + o.resp + ' · ' : '') + 'Entrega ' + fecha(o.entrega)), o.telas || o.detalles ? h('div', {}, h('small', {}, [o.telas, o.detalles].filter(Boolean).join(' · '))) : null,
    h('div', { className: 'avance' }, h('i', { style: 'width:' + Math.min(100, (l ? 1 : o.hecho / o.cant) * 100) + '%' })), h('div', { className: 'row' }, h('small', {}, o.hecho + ' de ' + o.cant + ' registradas'), h('button', { className: 'txt', on: () => cambiarEstado(o) }, 'Estado')),
    l || o.resp ? null : h('div', { className: 'asigna' }, h('b', {}, '¿Quién lo hace?'), h('div', { className: 'acc' }, ...E.taller.map(n => accion(n, () => asignar(o, n))))),
    h('div', { className: 'acc' }, h('button', { on: () => formPedido(o) }, 'Editar pedido'), l || !o.resp ? null : h('button', { on: () => cambiarQuien(o) }, 'Cambiar quién lo hace'), puede('admin') ? h('button', { on: () => formDoc({ tipo: 'fac', cliente: o.cliente, producir: false, dePedido: true, items: [{ prod: o.prod, med: o.med, c: String(o.cant), v: '', t: '' }] }) }, 'Facturar') : null)); };
function cambiarEstado(o) { const f = { estado: o.estado }, er = error();
  abrirHoja('Estado del pedido', h('p', {}, o.cant + ' × ' + o.prod + ' ' + o.med + ' de ' + o.cliente), eligeEstado('', f), er, boton('Guardar estado', er, async () => { await mandar('pedido', { ...o, estado: f.estado }); $('hoja').close(); })); }
const nombreDoc = d => (d.tipo === 'cot' ? 'Cotización' : d.manual ? 'Cuenta' : 'Factura') + (d.num ? ' ' + d.num : '');
const filaDoc = (d, solo) => h('li', {}, h('div', { className: 'row' }, h('b', {}, solo === true ? nombreDoc(d) : d.cliente), d.tipo === 'cot' ? pill('Cotización', 'esp') : saldo(d) ? pill('Debe ' + pesos(saldo(d)), 'mal') : pill('Pagada', 'bien')),
  h('small', {}, (solo === true ? '' : nombreDoc(d) + ' · ') + pesos(d.valor) + (d.abono ? ' · Abonó ' + pesos(d.abono) : '') + (d.fecha ? ' · ' + fecha(d.fecha) : '')),
  h('div', { className: 'acc' }, h('button', { on: () => verDoc(d) }, d.pdf ? 'Ver y descargar' : 'Ver'), d.tipo === 'cot' && puede('admin', 'facturas') ? h('button', { on: () => convertir(d) }, 'Convertir en factura') : saldo(d) && puede('admin', 'cobros') && debeDe(d.cliente).length > 1 ? h('button', { on: () => pagoDe(d.cliente, d) }, 'Pagó solo esta') : null));
// Lo que ya se sabe del cliente, arriba de sus facturas. En los pedidos solo va el nombre. Con "Vender" o "Nuevo pedido" sus datos ya van puestos.
const ficha = (n, enPedidos) => { const c = n && elCliente(n), ve = puede('admin', 'facturas'); quita = () => h('button', { on: () => borrarCliente(c, true) }, 'Borrar cliente'); if (!c) return [];
  if (puede('cobros')) return [h('li', { className: 'ficha' }, h('div', { className: 'acc', style: 'margin:0' }, quita()))];
  if (enPedidos) return [h('li', { className: 'ficha' }, h('div', { className: 'acc', style: 'margin:0' }, h('button', { on: () => formPedido(null, c.n) }, 'Nuevo pedido'), quita()))];
  const datos = [c.tel && 'Tel. ' + c.tel, c.nit && 'NIT ' + c.nit, c.ciudad, c.dir].filter(Boolean).join(' · ');
  return [h('li', { className: 'ficha' }, ve ? h('small', {}, datos || 'Todavía no tiene teléfono ni dirección guardados.') : null, h('div', { className: 'acc' }, h('button', { on: () => formDoc({ cliente: c.n }) }, 'Vender'), ve ? h('button', { on: () => formCliente(c) }, 'Sus datos') : null, quita()))]; };
const debenDe = l => l.reduce((a, d) => a + saldo(d), 0);
// Lo ya pagado no sale hasta que se pida, con el botón de abajo o dentro de cada cliente. Al buscar sí sale todo.
let verPagadas = false; const pagadasDe = new Set(), pagada = x => x.tipo === 'fac' && !saldo(x);
const grupoDocs = (l, abre, todo) => { const d = debenDe(l), k = norm(l[0].cliente), n = l.filter(pagada).length, v = todo || verPagadas || pagadasDe.has(k) ? l : l.filter(x => !pagada(x)); return grupo('d', l[0].cliente, d ? pill('Debe ' + pesos(d), 'mal') : l[0].tipo === 'cot' ? pill('Cotización', 'esp') : pill('Al día', 'bien'), [d && puede('admin', 'cobros') ? h('li', {}, h('button', { className: 'main', on: () => pagoDe(l[0].cliente) }, 'Registrar pago')) : null, ...ficha(l[0].cliente), ...v.map(x => filaDoc(x, true)), n && !todo && !verPagadas ? h('li', {}, h('button', { className: 'txt', style: 'padding-left:0', on: () => { pagadasDe.has(k) ? pagadasDe.delete(k) : pagadasDe.add(k); pintarPanel(); } }, pagadasDe.has(k) ? 'Ocultar las pagadas' : n === 1 ? 'Ver 1 pagada' : 'Ver ' + n + ' pagadas')) : null], abre); };
const piezas = n => n + (n === 1 ? ' pieza' : ' piezas');
const lista = (l, fila, vacio) => h('ul', { className: 'card li2' }, l.length ? l.map(fila) : h('li', {}, vacio));

// ---------- Hoy: lo que Harvey tiene que hacer, las entregas y las cuentas ----------
const LARGO = (s, m = true) => { const [a, x, d] = s.split('-'), t = new Date(a, x - 1, d).toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', ...m ? { month: 'long' } : {} }).replace(',', ''); return t[0].toUpperCase() + t.slice(1); };
const cuando = s => s === dia(0) ? 'hoy' : s === dia(1) ? 'mañana' : 'el ' + LARGO(s).toLowerCase(), queEs = o => o.cant + ' × ' + o.prod + (o.med ? ' ' + o.med : '');
const verPedidos = (t, l, d) => abrirHoja(t, h('ul', { className: 'li2', style: 'padding:0' }, l.length ? l.map(o => filaPedido(o)) : h('li', {}, 'No hay nada para entregar.')), d ? h('button', { className: 'main', on: () => formPedido(null, '', { entrega: d }) }, 'Nuevo pedido para este día') : null);
const verDia = d => verPedidos(LARGO(d), (E.pedidos || []).filter(o => o.entrega === d), d);
const tarjeta = (id, t, extra, ...c) => h('section', { id, className: 'card tarj' }, h('div', { className: 'cab2' }, h('h2', {}, t), extra), ...c), enlace = (t, on) => h('button', { className: 'txt', on }, t);
const NUEVO = () => [['lista', 'Pedido', formPedido], ['fac', 'Cotización o factura', formDoc], ['cobro', 'Pago de un cliente', quienPago], ['gasto', 'Gasto', formGasto], ['compra', 'Algo por comprar', formFalta], ['espera', 'Una deuda', formCuenta], ['perfil', 'Cliente', formCliente]];
const formNuevo = () => abrirHoja('¿Qué quieres anotar?', h('div', { className: 'nuevos' }, NUEVO().map(([i, t, f]) => h('button', { on: () => f() }, icono(i), t))));
const formAvisos = () => abrirHoja('Avisos', lineaHora());
function porHacer(pend, tarde) {
  const fila = (cl, i, t, x, b, on) => h('li', {}, h('span', { className: 'pt ' + cl }, icono(i)), h('div', {}, h('b', {}, t), h('small', {}, x)), h('button', { on }, b)), r = []; let n = 0;
  // De cada cosa salen las primeras; el resto se junta en una sola línea para que la lista no se haga larga.
  const junta = (l, max, f, resto) => { n += l.length; const k = l.length > max ? max - 1 : l.length; r.push(...l.slice(0, k).map(f)); if (l.length > k) r.push(resto(l.slice(k), l)); };
  const deQuien = o => [o.cliente || 'Sin cliente', queEs(o)].join(' · ');
  junta(tarde, 3, o => fila('mal', 'espera', 'Pedido atrasado', deQuien(o) + ' · era para ' + fecha(o.entrega), 'Ver', () => verPedidos('Pedido atrasado', [o])), l => fila('mal', 'espera', l.length + ' pedidos más atrasados', 'Toca para verlos todos', 'Ver', () => irA('produccion', 'atrasados')));
  const ya = pend.filter(o => o.entrega ? o.entrega >= dia(0) && (o.entrega <= dia(2) || o.estado === 'Urgente') : o.estado === 'Urgente');
  junta(ya, 3, o => fila('esp', 'espera', o.entrega ? 'Se entrega ' + cuando(o.entrega) : 'Pedido urgente', deQuien(o) + (o.resp ? ' · lo hace ' + o.resp : ''), 'Ver', () => verPedidos(o.entrega ? 'Se entrega ' + cuando(o.entrega) : 'Pedido urgente', [o])), (l, t) => fila('esp', 'espera', l.length + ' entregas más', 'Son para estos días', 'Ver', () => verPedidos('Para entregar pronto', t)));
  junta(E.compras || [], 3, c => fila('esp', 'compra', (c.queda === 'Se acabó' ? 'Se acabó: ' : c.queda ? 'Queda poco: ' : 'Hay que comprar: ') + c.que.toLowerCase(), [c.quien === yo ? 'Lo agregaste tú' : 'Lo avisó ' + c.quien, c.nota].filter(Boolean).join(' · '), 'Ya lo compré', () => formComprado(c)), l => fila('esp', 'compra', l.length + ' cosas más por comprar', 'Toca para ver la lista', 'Ver', () => irA('compras')));
  const pg = cuentas().filter(x => x.debe); if (pg.length) { n++; r.push(pg.length === 1 ? fila('az', 'cobro', 'Pagarle a ' + pg[0].n, piezas(pg[0].piezas.length) + ' · ' + pesos(pg[0].debe), 'Pagar', () => pagarA(pg[0])) : fila('az', 'cobro', 'Pagarles a los muchachos', pg.map(x => x.n + ' ' + pesos(x.debe)).join(' · '), 'Ver', () => irA('pagos', 'muchachos'))); }
  const viejas = porCliente((E.docs || []).filter(d => saldo(d) && d.fecha && d.fecha < dia(-15)).sort((a, b) => a.fecha < b.fecha ? -1 : 1));
  junta(viejas, 3, g => fila('mal', 'fac', 'Cobrarle a ' + g[0].cliente, 'Debe ' + pesos(debenDe(g)) + ' desde el ' + fecha(g[0].fecha), 'Ya pagó', () => pagoDe(g[0].cliente)), l => fila('mal', 'fac', l.length + ' clientes más por cobrar', 'Deben ' + pesos(l.reduce((a, g) => a + debenDe(g), 0)) + ' hace más de 15 días', 'Ver', () => irA('ventas', 'deudas')));
  return tarjeta('c-hacer', 'Por hacer', n ? h('span', { className: 'cuenta' }, String(n)) : null, h('ul', { className: 'hacer' }, n ? r : h('li', {}, h('div', {}, h('b', {}, 'No tienes nada pendiente'), h('small', {}, 'Aquí sale lo atrasado, lo que hay que comprar, pagar y cobrar.')))));
}
const lunesDe = d => { const x = new Date(d); x.setDate(x.getDate() - (x.getDay() + 6) % 7); return x; }, sumaDias = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
function semanaEntregas(pend) { const l = lunesDe(new Date()), prox = pend.filter(o => o.entrega && o.entrega >= dia(0)).slice(0, 3);
  return tarjeta('c-semana', 'Entregas de la semana', enlace('Ver calendario', () => irA('calendario')), h('div', { className: 'sem' }, ['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((t, i) => { const d = iso(sumaDias(l, i)), n = pend.filter(o => o.entrega === d).length; return h('button', { className: d === dia(0) ? 'hoy' : '', 'aria-label': LARGO(d) + ', ' + (n === 1 ? '1 entrega' : n + ' entregas'), on: () => verDia(d) }, h('small', {}, t), h('b', {}, String(+d.slice(8))), h('span', {}, Array.from({ length: Math.min(3, n) }, () => h('i')))); })),
    h('ul', { className: 'li2' }, prox.length ? prox.map(o => h('li', {}, h('b', {}, cuando(o.entrega).replace(/^el /, '').replace(/^./, x => x.toUpperCase())), h('br'), h('small', {}, (o.cliente || 'Sin cliente') + ' · ' + queEs(o)))) : h('li', {}, 'No hay entregas con fecha.'))); }
function pintarHoy(c, pend, tarde, deben, deuda) {
  const d = (E.dias || [])[ayer ? 1 : 0], hizo = d ? d.taller.reduce((a, t) => a + t.piezas, 0) : 0, linea = (t, v) => h('li', { className: 'row' }, h('span', {}, t), h('b', {}, v)), ps = E.pedidos || [], sm = cuentas(), por = porCliente(deben).sort((x, y) => debenDe(y) - debenDe(x));
  const est = estados().map(([e, n]) => [e, n, ps.filter(o => estadoDe(o) === e).length]).filter(x => x[2]), largo = (t, s, v) => h('li', { className: 'row' }, h('span', {}, t, h('small', { style: 'display:block' }, s)), h('strong', { style: 'font-size:19px' }, v));
  const izq = h('div', { className: 'col' }, porHacer(pend, tarde), tarjeta('c-prod', 'Producción', enlace('Ver pedidos', () => irA('produccion')), h('div', { className: 'pad' }, h('div', { className: 'row' }, h('b', {}, ps.length + (ps.length === 1 ? ' pedido' : ' pedidos')), h('small', {}, pend.length + ' por entregar')), h('button', { className: 'atras' + (tarde.length ? ' hay' : ''), on: () => irA('produccion', 'atrasados') }, icono('espera'), h('span', {}, 'Atrasados'), h('b', {}, String(tarde.length))), h('div', { className: 'tira', 'aria-hidden': 'true' }, est.map(([e, , n]) => h('i', { style: 'flex:' + n + ';background:' + colorDe(e) }))), h('div', { className: 'ley' }, est.map(([e, n, k]) => h('button', { on: () => { irA('produccion'); enEstado = e; pintarPanel(); } }, punto(colorDe(e)), n + ' ', h('b', {}, String(k))))))), h('div', { className: 'compras' }, ...bloqueCompras()));
  const der = h('div', { className: 'col' }, semanaEntregas(pend),
    d ? tarjeta('c-dia', 'Resumen de ' + (ayer ? 'ayer' : 'hoy'), enlace(ayer ? 'Ver hoy' : 'Ver ayer', () => { ayer = !ayer; pintarPanel(); }), h('ul', { className: 'li2' }, linea('Te pagaron', pesos(d.entro)), linea('Gastaste', pesos(d.gasto)), linea('Les pagaste a los muchachos', pesos(d.pagado)), h('li', {}, h('div', { className: 'row' }, h('span', {}, 'Los muchachos hicieron'), h('b', {}, piezas(hizo))), ...d.taller.map(t => h('div', { className: 'row' }, h('small', {}, t.n), h('small', {}, piezas(t.piezas) + ' · ' + pesos(t.valor))))))) : null,
    tarjeta('c-deudas', 'Deudas', enlace('Ver todas', () => irA('ventas', 'deudas')), h('ul', { className: 'li2' }, largo('Te deben', por.length + (por.length === 1 ? ' cliente' : ' clientes'), pesos(deuda)), ...por.slice(0, 3).map(l => h('li', { className: 'uno' }, h('button', { on: () => abrirHoja(l[0].cliente, h('ul', { className: 'li2', style: 'padding:0' }, h('li', {}, h('button', { className: 'main', on: () => pagoDe(l[0].cliente) }, 'Registrar pago')), l.map(x => filaDoc(x, true)))) }, h('span', {}, l[0].cliente), h('b', {}, pesos(debenDe(l)))))), largo('Debes a los muchachos', piezas(sm.reduce((a, x) => a + x.piezas.length, 0)) + ' por pagar', pesos(sm.reduce((a, x) => a + x.debe, 0))))));
  c.replaceChildren(h('div', { className: 'dosbot' }, h('button', { className: 'main', on: hablar }, icono('mic'), 'Hablar'), h('button', { className: 'main claro', on: formNuevo }, icono('mas'), 'Nuevo')), h('div', { className: 'cols' }, izq, der), h('button', { className: 'txt', style: 'margin-top:14px', on: historial }, 'Ver historial de cambios'));
}
// El calendario: cada pedido sale el día que se entrega, con el color de su estado. Los que no tienen fecha esperan al lado.
const vencio = o => !listo(o) && !!o.entrega && o.entrega < dia(0);
let mesVer = 0, todosSin = false;
function formFecha(o) { const g = { d: '' }, er = error(), i = h('input', { type: 'date', oninput: e => { g.d = e.target.value; } });
  abrirHoja('¿Cuándo se entrega?', h('p', {}, queEs(o) + ' de ' + (o.cliente || 'Sin cliente')), elige('', g, 'd', [[dia(1), 'Mañana'], [dia(3), 'En 3 días'], [dia(7), 'En una semana'], [dia(15), 'En 15 días']], () => { i.value = g.d; er.textContent = ''; }), h('label', {}, 'O escoge el día', i), er,
    boton('Guardar fecha', er, async () => { er.textContent = g.d ? '' : 'Escoge el día.'; if (!g.d) return; await mandar('pedido', { ...o, entrega: g.d }); $('hoja').close(); })); }
function pintarCalendario(c, pend) {
  const hoy = new Date(), m = new Date(hoy.getFullYear(), hoy.getMonth() + mesVer, 1), ini = lunesDe(m), fin = new Date(m.getFullYear(), m.getMonth() + 1, 0), n = Math.ceil(((fin.getDate() + (m.getDay() + 6) % 7)) / 7) * 7, ps = (E.pedidos || []).filter(o => o.entrega), sin = pend.filter(o => !o.entrega), mover = k => { mesVer = k ? mesVer + k : 0; pintarPanel(); }, nom = MESES[m.getMonth()];
  const celdas = Array.from({ length: n }, (_, i) => { const x = sumaDias(ini, i), d = iso(x), l = ps.filter(o => o.entrega === d).sort((a, b) => listo(a) - listo(b)), mas = l.length > 3 ? l.length - 2 : 0;
    return h('button', { className: 'dia' + (d === dia(0) ? ' hoy' : '') + (x.getMonth() !== m.getMonth() ? ' fuera' : ''), 'aria-label': LARGO(d) + ', ' + (l.length === 1 ? '1 entrega' : l.length + ' entregas'), on: () => verDia(d) }, h('b', {}, String(x.getDate())), h('span', { className: 'evs' }, (mas ? l.slice(0, 2) : l).map(o => h('i', { style: '--c:' + (vencio(o) ? '#DC2626' : colorDe(estadoDe(o))) }, o.cliente || 'Sin cliente')), mas ? h('em', {}, '+' + mas + ' más') : null)); });
  const usados = estados().filter(([e]) => ps.some(o => !vencio(o) && estadoDe(o) === e)).map(([e, t]) => [colorDe(e), t]); if (ps.some(vencio)) usados.unshift(['#DC2626', 'Atrasado']);
  c.replaceChildren(h('div', { className: 'cols cal' }, tarjeta('c-mes', nom[0].toUpperCase() + nom.slice(1) + ' ' + m.getFullYear(), h('div', { className: 'mueve' }, h('button', { 'aria-label': 'Mes anterior', on: () => mover(-1) }, '‹'), h('button', { on: () => mover(0) }, 'Hoy'), h('button', { 'aria-label': 'Mes siguiente', on: () => mover(1) }, '›')),
      h('div', { className: 'mes' }, ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'].map(t => h('small', {}, h('span', {}, t[0]), h('span', {}, t.slice(1)))), celdas), usados.length ? h('div', { className: 'ley pad' }, usados.map(([k, t]) => h('span', {}, punto(k), t))) : null),
    tarjeta('c-sin', 'Sin fecha', h('span', { className: 'cuenta' }, String(sin.length)), h('ul', { className: 'li2' }, sin.length ? (todosSin ? sin : sin.slice(0, 4)).map(o => h('li', {}, h('b', {}, o.cliente || 'Sin cliente'), h('br'), h('small', {}, queEs(o)), h('div', { className: 'acc' }, h('button', { on: () => formFecha(o) }, 'Poner fecha')))) : h('li', {}, 'Todos los pedidos tienen fecha.'), sin.length > 4 ? h('li', {}, enlace(todosSin ? 'Ver menos' : 'Ver los ' + sin.length, () => { todosSin = !todosSin; pintarPanel(); })) : null))));
}
// Computador: menú a la izquierda. El cuadro de buscar se crea una sola vez para que no pierda lo escrito.
let sub = '';
const lBuscar = h('input', { type: 'text', placeholder: 'Buscar', 'aria-label': 'Buscar en toda la app', oninput: () => { busca = lBuscar.value; if (!busca.trim()) return irA('resumen'); tab = 'buscar'; sub = ''; pintarPanel(); } });
function pintarLado(pend, deben) { const it = (i, t, k, s, n, on) => h('button', { 'aria-current': tab === k && (sub || PRIMERO[k] || '') === (s || '') ? 'page' : 'false', on: on || (() => irA(k, s)) }, icono(i), h('span', {}, t), n ? h('em', {}, String(n)) : null), gr = (t, ...l) => [h('small', {}, t), ...l], PRIMERO = { ventas: 'deudas', pagos: 'muchachos' };
  if (!$('l-busca').contains(lBuscar)) $('l-busca').append(lBuscar); if (tab !== 'buscar') lBuscar.value = '';
  $('l-menu').replaceChildren(it('casa', 'Hoy', 'resumen'), it('cal', 'Calendario', 'calendario'), it('perfil', 'Clientes', '-', '', 0, verClientes), ...gr('Producción', it('lista', 'Pedidos', 'produccion', '', pend.length), it('compra', 'Por comprar', 'compras', '', (E.compras || []).length)), ...gr('Ventas', it('fac', 'Facturas', 'ventas', 'facturas'), it('cobro', 'Deudas', 'ventas', 'deudas', porCliente(deben).length)), ...gr('Pagos', it('martillo', 'Muchachos', 'pagos', 'muchachos'), it('gasto', 'Gastos', 'pagos', 'gastos'))); }
$('l-logo').src = document.querySelector('#s-quien img').src; $('l-nuevo').onclick = formNuevo; $('l-hablar').onclick = () => hablar(); $('l-ayuda').onclick = () => tutorial(true); $('l-cambiar').onclick = () => $('a-cambiar').onclick(); $('l-avisos').onclick = $('a-avisos').onclick = formAvisos;
function pintarBusqueda(c) { const q = norm(busca), ds = porCliente((E.docs || []).filter(d => norm(d.cliente + ' ' + d.num).includes(q))), ps = porCliente((E.pedidos || []).filter(o => norm([o.cliente, o.prod, o.med, o.telas, o.detalles, o.resp].join(' ')).includes(q))), cl = misClientes().filter(x => norm(x.n).includes(q) && !ds.some(g => norm(g[0].cliente) === norm(x.n)));
  c.replaceChildren(...ds.length || cl.length ? [h('h2', {}, 'Clientes y ventas'), ...ds.map(g => grupoDocs(g, false, true)), ...cl.map(x => grupo('d', x.n, pill('Al día', 'bien'), [h('li', {}, 'No debe nada.'), ...ficha(x.n)]))] : [], ...ps.length ? [h('h2', {}, 'Pedidos'), ...ps.map(g => grupo('p', g[0].cliente, pill(g.length + (g.length === 1 ? ' pedido' : ' pedidos'), 'esp'), g.map(o => filaPedido(o, true))))] : [], ds.length || cl.length || ps.length ? '' : h('p', {}, 'No hay nada con ese nombre.')); }

function pintarPanel() {
  const ps = E.pedidos || [], ds = E.docs || [], c = $('a-cuerpo'), mis = TABS.filter(t => t[3].includes(E.rol) && !t[4]), adm = E.rol === 'admin', hh = new Date().getHours();
  $('a-tit').textContent = E.rol === 'cobros' ? 'Cuentas por cobrar' : E.rol === 'facturas' ? 'Facturas' : tab === 'resumen' ? (hh < 12 ? 'Buenos días' : hh < 19 ? 'Buenas tardes' : 'Buenas noches') + ', Harvey' : { facturas: 'Facturas', deudas: 'Deudas', muchachos: 'Pago a los muchachos', gastos: 'Gastos' }[sub] || TABS.find(t => t[0] === tab)[2];
  $('a-dia').textContent = tab === 'resumen' ? LARGO(dia(0)) : tab === 'calendario' ? 'Toca un día para ver qué se entrega.' : ''; $('a-avisos').hidden = $('l-avisos').hidden = !adm || E.hora == null;
  $('a-nav').hidden = mis.length < 2; $('a-red').hidden = red; $('vertuto').hidden = E.rol !== 'admin';
  $('a-nav').replaceChildren(...mis.map(([k, i, t]) => h('button', { 'aria-current': k === tab || k === 'resumen' && /^(calendario|compras)$/.test(tab) ? 'page' : 'false', on: () => irA(k) }, icono(i), t.split(' ')[0])));
  const pend = ps.filter(o => !listo(o)).sort(porEntrega), tarde = pend.filter(o => o.entrega && o.entrega < dia(0)), deben = ds.filter(saldo).sort((a, b) => saldo(b) - saldo(a)), deuda = deben.reduce((a, d) => a + saldo(d), 0);
  $('s-admin').classList.toggle('lado', adm); if (adm) pintarLado(pend, deben);
  if (tab === 'resumen') pintarHoy(c, pend, tarde, deben, deuda);
  if (tab === 'calendario') pintarCalendario(c, pend);
  if (tab === 'compras') { c.replaceChildren(...bloqueCompras()); const g = c.querySelector('details'); if (g) g.open = true; else c.append(h('p', { style: 'margin-top:16px' }, 'No falta nada por comprar.')); }
  if (tab === 'buscar') pintarBusqueda(c);
  if (tab === 'produccion') { const res = h('div', { className: 'porcli' }), chips = h('div', { className: 'chips fil', role: 'group', 'aria-label': 'Ver por estado' }), orden = (E.ordenCli || []).map(norm), puesto = g => { const x = orden.indexOf(norm(g[0].cliente)); return (g.some(o => !listo(o)) ? 0 : 1e4) + (x < 0 ? 5e3 : x); };
    const pin = () => { const q = norm(busca), b = ps.filter(o => (!q || norm([o.cliente, o.prod, o.med, o.telas, o.detalles, o.resp].join(' ')).includes(q)) && (!quien || (quien === '-' ? !o.resp : o.resp === quien))), v = b.filter(o => !enEstado || estadoDe(o) === enEstado), filtra = !!(q || quien || enEstado);
      chips.replaceChildren(...estados().map(([e, n]) => h('button', { type: 'button', 'aria-pressed': String(enEstado === e), on: () => { enEstado = enEstado === e ? '' : e; pin(); } }, punto(colorDe(e)), n, h('b', {}, String(b.filter(o => estadoDe(o) === e).length)))));
      const gs = porCliente([...v.filter(o => !listo(o)).sort(porEntrega), ...v.filter(listo).reverse()]).sort((x, y) => puesto(x) - puesto(y));
      // Desde "Atrasados": esos van primero y ya abiertos; lo demás queda abajo, por cliente.
      const at = sub === 'atrasados' && !filtra ? porCliente(tarde) : [];
      res.replaceChildren(...at.length ? [h('h2', {}, 'Atrasados (' + tarde.length + ')'), ...at.map(g => grupo('a', g[0].cliente, pill(g.length + (g.length === 1 ? ' atrasado' : ' atrasados'), 'mal'), g.map(o => filaPedido(o, true)), true))] : sub === 'atrasados' && !filtra ? [h('p', {}, 'No hay pedidos atrasados.')] : [], h('h2', {}, at.length ? 'Todos los pedidos por cliente' : 'Pedidos por cliente'), ...gs.length ? gs.map(g => { const n = g.filter(o => !listo(o)).length; return grupo('p', g[0].cliente, filtra ? pill(g.length + (g.length === 1 ? ' pedido' : ' pedidos'), 'esp') : n ? pill(n + ' por entregar', 'esp') : pill('Todo listo', 'bien'), [...ficha(g[0].cliente, true), ...g.map(o => filaPedido(o, true))], filtra && gs.length === 1); }) : [lista([], null, filtra ? 'Nada con esa búsqueda.' : 'Todavía no hay pedidos.')]); };
    pin();
    c.replaceChildren(h('button', { className: 'main', on: () => formPedido() }, 'Subir pedido'), botonClientes(), h('input', { type: 'text', placeholder: 'Buscar cliente, producto o tela', 'aria-label': 'Buscar', value: busca, style: 'margin-top:16px', oninput: e => { busca = e.target.value; pin(); } }),
      grupo('f', 'Ver por estado', null, [h('li', {}, h('select', { 'aria-label': 'Quién lo hace', style: 'margin:0 0 12px', onchange: e => { quien = e.target.value; pin(); } }, [['', 'Todos los muchachos'], ...E.taller.map(n => [n, n]), ['-', 'Sin asignar']].map(([v, x]) => h('option', { value: v, selected: quien === v }, x))), chips)], !!(quien || enEstado)), res); }
  if (tab === 'ventas') { const facs = ds.filter(d => d.tipo === 'fac'), res = h('div', { className: 'porcli' }), pin = () => { const q = norm(busca), todos = ds.filter(d => !q || norm(d.cliente + ' ' + d.num).includes(q)), nada = new Set(porCliente(todos).filter(g => g.every(pagada)).map(g => norm(g[0].cliente))), v = q || verPagadas ? todos : todos.filter(d => !nada.has(norm(d.cliente))), np = ds.filter(pagada).length, peso = d => saldo(d) ? 0 : d.tipo === 'cot' ? 1 : 2;
      const gs = porCliente([...v].sort((x, y) => peso(x) - peso(y))).sort((x, y) => debenDe(y) - debenDe(x) || peso(x[0]) - peso(y[0]));
      // Al buscar salen todos los clientes, aunque no tengan facturas: el que no debe nada está al día.
      const sin = q ? misClientes().filter(c => norm(c.n).includes(q) && !gs.some(g => norm(g[0].cliente) === norm(c.n))) : [];
      res.replaceChildren(...gs.length || sin.length ? [h('h2', {}, puede('cobros') ? 'Cuentas por cliente' : 'Ventas por cliente'), ...gs.map(l => grupoDocs(l, !!q && gs.length + sin.length === 1, !!q)), ...sin.map(c => grupo('d', c.n, pill('Al día', 'bien'), [h('li', {}, 'No debe nada. Todavía no tiene facturas ni deudas anotadas.'), ...ficha(c.n)], gs.length + sin.length === 1))] : [h('p', {}, q ? 'No hay nada con ese nombre.' : np ? 'Nadie te debe.' : 'Todavía no hay ventas.')],
        ...np && !q ? [h('button', { className: 'main claro', style: 'margin-top:14px', on: () => { verPagadas = !verPagadas; pagadasDe.clear(); pin(); } }, verPagadas ? 'Ocultar las pagadas' : 'Ver las pagadas (' + np + ')')] : []); };
    pin();
    c.replaceChildren(...puede('admin', 'facturas') ? [h('button', { className: 'main', on: () => formDoc() }, 'Nueva cotización o factura')] : [], ...puede('admin', 'cobros') ? [h('button', { className: 'main', style: puede('admin') ? 'margin-top:12px' : '', on: () => quienPago() }, 'Registrar pago de un cliente'), h('button', { className: 'main claro', style: 'margin-top:12px', on: () => formCuenta() }, 'Anotar una deuda')] : [], botonClientes(), h('div', { className: 'card', style: 'padding:14px 16px;margin-top:16px' }, h('div', { className: 'row' }, h('span', {}, 'Total que deben'), h('strong', { style: 'font-size:22px' }, pesos(deuda))), h('small', {}, 'De ' + pesos(facs.reduce((a, d) => a + d.valor, 0)) + ' en facturas, ya abonaron ' + pesos(facs.reduce((a, d) => a + Math.min(d.valor, d.abono || 0), 0)))),
      h('input', { type: 'text', placeholder: 'Buscar por cliente o número', 'aria-label': 'Buscar', value: busca, style: 'margin-top:14px', oninput: e => { busca = e.target.value; pin(); } }), res); }
  if (tab === 'pagos') { const mes = dia(0).slice(0, 7), gs = (E.gastos || []).filter(g => g.fecha.slice(0, 7) === mes), sm = cuentas();
    c.replaceChildren(...[...sub === 'gastos' ? [] : [sub ? null : h('h2', { style: 'margin-top:0' }, 'Pago a los muchachos'), h('p', {}, 'Las piezas se van sumando hasta que marques que pagaste. Ahí empieza una cuenta nueva.'),
      ...sm.map(x => grupo('m', x.n, x.debe ? pill('Debes ' + pesos(x.debe), 'mal') : x.ultimo ? pill('Pagado', 'bien') : pill('Sin piezas', 'esp'), [h('li', {}, h('b', {}, piezas(x.piezas.length) + (x.piezas.length ? ' desde el ' + fecha(iso(new Date(Math.min(...x.piezas.map(p => p.ts))))) : ' por pagar')),
        x.ajuste ? h('div', {}, h('small', {}, 'Ajuste de una cuenta ya pagada: ' + pesos(x.ajuste))) : null, x.ultimo ? h('div', {}, h('small', {}, 'Último pago: ' + pesos(x.ultimo.valor) + ', el ' + fecha(iso(new Date(x.ultimo.ts))))) : null,
        h('div', { className: 'acc' }, x.piezas.length ? h('button', { on: () => verPiezas(x.n) }, 'Ver piezas') : null, x.debe ? h('button', { on: () => pagarA(x) }, 'Marcar como pagado') : null, x.ultimo && !x.piezas.length ? accion('Deshacer pago', () => mandar('deshacerPago', { quien: x.n, id: x.ultimo.id }), true) : null))])),
      h('button', { className: 'main claro', style: 'margin-top:14px', on: anteriores }, 'Ver semanas o meses anteriores')],
      ...sub === 'muchachos' ? [] : [sub ? null : h('h2', {}, 'Gastos'), h('button', { className: 'main', on: () => formGasto() }, 'Anotar gasto'),
      grupo('g', 'Gastos del mes', pill(pesos(gs.reduce((a, g) => a + g.v, 0)), 'esp'), gs.length ? gs.map(g => h('li', { className: 'row' }, h('div', {}, h('b', {}, g.que), h('br'), h('small', {}, g.tipo + ' · ' + fecha(g.fecha) + ' · ' + pesos(g.v))), accion('Borrar', () => mandar('borrarGasto', { id: g.id }), true, 'txt'))) : [h('li', {}, 'No has anotado gastos este mes.')])]].filter(Boolean)); }
}
const historial = () => abrirHoja('Historial de cambios', h('ul', { className: 'li2', style: 'padding:0' }, E.historial.length ? E.historial.map(x => h('li', {}, h('b', {}, x.quien), h('div', { style: 'overflow-wrap:anywhere' }, x.t), h('small', {}, hora(x.ts)))) : h('li', {}, 'Todavía no hay cambios.')));
const filaPieza = (p, vuelve) => h('li', {}, mini(p), h('div', {}, h('b', {}, p.prod + ' ·\u00a0' + p.med), h('br'), h('small', {}, pesos(p.valor) + ' · ' + hora(p.ts))), h('button', { className: 'txt', on: () => formPieza(p, vuelve) }, 'Corregir'));
function verPiezas(n) { const l = (cuentas().find(c => c.n === n)?.piezas || []).sort((a, b) => b.ts - a.ts);
  abrirHoja('Piezas de ' + n, h('ul', { className: 'li2 piezas', style: 'padding:0' }, l.length ? l.map(p => filaPieza(p, () => verPiezas(n))) : h('li', {}, 'No hay piezas por pagar.'))); }
function pagarA(x) { const er = error(); abrirHoja('¿Ya le pagaste a ' + x.n + '?', h('div', { className: 'card', style: 'padding:16px;margin:12px 0' }, h('strong', { style: 'font-size:28px' }, pesos(x.debe)), h('div', {}, piezas(x.piezas.length) + (x.ajuste ? ' y un ajuste de ' + pesos(x.ajuste) : ''))), h('p', {}, 'La cuenta de ' + x.n + ' vuelve a empezar desde cero. Lo que pagaste queda guardado.'), er,
  boton('Sí, ya le pagué', er, async () => { try { await mandar('pagar', { quien: x.n, ids: x.piezas.map(p => p.id), valor: x.valor }); } catch (e) { mandar('estado').catch(() => {}); throw e; } $('hoja').close(); }), h('button', { className: 'txt', style: 'width:100%;margin-top:8px', on: () => $('hoja').close() }, 'Todavía no')); }
// Lo ya pasado no sale en la pantalla. Aquí se busca y se compara. "antes" llega con la cuenta de piezas y plata; las piezas se piden solo al abrirlas.
const nomMes = k => { const [a, m] = k.split('-'); return MESES[m - 1] + ' de ' + a; }, masDias = (k, n) => { const [a, m, d] = k.split('-'); return iso(new Date(a, m - 1, +d + n)); };
const corta = k => { const [a, m, d] = k.split('-'); return +d + ' de ' + MESES[m - 1].slice(0, 3); };
const rango = (a, b) => (a.slice(0, 7) === b.slice(0, 7) ? +a.slice(8) : corta(a)) + ' al ' + corta(b);
function periodos(por) { const v = por === 'mes', ks = Object.keys((E.antes || {})[por] || {}), hoy = v ? dia(0).slice(0, 7) : semanaDe(0), ant = v ? iso(new Date(new Date().getFullYear(), new Date().getMonth() - 1, 1)).slice(0, 7) : semanaDe(1);
  return [...new Set([hoy, ant, ...ks])].filter(k => k <= hoy).sort().reverse().map(k => ({ k, t: v ? k === hoy ? 'Este mes' : k === ant ? 'El mes pasado' : nomMes(k) : (k === hoy ? 'Esta semana: ' : k === ant ? 'La semana pasada: ' : '') + rango(k, masDias(k, 6)) + (k.slice(0, 4) === hoy.slice(0, 4) ? '' : ' de ' + k.slice(0, 4)), desde: v ? k + '-01' : k, hasta: v ? k + '-31' : masDias(k, 6) })); }
const breve = P => P.t.split(':')[0], vista = { por: 'semana', a: '', b: '' };
function anteriores() { const caja = h('div', {});
  const pin = () => { const l = periodos(vista.por), hay = k => l.some(x => x.k === k); if (!hay(vista.a)) vista.a = (l[1] || l[0]).k; if (!hay(vista.b)) vista.b = (l.find(x => x.k < vista.a) || l[0]).k;
    const A = l.find(x => x.k === vista.a), B = l.find(x => x.k === vista.b), dat = (P, n) => (((E.antes || {})[vista.por] || {})[P.k] || {})[n] || [0, 0], tot = P => E.taller.reduce((s, n) => { const v = dat(P, n); return [s[0] + v[0], s[1] + v[1]]; }, [0, 0]), gas = P => (E.gastos || []).filter(g => g.fecha >= P.desde && g.fecha <= P.hasta).reduce((s, g) => s + g.v, 0);
    const lis = (t, k) => h('label', {}, t, h('select', { onchange: e => { vista[k] = e.target.value; pin(); } }, l.map(x => h('option', { value: x.k, selected: x.k === vista[k] }, x.t))));
    const max = Math.max(1, ...E.taller.flatMap(n => [dat(A, n)[1], dat(B, n)[1]])), barra = (P, v, m, cl) => h('div', { className: 'comp ' + cl }, h('div', { className: 'row' }, h('small', {}, breve(P)), h('b', {}, pesos(v[1]))), h('div', { className: 'avance' }, h('i', { style: 'width:' + v[1] / m * 100 + '%' })), h('small', {}, piezas(v[0])));
    const ta = tot(A), tb = tot(B), dif = ta[0] - tb[0], misma = A.k === B.k;
    caja.replaceChildren(lis('Quiero ver', 'a'), lis('Comparar con', 'b'),
      h('ul', { className: 'card li2', style: 'margin:16px 0' }, h('li', {}, h('b', {}, 'Todos los muchachos'), barra(A, ta, Math.max(1, ta[1], tb[1]), ''), misma ? null : barra(B, tb, Math.max(1, ta[1], tb[1]), 'dos2'), misma ? null : h('p', { style: 'margin:10px 0 0' }, !dif ? 'Hicieron la misma cantidad de piezas.' : 'Hicieron ' + piezas(Math.abs(dif)) + (dif > 0 ? ' más.' : ' menos.'))),
        h('li', {}, h('b', {}, 'Tus gastos'), h('div', { className: 'row' }, h('small', {}, breve(A)), h('b', {}, pesos(gas(A)))), misma ? null : h('div', { className: 'row' }, h('small', {}, breve(B)), h('b', {}, pesos(gas(B)))))),
      ...E.taller.map(n => grupo('c', n, pill(piezas(dat(A, n)[0]), 'esp'), [h('li', {}, barra(A, dat(A, n), max, ''), misma ? null : barra(B, dat(B, n), max, 'dos2'), h('div', { className: 'acc' }, ...(misma ? [A] : [A, B]).filter(P => dat(P, n)[0]).map(P => h('button', { on: () => verViejas(n, { desde: P.desde, hasta: P.hasta }, P.t) }, misma ? 'Ver piezas' : 'Ver piezas, ' + breve(P).toLowerCase()))))])),
      grupo('h', 'Pagos que ya hiciste', pill(String((E.cerradas || []).length), 'esp'), (E.cerradas || []).length ? E.cerradas.map(g => h('li', {}, h('div', { className: 'row' }, h('b', {}, g.quien), h('b', {}, pesos(g.valor))), h('small', {}, fecha(iso(new Date(g.ts))) + ' · ' + piezas(g.n)), h('div', { className: 'acc' }, h('button', { on: () => verViejas(g.quien, { pago: g.id }, 'Pagadas el ' + fecha(iso(new Date(g.ts)))) }, 'Ver piezas'), accion('Deshacer pago', async () => { await mandar('deshacerPago', { quien: g.quien, id: g.id }); anteriores(); }, true)))) : [h('li', {}, 'Aquí van a salir los pagos que marques.')])); };
  abrirHoja('Semanas y meses anteriores', elige('', vista, 'por', [['semana', 'Por semanas'], ['mes', 'Por meses']], () => { vista.a = vista.b = ''; pin(); }), caja); pin(); }
async function verViejas(n, que, t) { const ul = h('ul', { className: 'li2 piezas', style: 'padding:0' }, h('li', {}, 'Buscando…')), abre = () => verViejas(n, que, t); abrirHoja('Piezas de ' + n, h('button', { className: 'txt', style: 'padding-left:0', on: anteriores }, 'Volver'), h('p', {}, t), ul);
  try { const r = await api(yo, 'piezasDe', { quien: n, ...que }); ul.replaceChildren(...r.piezas.length ? r.piezas.map(p => filaPieza(p, abre)) : [h('li', {}, 'No hay piezas.')]); } catch (e) { ul.replaceChildren(h('li', {}, e instanceof SinRed ? 'Para ver las piezas de antes se necesita internet.' : e.message)); } }
function cambiarMedida(p) { const g = { med: p.med }, er = error(); abrirHoja('Cambiar medida', h('p', {}, p.prod + '. Toca la medida correcta.'), elige('', g, 'med', medidasDe(p.prod).map(m => [m, m])), er,
  boton('Guardar', er, async () => { await mandar('corregirPieza', { id: p.id, med: g.med }); $('hoja').close(); })); }
function formPieza(p, vuelve) { const g = { med: p.med, valor: String(p.valor) }, er = error(); abrirHoja('Corregir pieza', h('p', {}, p.prod + ', registrada por ' + p.quien + '.'), campo('Medida', g, 'med'), campo('Valor', g, 'valor', { a: { inputMode: 'numeric' } }), er,
  boton('Guardar corrección', er, async () => { const v = num(g.valor); er.textContent = !g.med.trim() ? 'Falta la medida.' : !v ? 'Falta el valor.' : ''; if (er.textContent) return; await mandar('corregirPieza', { id: p.id, med: g.med.trim(), valor: v }); vuelve(); }),
  borrarBoton('Borrar pieza', er, async () => { await mandar('borrarPieza', { id: p.id }); vuelve(); })); }
function formGasto(pre) { const id = nid(), g = { que: '', v: '', tipo: 'Material', ...pre }, er = error(); abrirHoja('Nuevo gasto', dijiste(pre), elige('Tipo', g, 'tipo', ['Material', 'Transporte', 'Servicios', 'Otro'].map(t => [t, t])), combo('¿En qué?', g, 'que', () => (E.gastos || []).map(x => x.que), { a: { placeholder: 'Ej: tela, espuma, madera' } }), campo('Valor', g, 'v', { a: { inputMode: 'numeric' } }), er,
  boton('Guardar gasto', er, async () => { const v = num(g.v); er.textContent = !g.que.trim() ? 'Escribe en qué se gastó.' : !v ? 'Falta el valor.' : ''; if (er.textContent) return; await mandar('gasto', { id, que: g.que.trim(), tipo: g.tipo, v }); $('hoja').close(); })); }

// ---------- Hojas y campos ----------
const abrirHoja = (t, ...c) => { delete $('hoja').dataset.codigo; $('hoja').replaceChildren(h('div', { className: 'row', style: 'margin-bottom:6px' }, h('h2', {}, t), h('button', { className: 'txt', on: () => $('hoja').close() }, 'Cerrar')), ...c.flat().filter(Boolean)); if (!$('hoja').open) $('hoja').showModal(); $('hoja').scrollTop = 0; };
const campo = (t, o, k, p = {}) => h('label', {}, t, h('input', { type: 'text', value: o[k] ?? '', oninput: e => { o[k] = e.target.value; p.al?.(); }, ...p.a }));
// Campo que muestra lo ya guardado para tocar y elegir. También deja escribir algo nuevo.
const unicos = l => { const v = new Set(); return l.filter(x => { const k = norm(x || ''); return k && !v.has(k) && v.add(k); }); };
function combo(t, o, k, ops, p = {}) {
  const l = h('div', { className: 'ops', hidden: true }), i = h('input', { type: 'text', value: o[k] ?? '', autocomplete: 'off', ...p.a }), todas = () => unicos(ops());
  const pin = todo => { const q = todo ? '' : norm(i.value), v = todas().filter(x => norm(x).includes(q)).slice(0, 80);
    l.replaceChildren(...v.map(x => h('button', { type: 'button', on: () => { i.value = o[k] = x; l.hidden = true; p.al?.(true); } }, x))); l.hidden = !v.length || (!todo && v.length === 1 && norm(v[0]) === q); };
  i.onfocus = () => { pin(!i.value || todas().some(x => norm(x) === norm(i.value))); setTimeout(() => l.isConnected && !l.hidden && l.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 350); };
  i.oninput = () => { o[k] = i.value; pin(); p.al?.(); };
  l.onmousedown = e => e.preventDefault();
  // Si lo escribió con otras mayúsculas o tildes, queda el nombre que ya existe.
  i.onblur = () => { const x = todas().find(x => norm(x) === norm(i.value)); if (x && x !== i.value) { i.value = o[k] = x; p.al?.(); } setTimeout(() => l.hidden = true, 200); };
  const c = h('div', {}, h('label', {}, t, i), l); c.poner = v => i.value = o[k] = v; return c;
}
const elige = (t, o, k, l, al) => { const d = h('div', { className: 'chips' }), pin = () => d.replaceChildren(...l.map(([v, x]) => h('button', { type: 'button', 'aria-pressed': String(o[k] === v), on: () => { o[k] = v; pin(); al?.(); } }, x))); pin(); return h('div', {}, t ? h('div', { className: 'lab' }, t) : null, d); };
const error = () => h('p', { className: 'err', role: 'alert' });
// Mientras guarda, el botón queda quieto para que un doble toque no envíe dos veces.
const conEspera = async (b, er, fn) => { if (b.disabled) return; const t = b.textContent; b.disabled = true; b.textContent = 'Guardando…'; try { await fn(); } catch (e) { if (e.codigo === 'llave') pedirCodigo(yo); else if (er) er.textContent = e.message; else abrirHoja('No se guardó', h('p', {}, e.message)); } b.disabled = false; b.textContent = t; };
const boton = (t, er, fn) => h('button', { className: 'main', on: e => conEspera(e.currentTarget, er, fn) }, t);
const accion = (t, fn, seguro, cl) => h('button', { className: cl || '', on: e => { const b = e.currentTarget; if (seguro && !b.dataset.s) { b.dataset.s = 1; b.textContent = '¿Seguro?'; return; } conEspera(b, null, fn); } }, t);
const borrarBoton = (t, er, fn) => h('button', { className: 'txt', style: 'width:100%;margin-top:8px', on: e => { const b = e.currentTarget; if (!b.dataset.s) { b.dataset.s = 1; b.textContent = 'Toca otra vez para confirmar'; return; } conEspera(b, er, fn); } }, t);
// Los estados con su color, y la opción de crear uno.
const TONOS = [['Rojo', '#DC2626'], ['Rosado', '#DB2777'], ['Morado', '#9333EA'], ['Celeste', '#0EA5E9'], ['Verde azulado', '#0D9488'], ['Café', '#92400E'], ['Mostaza', '#A16207'], ['Negro', '#111827']];
function eligeEstado(t, f) {
  const caja = h('div'), er = error(), g = { n: '', color: TONOS[0][1] };
  const pin = () => caja.replaceChildren(elige(t, f, 'estado', estados().map(([v, x]) => [v, [punto(colorDe(v)), x]])));
  const nuevo = h('details', { className: 'nuevo' }, h('summary', {}, 'Crear otro estado'), campo('Nombre', g, 'n', { a: { placeholder: 'Escribe el nombre', maxLength: 30 } }), h('div', { className: 'tonos' }, elige('Color', g, 'color', TONOS.map(([x, c]) => [c, [punto(c), x]]))), er,
    boton('Crear estado', er, async () => { const n = g.n.trim(); er.textContent = n ? '' : 'Escribe el nombre del estado.'; if (!n) return; await mandar('nuevoEstado', { n, color: g.color }); f.estado = n; g.n = ''; nuevo.querySelector('input').value = ''; nuevo.open = false; pin(); pinQuita(); }));
  const quita = h('details', { className: 'nuevo' }), pinQuita = () => { quita.hidden = !(E.propios || []).length; quita.replaceChildren(h('summary', {}, 'Quitar un estado que creaste'), ...(E.propios || []).map(n => h('div', { className: 'row', style: 'margin-top:12px' }, h('b', {}, n), accion('Quitar', async () => { await mandar('borrarEstado', { n }); if (f.estado === n) f.estado = 'No empezado'; pin(); pinQuita(); }, true)))); };
  nuevo.querySelector('.main')?.classList.add('claro'); pin(); pinQuita(); return h('div', {}, caja, nuevo, quita);
}
const misClientes = () => E.cli || unicos([...(E.pedidos || []), ...(E.docs || [])].map(x => x.cliente)).map(n => ({ n, ...(d => d ? { tel: d.telefono, nit: d.nit, ciudad: d.ciudad, dir: d.direccion } : {})((E.clientes || {})[n]) }));
const elCliente = n => misClientes().find(c => norm(c.n) === norm(n));
function campoCliente(f, al) { const s = h('small', {}), av = () => s.textContent = !f.cliente.trim() ? 'Toca para ver tus clientes o escribe uno nuevo.' : elCliente(f.cliente) ? 'Cliente guardado.' : 'Cliente nuevo. Queda guardado cuando guardes.';
  const c = combo('Cliente', f, 'cliente', () => misClientes().map(c => c.n), { al: () => { av(); al?.(); } }); av(); c.append(s); return c; }
const productos = () => E.catalogo.map(c => c.n);
// Para vender salen también los productos de los pedidos y de las facturas anteriores, no solo los de la lista de pagos.
const paraVender = () => [...productos(), ...[...(E.masProd || []), ...(E.pedidos || []).map(o => o.prod), ...(E.docs || []).flatMap(d => (d.items || []).map(i => i.prod))].sort((a, b) => a.localeCompare(b, 'es'))];
const medidasDe = p => { const c = E.catalogo.find(c => norm(c.n) === norm(p)); return c ? c.m : unicos(E.catalogo.flatMap(c => c.m)); };
const telas = () => unicos([...(E.pedidos || [])].reverse().map(o => o.telas));
const totalDe = i => i.t || i.c * i.v;

function formPedido(o, cliente = '', pre) { const f = o ? { ...o, cant: String(o.cant), foto: '' } : { estado: 'No empezado', cliente, prod: '', med: '', cant: '1', resp: '', entrega: dia(7), telas: '', detalles: '', foto: '', ...pre }, op = nid(), er = error(), txt = h('span', {}, o?.conFoto ? 'Ya tiene foto de referencia. Toca para cambiarla.' : 'Agregar foto de ejemplo (si quieres)');
  const ref = h('label', { className: 'foto', style: 'height:84px;margin-top:20px;font-size:16px' }, txt, h('input', { type: 'file', accept: 'image/*', className: 'vh', onchange: async e => { const a = e.target.files[0]; if (!a) return; try { f.foto = await comprimir(a); txt.textContent = 'Foto lista. Toca para cambiarla.'; } catch (x) { er.textContent = 'No se pudo leer esa foto.'; } } }));
  const med = combo('Medida', f, 'med', () => medidasDe(f.prod), { a: { placeholder: 'Ej: 1.40' } }), unaMed = () => { const m = medidasDe(f.prod); if (!f.med && m.length === 1) med.poner(m[0]); };
  unaMed(); abrirHoja(o ? 'Editar pedido' : 'Subir pedido', dijiste(pre), campoCliente(f), combo('Producto', f, 'prod', () => [...productos(), ...(E.pedidos || []).map(o => o.prod)], { al: unaMed, a: { placeholder: 'Toca para elegir' } }),
    h('div', { className: 'dos' }, med, campo('Cantidad', f, 'cant', { a: { inputMode: 'numeric' } })), elige('¿Quién lo hace?', f, 'resp', [...E.taller.map(n => [n, n]), ['', 'Sin asignar']]),
    h('label', {}, 'Fecha de entrega', h('input', { type: 'date', value: f.entrega || '', oninput: e => f.entrega = e.target.value })), combo('Tela (si quieres)', f, 'telas', telas), campo('Detalles (si quieres)', f, 'detalles'), eligeEstado('Estado', f), ref, er,
    boton(o ? 'Guardar cambios' : 'Mandar a producir', er, async () => { const cant = num(f.cant); er.textContent = !f.cliente.trim() ? 'Falta el cliente.' : !f.prod.trim() ? 'Falta el producto.' : !cant ? 'Falta la cantidad.' : ''; if (er.textContent) return;
      await mandar('pedido', { id: o?.id, op, cliente: f.cliente, prod: f.prod, med: f.med, cant, resp: f.resp, entrega: f.entrega, telas: f.telas, detalles: f.detalles, estado: f.estado, foto: f.foto }); if (o && f.foto) await quitar('fotos', 'ref' + o.id); $('hoja').close(); }),
    o ? borrarBoton('Borrar pedido', er, async () => { await mandar('borrarPedido', { id: o.id }); $('hoja').close(); }) : null); }

const chk = (t, o, k) => h('label', { className: 'chk' }, h('input', { type: 'checkbox', checked: o[k], onchange: e => o[k] = e.target.checked }), t);
const nuevoDoc = id => { const d = (E.docs || []).find(d => d.id === id); if (d) verDoc(d); else $('hoja').close(); };
function formDoc(pre = {}) { const id = nid(), f = { tipo: 'cot', cliente: '', tel: '', nit: '', ciudad: '', dir: '', fecha: dia(0), pagada: false, producir: true, items: [{ prod: '', med: '', c: '1', v: '', t: '' }], ...pre }, er = error(), li = h('div'), tt = h('div', { className: 'tot' }), extra = h('div'), datos = h('div');
  const sum = () => tt.textContent = 'Total ' + pesos(f.items.reduce((a, i) => a + num(i.t), 0));
  const mas = h('button', { className: 'txt', on: () => { f.items.push({ prod: '', med: '', c: '1', v: '', t: '' }); pin(); } }, 'Agregar otro producto');
  // El valor de cada uno y el total se calculan solos: se escribe cualquiera de los dos.
  const linea = (it, i) => { 
    const cv = campo('Valor c/u', it, 'v', { al: () => deUno(), a: { inputMode: 'numeric', placeholder: 'Lo pones tú' } }), ct = campo('Valor total', it, 't', { al: () => deTotal(), a: { inputMode: 'numeric' } });
    const pon = (c, k, n) => { it[k] = n ? String(n) : ''; c.querySelector('input').value = it[k]; };
    const deUno = () => { it.manda = 'v'; pon(ct, 't', num(it.c) * num(it.v)); sum(); }, deTotal = () => { it.manda = 't'; pon(cv, 'v', num(it.c) ? Math.round(num(it.t) / num(it.c)) : 0); sum(); };
    const unaMed = () => { const m = medidasDe(it.prod); if (!it.med && it.prod && E.catalogo.some(c => norm(c.n) === norm(it.prod)) && m.length === 1) med.poner(m[0]); };
    const med = combo('Medida', it, 'med', () => medidasDe(it.prod));
    const caja = h('fieldset', {}, combo('Producto', it, 'prod', paraVender, { al: unaMed, a: { placeholder: 'Toca para elegir' } }), h('div', { className: 'dos' }, med, campo('Cantidad', it, 'c', { al: () => it.manda === 't' ? deTotal() : deUno(), a: { inputMode: 'numeric' } })), h('div', { className: 'dos' }, cv, ct),
      f.items.length > 1 ? h('button', { className: 'txt', on: () => { f.items.splice(i, 1); pin(); } }, 'Quitar producto') : null); unaMed(); if (it.v && !it.t) deUno(); return caja; };
  const pin = () => { li.replaceChildren(...f.items.map(linea)); mas.hidden = f.items.length >= 12; sum(); };
  const ex = () => extra.replaceChildren(...f.tipo === 'fac' ? [h('label', {}, 'Fecha de la factura', h('input', { type: 'date', value: f.fecha, oninput: e => f.fecha = e.target.value })), chk('Ya está pagada', f, 'pagada'), f.dePedido ? null : chk('Mandar a producir lo que no esté pedido', f, 'producir'), h('small', {}, 'El número sale solo. El PDF queda en Drive y la deuda en Cuentas por cobrar.')].filter(Boolean) : [h('small', {}, 'La cotización no cuenta como deuda. Vale por 15 días.')]);
  const pd = () => datos.replaceChildren(campo('Teléfono (si quieres)', f, 'tel', { a: { inputMode: 'tel' } }), h('details', { open: !!(f.nit || f.ciudad || f.dir) }, h('summary', {}, 'NIT, ciudad y dirección'), campo('NIT o cédula', f, 'nit'), combo('Ciudad', f, 'ciudad', () => misClientes().map(c => c.ciudad)), campo('Dirección', f, 'dir')));
  let puesto = ''; const cli = () => { const c = elCliente(f.cliente), k = c ? norm(c.n) : ''; if (k === puesto) return; if (c || puesto) { for (const x of ['tel', 'nit', 'ciudad', 'dir']) f[x] = c?.[x] || ''; pd(); } puesto = k; };
  pin(); ex(); pd(); cli();
  abrirHoja('Nueva venta', dijiste(pre), elige('¿Qué vas a hacer?', f, 'tipo', [['cot', 'Cotización'], ['fac', 'Factura']], ex), campoCliente(f, cli), datos, li, mas, tt, extra, er,
    boton('Guardar', er, async () => { const items = f.items.map(i => ({ prod: i.prod.trim(), med: i.med.trim(), c: num(i.c), v: num(i.v), t: num(i.t) })); er.textContent = !f.cliente.trim() ? 'Falta el cliente.' : items.some(i => !i.prod || !i.c || !i.v) ? 'Completa producto, cantidad y valor.' : f.tipo === 'fac' && !f.fecha ? 'Falta la fecha.' : ''; if (er.textContent) return;
      const { tipo, cliente, tel, nit, ciudad, dir, fecha, pagada, producir } = f, manda = async igual => nuevoDoc((await mandar('doc', { tipo, cliente, tel, nit, ciudad, dir, fecha, pagada, producir, id, items, igual })).doc);
      try { await manda(); } catch (e) {
        if (e.codigo === 'hecha') mandar('estado').catch(() => {});
        if (e.codigo !== 'igual') throw e;
        er.replaceChildren(e.message + ' ¿Quieres hacer otra?', h('div', { className: 'acc' }, h('button', { on: () => { $('hoja').close(); mandar('estado').catch(() => {}); } }, 'No, ya está hecha'), h('button', { on: b => conEspera(b.currentTarget, er, () => manda(true)) }, 'Sí, hacer otra'))); er.scrollIntoView({ block: 'center' }); } })); }
// ---------- Lo que hace falta comprar ----------
const COSAS = ['Madera', 'Tela', 'Espuma', 'Pegante', 'Grapas', 'Tornillos', 'Resortes', 'Espejos'];
function bloqueCompras() { const l = E.compras || [], adm = puede('admin');
  return [h('button', { className: 'main claro', style: 'margin:22px 0 0', on: () => formFalta() }, adm ? 'Agregar algo por comprar' : 'Avisar que falta algo'),
    ...l.length ? [grupo('c', adm ? 'Por comprar' : 'Falta material', pill(String(l.length), 'mal'), l.map(c => h('li', {}, h('div', { className: 'row' }, h('b', {}, c.que), c.queda ? pill(c.queda, c.queda === 'Se acabó' ? 'mal' : 'esp') : null), h('small', {}, (c.quien === yo ? 'Lo agregaste tú' : 'Lo pidió ' + c.quien) + ' · ' + fecha(iso(new Date(c.ts)))), c.nota ? h('div', {}, h('small', {}, c.nota)) : null,
      h('div', { className: 'acc' }, adm ? h('button', { on: () => formComprado(c) }, 'Ya lo compré') : null, adm || c.quien === yo ? accion('Quitar', () => mandar('quitarFalta', { id: c.id }), true) : null))))] : []]; }
function formFalta(pre) { const f = { cosas: [], otra: '', queda: '', nota: '', ...pre }, id = nid(), er = error(), d = h('div', { className: 'chips' });
  const pin = () => d.replaceChildren(...unicos([...COSAS, ...f.cosas]).map(x => h('button', { type: 'button', 'aria-pressed': String(f.cosas.includes(x)), on: () => { f.cosas = f.cosas.includes(x) ? f.cosas.filter(y => y !== x) : [...f.cosas, x]; pin(); } }, x))); pin();
  abrirHoja(puede('admin') ? 'Agregar a la lista de compras' : '¿Qué hace falta?', dijiste(pre), h('p', { style: 'margin-bottom:12px' }, 'Toca todo lo que haga falta.'), d, campo('Otra cosa (si quieres)', f, 'otra', { a: { placeholder: 'Ej: hilo, tríplex, patas' } }), elige('¿Cuánto queda?', f, 'queda', [['Queda poco', 'Queda poco'], ['Se acabó', 'Se acabó']]), campo('Detalle (si quieres)', f, 'nota', { a: { placeholder: 'Ej: tela gris, 5 metros' } }), er,
    boton(puede('admin') ? 'Agregar' : 'Avisar a Harvey', er, async () => { const cosas = [...f.cosas, ...f.otra.split(',')].map(x => x.trim()).filter(Boolean); er.textContent = !cosas.length ? 'Elige qué hace falta.' : ''; if (er.textContent) return; await mandar('falta', { id, cosas, queda: f.queda, nota: f.nota.trim() }); $('hoja').close(); })); }
function formComprado(c) { const f = { v: '' }, er = error(); abrirHoja('Ya compré ' + c.que.toLowerCase(), campo('¿Cuánto costó? (si quieres)', f, 'v', { a: { inputMode: 'numeric' } }), h('small', {}, 'Si lo escribes, queda también en Gastos.'), er, boton('Guardar', er, async () => { await mandar('comprado', { id: c.id, v: num(f.v) }); $('hoja').close(); })); }

// ---------- Hablar: se dice una frase y se abre el formulario ya lleno. Nada se guarda sin revisarlo. ----------
const dijiste = p => p?.dijo ? h('p', { className: 'dijo' }, 'Revisa antes de guardar. Dijiste: “' + p.dijo + '”') : null;
const NUMS = Object.fromEntries('cero un dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince dieciseis diecisiete dieciocho diecinueve veinte veintiun veintidos veintitres veinticuatro veinticinco veintiseis veintisiete veintiocho veintinueve treinta'.split(' ').map((p, i) => [p, i]));
Object.assign(NUMS, { uno: 1, una: 1, veintiuno: 21, cuarenta: 40, cincuenta: 50, sesenta: 60, setenta: 70, ochenta: 80, noventa: 90, cien: 100, ciento: 100, doscientos: 200, trescientos: 300, cuatrocientos: 400, quinientos: 500, seiscientos: 600, setecientos: 700, ochocientos: 800, novecientos: 900 });
const MESES = 'enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre'.split(' '), SEMANA = 'domingo lunes martes miercoles jueves viernes sabado'.split(' ');
const mismaPalabra = (a, b) => a === b || a + 's' === b || a + 'es' === b || b + 's' === a || b + 'es' === a;
function entender(texto) {
  const T = texto.trim().split(/\s+/).map(o => o.replace(/^[^\p{L}\d]+|[^\p{L}\d]+$/gu, '')).filter(Boolean).map(o => ({ o, n: norm(o), ya: false })), r = { dijo: texto.trim() }, todo = ' ' + T.map(t => t.n).join(' ') + ' ';
  const gasta = (i, n) => T.slice(i, i + n).forEach(t => t.ya = true), dice = e => e.test(todo);
  // Busca palabras seguidas que no se hayan usado.
  const busca = (p, eq = (a, b) => a === b) => T.findIndex((_, i) => i + p.length <= T.length && p.every((x, j) => !T[i + j].ya && eq(T[i + j].n, x)));
  const toma = (frase, eq) => { const p = frase.split(' '), i = busca(p, eq); if (i < 0) return -1; gasta(i, p.length); return i; };
  // Fecha
  const pone = n => r.fecha = dia(n), enMes = (d, m) => { const h0 = new Date(), x = new Date(h0.getFullYear(), m ?? h0.getMonth(), d); if (iso(x) < dia(0)) m == null ? x.setMonth(x.getMonth() + 1) : x.setFullYear(x.getFullYear() + 1); r.fecha = iso(x); };
  const val = n => /^\d{1,2}$/.test(n) ? +n : NUMS[n] ?? NaN;
  if (toma('pasado manana') >= 0) pone(2); else if (toma('manana') >= 0) pone(1); else if (toma('hoy') >= 0) pone(0);
  else { const m = T.findIndex((t, i) => MESES.includes(t.n) && i > 1 && T[i - 1].n === 'de' && val(T[i - 2].n) > 0), s = T.findIndex(t => SEMANA.includes(t.n)), d = T.findIndex((t, i) => /^dias?$/.test(t.n) && i > 1 && T[i - 2].n === 'en' && val(T[i - 1].n) > 0), e = T.findIndex((t, i) => i > 1 && T[i - 1].n === 'el' && /^(para|entrega\w*)$/.test(T[i - 2].n) && val(t.n) > 0 && val(t.n) < 32);
    if (m > 0) { enMes(val(T[m - 2].n), MESES.indexOf(T[m].n)); gasta(m - 2, 3); } else if (s >= 0) { pone(((SEMANA.indexOf(T[s].n) - new Date().getDay() + 7) % 7) || 7); gasta(s, 1); } else if (d > 0) { pone(val(T[d - 1].n)); gasta(d - 2, 3); } else if (e > 0) { enMes(val(T[e].n)); gasta(e - 1, 2); } }
  if (r.fecha) T.forEach((t, i) => { if (t.ya && i && /^(el|este|proximo)$/.test(T[i - 1].n)) { T[i - 1].ya = true; if (i > 1 && T[i - 2].n === 'para') T[i - 2].ya = true; } else if (t.ya && i && T[i - 1].n === 'para') T[i - 1].ya = true; });
  // Producto: gana el que tenga más palabras dichas; si dos empatan, se deja para elegir.
  const NADA = /^(de|con|la|el|sin|y)$/, pts = E.catalogo.map(c => { const p = norm(c.n).split(' '), hay = p.filter(x => T.some(t => !t.ya && mismaPalabra(t.n, x))); return { c, p, hay: hay.filter(x => !NADA.test(x)).length, n: p.filter(x => !NADA.test(x)).length, sobra: p.length - hay.length }; }).filter(x => x.hay && (x.hay === x.n && !(x.p.includes('sin') && !T.some(t => t.n === 'sin')))).sort((a, b) => b.hay - a.hay || a.sobra - b.sobra);
  if (pts[0] && !(pts[1] && pts[1].hay === pts[0].hay && pts[1].sobra === pts[0].sobra)) { r.prod = pts[0].c.n; for (const x of pts[0].p) { const t = T.find(t => !t.ya && mismaPalabra(t.n, x)); if (t) t.ya = true; } }
  // Medida: "1.20", "uno veinte", "un metro con veinte", "2x2", "dos por dos"
  const P = { 0: ['cero', '00'], 20: ['veinte'], 40: ['cuarenta'], 60: ['sesenta'], 80: ['ochenta'], 90: ['noventa'], 50: ['cincuenta'], 30: ['treinta'], 10: ['diez'], 70: ['setenta'] };
  const formas = [];
  for (const m of medidasDe(r.prod || '')) { const k = /^(\d)\.(\d\d)$/.exec(m), x = norm(m).match(/^(\d) ?x ?(\d)$/), v = [norm(m), norm(m).replace('.', ',')];
    if (k) { v.push(k[1] + k[2], ...k[2][1] === '0' && k[2] !== '00' ? [k[1] + '.' + k[2][0], k[1] + ',' + k[2][0]] : []); for (const a of [k[1], ...k[1] === '1' ? ['uno', 'un', 'una'] : ['dos']]) { for (const b of [String(+k[2]), ...P[+k[2]] || []]) if (+k[2]) v.push(a + ' ' + b, a + ' con ' + b, a + ' metro ' + b, a + ' metro con ' + b, a + ' metros con ' + b); if (!+k[2]) v.push(a + ' metro'); } }
    if (x) v.push(x[1] + ' x ' + x[2], x[1] + ' por ' + x[2], 'dos por dos', 'dos x dos');
    v.forEach(y => formas.push([m, y.split(' ')])); }
  for (const [m, y] of formas.sort((a, b) => b[1].length - a[1].length)) { const i = busca(y); if (i < 0 || /^mil|^pesos/.test(T[i + y.length]?.n || '')) continue; gasta(i, y.length); r.med = m; break; }
  // Quién lo hace
  for (const n of E.taller) { const i = T.findIndex(t => !t.ya && t.n === norm(n)); if (i > 0 && (/^(a|que|haga|hace|hacer|asignado|asignale|asignalo|asigna)$/.test(T[i - 1].n) || !/^(para|de|cliente)$/.test(T[i - 1].n))) { r.resp = n; gasta(i, 1); break; } }
  // Cliente: primero los guardados; si no, lo que diga después de "para".
  const cl = misClientes().map(c => c.n).sort((a, b) => b.length - a.length);
  for (const c of cl) if (toma(norm(c)) >= 0) { r.cliente = c; break; }
  if (!r.cliente) for (const t of T) { if (t.ya || t.n.length < 4 || /^(casa|para|cama|combo|cliente|doña|dona|senor|senora)$/.test(t.n)) continue; const l = cl.filter(c => norm(c).split(' ').includes(t.n)); if (l.length === 1) { r.cliente = l[0]; t.ya = true; break; } }
  if (!r.cliente) { const i = T.findIndex((t, i) => !t.ya && /^(para|cliente)$/.test(t.n) && T[i + 1] && !T[i + 1].ya && !/^(el|la|los|las|un|una|que|entregar|cliente)$/.test(T[i + 1].n) && !(T[i + 1].n in NUMS) && !/^\d/.test(T[i + 1].n)); if (i >= 0) { const l = []; for (let j = i + 1; j < T.length && l.length < 4 && !T[j].ya && !/^(que|lo|para|de|y|a|con|en|por|un|una|el|debe|valor|cada|entrega\w*|tela|color)$/.test(T[j].n) && !/^\d/.test(T[j].n) && !(T[j].n in NUMS); j++) l.push(j); if (l.length) { r.cliente = l.map(j => T[j].o[0].toUpperCase() + T[j].o.slice(1)).join(' '); r.nuevo = true; gasta(i, l.length + 1); } } }
  // Números que quedan: los grandes son plata y el primero pequeño es la cantidad.
  const plata = [];
  for (let i = 0; i < T.length; i++) { let tot = 0, cur = 0, j = i, hay = false; const s = i; for (; j < T.length && !T[j].ya; j++) { const n = T[j].n.replace(/^\$/, '');
      if (/^\d{1,3}([.,]\d{3})+$/.test(n)) { cur += +n.replace(/[.,]/g, ''); hay = true; } else if (/^\d+$/.test(n)) { cur += +n; hay = true; } else if (n in NUMS) { cur += NUMS[n]; hay = true; } else if (n === 'mil') { tot += (cur || 1) * 1000; cur = 0; hay = true; } else if (/^mill?on(es)?$/.test(n)) { tot += (cur || 1) * 1e6; cur = 0; hay = true; } else if (n === 'medio' && hay && T[j - 1].n === 'y') tot += 5e5; else if (n === 'y' && hay && T[j + 1] && (T[j + 1].n in NUMS || T[j + 1].n === 'medio')) continue; else break; }
    if (!hay) continue; const v = tot + cur; if (v >= 1000) { plata.push(v); gasta(s, j - s); if (T[j]?.n === 'pesos') gasta(j, 1); } else if (!r.cant && v > 0 && v < 100 && !/^(en|numero)$/.test(T[s - 1]?.n || '')) { r.cant = String(v); gasta(s, j - s); } i = Math.max(i, j - 1); }
  if (plata.length) r.v = String(plata[0]);
  r.cosas = COSAS.filter(c => T.some(t => mismaPalabra(t.n, norm(c)) || (c === 'Pegante' && /^(pega|colbon|boxer)$/.test(t.n))));
  r.queda = dice(/ (acab\w+|no hay|no queda\w*|termin\w+) /) ? 'Se acabó' : dice(/ (poc[oa]s?|casi) /) ? 'Queda poco' : '';
  const deuda = r.cliente && (E.docs || []).some(d => saldo(d) && norm(d.cliente) === norm(r.cliente));
  r.tipo = dice(/ cotiza\w* /) ? 'cot' : dice(/ factura\w* /) ? 'fac' : dice(/ me (pago|pagaron|abono|abonaron|consigno|consignaron|transfirio|transfirieron) /) || deuda && dice(/ (pago|pagaron|abono|abonaron|consigno|transfirio) /) ? 'pago' : dice(/ (gaste|gasto|gastamos|gastos|compre|compramos|pague|pagamos) /) ? 'gasto' : dice(/ (falta|faltan|acab\w+|comprar|poc[oa]s?|necesit\w+|no hay|se termin\w+) /) && !r.prod ? 'falta' : r.v && !r.prod && !r.cliente ? 'gasto' : 'pedido';
  // Lo que sobra sirve para decir en qué se gastó o qué falta.
  const RUIDO = /^(gaste|gasto|gastamos|gastos|compre|compramos|comprar|pague|pagamos|hoy|en|de|del|la|el|los|las|un|una|unos|unas|por|y|a|se|me|nos|que|hay|no|queda|quedan|quedo|poco|poca|pocos|pocas|muy|ya|falta|faltan|acabo|acabaron|acabando|termino|terminaron|hace|hacen|necesito|necesitamos|anota|anotar|pesos|lo|le|para|tambien|casi|esta|estan)$/;
  const q = T.filter(t => !t.ya), a = q.findIndex(t => !RUIDO.test(t.n)), z = q.findLastIndex(t => !RUIDO.test(t.n)); r.que = a < 0 ? '' : q.slice(a, z + 1).map(t => t.o).join(' '); r.que = r.que && r.que[0].toUpperCase() + r.que.slice(1);
  r.gasto = dice(/ (transporte|flete|acarreo|gasolina|viaje|trasteo|envio) /) ? 'Transporte' : dice(/ (luz|agua|internet|arriendo|gas|recibo|servicios?) /) ? 'Servicios' : 'Material';
  return r;
}
const QUE_ES = [['pedido', 'Pedido'], ['gasto', 'Gasto'], ['falta', 'Compra'], ['cot', 'Cotización'], ['fac', 'Factura'], ['pago', 'Me pagaron']];
function llenarDe(r) { const p = { dijo: r.dijo }, item = { prod: r.prod || '', med: r.med || '', c: r.cant || '1', v: r.v || '', t: '' };
  if (r.tipo === 'pedido') return formPedido(null, r.cliente || '', { ...p, prod: item.prod, med: item.med, cant: item.c, resp: r.resp || '', entrega: r.fecha || dia(7) });
  if (r.tipo === 'gasto') return formGasto({ ...p, que: r.que, v: r.v || '', tipo: r.gasto });
  if (r.tipo === 'falta') { const suelta = !r.cosas.length; return formFalta({ ...p, cosas: r.cosas, otra: suelta ? r.que : '', queda: r.queda, nota: suelta || r.cosas.some(c => norm(c) === norm(r.que)) || r.que.split(' ').every(x => /^(y|de)$/.test(x) || r.cosas.some(c => mismaPalabra(norm(c), norm(x)))) ? '' : r.que }); }
  if (r.tipo === 'pago') { const x = { ...p, ...r.v ? { v: String(r.v) } : {} }; return r.cliente && debeDe(r.cliente).length ? pagoDe(debeDe(r.cliente)[0].cliente, null, x) : quienPago(x); }
  formDoc({ ...p, tipo: r.tipo, cliente: r.cliente || '', items: [item] }); }
// La hora en que le llega a Harvey el resumen del día.
const laHora = h => h === 12 ? '12 del día' : (h % 12 || 12) + (h < 12 ? ' de la mañana' : h < 19 ? ' de la tarde' : ' de la noche');
const lineaHora = () => E.hora == null ? null : h('div', { style: 'margin-top:12px' }, h('div', {}, E.hora < 0 ? 'No te llega el resumen diario.' : 'Todos los días, a eso de las ' + laHora(E.hora) + ', te llega el resumen del día al celular.'),
  E.hora >= 0 && !(conAvisos && Notification.permission === 'granted') ? h('small', {}, conAvisos ? 'Para que te llegue, activa los avisos.' : 'Para que te llegue, descarga la app en tu celular y activa los avisos.') : null,
  h('div', { className: 'acc' }, h('button', { on: formHora }, 'Cambiar la hora'), conAvisos && Notification.permission === 'default' && E.hora >= 0 ? h('button', { on: () => avisar(true) }, 'Activar avisos') : null));
function formHora() { const g = { h: E.hora }, er = error();
  abrirHoja('¿A qué hora quieres el resumen?', elige('Todos los días', g, 'h', [...[12, 17, 18, 19, 20, 21].map(x => [x, laHora(x)]), [-1, 'No quiero que me llegue']]), er, boton('Guardar', er, async () => { await mandar('horaResumen', { h: g.h }); $('hoja').close(); })); }
// Preguntas de Harvey sobre sus cuentas o sobre la app. Se contestan con lo que ya está en el celular, sin ningún servicio pago.
const DONDE = [ // palabras que lo identifican, qué se contesta, sección y botón que se señala
  [/factur|cotiza/, 'Haces una factura o cotización aquí', 'Escoges el cliente y pones el precio. Lo demás sale solo.', 'ventas', () => elBoton('Nueva cotización')],
  [/client/, 'Tus clientes están aquí', 'Puedes agregar uno, corregirlo o unir los repetidos.', 'ventas', () => elBoton('Clientes')],
  [/debe|deuda|cobr|abon|me pag/, 'Las deudas se manejan aquí', 'Escoges el cliente y escribes cuánto te dio. Para una deuda nueva, toca "Anotar una deuda".', 'ventas', () => elBoton('Registrar pago de un cliente')],
  [/gast/, 'Tus gastos se anotan aquí', 'Escribes en qué fue y cuánto.', 'pagos', () => elBoton('Anotar gasto') || elBoton('Agregar gasto')],
  [/compr|falta|material/, 'Lo que hay que comprar está aquí', 'Agregas lo que falta. También sale lo que piden los muchachos.', 'resumen', () => elBoton('Agregar algo por comprar')],
  [/compar|anterior|pasad|meses|antes/, 'Lo de antes está aquí', 'Escoges la semana o el mes, y con cuál lo quieres comparar.', 'pagos', () => elBoton('Ver semanas')],
  [/calendar|entreg/, 'Las entregas están en el calendario', 'Toca un día para ver qué se entrega. A los que no tienen fecha se la pones ahí.', 'calendario', () => uno('#c-mes')],
  [/pag|semana|muchach/, 'El pago de los muchachos está aquí', 'Sale cuánto ganó cada uno. Toca el nombre y, cuando le pagues, toca "Marcar como pagado".', 'pagos', () => uno('#a-cuerpo .grupo')],
  [/pedid|trabaj|produc|asign|mand/, 'Los trabajos se mandan aquí', 'Escribes qué hay que hacer y escoges quién lo hace. Le sale en su celular.', 'produccion', () => elBoton('Subir pedido')],
  [/hora|resumen|aviso|notific/, 'La hora del resumen se cambia aquí', 'Escoges a qué hora quieres que te llegue cada día.', 'resumen', () => uno('#a-avisos') || uno('#l-avisos')],
  [/perfil|cambi|persona|entrar/, 'Para que entre otra persona, toca aquí', 'Tu clave no se borra.', '', () => uno('#a-cambiar') || uno('#l-cambiar')],
  [/descarg|instal/, 'La app se descarga aquí', 'Sigue los dibujos que salen.', 'resumen', () => elBoton('Descargar la app')],
  [/histor|quien cambi|quien borr/, 'Lo que han cambiado está aquí', 'Dice quién lo hizo y cuándo.', 'resumen', () => elBoton('Ver historial')]];
function responder(texto) {
  const q = ' ' + norm(texto).replace(/[¿?¡!.,;:"]/g, ' ').replace(/\s+/g, ' ').trim() + ' ', dice = e => e.test(q);
  const donde = dice(/ (donde|como (hago|se|puedo|le|lo|la|anoto|mando|subo|pongo|busco|veo|encuentro|agrego|registro|envio|cambio|descargo|borro|corrijo|asigno)|para que sirve|que hago para|no encuentro|explicame|ensename|ayuda\w*) /);
  const pide = /¿|\?/.test(texto) || donde || dice(/ (cuanto|cuanta|cuantos|cuantas|quien|quienes|resumen|resumeme|que (hicieron|hizo|se hizo|falta|hay|tengo|tiene|sigue|paso|trabajos?|pedidos?|piezas)|como (voy|vamos|va|van)|dime|cual|cuales) /);
  if (!pide) return null;
  if (donde) { const d = DONDE.find(d => d[0].test(q)); if (d) return { t: d[1], x: [d[2]], tab: d[3], s: d[4], ver: 'Muéstrame' };
    return { t: 'Te muestro cómo se usa', x: ['La app te va señalando cada botón.'], todo: true, ver: 'Muéstrame' }; }
  const ay = dice(/ ayer /), sem = dice(/ semana /), mes = dice(/ mes /), pas = dice(/ (semana|mes) (pasad[ao]|anterior) /), D = (E.dias || [])[ay ? 1 : 0], cu = ay ? 'Ayer' : 'Hoy', ps = E.pedidos || [], pend = ps.filter(o => !listo(o)).sort(porEntrega), deben = (E.docs || []).filter(saldo), de = E.taller.find(n => q.includes(' ' + norm(n) + ' '));
  const linea = o => o.cant + ' × ' + o.prod + (o.med ? ' ' + o.med : '') + ' de ' + o.cliente + (o.resp ? ', lo hace ' + o.resp : '') + (o.entrega ? '. Entrega ' + fecha(o.entrega) : ''), pocos = l => l.length > 6 ? [...l.slice(0, 6), 'Y ' + (l.length - 6) + ' más.'] : l;
  const hechos = () => { if (sem || mes) { const a = (E.antes || {})[mes ? 'mes' : 'semana'] || {}, m = a[periodos(mes ? 'mes' : 'semana')[pas ? 1 : 0].k] || {}; return E.taller.filter(n => !de || n === de).map(n => n + ': ' + piezas((m[n] || [0])[0]) + ', ' + pesos((m[n] || [0, 0])[1])); }
    const l = (D?.taller || []).filter(t => !de || t.n === de); return l.length ? l.map(t => t.n + ': ' + piezas(t.piezas) + ', ' + pesos(t.valor)) : [(de || 'Los muchachos') + (de ? ' no ha' : ' no han') + ' registrado piezas ' + cu.toLowerCase() + '.']; };
  if (dice(/ (compr\w*|material|madera|tela|espuma|se acab\w+) /) && !dice(/ (gast\w+|pag\w+) /)) { const l = E.compras || []; return { t: l.length ? 'Hay que comprar' : 'No falta nada por comprar', x: pocos(l.map(c => c.que + (c.queda ? ' (' + c.queda.toLowerCase() + ')' : '') + (c.quien === yo ? '' : ', lo pidió ' + c.quien))), tab: 'resumen', s: () => elBoton('Agregar algo por comprar') }; }
  if ((sem || mes) && (pas || dice(/ (gano|ganaron|gana) /)) && !dice(/ (gaste|gasto|gastos|gastamos|gastado|pagaron|entro) /)) return { t: (pas ? sem ? 'La semana pasada' : 'El mes pasado' : sem ? 'Esta semana' : 'Este mes') + (de ? ' ' + de + ' hizo' : ' los muchachos hicieron'), x: hechos(), tab: 'pagos', s: () => elBoton('Ver semanas') };
  if (dice(/ (debo|les debo|le debo|pagarle|pagarles|que pagar) /) || dice(/ gano | ganaron | gana /)) { const l = cuentas().filter(c => !de || c.n === de); return { t: (de ? 'Le debes a ' + de : 'Les debes a los muchachos') + ' ' + pesos(l.reduce((s, c) => s + c.debe, 0)), x: de ? [] : l.map(c => c.n + ': ' + pesos(c.debe)), tab: 'pagos', s: () => uno('#a-cuerpo .grupo') }; }
  if (dice(/ (debe|deben|deuda|deudas|cobrar|sin pagar) /)) { const c = misClientes().map(c => c.n).sort((a, b) => b.length - a.length).find(c => q.includes(' ' + norm(c) + ' ')), m = new Map(); for (const d of deben) if (!c || norm(d.cliente) === norm(c)) { const k = norm(d.cliente), v = m.get(k) || { n: d.cliente, v: 0 }; v.v += saldo(d); m.set(k, v); }
    const l = [...m.values()].sort((a, b) => b.v - a.v), s = l.reduce((a, b) => a + b.v, 0); return { t: c ? s ? c + ' te debe ' + pesos(s) : c + ' no te debe nada' : s ? 'Te deben ' + pesos(s) : 'Nadie te debe', x: c ? [] : pocos(l.map(d => d.n + ': ' + pesos(d.v))), tab: 'ventas', s: () => uno('.porcli summary') }; }
  if (dice(/ (atrasad\w+|tarde|vencid\w+) /)) { const l = pend.filter(o => o.entrega && o.entrega < dia(0)); return { t: l.length ? 'Hay ' + l.length + (l.length === 1 ? ' atrasado' : ' atrasados') : 'Todo va a tiempo', x: pocos(l.map(linea)), tab: 'produccion', sub: 'atrasados', s: () => uno('.porcli summary') }; }
  if (dice(/ (pendient\w+|producir|por hacer|sigue|pedidos?|trabajos?|falta|faltan|entreg\w+|haciendo|para manana|para hoy|tiene) /)) { const ma = dice(/ manana /), hoy = dice(/ hoy /), l = pend.filter(o => (!de || o.resp === de) && (!ma || o.entrega === dia(1)) && (!hoy || o.entrega === dia(0))); return { t: l.length ? 'Falta' + (l.length === 1 ? '' : 'n') + ' ' + l.length + (l.length === 1 ? ' trabajo' : ' trabajos') + (ma ? ' para mañana' : hoy ? ' para hoy' : '') : 'No hay trabajos pendientes' + (ma ? ' para mañana' : hoy ? ' para hoy' : ''), x: pocos(l.map(linea)), tab: 'produccion', s: () => uno('.porcli summary') }; }
  if (dice(/ (gaste|gasto|gastos|gastamos|gastado) /) && !dice(/ (pagaron|hicieron) /)) { const P = mes || sem ? periodos(mes ? 'mes' : 'semana')[pas ? 1 : 0] : null, l = (E.gastos || []).filter(g => P ? g.fecha >= P.desde && g.fecha <= P.hasta : g.fecha === dia(ay ? -1 : 0)); return { t: (pas ? mes ? 'El mes pasado' : 'La semana pasada' : mes ? 'Este mes' : sem ? 'Esta semana' : cu) + ' gastaste ' + pesos(l.reduce((s, g) => s + g.v, 0)), x: pocos(l.map(g => g.que + ': ' + pesos(g.v))), tab: 'pagos' }; }
  if (dice(/ (hicieron|hizo|hecho|hicimos|registr\w+|terminaron|termino|piezas) /) && !dice(/ (resumen|gast\w+) /)) return { t: (sem ? 'Esta semana' : mes ? 'Este mes' : cu) + (de ? ' ' + de + ' hizo' : ' los muchachos hicieron'), x: hechos(), tab: 'resumen', s: () => uno('#c-dia') };
  if (dice(/ (pagaron|pago|entro|abonaron|recibi) /) && !dice(/ (resumen|gast\w+) /)) return D ? { t: cu + ' te pagaron ' + pesos(D.entro), x: D.pagado ? ['Y les pagaste a los muchachos ' + pesos(D.pagado) + '.'] : [], tab: 'resumen', s: () => uno('#c-dia') } : null;
  if (dice(/ (resumen|resumeme|como (voy|vamos|va|van)|que paso|mis cuentas|el dia|hoy|ayer) /) && D) return { t: 'Resumen de ' + cu.toLowerCase(), x: ['Gastaste ' + pesos(D.gasto) + '.', 'Te pagaron ' + pesos(D.entro) + '.', 'Les pagaste a los muchachos ' + pesos(D.pagado) + '.', ...hechos()], tab: 'resumen', s: () => uno('#c-dia') };
  return { t: 'Esa no la sé contestar', x: ['Sé de tus gastos, tus pagos, quién te debe, los trabajos, las compras y dónde está cada cosa en la app.'], no: true };
}
// Señala en la pantalla dónde está lo que se preguntó.
function mostrarDonde(r) { $('hoja').close(); if (r.todo) return tutorial(true); if (r.tab) irA(r.tab, r.sub); tabAntes = ''; pasos = [{ id: 'donde', ic: 'ok', s: r.s, t: r.ver ? r.t : 'Está aquí', x: r.ver ? r.x[0] : 'Aquí lo ves completo.' }]; paso = 0; vistos = []; if (pintarPaso()) { $('tuto').showModal(); $('t-omitir').hidden = true; senalar(); } }
function contestar(r, texto) { const voz = window.speechSynthesis; let dicho = null;
  const lee = () => { voz.cancel(); dicho = new SpeechSynthesisUtterance([r.t, ...r.x].join('. ').replace(/\$([\d.]*\d)/g, (_, n) => n.replace(/\./g, '') + ' pesos')); dicho.lang = 'es-CO'; voz.speak(dicho); };
  abrirHoja(r.t, h('p', { className: 'dijo' }, 'Preguntaste: “' + texto.trim() + '”'), h('ul', { className: 'li2', style: 'padding:0' }, r.x.map(l => h('li', {}, l))), r.no ? null : h('button', { className: 'main', on: () => { voz?.cancel(); mostrarDonde(r); } }, r.ver || 'Ver dónde está'), voz ? h('button', { className: 'main claro', style: 'margin-top:12px', on: lee }, 'Escuchar') : null, h('button', { className: 'txt', style: 'margin-top:14px', on: () => { voz?.cancel(); hablar(); } }, 'Preguntar otra cosa')); }
function hablar(antes) { const f = { t: typeof antes === 'string' ? antes : '', tipo: '' }, er = error(), que = h('div'), R = window.SpeechRecognition || window.webkitSpeechRecognition;
  const ta = h('textarea', { rows: 3, value: f.t, placeholder: 'Aquí sale lo que digas', 'aria-label': 'Lo que digas', oninput: () => { f.t = ta.value; f.tipo = ''; pin(); } });
  const bt = h('button', { className: 'main', on: () => { oye?.stop(); if (!f.t.trim()) { er.textContent = 'Primero di o escribe algo.'; return; } const p = responder(f.t); if (p) return contestar(p, f.t); const r = entender(f.t); llenarDe({ ...r, tipo: f.tipo || r.tipo }); } }, 'Llenar');
  const pin = () => { if (!f.t.trim()) return que.replaceChildren(); if (responder(f.t)) { bt.textContent = 'Preguntar'; return que.replaceChildren(); } bt.textContent = 'Llenar'; const o = { v: f.tipo || entender(f.t).tipo }; que.replaceChildren(elige('Se va a llenar como', o, 'v', QUE_ES, () => f.tipo = o.v)); };
  // En iPhone el navegador no deja usar bien el micrófono directo; ahí se habla con el del teclado.
  const directo = R && !/iPhone|iPad|Macintosh/.test(navigator.userAgent) && (!MARCO || document.featurePolicy?.allowsFeature('microphone')), pista = h('p', {}, directo ? 'Toca "Empezar a hablar" y di lo que necesitas.' : matchMedia('(pointer:coarse)').matches ? 'Toca el cuadro y luego el micrófono del teclado. Di lo que necesitas.' : 'Escribe lo que necesitas, como si lo dijeras.');
  let oye; const mic = directo ? h('button', { className: 'main claro', style: 'margin:0 0 12px', on: () => { if (oye) return oye.stop(); oye = new R(); oye.lang = 'es-CO'; oye.interimResults = true; const b = ta.value ? ta.value + ' ' : '';
    oye.onresult = e => { ta.value = b + [...e.results].map(x => x[0].transcript).join(''); ta.oninput(); }; oye.onerror = () => { pista.textContent = 'El micrófono no respondió. Usa el del teclado o escríbelo.'; }; oye.onend = () => { oye = null; mic.textContent = 'Empezar a hablar'; }; mic.textContent = 'Te escucho. Toca para parar'; oye.start(); } }, 'Empezar a hablar') : null;
  abrirHoja('Hablar', pista, mic, ta, que, er, bt,
    h('div', { className: 'lab' }, 'Puedes decir'), h('ul', { className: 'li2 ejem', style: 'padding:0' }, [['Una pregunta', '¿Cuánto gasté hoy?'], ['Otra pregunta', '¿Dónde hago una factura?'], ['Un pedido', 'Dos combos 3D de 1.40 para Carlos, que los haga Juan, para el viernes'], ['Un gasto', 'Gasté 50 mil en tela'], ['Algo por comprar', 'Queda poca madera y se acabó la espuma'], ['Una factura', 'Factura para Carlos, un somier de 1.20 a 400 mil'], ['Un pago', 'Carlos me pagó 200 mil']].map(([a, b]) => h('li', {}, h('b', {}, a), h('div', {}, '“' + b + '”')))));
  pin(); if (!directo) ta.focus(); }

// ---------- Clientes ----------
function verClientes() { const g = { q: '' }, l = h('div', { style: 'margin-top:14px' }), pin = () => { const q = norm(g.q), v = misClientes().filter(c => !q || norm(c.n).includes(q));
    l.replaceChildren(...v.length ? v.map(c => { const debe = (E.docs || []).filter(d => norm(d.cliente) === norm(c.n)).reduce((a, d) => a + saldo(d), 0), ped = (E.pedidos || []).filter(o => norm(o.cliente) === norm(c.n) && !listo(o)).length;
      const info = [c.tel, c.ciudad, ped ? ped + (ped === 1 ? ' pedido pendiente' : ' pedidos pendientes') : ''].filter(Boolean).join(' · ');
      return grupo('k', c.n, debe ? pill('Debe ' + pesos(debe), 'mal') : null, [h('li', {}, info ? h('small', {}, info) : null,
        h('div', { className: 'acc' }, puede('admin', 'facturas') ? h('button', { on: () => formDoc({ cliente: c.n }) }, 'Vender') : null, puede('admin', 'pedidos') ? h('button', { on: () => formPedido(null, c.n) }, 'Subir pedido') : null, puede('admin', 'facturas', 'pedidos') ? h('button', { on: () => formCliente(c) }, 'Editar') : null, h('button', { on: () => borrarCliente(c) }, 'Borrar cliente')))], !!q && v.length === 1); }) : [h('p', {}, 'No hay ningún cliente con ese nombre.')]); };
  pin(); abrirHoja('Clientes', h('button', { className: 'main', on: () => formCliente() }, 'Agregar cliente'), campo('Buscar', g, 'q', { al: pin }), l); }
function formCliente(c) { const f = { n: '', tel: '', nit: '', ciudad: '', dir: '', ...c }, er = error(), u = { con: '' }, eu = error(), todo = puede('admin', 'facturas');
  abrirHoja(c ? c.n : 'Nuevo cliente', c ? null : campo('Nombre', f, 'n'), ...todo ? [campo('Teléfono', f, 'tel', { a: { inputMode: 'tel' } }), campo('NIT o cédula', f, 'nit'), combo('Ciudad', f, 'ciudad', () => misClientes().map(x => x.ciudad)), campo('Dirección', f, 'dir')] : [], er,
    c && !todo ? null : boton('Guardar cliente', er, async () => { er.textContent = !f.n.trim() ? 'Escribe el nombre.' : !c && elCliente(f.n) ? 'Ese cliente ya está guardado como ' + elCliente(f.n).n + '.' : ''; if (er.textContent) return; await mandar('cliente', { n: f.n, tel: f.tel, nit: f.nit, ciudad: f.ciudad, dir: f.dir }); verClientes(); }),
    c && todo ? h('details', {}, h('summary', {}, '¿Está repetido con otro nombre?'), h('p', {}, 'Todo lo de ' + c.n + ' pasa a verse con el cliente que elijas.'), combo('Es el mismo que', u, 'con', () => misClientes().map(x => x.n).filter(n => n !== c.n)), eu, borrarBoton('Unir clientes', eu, async () => { const x = elCliente(u.con); if (!x || x.n === c.n) throw Error('Elige un cliente de la lista.'); await mandar('unirCliente', { n: c.n, con: x.n }); verClientes(); })) : null,
    c ? h('button', { className: 'txt', style: 'width:100%;margin-top:8px', on: () => borrarCliente(c) }, 'Borrar cliente') : null); }
// Borrar avisa qué pasa con lo suyo antes de hacerlo. Las facturas no se borran nunca desde aquí.
function borrarCliente(c, afuera) { const fin = () => afuera ? $('hoja').close() : verClientes(), er = error(), suyos = (E.pedidos || []).filter(o => norm(o.cliente) === norm(c.n)), n = suyos.length, docs = (E.docs || []).filter(d => norm(d.cliente) === norm(c.n)), debe = debenDe(docs), va = p => async () => { await mandar('quitarCliente', { n: c.n, pedidos: p }); fin(); };
  abrirHoja('¿Borrar a ' + c.n + '?', h('p', {}, 'Ya no va a salir en tu lista de clientes.'), n ? h('p', {}, 'Tiene ' + n + (n === 1 ? ' pedido' : ' pedidos') + ' en Producción.') : null, puede('facturas', 'cobros') ? h('p', {}, 'Si tiene pedidos, no se borran.') : null, puede('pedidos') ? h('p', {}, 'Si tiene facturas o deudas, no se borran.') : null, docs.length ? h('p', {}, 'Sus facturas no se borran.' + (debe ? ' Todavía debe ' + pesos(debe) + ' y esa deuda sigue anotada.' : '')) : null, er,
    ...n ? [boton('Borrar solo el cliente', er, va(false)), h('div', { style: 'height:12px' }), h('button', { className: 'main claro', on: e => conEspera(e.currentTarget, er, va(true)) }, 'Borrar también ' + (n === 1 ? 'su pedido' : 'sus ' + n + ' pedidos'))] : [boton('Sí, borrar', er, va(false))],
    h('button', { className: 'txt', style: 'width:100%;margin-top:8px', on: fin }, 'No borrar')); }
const botonClientes = () => h('button', { className: 'main claro', style: 'margin-top:12px', on: verClientes }, 'Clientes');
function formCuenta(d) { const f = d ? { cliente: d.cliente, num: d.num, fecha: d.fecha, v: String(d.valor), abono: '' } : { cliente: '', num: '', fecha: dia(0), v: '', abono: '' }, op = nid(), er = error();
  abrirHoja(d ? 'Editar cuenta' : 'Anotar una deuda', d ? null : h('p', {}, 'Para una deuda que no salió de una factura de la app.'), campoCliente(f), campo('Valor', f, 'v', { a: { inputMode: 'numeric' } }), h('div', { className: 'dos' }, campo('N.º (si quieres)', f, 'num'), h('label', {}, 'Fecha', h('input', { type: 'date', value: f.fecha || '', oninput: e => f.fecha = e.target.value }))), d ? null : campo('Ya abonó (si quieres)', f, 'abono', { a: { inputMode: 'numeric' } }), er,
    boton(d ? 'Guardar cambios' : 'Guardar deuda', er, async () => { er.textContent = !f.cliente.trim() ? 'Falta el cliente.' : !num(f.v) ? 'Falta el valor.' : ''; if (er.textContent) return; await mandar('cuenta', { id: d?.id, op, cliente: f.cliente, num: f.num, fecha: f.fecha, v: num(f.v), abono: num(f.abono) }); $('hoja').close(); })); }
function convertir(d) { const f = { producir: true }, er = error(); abrirHoja('Convertir en factura', h('p', {}, d.cliente + ' aceptó la cotización ' + d.num + ' por ' + pesos(d.valor) + '. Quedará como deuda hasta que registres el pago.'), chk('Mandar a producir lo que no esté pedido', f, 'producir'), er,
  boton('Convertir', er, async () => nuevoDoc((await mandar('convertir', { id: d.id, producir: f.producir })).doc))); }
// Un pago puede ir a todo lo que debe el cliente (primero lo más viejo) o a una sola factura.
const debeDe = n => (E.docs || []).filter(d => saldo(d) && norm(d.cliente) === norm(n)).reverse().sort((a, b) => (a.fecha || '') < (b.fecha || '') ? -1 : (a.fecha || '') > (b.fecha || '') ? 1 : 0);
const cual = x => nombreDoc(x) + (x.fecha ? ' del ' + corta(x.fecha) : '');
function quienPago(pre) { const l = porCliente((E.docs || []).filter(saldo)).map(g => ({ n: g[0].cliente, v: debenDe(g) })).sort((a, b) => a.n.localeCompare(b.n, 'es')), ul = h('ul', { className: 'li2 deudores', style: 'padding:0' });
  const fila = (n, m) => h('li', {}, h('button', { on: () => pagoDe(n, null, pre) }, h('b', { className: 'cli' }, n), m));
  const pin = t => { const q = norm(t), x = [...l.filter(c => norm(c.n).includes(q)).map(c => fila(c.n, pill('Debe ' + pesos(c.v), 'mal'))), ...q ? misClientes().filter(c => norm(c.n).includes(q) && !l.some(y => norm(y.n) === norm(c.n))).map(c => fila(c.n, pill('Al día', 'bien'))) : []]; ul.replaceChildren(...x.length ? x : [h('li', {}, q ? 'No hay un cliente con ese nombre.' : 'Nadie te debe.')]); };
  pin(''); abrirHoja('¿Quién te pagó?', dijiste(pre), h('input', { type: 'text', placeholder: 'Buscar cliente', 'aria-label': 'Buscar cliente', oninput: e => pin(e.target.value) }), ul); }
function pagoDe(n, d, pre) { const l = debeDe(n), f = { v: '', id: d ? d.id : l.length === 1 ? l[0].id : '', ...pre }, op = nid(), er = error(), av = h('div', { className: 'reparto', 'aria-live': 'polite' }), eg = h('div', {});
  if (!l.length) return abrirHoja('Registrar pago', dijiste(pre), h('p', {}, n + ' está al día. No debe nada.'));
  const van = () => f.id ? l.filter(x => x.id === f.id) : l, debe = () => debenDe(van());
  const inp = h('input', { type: 'text', inputMode: 'numeric', placeholder: 'Ej: 200000', value: f.v, oninput: e => { f.v = e.target.value; er.textContent = ''; ver2(); } });
  const ver2 = () => { const v = num(f.v), t = debe(); let q = v; todo.textContent = 'Pagó todo: ' + pesos(t);
    av.replaceChildren(...!v || v > t ? [] : [h('ul', { className: 'card li2' }, ...van().map(x => { const y = Math.min(q, saldo(x)); q -= y; return y ? h('li', { className: 'row' }, h('span', {}, cual(x)), h('b', {}, y === saldo(x) ? 'Queda pagada' : 'Queda debiendo ' + pesos(saldo(x) - y))) : null; })), h('p', {}, v === debenDe(l) ? n + ' queda al día.' : n + ' queda debiendo ' + pesos(debenDe(l) - v) + ' en total.')]); };
  const todo = h('button', { type: 'button', on: () => { inp.value = f.v = String(debe()); er.textContent = ''; ver2(); } });
  // Todo junto, o una sola: la lista de facturas sale solo si se pide.
  if (l.length > 1) { const m = { una: !!f.id }, cuales = h('select', { 'aria-label': 'Cuál factura', onchange: e => { f.id = e.target.value; er.textContent = ''; ver2(); } }, l.map(x => h('option', { value: x.id, selected: x.id === f.id }, cual(x) + ': debe ' + pesos(saldo(x)))));
    const pon = () => { cuales.hidden = !m.una; f.id = m.una ? cuales.value : ''; er.textContent = ''; };
    eg.append(elige('¿Qué está pagando?', m, 'una', [[false, 'Lo que debe en total'], [true, 'Una sola factura']], () => { pon(); ver2(); }), cuales); pon(); }
  abrirHoja('Registrar pago', dijiste(pre), h('p', {}, h('b', { className: 'cli' }, n), ' debe ' + pesos(debenDe(l)) + (l.length > 1 ? ' en ' + l.length + ' facturas o cuentas.' : '.')), eg, h('label', {}, '¿Cuánto pagó?', inp), h('div', { className: 'acc', style: 'margin:10px 0' }, todo), av, er,
    boton('Guardar pago', er, async () => { const v = num(f.v); er.textContent = !v ? 'Escribe cuánto pagó.' : v > debe() ? 'Es más de lo que debe. Debe ' + pesos(debe()) + '.' : ''; if (er.textContent) return; await mandar('abonar', { ...(f.id ? { id: f.id } : { cliente: n }), v, op }); $('hoja').close(); })); ver2(); }
function verDoc(d) { const n = nombreDoc(d), er = error(), t = num(d.tel) ? String(num(d.tel)) : '', tel = t.length === 10 ? '57' + t : t.length > 10 ? t : '';
  const txt = 'Hola, ' + d.cliente + '. Te comparto la ' + n.toLowerCase() + ' de Casa Nube:\n' + d.items.map(i => '- ' + i.c + ' x ' + i.prod + ' ' + i.med + ': ' + pesos(totalDe(i))).join('\n') + '\nTotal: ' + pesos(d.valor) + (d.tipo === 'cot' ? '\nVálida hasta el ' + fecha(d.vence) : saldo(d) ? '\nSaldo: ' + pesos(saldo(d)) : '\nPagada. ¡Gracias!');
  const wa = h('a', { className: 'main wa', href: 'https://wa.me/' + tel + '?text=' + encodeURIComponent(txt), target: '_blank', rel: 'noopener' }, 'Enviar mensaje por WhatsApp');
  // El PDF se alista antes: el celular solo deja compartir justo después de un toque.
  const pb = d.pdf ? h('button', { className: 'main', disabled: true }, 'Preparando el PDF…') : null, env = h('button', { className: 'main wa', hidden: true, style: 'margin-top:12px' }, 'Enviar PDF por WhatsApp'), en = h('p', { hidden: true, style: 'margin:8px 0 0' }, 'También está guardada en tu Drive.');
  if (pb) { wa.className = 'main claro'; api(yo, 'pdf', { id: d.id }).then(r => { const b = Uint8Array.from(atob(r.pdf), c => c.charCodeAt(0)), a = new File([b], r.nombre, { type: 'application/pdf' }), s = !MARCO && navigator.canShare?.({ files: [a] });
    pb.disabled = false; pb.textContent = 'Descargar PDF'; en.hidden = d.tipo !== 'fac'; env.hidden = !s; env.onclick = () => navigator.share({ files: [a], text: n + ' de Casa Nube' }).catch(() => {}); pb.onclick = () => { const u = URL.createObjectURL(a); h('a', { href: u, download: r.nombre }).click(); setTimeout(() => URL.revokeObjectURL(u), 9e3); }; }).catch(e => { pb.textContent = 'PDF no disponible'; er.textContent = e.message; }); }
  abrirHoja(n, h('div', { className: 'hojadoc' }, h('div', { className: 'cab' }, h('img', { src: document.querySelector('#s-quien header img').src, alt: 'Casa Nube', width: 150 }), h('span', {}, n)),
    h('p', {}, h('b', {}, d.cliente), h('br'), h('small', {}, 'Fecha: ' + fecha(d.fecha) + (d.tipo === 'cot' ? ' · Válida hasta: ' + fecha(d.vence) : ''))),
    h('ul', {}, d.items.map(i => h('li', { className: 'row' }, h('span', {}, i.c + ' × ' + i.prod + ' ' + i.med), h('b', {}, pesos(totalDe(i)))))), h('div', { className: 'tot' }, 'Total ' + pesos(d.valor)), d.tipo === 'fac' ? h('small', {}, saldo(d) ? 'Saldo pendiente: ' + pesos(saldo(d)) : 'Pagada') : null),
    pb, en, env, d.items.length ? wa : null, er,
    d.conPagos && puede('admin', 'cobros') ? borrarBoton('Deshacer el último pago' + (d.ultimo ? ' de ' + pesos(d.ultimo.v) : ''), er, async () => { await mandar('deshacerAbono', { id: d.id, op: d.ultimo?.op }); $('hoja').close(); }) : null,
    d.manual && puede('admin', 'cobros') ? h('button', { className: 'txt', style: 'width:100%', on: () => formCuenta(d) }, 'Editar cuenta') : null,
    puede('admin', 'facturas') || (d.manual && puede('cobros')) ? borrarBoton(d.tipo === 'cot' ? 'Borrar cotización' : d.manual ? 'Borrar cuenta' : 'Anular factura', er, async () => { await mandar('anularDoc', { id: d.id }); $('hoja').close(); }) : null); }

// ---------- Avisos en el celular ----------
const conAvisos = !MARCO && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const suscripcion = async () => { try { return conAvisos ? await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription() : null; } catch (e) { return null; } };
async function avisar(ya) {
  if (!conAvisos || !yo || !E?.avisos || $('tuto').open || $('instala').open || $('avisa').open || Notification.permission === 'denied') return;
  if (Notification.permission === 'granted') return suscribir().catch(() => {});
  if (ya !== true && Date.now() - (await leer('kv', 'avisos-luego') || 0) < 6048e5) return;
  $('v-txt').textContent = E.rol === 'admin' ? 'Tu celular suena cuando terminen un trabajo o cuando uno se atrase. Toca "Sí, avísame" y después esto:' : 'Tu celular suena cuando te manden un trabajo o cuando ya casi haya que entregarlo. Toca "Sí, avísame" y después esto:';
  $('v-dib').innerHTML = `<svg viewBox="0 0 280 90" aria-hidden="true">${caja(8, 4, 264, 82, 16)}${letra('No permitir', 78, 45, 's m')}${caja(146, 18, 114, 54, 22, 'aro')}${letra('Permitir', 203, 45, 'f m')}</svg>`;
  $('v-err').textContent = ''; $('avisa').showModal();
}
async function suscribir() {
  const quien = yo, r = await navigator.serviceWorker.ready, clave = Uint8Array.from(atob(E.avisos.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  const s = await r.pushManager.getSubscription() || await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: clave });
  if (await leer('kv', 'aviso-' + quien) === s.endpoint) return;
  await api(quien, 'suscribir', { destino: s.endpoint });
  if (!await leer('kv', 'visto-' + quien)) await poner('kv', 'visto-' + quien, Date.now());
  await poner('kv', 'aviso-' + quien, s.endpoint);
}
$('v-si').onclick = async () => { try { if (await Notification.requestPermission() === 'granted') await suscribir(); $('avisa').close(); } catch (e) { $('v-err').textContent = 'No se pudieron activar. Intenta más tarde.'; } };
$('v-no').onclick = () => $('avisa').close(); $('avisa').onclose = () => poner('kv', 'avisos-luego', Date.now());

// ---------- Instalar en el celular ----------
let instalar = null;
const instalada = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); instalar = e; ofrecer(); });
addEventListener('appinstalled', () => { instalar = null; poner('kv', 'instalada', true); $('instala').close(); });
const IOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (/macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1), ANDROID = /android/i.test(navigator.userAgent);
// Cada paso dibuja la parte de la pantalla que se ve en ese momento, con un aro en lo que hay que tocar.
const D_COMP = 'M12 15V3.5M8 7l4-4 4 4M7 10H5.5v10.5h13V10H17', D_MAS = 'M5 4h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM12 8.5v7M8.5 12h7', D_BAJA = 'M12 4v11M7.5 11l4.5 4.5 4.5-4.5M5 20h14', D_ATRAS = 'M14.5 5l-7 7 7 7', D_SIG = 'M9.5 5l7 7-7 7', D_LIBRO = 'M12 6v14M12 6C9 4 6 4 3 5v13c3-1 6-1 9 2 3-3 6-3 9-2V5c-3-1-6-1-9 1', D_CUAD = 'M8 8h12v12H8zM4 16V4h12';
const trazo = (d, x, y, c = 'g') => `<path class="${c}" d="${d}" transform="translate(${x - 12} ${y - 12})"/>`, letra = (t, x, y, c = '') => `<text class="${c}" x="${x}" y="${y + 5}">${t}</text>`, caja = (x, y, w, a, r = 12, c = 'c') => `<rect class="${c}" x="${x}" y="${y}" width="${w}" height="${a}" rx="${r}"/>`;
const tres = (x, y, v) => [-7, 0, 7].map(k => `<circle class="p" cx="${v ? x : x + k}" cy="${v ? y + k : y}" r="2.6"/>`).join(''), aro = (x, y, w = 46, a = 46) => caja(x - w / 2, y - a / 2, w, a, 23, 'aro');
const pantalla = (arriba, s) => `<svg viewBox="0 0 280 132" aria-hidden="true"><path class="t" d="${arriba ? 'M8 134V28A22 22 0 0 1 30 6H250A22 22 0 0 1 272 28V134' : 'M8-2V104A22 22 0 0 0 30 126H250A22 22 0 0 0 272 104V-2'}"/>${s}</svg>`;
const menu = (t, d, x, dx, y, dy) => `<svg viewBox="0 0 280 132" aria-hidden="true">${caja(8, 4, 264, 124, 16)}${x ? trazo(dx, 40, 22, 'g v') + letra(x, 66, 22, 'v') : caja(66, 18, 110, 9, 4, 'n')}${caja(14, 40, 252, 52, 14, 'aro')}${trazo(d, 40, 66)}${letra(t, 66, 66, 'f')}${y ? trazo(dy, 40, 110, 'g v') + letra(y, 66, 110, 'v') : caja(66, 106, 90, 9, 4, 'n')}</svg>`;
// La fila de botones redondos de la hoja de compartir. "Ver más" abre el resto de la lista.
const D_MARCA = 'M7 4h10v16l-5-5-5 5z', D_BUSCA = 'M18 11V4H6v16h6M9 8h6M9 12h3M15.5 13a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5M17.5 17.5l2.5 2.5';
const redondos = `<svg viewBox="0 0 280 132" aria-hidden="true">${caja(8, 4, 264, 124, 16)}${[[D_CUAD, 44, 'Copiar'], [D_MARCA, 108, ''], ['M3 14a3 3 0 1 0 6 0 3 3 0 1 0-6 0M15 14a3 3 0 1 0 6 0 3 3 0 1 0-6 0M9 14c1-2 5-2 6 0', 170, '']].map(([d, x, t]) => `<circle class="n" cx="${x}" cy="54" r="24"/>${trazo(d, x, 54, 'g v')}${letra(t, x, 96, 's m')}`).join('')}<circle class="n" cx="232" cy="54" r="24"/>${trazo('M6 9.5l6 6 6-6', 232, 54)}${letra('Ver más', 232, 96, 'f m c14')}${caja(194, 22, 74, 90, 20, 'aro')}</svg>`;
const fin = (t, b) => `<svg viewBox="0 0 280 132" aria-hidden="true">${caja(8, 4, 264, 124, 16)}${letra(t, 24, 34, 's')}${caja(174, 12, 90, 44, 22, 'aro')}${letra(b, 219, 34, 'f m')}<image href="icono-192.png" x="24" y="68" width="44" height="44"/>${letra('Casa Nube', 80, 90, 'f')}</svg>`;
const COMPARTE = ['Toca "Compartir"', '', menu('Compartir', D_COMP, '', '', 'Agregar a Marcadores', D_MARCA)], INICIO = [['Baja y toca "Ver más"', '', redondos], ['Baja y toca "Agregar a Inicio"', '', menu('Agregar a Inicio', D_MAS, 'Buscar en la página', D_BUSCA)]], AGREGAR = ['Toca "Agregar"', '', fin('Agregar a Inicio', 'Agregar')];
const GUIA = {
  // Safari nuevo: compartir queda dentro del botón de rayitas o, en otros iPhone, de los tres puntos.
  rayas: [['Toca aquí, abajo', '', pantalla(0, `<circle class="c" cx="40" cy="92" r="19"/>${trazo(D_ATRAS, 40, 92)}${caja(68, 73, 144, 38, 19)}${trazo('M4 7h16M4 12h16M4 17h10', 90, 92)}${letra('casanube', 146, 92, 'm s')}${trazo('M18.5 12a6.5 6.5 0 1 1-2-4.700M16.500 3v4.500H12', 194, 92, 'g v')}<circle class="c" cx="240" cy="92" r="19"/>${trazo(D_CUAD, 240, 92)}${aro(90, 92)}`)], COMPARTE, ...INICIO, AGREGAR],
  nuevo: [['Toca aquí, abajo', '', pantalla(0, `<circle class="c" cx="40" cy="92" r="19"/>${trazo(D_ATRAS, 40, 92)}${caja(68, 73, 144, 38, 19)}${letra('casanube', 140, 92, 'm s')}<circle class="c" cx="240" cy="92" r="19"/>${tres(240, 92)}${aro(240, 92)}`)], COMPARTE, ...INICIO, AGREGAR],
  // Safari con la barra de siempre.
  barra: [['Toca aquí, abajo', '', pantalla(0, `${caja(26, 14, 228, 34, 12)}${letra('casanube', 140, 31, 'm s')}${trazo(D_ATRAS, 38, 88)}${trazo(D_SIG, 86, 88)}${trazo(D_COMP, 140, 87)}${trazo(D_LIBRO, 194, 88)}${trazo(D_CUAD, 242, 88)}${aro(140, 87)}`)], ...INICIO, AGREGAR],
  // Chrome en iPhone: está arriba, junto a la dirección.
  chrome: [['Toca aquí, arriba', '', pantalla(1, `${caja(24, 34, 232, 46, 23)}${letra('casanube', 128, 57, 'm s')}${trazo(D_COMP, 232, 56)}${aro(232, 57)}`)], ...INICIO, AGREGAR],
  android: [['Toca aquí, arriba', '', pantalla(1, `${caja(24, 36, 188, 42, 21)}${letra('casanube', 118, 57, 'm s')}${tres(238, 57, 1)}${aro(238, 57)}`)], ['Toca "Instalar app"', 'También puede decir "Agregar a pantalla principal".', menu('Instalar app', D_BAJA)], ['Toca "Instalar"', '', fin('Instalar app', 'Instalar')]],
  pc: [['Toca aquí, arriba a la derecha', '', `<svg viewBox="0 0 280 132" aria-hidden="true">${caja(8, 4, 264, 140, 14)}${caja(24, 34, 206, 46, 23, 'n')}${letra('casanube', 44, 57, 's')}${trazo('M20 13v4H4V5h8M9 21h6M17 3v7M14 7.5l3 3 3-3', 204, 57)}${tres(252, 57, 1)}${aro(204, 57)}</svg>`], ['Toca "Instalar"', '', fin('Instalar app', 'Instalar')]] };
let modo = 0;
// La primera opción es la que corresponde a este navegador; el botón del final pasa a la siguiente.
const formas = () => { const u = navigator.userAgent, v = +(u.match(/Version\/(\d+)/) || [])[1]; return !IOS ? [ANDROID ? 'android' : 'pc'] : /CriOS|EdgiOS|FxiOS/.test(u) ? ['chrome', 'rayas', 'barra', 'nuevo'] : v >= 26 ? ['rayas', 'nuevo', 'barra', 'chrome'] : ['barra', 'rayas', 'nuevo', 'chrome']; };
function pintarGuia() {
  const f = formas(), cambiar = f.length > 1 ? h('button', { type: 'button', className: 'otro', onclick: () => { modo++; pintarGuia(); $('instala').scrollTop = 0; } }, 'No me aparece así') : null;
  $('i-pasos').replaceChildren(...GUIA[f[modo % f.length]].map(([t, x, s]) => h('li', {}, h('b', {}, t), x ? h('small', {}, x) : null, h('div', { className: 'muestra', innerHTML: s }))),
    h('li', {}, h('b', {}, 'Listo. Entra siempre por aquí'), h('small', {}, 'Queda junto a tus otras apps, como WhatsApp.'), h('div', { className: 'icono' }, h('img', { src: 'icono-192.png', alt: 'Ícono de Casa Nube' }), h('small', {}, 'Casa Nube'))), cambiar ? h('li', { className: 'final' }, cambiar) : '');
}
const CEL = IOS || ANDROID, sePuede = () => !instalada() && (CEL || MARCO || VINO || !!instalar);
function guiaInstalar() {
  if ($('instala').open) return;
  const boton = MARCO || !!instalar;
  $('i-tit').textContent = 'Descarga la app en tu ' + (CEL ? 'celular' : 'computador');
  $('i-pasos').hidden = boton; $('i-si').hidden = !boton; $('i-si').textContent = 'Descargar'; $('i-no').textContent = boton ? 'Ahora no' : 'Entendido';
  if (!boton) { modo = 0; pintarGuia(); }
  $('i-txt').textContent = (instalar ? 'Toca Descargar y luego Instalar. Es gratis y abre más rápido.' : MARCO ? 'Es gratis. Toca Descargar y sigue los dibujos.' : 'Es gratis. Sigue los dibujos y toca lo que está en naranja.') + (CEL ? '' : ' Para tenerla en el celular, abre este mismo link allá.');
  $('instala').showModal(); $('instala').scrollTop = 0;
}
async function ofrecer() {
  for (const b of document.querySelectorAll('.bajar')) { b.hidden = !sePuede(); b.onclick = guiaInstalar; }
  if (PIDE && !instalada()) { if (!CEL && !instalar) await new Promise(r => setTimeout(r, 3000)); if (PIDE) { PIDE = false; return guiaInstalar(); } }
  if (!sePuede() || (!CEL && MARCO) || $('hoja').open || $('tuto').open || (!instalar && await leer('kv', 'instalada'))) return;
  if (Date.now() - (await leer('kv', 'instalar-luego') || 0) < 864e5) return;
  // En Android el botón de instalar tarda un poco en estar listo.
  if (ANDROID && !MARCO && !instalar) { await new Promise(r => setTimeout(r, 5000)); if (instalar || yo || $('hoja').open) return; }
  guiaInstalar();
}
$('i-si').onclick = async () => { if (MARCO) { window.open(location.href + '&i=1', '_blank', 'noopener'); return $('instala').close(); } const e = instalar; instalar = null; $('instala').close(); e?.prompt(); };
$('i-no').onclick = () => $('instala').close(); $('instala').onclose = () => { if (!instalada()) poner('kv', 'instalar-luego', Date.now()); avisar(); };

// La app se actualiza sola: al abrirla o volver a ella busca la versión nueva y la carga cuando nadie está llenando nada.
let nueva = false;
async function renovar() {
  if (!nueva || enviando || !$('s-form').hidden || document.querySelector('dialog[open]') || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) return;
  nueva = false; try { if (yo) sessionStorage.setItem('seguir', yo); } catch (e) {} location.reload();
}
if ('serviceWorker' in navigator) {
  const habia = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (habia) { nueva = true; renovar(); } });
  navigator.serviceWorker.register('sw.js').then(r => document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') r.update().catch(() => {}); })).catch(() => {});
  setInterval(renovar, 3000);
}
// El manifiesto se pone cuando ya se sabe la dirección: sw.js la agrega al inicio del ícono. En iPhone no hace falta, el ícono abre el link tal como está.
async function manifiesto() {
  if (MARCO || IOS || !('serviceWorker' in navigator)) return;
  await navigator.serviceWorker.ready;
  if (!navigator.serviceWorker.controller) await new Promise(r => { navigator.serviceWorker.addEventListener('controllerchange', r, { once: true }); setTimeout(r, 4000); });
  document.head.append(h('link', { rel: 'manifest', href: 'manifest.webmanifest' + location.search }));
}
abrir().then(async () => { navigator.storage?.persist?.().catch(() => {});
  if (!await direccion()) { ver('quien'); $('pregunta').textContent = 'Hay que instalarla otra vez'; $('agregar').hidden = true; $('nota').textContent = 'Borra este ícono, entra por el link de siempre y toca "Descargar la app".'; return; }
  manifiesto();
  const m = await perfiles(); let sigue = null; try { sigue = sessionStorage.getItem('seguir'); sessionStorage.removeItem('seguir'); } catch (e) {}
  if (m.length === 1 || m.includes(sigue)) await entrar(m.includes(sigue) ? sigue : m[0]); else await elegir(false); ofrecer(); });
