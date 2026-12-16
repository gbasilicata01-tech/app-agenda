/* La mia agenda - versione 0.5 (Drive personale + voci Associazione su Civiltà 2.0)
   Fasi 2-4 della roadmap: pagina del giorno, navigazione, vista settimana,
   post-it con categorie/ambiti/spunte, note di fine giornata, salvataggio sul dispositivo.
   Il formato dei giorni è lo stesso dei file nella cartella Agenda/Giorni su Drive. */
(() => {
'use strict';

/* ---------- Costanti ---------- */
const CATEGORIE = {
  'Nota':         { colore: 'var(--nota)',  icona: '✎' },
  'Cosa da fare': { colore: 'var(--fare)',  icona: '☐' },
  'Promemoria':   { colore: 'var(--prom)',  icona: '🔔' },
  'Altro':        { colore: 'var(--altro)', icona: '📌' }
};
const AMBITI = { 'Privato': 'var(--priv)', 'Lavoro': 'var(--lav)', 'Associazione': 'var(--ass)' };
const GIORNI = ['Domenica','Lunedì','Martedì','Mercoledì','Giovedì','Venerdì','Sabato'];
const MESI = ['Gennaio','Febbraio','Marzo','Aprile','Maggio','Giugno','Luglio','Agosto','Settembre','Ottobre','Novembre','Dicembre'];
const CHIAVE = 'agenda.v1';

/* ---------- Date (sempre ora locale) ---------- */
const pad = n => String(n).padStart(2, '0');
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const daIso = s => { const [y, m, g] = s.split('-').map(Number); return new Date(y, m - 1, g); };
const piuGiorni = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const oggi = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); };
const giornoAnno = d => Math.round((d - new Date(d.getFullYear(), 0, 1)) / 864e5) + 1;
const giorniAnno = y => (new Date(y, 1, 29).getMonth() === 1 ? 366 : 365);
function settimanaIso(d) {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const g = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - g);
  const inizio = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  return Math.ceil(((t - inizio) / 864e5 + 1) / 7);
}
const lunedi = d => piuGiorni(d, -((d.getDay() + 6) % 7));
const ora = () => { const d = new Date(); return `${iso(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };

/* ---------- Dati ---------- */
let dati = carica();
function carica() {
  try {
    const s = JSON.parse(localStorage.getItem(CHIAVE));
    if (s && s.giorni) return Object.assign({ ricorrenze: [], impostazioni: { riporta: true } }, s);
  } catch (e) { /* niente salvataggio disponibile */ }
  return { giorni: {}, ricorrenze: [], impostazioni: { riporta: true, ultimoRiporto: '' } };
}
function salva() {
  try { localStorage.setItem(CHIAVE, JSON.stringify(dati)); }
  catch (e) { avviso('Attenzione: non riesco a salvare sul dispositivo.'); }
  if (typeof programmaSync === 'function') programmaSync();
}
function giorno(data) {
  if (!dati.giorni[data]) dati.giorni[data] = { data, voci: [], foto: [], noteFineGiornata: '' };
  return dati.giorni[data];
}
const nuovoId = data => `${data}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

/* Santi */
let santi = {};
fetch('santi.json').then(r => r.json()).then(j => { santi = j; disegna(); }).catch(() => {});

/* Riporta al giorno dopo le cose da fare non fatte */
function riporta() {
  if (!dati.impostazioni.riporta) return;
  const o = iso(oggi());
  if (dati.impostazioni.ultimoRiporto === o) return;
  let n = 0;
  for (const k of Object.keys(dati.giorni)) {
    if (k >= o) continue;
    const g = dati.giorni[k];
    const resta = [];
    for (const v of g.voci) {
      if (v.categoria === 'Cosa da fare' && !v.fatto) {
        giorno(o).voci.push(Object.assign({}, v, { riportatoDa: v.riportatoDa || k }));
        n++;
      } else resta.push(v);
    }
    g.voci = resta;
  }
  dati.impostazioni.ultimoRiporto = o;
  salva();
  if (n) avviso(`${n} ${n === 1 ? 'cosa da fare riportata' : 'cose da fare riportate'} a oggi.`);
}

/* ---------- Stato della vista ---------- */
let corrente = oggi();
let filtro = 'all';
let vista = 'giorno';
const passa = a => filtro === 'all' || a === filtro;

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const $ = s => document.querySelector(s);

/* Ricorrenze di un giorno: compleanni, onomastici, anniversari inseriti a mano */
function feste(d) {
  const mg = `${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  return dati.ricorrenze.filter(r => r.giorno === mg).map(r => {
    const anni = r.anno ? d.getFullYear() - r.anno : 0;
    return { tipo: r.tipo, testo: r.nome + (anni > 0 && r.tipo !== 'Onomastico' ? ` (${anni} anni)` : '') };
  });
}

/* ---------- Disegno ---------- */
const svgTorta = '<svg viewBox="0 0 40 40" fill="none" stroke="#d97a93" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 5c-6 0-9.5 4.6-9.5 9.8C10.5 21 15 25.5 20 26.5c5-1 9.5-5.5 9.5-11.7C29.5 9.6 26 5 20 5z" fill="rgba(217,122,147,.15)"/><path d="M18.5 26.5l1.5 2 1.5-2"/><path d="M20 28.5c-2 2.5 2 4 0 6.5s1.5 2.5 0 3.5" stroke="#3b5b92"/></svg>'; /* palloncino */

/* Foto del giorno come pila di miniature (fase 7: le miniature saranno salvate a bassissima risoluzione) */
function pila(g) {
  const f = (g.foto || []).filter(x => passa(x.ambito));
  if (!f.length) return '';
  return `<button class="pile" aria-label="${f.length} foto del giorno">${f.slice(0, 3).map((x, k) =>
    `<img src="${esc(x.miniatura || '')}" alt="" style="transform:rotate(${[-8, 5, -2][k]}deg);border-left:4px solid ${AMBITI[x.ambito] || '#fff'};z-index:${k + 1}">`).join('')}<span class="c">${f.length > 99 ? '99+' : f.length}</span></button>`;
}

function pagina(d) {
  const k = iso(d), g = dati.giorni[k] || { voci: [], noteFineGiornata: '' };
  const s = santi[`${pad(d.getMonth() + 1)}-${pad(d.getDate())}`];
  const fe = feste(d);
  const voci = g.voci.filter(v => passa(v.ambito));
  const daFare = voci.filter(v => !v.fatto).length;
  const appt = voci.filter(v => v.ora).sort((a, b) => a.ora.localeCompare(b.ora));
  const n = giornoAnno(d);
  return `<section class="page${k === iso(oggi()) ? ' today' : ''}" data-data="${k}" aria-label="${GIORNI[d.getDay()]} ${d.getDate()} ${MESI[d.getMonth()]}">
    <div class="mg"><span class="day">${d.getDate()}</span><span>${GIORNI[d.getDay()].slice(0, 3)}</span><span>${MESI[d.getMonth()].slice(0, 3)}</span>${k === iso(oggi()) ? '<span class="og">oggi</span>' : ''}</div>
    <div class="mgb"><b>W${settimanaIso(d)}</b><span>${n}/${giorniAnno(d.getFullYear()) - n}</span></div>
    <div class="head">
      <div class="saint">${s ? esc(s.santo) : ''}</div>
      <div class="icons">
        ${fe.length ? `<button class="mini" data-feste="${k}" aria-label="Da festeggiare">${svgTorta}${fe.length > 1 ? `<span class="c">${fe.length}</span>` : ''}</button>` : ''}
        <button class="mini pi${voci.length ? '' : ' empty'}" data-postit="${k}" aria-label="Post-it del giorno, ${daFare} voci da fare">${voci.length ? (daFare > 99 ? '99+' : daFare) : '+'}</button>
      </div>
    </div>
    <div class="mid"><ul class="appt">${appt.map(v => `<li data-postit="${k}"><b>${esc(v.ora)}</b><span class="${v.fatto ? 'done' : ''}" style="--c:${AMBITI[v.ambito]}">${esc(v.testo)}${v.importante ? ' <span class="star">★</span>' : ''}</span></li>`).join('')}</ul>${pila(g)}</div>
    <div class="endnote"><label for="n-${k}">Note di fine giornata</label>
      <textarea id="n-${k}" data-nota="${k}" placeholder="Scrivi qui…">${esc(g.noteFineGiornata)}</textarea></div>
  </section>`;
}

function disegna() {
  const v = $('#view');
  $('#b-week').setAttribute('aria-pressed', vista === 'settimana');
  $('#b-date').value = iso(corrente);
  if (vista === 'settimana') {
    const l = lunedi(corrente);
    const dom = piuGiorni(l, 6);
    v.innerHTML = `<div class="week"><h2 class="wh">Settimana ${settimanaIso(l)} · ${l.getDate()} ${MESI[l.getMonth()].toLowerCase()} – ${dom.getDate()} ${MESI[dom.getMonth()].toLowerCase()}</h2>${[0,1,2,3,4,5,6].map(i => {
      const d = piuGiorni(l, i), k = iso(d), g = dati.giorni[k] || { voci: [] };
      const voci = g.voci.filter(x => passa(x.ambito));
      const appt = voci.filter(x => x.ora).sort((a, b) => a.ora.localeCompare(b.ora));
      const fe = feste(d), aperte = voci.filter(x => !x.fatto).length;
      return `<button class="wd${k === iso(oggi()) ? ' today' : ''}" data-vai="${k}">
        <h3>${GIORNI[d.getDay()]} ${d.getDate()} <small>${fe.length ? '🎂' : ''}</small></h3>
        <ul>${appt.slice(0, 4).map(x => `<li>${esc(x.ora)} ${esc(x.testo)}</li>`).join('')}${appt.length > 4 ? `<li>… altri ${appt.length - 4}</li>` : ''}</ul>
        <div class="ic">${aperte ? `Post-it: ${aperte} da fare` : ''}${g.noteFineGiornata ? ' · nota' : ''}</div>
      </button>`;
    }).join('')}</div>`;
  } else {
    v.innerHTML = `<div class="book" id="book">${pagina(corrente)}${pagina(piuGiorni(corrente, 1))}</div>`;
  }
}

/* ---------- Pannelli ---------- */
function apri(html) { const s = $('#sheet'); s.innerHTML = `<div class="panel" role="dialog">${html}</div>`; s.hidden = false; const f = s.querySelector('input[type=text]'); }
function chiudi() { $('#sheet').hidden = true; $('#sheet').innerHTML = ''; disegna(); }

function apriPostit(k) {
  const d = daIso(k), g = giorno(k);
  const voci = g.voci.map((v, i) => [v, i]).filter(([v]) => passa(v.ambito));
  const ord = [...voci.filter(([v]) => !v.fatto), ...voci.filter(([v]) => v.fatto)];
  apri(`<h2>Post-it di ${GIORNI[d.getDay()].toLowerCase()} ${d.getDate()} <button class="btn" data-chiudi>Chiudi</button></h2>
    ${ord.length ? ord.map(([v, i]) => `<div class="it${v.fatto ? ' done' : ''}" style="--c1:${CATEGORIE[v.categoria].colore};--c2:${AMBITI[v.ambito]}">
      <input type="checkbox" id="v-${i}" data-spunta="${k}|${i}"${v.fatto ? ' checked' : ''}>
      <label for="v-${i}"><span class="k">${CATEGORIE[v.categoria].icona} ${esc(v.categoria)} · ${esc(v.ambito)}${v.ora ? ' · ' + esc(v.ora) : ''}${v.riportatoDa ? ' · riportata' : ''}</span>${esc(v.testo)}${v.importante ? ' <span class="star">★</span>' : ''}</label>
      <button class="x" data-elimina="${k}|${i}" aria-label="Elimina">×</button></div>`).join('') : '<p class="muted">Nessuna voce. Aggiungine una qui sotto.</p>'}
    <form class="form" id="f-voce" data-giorno="${k}">
      <input type="text" id="f-testo" placeholder="Cosa vuoi annotare?" required autocomplete="off">
      <div class="row">
        <select id="f-cat" aria-label="Categoria">${Object.keys(CATEGORIE).map(c => `<option>${c}</option>`).join('')}</select>
        <select id="f-amb" aria-label="Ambito">${Object.keys(AMBITI).map(a => `<option${a === (filtro === 'all' ? 'Privato' : filtro) ? ' selected' : ''}>${a}</option>`).join('')}</select>
        <input type="time" id="f-ora" aria-label="Ora (facoltativa)">
      </div>
      <label class="chk"><input type="checkbox" id="f-imp"> Importante</label>
      <button class="btn main" type="submit">Aggiungi</button>
    </form>`);
  setTimeout(() => $('#f-testo') && $('#f-testo').focus(), 50);
}

/* Riconosce la categoria dalle parole, come farà la voce */
function indovina(t) {
  const s = t.toLowerCase();
  if (/ricordami|promemoria|appuntamento|riunione/.test(s)) return 'Promemoria';
  if (/^(devo|comprare|chiamare|fare|inviare|mandare|preparare|pagare)\b|da fare/.test(s)) return 'Cosa da fare';
  if (/^nota|idea/.test(s)) return 'Nota';
  return null;
}

function apriFeste(k) {
  const d = daIso(k);
  apri(`<h2>Da festeggiare <button class="btn" data-chiudi>Chiudi</button></h2>
    ${feste(d).map(f => `<div class="fe"><span><span class="k">${esc(f.tipo)}</span>${esc(f.testo)}</span></div>`).join('')}`);
}

function apriMenu() {
  const r = dati.ricorrenze.map((x, i) => [x, i]).sort((a, b) => a[0].giorno.localeCompare(b[0].giorno));
  apri(`<h2>Impostazioni <button class="btn" data-chiudi>Chiudi</button></h2>
    <h3>Mostra</h3>
    <div class="filters" role="group" aria-label="Filtro ambiti">${['all', ...Object.keys(AMBITI)].map(f =>
      `<button class="btn${f === 'all' ? '' : ' f-' + f.slice(0, 3).toLowerCase().replace('pri', 'priv')}" data-f="${f}" aria-pressed="${filtro === f}">${f === 'all' ? 'Tutto' : f}</button>`).join('')}</div>
    <h3>Ricorrenze (compleanni, onomastici, anniversari)</h3>
    <p class="muted">Per ora si inseriscono a mano. Più avanti arriveranno da Google Contatti.</p>
    ${r.map(([x, i]) => `<div class="fe"><span><span class="k">${esc(x.tipo)} · ${x.giorno.split('-').reverse().join('/')}${x.anno ? '/' + x.anno : ''}</span>${esc(x.nome)}</span><button class="x btn" data-togli="${i}" aria-label="Elimina">×</button></div>`).join('') || '<p class="muted">Nessuna ricorrenza.</p>'}
    <form class="form" id="f-ric">
      <input type="text" id="r-nome" placeholder="Nome" required autocomplete="off">
      <div class="row">
        <select id="r-tipo" aria-label="Tipo"><option>Compleanno</option><option>Onomastico</option><option>Anniversario</option></select>
        <input type="date" id="r-data" required aria-label="Data">
      </div>
      <label class="chk"><input type="checkbox" id="r-anno"> Conosco l'anno (per contare gli anni)</label>
      <button class="btn main" type="submit">Aggiungi ricorrenza</button>
    </form>
    <h3>Cose da fare non completate</h3>
    <label class="chk"><input type="checkbox" id="s-riporta"${dati.impostazioni.riporta ? ' checked' : ''}> Riportale in automatico al giorno dopo</label>
    <h3>Google Drive</h3>
    ${statoDrive()}
    <h3>Copia di sicurezza</h3>
    <p class="muted">Finché non c'è il collegamento a Drive, i dati restano su questo dispositivo. Puoi salvarne una copia o ripristinarla.</p>
    <div class="row"><button class="btn" id="s-esporta">Scarica copia</button>
    <label class="btn" style="display:inline-flex;align-items:center;justify-content:center">Ripristina copia<input type="file" id="s-importa" accept=".json" hidden></label></div>`);
}

/* ---------- Avvisi ---------- */
let tt;
function avviso(m) { const t = $('#toast'); t.textContent = m; t.hidden = false; clearTimeout(tt); tt = setTimeout(() => t.hidden = true, 2800); }

/* ---------- Navigazione ---------- */
function vai(d) { corrente = d; disegna(); const b = $('#book'); if (b) b.scrollLeft = 0; }
$('#b-prev').onclick = () => vai(piuGiorni(corrente, vista === 'settimana' ? -7 : -1));
$('#b-next').onclick = () => vai(piuGiorni(corrente, vista === 'settimana' ? 7 : 1));
$('#b-today').onclick = () => vai(oggi());
$('#b-date').onchange = e => { if (e.target.value) vai(daIso(e.target.value)); };
$('#b-week').onclick = () => { vista = vista === 'settimana' ? 'giorno' : 'settimana'; disegna(); };
$('#b-menu').onclick = apriMenu;
/* Filtro ambiti (nel menu ⋯): quando è attivo, il pulsante ⋯ prende il colore dell'ambito */
function segnaFiltro() {
  const b = $('#b-menu');
  b.style.background = filtro === 'all' ? '' : AMBITI[filtro];
  b.style.borderColor = filtro === 'all' ? '' : AMBITI[filtro];
  b.title = filtro === 'all' ? 'Altro' : 'Filtro: ' + filtro;
}
document.addEventListener('keydown', e => {
  if (e.target.closest('input,textarea,select')) return;
  if (!$('#sheet').hidden) { if (e.key === 'Escape') chiudi(); return; }
  if (e.key === 'ArrowRight') $('#b-next').click();
  if (e.key === 'ArrowLeft') $('#b-prev').click();
});

/* Sfogliare con il dito: oltre l'ultima pagina si va al giorno dopo, prima della prima al giorno prima */
let x0 = null, s0 = 0;
$('#view').addEventListener('touchstart', e => { const b = $('#book'); x0 = e.touches[0].clientX; s0 = b ? b.scrollLeft : 0; }, { passive: true });
$('#view').addEventListener('touchend', e => {
  if (x0 === null) return;
  const dx = e.changedTouches[0].clientX - x0, b = $('#book'); x0 = null;
  if (!b || vista !== 'giorno') return;
  const fine = b.scrollWidth - b.clientWidth;
  if (dx < -70 && s0 >= fine - 4) vai(piuGiorni(corrente, 1));
  else if (dx > 70 && s0 <= 4) vai(piuGiorni(corrente, -1));
});

/* ---------- Clic e modifiche ---------- */
document.addEventListener('click', e => {
  const t = e.target;
  let el;
  if ((el = t.closest('[data-postit]'))) return apriPostit(el.dataset.postit);
  if ((el = t.closest('[data-feste]'))) return apriFeste(el.dataset.feste);
  if ((el = t.closest('[data-vai]'))) { vista = 'giorno'; return vai(daIso(el.dataset.vai)); }
  if ((el = t.closest('[data-f]'))) { filtro = el.dataset.f; segnaFiltro(); chiudi(); return; }
  if (t.closest('[data-chiudi]') || t.id === 'sheet') return chiudi();
  /* Toccando un punto vuoto della pagina si apre il post-it */
  if ((el = t.closest('.page')) && !t.closest('textarea,button,a,label,input,.appt')) return apriPostit(el.dataset.data);
  if ((el = t.closest('[data-elimina]'))) {
    const [k, i] = el.dataset.elimina.split('|');
    const v = giorno(k).voci.splice(+i, 1)[0]; salva(); apriPostit(k);
    avviso(`Eliminata: ${v.testo}`);
    return;
  }
  if ((el = t.closest('[data-togli]'))) { dati.ricorrenze.splice(+el.dataset.togli, 1); salva(); apriMenu(); return; }
  if (t.id === 'd-collega') { collegaDrive(); return; }
  if (t.id === 'd-sync') { sincronizza(true); return; }
  if (t.id === 'd-scollega') { scollegaDrive(); return; }
  if (t.id === 's-esporta') {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(dati, null, 2)], { type: 'application/json' }));
    a.download = `agenda-copia-${iso(oggi())}.json`; a.click();
  }
});

document.addEventListener('change', e => {
  const t = e.target;
  if (t.dataset.spunta) {
    const [k, i] = t.dataset.spunta.split('|'), v = giorno(k).voci[+i];
    v.fatto = t.checked; v.fattoAlle = t.checked ? ora() : undefined;
    salva(); apriPostit(k);
  }
  if (t.id === 's-riporta') { dati.impostazioni.riporta = t.checked; salva(); }
  if (t.id === 's-importa' && t.files[0]) {
    t.files[0].text().then(txt => {
      const j = JSON.parse(txt);
      if (!j.giorni) throw new Error();
      dati = Object.assign({ ricorrenze: [], impostazioni: { riporta: true } }, j); salva(); chiudi(); avviso('Copia ripristinata.');
    }).catch(() => avviso('Questo file non è una copia dell\'agenda.'));
  }
});

let tn;
document.addEventListener('input', e => {
  const t = e.target;
  if (t.dataset.nota) { clearTimeout(tn); const k = t.dataset.nota, v = t.value; tn = setTimeout(() => { giorno(k).noteFineGiornata = v; salva(); }, 400); }
  if (t.id === 'f-testo') { const c = indovina(t.value); if (c) $('#f-cat').value = c; }
});

document.addEventListener('submit', e => {
  e.preventDefault();
  const f = e.target;
  if (f.id === 'f-voce') {
    const k = f.dataset.giorno, testo = $('#f-testo').value.trim();
    if (!testo) return;
    const cat = $('#f-cat').value, o = $('#f-ora').value;
    giorno(k).voci.push({
      id: nuovoId(k), categoria: cat, ambito: $('#f-amb').value, testo, ora: o || null,
      preavviso: cat === 'Promemoria' && o ? ['15 minuti prima', 'ora esatta'].concat($('#f-imp').checked ? ['giorno prima'] : []) : [],
      importante: $('#f-imp').checked, fatto: false, tag: [], progetto: null, creato: ora(), creatoDa: 'app'
    });
    salva(); apriPostit(k);
  }
  if (f.id === 'f-ric') {
    const d = $('#r-data').value; if (!d) return;
    const [y, m, g] = d.split('-');
    dati.ricorrenze.push({ tipo: $('#r-tipo').value, nome: $('#r-nome').value.trim(), giorno: `${m}-${g}`, anno: $('#r-anno').checked ? +y : null });
    salva(); apriMenu(); avviso('Ricorrenza aggiunta.');
  }
});

/* ---------- Collegamento con Google Drive ----------
   I giorni sono salvati come file AAAA-MM-GG.json nella cartella Agenda/Giorni del Drive personale,
   le ricorrenze in Agenda/impostazioni.json. Il telefono resta la copia di lavoro:
   Drive riceve le modifiche e, all'apertura, restituisce quelle fatte da altri dispositivi. */
const CLIENT_ID = '210843560071-rkvrj98vac7isdc06v5p6s7sr36i5da7.apps.googleusercontent.com';
const SCOPE = 'https://www.googleapis.com/auth/drive';
const API = 'https://www.googleapis.com/drive/v3/';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';
const CHIAVE_DRIVE = 'agenda.drive';
const IMPOSTAZIONI = '_impostazioni';
/* Cartella Agenda/Giorni del Drive di Civiltà 2.0, condivisa con l'account personale:
   ogni voce con ambito "Associazione" viene copiata lì in automatico (solo in uscita). */
const CIVILTA_GIORNI = '1ehtrqhYmKtv4JepZsrdhKO1sn130a13H';
const soloAss = k => { const g = dati.giorni[k]; return JSON.stringify({ data: k, voci: g ? g.voci.filter(v => v.ambito === 'Associazione') : [], inseritoDa: drv.email || '' }); };

let drv = (() => {
  try { return Object.assign({ collegato: false, firme: {}, remoti: {}, ids: {}, civ: {} }, JSON.parse(localStorage.getItem(CHIAVE_DRIVE)) || {}); }
  catch (e) { return { collegato: false, firme: {}, remoti: {}, ids: {} }; }
})();
function salvaDrv() { try { localStorage.setItem(CHIAVE_DRIVE, JSON.stringify(drv)); } catch (e) { /* pazienza */ } }

/* Impronta di un contenuto, per sapere se è cambiato dall'ultima sincronizzazione */
function firma(s) { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return String(h); }
const contenuto = k => k === IMPOSTAZIONI
  ? JSON.stringify({ ricorrenze: dati.ricorrenze, riporta: dati.impostazioni.riporta })
  : (JSON.stringify(dati.giorni[k]) || '');
const vuoto = g => !g || (!g.voci.length && !(g.foto || []).length && !g.noteFineGiornata);

/* Accesso */
let clientToken = null, attesaToken = null, ultimoTentativo = 0;
const tokenValido = () => drv.token && drv.scade > Date.now() + 60000;
function chiediToken(prompt) {
  if (!window.google || !google.accounts || !google.accounts.oauth2) return Promise.reject(new Error('Google non è ancora pronto, riprova tra un momento.'));
  if (attesaToken) return attesaToken;
  attesaToken = new Promise((ok, ko) => {
    clientToken = google.accounts.oauth2.initTokenClient({
      client_id: CLIENT_ID, scope: SCOPE, login_hint: drv.email || 'g.basilicata01@gmail.com',
      callback: r => {
        attesaToken = null;
        if (r.error) return ko(new Error(r.error));
        drv.token = r.access_token; drv.scade = Date.now() + (r.expires_in || 3600) * 1000; drv.collegato = true; salvaDrv(); ok();
      },
      error_callback: e => { attesaToken = null; ko(new Error(e && e.type === 'popup_closed' ? 'Accesso annullato.' : 'Accesso non riuscito.')); }
    });
    clientToken.requestAccessToken({ prompt });
  });
  return attesaToken;
}

async function api(url, opz = {}) {
  const r = await fetch(url, Object.assign({}, opz, { headers: Object.assign({ Authorization: 'Bearer ' + drv.token }, opz.headers || {}) }));
  if (r.status === 401) { drv.token = null; salvaDrv(); throw new Error('scaduto'); }
  if (!r.ok) throw new Error('Drive ha risposto ' + r.status);
  return r.status === 204 ? null : r.json();
}
const cerca = q => api(API + 'files?' + new URLSearchParams({ q, fields: 'nextPageToken,files(id,name,modifiedTime)', pageSize: '1000', spaces: 'drive' }));

/* Cartelle Agenda e Agenda/Giorni: le trova (o le crea se mancano) */
async function cartella(nome, genitore) {
  const q = `name='${nome}' and mimeType='application/vnd.google-apps.folder' and trashed=false` + (genitore ? ` and '${genitore}' in parents` : ` and 'me' in owners`);
  const r = await cerca(q);
  if (r.files.length) return r.files[0].id;
  const c = await api(API + 'files?fields=id', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: nome, mimeType: 'application/vnd.google-apps.folder', parents: genitore ? [genitore] : undefined }) });
  return c.id;
}
async function cartelle() {
  if (!drv.agenda) { drv.agenda = await cartella('Agenda'); salvaDrv(); }
  if (!drv.giorni) { drv.giorni = await cartella('Giorni', drv.agenda); salvaDrv(); }
}

async function scarica(id) {
  const r = await fetch(API + 'files/' + id + '?alt=media', { headers: { Authorization: 'Bearer ' + drv.token } });
  if (r.status === 401) { drv.token = null; throw new Error('scaduto'); }
  if (!r.ok) throw new Error('Drive ha risposto ' + r.status);
  return r.json();
}
async function invia(k) {
  const nome = k === IMPOSTAZIONI ? 'impostazioni.json' : k + '.json';
  const corpo = contenuto(k), id = drv.ids[k];
  let r;
  if (id) {
    r = await api(UPLOAD + '/' + id + '?uploadType=media&fields=id,modifiedTime', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: corpo });
  } else {
    const fd = new FormData();
    fd.append('metadata', new Blob([JSON.stringify({ name: nome, mimeType: 'application/json', parents: [k === IMPOSTAZIONI ? drv.agenda : drv.giorni] })], { type: 'application/json' }));
    fd.append('file', new Blob([corpo], { type: 'application/json' }));
    r = await api(UPLOAD + '?uploadType=multipart&fields=id,modifiedTime', { method: 'POST', body: fd });
  }
  drv.ids[k] = r.id; drv.remoti[k] = r.modifiedTime; drv.firme[k] = firma(corpo);
}

/* Unisce un giorno arrivato da Drive con quello del telefono, se sono cambiati tutti e due */
function unisci(locale, remoto) {
  const ids = new Set(locale.voci.map(v => v.id));
  return Object.assign({}, remoto, locale, {
    voci: locale.voci.concat(remoto.voci.filter(v => !ids.has(v.id))),
    foto: (locale.foto || []).concat((remoto.foto || []).filter(f => !(locale.foto || []).some(x => x.id === f.id))),
    noteFineGiornata: locale.noteFineGiornata || remoto.noteFineGiornata
  });
}

let inCorso = false, timerSync = null, statoTesto = '', statoCiv = '';
function programmaSync() {
  if (!drv.collegato || inCorso) return;
  clearTimeout(timerSync); timerSync = setTimeout(() => sincronizza(false), 3000);
}

async function sincronizza(aMano) {
  if (!drv.collegato || inCorso) return;
  if (!tokenValido()) {
    if (aMano) { try { await chiediToken(''); } catch (e) { avviso(e.message); return; } }
    else { statoTesto = 'In attesa: tocca lo schermo per ricollegare Drive.'; return; }
  }
  inCorso = true; statoTesto = 'Sincronizzazione in corso…';
  try {
    await cartelle();
    /* 1. Scarica ciò che è cambiato su Drive */
    let cambiati = 0, pagina = '';
    const remotiVisti = {};
    do {
      const r = await api(API + 'files?' + new URLSearchParams({ q: `'${drv.giorni}' in parents and trashed=false`, fields: 'nextPageToken,files(id,name,modifiedTime)', pageSize: '1000', pageToken: pagina }));
      for (const f of r.files) { const k = f.name.replace(/\.json$/, ''); if (/^\d{4}-\d{2}-\d{2}$/.test(k)) remotiVisti[k] = f; }
      pagina = r.nextPageToken || '';
    } while (pagina);
    const imp = await cerca(`name='impostazioni.json' and '${drv.agenda}' in parents and trashed=false`);
    if (imp.files[0]) remotiVisti[IMPOSTAZIONI] = imp.files[0];
    for (const [k, f] of Object.entries(remotiVisti)) {
      drv.ids[k] = f.id;
      if (drv.remoti[k] === f.modifiedTime) continue;
      const remoto = await scarica(f.id);
      const localeCambiato = drv.firme[k] !== firma(contenuto(k));
      if (k === IMPOSTAZIONI) {
        if (!localeCambiato || !drv.firme[k]) { dati.ricorrenze = remoto.ricorrenze || []; if ('riporta' in remoto) dati.impostazioni.riporta = remoto.riporta; }
        else { const nomi = new Set(dati.ricorrenze.map(x => x.nome + x.giorno)); dati.ricorrenze = dati.ricorrenze.concat((remoto.ricorrenze || []).filter(x => !nomi.has(x.nome + x.giorno))); }
      } else {
        const locale = dati.giorni[k];
        dati.giorni[k] = (!locale || !localeCambiato || !drv.firme[k] && vuoto(locale)) ? remoto : unisci(locale, remoto);
      }
      drv.remoti[k] = f.modifiedTime;
      drv.firme[k] = firma(k === IMPOSTAZIONI ? JSON.stringify(remoto) : JSON.stringify(remoto));
      cambiati++;
    }
    try { localStorage.setItem(CHIAVE, JSON.stringify(dati)); } catch (e) { /* */ }
    /* 2. Carica ciò che è cambiato sul telefono */
    let inviati = 0;
    for (const k of [...Object.keys(dati.giorni), IMPOSTAZIONI]) {
      if (k !== IMPOSTAZIONI && vuoto(dati.giorni[k]) && !drv.ids[k]) continue;
      if (drv.firme[k] === firma(contenuto(k))) continue;
      await invia(k); inviati++;
    }
    /* 3. Copia le voci "Associazione" nel Drive di Civiltà 2.0 */
    if (!drv.civ) drv.civ = {};
    let civ = 0;
    for (const k of Object.keys(dati.giorni)) {
      const corpo = soloAss(k), c = drv.civ[k], ha = JSON.parse(corpo).voci.length > 0;
      if (!ha && !c) continue;
      if (c && c.firma === firma(corpo)) continue;
      try {
        let r;
        if (c && c.id) r = await api(UPLOAD + '/' + c.id + '?uploadType=media&fields=id', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: corpo });
        else {
          const fd = new FormData();
          fd.append('metadata', new Blob([JSON.stringify({ name: k + '.json', mimeType: 'application/json', parents: [CIVILTA_GIORNI] })], { type: 'application/json' }));
          fd.append('file', new Blob([corpo], { type: 'application/json' }));
          r = await api(UPLOAD + '?uploadType=multipart&fields=id', { method: 'POST', body: fd });
        }
        drv.civ[k] = { id: r.id, firma: firma(corpo) }; civ++;
      } catch (e) { if (e.message === 'scaduto') throw e; statoCiv = 'Civiltà 2.0 non raggiungibile (' + e.message + ')'; break; }
    }
    if (civ) statoCiv = '';
    drv.ultima = new Date().toISOString(); salvaDrv();
    statoTesto = '';
    if (cambiati) disegna();
    if (aMano) avviso(cambiati || inviati ? `Drive aggiornato: ${inviati} inviati, ${cambiati} ricevuti${civ ? ', ' + civ + ' a Civiltà 2.0' : ''}.` : 'Drive è già aggiornato.');
  } catch (e) {
    statoTesto = e.message === 'scaduto' ? 'Accesso scaduto: tocca lo schermo per ricollegare Drive.' : 'Non sono riuscita a sincronizzare: ' + e.message;
    salvaDrv();
    if (aMano) avviso(statoTesto);
  } finally { inCorso = false; segnaDrive(); if (!$('#sheet').hidden && $('#d-stato')) $('#d-stato').outerHTML = statoDrive(); }
}

async function collegaDrive() {
  try {
    await chiediToken('consent');
    const io = await api(API + 'about?fields=user(emailAddress)').catch(() => null);
    if (io && io.user) drv.email = io.user.emailAddress;
    salvaDrv();
    avviso('Drive collegato. Sincronizzo…');
    await sincronizza(true);
  } catch (e) { avviso(e.message); }
}
function scollegaDrive() {
  try { if (drv.token && window.google) google.accounts.oauth2.revoke(drv.token, () => {}); } catch (e) { /* */ }
  drv = { collegato: false, firme: {}, remoti: {}, ids: {}, civ: {} }; salvaDrv(); segnaDrive(); apriMenu(); avviso('Drive scollegato. I dati restano sul telefono.');
}

function statoDrive() {
  if (!drv.collegato) return `<div id="d-stato"><p class="muted">Collega l'agenda al tuo Drive: i giorni verranno salvati nella cartella Agenda/Giorni e li ritroverai su ogni dispositivo.</p>
    <button class="btn main" id="d-collega">Collega Google Drive</button></div>`;
  const quando = drv.ultima ? new Date(drv.ultima).toLocaleString('it-IT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'mai';
  return `<div id="d-stato"><p class="muted">Collegato${drv.email ? ' a ' + esc(drv.email) : ''}. Ultima sincronizzazione: ${quando}.<br>Le voci «Associazione» vanno anche a Civiltà 2.0.${statoTesto ? '<br>' + esc(statoTesto) : ''}${statoCiv ? '<br>' + esc(statoCiv) : ''}</p>
    <div class="row"><button class="btn main" id="d-sync">Sincronizza ora</button><button class="btn" id="d-scollega">Scollega</button></div></div>`;
}
/* Un puntino sul pulsante ⋯: verde se tutto a posto, arancione se serve ricollegarsi */
function segnaDrive() {
  const b = $('#b-menu'); if (!b) return;
  b.classList.toggle('drv-ok', drv.collegato && tokenValido() && !statoTesto);
  b.classList.toggle('drv-attesa', drv.collegato && (!tokenValido() || !!statoTesto));
}

/* Quando l'accesso è scaduto, il primo tocco sullo schermo lo rinnova (Google vuole un gesto dell'utente) */
document.addEventListener('pointerdown', () => {
  if (!drv.collegato || tokenValido() || attesaToken || Date.now() - ultimoTentativo < 60000) return;
  ultimoTentativo = Date.now();
  chiediToken('').then(() => sincronizza(false)).catch(() => {});
}, true);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') sincronizza(false); });
window.addEventListener('load', () => { segnaDrive(); if (drv.collegato && tokenValido()) sincronizza(false); });

/* ---------- Avvio ---------- */
riporta();
disegna();
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
})();
