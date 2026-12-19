/* La mia agenda - versione 0.17 (0.17: nuova icona; numerino di Claude più in alto; il tasto «indietro» chiude i riquadri)
   0.16 (0.16: foto ricevute da WhatsApp e dalle altre app con «Condividi», sul giorno scelto)
   0.15 (0.15: rifiniture grafiche: testi più grandi, pulsanti tutti in basso con Nio a destra, intestazione dell'ora)
   0.14 (0.14: casella «In arrivo» di Claude su Drive e bollina con le voci nuove arrivate da Claude)
   0.13 (0.13: pulsanti Leggera/Originale leggibili; cartella, tag e commento delle foto detti a Nio)
   0.12 (0.12: invio di foto e commenti con WhatsApp, mail e le altre app, dalla galleria, dal pannello Foto e a voce con Nio)
   0.10 (0.10: "appunto per <progetto>" nel post-it va nel documento Appunti della cartella del progetto su Drive)
   0.9 (0.9: compleanni da Google Contatti e onomastici calcolati col santo del giorno)
   0.8.2 (0.8.2: ogni voce con l'orario - nota, cosa da fare o promemoria - ha l'avviso su Calendar; fotocamera in basso accanto a Claude)
   0.8.1 (promemoria con avviso tramite il calendario "Promemoria agenda" di Google Calendar; 0.8.1: niente calendari doppi)
   0.7: cartelle, tag e commenti sulle foto; ricerca
   0.6: foto sui giorni, miniature nell'agenda, originali su Drive (Associazione su Civiltà 2.0)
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

/* «rimandata da N giorni»: quanti giorni sono passati dal giorno in cui era stata scritta */
function rimandata(da, k) {
  const n = Math.round((Date.parse(k + 'T12:00:00') - Date.parse(da + 'T12:00:00')) / 86400000);
  return n === 1 ? 'rimandata da 1 giorno' : n > 1 ? `rimandata da ${n} giorni` : 'rimandata';
}

/* ---------- Stato della vista ---------- */
let corrente = oggi();
let filtro = 'all';
let vista = 'giorno';
const passa = a => filtro === 'all' || a === filtro;

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const $ = s => document.querySelector(s);

/* Ricorrenze di un giorno: quelle inserite a mano, più (dalla 0.9) i compleanni presi da Google Contatti
   e gli onomastici dei contatti calcolati col santo del giorno. Niente doppioni con quelle a mano. */
const CHIAVE_CONTATTI = 'agenda.contatti';
let contatti = (() => { try { return JSON.parse(localStorage.getItem(CHIAVE_CONTATTI)) || { quando: '', lista: [] }; } catch (e) { return { quando: '', lista: [] }; } })();
/* Chi è nato il 29 febbraio, negli anni non bisestili si festeggia il 28 */
const cadeOggi = (giorno, d, mg) => giorno === mg || (giorno === '02-29' && mg === '02-28' && giorniAnno(d.getFullYear()) === 365);
const nomiSanto = mg => ((santi[mg] && santi[mg].nomi) || []).map(n => norm(n));
let tuttiINomi = null;
/* Il nome per l'onomastico: il nome di battesimo intero (es. "Maria Grazia");
   se nel calendario non c'è, si usa la prima parola (es. "Maria") */
function nomeOnomastico(c) {
  if (!tuttiINomi) { if (!Object.keys(santi).length) return ''; tuttiINomi = new Set(Object.keys(santi).filter(k => k !== '_nota').flatMap(k => nomiSanto(k))); }
  const n = norm(c.nomeProprio);
  return tuttiINomi.has(n) ? n : n.split(' ')[0];
}
function feste(d) {
  const mg = `${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const r = dati.ricorrenze.filter(x => cadeOggi(x.giorno, d, mg)).map(x => {
    const anni = x.anno ? d.getFullYear() - x.anno : 0;
    return { tipo: x.tipo, nome: x.nome, testo: x.nome + (anni > 0 && x.tipo !== 'Onomastico' ? ` (${anni} anni)` : '') };
  });
  const gia = (tipo, nome) => r.some(x => x.tipo === tipo && norm(x.nome) === norm(nome));
  for (const c of contatti.lista) {
    if (c.giorno && cadeOggi(c.giorno, d, mg) && !gia('Compleanno', c.nome)) {
      const anni = c.anno ? d.getFullYear() - c.anno : 0;
      r.push({ tipo: 'Compleanno', nome: c.nome, testo: c.nome + (anni > 0 ? ` (${anni} anni)` : ''), contatti: true });
    }
  }
  const santo = nomiSanto(mg);
  if (santo.length) for (const c of contatti.lista) {
    const n = c.nomeProprio && nomeOnomastico(c);
    if (n && santo.includes(n) && !gia('Onomastico', c.nome)) r.push({ tipo: 'Onomastico', nome: c.nome, testo: c.nome, contatti: true });
  }
  return r;
}

/* ---------- Disegno ---------- */
const svgTorta = '<svg viewBox="0 0 40 40" fill="none" stroke="#d97a93" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 5c-6 0-9.5 4.6-9.5 9.8C10.5 21 15 25.5 20 26.5c5-1 9.5-5.5 9.5-11.7C29.5 9.6 26 5 20 5z" fill="rgba(217,122,147,.15)"/><path d="M18.5 26.5l1.5 2 1.5-2"/><path d="M20 28.5c-2 2.5 2 4 0 6.5s1.5 2.5 0 3.5" stroke="#3b5b92"/></svg>'; /* palloncino */

const svgFoto = '<svg viewBox="0 0 40 40" fill="none" stroke="#3b5b92" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M6 13h7l2.5-4h9L27 13h7v18H6z" fill="rgba(59,91,146,.1)"/><circle cx="20" cy="21.5" r="5.5"/><circle cx="30" cy="17" r=".8" fill="#3b5b92"/></svg>';

/* Foto del giorno come pila di miniature: toccandola si apre la galleria */
function pila(g, k) {
  const f = (g.foto || []).filter(x => passa(x.ambito));
  if (!f.length) return '';
  return `<button class="pile" data-galleria="${k}" aria-label="${f.length} foto del giorno">${f.slice(0, 3).map((x, k) =>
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
    <div class="mid"><ul class="appt">${appt.map(v => `<li data-postit="${k}"><b>${esc(v.ora)}</b><span class="${v.fatto ? 'done' : ''}" style="--c:${AMBITI[v.ambito]}">${esc(v.testo)}${v.importante ? ' <span class="star">★</span>' : ''}</span></li>`).join('')}</ul>${pila(g, k)}</div>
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
        <div class="ic">${aperte ? `Post-it: ${aperte} da fare` : ''}${g.noteFineGiornata ? ' · nota' : ''}${(g.foto || []).some(x => passa(x.ambito)) ? ' · 📷 ' + g.foto.filter(x => passa(x.ambito)).length : ''}</div>
      </button>`;
    }).join('')}</div>`;
  } else {
    v.innerHTML = `<div class="book" id="book">${pagina(corrente)}${pagina(piuGiorni(corrente, 1))}</div>`;
  }
  segnaBollina();
}

/* ---------- Pannelli ---------- */
/* 0.17: il tasto «indietro» del telefono chiude il riquadro aperto (post-it, foto, menu…) invece di uscire dall'agenda */
let ignoraPop = false;
window.addEventListener('popstate', () => {
  if (ignoraPop) { ignoraPop = false; if (!$('#sheet').hidden) history.pushState({ riquadro: 1 }, ''); return; }
  if (!$('#sheet').hidden) chiudi(true);
});
function apri(html) { const s = $('#sheet'); if (s.hidden && !(history.state && history.state.riquadro)) history.pushState({ riquadro: 1 }, ''); s.innerHTML = `<div class="panel" role="dialog">${html}</div>`; s.hidden = false; const f = s.querySelector('input[type=text]'); }
function chiudi(daIndietro) { if (!daIndietro && history.state && history.state.riquadro) { ignoraPop = true; history.back(); } $('#sheet').hidden = true; $('#sheet').innerHTML = ''; gal = null; if (typeof urlGal !== 'undefined' && urlGal) { URL.revokeObjectURL(urlGal); urlGal = null; } disegna(); }

function apriPostit(k) {
  const d = daIso(k), g = giorno(k);
  const voci = g.voci.map((v, i) => [v, i]).filter(([v]) => passa(v.ambito));
  const ord = [...voci.filter(([v]) => !v.fatto), ...voci.filter(([v]) => v.fatto)];
  apri(`<h2>Post-it di ${GIORNI[d.getDay()].toLowerCase()} ${d.getDate()} <button class="btn" data-chiudi>Chiudi</button></h2>
    ${ord.length ? ord.map(([v, i]) => `<div class="it${v.fatto ? ' done' : ''}" style="--c1:${CATEGORIE[v.categoria].colore};--c2:${AMBITI[v.ambito]}">
      <input type="checkbox" id="v-${i}" data-spunta="${k}|${i}"${v.fatto ? ' checked' : ''}>
      <label for="v-${i}"><span class="k">${CATEGORIE[v.categoria].icona} ${esc(v.categoria)} · ${esc(v.ambito)}${v.ora ? ' · ' + esc(v.ora) : ''}${v.riportatoDa ? ' · ' + rimandata(v.riportatoDa, k) : ''}${v.creatoDa === 'claude' ? ' · ✦ da Claude' : ''}${statoAvviso(k, v)}</span>${esc(v.testo)}${v.importante ? ' <span class="star">★</span>' : ''}${v.progetto && v.progetto.link ? ` <a class="lnk" href="${esc(v.progetto.link)}" target="_blank" rel="noopener">📁 apri Appunti</a>` : ''}</label>
      <button class="x" data-elimina="${k}|${i}" aria-label="Elimina">×</button></div>`).join('') : '<p class="muted">Nessuna voce. Aggiungine una qui sotto.</p>'}
    <form class="form" id="f-voce" data-giorno="${k}">
      <input type="text" id="f-testo" placeholder="Cosa vuoi annotare?" required autocomplete="off">
      <div class="row">
        <select id="f-cat" aria-label="Categoria">${Object.keys(CATEGORIE).map(c => `<option>${c}</option>`).join('')}</select>
        <select id="f-amb" aria-label="Ambito">${Object.keys(AMBITI).map(a => `<option${a === (filtro === 'all' ? 'Privato' : filtro) ? ' selected' : ''}>${a}</option>`).join('')}</select>
        <label class="ora-l">Ora (facoltativa)<input type="time" id="f-ora"></label>
      </div>
      <label class="chk"><input type="checkbox" id="f-imp"> Importante</label>
      <p class="muted" id="f-hint">Se metti l'ora, ti avviso sul telefono 15 minuti prima e all'ora esatta (nota, cosa da fare o promemoria); se è importante, anche il giorno prima.<br>Per un progetto scrivi «appunto per» e il nome, es. «appunto per Manga: portare i fogli»: il testo va nel documento Appunti del progetto su Drive.</p>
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
    ${feste(d).map(f => `<div class="fe"><span><span class="k">${esc(f.tipo)}${f.contatti ? ' · da Google Contatti' : ''}</span>${esc(f.testo)}</span></div>`).join('')}`);
}

function apriMenu() {
  const r = dati.ricorrenze.map((x, i) => [x, i]).sort((a, b) => a[0].giorno.localeCompare(b[0].giorno));
  apri(`<h2>Impostazioni <button class="btn" data-chiudi>Chiudi</button></h2>
    <h3>Mostra</h3>
    <div class="filters" role="group" aria-label="Filtro ambiti">${['all', ...Object.keys(AMBITI)].map(f =>
      `<button class="btn${f === 'all' ? '' : ' f-' + f.slice(0, 3).toLowerCase().replace('pri', 'priv')}" data-f="${f}" aria-pressed="${filtro === f}">${f === 'all' ? 'Tutto' : f}</button>`).join('')}</div>
    <h3>Ricorrenze (compleanni, onomastici, anniversari)</h3>
    ${statoContatti()}
    <p class="muted">Qui sotto quelle inserite a mano (per chi non è in rubrica o per gli anniversari).</p>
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

/* ---------- Foto (passo 7) ----------
   Nell'agenda resta solo una miniatura leggera (pochi KB). L'originale a piena qualità
   aspetta sul telefono (IndexedDB) solo finché non è caricato su Drive, poi viene tolto:
   - Privato e Lavoro → Drive personale, Agenda/Foto/AAAA-MM
   - Associazione     → Drive di Civiltà 2.0, Agenda/Foto/AAAA-MM (nessuna copia sul personale) */
const DB = (() => {
  let p = null;
  const apriDb = () => p || (p = new Promise((ok, ko) => {
    const r = indexedDB.open('agenda-foto', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('originali');
    r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error);
  }));
  const fai = (modo, f) => apriDb().then(db => new Promise((ok, ko) => {
    const t = db.transaction('originali', modo), q = f(t.objectStore('originali'));
    t.oncomplete = () => ok(q && q.result); t.onerror = () => ko(t.error);
  }));
  return {
    metti: (id, blob) => fai('readwrite', s => s.put(blob, id)),
    prendi: id => fai('readonly', s => s.get(id)),
    togli: id => fai('readwrite', s => s.delete(id))
  };
})();

/* Miniatura: lato lungo 220 px, JPEG leggero */
function miniatura(file) {
  return new Promise((ok, ko) => {
    const u = URL.createObjectURL(file), im = new Image();
    im.onload = () => {
      const s = Math.min(1, 220 / Math.max(im.naturalWidth, im.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.round(im.naturalWidth * s); c.height = Math.round(im.naturalHeight * s);
      c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
      URL.revokeObjectURL(u); ok(c.toDataURL('image/jpeg', 0.6));
    };
    im.onerror = () => { URL.revokeObjectURL(u); ko(new Error('Questa immagine non si apre.')); };
    im.src = u;
  });
}

/* ---------- Cartelle, tag e commenti (passo 8) ----------
   Ogni foto può stare in una cartella con sottocartelle ("Est 4 / micronizzatore"):
   le parti del percorso diventano tag da sole; altri tag si aggiungono a mano.
   I tag sono solo sulle foto (le voci del post-it si trovano con la ricerca per parole). */
const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const tagFoto = x => { const v = new Map(); for (const t of [...(x.cartella || []), ...(x.tag || [])]) if (!v.has(norm(t))) v.set(norm(t), t); return [...v.values()]; };
const percorso = x => (x.cartella || []).join(' / ');
function tutteLeFoto() { const r = []; for (const k of Object.keys(dati.giorni)) (dati.giorni[k].foto || []).forEach((x, i) => r.push([k, x, i])); return r; }
/* Tutti i tag già usati, con quante foto ciascuno (per i suggerimenti e l'Indice) */
function elencoTag() {
  const m = new Map();
  for (const [, x] of tutteLeFoto()) for (const t of tagFoto(x)) { const n = norm(t), e = m.get(n); if (e) e.n++; else m.set(n, { nome: t, n: 1 }); }
  return [...m.values()].sort((a, b) => b.n - a.n || a.nome.localeCompare(b.nome, 'it'));
}
function elencoCartelle() { return [...new Set(tutteLeFoto().map(([, x]) => percorso(x)).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'it')); }
/* Se il tag esiste già (anche con maiuscole o accenti diversi) si usa quello: niente doppioni */
function canonico(t) { const n = norm(t); const e = elencoTag().find(x => norm(x.nome) === n); return e ? e.nome : String(t).trim().replace(/\s+/g, ' '); }
const leggiCartella = s => String(s || '').split(/[\/>]/).map(p => p.trim()).filter(Boolean).map(canonico);
const datalist = () => `<datalist id="l-cart">${elencoCartelle().map(c => `<option value="${esc(c)}">`).join('')}</datalist>
  <datalist id="l-tag">${elencoTag().map(t => `<option value="${esc(t.nome)}">`).join('')}</datalist>`;
const quandoBello = s => { const d = new Date(s); return isNaN(d) ? s : d.toLocaleString('it-IT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); };

let ambitoFoto = null, cartScelta = '';
function apriFoto(k) {
  const d = daIso(k), g = giorno(k), amb = ambitoFoto || (filtro === 'all' ? 'Privato' : filtro);
  const f = (g.foto || []).map((x, i) => [x, i]).filter(([x]) => passa(x.ambito));
  apri(`<h2>Foto di ${GIORNI[d.getDay()].toLowerCase()} ${d.getDate()} <button class="btn" data-chiudi>Chiudi</button></h2>
    <h3>Ambito delle prossime foto</h3>
    <div class="filters" role="group" aria-label="Ambito">${Object.keys(AMBITI).map(a =>
      `<button class="btn f-${a.slice(0, 3).toLowerCase().replace('pri', 'priv')}" data-ambfoto="${k}|${a}" aria-pressed="${a === amb}">${a}</button>`).join('')}</div>
    <h3>Cartella (facoltativa)</h3>
    <div class="form" style="margin:0;padding:0;border:0"><input type="text" id="f-cart" list="l-cart" value="${esc(cartScelta)}" placeholder="Es. Est 4 / micronizzatore" autocomplete="off"></div>
    <p class="muted">${amb === 'Associazione' ? 'Gli originali andranno sul Drive di Civiltà 2.0' : 'Gli originali andranno sul tuo Drive'}, in Agenda/Foto/${cartScelta.trim() ? esc(leggiCartella(cartScelta).join('/')) : 'mese'}. Per una sottocartella usa la barra /. Nell'agenda resta solo una miniatura.</p>
    <div class="row">
      <label class="btn main fbtn">📷 Scatta<input type="file" accept="image/*" capture="environment" data-nuovefoto="${k}" hidden></label>
      <label class="btn fbtn">🖼 Dalla galleria<input type="file" accept="image/*" multiple data-nuovefoto="${k}" hidden></label>
    </div>
    ${f.length ? `<h3>Già sul giorno</h3>${f.length > 1 ? `<div class="row" style="margin:0 0 8px"><button class="btn" data-invia-tutte="${k}">📤 Invia tutte (${f.length})</button></div>` : ''}<div class="thumbs">${f.map(([x, i]) =>
      `<button data-vedi="${k}|${i}" style="border-color:${AMBITI[x.ambito]}"><img src="${esc(x.miniatura)}" alt="">${x.driveId ? '' : '<span class="wait" title="Da caricare su Drive">⏳</span>'}</button>`).join('')}</div>` : ''}
    ${datalist()}`);
}

async function aggiungiFoto(k, files, opz = {}) {
  /* opz (0.16, foto ricevute con «Condividi»): ambito, cartella, tag e commento scelti nel riquadro */
  const amb = opz.ambito || ambitoFoto || (filtro === 'all' ? 'Privato' : filtro), cart = leggiCartella(opz.cartella != null ? opz.cartella : cartScelta);
  const tagN = opz.tag || prossime.tag, comm = opz.commento != null ? opz.commento : prossime.commento;
  let n = 0;
  for (const file of files) {
    try {
      const id = nuovoId(k);
      const mini = await miniatura(file);
      await DB.metti(id, file);
      const t = new Date(file.lastModified || Date.now());
      giorno(k).foto = giorno(k).foto || [];
      giorno(k).foto.push({ id, ambito: amb, miniatura: mini, scattata: `${iso(t)}T${pad(t.getHours())}:${pad(t.getMinutes())}:${pad(t.getSeconds())}`,
        aggiunta: ora(), tipo: file.type || 'image/jpeg', nomeFile: null, driveId: null, drive: amb === 'Associazione' ? 'Civiltà 2.0' : 'personale',
        cartella: cart, tag: tagN.map(canonico), commenti: comm ? [{ testo: comm, quando: ora() }] : [] });
      n++;
    } catch (e) { avviso(e.message === 'Questa immagine non si apre.' ? e.message : 'Non riesco a tenere la foto sul telefono.'); }
  }
  if (n && !opz.ambito && (prossime.tag.length || prossime.commento)) prossime = { tag: [], commento: '' }; /* tag e commento detti a Nio valgono per uno scatto */
  if (n) { salva(); avviso(`${n === 1 ? 'Foto aggiunta' : n + ' foto aggiunte'}${drv.collegato ? ': la carico su Drive…' : '. Collega Drive per salvare gli originali.'}`); }
  if (!opz.ambito) apriFoto(k);
  return n;
}

/* ---------- Foto ricevute con «Condividi» (0.16) ----------
   Su Android, da WhatsApp (o dalla Galleria) si tocca «Condividi» → «Agenda».
   sw.js riceve le foto, le tiene da parte nella memoria «condivise» e apre l'agenda;
   qui compare il riquadro «Foto ricevute»: giorno (di solito oggi), ambito, cartella, tag, commento.
   Poi le foto seguono la strada solita: miniatura nell'agenda, originale su Drive. */
let ricevute = null;
async function leggiCondivise() {
  const files = []; let testo = '';
  try {
    const c = await caches.open('condivise');
    const chiavi = (await c.keys()).sort((a, b) => a.url.localeCompare(b.url));
    for (const r of chiavi) {
      const res = await c.match(r);
      if (!res) continue;
      if (r.url.endsWith('/testo')) { testo = (await res.text()).trim(); continue; }
      const b = await res.blob();
      files.push(new File([b], decodeURIComponent(res.headers.get('X-Nome') || 'foto.jpg'), { type: b.type || 'image/jpeg', lastModified: Date.now() }));
    }
  } catch (e) { /* niente foto in attesa */ }
  return { files, testo };
}
async function svuotaCondivise() { try { await caches.delete('condivise'); } catch (e) { /* pazienza */ } }
async function controllaCondivise() {
  if (/[?&]condivise=/.test(location.search)) history.replaceState(null, '', location.pathname);
  if (!('caches' in window)) return;
  const { files, testo } = await leggiCondivise();
  if (!files.length) { if (testo) await svuotaCondivise(); return; }
  ricevute = { files, testo, urls: files.map(f => URL.createObjectURL(f)), ambito: filtro === 'all' ? 'Privato' : filtro };
  apriRicevute();
}
const nomeGiorno = k => { const d = daIso(k); return k === iso(oggi()) ? 'oggi' : `${GIORNI[d.getDay()].toLowerCase()} ${d.getDate()}/${d.getMonth() + 1}`; };
function testoDestinazione() {
  const r = ricevute, cart = $('#ric-cart') ? $('#ric-cart').value : '';
  return `${r.ambito === 'Associazione' ? 'Gli originali andranno sul Drive di Civiltà 2.0' : 'Gli originali andranno sul tuo Drive'}, in Agenda/Foto/${cart.trim() ? leggiCartella(cart).join('/') : 'mese'}. Nell'agenda resta solo una miniatura.`;
}
function apriRicevute() {
  const r = ricevute, k = iso(oggi());
  apri(`<h2>Foto ricevute (${r.files.length}) <button class="btn" data-ric-annulla>Annulla</button></h2>
    <div class="thumbs">${r.urls.map(u => `<button type="button" tabindex="-1"><img src="${u}" alt=""></button>`).join('')}</div>
    <div class="form" style="margin:0;padding:0;border:0">
      <h3>Giorno: <span id="ric-quando">${nomeGiorno(k)}</span></h3>
      <input type="date" id="ric-giorno" value="${k}" aria-label="Giorno dove mettere le foto">
    </div>
    <h3>Ambito</h3>
    <div class="filters" role="group" aria-label="Ambito">${Object.keys(AMBITI).map(a =>
      `<button class="btn f-${a.slice(0, 3).toLowerCase().replace('pri', 'priv')}" data-ric-amb="${a}" aria-pressed="${a === r.ambito}">${a}</button>`).join('')}</div>
    <div class="form" style="margin:0;padding:0;border:0">
      <h3>Cartella (facoltativa)</h3>
      <input type="text" id="ric-cart" list="l-cart" placeholder="Es. Manga / festa" autocomplete="off">
      <h3>Tag (facoltativi, separati da virgola)</h3>
      <input type="text" id="ric-tag" placeholder="Es. bambini, festa" autocomplete="off">
      <h3>Commento (facoltativo)</h3>
      <input type="text" id="ric-comm" value="${esc(r.testo)}" autocomplete="off">
    </div>
    <p class="muted" id="ric-dove">${esc(testoDestinazione())}</p>
    <div class="row"><button class="btn main" data-ric-salva>Salva</button></div>
    ${datalist()}`);
}
function finisciRicevute() { if (ricevute) ricevute.urls.forEach(u => URL.revokeObjectURL(u)); ricevute = null; }
async function salvaRicevute(btn) {
  const r = ricevute; if (!r) return;
  btn.disabled = true; btn.textContent = 'Salvo…';
  const k = /^\d{4}-\d{2}-\d{2}$/.test($('#ric-giorno').value) ? $('#ric-giorno').value : iso(oggi());
  const tag = $('#ric-tag').value.split(',').map(x => x.trim()).filter(Boolean);
  const n = await aggiungiFoto(k, r.files, { ambito: r.ambito, cartella: $('#ric-cart').value, tag, commento: $('#ric-comm').value.trim() });
  if (!n) { btn.disabled = false; btn.textContent = 'Salva'; return; }
  await svuotaCondivise(); finisciRicevute(); chiudi();
  vista = 'giorno'; vai(daIso(k));
}

/* Galleria a schermo intero, con cartella, tag e commenti sotto la foto */
let gal = null;
function apriGalleria(k, i) {
  const lista = (giorno(k).foto || []).map((x, j) => [x, j]).filter(([x]) => passa(x.ambito)).map(([, j]) => j);
  if (!lista.length) return;
  gal = { k, lista, pos: Math.max(0, lista.indexOf(i)) };
  mostraGalleria();
}
const fotoCorrente = () => gal && giorno(gal.k).foto[gal.lista[gal.pos]];
let urlGal = null;
async function mostraGalleria() {
  const { k, lista, pos } = gal, x = fotoCorrente(), d = daIso(k);
  const s = $('#sheet');
  s.innerHTML = `<div class="gal" role="dialog" aria-label="Foto">
    <div class="gtop"><span>${d.getDate()} ${MESI[d.getMonth()].toLowerCase()} · ${pos + 1}/${lista.length} · <b style="color:${AMBITI[x.ambito]};background:#fff;padding:0 6px;border-radius:8px">${esc(x.ambito)}</b></span><button class="btn gb" data-chiudi>Chiudi</button></div>
    <img id="g-img" src="${esc(x.miniatura)}" alt="">
    <div class="gbot">
      ${lista.length > 1 ? '<button class="btn gb" data-gal="-1" aria-label="Foto precedente">‹</button>' : ''}
      <span id="g-stato">${x.driveId ? 'Carico l\'originale…' : 'In attesa di caricamento su Drive'}</span>
      ${x.driveId ? `<a class="btn gb" href="https://drive.google.com/file/d/${esc(x.driveId)}/view" target="_blank" rel="noopener">Apri su Drive</a>` : ''}
      <button class="btn gb" data-invia-foto>📤 Invia</button>
      <button class="btn gb" data-togli-foto="${k}|${lista[pos]}">Togli</button>
      ${lista.length > 1 ? '<button class="btn gb" data-gal="1" aria-label="Foto successiva">›</button>' : ''}
    </div>
    <div class="gdet" id="g-det"></div></div>`;
  s.hidden = false;
  dettagliFoto();
  if (urlGal) { URL.revokeObjectURL(urlGal); urlGal = null; }
  try {
    let blob = await DB.prendi(x.id).catch(() => null);
    if (!blob && x.driveId && tokenValido()) {
      const r = await fetch(API + 'files/' + x.driveId + '?alt=media', { headers: { Authorization: 'Bearer ' + drv.token } });
      if (r.ok) blob = await r.blob();
    }
    if (!gal || fotoCorrente() !== x) return;
    const st = $('#g-stato');
    if (blob) { urlGal = URL.createObjectURL(blob); $('#g-img').src = urlGal; if (st && x.driveId) st.textContent = ''; }
    else if (st && x.driveId) st.textContent = 'Senza rete vedi solo la miniatura';
  } catch (e) { /* resta la miniatura */ }
}
function dettagliFoto() {
  const x = fotoCorrente(), el = $('#g-det');
  if (!x || !el) return;
  const daCart = new Set((x.cartella || []).map(norm));
  el.innerHTML = `
    <h3>Cartella</h3>
    <form class="gf" id="g-fcart"><input type="text" id="g-cart" list="l-cart" value="${esc(percorso(x))}" placeholder="Nessuna (cartella del mese)" autocomplete="off"><button class="btn" type="submit">Salva</button></form>
    <h3>Tag</h3>
    <div class="chips">${tagFoto(x).map(t => daCart.has(norm(t))
      ? `<span class="chip cart" title="Dalla cartella">📁 ${esc(t)}</span>`
      : `<span class="chip">${esc(t)}<button data-togli-tag="${esc(t)}" aria-label="Togli il tag ${esc(t)}">×</button></span>`).join('') || '<span class="muted">Nessun tag.</span>'}</div>
    <form class="gf" id="g-ftag"><input type="text" id="g-tag" list="l-tag" placeholder="Nuovo tag" autocomplete="off"><button class="btn" type="submit">Aggiungi</button></form>
    <h3>Commenti</h3>
    ${(x.commenti || []).map((c, i) => `<div class="comm"><span><span class="k">${esc(quandoBello(c.quando))}</span>${esc(c.testo)}</span><button class="x btn" data-togli-comm="${i}" aria-label="Elimina commento">×</button></div>`).join('') || '<p class="muted">Nessun commento.</p>'}
    <form class="gf col" id="g-fcomm"><textarea id="g-comm" rows="2" placeholder="Scrivi un commento (o detta con il microfono della tastiera)"></textarea><button class="btn main" type="submit">Aggiungi commento</button></form>
    ${datalist()}`;
}
function modificaFoto(f) { const x = fotoCorrente(); if (!x) return; f(x); salva(); dettagliFoto(); }

/* ---------- Ricerca ----------
   Cerca le parole in voci del post-it, note di fine giornata, tag/cartelle e commenti delle foto.
   Risultati dal più recente. Rispetta il filtro degli ambiti. */
function trova(q) {
  const parole = norm(q).split(' ').filter(Boolean);
  if (!parole.length) return [];
  const ok = s => { const t = norm(s); return parole.every(p => t.includes(p)); };
  const r = [];
  for (const k of Object.keys(dati.giorni).sort().reverse()) {
    const g = dati.giorni[k];
    (g.foto || []).forEach((x, i) => {
      if (passa(x.ambito) && ok([...tagFoto(x), ...(x.commenti || []).map(c => c.testo)].join(' '))) r.push({ k, foto: i, x });
    });
    g.voci.forEach(v => { if (passa(v.ambito) && ok(v.testo)) r.push({ k, voce: v }); });
    if (g.noteFineGiornata && ok(g.noteFineGiornata)) r.push({ k, nota: g.noteFineGiornata });
    if (r.length >= 200) break;
  }
  return r;
}
let ultimaRicerca = '';
function apriCerca() {
  const tags = elencoTag();
  apri(`<h2>Cerca <button class="btn" data-chiudi>Chiudi</button></h2>
    <div class="form" style="margin:0;padding:0;border:0"><input type="text" id="c-q" value="${esc(ultimaRicerca)}" placeholder="Parole o tag…" autocomplete="off" enterkeyhint="search"></div>
    ${tags.length ? `<h3>Tag delle foto</h3><div class="chips">${tags.slice(0, 40).map(t => `<button class="chip t" data-cercatag="${esc(t.nome)}">${esc(t.nome)} <small>${t.n}</small></button>`).join('')}</div>` : ''}
    <div id="c-ris"></div>`);
  risultati();
  setTimeout(() => $('#c-q') && $('#c-q').focus(), 50);
}
function risultati() {
  const el = $('#c-ris'); if (!el) return;
  const r = trova(ultimaRicerca);
  if (!ultimaRicerca.trim()) { el.innerHTML = ''; return; }
  el.innerHTML = `<h3>${r.length ? r.length + (r.length === 1 ? ' risultato' : ' risultati') : 'Nessun risultato'}</h3>` + r.map(o => {
    const d = daIso(o.k), quando = `${GIORNI[d.getDay()].slice(0, 3)} ${d.getDate()} ${MESI[d.getMonth()].slice(0, 3).toLowerCase()} ${d.getFullYear()}`;
    if (o.x) return `<button class="ris" data-risultato="${o.k}|${o.foto}" style="--c:${AMBITI[o.x.ambito]}"><img src="${esc(o.x.miniatura)}" alt=""><span><span class="k">${quando} · Foto · ${esc(o.x.ambito)}</span>${esc(tagFoto(o.x).join(', ') || 'senza tag')}${(o.x.commenti || []).length ? '<br><i>' + esc(o.x.commenti.map(c => c.testo).join(' · ')) + '</i>' : ''}</span></button>`;
    if (o.voce) return `<button class="ris" data-risultato="${o.k}|v" style="--c:${AMBITI[o.voce.ambito]}"><span><span class="k">${quando} · ${CATEGORIE[o.voce.categoria].icona} ${esc(o.voce.categoria)} · ${esc(o.voce.ambito)}</span>${esc(o.voce.testo)}</span></button>`;
    return `<button class="ris" data-risultato="${o.k}|n"><span><span class="k">${quando} · Nota di fine giornata</span>${esc(o.nota.length > 140 ? o.nota.slice(0, 140) + '…' : o.nota)}</span></button>`;
  }).join('');
}

/* ---------- Invio di foto e commenti (passo 12, versione 0.12) ----------
   Le foto si mandano con il menu Condividi del telefono: si sceglie l'app (WhatsApp, Gmail…)
   e lì il destinatario, così l'invio lo fa sempre l'utente. Il messaggio è il commento della foto
   (modificabile). «Leggera» = lato lungo 1600 px, va bene per WhatsApp e mail; «Originale» = piena qualità.
   Il file va preparato prima del tocco finale: il telefono apre il menu Condividi solo subito dopo un tocco. */
async function blobOriginale(x) {
  let b = await DB.prendi(x.id).catch(() => null);
  if (!b && x.driveId) {
    if (!tokenValido()) throw new Error('Per prendere l\'originale da Drive serve il collegamento a Google: tocca lo schermo e riprova.');
    const r = await fetch(API + 'files/' + x.driveId + '?alt=media', { headers: { Authorization: 'Bearer ' + drv.token } });
    if (!r.ok) throw new Error('Drive non mi dà l\'originale (' + r.status + ').');
    b = await r.blob();
  }
  if (!b) b = await (await fetch(x.miniatura)).blob(); /* ultima spiaggia: la miniatura */
  return b;
}
function riduci(blob, lato) {
  return new Promise(ok => {
    const u = URL.createObjectURL(blob), im = new Image();
    im.onload = () => {
      const s = Math.min(1, lato / Math.max(im.naturalWidth, im.naturalHeight));
      if (s === 1 && blob.size < 1.5e6) { URL.revokeObjectURL(u); return ok(blob); }
      const c = document.createElement('canvas');
      c.width = Math.round(im.naturalWidth * s); c.height = Math.round(im.naturalHeight * s);
      c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
      URL.revokeObjectURL(u);
      c.toBlob(b => ok(b || blob), 'image/jpeg', 0.85);
    };
    im.onerror = () => { URL.revokeObjectURL(u); ok(blob); };
    im.src = u;
  });
}
const visibili = k => (giorno(k).foto || []).map((x, i) => [x, i]).filter(([x]) => passa(x.ambito));
/* quali: 'ultima', 'tutte' oppure un elenco di posizioni nel giorno */
async function preparaInvio(k, quali, qualita) {
  const tutte = visibili(k);
  if (!tutte.length) throw new Error(`Non ci sono foto ${k === iso(oggi()) ? 'oggi' : 'in quel giorno'}${filtro !== 'all' ? ' (con il filtro ' + filtro + ')' : ''}.`);
  const scelte = quali === 'tutte' ? tutte : quali === 'ultima' ? tutte.slice(-1) : tutte.filter(([, i]) => quali.includes(i));
  const d = daIso(k), files = [];
  let n = 0;
  for (const [x] of scelte) {
    n++;
    let b = await blobOriginale(x);
    if (qualita !== 'originale') b = await riduci(b, 1600);
    const est = /png/.test(b.type) ? 'png' : 'jpg';
    files.push(new File([b], `Foto ${d.getDate()} ${MESI[d.getMonth()].toLowerCase()} ${d.getFullYear()}${scelte.length > 1 ? ' ' + n : ''}.${est}`, { type: b.type || 'image/jpeg' }));
  }
  const comm = scelte.map(([x], j) => {
    const c = (x.commenti || []).map(c => c.testo).join('\n');
    return c && scelte.length > 1 ? `Foto ${j + 1}: ${c}` : c;
  }).filter(Boolean).join('\n');
  return { files, testo: comm, ridotte: qualita !== 'originale', titolo: `Foto del ${d.getDate()} ${MESI[d.getMonth()].toLowerCase()}`,
    miniature: scelte.map(([x]) => x.miniatura), links: scelte.filter(([x]) => x.driveId).map(([x]) => 'https://drive.google.com/file/d/' + x.driveId + '/view') };
}
/* Apre il menu Condividi del telefono; dove non c'è (alcuni computer) scarica le foto e prepara la mail */
function condividi(p, testo, opz = {}) {
  const dati = { files: p.files, title: p.titolo };
  if (testo) dati.text = testo;
  if (navigator.canShare && navigator.share && navigator.canShare({ files: p.files })) {
    navigator.share(dati).then(() => avviso('Inviata all\'app scelta.')).catch(e => {
      if (e && e.name === 'AbortError') avviso('Invio annullato.');
      else { avviso('Il menu Condividi non si è aperto: riprova.'); }
    });
    return 'menu';
  }
  for (const f of p.files) {
    const a = document.createElement('a'), u = URL.createObjectURL(f);
    a.href = u; a.download = f.name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 60000);
  }
  const corpo = [testo, p.links.length ? 'Su Drive: ' + p.links.join('\n') : ''].filter(Boolean).join('\n\n');
  if (opz.canale === 'mail') location.href = `mailto:${opz.mail || ''}?subject=${encodeURIComponent(p.titolo)}&body=${encodeURIComponent(corpo)}`;
  else if (opz.canale === 'whatsapp') window.open('https://wa.me/?text=' + encodeURIComponent(corpo), '_blank', 'noopener');
  avviso('Qui non c\'è il menu Condividi: ho scaricato la foto, allegala tu.');
  return 'scaricata';
}
/* Riquadro «Invia» nella galleria */
let invio = null;
async function apriInvio() {
  const x = fotoCorrente(), el = $('#g-det');
  if (!x || !el) return;
  const vecchio = $('#g-inv'); if (vecchio) vecchio.remove();
  invio = { k: gal.k, i: gal.lista[gal.pos], qualita: (invio && invio.qualita) || 'leggera', p: null, giro: 0 };
  const box = document.createElement('div');
  box.id = 'g-inv';
  box.style.cssText = 'border:2px solid var(--ass,#3b5b92);border-radius:12px;padding:8px 10px;margin:0 0 12px';
  box.innerHTML = `<h3 style="margin-top:2px">Invia la foto</h3>
    <form class="gf col" onsubmit="return false"><textarea id="i-testo" rows="2" placeholder="Messaggio (facoltativo)">${esc((x.commenti || []).map(c => c.testo).join('\n'))}</textarea></form>
    <div class="filters" role="group" aria-label="Qualità">
      <button class="btn" data-qual="leggera" aria-pressed="${invio.qualita === 'leggera'}">Leggera</button>
      <button class="btn" data-qual="originale" aria-pressed="${invio.qualita === 'originale'}">Originale</button></div>
    <p class="muted" id="i-stato">Preparo la foto…</p>
    <div class="row"><button class="btn main" id="i-via" disabled>📤 Scegli l'app</button><button class="btn" data-inv-chiudi>Annulla</button></div>
    <p class="muted">Si apre il menu Condividi: scegli WhatsApp, Gmail o un'altra app, e lì il destinatario. L'invio lo fai tu.</p>`;
  el.prepend(box);
  box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  preparaRiquadro();
}
async function preparaRiquadro() {
  const g = ++invio.giro, st = $('#i-stato'), b = $('#i-via');
  invio.p = null; if (b) b.disabled = true; if (st) st.textContent = invio.qualita === 'originale' ? 'Preparo l\'originale…' : 'Preparo la foto…';
  try {
    const p = await preparaInvio(invio.k, [invio.i], invio.qualita);
    if (!invio || g !== invio.giro) return;
    invio.p = p;
    if ($('#i-stato')) $('#i-stato').textContent = `Pronta (${p.files[0].size < 1048576 ? Math.max(1, Math.round(p.files[0].size / 1024)) + ' KB' : (p.files[0].size / 1048576).toFixed(1).replace('.', ',') + ' MB'}).`;
    if ($('#i-via')) $('#i-via').disabled = false;
  } catch (e) { if ($('#i-stato')) $('#i-stato').textContent = e.message; }
}
/* «Invia tutte» nel pannello Foto: primo tocco prepara, secondo tocco apre il menu Condividi */
let tutteInvio = null;
async function invioTutte(btn) {
  const k = btn.dataset.inviaTutte;
  if (tutteInvio && tutteInvio.k === k && tutteInvio.p) {
    condividi(tutteInvio.p, tutteInvio.p.testo); tutteInvio = null;
    btn.textContent = `📤 Invia tutte (${visibili(k).length})`; return;
  }
  tutteInvio = { k, p: null };
  btn.disabled = true; btn.textContent = 'Preparo le foto…';
  try {
    const p = await preparaInvio(k, 'tutte', 'leggera');
    if (!tutteInvio || tutteInvio.k !== k) return;
    tutteInvio.p = p;
    btn.textContent = `📤 Pronte: tocca per scegliere l'app`;
  } catch (e) { tutteInvio = null; btn.textContent = e.message; }
  btn.disabled = false;
}
/* ---------- 0.13: archiviare le foto a voce con Nio ----------
   «foto nella cartella Manga, tag festa, commento prova» sistema l'ultima foto del giorno aperto
   («tutte le foto di oggi nella cartella…» le sistema tutte). Detto insieme a «fai una foto…»
   vale invece per la prossima foto: cartella, tag e commento sono già pronti prima dello scatto. */
let prossime = { tag: [], commento: '' };
function archiviaFoto(k, tutte, o) {
  const lista = visibili(k);
  if (!lista.length) throw new Error(`Non ci sono foto ${k === iso(oggi()) ? 'oggi' : 'in quel giorno'}${filtro !== 'all' ? ' (con il filtro ' + filtro + ')' : ''}.`);
  /* galleria aperta su quel giorno: vale per la foto che si sta guardando */
  const inGal = !tutte && gal && gal.k === k && fotoCorrente();
  const scelte = tutte ? lista : inGal ? [[fotoCorrente(), gal.lista[gal.pos]]] : lista.slice(-1);
  for (const [x] of scelte) {
    if (o.cartella) x.cartella = leggiCartella(o.cartella);
    for (const t of o.tag || []) { const c = canonico(t); if (!tagFoto(x).some(y => norm(y) === norm(c))) (x.tag = x.tag || []).push(c); }
    if (o.commento) (x.commenti = x.commenti || []).push({ testo: o.commento, quando: ora() });
  }
  salva();
  if (inGal) dettagliFoto(); else disegna();
  return { n: scelte.length, inGal: !!inGal, miniature: scelte.map(([x]) => x.miniatura), suDrive: scelte.some(([x]) => x.driveId) };
}
function preparaProssime(o) {
  if (o.cartella) cartScelta = leggiCartella(o.cartella).join(' / ');
  prossime = { tag: o.tag || [], commento: o.commento || '' };
}
/* Per Nio (assistente vocale) */
window.Agenda = { preparaInvio, condividi, archiviaFoto, preparaProssime, apriDaClaude, nuoveDaClaude, giornoCorrente: () => iso(corrente), versione: '0.14' };

/* Cartelle delle foto su Drive (personale o Civiltà): Agenda/Foto/<cartella>/<sottocartella>, oppure Agenda/Foto/AAAA-MM */
const partiDrive = (k, x) => (x.cartella && x.cartella.length ? x.cartella : [k.slice(0, 7)]);
async function cartellaFoto(ass, parti) {
  drv.cartFoto = drv.cartFoto || {};
  let chiave = (ass ? 'c:' : 'p:') + 'Foto';
  if (!drv.cartFoto[chiave]) {
    let agenda = drv.agenda;
    if (ass) agenda = (await api(API + 'files/' + CIVILTA_GIORNI + '?fields=parents')).parents[0];
    drv.cartFoto[chiave] = await cartella('Foto', agenda);
  }
  let cur = drv.cartFoto[chiave];
  for (const p of parti) {
    chiave += '/' + p;
    if (!drv.cartFoto[chiave]) drv.cartFoto[chiave] = await cartella(p, cur);
    cur = drv.cartFoto[chiave];
  }
  salvaDrv();
  return cur;
}
/* Descrizione del file su Drive: giorno, ambito, tag e commenti (servirà anche per i social) */
const descrizione = (k, x) => [`Agenda · giorno ${k} · ambito ${x.ambito} · aggiunta ${x.aggiunta.replace('T', ' ')}`,
  tagFoto(x).length ? 'Tag: ' + tagFoto(x).join(', ') : '',
  ...(x.commenti || []).map(c => `${c.quando.replace('T', ' ')} — ${c.testo}`)].filter(Boolean).join('\n');

/* Carica un originale con il caricamento "a riprese" di Drive (va bene anche per foto oltre i 5 MB) */
async function caricaFoto(k, x) {
  const blob = await DB.prendi(x.id);
  if (!blob) return false; /* l'originale è su un altro dispositivo: lo caricherà quello */
  const ass = x.ambito === 'Associazione', parti = partiDrive(k, x);
  const cart = await cartellaFoto(ass, parti);
  const est = (x.tipo.split('/')[1] || 'jpg').replace('jpeg', 'jpg');
  const nome = `${k} ${x.scattata.slice(11).replace(/:/g, '.')} - ${x.ambito}.${est}`;
  const descr = descrizione(k, x);
  const meta = { name: nome, parents: [cart], mimeType: x.tipo, description: descr,
    appProperties: { agendaId: x.id, giorno: k, ambito: x.ambito } };
  const r1 = await fetch(UPLOAD + '?uploadType=resumable&fields=id', { method: 'POST',
    headers: { Authorization: 'Bearer ' + drv.token, 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': x.tipo },
    body: JSON.stringify(meta) });
  if (r1.status === 401) { drv.token = null; throw new Error('scaduto'); }
  if (!r1.ok) throw new Error('Drive ha risposto ' + r1.status);
  const dove = r1.headers.get('Location');
  const r2 = await fetch(dove, { method: 'PUT', headers: { 'Content-Type': x.tipo }, body: blob });
  if (!r2.ok) throw new Error('Drive ha risposto ' + r2.status);
  const j = await r2.json();
  x.driveId = j.id; x.nomeFile = nome; x.dove = parti.join('/'); x.descrFirma = firma(descr);
  await DB.togli(x.id).catch(() => {});
  return true;
}
/* Foto già su Drive: se è cambiata la cartella la sposta, se sono cambiati tag o commenti aggiorna la descrizione */
async function aggiornaFotoDrive(k, x) {
  const ass = x.ambito === 'Associazione', parti = partiDrive(k, x), descr = descrizione(k, x);
  if (x.dove === undefined) x.dove = k.slice(0, 7); /* foto caricate con la versione 0.6 */
  const sposta = x.dove !== parti.join('/');
  if (!sposta && x.descrFirma === firma(descr)) return false;
  let q = '?fields=id';
  if (sposta) q += '&addParents=' + await cartellaFoto(ass, parti) + '&removeParents=' + await cartellaFoto(ass, x.dove.split('/'));
  await api(API + 'files/' + x.driveId + q, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ description: descr }) });
  x.dove = parti.join('/'); x.descrFirma = firma(descr);
  return true;
}
async function caricaFotoInAttesa() {
  let n = 0, agg = 0;
  for (const k of Object.keys(dati.giorni)) {
    for (const x of dati.giorni[k].foto || []) {
      try {
        if (!x.driveId) { if (await caricaFoto(k, x)) n++; }
        else if (await aggiornaFotoDrive(k, x)) agg++;
      } catch (e) { if (e.message === 'scaduto') throw e; statoCiv = 'Foto non sistemata su Drive (' + e.message + '), riprovo più tardi'; }
    }
  }
  if (n || agg) try { localStorage.setItem(CHIAVE, JSON.stringify(dati)); } catch (e) { /* */ }
  return n;
}
/* Indice dei tag: Agenda/Indice/tag.json sul Drive personale */
async function aggiornaIndice() {
  const corpo = JSON.stringify({ aggiornato: ora(), tag: elencoTag(), cartelle: elencoCartelle() }, null, 1);
  const f = firma(corpo.replace(/"aggiornato": "[^"]*"/, ''));
  if (drv.indiceFirma === f) return;
  if (!drv.indice) drv.indice = await cartella('Indice', drv.agenda);
  if (!drv.indiceId) { const e = await cerca(`name='tag.json' and '${drv.indice}' in parents and trashed=false`); if (e.files[0]) drv.indiceId = e.files[0].id; }
  let r;
  if (drv.indiceId) r = await api(UPLOAD + '/' + drv.indiceId + '?uploadType=media&fields=id', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: corpo });
  else {
    const fd = new FormData();
    fd.append('metadata', new Blob([JSON.stringify({ name: 'tag.json', mimeType: 'application/json', parents: [drv.indice] })], { type: 'application/json' }));
    fd.append('file', new Blob([corpo], { type: 'application/json' }));
    r = await api(UPLOAD + '?uploadType=multipart&fields=id', { method: 'POST', body: fd });
  }
  drv.indiceId = r.id; drv.indiceFirma = f;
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
$('#b-cerca').onclick = apriCerca;
$('#b-foto').onclick = () => { ambitoFoto = null; apriFoto(iso(corrente)); };
/* Filtro ambiti (nel menu ⋯): quando è attivo, il pulsante ⋯ prende il colore dell'ambito */
function segnaFiltro() {
  const b = $('#b-menu');
  b.style.background = filtro === 'all' ? '' : AMBITI[filtro];
  b.style.borderColor = filtro === 'all' ? '' : AMBITI[filtro];
  b.title = filtro === 'all' ? 'Altro' : 'Filtro: ' + filtro;
}
document.addEventListener('keydown', e => {
  if (e.target.closest('input,textarea,select')) return;
  if (!$('#sheet').hidden) {
    if (e.key === 'Escape') chiudi();
    if (gal && $('.gal') && gal.lista.length > 1 && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) { gal.pos = (gal.pos + (e.key === 'ArrowRight' ? 1 : -1) + gal.lista.length) % gal.lista.length; mostraGalleria(); }
    return;
  }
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

/* Nella galleria si sfoglia con il dito */
let gx = null;
$('#sheet').addEventListener('touchstart', e => { gx = gal ? e.touches[0].clientX : null; }, { passive: true });
$('#sheet').addEventListener('touchend', e => {
  if (gx === null || !gal || gal.lista.length < 2) return;
  const dx = e.changedTouches[0].clientX - gx; gx = null;
  if (Math.abs(dx) > 60) { gal.pos = (gal.pos + (dx < 0 ? 1 : -1) + gal.lista.length) % gal.lista.length; mostraGalleria(); }
});

/* ---------- Clic e modifiche ---------- */
document.addEventListener('click', e => {
  /* 0.14: bollina e pannello «Da Claude» */
  { const t0 = e.target;
    if (t0.closest('#claude-n')) { e.preventDefault(); return apriDaClaude(); }
    const cv = t0.closest('[data-claude-vai]');
    if (cv) { const [k, id] = cv.dataset.claudeVai.split('|'); const v = giorno(k).voci.find(x => x.id === id); if (v) v.vista = true; salva(); chiudi(); vista = 'giorno'; return vai(daIso(k)); }
    if (t0.closest('[data-claude-viste]')) { for (const [, v] of nuoveDaClaude()) v.vista = true; salva(); chiudi(); return avviso('Fatto: tutte viste.'); } }
  const t = e.target;
  let el;
  if ((el = t.closest('[data-postit]'))) return apriPostit(el.dataset.postit);
  if ((el = t.closest('[data-feste]'))) return apriFeste(el.dataset.feste);
  if ((el = t.closest('[data-foto]'))) return apriFoto(el.dataset.foto);
  if ((el = t.closest('[data-galleria]'))) return apriGalleria(el.dataset.galleria, -1);
  if ((el = t.closest('[data-vedi]'))) { const [k, i] = el.dataset.vedi.split('|'); return apriGalleria(k, +i); }
  /* 0.16: riquadro «Foto ricevute» */
  if ((el = t.closest('[data-ric-amb]')) && ricevute) {
    ricevute.ambito = el.dataset.ricAmb;
    el.parentNode.querySelectorAll('[data-ric-amb]').forEach(b => b.setAttribute('aria-pressed', b === el));
    $('#ric-dove').textContent = testoDestinazione(); return;
  }
  if ((el = t.closest('[data-ric-salva]'))) return salvaRicevute(el);
  if (t.closest('[data-ric-annulla]')) { svuotaCondivise(); finisciRicevute(); chiudi(); return avviso('Foto ricevute non salvate.'); }
  if ((el = t.closest('[data-ambfoto]'))) { const [k, a] = el.dataset.ambfoto.split('|'); ambitoFoto = a; return apriFoto(k); }
  if ((el = t.closest('[data-cercatag]'))) { ultimaRicerca = el.dataset.cercatag; $('#c-q').value = ultimaRicerca; return risultati(); }
  if ((el = t.closest('[data-risultato]'))) {
    const [k, i] = el.dataset.risultato.split('|');
    chiudi(); vista = 'giorno'; vai(daIso(k));
    if (i === 'v') apriPostit(k); else if (i !== 'n') apriGalleria(k, +i);
    return;
  }
  if ((el = t.closest('[data-togli-tag]'))) { const n = norm(el.dataset.togliTag); return modificaFoto(x => { x.tag = (x.tag || []).filter(t => norm(t) !== n); }); }
  if ((el = t.closest('[data-togli-comm]'))) { if (!confirm('Eliminare questo commento?')) return; return modificaFoto(x => { x.commenti.splice(+el.dataset.togliComm, 1); }); }
  if (t.closest('[data-invia-foto]')) return apriInvio();
  if ((el = t.closest('[data-invia-tutte]'))) return invioTutte(el);
  if ((el = t.closest('[data-qual]'))) {
    if (!invio) return;
    invio.qualita = el.dataset.qual;
    document.querySelectorAll('[data-qual]').forEach(b => b.setAttribute('aria-pressed', b.dataset.qual === invio.qualita));
    return preparaRiquadro();
  }
  if (t.id === 'i-via') { if (invio && invio.p) condividi(invio.p, ($('#i-testo') ? $('#i-testo').value.trim() : '')); return; }
  if (t.closest('[data-inv-chiudi]')) { invio = null; const b = $('#g-inv'); if (b) b.remove(); return; }
  if ((el = t.closest('[data-gal]'))) { gal.pos = (gal.pos + +el.dataset.gal + gal.lista.length) % gal.lista.length; return mostraGalleria(); }
  if ((el = t.closest('[data-togli-foto]'))) {
    const [k, i] = el.dataset.togliFoto.split('|'), x = giorno(k).foto[+i];
    const msg = x.driveId ? 'Togliere la foto dall\'agenda? L\'originale resta su Drive.' : 'Togliere la foto? Non è ancora su Drive, quindi andrà persa.';
    if (!confirm(msg)) return;
    giorno(k).foto.splice(+i, 1); DB.togli(x.id).catch(() => {}); salva();
    gal = null; chiudi(); avviso('Foto tolta dall\'agenda.');
    return;
  }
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
  if (t.id === 'c-aggiorna') { aggiornaContattiAMano(); return; }
  if ((el = t.closest('[data-progetto]'))) { sceltoProgetto(el.dataset.progetto); return; }
  if ((el = t.closest('[data-annulla-app]'))) { const k = appuntoInAttesa && appuntoInAttesa.k; appuntoInAttesa = null; if (k) apriPostit(k); else chiudi(); return; }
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
  if (t.dataset.nuovefoto && t.files.length) { aggiungiFoto(t.dataset.nuovefoto, [...t.files]); return; }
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
  if (t.id === 'f-testo') {
    const c = indovina(t.value); if (c) $('#f-cat').value = c;
    /* "alle 15", "alle 9.30", "alle 18:45": riempie l'ora se è ancora vuota */
    const m = t.value.match(/\balle (\d{1,2})(?:[:.](\d{2}))?\b/i);
    if (m && +m[1] < 24 && (!m[2] || +m[2] < 60) && !$('#f-ora').dataset.mano) $('#f-ora').value = `${pad(+m[1])}:${m[2] || '00'}`;
  }
  if (t.id === 'f-ora') t.dataset.mano = t.value ? '1' : '';
  if (t.id === 'f-cart') { cartScelta = t.value; const m = t.closest('.panel').querySelector('p.muted'); if (m) m.textContent = m.textContent.replace(/Agenda\/Foto\/[^.]*\./, `Agenda/Foto/${t.value.trim() ? leggiCartella(t.value).join('/') : 'mese'}.`); }
  if (t.id === 'c-q') { ultimaRicerca = t.value; risultati(); }
  if (t.id === 'ric-cart' && ricevute) $('#ric-dove').textContent = testoDestinazione();
  if (t.id === 'ric-giorno' && /^\d{4}-\d{2}-\d{2}$/.test(t.value)) $('#ric-quando').textContent = nomeGiorno(t.value);
});

document.addEventListener('submit', e => {
  e.preventDefault();
  const f = e.target;
  if (f.id === 'f-voce') {
    const k = f.dataset.giorno, testo = $('#f-testo').value.trim();
    if (!testo) return;
    /* "appunto per Manga: ..." va nel documento Appunti del progetto (passo 11) */
    const ap = testo.match(/^appunt[oi]\s+(?:per|su|sul|sulla|sullo|del|della|dello)\s+([\s\S]+)$/i);
    if (ap) { appuntoProgetto(k, ap[1], $('#f-amb').value); return; }
    const cat = $('#f-cat').value, o = $('#f-ora').value;
    giorno(k).voci.push({
      id: nuovoId(k), categoria: cat, ambito: $('#f-amb').value, testo, ora: o || null,
      preavviso: o ? ['15 minuti prima', 'ora esatta'].concat($('#f-imp').checked ? ['giorno prima'] : []) : [],
      importante: $('#f-imp').checked, fatto: false, tag: [], progetto: null, creato: ora(), creatoDa: 'app'
    });
    salva(); apriPostit(k);
    if (o) avviso(drv.collegato ? 'Salvato: preparo l\'avviso su Google Calendar…' : 'Salvato. Collega Google (menu ⋯) per ricevere l\'avviso.');
    else if (cat === 'Promemoria') avviso('Promemoria salvato. Senza ora non arriva l\'avviso.');
  }
  if (f.id === 'g-fcart') {
    const c = leggiCartella($('#g-cart').value);
    modificaFoto(x => { x.cartella = c; });
    avviso(drv.collegato && fotoCorrente().driveId ? 'Cartella cambiata: sposto la foto su Drive…' : 'Cartella salvata.');
  }
  if (f.id === 'g-ftag') {
    const v = $('#g-tag').value.trim(); if (!v) return;
    const t = canonico(v);
    modificaFoto(x => { if (!tagFoto(x).some(y => norm(y) === norm(t))) (x.tag = x.tag || []).push(t); });
    setTimeout(() => $('#g-tag') && $('#g-tag').focus(), 30);
  }
  if (f.id === 'g-fcomm') {
    const v = $('#g-comm').value.trim(); if (!v) return;
    const d = new Date();
    modificaFoto(x => { (x.commenti = x.commenti || []).push({ testo: v, quando: `${iso(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}` }); });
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
/* Calendar: solo il permesso più ristretto, l'app vede e modifica soltanto i calendari che crea lei */
const SCOPE_CAL = 'https://www.googleapis.com/auth/calendar.app.created';
/* Contatti: sola lettura, l'app non può modificare né cancellare niente nella rubrica (dalla 0.9) */
const SCOPE_CONT = 'https://www.googleapis.com/auth/contacts.readonly';
const SCOPE = 'https://www.googleapis.com/auth/drive ' + SCOPE_CAL + ' ' + SCOPE_CONT;
const API = 'https://www.googleapis.com/drive/v3/';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';
const CHIAVE_DRIVE = 'agenda.drive';
const IMPOSTAZIONI = '_impostazioni';
/* Cartella Agenda/Giorni del Drive di Civiltà 2.0, condivisa con l'account personale:
   ogni voce con ambito "Associazione" viene copiata lì in automatico (solo in uscita). */
const CIVILTA_GIORNI = '1ehtrqhYmKtv4JepZsrdhKO1sn130a13H';
/* ---------- 0.14: la casella «In arrivo» di Claude (passo 13) ----------
   Claude scrive nella cartella Agenda/In arrivo del Drive di Civiltà 2.0 (condivisa con l'account personale)
   un file .json per ogni richiesta: { "voci": [ { "id", "data": "AAAA-MM-GG", "ora": "HH:MM" o null,
   "categoria": Nota | Cosa da fare | Promemoria | Altro, "ambito": Privato | Lavoro | Associazione,
   "testo", "importante": true/false } ] }.
   A ogni sincronizzazione l'agenda aggiunge le voci ai giorni (con l'avviso su Calendar se c'è l'ora),
   le segna «da Claude» e rinomina il file con «FATTO» davanti, così non entra due volte.
   L'id di ogni voce viene dal file: se due dispositivi leggono lo stesso file, la voce resta una sola. */
const CIVILTA_INARRIVO = '1OzJfWCYn3mToHeqS1rscyREG0qxQE4Uw';
function vocedaClaude(v, fileId, i) {
  const k = String(v.data || '').slice(0, 10);
  const testo = String(v.testo || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(k) || !testo) return null;
  const id = 'claude-' + String(v.id || fileId.slice(-10) + '-' + i).replace(/[^\w-]/g, '');
  if (giorno(k).voci.some(x => x.id === id)) return null;
  const m = String(v.ora || '').match(/^(\d{1,2})[:.](\d{2})$/), o = m ? pad(+m[1]) + ':' + m[2] : null;
  giorno(k).voci.push({
    id, categoria: CATEGORIE[v.categoria] ? v.categoria : 'Nota', ambito: AMBITI[v.ambito] ? v.ambito : 'Privato', testo, ora: o,
    preavviso: o ? ['15 minuti prima', 'ora esatta'].concat(v.importante ? ['giorno prima'] : []) : [],
    importante: !!v.importante, fatto: false, tag: [], progetto: null, creato: ora(), creatoDa: 'claude', vista: false
  });
  return k;
}
async function leggiInArrivo() {
  const r = await cerca(`'${CIVILTA_INARRIVO}' in parents and trashed=false and not name contains 'FATTO'`);
  let n = 0;
  drv.inArrivo = drv.inArrivo || [];
  for (const f of r.files) {
    if (!/\.json$/i.test(f.name) || drv.inArrivo.includes(f.id)) continue;
    let j;
    try { j = await scarica(f.id); } catch (e) { if (e.message === 'scaduto') throw e; statoArr = `Il file «${f.name}» di Claude non si legge (${e.message}).`; continue; }
    (Array.isArray(j) ? j : j.voci || []).forEach((v, i) => { if (vocedaClaude(v, f.id, i)) n++; });
    drv.inArrivo.push(f.id); salvaDrv();
    try { await api(API + 'files/' + f.id + '?fields=id', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'FATTO ' + f.name }) }); }
    catch (e) { if (e.message === 'scaduto') throw e; /* resta segnato come letto su questo dispositivo */ }
  }
  if (n) { statoArr = ''; try { localStorage.setItem(CHIAVE, JSON.stringify(dati)); } catch (e) { /* */ } }
  return n;
}
/* Voci arrivate da Claude e non ancora viste: il numerino sul pulsante di Claude */
function nuoveDaClaude() {
  const r = [];
  for (const k of Object.keys(dati.giorni).sort()) for (const v of dati.giorni[k].voci) if (v.creatoDa === 'claude' && !v.vista) r.push([k, v]);
  return r;
}
function segnaBollina() {
  const b = $('#claude-n'); if (!b) return;
  const n = nuoveDaClaude().length;
  b.hidden = !n; b.textContent = n > 9 ? '9+' : n;
  b.setAttribute('aria-label', n === 1 ? 'Una voce nuova da Claude' : n + ' voci nuove da Claude');
}
function apriDaClaude() {
  const l = nuoveDaClaude();
  apri(`<h2>Da Claude <button class="btn" data-chiudi>Chiudi</button></h2>
    ${l.length ? `<p class="muted">Voci che Claude ha messo nell'agenda. Tocca una voce per andare al suo giorno.</p>${l.map(([k, v]) => { const d = daIso(k); return `<button class="it dc" style="--c1:${CATEGORIE[v.categoria].colore};--c2:${AMBITI[v.ambito]}" data-claude-vai="${k}|${esc(v.id)}">
      <span class="k">${GIORNI[d.getDay()]} ${d.getDate()} ${MESI[d.getMonth()].toLowerCase()} · ${CATEGORIE[v.categoria].icona} ${esc(v.categoria)} · ${esc(v.ambito)}${v.ora ? ' · ' + esc(v.ora) : ''}</span>${esc(v.testo)}${v.importante ? ' <span class="star">★</span>' : ''}</button>`; }).join('')}
      <div class="row"><button class="btn main" data-claude-viste>Ho visto tutto</button></div>` : '<p class="muted">Niente di nuovo da Claude.</p>'}
    <p class="muted">Per chiedere a Claude di mettere qualcosa in agenda, tocca il pulsante arancione e scrivi o detta la richiesta: le voci arrivano qui alla prossima sincronizzazione.</p>`);
}
/* Nel file del giorno su Civiltà vanno le voci e le foto Associazione (le foto solo quando l'originale è già su Drive) */
const soloAss = k => { const g = dati.giorni[k]; return JSON.stringify({ data: k,
  voci: g ? g.voci.filter(v => v.ambito === 'Associazione') : [],
  foto: g ? (g.foto || []).filter(f => f.ambito === 'Associazione' && f.driveId) : [],
  inseritoDa: drv.email || '' }); };

let drv = (() => {
  try { return Object.assign({ collegato: false, firme: {}, remoti: {}, ids: {}, civ: {} }, JSON.parse(localStorage.getItem(CHIAVE_DRIVE)) || {}); }
  catch (e) { return { collegato: false, firme: {}, remoti: {}, ids: {} }; }
})();
function salvaDrv() { try { localStorage.setItem(CHIAVE_DRIVE, JSON.stringify(drv)); } catch (e) { /* pazienza */ } }

/* Impronta di un contenuto, per sapere se è cambiato dall'ultima sincronizzazione */
function firma(s) { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return String(h); }
const contenuto = k => k === IMPOSTAZIONI
  ? JSON.stringify({ ricorrenze: dati.ricorrenze, riporta: dati.impostazioni.riporta, calendario: dati.impostazioni.calendario || null })
  : (JSON.stringify(dati.giorni[k]) || '');
const vuoto = g => !g || (!g.voci.length && !(g.foto || []).length && !g.noteFineGiornata);

/* Accesso */
let clientToken = null, attesaToken = null, ultimoTentativo = 0;
/* Un accesso dato prima della versione 0.8 (solo Drive) non vale più: al primo tocco Google chiede anche il permesso per Calendar */
const tokenValido = () => drv.token && drv.scade > Date.now() + 60000 && drv.scope === SCOPE;
function chiediToken(prompt) {
  if (!window.google || !google.accounts || !google.accounts.oauth2) return Promise.reject(new Error('Google non è ancora pronto, riprova tra un momento.'));
  if (attesaToken) return attesaToken;
  attesaToken = new Promise((ok, ko) => {
    clientToken = google.accounts.oauth2.initTokenClient({
      client_id: CLIENT_ID, scope: SCOPE, login_hint: drv.email || 'g.basilicata01@gmail.com',
      callback: r => {
        attesaToken = null;
        if (r.error) return ko(new Error(r.error));
        drv.token = r.access_token; drv.scade = Date.now() + (r.expires_in || 3600) * 1000; drv.collegato = true; drv.scope = SCOPE;
        try { drv.calOk = google.accounts.oauth2.hasGrantedAllScopes(r, SCOPE_CAL); } catch (e) { drv.calOk = true; }
        try { drv.contOk = google.accounts.oauth2.hasGrantedAllScopes(r, SCOPE_CONT); } catch (e) { drv.contOk = true; }
        salvaDrv(); ok();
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
  const q = `name='${String(nome).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}' and mimeType='application/vnd.google-apps.folder' and trashed=false` + (genitore ? ` and '${genitore}' in parents` : ` and 'me' in owners`);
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
    foto: (locale.foto || []).map(x => {
      const r = (remoto.foto || []).find(f => f.id === x.id);
      if (!r) return x;
      const y = Object.assign({}, x);
      if (!x.driveId && r.driveId) Object.assign(y, { driveId: r.driveId, nomeFile: r.nomeFile, dove: r.dove, descrFirma: r.descrFirma });
      /* i commenti scritti su dispositivi diversi si sommano */
      const visti = new Set((x.commenti || []).map(c => c.quando + c.testo));
      y.commenti = (x.commenti || []).concat((r.commenti || []).filter(c => !visti.has(c.quando + c.testo))).sort((a, b) => a.quando.localeCompare(b.quando));
      return y;
    })
      .concat((remoto.foto || []).filter(f => !(locale.foto || []).some(x => x.id === f.id))),
    noteFineGiornata: locale.noteFineGiornata || remoto.noteFineGiornata
  });
}

let inCorso = false, timerSync = null, statoTesto = '', statoCiv = '', statoCal = '', statoCont = '', statoArr = '';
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
        /* il calendario "Promemoria agenda" creato da un altro dispositivo: si usa lo stesso, niente doppioni */
        /* se due dispositivi l'hanno creato insieme, tutti tengono lo stesso (quello col nome "più piccolo") e l'altro viene cancellato */
        const mio = dati.impostazioni.calendario, suo = remoto.calendario;
        if (suo && suo !== mio) {
          const tieni = mio && mio < suo ? mio : suo;
          for (const c of [mio, suo]) if (c && c !== tieni) (drv.calVecchi = drv.calVecchi || []).includes(c) || drv.calVecchi.push(c);
          if (tieni !== mio) { dati.impostazioni.calendario = tieni; drv.eventi = {}; }
        }
      } else {
        const locale = dati.giorni[k];
        dati.giorni[k] = (!locale || !localeCambiato || !drv.firme[k] && vuoto(locale)) ? remoto : unisci(locale, remoto);
      }
      drv.remoti[k] = f.modifiedTime;
      drv.firme[k] = firma(k === IMPOSTAZIONI ? JSON.stringify(remoto) : JSON.stringify(remoto));
      cambiati++;
    }
    try { localStorage.setItem(CHIAVE, JSON.stringify(dati)); } catch (e) { /* */ }
    /* 1a. (0.14) Voci messe da Claude nella casella «In arrivo» */
    let daClaude = 0;
    try { daClaude = await leggiInArrivo(); } catch (e) { if (e.message === 'scaduto') throw e; statoArr = 'Casella «In arrivo» non letta (' + e.message + ').'; }
    /* 1b. Carica gli originali delle foto nuove (personale o Civiltà) e libera il telefono */
    const foto = await caricaFotoInAttesa();
    try { await aggiornaIndice(); } catch (e) { if (e.message === 'scaduto') throw e; }
    /* 1c. Promemoria: crea, aggiorna o toglie gli eventi nel calendario "Promemoria agenda" */
    let avvisi = 0;
    try { avvisi = await sincronizzaPromemoria(); statoCal = ''; }
    catch (e) { if (e.message === 'scaduto') throw e; statoCal = 'Avvisi non aggiornati (' + e.message + '), riprovo più tardi.'; salvaDrv(); }
    /* 1d. Compleanni da Google Contatti (al massimo ogni 12 ore, oppure con "Sincronizza ora") */
    let nuoviCont = false;
    try { nuoviCont = await aggiornaContatti(aMano); }
    catch (e) { if (e.message === 'scaduto') throw e; statoCont = 'Contatti non letti (' + e.message + ').'; }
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
      const corpo = soloAss(k), c = drv.civ[k], pj = JSON.parse(corpo), ha = pj.voci.length + pj.foto.length > 0;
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
    if (cambiati || foto || nuoviCont || daClaude) { if ($('#sheet').hidden) disegna(); }
    segnaBollina();
    if (daClaude) avviso(daClaude === 1 ? 'Claude ha messo una voce nell\'agenda.' : `Claude ha messo ${daClaude} voci nell'agenda.`);
    /* se è aperto il post-it, la campanella "avviso" compare subito */
    if (avvisi && !$('#sheet').hidden && $('#f-voce')) apriPostit($('#f-voce').dataset.giorno);
    if (aMano) avviso(cambiati || inviati || foto || avvisi ? `Drive aggiornato: ${inviati} inviati, ${cambiati} ricevuti${foto ? ', ' + foto + ' foto caricate' : ''}${civ ? ', ' + civ + ' a Civiltà 2.0' : ''}${avvisi ? ', ' + avvisi + ' avvisi su Calendar' : ''}.` : 'Drive è già aggiornato.');
    else if (foto) avviso(foto === 1 ? 'Foto salvata su Drive.' : foto + ' foto salvate su Drive.');
    else if (avvisi) avviso(avvisi === 1 ? 'Avviso pronto su Google Calendar.' : avvisi + ' avvisi pronti su Google Calendar.');
  } catch (e) {
    statoTesto = e.message === 'scaduto' ? 'Accesso scaduto: tocca lo schermo per ricollegare Drive.' : 'Non sono riuscita a sincronizzare: ' + e.message;
    salvaDrv();
    if (aMano) avviso(statoTesto);
  } finally { inCorso = false; segnaDrive(); if (!$('#sheet').hidden && $('#d-stato')) $('#d-stato').outerHTML = statoDrive(); }
}

/* ---------- Promemoria e avvisi (passo 9) ----------
   Ogni voce con l'ora (nota, cosa da fare o promemoria) diventa un evento nel calendario "Promemoria agenda"
   (creato dall'app nel Google Calendar personale). Le notifiche le manda Google Calendar,
   anche ad app chiusa: 15 minuti prima e all'ora esatta; se la voce è importante, anche il giorno prima.
   Spuntata o eliminata la voce, l'evento viene tolto. */
const CAL = 'https://www.googleapis.com/calendar/v3/';
let calVisto = null;
const NOME_CAL = 'Promemoria agenda';
const TZ = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Rome'; } catch (e) { return 'Europe/Rome'; } })();
/* L'evento ha un nome fisso ricavato dalla voce: così due dispositivi non creano mai lo stesso avviso due volte */
const idEvento = id => 'ag' + [...String(id)].map(c => c.charCodeAt(0).toString(16).padStart(2, '0')).join('');
const inizio = (k, v) => { const [y, m, g] = k.split('-').map(Number), [h, mi] = v.ora.split(':').map(Number); return new Date(y, m - 1, g, h, mi); };
const statoAvviso = (k, v) => !v.ora || v.fatto ? ''
  : drv.eventi && drv.eventi[v.id] ? ' · 🔔 avviso pronto' : inizio(k, v) < new Date() ? '' : drv.collegato ? ' · avviso in preparazione' : ' · senza avviso (collega Google)';

async function cal(url, opz = {}) {
  const r = await fetch(url, Object.assign({}, opz, { headers: Object.assign({ Authorization: 'Bearer ' + drv.token, 'Content-Type': 'application/json' }, opz.headers || {}) }));
  if (r.status === 401) { drv.token = null; salvaDrv(); throw new Error('scaduto'); }
  return { s: r.status, j: await r.json().catch(() => null) };
}
function promemoriaVoluti() {
  const m = new Map();
  for (const k of Object.keys(dati.giorni)) for (const v of dati.giorni[k].voci)
    if (v.ora && !v.fatto) m.set(v.id, [k, v]);
  return m;
}
function corpoEvento(k, v) {
  const a = inizio(k, v), b = new Date(a.getTime() + 30 * 60000);
  const t = d => `${iso(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}:00`;
  return { summary: v.testo,
    description: `Dall'agenda · ${v.ambito}${v.importante ? ' · importante' : ''}`,
    start: { dateTime: t(a), timeZone: TZ }, end: { dateTime: t(b), timeZone: TZ },
    transparency: 'transparent', status: 'confirmed',
    reminders: { useDefault: false, overrides: [{ method: 'popup', minutes: 15 }, { method: 'popup', minutes: 0 }]
      .concat(v.importante ? [{ method: 'popup', minutes: 1440 }] : []) },
    extendedProperties: { private: { agendaId: v.id } } };
}
/* Il calendario "Promemoria agenda": se non c'è ancora lo crea (una volta sola, poi l'indirizzo va in impostazioni.json) */
async function calendario() {
  if (dati.impostazioni.calendario) return dati.impostazioni.calendario;
  const r = await cal(CAL + 'calendars', { method: 'POST', body: JSON.stringify({ summary: NOME_CAL, description: 'Promemoria creati dall\'app agenda', timeZone: TZ }) });
  if (r.s >= 300 || !r.j) throw new Error('Calendar ha risposto ' + r.s);
  dati.impostazioni.calendario = r.j.id; drv.eventi = {};
  try { localStorage.setItem(CHIAVE, JSON.stringify(dati)); } catch (e) { /* */ }
  return r.j.id;
}
async function sincronizzaPromemoria() {
  if (drv.calOk === false) throw new Error('manca il permesso per Calendar: scollega e ricollega Google');
  drv.eventi = drv.eventi || {};
  /* calendari doppi (creati da due dispositivi nello stesso momento): si cancellano, con i loro eventi */
  for (const c of (drv.calVecchi || []).slice()) {
    if (c === dati.impostazioni.calendario) { drv.calVecchi = drv.calVecchi.filter(x => x !== c); continue; }
    const r = await cal(CAL + 'calendars/' + encodeURIComponent(c), { method: 'DELETE' });
    if (r.s >= 300 && r.s !== 404 && r.s !== 410) throw new Error('Calendar ha risposto ' + r.s);
    drv.calVecchi = drv.calVecchi.filter(x => x !== c); salvaDrv();
  }
  /* una volta per apertura controlla che il calendario esista ancora (se è stato cancellato lo ricrea e rimette gli avvisi) */
  const idCal = dati.impostazioni.calendario;
  if (idCal && calVisto !== idCal) {
    const r = await cal(CAL + 'calendars/' + encodeURIComponent(idCal));
    if (r.s === 404 || r.s === 410) { dati.impostazioni.calendario = null; drv.eventi = {}; salvaDrv(); }
    else if (r.s < 300) calVisto = idCal;
  }
  const voluti = promemoriaVoluti();
  /* nuovi o cambiati (quelli già passati e mai creati si lasciano stare) */
  const daFare = [...voluti].filter(([id, [k, v]]) => drv.eventi[id] !== firma(JSON.stringify(corpoEvento(k, v))) && (drv.eventi[id] || inizio(k, v) > new Date()));
  /* voci spuntate o eliminate */
  const daTogliere = Object.keys(drv.eventi).filter(id => !voluti.has(id));
  if (!daFare.length && !daTogliere.length) return 0;
  const c = encodeURIComponent(await calendario()), base = CAL + 'calendars/' + c + '/events';
  const sparito = () => { dati.impostazioni.calendario = null; drv.eventi = {}; salvaDrv(); programmaSync(); return new Error('il calendario «' + NOME_CAL + '» non c\'è più, lo ricreo'); };
  let n = 0;
  for (const [id, [k, v]] of daFare) {
    const corpo = corpoEvento(k, v), eid = idEvento(id);
    let r = await cal(base, { method: 'POST', body: JSON.stringify(Object.assign({ id: eid }, corpo)) });
    if (r.s === 409) r = await cal(base + '/' + eid, { method: 'PUT', body: JSON.stringify(corpo) }); /* esiste già (altro dispositivo o voce ripresa) */
    if (r.s === 404) throw sparito();
    if (r.s >= 300) throw new Error('Calendar ha risposto ' + r.s);
    drv.eventi[id] = firma(JSON.stringify(corpo)); n++;
  }
  for (const id of daTogliere) {
    const r = await cal(base + '/' + idEvento(id), { method: 'DELETE' });
    if (r.s >= 300 && r.s !== 404 && r.s !== 410) throw new Error('Calendar ha risposto ' + r.s);
    delete drv.eventi[id];
  }
  salvaDrv();
  return n;
}

/* ---------- Compleanni e onomastici da Google Contatti (passo 10) ----------
   L'app legge (solo lettura) nome e data di nascita dei contatti dell'account personale.
   L'elenco resta sul dispositivo e si rilegge da Google al massimo ogni 12 ore:
   nella rubrica non viene mai scritto niente, e su Drive non viene copiato. */
const PEOPLE = 'https://people.googleapis.com/v1/people/me/connections?';
async function aggiornaContatti(forza) {
  if (drv.contOk === false) { statoCont = 'Manca il permesso per i Contatti: scollega e ricollega Google.'; return false; }
  if (!forza && contatti.quando && Date.now() - new Date(contatti.quando) < 12 * 3600e3) return false;
  const lista = [];
  let pagina = '';
  do {
    const r = await fetch(PEOPLE + new URLSearchParams({ personFields: 'names,birthdays', pageSize: '1000', sortOrder: 'FIRST_NAME_ASCENDING', pageToken: pagina }),
      { headers: { Authorization: 'Bearer ' + drv.token } });
    if (r.status === 401) { drv.token = null; salvaDrv(); throw new Error('scaduto'); }
    if (r.status === 403) throw new Error('permesso negato: controlla la People API e il permesso contacts.readonly');
    if (!r.ok) throw new Error('Google Contatti ha risposto ' + r.status);
    const j = await r.json();
    for (const p of j.connections || []) {
      const n = (p.names || [])[0];
      if (!n || !(n.displayName || n.givenName)) continue;
      const b = (p.birthdays || []).map(x => x.date).find(x => x && x.month && x.day);
      lista.push({ id: p.resourceName, nome: n.displayName || n.givenName, nomeProprio: n.givenName || '',
        giorno: b ? `${pad(b.month)}-${pad(b.day)}` : '', anno: b && b.year ? b.year : null });
    }
    pagina = j.nextPageToken || '';
  } while (pagina);
  const prima = JSON.stringify(contatti.lista);
  contatti = { quando: new Date().toISOString(), lista };
  try { localStorage.setItem(CHIAVE_CONTATTI, JSON.stringify(contatti)); } catch (e) { /* */ }
  statoCont = '';
  return prima !== JSON.stringify(lista);
}
async function aggiornaContattiAMano() {
  if (!drv.collegato) { avviso('Prima collega Google (in fondo a questo menu).'); return; }
  try {
    if (!tokenValido()) await chiediToken('');
    await aggiornaContatti(true);
    const n = contatti.lista.filter(c => c.giorno).length;
    avviso(`Contatti letti: ${contatti.lista.length}, di cui ${n} con il compleanno.`);
  } catch (e) { statoCont = e.message === 'scaduto' ? 'Accesso scaduto, riprova.' : 'Contatti non letti (' + e.message + ').'; avviso(statoCont); }
  apriMenu(); disegna();
}
function statoContatti() {
  if (!drv.collegato) return '<p class="muted">Collegando Google (in fondo a questo menu) arrivano da soli i compleanni di Google Contatti e gli onomastici dei contatti.</p>';
  const n = contatti.lista.length, b = contatti.lista.filter(c => c.giorno).length;
  const quando = contatti.quando ? new Date(contatti.quando).toLocaleString('it-IT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
  return `<div id="c-stato"><p class="muted">${n ? `Da Google Contatti: ${n} contatti, ${b} con il compleanno (letti il ${quando}). Gli onomastici si calcolano dal santo del giorno.` : 'Google Contatti non ancora letti.'}${statoCont ? '<br>' + esc(statoCont) : ''}</p>
    <button class="btn" id="c-aggiorna">Aggiorna dai Contatti</button></div>`;
}

/* ---------- Appunti sui progetti (passo 11) ----------
   Nel post-it: «appunto per Manga: portare i fogli». L'app cerca la cartella del progetto dentro
   02_Progetti (Drive di Civiltà 2.0, condivisa con l'account personale) e aggiunge il testo, con data e ora,
   in fondo al documento "Appunti" di quella cartella (lo crea se manca). Nel post-it resta una riga con il link. */
const PROGETTI = '1VC-nAG4omuEsigTbu_3rO79uUJROQtFF';
const DOCS = 'https://docs.googleapis.com/v1/documents/';
const VUOTE = new Set(['il', 'lo', 'la', 'i', 'gli', 'le', 'l', 'un', 'una', 'progetto', 'di', 'del', 'della', 'e']);
let progetti = null, progettiQuando = 0, appuntoInAttesa = null;
const nomeBello = n => n.replace(/_/g, ' ').replace(/^\d{4}\s+/, '').replace(/\s+/g, ' ').trim();
const paroleNome = n => norm(nomeBello(n)).split(/[^a-z0-9]+/).filter(Boolean);
async function elencoProgetti() {
  if (progetti && Date.now() - progettiQuando < 10 * 60e3) return progetti;
  const figli = async id => {
    const r = [];
    let pagina = '';
    do {
      const j = await api(API + 'files?' + new URLSearchParams({ q: `'${id}' in parents and mimeType='application/vnd.google-apps.folder' and trashed=false`, fields: 'nextPageToken,files(id,name)', pageSize: '1000', pageToken: pagina, includeItemsFromAllDrives: 'true', supportsAllDrives: 'true' }));
      r.push(...j.files); pagina = j.nextPageToken || '';
    } while (pagina);
    return r;
  };
  const lista = [];
  for (const f of await figli(PROGETTI)) {
    if (f.name.startsWith('_')) continue;                     /* la cartella modello */
    if (/^progetti_/i.test(f.name)) lista.push(...(await figli(f.id)).filter(x => !x.name.startsWith('_')));   /* es. Progetti_vinti: dentro ci sono i progetti */
    else lista.push(f);
  }
  progetti = lista.sort((a, b) => nomeBello(a.name).localeCompare(nomeBello(b.name), 'it'));
  progettiQuando = Date.now();
  return progetti;
}
/* Le parole scritte corrispondono tutte al nome della cartella? ("manga" trova "Generazione Manga") */
const combacia = (parole, f) => { const pn = paroleNome(f.name); return parole.length && parole.every(p => pn.some(w => w === p || (p.length >= 3 && w.startsWith(p)))); };
function trovaProgetto(resto, lista) {
  const due = resto.indexOf(':');
  if (due > 0) {
    const parole = norm(resto.slice(0, due)).split(/[^a-z0-9]+/).filter(p => p && !VUOTE.has(p));
    return { cand: lista.filter(f => combacia(parole, f)), testo: resto.slice(due + 1).trim(), sicuro: true };
  }
  /* Senza i due punti non si sa dove finisce il nome del progetto: si propone e si chiede conferma con un tocco */
  const tutte = resto.trim().split(/\s+/);
  let i = 0;
  while (i < tutte.length - 1 && VUOTE.has(norm(tutte[i]).replace(/'$/, ''))) i++;
  for (let n = Math.min(4, tutte.length - i); n >= 1; n--) {
    const parole = tutte.slice(i, i + n).map(p => norm(p).replace(/[^a-z0-9]/g, '')).filter(p => p && !VUOTE.has(p));
    const cand = lista.filter(f => combacia(parole, f));
    if (cand.length) return { cand, testo: tutte.slice(i + n).join(' ').replace(/^[,.\-–\s]+/, '') };
  }
  return { cand: [], testo: resto.trim() };
}
async function appuntoProgetto(k, resto, ambito) {
  if (!drv.collegato) { avviso('Per gli appunti sui progetti collega Google (menu ⋯).'); return; }
  try {
    if (!tokenValido()) await chiediToken('');
    avviso('Cerco il progetto…');
    const lista = await elencoProgetti();
    const { cand, testo, sicuro } = trovaProgetto(resto, lista);
    if (sicuro && cand.length === 1 && testo) return scriviAppunto(k, cand[0], testo, ambito);
    appuntoInAttesa = { k, testo: cand.length ? testo : resto.trim(), ambito };
    scegliProgetto(cand, lista.filter(f => !cand.includes(f)), cand.length > 1);
  } catch (e) { avviso(e.message === 'scaduto' ? 'Accesso scaduto: tocca di nuovo «Aggiungi».' : 'Progetti non raggiungibili (' + e.message + ').'); }
}
function scegliProgetto(cand, altri, piu) {
  const bott = f => `<button class="btn fe" style="width:100%;text-align:left" data-progetto="${esc(f.id)}">📁 ${esc(nomeBello(f.name))}</button>`;
  apri(`<h2>A quale progetto? <button class="btn" data-annulla-app>Annulla</button></h2>
    <p class="muted">${piu ? 'Ho trovato più progetti con quel nome.' : cand.length ? 'Controlla il testo e conferma il progetto.' : 'Non ho riconosciuto il progetto.'} Tocca il progetto per salvare.<br>(Con i due punti, es. «appunto per Manga: testo», salvo subito senza chiedere.)</p>
    <label class="muted" for="p-testo">Testo dell'appunto</label>
    <textarea id="p-testo" rows="3">${esc(appuntoInAttesa.testo)}</textarea>
    ${cand.map(bott).join('')}
    ${altri.length ? `${cand.length ? '<h3>Altri progetti</h3>' : ''}${altri.map(bott).join('')}` : ''}
    ${!cand.length && !altri.length ? '<p class="muted">Nessuna cartella in 02_Progetti.</p>' : ''}`);
}
function sceltoProgetto(id) {
  const a = appuntoInAttesa, f = (progetti || []).find(x => x.id === id);
  if (!a || !f) return;
  const t = ($('#p-testo') ? $('#p-testo').value : a.testo).trim();
  if (!t) { avviso('Scrivi il testo dell\'appunto.'); return; }
  appuntoInAttesa = null;
  scriviAppunto(a.k, f, t, a.ambito);
}
async function docs(url, corpo) {
  const r = await fetch(url, { method: 'POST', headers: { Authorization: 'Bearer ' + drv.token, 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) });
  if (r.status === 401) { drv.token = null; salvaDrv(); throw new Error('scaduto'); }
  if (r.status === 403) throw new Error('Google Docs non risponde: va abilitata la Google Docs API nel progetto app-agenda');
  if (!r.ok) throw new Error('Google Docs ha risposto ' + r.status);
  return r.json();
}
async function scriviAppunto(k, f, testo, ambito) {
  try {
    if (!tokenValido()) await chiediToken('');
    avviso('Scrivo l\'appunto…');
    const nome = nomeBello(f.name);
    const c = await api(API + 'files?' + new URLSearchParams({ q: `name='Appunti' and '${f.id}' in parents and mimeType='application/vnd.google-apps.document' and trashed=false`, fields: 'files(id)', pageSize: '1', includeItemsFromAllDrives: 'true', supportsAllDrives: 'true' }));
    let id = c.files[0] && c.files[0].id, nuovo = false;
    if (!id) {
      const d = await api(API + 'files?fields=id&supportsAllDrives=true', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Appunti', mimeType: 'application/vnd.google-apps.document', parents: [f.id] }) });
      id = d.id; nuovo = true;
    }
    const quando = new Date().toLocaleString('it-IT', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    const k2 = daIso(k), giornoAg = k === iso(oggi()) ? '' : ` (in agenda: ${k2.getDate()} ${MESI[k2.getMonth()].toLowerCase()})`;
    const blocco = (nuovo ? `Appunti - ${nome}\n` : '') + `\n${quando}${giornoAg}${drv.email ? ' - ' + drv.email : ''}\n${testo}\n`;
    await docs(DOCS + id + ':batchUpdate', { requests: [{ insertText: { text: blocco, endOfSegmentLocation: {} } }] });
    const link = `https://docs.google.com/document/d/${id}/edit`;
    giorno(k).voci.push({
      id: nuovoId(k), categoria: 'Nota', ambito, testo: `Appunto per ${nome}: ${testo.length > 80 ? testo.slice(0, 80) + '…' : testo}`, ora: null,
      preavviso: [], importante: false, fatto: false, tag: [], progetto: { nome, cartella: f.id, doc: id, link }, creato: ora(), creatoDa: 'app'
    });
    salva(); apriPostit(k);
    avviso(`Appunto aggiunto in «Appunti» di ${nome}${nuovo ? ' (documento creato)' : ''}.`);
  } catch (e) {
    avviso(e.message === 'scaduto' ? 'Accesso scaduto: riprova.' : 'Appunto non scritto: ' + e.message + '.');
  }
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
    <button class="btn main" id="d-collega">Collega Google (Drive, Calendar e Contatti)</button></div>`;
  const quando = drv.ultima ? new Date(drv.ultima).toLocaleString('it-IT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'mai';
  const nAvvisi = Object.keys(drv.eventi || {}).length;
  return `<div id="d-stato"><p class="muted">Collegato${drv.email ? ' a ' + esc(drv.email) : ''}. Ultima sincronizzazione: ${quando}.<br>Le voci «Associazione» vanno anche a Civiltà 2.0.<br>Le voci messe da Claude arrivano dalla casella «In arrivo» (Drive di Civiltà 2.0, cartella Agenda).<br>Promemoria: gli avvisi arrivano dal calendario «${NOME_CAL}» di Google Calendar${nAvvisi ? ` (${nAvvisi} ${nAvvisi === 1 ? 'avviso attivo' : 'avvisi attivi'})` : ''}.${statoTesto ? '<br>' + esc(statoTesto) : ''}${statoCiv ? '<br>' + esc(statoCiv) : ''}${statoCal ? '<br>' + esc(statoCal) : ''}${statoArr ? '<br>' + esc(statoArr) : ''}</p>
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
controllaCondivise();
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
})();
