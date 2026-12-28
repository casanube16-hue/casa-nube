// App para celular de Casa Nube. Los datos viven en Google; aquí solo se guarda una copia y lo que falta por enviar.
const $ = i => document.getElementById(i), pesos = n => '$' + Math.round(n).toLocaleString('es-CO');
const h = (t, p, ...c) => { const e = document.createElement(t); for (const k in p || {}) k === 'on' ? e.onclick = p.on : k in e && k !== 'list' ? e[k] = p[k] : e.setAttribute(k, p[k]); e.append(...c.flat().filter(x => x != null && x !== false)); return e; };
const icono = n => { const N = 'http://www.w3.org/2000/svg', s = document.createElementNS(N, 'svg'), u = document.createElementNS(N, 'use'); s.setAttribute('class', 'ic'); s.setAttribute('aria-hidden', 'true'); u.setAttribute('href', '#i-' + n); s.append(u); return s; };
const norm = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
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
let API_URL = '';
async function direccion() {
  const m = /^(?:#|\?c=)([\w-]{40,120})$/.exec(location.hash || location.search);
  if (m) await poner('kv', 'conexion', m[1]);
  const id = m ? m[1] : await leer('kv', 'conexion');
  if (id) { API_URL = 'https://script.google.com/macros/s/' + id + '/exec'; history.replaceState(null, '', './?c=' + id); }
  return !!id;
}
class SinRed extends Error {}
async function api(quien, accion, datos) {
  let r;
  try {
    const c = new AbortController(), t = setTimeout(() => c.abort(), 90000);
    // Sin encabezados propios: así Google acepta el envío desde otra página.
    const q = await fetch(API_URL, { method: 'POST', body: JSON.stringify({ llave: quien ? await leer('kv', 'llave-' + quien) : '', accion, datos }), signal: c.signal });
    r = await q.json(); clearTimeout(t);
  } catch (e) { throw new SinRed('No hay internet. Intenta cuando vuelva.'); }
  if (!r.ok) { const e = Error(r.error || 'No se pudo guardar.'); e.codigo = r.codigo; throw e; }
  if (r.estado) { await poner('kv', 'estado-' + r.estado.perfil, r.estado); if (r.estado.perfil === yo) E = r.estado; }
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
  const i = h('img', { alt: 'Foto de ' + p.prod, className: clase || '', src: 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg"/%3E' }); i.onclick = () => abrirHoja(p.prod + ' ' + p.med, h('img', { src: i.src, alt: i.alt, style: 'width:100%;border-radius:14px' })); return verFoto(i, p.id, { id: p.id }); };
const referencia = o => { const i = h('img', { alt: 'Referencia de ' + o.prod, style: 'width:100%;border-radius:14px;min-height:120px' }); abrirHoja('Foto de referencia', i); verFoto(i, 'ref' + o.id, { pedido: o.id }); };

const ver = s => { for (const x of ['quien', 'casa', 'form', 'admin']) $('s-' + x).hidden = x !== s; scrollTo(0, 0); };
async function pintar() { if (!yo || !E) return; if (esTaller()) return pintarTaller(); if (!$('a-cuerpo').contains(document.activeElement) || document.activeElement.tagName !== 'INPUT') return pintarPanel(); }

// ---------- Pantalla de los muchachos ----------
async function pintarTaller() {
  const c = (await cola()).filter(x => x.quien === yo), borradas = new Set(c.filter(x => x.accion === 'borrarPieza').map(x => x.datos.id));
  const porEnviar = c.filter(x => x.accion === 'pieza').map(x => ({ ...x.datos, conFoto: true, espera: true, error: x.error })), ids = new Set(porEnviar.map(p => p.id));
  const mias = [...porEnviar, ...(E.piezas || []).filter(p => !ids.has(p.id))].filter(p => !borradas.has(p.id) && p.ts >= +domingo()).sort((a, b) => b.ts - a.ts);
  const suma = mias.reduce((a, p) => a + p.valor, 0), pc = Math.min(100, Math.round(suma / E.meta * 100)), faltan = c.length;
  $('hola').textContent = 'Hola, ' + yo; $('gana').textContent = pesos(suma);
  $('cuenta').textContent = mias.length + (mias.length === 1 ? ' pieza' : ' piezas') + ' esta semana';
  $('barra').style.width = pc + '%'; $('meta').textContent = pc >= 100 ? '¡Meta cumplida!' : 'Vas en el ' + pc + '% de la meta';
  const n = $('net'), cuantas = faltan === 1 ? '1 cambio guardado en este celular' : faltan + ' cambios guardados en este celular', malo = c.find(x => x.error);
  n.hidden = !faltan && red && !!db; n.className = 'net wait';
  n.replaceChildren(icono('espera'), h('span', {}, !db ? 'Este navegador no deja guardar datos. Si cierras, se pierden.' : !red ? 'Sin internet. ' + (faltan ? cuantas + (faltan === 1 ? '. Se envía solo' : '. Se envían solos') + ' cuando vuelva.' : 'Puedes seguir registrando.') : malo ? 'Falta enviar ' + faltan + '. ' + malo.error : 'Enviando. ' + cuantas + '.'));
  $('lista').replaceChildren(...mias.map(p => {
    const b = h('button', { 'aria-label': 'Borrar ' + p.prod + ' ' + p.med }, 'Borrar');
    b.onclick = async () => { if (!b.dataset.s) { b.dataset.s = 1; b.textContent = '¿Seguro?'; setTimeout(() => { delete b.dataset.s; b.textContent = 'Borrar'; }, 3000); return; } await encolar('borrarPieza', { id: p.id }); await pintar(); sincronizar(); };
    return h('li', {}, mini(p), h('div', {}, h('b', {}, p.prod + ' ·\u00a0' + p.med), h('small', {}, pesos(p.valor) + (p.obs ? ' · ' + p.obs : '')), p.espera ? h('div', {}, h('small', { className: 'wait' }, 'Pendiente por enviar')) : null), b);
  }));
  if (!mias.length) $('lista').append(h('li', { style: 'display:block' }, 'Aún no has registrado nada.'));
  const ts = (E.pedidos || []).map(o => ({ ...o, hecho: o.hecho + porEnviar.filter(p => p.pedido === o.id && !(E.piezas || []).some(x => x.id === p.id)).length })).filter(o => o.hecho < o.cant).sort(porEntrega);
  $('porhacer').hidden = !ts.length;
  $('tareas').replaceChildren(...ts.map(o => h('li', { className: 'row' }, h('div', {}, h('b', {}, o.prod + (o.med ? ' ·\u00a0' + o.med : '')), h('br'), h('small', {}, o.hecho + ' de ' + o.cant + ' hechas · Entrega ' + fecha(o.entrega)),
    o.telas || o.detalles ? h('div', {}, h('small', {}, [o.telas && 'Tela: ' + o.telas, o.detalles].filter(Boolean).join(' · '))) : null, o.conFoto ? h('button', { className: 'txt', on: () => referencia(o) }, 'Ver referencia') : null),
    h('button', { style: 'font-weight:600', on: () => { const c = E.catalogo.find(c => norm(c.n) === norm(o.prod)); f = { ...VACIO, prod: c ? c.n : o.prod, med: o.med, pedido: o.id }; ver('form'); llenar(); borrador(); } }, 'Registrar'))));
}
const porEntrega = (a, b) => (a.entrega || '9') < (b.entrega || '9') ? -1 : 1;

const VACIO = { foto: '', prod: '', med: '', valor: '', obs: '', pedido: '' }; let f = { ...VACIO };
const borrador = () => poner('kv', 'borrador-' + yo, { ...f }).catch(() => {});
const elegido = () => E.catalogo.find(c => norm(c.n) === norm(f.prod));
const precio = () => { const c = elegido(), i = c ? c.m.findIndex(m => norm(m) === norm(f.med)) : -1; return i < 0 ? 0 : c.v[i]; };
function medidas() { const c = elegido(), libre = !c && !!f.prod.trim();
  $('meds').replaceChildren(...(c ? c.m : []).map(m => h('button', { 'aria-pressed': String(f.med === m), on: () => { f.med = m; medidas(); borrador(); } }, m)));
  if (!c && !libre) $('meds').append(h('small', {}, 'Primero elige el producto.'));
  $('med').hidden = $('manual').hidden = !libre; }
function fotoVer() { $('fotov').replaceChildren(...f.foto ? [h('img', { src: f.foto, alt: 'Foto de la pieza' })] : [icono('cam'), 'Tomar la foto de la pieza']); }
function llenar() { $('prod').value = f.prod; $('med').value = f.med; $('valor').value = f.valor; $('obs').value = f.obs; $('foto').value = ''; $('err').textContent = ''; $('ops').hidden = true; fotoVer(); medidas(); }
function opciones() { const q = norm($('prod').value), l = E.catalogo.filter(c => norm(c.n).includes(q));
  $('ops').replaceChildren(...l.map(c => h('button', { on: () => { f.prod = c.n; f.med = ''; f.pedido = ''; llenar(); borrador(); } }, c.n))); $('ops').hidden = !l.length || !!elegido(); }
$('prod').onfocus = opciones; $('prod').oninput = () => { f.prod = $('prod').value; f.med = ''; f.pedido = ''; $('med').value = ''; opciones(); medidas(); borrador(); };
for (const k of ['med', 'valor', 'obs']) $(k).oninput = () => { f[k] = $(k).value; borrador(); };
const comprimir = a => new Promise((ok, no) => { const u = URL.createObjectURL(a), i = new Image();
  i.onload = () => { const k = Math.min(1, 1280 / Math.max(i.width, i.height)), c = h('canvas'); c.width = Math.round(i.width * k); c.height = Math.round(i.height * k); c.getContext('2d').drawImage(i, 0, 0, c.width, c.height); URL.revokeObjectURL(u); ok(c.toDataURL('image/jpeg', .72)); }; i.onerror = () => { URL.revokeObjectURL(u); no(); }; i.src = u; });
$('foto').onchange = async () => { const a = $('foto').files[0]; if (!a) return; try { f.foto = await comprimir(a); $('err').textContent = ''; fotoVer(); borrador(); } catch (e) { $('err').textContent = 'No se pudo leer esa foto. Intenta con otra.'; } };
$('guardar').onclick = async () => {
  const valor = precio() || num(f.valor), c = elegido();
  const e = !f.foto ? 'Falta la foto.' : !f.prod.trim() ? 'Falta el producto.' : !f.med.trim() ? 'Falta la medida.' : c && !precio() ? 'Elige una medida de la lista.' : !valor ? 'Falta el valor.' : '';
  $('err').textContent = e; if (e) return; $('guardar').disabled = true;
  try { const id = nid(); await poner('fotos', id, f.foto); await encolar('pieza', { id, prod: f.prod.trim(), med: f.med.trim(), pedido: f.pedido, valor, obs: f.obs.trim(), ts: Date.now() });
    f = { ...VACIO }; await borrador(); ver('casa'); await pintar(); sincronizar();
  } catch (x) { $('err').textContent = 'No se pudo guardar en el celular. Revisa si tiene espacio e intenta de nuevo.'; }
  $('guardar').disabled = false; };
$('nueva').onclick = () => { ver('form'); llenar(); }; $('volver').onclick = () => { ver('casa'); pintar(); };
$('cambiar').onclick = $('a-cambiar').onclick = () => { yo = null; E = null; elegir(false); };

// ---------- Perfiles ----------
const OTROS = { Harvey: ['casa', 'Harvey'], Pedidos: ['lista', 'Pedidos'], Facturas: ['fac', 'Facturas'], Cobros: ['cobro', 'Cuentas por cobrar'] };
const TALLER = ['Willy', 'Jonathan', 'Juan'];
const perfiles = async () => await leer('kv', 'perfiles') || [];
async function elegir(agregando) {
  const mios = await perfiles(), nuevos = agregando || !mios.length, lista = nuevos ? [...TALLER, ...Object.keys(OTROS)].filter(n => !mios.includes(n)) : mios;
  $('pregunta').textContent = nuevos ? (mios.length ? '¿Qué perfil quieres agregar?' : '¿Quién va a usar este celular?') : '¿Con qué perfil quieres entrar?';
  $('nota').textContent = nuevos ? 'Escribes tu código una sola vez. Este celular lo recuerda.' : 'Estos son los perfiles guardados en este celular.';
  $('agregar').hidden = !mios.length; $('agregar').textContent = nuevos ? 'Volver a mis perfiles' : 'Agregar otro perfil'; $('agregar').onclick = () => elegir(!nuevos);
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
async function pedirCodigo(n) {
  if ($('hoja').open && $('hoja').dataset.codigo) return;
  let crear = false; const g = { a: '', b: '' }, er = error(), adm = n === 'Harvey';
  if (adm) try { crear = !(await api('', 'perfiles')).adminListo; } catch (e) { return abrirHoja('Sin conexión', h('p', {}, e.message)); }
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
  if (!E) { try { await api(n, 'estado'); E = await leer('kv', 'estado-' + n); } catch (e) { yo = null; return e.codigo === 'llave' ? pedirCodigo(n) : abrirHoja('Sin conexión', h('p', {}, e.message)); } }
  f = await leer('kv', 'borrador-' + n) || { ...VACIO }; tab = TABS.filter(t => t[3].includes(E.rol))[0]?.[0]; semana = 0; busca = '';
  ver(esTaller() ? 'casa' : 'admin'); await pintar(); tutorial(); sincronizar(); avisar();
}

// ---------- Tutorial. Para anunciar algo nuevo, agrega un paso con un id que no exista. ----------
const PASOS = [
  { id: 'registrar', r: ['taller'], ic: 'cam', t: 'Registra con una foto', x: 'Toca "Registrar pieza", toma la foto, elige el producto y la medida, y guarda.' },
  { id: 'sin-internet', r: ['taller'], ic: 'espera', t: 'Si se va el internet, sigue', x: 'La pieza queda guardada en tu celular con su foto. Se envía cuando vuelva el internet y tengas la app abierta.' },
  { id: 'por-hacer', r: ['taller'], ic: 'lista', t: 'Mira lo que tienes por hacer', x: 'Los pedidos que te asignan salen en tu pantalla. Registra cada pieza con su propia foto y el pedido avanza solo.' },
  { id: 'adm-panel', r: ['admin'], ic: 'casa', t: 'Todo en un solo panel', x: 'Ves quién te debe, cuánto debes pagar, tus gastos y qué falta por producir.' },
  { id: 'adm-pedido', r: ['admin', 'pedidos'], ic: 'lista', t: 'Sube lo que hay que producir', x: 'Lo que asignas le sale al muchacho en su celular. El avance se actualiza cuando registra la pieza.' },
  { id: 'adm-venta', r: ['admin', 'facturas'], ic: 'fac', t: 'Cotiza, factura y envía', x: 'Convierte una cotización en factura con un toque y envía el PDF por WhatsApp.' },
  { id: 'cobros', r: ['cobros'], ic: 'cobro', t: 'Mira quién debe', x: 'Cuando un cliente pague, toca "Registrar pago" y la deuda baja para todos.' },
  { id: 'perfiles', r: ['taller', 'admin', 'pedidos', 'facturas', 'cobros'], ic: 'perfil', t: 'El celular te recuerda', x: 'Ya no tienes que escribir el código cada vez. Si usas varios perfiles, toca "Cambiar".' }];
let pasos = [], paso = 0;
function pintarPaso() { const p = pasos[paso]; $('t-ic').replaceChildren(icono(p.ic)); $('t-tit').textContent = p.t; $('t-txt').textContent = p.x;
  $('t-pasos').replaceChildren(...pasos.map((_, i) => h('i', { className: i <= paso ? 'on' : '' }))); $('t-pasos').hidden = pasos.length < 2; $('t-sig').textContent = paso < pasos.length - 1 ? 'Siguiente' : 'Entendido'; }
async function tutorial(todos) { const v = await leer('kv', 'tutorial-' + yo) || []; pasos = PASOS.filter(p => p.r.includes(E.rol) && (todos || !v.includes(p.id))); paso = 0; if (pasos.length && !$('tuto').open) { pintarPaso(); $('tuto').showModal(); $('t-sig').focus(); } }
$('t-sig').onclick = () => { if (++paso < pasos.length) pintarPaso(); else $('tuto').close(); }; $('t-omitir').onclick = () => $('tuto').close();
$('tuto').onclose = () => { if (yo) poner('kv', 'tutorial-' + yo, PASOS.map(p => p.id)); avisar(); }; $('vertuto').onclick = () => tutorial(true);

// ---------- Panel de Harvey y accesos separados ----------
let tab = 'resumen', semana = 0, busca = '';
const TABS = [['resumen', 'casa', 'Resumen', ['admin']], ['produccion', 'lista', 'Producción', ['admin', 'pedidos']], ['ventas', 'fac', 'Ventas', ['admin', 'facturas', 'cobros']], ['pagos', 'cobro', 'Pagos y gastos', ['admin']]];
const LISTOS = ['En stock (terminado)', 'Entregado'], ESTADOS = ['No empezado', 'En Proceso', 'Urgente', ...LISTOS];
const pill = (t, c) => h('span', { className: 'pill ' + c }, t);
const irA = t => { tab = t; busca = ''; pintarPanel(); scrollTo(0, 0); };
const saldo = d => d.tipo === 'fac' ? Math.max(0, d.valor - d.abono) : 0;
const listo = o => LISTOS.includes(o.estado) || o.hecho >= o.cant;
const puede = (...r) => r.includes(E.rol);
const semanaDe = n => { const d = domingo(); d.setDate(d.getDate() - 7 * n); return iso(d); };
const cuentas = s => { const p = E.piezas.filter(x => iso(domingo(x.ts)) === s), pg = (E.pagos || {})[s] || {};
  return E.taller.map(n => { const m = p.filter(x => x.quien === n), gana = m.reduce((a, x) => a + x.valor, 0); return { n, piezas: m, gana, pagado: pg[n] || 0, debe: Math.max(0, gana - (pg[n] || 0)) }; }); };

const filaPedido = o => { const l = listo(o), tarde = !l && o.entrega && o.entrega < dia(0);
  return h('li', {}, h('div', { className: 'row' }, h('b', {}, o.cant + ' × ' + o.prod + (o.med ? ' ·\u00a0' + o.med : '')), l ? pill(o.estado === 'Entregado' ? 'Entregado' : 'Terminado', 'bien') : tarde ? pill('Atrasado', 'mal') : o.estado === 'Urgente' ? pill('Urgente', 'mal') : pill(o.hecho || o.estado === 'En Proceso' ? 'En proceso' : 'Por hacer', 'esp')),
    h('small', {}, o.cliente + ' · ' + (o.resp || 'Sin asignar') + (l ? '' : ' · Entrega ' + fecha(o.entrega))), o.telas || o.detalles ? h('div', {}, h('small', {}, [o.telas, o.detalles].filter(Boolean).join(' · '))) : null,
    h('div', { className: 'avance' }, h('i', { style: 'width:' + Math.min(100, (l ? 1 : o.hecho / o.cant) * 100) + '%' })), h('div', { className: 'row' }, h('small', {}, o.hecho + ' de ' + o.cant + ' registradas'), h('button', { className: 'txt', on: () => formPedido(o) }, 'Editar'))); };
const nombreDoc = d => (d.tipo === 'cot' ? 'Cotización' : 'Factura') + (d.num ? ' ' + d.num : '');
const filaDoc = d => h('li', {}, h('div', { className: 'row' }, h('b', {}, d.cliente), d.tipo === 'cot' ? pill('Cotización', 'esp') : saldo(d) ? pill('Debe ' + pesos(saldo(d)), 'mal') : pill('Pagada', 'bien')),
  h('small', {}, nombreDoc(d) + ' · ' + pesos(d.valor) + (d.fecha ? ' · ' + fecha(d.fecha) : '')),
  h('div', { className: 'acc' }, h('button', { on: () => verDoc(d) }, d.items.length ? 'Ver y enviar' : 'Ver'), d.tipo === 'cot' && puede('admin', 'facturas') ? h('button', { on: () => convertir(d) }, 'Convertir en factura') : saldo(d) && puede('admin', 'cobros') ? h('button', { on: () => abonar(d) }, 'Registrar pago') : null));
const piezas = n => n + (n === 1 ? ' pieza' : ' piezas');
const lista = (l, fila, vacio) => h('ul', { className: 'card li2' }, l.length ? l.map(fila) : h('li', {}, vacio));

function pintarPanel() {
  const ps = E.pedidos || [], ds = E.docs || [], c = $('a-cuerpo'), mis = TABS.filter(t => t[3].includes(E.rol));
  $('a-tit').textContent = E.rol === 'cobros' ? 'Cuentas por cobrar' : E.rol === 'facturas' ? 'Facturas' : tab === 'resumen' ? 'Hola, Harvey' : TABS.find(t => t[0] === tab)[2];
  $('a-nav').hidden = mis.length < 2; $('a-red').hidden = red; $('vertuto').hidden = E.rol !== 'admin';
  $('a-nav').replaceChildren(...mis.map(([k, i, t]) => h('button', { 'aria-current': k === tab ? 'page' : 'false', on: () => irA(k) }, icono(i), t.split(' ')[0])));
  const pend = ps.filter(o => !listo(o)).sort(porEntrega), tarde = pend.filter(o => o.entrega && o.entrega < dia(0)), deben = ds.filter(saldo).sort((a, b) => saldo(b) - saldo(a)), deuda = deben.reduce((a, d) => a + saldo(d), 0);
  if (tab === 'resumen') {
    const sm = cuentas(semanaDe(0)), cifra = (t, v, s, k) => h('button', { className: 'card cifra', on: () => irA(k) }, h('span', {}, t), h('strong', {}, String(v)), h('small', {}, s));
    c.replaceChildren(h('div', { className: 'cifras' },
      cifra('Te deben', pesos(deuda), deben.length + (deben.length === 1 ? ' factura' : ' facturas'), 'ventas'), cifra('Debes pagar', pesos(sm.reduce((a, x) => a + x.debe, 0)), 'esta semana', 'pagos'),
      cifra('Por producir', piezas(pend.reduce((a, o) => a + Math.max(0, o.cant - o.hecho), 0)), pend.length + (pend.length === 1 ? ' pedido' : ' pedidos'), 'produccion'), cifra('Atrasados', tarde.length, tarde.length ? 'revísalos hoy' : 'todo a tiempo', 'produccion')),
      h('h2', {}, 'Lo que sigue'), lista(pend.slice(0, 3), filaPedido, 'No hay nada pendiente por producir.'),
      h('h2', {}, 'Quién debe más'), lista(deben.slice(0, 5), filaDoc, 'Nadie te debe.'), h('button', { className: 'txt', style: 'margin-top:14px', on: historial }, 'Ver historial de cambios'));
  }
  if (tab === 'produccion') { const l = ps.filter(listo).reverse();
    c.replaceChildren(h('button', { className: 'main', on: () => formPedido() }, 'Subir pedido'), h('h2', {}, 'Por producir'), lista(pend, filaPedido, 'No hay pedidos pendientes.'), ...l.length ? [h('h2', {}, 'Terminados'), lista(l.slice(0, 40), filaPedido)] : []); }
  if (tab === 'ventas') { const res = h('div'), pin = () => { const q = norm(busca), v = ds.filter(d => !q || norm(d.cliente + ' ' + d.num).includes(q)), g = (t, l) => l.length ? [h('h2', {}, t), lista(l.slice(0, 80), filaDoc)] : [];
      const a = g('Sin pagar', v.filter(saldo).sort((a, b) => saldo(b) - saldo(a))), b = g('Cotizaciones', v.filter(d => d.tipo === 'cot')), p = g('Pagadas', v.filter(d => d.tipo === 'fac' && !saldo(d))); res.replaceChildren(...a, ...b, ...p, ...a.length + b.length + p.length ? [] : [h('p', {}, q ? 'No hay nada con ese nombre.' : 'Todavía no hay ventas.')]); };
    pin();
    c.replaceChildren(...puede('admin', 'facturas') ? [h('button', { className: 'main', on: () => formDoc() }, 'Nueva cotización o factura')] : [], h('div', { className: 'card row', style: 'padding:14px 16px;margin-top:' + (puede('cobros') ? 0 : 16) + 'px' }, h('span', {}, 'Total que deben'), h('strong', { style: 'font-size:22px' }, pesos(deuda))),
      h('input', { type: 'text', placeholder: 'Buscar por cliente o número', 'aria-label': 'Buscar', value: busca, style: 'margin-top:14px', oninput: e => { busca = e.target.value; pin(); } }), res); }
  if (tab === 'pagos') { const mes = dia(0).slice(0, 7), gs = (E.gastos || []).filter(g => g.fecha.slice(0, 7) === mes), s = semanaDe(semana), sm = cuentas(s), o = { s: semana };
    c.replaceChildren(h('h2', { style: 'margin-top:0' }, 'Pago a los muchachos'), elige('', o, 's', [[0, 'Esta semana'], [1, 'Semana pasada'], [2, 'Hace 2 semanas']], () => { semana = o.s; pintarPanel(); }), h('div', { style: 'height:12px' }),
      lista(sm, x => h('li', {}, h('div', { className: 'row' }, h('b', {}, x.n), x.debe ? pill('Debes ' + pesos(x.debe), 'mal') : x.gana ? pill('Pagado', 'bien') : pill('Sin piezas', 'esp')),
        h('small', {}, x.piezas.length + (x.piezas.length === 1 ? ' pieza' : ' piezas') + ' · Ganó ' + pesos(x.gana) + (x.pagado ? ' · Pagado ' + pesos(x.pagado) : '')),
        h('div', { className: 'acc' }, h('button', { on: () => verPiezas(x.n, s) }, 'Ver piezas'), x.debe ? accion('Marcar como pagado', () => mandar('pagar', { quien: x.n, semana: s })) : null, x.pagado ? accion('Deshacer pago', () => mandar('deshacerPago', { quien: x.n, semana: s }), true) : null))),
      h('div', { className: 'row', style: 'margin-top:22px' }, h('h2', { style: 'margin:0' }, 'Gastos del mes'), h('b', {}, pesos(gs.reduce((a, g) => a + g.v, 0)))), h('button', { className: 'main', style: 'margin:12px 0', on: formGasto }, 'Anotar gasto'),
      lista(gs, g => h('li', { className: 'row' }, h('div', {}, h('b', {}, g.que), h('br'), h('small', {}, g.tipo + ' · ' + fecha(g.fecha) + ' · ' + pesos(g.v))), accion('Borrar', () => mandar('borrarGasto', { id: g.id }), true, 'txt')), 'No has anotado gastos este mes.')); }
}
const historial = () => abrirHoja('Historial de cambios', h('ul', { className: 'li2', style: 'padding:0' }, E.historial.length ? E.historial.map(x => h('li', {}, h('b', {}, x.quien), h('div', { style: 'overflow-wrap:anywhere' }, x.t), h('small', {}, hora(x.ts)))) : h('li', {}, 'Todavía no hay cambios.')));
function verPiezas(n, s) { const l = E.piezas.filter(p => p.quien === n && iso(domingo(p.ts)) === s).sort((a, b) => b.ts - a.ts);
  abrirHoja('Piezas de ' + n, h('ul', { className: 'li2 piezas', style: 'padding:0' }, l.length ? l.map(p => h('li', {}, mini(p), h('div', {}, h('b', {}, p.prod + ' ·\u00a0' + p.med), h('br'), h('small', {}, pesos(p.valor) + ' · ' + hora(p.ts))), h('button', { className: 'txt', on: () => formPieza(p, s) }, 'Corregir'))) : h('li', {}, 'Sin piezas en esta semana.'))); }
function formPieza(p, s) { const g = { med: p.med, valor: String(p.valor) }, er = error(); abrirHoja('Corregir pieza', h('p', {}, p.prod + ', registrada por ' + p.quien + '.'), campo('Medida', g, 'med'), campo('Valor', g, 'valor', { a: { inputMode: 'numeric' } }), er,
  boton('Guardar corrección', er, async () => { const v = num(g.valor); er.textContent = !g.med.trim() ? 'Falta la medida.' : !v ? 'Falta el valor.' : ''; if (er.textContent) return; await mandar('corregirPieza', { id: p.id, med: g.med.trim(), valor: v }); verPiezas(p.quien, s); }),
  borrarBoton('Borrar pieza', er, async () => { await mandar('borrarPieza', { id: p.id }); verPiezas(p.quien, s); })); }
function formGasto() { const id = nid(), g = { que: '', v: '', tipo: 'Material' }, er = error(); abrirHoja('Nuevo gasto', elige('Tipo', g, 'tipo', ['Material', 'Transporte', 'Servicios', 'Otro'].map(t => [t, t])), campo('¿En qué?', g, 'que', { a: { placeholder: 'Ej: tela, espuma, madera' } }), campo('Valor', g, 'v', { a: { inputMode: 'numeric' } }), er,
  boton('Guardar gasto', er, async () => { const v = num(g.v); er.textContent = !g.que.trim() ? 'Escribe en qué se gastó.' : !v ? 'Falta el valor.' : ''; if (er.textContent) return; await mandar('gasto', { id, que: g.que.trim(), tipo: g.tipo, v }); $('hoja').close(); })); }

// ---------- Hojas y campos ----------
const abrirHoja = (t, ...c) => { delete $('hoja').dataset.codigo; $('hoja').replaceChildren(h('div', { className: 'row', style: 'margin-bottom:6px' }, h('h2', {}, t), h('button', { className: 'txt', on: () => $('hoja').close() }, 'Cerrar')), ...c.flat().filter(Boolean)); if (!$('hoja').open) $('hoja').showModal(); $('hoja').scrollTop = 0; };
const campo = (t, o, k, p = {}) => h('label', {}, t, h('input', { type: 'text', value: o[k] ?? '', oninput: e => { o[k] = e.target.value; p.al?.(); }, ...p.a }));
const elige = (t, o, k, l, al) => { const d = h('div', { className: 'chips' }), pin = () => d.replaceChildren(...l.map(([v, x]) => h('button', { type: 'button', 'aria-pressed': String(o[k] === v), on: () => { o[k] = v; pin(); al?.(); } }, x))); pin(); return h('div', {}, t ? h('div', { className: 'lab' }, t) : null, d); };
const error = () => h('p', { className: 'err', role: 'alert' });
// Mientras guarda, el botón queda quieto para que un doble toque no envíe dos veces.
const conEspera = async (b, er, fn) => { if (b.disabled) return; const t = b.textContent; b.disabled = true; b.textContent = 'Guardando…'; try { await fn(); } catch (e) { if (e.codigo === 'llave') pedirCodigo(yo); else if (er) er.textContent = e.message; else abrirHoja('No se guardó', h('p', {}, e.message)); } b.disabled = false; b.textContent = t; };
const boton = (t, er, fn) => h('button', { className: 'main', on: e => conEspera(e.currentTarget, er, fn) }, t);
const accion = (t, fn, seguro, cl) => h('button', { className: cl || '', on: e => { const b = e.currentTarget; if (seguro && !b.dataset.s) { b.dataset.s = 1; b.textContent = '¿Seguro?'; return; } conEspera(b, null, fn); } }, t);
const borrarBoton = (t, er, fn) => h('button', { className: 'txt', style: 'width:100%;margin-top:8px', on: e => { const b = e.currentTarget; if (!b.dataset.s) { b.dataset.s = 1; b.textContent = 'Toca otra vez para confirmar'; return; } conEspera(b, er, fn); } }, t);
const sugerir = (id, l) => h('datalist', { id }, [...new Set(l)].map(v => h('option', { value: v })));
const clientes = () => [...Object.keys(E.clientes || {}), ...(E.pedidos || []).map(o => o.cliente), ...(E.docs || []).map(d => d.cliente)].filter(Boolean);

function formPedido(o) { const f = o ? { ...o, cant: String(o.cant), foto: '' } : { cliente: '', prod: '', med: '', cant: '1', resp: '', entrega: dia(7), telas: '', detalles: '', foto: '' }, op = nid(), er = error(), txt = h('span', {}, o?.conFoto ? 'Ya tiene foto de referencia. Toca para cambiarla.' : 'Agregar foto de referencia (opcional)');
  const ref = h('label', { className: 'foto', style: 'height:84px;margin-top:20px;font-size:16px' }, txt, h('input', { type: 'file', accept: 'image/*', className: 'vh', onchange: async e => { const a = e.target.files[0]; if (!a) return; try { f.foto = await comprimir(a); txt.textContent = 'Foto lista. Toca para cambiarla.'; } catch (x) { er.textContent = 'No se pudo leer esa foto.'; } } }));
  abrirHoja(o ? 'Editar pedido' : 'Subir pedido', sugerir('l-cli', clientes()), sugerir('l-prod', E.catalogo.map(c => c.n)), campo('Cliente', f, 'cliente', { a: { list: 'l-cli' } }), campo('Producto', f, 'prod', { a: { list: 'l-prod' } }),
    h('div', { className: 'dos' }, campo('Medida', f, 'med', { a: { placeholder: 'Ej: 1.40' } }), campo('Cantidad', f, 'cant', { a: { inputMode: 'numeric' } })), elige('¿Quién lo hace?', f, 'resp', [...E.taller.map(n => [n, n]), ['', 'Sin asignar']]),
    h('label', {}, 'Fecha de entrega', h('input', { type: 'date', value: f.entrega || '', oninput: e => f.entrega = e.target.value })), campo('Tela (opcional)', f, 'telas'), campo('Detalles (opcional)', f, 'detalles'), o ? elige('Estado', f, 'estado', ESTADOS.map(e => [e, e === LISTOS[0] ? 'Terminado' : e])) : null, ref, er,
    boton(o ? 'Guardar cambios' : 'Mandar a producir', er, async () => { const cant = num(f.cant); er.textContent = !f.cliente.trim() ? 'Falta el cliente.' : !f.prod.trim() ? 'Falta el producto.' : !cant ? 'Falta la cantidad.' : ''; if (er.textContent) return;
      await mandar('pedido', { id: o?.id, op, cliente: f.cliente, prod: f.prod, med: f.med, cant, resp: f.resp, entrega: f.entrega, telas: f.telas, detalles: f.detalles, estado: f.estado, foto: f.foto }); if (o && f.foto) await quitar('fotos', 'ref' + o.id); $('hoja').close(); }),
    o ? borrarBoton('Borrar pedido', er, async () => { await mandar('borrarPedido', { id: o.id }); $('hoja').close(); }) : null); }

const chk = (t, o, k) => h('label', { className: 'chk' }, h('input', { type: 'checkbox', checked: o[k], onchange: e => o[k] = e.target.checked }), t);
const nuevoDoc = id => { const d = (E.docs || []).find(d => d.id === id); if (d) verDoc(d); else $('hoja').close(); };
function formDoc() { const id = nid(), f = { tipo: 'cot', cliente: '', tel: '', nit: '', ciudad: '', dir: '', pagada: false, producir: true, items: [{ prod: '', med: '', c: '1', v: '' }] }, er = error(), li = h('div'), tt = h('div', { className: 'tot' }), extra = h('div'), datos = h('div');
  const sum = () => tt.textContent = 'Total ' + pesos(f.items.reduce((a, i) => a + num(i.c) * num(i.v), 0));
  const mas = h('button', { className: 'txt', on: () => { f.items.push({ prod: '', med: '', c: '1', v: '' }); pin(); } }, 'Agregar otro producto');
  const pin = () => { li.replaceChildren(...f.items.map((it, i) => h('fieldset', {}, campo('Producto', it, 'prod', { a: { list: 'l-prod' } }), h('div', { className: 'tres' }, campo('Medida', it, 'med'), campo('Cantidad', it, 'c', { al: sum, a: { inputMode: 'numeric' } }), campo('Valor c/u', it, 'v', { al: sum, a: { inputMode: 'numeric' } })), f.items.length > 1 ? h('button', { className: 'txt', on: () => { f.items.splice(i, 1); pin(); } }, 'Quitar producto') : null))); mas.hidden = f.items.length >= 12; sum(); };
  const ex = () => extra.replaceChildren(...f.tipo === 'fac' ? [chk('Ya está pagada', f, 'pagada'), chk('Mandar a producir', f, 'producir')] : [h('small', {}, 'La cotización no cuenta como deuda. Vale por 15 días.')]);
  const pd = () => datos.replaceChildren(campo('Teléfono (opcional)', f, 'tel', { a: { inputMode: 'tel' } }), h('details', {}, h('summary', {}, 'NIT, ciudad y dirección'), campo('NIT o cédula', f, 'nit'), campo('Ciudad', f, 'ciudad'), campo('Dirección', f, 'dir')));
  const cli = () => { const k = Object.keys(E.clientes || {}).find(k => norm(k) === norm(f.cliente)), c = k && E.clientes[k]; if (c) { f.tel = c.telefono || f.tel; f.nit = c.nit || f.nit; f.ciudad = c.ciudad || f.ciudad; f.dir = c.direccion || f.dir; pd(); } };
  pin(); ex(); pd();
  abrirHoja('Nueva venta', sugerir('l-cli', clientes()), sugerir('l-prod', E.catalogo.map(c => c.n)), elige('¿Qué vas a hacer?', f, 'tipo', [['cot', 'Cotización'], ['fac', 'Factura']], ex), campo('Cliente', f, 'cliente', { al: cli, a: { list: 'l-cli' } }), datos, li, mas, tt, extra, er,
    boton('Guardar', er, async () => { const items = f.items.map(i => ({ prod: i.prod.trim(), med: i.med.trim(), c: num(i.c), v: num(i.v) })); er.textContent = !f.cliente.trim() ? 'Falta el cliente.' : items.some(i => !i.prod || !i.c || !i.v) ? 'Completa producto, cantidad y valor.' : ''; if (er.textContent) return;
      nuevoDoc((await mandar('doc', { ...f, id, items })).doc); })); }
function convertir(d) { const f = { producir: true }, er = error(); abrirHoja('Convertir en factura', h('p', {}, d.cliente + ' aceptó la cotización ' + d.num + ' por ' + pesos(d.valor) + '. Quedará como deuda hasta que registres el pago.'), chk('Mandar a producir', f, 'producir'), er,
  boton('Convertir', er, async () => nuevoDoc((await mandar('convertir', { id: d.id, producir: f.producir })).doc))); }
function abonar(d) { const f = { v: String(saldo(d)) }, op = nid(), er = error(); abrirHoja('Registrar pago', h('p', {}, d.cliente + ' debe ' + pesos(saldo(d)) + '.'), campo('¿Cuánto pagó?', f, 'v', { a: { inputMode: 'numeric' } }), er,
  boton('Guardar pago', er, async () => { const v = num(f.v); er.textContent = !v ? 'Escribe cuánto pagó.' : v > saldo(d) ? 'Es más de lo que debe.' : ''; if (er.textContent) return; await mandar('abonar', { id: d.id, v, op }); $('hoja').close(); })); }
function verDoc(d) { const n = nombreDoc(d), er = error(), t = num(d.tel) ? String(num(d.tel)) : '', tel = t.length === 10 ? '57' + t : t.length > 10 ? t : '';
  const txt = 'Hola, ' + d.cliente + '. Te comparto la ' + n.toLowerCase() + ' de Casa Nube:\n' + d.items.map(i => '- ' + i.c + ' x ' + i.prod + ' ' + i.med + ': ' + pesos(i.c * i.v)).join('\n') + '\nTotal: ' + pesos(d.valor) + (d.tipo === 'cot' ? '\nVálida hasta el ' + fecha(d.vence) : saldo(d) ? '\nSaldo: ' + pesos(saldo(d)) : '\nPagada. ¡Gracias!');
  const wa = h('a', { className: 'main wa', href: 'https://wa.me/' + tel + '?text=' + encodeURIComponent(txt), target: '_blank', rel: 'noopener' }, 'Enviar mensaje por WhatsApp');
  // El PDF se alista antes: el celular solo deja compartir justo después de un toque.
  const pb = d.pdf ? h('button', { className: 'main wa', disabled: true }, 'Preparando el PDF…') : null;
  if (pb) { wa.className = 'main claro'; api(yo, 'pdf', { id: d.id }).then(r => { const b = Uint8Array.from(atob(r.pdf), c => c.charCodeAt(0)), a = new File([b], r.nombre, { type: 'application/pdf' }), s = !MARCO && navigator.canShare?.({ files: [a] });
    pb.disabled = false; pb.textContent = s ? 'Enviar PDF por WhatsApp' : 'Descargar PDF'; pb.onclick = () => { if (s) return navigator.share({ files: [a], text: n + ' de Casa Nube' }).catch(() => {}); const u = URL.createObjectURL(a); h('a', { href: u, download: r.nombre }).click(); setTimeout(() => URL.revokeObjectURL(u), 9e3); }; }).catch(e => { pb.textContent = 'PDF no disponible'; er.textContent = e.message; }); }
  abrirHoja(n, h('div', { className: 'hojadoc' }, h('div', { className: 'cab' }, h('img', { src: document.querySelector('#s-quien header img').src, alt: 'Casa Nube', width: 150 }), h('span', {}, n)),
    h('p', {}, h('b', {}, d.cliente), h('br'), h('small', {}, 'Fecha: ' + fecha(d.fecha) + (d.tipo === 'cot' ? ' · Válida hasta: ' + fecha(d.vence) : ''))),
    h('ul', {}, d.items.map(i => h('li', { className: 'row' }, h('span', {}, i.c + ' × ' + i.prod + ' ' + i.med), h('b', {}, pesos(i.c * i.v))))), h('div', { className: 'tot' }, 'Total ' + pesos(d.valor)), d.tipo === 'fac' ? h('small', {}, saldo(d) ? 'Saldo pendiente: ' + pesos(saldo(d)) : 'Pagada') : null),
    pb, d.items.length ? wa : null, er,
    d.conPagos && puede('admin', 'cobros') ? borrarBoton('Deshacer el último pago', er, async () => { await mandar('deshacerAbono', { id: d.id }); $('hoja').close(); }) : null,
    puede('admin', 'facturas') ? borrarBoton(d.tipo === 'cot' ? 'Borrar cotización' : 'Anular factura', er, async () => { await mandar('anularDoc', { id: d.id }); $('hoja').close(); }) : null); }

// ---------- Avisos en el celular ----------
const conAvisos = !MARCO && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const suscripcion = async () => { try { return conAvisos ? await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription() : null; } catch (e) { return null; } };
async function avisar() {
  if (!conAvisos || !yo || !E?.avisos || $('tuto').open || $('instala').open || $('avisa').open || Notification.permission === 'denied') return;
  if (Notification.permission === 'granted') return suscribir().catch(() => {});
  if (Date.now() - (await leer('kv', 'avisos-luego') || 0) < 6048e5) return;
  $('v-txt').textContent = E.rol === 'admin' ? 'Te avisamos cuando terminen un pedido o cuando uno se atrase.' : 'Te avisamos cuando te asignen un pedido y cuando uno esté por vencer.';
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
// Cada paso: texto normal y, entre asteriscos, lo que hay que tocar.
const GUIA = {
  ios: ['Toca *Compartir*, el cuadrado con la flecha hacia arriba. Si no lo ves, toca primero los tres puntos *•••*.', 'Baja en la lista y toca *Agregar a inicio*. Si no aparece, toca antes *Ver más*.', 'Si sale *Abrir como app web*, déjalo prendido. Toca *Agregar*.', 'Cierra esta página y entra por el ícono de *Casa Nube*. Ahí escribes tu código una vez más.'],
  android: ['Toca los tres puntos *⋮* de arriba a la derecha.', 'Toca *Instalar app* o *Agregar a pantalla principal*.', 'Confirma con *Instalar*.', 'Cierra esta página y entra por el ícono de *Casa Nube*.'] };
const pasosDe = k => GUIA[k].map(t => h('li', {}, t.split('*').map((x, n) => n % 2 ? h('b', {}, x) : x)));
const sePuede = () => !instalada() && (IOS || ANDROID || !!instalar);
function guiaInstalar() {
  if ($('instala').open) return;
  const boton = MARCO || !!instalar, nav = /CriOS|FxiOS|EdgiOS/.test(navigator.userAgent);
  $('i-pasos').hidden = boton; $('i-si').hidden = !boton; $('i-si').textContent = MARCO ? 'Continuar' : 'Instalar'; $('i-no').textContent = boton ? 'Ahora no' : 'Entendido';
  if (!boton) $('i-pasos').replaceChildren(...pasosDe(IOS ? 'ios' : 'android'));
  $('i-txt').textContent = MARCO ? 'Queda con su ícono, abre sin internet y te llegan los avisos. Toca Continuar: se abre otra página que te muestra cómo. Si no quieres instalarla, sigue usándola aquí; es la misma.'
    : instalar ? 'Queda con su ícono y abre aunque no haya internet. Toca Instalar y confirma.' : IOS && !nav && !/Safari/.test(navigator.userAgent) ? 'Abre esta página en Safari y sigue estos pasos:' : 'Sigue estos pasos:';
  $('instala').showModal();
}
async function ofrecer() {
  $('instalar').hidden = !sePuede();
  if (!sePuede() || $('hoja').open || $('tuto').open || (!instalar && await leer('kv', 'instalada'))) return;
  if (Date.now() - (await leer('kv', 'instalar-luego') || 0) < 864e5) return;
  // En Android el botón de instalar tarda un poco en estar listo.
  if (ANDROID && !MARCO && !instalar) { await new Promise(r => setTimeout(r, 5000)); if (instalar || yo || $('hoja').open) return; }
  guiaInstalar();
}
$('instalar').onclick = guiaInstalar;
$('i-si').onclick = async () => { if (MARCO) { window.open(location.href, '_blank', 'noopener'); return $('instala').close(); } const e = instalar; instalar = null; $('instala').close(); e?.prompt(); };
$('i-no').onclick = () => $('instala').close(); $('instala').onclose = () => { if (!instalada()) poner('kv', 'instalar-luego', Date.now()); avisar(); };

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
// El manifiesto se pone cuando ya se sabe la dirección: sw.js la agrega al inicio del ícono. En iPhone no hace falta, el ícono abre el link tal como está.
async function manifiesto() {
  if (MARCO || IOS || !('serviceWorker' in navigator)) return;
  await navigator.serviceWorker.ready;
  if (!navigator.serviceWorker.controller) await new Promise(r => { navigator.serviceWorker.addEventListener('controllerchange', r, { once: true }); setTimeout(r, 4000); });
  document.head.append(h('link', { rel: 'manifest', href: 'manifest.webmanifest' + location.search }));
}
abrir().then(async () => { navigator.storage?.persist?.().catch(() => {});
  if (!await direccion()) { ver('quien'); $('pregunta').textContent = 'Hay que instalarla otra vez'; $('agregar').hidden = true; $('nota').textContent = 'Borra este ícono, entra por el link de siempre y toca "Instalar en este celular".'; return; }
  manifiesto();
  const m = await perfiles(); if (m.length === 1) await entrar(m[0]); else await elegir(false); ofrecer(); });
