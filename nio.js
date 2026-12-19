/* Nio - l'assistente vocale dell'agenda, versione 0.14
 0.14: «cosa ha messo Claude?» apre l'elenco delle voci arrivate da Claude.
 0.13: archiviare le foto a voce: «foto nella cartella Manga, tag festa, commento prova» (ultima foto del giorno),
 «fai una foto nella cartella Manga, tag festa» (vale per lo scatto che stai per fare).
 0.12: aspetta le pause (si chiude dopo 4 secondi di silenzio o con «Ho finito»); invio di foto e commenti
 a voce («manda la foto a Rosa su WhatsApp») tramite il menu Condividi del telefono (passo 12).
 0.11: prima versione (frasi fisse e registro implementazione).
 Tocchi il pulsante Nio e parli. Il riconoscimento vocale del telefono (gratis, nessun token) trasforma
 la voce in testo; Nio ti mostra cosa ha capito e, quando tocchi «Fai», lo esegue usando l'agenda stessa
 (post-it, promemoria con avviso su Calendar, appunti dei progetti, foto, ricerca).
 Le frasi che non conosce diventano comunque una nota normale (con giorno, ora e ambito, se li dici)
 e vanno nel foglio Google «Registro implementazione» (cartella Agenda del Drive personale):
 nel foglio «Statistiche» si vedono le frasi più frequenti, da trasformare poi in nuove regole.

 PREDISPOSIZIONE PER IL PROTOCOLLO FRIDAY
 Tutta la parte che "capisce" sta in Nio.interpreta(frase) → azione. Oggi usa solo Nio.regole (frasi fisse).
 Il giorno del Protocollo Friday basterà assegnare Nio.friday = async frase => azione (un assistente vero):
 Nio gli passerà le frasi che le regole non riconoscono, senza toccare il resto dell'app.
 Un'azione è un oggetto { tipo, ... } con tipo fra: voce, appunto, foto, inviafoto, cerca, vai, settimana, leggi,
 whatsapp, mail, chiama, claude, daclaude, annulla, archivia. */
(() => {
'use strict';

/* ---------- Attrezzi ---------- */
const $ = s => document.querySelector(s);
const pad = n => String(n).padStart(2, '0');
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const daIso = s => { const [y, m, g] = s.split('-').map(Number); return new Date(y, m - 1, g); };
const oggi = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); };
const piuGiorni = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[’`]/g, "'").replace(/\s+/g, ' ').trim();
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const maiusc = s => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
const GIORNI = ['domenica', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato'];
const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
const leggiLS = k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
const scriviLS = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* pazienza */ } };
function giornoBello(k) {
  const d = daIso(k), diff = Math.round((d - oggi()) / 864e5);
  if (diff === 0) return 'oggi';
  if (diff === 1) return 'domani';
  if (diff === 2) return 'dopodomani';
  if (diff === -1) return 'ieri';
  return `${GIORNI[d.getDay()]} ${d.getDate()} ${MESI[d.getMonth()]}`;
}
let tAvviso;
function avviso(m, durata) {
  const t = $('#toast'); if (!t) return;
  t.textContent = m; t.hidden = false;
  clearTimeout(tAvviso); tAvviso = setTimeout(() => { t.hidden = true; }, durata || 3500);
}

/* ---------- Capire giorno, ora, ambito ---------- */
const NUM = { un: 1, una: 1, uno: 1, due: 2, tre: 3, quattro: 4, cinque: 5, sei: 6, sette: 7, otto: 8, nove: 9, dieci: 10,
  undici: 11, dodici: 12, tredici: 13, quattordici: 14, quindici: 15, sedici: 16, diciassette: 17, diciotto: 18,
  diciannove: 19, venti: 20, ventuno: 21, ventidue: 22, ventitre: 23, 'ventitré': 23, trenta: 30, quaranta: 40,
  quarantacinque: 45, cinquanta: 50, primo: 1 };
const NW = `(?:\\d{1,2}|${Object.keys(NUM).sort((a, b) => b.length - a.length).join('|')})`;
const numero = w => { w = norm(w); return /^\d+$/.test(w) ? +w : NUM[w]; };
const FINE = '(?=$|[\\s,.;:!?])';
const RE_ORA = new RegExp(`(?:^|[\\s,])(?:alle|all'|verso le|verso l'|per le|per l'|entro le|entro l'|dalle|dall'|a partire dalle)\\s*(?:ore\\s+)?(${NW})(?:\\s*[:.]\\s*(\\d{2})|\\s+e\\s+(mezza|mezzo|un quarto|tre quarti|${NW}))?(?:\\s+meno\\s+(un quarto|${NW}))?(?:\\s+(?:di|del|della)\\s+(mattina|mattino|pomeriggio|sera|notte))?${FINE}`, 'i');
const RE_MEZZO = new RegExp(`(?:^|[\\s,])(?:a|per|verso|entro)\\s+(mezzogiorno|mezzanotte)${FINE}`, 'i');
const RE_REL = new RegExp(`(?:^|[\\s,])(?:per\\s+)?(dopodomani|domattina|domani|oggi|ieri|stasera|stamattina|stamani|stanotte)(?:\\s+(mattina|pomeriggio|sera|notte))?${FINE}`, 'i');
const RE_TRA = new RegExp(`(?:^|[\\s,])(?:tra|fra)\\s+(${NW})\\s+(giorni|giorno|settimane|settimana)${FINE}`, 'i');
const RE_GS = new RegExp(`(?:^|[\\s,])(?:(?:per|di|il|la|questo|questa)\\s+)?(luned[iì]|marted[iì]|mercoled[iì]|gioved[iì]|venerd[iì]|sabato|domenica)(?:\\s+(prossim[oa]))?(?:\\s+(mattina|pomeriggio|sera))?${FINE}`, 'i');
const RE_DM = new RegExp(`(?:^|[\\s,])(?:(?:per|dal|al|entro)\\s+)?(?:il\\s+|l'|lo\\s+)?(primo|\\d{1,2})\\s+(${MESI.join('|')})(?:\\s+(\\d{4}))?${FINE}`, 'i');
const RE_NUMDATA = new RegExp(`(?:^|[\\s,])(?:il\\s+)?(\\d{1,2})[/-](\\d{1,2})(?:[/-](\\d{2,4}))?${FINE}`);
const RE_IL = new RegExp(`(?:^|[\\s,])(?:per\\s+)?(?:il|l')\\s*(primo|\\d{1,2})${FINE}`, 'i');
const GS = { domenica: 0, lunedi: 1, martedi: 2, mercoledi: 3, giovedi: 4, venerdi: 5, sabato: 6 };

function analizza(frase) {
  let s = ' ' + frase + ' ';
  const toglie = m => { s = s.slice(0, m.index) + ' ' + s.slice(m.index + m[0].length); };
  let m, data = null, periodo = '', ora = null, ambito = null, importante = false, dataDetta = false;

  /* importante */
  if ((m = s.match(/[,;]?\s*(?:(?:è|e')\s+)?(?:molto\s+)?importante(?=$|[\s,.;:!?])/i))) { importante = true; toglie(m); }

  /* ambito: «associazione» o «Civiltà» ovunque; lavoro e privato solo come «per lavoro», «ambito privato», «, lavoro» */
  if ((m = s.match(/\s+ambito\s+(associazione|lavoro|privat[oa])(?=$|[\s,.;:!?])/i))) {
    const a = norm(m[1]); ambito = a === 'associazione' ? 'Associazione' : a === 'lavoro' ? 'Lavoro' : 'Privato'; toglie(m);
  }
  if (!ambito && /associazion[ei]|civilt[aà]/i.test(s)) {
    ambito = 'Associazione';
    if ((m = s.match(/[,;]?\s*(?:(?:per|di|da|dell'|della|nell'|nella)\s*)?(?:l'|la\s+)?(?:associazione|civilt[aà](?:\s*2[.,]0|\s+due\s+punto\s+zero)?)\s*[.!]?\s*$/i))) toglie(m);
  }
  if (!ambito && (m = s.match(/(?:,|;|\s+per)\s*(lavoro|privat[oa]|personale)\s*[.!]?\s*$/i))) {
    ambito = norm(m[1]) === 'lavoro' ? 'Lavoro' : 'Privato'; toglie(m);
  }

  /* giorno */
  const o = oggi();
  if ((m = s.match(RE_REL))) {
    const w = norm(m[1]);
    data = w === 'dopodomani' ? piuGiorni(o, 2) : (w === 'domani' || w === 'domattina') ? piuGiorni(o, 1) : w === 'ieri' ? piuGiorni(o, -1) : o;
    periodo = m[2] ? norm(m[2]) : w === 'stasera' ? 'sera' : (w === 'stamattina' || w === 'stamani' || w === 'domattina') ? 'mattina' : w === 'stanotte' ? 'notte' : '';
    toglie(m);
  } else if ((m = s.match(RE_TRA))) {
    const n = numero(m[1]) || 1;
    data = piuGiorni(o, /settiman/i.test(m[2]) ? 7 * n : n); toglie(m);
  } else if ((m = s.match(RE_GS))) {
    let diff = (GS[norm(m[1])] - o.getDay() + 7) % 7;
    if (diff === 0) diff = 7;
    data = piuGiorni(o, diff); periodo = m[3] ? norm(m[3]) : ''; toglie(m);
  } else if ((m = s.match(RE_DM))) {
    const g = numero(m[1]), mese = MESI.indexOf(norm(m[2]));
    let y = m[3] ? +m[3] : o.getFullYear();
    let d = new Date(y, mese, g);
    if (!m[3] && d < o) d = new Date(y + 1, mese, g);
    if (d.getDate() === g) { data = d; toglie(m); }
  } else if ((m = s.match(RE_NUMDATA))) {
    const g = +m[1], mese = +m[2] - 1;
    let y = m[3] ? (+m[3] < 100 ? 2000 + +m[3] : +m[3]) : o.getFullYear();
    let d = new Date(y, mese, g);
    if (!m[3] && d < o) d = new Date(y + 1, mese, g);
    if (mese >= 0 && mese < 12 && d.getDate() === g) { data = d; toglie(m); }
  } else if ((m = s.match(RE_IL))) {
    const g = numero(m[1]);
    if (g >= 1 && g <= 31) {
      let d = new Date(o.getFullYear(), o.getMonth(), g);
      if (d < o) d = new Date(o.getFullYear(), o.getMonth() + 1, g);
      if (d.getDate() === g) { data = d; toglie(m); }
    }
  }
  if (data) dataDetta = true;

  /* ora: «alle 10», «alle 10:30», «alle dieci e mezza», «alle 11 meno un quarto», «all'una», «a mezzogiorno» */
  if ((m = s.match(RE_ORA))) {
    let h = numero(m[1]), mi = m[2] ? +m[2] : 0;
    if (m[3]) { const x = norm(m[3]); mi = (x === 'mezza' || x === 'mezzo') ? 30 : x === 'un quarto' ? 15 : x === 'tre quarti' ? 45 : numero(x); }
    if (m[4]) { const x = norm(m[4]); mi -= x === 'un quarto' ? 15 : numero(x); if (mi < 0) { mi += 60; h -= 1; } }
    const per = m[5] ? norm(m[5]) : periodo;
    if (/pomeriggio|sera/.test(per) && h < 12) h += 12;
    else if (per === 'notte' && h >= 8 && h < 12) h += 12;
    else if (!per && h >= 1 && h <= 7) h += 12; /* «alle cinque» senza altro = le 17 */
    if (h === 24) h = 0;
    if (h >= 0 && h < 24 && mi >= 0 && mi < 60) { ora = `${pad(h)}:${pad(mi)}`; toglie(m); }
  } else if ((m = s.match(RE_MEZZO))) {
    ora = norm(m[1]) === 'mezzogiorno' ? '12:00' : '00:00'; toglie(m);
  }
  if (ora && !data) data = o;
  if ((m = s.match(/\s+(?:di|del|della|in)\s+(mattina|mattinata|pomeriggio|serata|sera)(?=$|[\s,.;:!?])/i)) && ora) toglie(m);

  let testo = s.replace(/\s+/g, ' ').replace(/\s+([,.;:!?])/g, '$1').trim()
    .replace(/^[,.;:\-–\s]+/, '').replace(/[,;:\-–\s]+$/, '').trim();
  for (let i = 0; i < 3; i++) testo = testo.replace(/^(?:di|che|per|e)\s+/i, '');
  return { testo: maiusc(testo.trim()), data: iso(data || o), ora, ambito, importante, dataDetta };
}

/* ---------- Le frasi fisse ---------- */
const VERBI_FARE = 'comprare|chiamare|telefonare|pagare|portare|prenotare|mandare|inviare|spedire|preparare|ritirare|prendere|fare|consegnare|stampare|scrivere|rispondere|controllare|sentire|passare';
function regole(frase) {
  const f = String(frase || '').trim().replace(/\s+due punti\s*/gi, ': ').replace(/\s+/g, ' ');
  const n = norm(f);
  if (!n) return null;
  let m;
  if (/^(annulla|niente|lascia (stare|perdere)|stop|basta|non importa)\b/.test(n)) return { tipo: 'annulla' };
  /* 0.14: «cosa ha messo Claude?», «novità da Claude», «mostra le voci di Claude» */
  if (/\bclaude\b/.test(n) && /(?:messo|aggiunto|scritto|mandato|novita|nuove|nuovo|arrivat|voci|cose)/.test(n) && !/^(?:apri|chiedi a|parla con|vai su|passami) claude\b/.test(n)) return { tipo: 'daclaude' };
  if (/^(apri|chiedi a|chiama|parla con|vai su|passami) claude\b/.test(n)) return { tipo: 'claude' };

  /* Foto da inviare (passo 12): «manda la foto a Rosa su WhatsApp», «invia le foto di ieri per mail a Rosa dicendo che…» */
  if ((m = f.match(/^(?:invia|inviare|manda|mandare|condividi|condividere|spedisci|gira|girare)\s+(?:(tutte\s+)?(?:le\s+|queste\s+)|(?:la\s+|l'\s*|una\s+|questa\s+|quest'\s*)?(?:ultima\s+)?)(foto|fotografi[ae]|immagin[ei])\b\s*([\s\S]*)$/i)))
    return fotoDaInviare(m[1] || /^le\s|^queste\s/i.test(f.replace(/^\S+\s+/, '')) || /fotografie|immagini/i.test(m[2]), m[3]);
  /* WhatsApp: «invia un WhatsApp a Rosa: arrivo alle cinque», «manda un messaggio a Rosa dicendo che arrivo» */
  if ((m = f.match(/^(?:invia|manda|inviare|mandare|scrivi|scrivere|fai)\s+(?:un\s+|il\s+)?(?:messaggio(?:\s+(?:su|con|di|via)?\s*whats\s?app)?|whats\s?app|watsapp)\s+(?:a|ad|al|alla|allo|all')\s*(.+)$/i))
    || (m = f.match(/^(?:whats\s?app|watsapp)\s+(?:a|ad|al|alla|allo|all')\s*(.+)$/i)))
    return Object.assign({ tipo: 'whatsapp' }, separa(m[1]));
  /* Mail: «invia una mail a Rosa: ...», «manda una mail a Rosa oggetto riunione testo ci vediamo lunedì» */
  if ((m = f.match(/^(?:invia|manda|inviare|mandare|scrivi|scrivere|prepara)\s+(?:una\s+|la\s+|un'\s*)?(?:e-?mail|mail|posta(?:\s+elettronica)?)\s+(?:a|ad|al|alla|allo|all')\s*(.+)$/i)))
    return Object.assign({ tipo: 'mail' }, separa(m[1]));
  /* Chiamare: «chiama Rosa» (se c'è un giorno o un'ora diventa invece una cosa da fare) */
  if ((m = f.match(/^(?:chiama|telefona|telefonami)\s+(?:a\s+|al\s+|alla\s+)?(.+)$/i))) {
    const a = analizza(m[0].replace(/^chiama/i, 'chiamare').replace(/^telefona(mi)?/i, 'telefonare'));
    if (a.dataDetta || a.ora) return Object.assign({ tipo: 'voce', categoria: 'Cosa da fare' }, a);
    return { tipo: 'chiama', nome: m[1].replace(/[.!?]+$/, '').trim() };
  }
  /* Appunto per un progetto: «appunto per Manga due punti portare i fogli» */
  if ((m = f.match(/^(?:(?:fai|prendi|scrivi|aggiungi|metti|segna)\s+)?(?:un\s+|l'\s*)?appunt[oi]\s+((?:per|su|sul|sulla|sullo|del|della|dello)\s+[\s\S]+)$/i))) {
    let resto = m[1], ambito = null, a;
    if ((a = resto.match(/[,;]?\s*(?:ambito\s+)?(?:per\s+)?(?:l'|la\s+)?(associazione|lavoro|privat[oa])\s*[.!]?\s*$/i)) && resto.includes(':')) {
      const x = norm(a[1]); ambito = x === 'associazione' ? 'Associazione' : x === 'lavoro' ? 'Lavoro' : 'Privato';
      resto = resto.slice(0, a.index);
    }
    return { tipo: 'appunto', testo: 'appunto ' + resto.trim(), ambito };
  }
  /* Archiviare (0.13): «foto nella cartella Manga, tag festa, commento prova», «metti la foto di ieri nella cartella Manga»,
     «aggiungi il tag festa alla foto», «commenta la foto: bellissima», «tutte le foto di oggi nella cartella Manga» */
  if (!/\b(?:fai|scatta|fammi|prendi|scattare|fare)\s+(?:una\s+|la\s+|delle\s+)?(?:foto|fotografi[ae])\b|fotocamera/i.test(f)
    && /\b(?:foto|fotografi[ae]|immagin[ei])\b/i.test(f)
    && /^(?:(?:archivia|archiviare|metti|mettere|sposta|spostare|salva|salvare|aggiungi|aggiungere|sistema|sistemare|commenta|commentare)\b|(?:la\s+|l'\s*|le\s+|tutte\s+le\s+|questa\s+|ultima\s+)?(?:ultima\s+)?(?:foto|fotografi[ae]|immagin[ei])\b)/i.test(f)) {
    const ar = archivio(f.replace(/^(?:commenta|commentare)\s+(?:la\s+|l'\s*|le\s+|tutte\s+le\s+)?(?:ultima\s+)?(?:foto|fotografi[ae])\b([^:]*):?/i, (x, y) => (/^\s*$/.test(y) ? 'foto' : 'foto' + y) + ' commento '));
    if (ar) {
      const dove = ar.prima + ' ' + ar.coda;
      const tutte = /\b(?:tutte|le foto|alle foto|sulle foto|delle foto|queste foto|fotografie|immagini)\b/i.test(dove);
      const a = analizza(dove.replace(/\b(?:foto|fotografi[ae]|immagin[ei])\b/gi, ' ').trim() || 'x');
      let data = a.dataDetta ? a.data : null;
      if (data && data > iso(oggi())) { const d = daIso(data); data = iso(new Date(d.getFullYear() - 1, d.getMonth(), d.getDate())); }
      return { tipo: 'archivia', tutte, data, cartella: ar.cartella, tag: ar.tag, commento: ar.commento };
    }
  }
  /* Foto: «fai una foto», «scatta una foto per l'associazione», «apri la fotocamera»;
     dalla 0.13 anche «fai una foto nella cartella Manga, tag festa» (cartella, tag e commento per lo scatto) */
  if (/\b(?:fai|scatta|fammi|prendi|scattare|fare)\s+(?:una\s+|la\s+|delle\s+)?(?:foto|fotografi[ae])\b|^foto\b|\b(?:apri|aprire)\s+(?:la\s+)?fotocamera\b/i.test(f))
    { const ar = archivio(f); return Object.assign({ tipo: 'foto', ambito: analizza(ar ? ar.prima : f).ambito }, ar ? { cartella: ar.cartella, tag: ar.tag, commento: ar.commento } : {}); }
  /* Ricerca: «cerca micronizzatore» */
  if ((m = f.match(/^(?:cerca|trova|ricerca|cercami|trovami)\s+(?:la parola\s+|le parole\s+|nell'agenda\s+|in agenda\s+)?(.+)$/i)))
    return { tipo: 'cerca', testo: m[1].replace(/[.!?]+$/, '').trim() };
  /* Leggere gli impegni: «cosa ho domani?», «che impegni ho oggi», «leggimi l'agenda di lunedì» */
  if (/^(?:che|cosa|che cosa)\s+(?:ho|c'e|devo fare|ci sta|abbiamo)\b|^(?:quali|che)\s+(?:sono\s+)?(?:i\s+|gli\s+|le\s+)?(?:miei\s+)?(?:impegni|appuntamenti|cose da fare)|^(?:leggimi|dimmi|leggi)\s+(?:gli\s+|i\s+|l'|la\s+)?(?:impegni|appuntamenti|agenda|cosa ho|giornata)/.test(n))
    return { tipo: 'leggi', data: analizza(f).data };
  /* Andare a un giorno o alla settimana: «vai a domani», «mostra la settimana», «vai al 25 dicembre» */
  if (/^(?:vai|torna|apri|mostra|mostrami|portami|fammi vedere|passa)\b/.test(n)) {
    if (/settimana/.test(n)) return { tipo: 'settimana' };
    const a = analizza(f);
    if (a.dataDetta) return { tipo: 'vai', data: a.data };
  }
  /* Promemoria: «promemoria domani alle 10 chiamare il Comune», «ricordami di ...» */
  if ((m = f.match(/^(?:(?:metti|mettimi|imposta|crea|aggiungi|fammi|segna|segnami)\s+(?:un\s+|il\s+)?promemoria|promemoria|ricordami|ricorda(?:mi)?\s+(?:di|che)|ricorda)\b[\s:,]*(?:di\s+|che\s+|per\s+)?/i)))
    return Object.assign({ tipo: 'voce', categoria: 'Promemoria' }, analizza(f.slice(m[0].length)));
  /* Cose da fare: «devo comprare il pane», «da fare: chiamare Rosa», «comprare il latte domani» */
  if ((m = f.match(/^(?:(?:aggiungi|metti|segna)\s+(?:tra|fra|alle|nelle)\s+(?:le\s+)?cose\s+da\s+fare|(?:una\s+)?cosa\s+da\s+fare|da\s+fare|devo|dovrei|bisogna|ricordarsi di)\b[\s:,]*(?:di\s+)?/i)))
    return Object.assign({ tipo: 'voce', categoria: 'Cosa da fare' }, analizza(f.slice(m[0].length)));
  if (new RegExp(`^(?:${VERBI_FARE})\\b`, 'i').test(f))
    return Object.assign({ tipo: 'voce', categoria: 'Cosa da fare' }, analizza(f));
  /* Note: «nota ...», «segna una nota ...», «scrivi che ...», «aggiungi ...» */
  if ((m = f.match(/^(?:(?:segna|segnami|scrivi|aggiungi|metti|annota|prendi|crea|fai)\s+(?:una\s+|la\s+|questa\s+)?nota|prendi nota|nota|annota|segnati|segnami|segna|scrivi|aggiungi|metti in agenda|metti)\b[\s:,]*(?:in agenda\s+)?(?:che\s+|di\s+)?/i)))
    return Object.assign({ tipo: 'voce', categoria: 'Nota' }, analizza(f.slice(m[0].length)));
  return null;
}
/* 0.13 - «nella cartella Manga barra festa, tag festa e bambini, commento: è venuta bene»
 → { cartella: 'Manga/festa', tag: ['festa', 'bambini'], commento: 'È venuta bene', prima: '…' }.
 Ordine consigliato: cartella, tag, commento (dopo «commento» tutto il resto è il commento). */
const PAROLE_ARCH = /(?:^|[\s,;.])(?:(?:e\s+)?(?:nella\s+|in\s+|alla\s+|sulla\s+)?(?:sotto)?cartella|(?:e\s+)?(?:con\s+)?(?:il\s+|i\s+|l'\s*)?(?:tag|etichett[ae]|parol[ae]\s+chiave)|(?:e\s+)?(?:con\s+)?(?:il\s+)?commento|(?:e\s+)?commenta(?:ndo)?)(?=[\s:,]|$)/gi;
function archivio(s) {
  s = String(s || '').replace(/\s+barra\s+/gi, ' / ');
  const pezzi = []; let m;
  PAROLE_ARCH.lastIndex = 0;
  while ((m = PAROLE_ARCH.exec(s))) {
    const p = norm(m[0]);
    const tipo = /cartella/.test(p) ? (/sottocartella/.test(p) ? 'sotto' : 'cartella') : /tag|etichett|chiave/.test(p) ? 'tag' : 'commento';
    pezzi.push({ tipo, da: m.index, a: m.index + m[0].length });
    if (tipo === 'commento') break;
  }
  if (!pezzi.length) return null;
  const r = { cartella: '', tag: [], commento: '', prima: s.slice(0, pezzi[0].da), coda: '' };
  /* «aggiungi il tag festa alla foto di ieri»: «alla foto di ieri» non fa parte del tag (ma il giorno serve) */
  const CODA = /\s+(?:a|al|alla|alle|all'\s*|su|sulla|sulle|per|della|delle|di)\s+(?:quest[ae]\s+|l'\s*ultima\s+|ultima\s+|tutte\s+le\s+)?(?:foto|fotografi[ae]|immagin[ei])\b[\s\S]*$/i;
  const pulisci = t => { const c = t.match(CODA); if (c) { r.coda += ' ' + c[0]; t = t.slice(0, c.index); } return t.replace(/^[\s:,;.]+|[\s,;.!]+$/g, '').replace(/[\s,;]+e$/i, '').trim(); };
  pezzi.forEach((x, i) => {
    let v = s.slice(x.a, i + 1 < pezzi.length ? pezzi[i + 1].da : s.length);
    if (x.tipo === 'commento') { r.commento = maiusc(v.replace(/^[\s:,]+(?:che\s+)?/i, '').replace(/[\s.]+$/, '').trim()); return; }
    v = pulisci(v);
    if (!v) return;
    if (x.tipo === 'cartella') r.cartella = v;
    else if (x.tipo === 'sotto') r.cartella = (r.cartella ? r.cartella + ' / ' : '') + v;
    else r.tag.push(...v.split(/\s*,\s*|\s+e\s+/i).map(t => t.trim()).filter(Boolean));
  });
  if (!r.cartella && !r.tag.length && !r.commento) return null;
  return r;
}
/* «la foto di ieri a Rosa su WhatsApp dicendo che è venuta bene» → giorno, destinatario, app, messaggio */
function fotoDaInviare(tutte, resto) {
  let s = ' ' + String(resto || '') + ' ', m, canale = '', testo = '', nome = '';
  if ((m = s.match(/\s(?:su|via|con|per|tramite)\s+(?:un\s+)?(?:whats\s?app|watsapp)(?=[\s,.:;!?])/i))) { canale = 'whatsapp'; s = s.slice(0, m.index) + ' ' + s.slice(m.index + m[0].length); }
  else if ((m = s.match(/\s(?:su|via|con|per|tramite)\s+(?:la\s+|una\s+)?(?:e-?mail|mail|posta(?:\s+elettronica)?|gmail)(?=[\s,.:;!?])/i))) { canale = 'mail'; s = s.slice(0, m.index) + ' ' + s.slice(m.index + m[0].length); }
  if ((m = s.match(/^([^:]*):([\s\S]*)$/))) { testo = m[2]; s = m[1]; }
  else if ((m = s.match(/\s(?:dicendo(?:gli|le)?|scrivendo(?:gli|le)?|con scritto|con il messaggio|con il commento|e scrivi|e digli|e dille)\s+(?:che\s+)?([\s\S]+)$/i))) { testo = m[1]; s = s.slice(0, m.index); }
  if ((m = s.match(/\s(?:alla\s|allo\s|all'\s*|al\s|ad\s|a\s)\s*([^\s,].*?)\s*$/i)) && !/^(?:le|l'|mezzogiorno)\b/i.test(m[1])) { nome = m[1].replace(/[.!?,]+$/, '').trim(); s = s.slice(0, m.index); }
  const a = analizza(s.trim() || 'x');
  /* le foto sono nel passato: «il 18 dicembre» detto a gennaio è quello appena passato */
  if (a.dataDetta && a.data > iso(oggi())) { const d = daIso(a.data); a.data = iso(new Date(d.getFullYear() - 1, d.getMonth(), d.getDate())); }
  return { tipo: 'inviafoto', tutte: !!tutte, data: a.dataDetta ? a.data : null, canale, nome, testo: maiusc(testo.trim().replace(/[.]+$/, '')) };
}
/* «Rosa: testo», «Rosa dicendo che ...»; se manca il separatore, il nome si trova poi nei contatti */
function separa(s) {
  s = s.trim();
  let m;
  if ((m = s.match(/^([^:]+):\s*([\s\S]*)$/))) return { nome: m[1].trim(), testo: m[2].trim() };
  if ((m = s.match(/^(.+?)\s+((?:con\s+)?oggetto\s+[\s\S]+)$/i))) return { nome: m[1].trim(), testo: m[2].trim() };
  if ((m = s.match(/^(.+?)\s+(?:dicendo(?:gli|le)?|scrivendo(?:gli|le)?|con scritto|che dice|per dir(?:e|gli|le)|e digli|e dille|con il testo|testo)\s+(?:che\s+)?([\s\S]+)$/i))) return { nome: m[1].trim(), testo: m[2].trim() };
  return { grezzo: s };
}

/* ---------- Contatti (per WhatsApp, mail e telefono) ----------
 Lettura sola, con lo stesso accesso a Google dell'agenda; l'elenco resta sul telefono per 12 ore. */
const PEOPLE = 'https://people.googleapis.com/v1/people/me/connections?';
function token() { const d = leggiLS('agenda.drive'); return d && d.token && d.scade > Date.now() + 60000 ? d.token : null; }
async function rubrica() {
  const r = leggiLS('nio.rubrica');
  if (r && Date.now() - r.quando < 12 * 3600e3) return r.lista;
  const tk = token();
  if (!tk) { if (r) return r.lista; throw new Error('collega'); }
  const lista = [];
  let pagina = '';
  do {
    const x = await fetch(PEOPLE + new URLSearchParams({ personFields: 'names,phoneNumbers,emailAddresses', pageSize: '1000', pageToken: pagina }), { headers: { Authorization: 'Bearer ' + tk } });
    if (!x.ok) throw new Error('Google Contatti ha risposto ' + x.status);
    const j = await x.json();
    for (const p of j.connections || []) {
      const nm = (p.names || [])[0];
      if (!nm || !nm.displayName) continue;
      lista.push({ nome: nm.displayName,
        tel: (p.phoneNumbers || []).map(t => ({ v: t.value, tipo: t.type || '' })),
        email: (p.emailAddresses || []).map(e => ({ v: e.value, tipo: e.type || '' })) });
    }
    pagina = j.nextPageToken || '';
  } while (pagina);
  scriviLS('nio.rubrica', { quando: Date.now(), lista });
  return lista;
}
const NON_NOMI = new Set(['il', 'la', 'lo', 'l', 'a', 'al', 'alla', 'allo', 'ad', 'mia', 'mio', 'signora', 'signor', 'signore', 'dottor', 'dottoressa', 'prof', 'professoressa']);
function trovaContatti(nome, lista) {
  const p = norm(nome).split(/[^a-z0-9]+/).filter(x => x && !NON_NOMI.has(x));
  if (!p.length) return [];
  const esatti = lista.filter(c => norm(c.nome) === p.join(' '));
  if (esatti.length) return esatti;
  return lista.filter(c => { const w = norm(c.nome).split(/[^a-z0-9]+/); return p.every(x => w.some(y => y === x || (x.length >= 3 && y.startsWith(x)))); }).slice(0, 8);
}
const telefono = c => { const t = c.tel.find(x => /mobile|cell/i.test(x.tipo)) || c.tel[0]; return t ? t.v : ''; };
const posta = c => (c.email[0] ? c.email[0].v : '');
function numWa(t) {
  let d = String(t).replace(/[^\d+]/g, '');
  if (d.startsWith('+')) d = d.slice(1);
  else if (d.startsWith('00')) d = d.slice(2);
  else if (/^[03]/.test(d)) d = '39' + d; /* numeri italiani scritti senza prefisso */
  return d;
}
async function risolvi(a) {
  let lista = [];
  try { lista = await rubrica(); }
  catch (e) { a.errRubrica = e.message === 'collega' ? 'Non riesco a leggere i contatti: tocca lo schermo per ricollegare Google, poi «Rileggi».' : 'Contatti non letti (' + e.message + ').'; }
  const conCampo = lista.filter(c => (a.tipo === 'mail' ? c.email : c.tel).length);
  if (a.grezzo !== undefined) {
    const w = a.grezzo.split(/\s+/);
    if (a.tipo === 'chiama') { a.nome = a.grezzo; }
    else {
      a.nome = w[0]; a.testo = w.slice(1).join(' ');
      for (let k = Math.min(3, w.length); k >= 1; k--) {
        const c = trovaContatti(w.slice(0, k).join(' '), conCampo);
        if (c.length) { a.nome = w.slice(0, k).join(' '); a.testo = w.slice(k).join(' '); break; }
      }
    }
  }
  a.cand = a.nome ? trovaContatti(a.nome, conCampo) : [];
  a.contatto = a.cand.length === 1 ? a.cand[0] : null;
  a.testo = maiusc((a.testo || '').trim());
  if (a.tipo === 'mail') {
    const m = a.testo.match(/^(?:con\s+)?oggetto\s+(.+?)\s+(?:e\s+)?(?:testo|messaggio|corpo)\s+([\s\S]+)$/i);
    a.oggetto = m ? maiusc(m[1]) : '';
    if (m) a.testo = maiusc(m[2]);
  }
}

/* ---------- Capire una frase: regole fisse, poi (in futuro) Friday ---------- */
async function interpreta(frase) {
  let a = Nio.regole(frase);
  if (!a && typeof Nio.friday === 'function') { try { a = await Nio.friday(frase); } catch (e) { a = null; } }
  if (!a) a = Object.assign({ tipo: 'voce', categoria: 'Nota', nuova: true }, analizza(frase));
  if (a.tipo === 'whatsapp' || a.tipo === 'mail' || a.tipo === 'chiama') await risolvi(a);
  if (a.tipo === 'inviafoto') await preparaFoto(a);
  return a;
}
/* Foto da inviare: cerca il contatto (solo per suggerirlo) e prepara le foto in anticipo,
 così al tocco di «Fai» il menu Condividi del telefono si apre subito */
async function preparaFoto(a) {
  if (a.nome) {
    const t = { tipo: a.canale === 'mail' ? 'mail' : 'whatsapp', nome: a.nome, testo: '' };
    await risolvi(t);
    a.cand = t.cand; a.contatto = t.contatto; a.errRubrica = t.errRubrica;
  }
  const A = window.Agenda;
  if (!A || !A.preparaInvio) { a.errFoto = 'Manca la parte dell\'agenda per inviare le foto: ricarica la pagina.'; return; }
  a.data = a.data || A.giornoCorrente();
  try { a.pacchetto = await A.preparaInvio(a.data, a.tutte ? 'tutte' : 'ultima', 'leggera'); }
  catch (e) { a.errFoto = e.message; }
  if (a.pacchetto && !a.testo) a.testo = a.pacchetto.testo;
}

/* ---------- Registro implementazione (foglio Google nella cartella Agenda del Drive personale) ----------
 Le frasi non riconosciute aspettano sul telefono finché non arrivano sul foglio (anche senza rete). */
const CODA = 'nio.registro', ID_REG = 'nio.registro.id', SHEETS = 'https://sheets.googleapis.com/v4/spreadsheets/', DRIVE = 'https://www.googleapis.com/drive/v3/files';
const PAROLINE = new Set(['il', 'lo', 'la', 'i', 'gli', 'le', 'un', 'una', 'uno', 'di', 'a', 'da', 'in', 'con', 'su', 'per', 'e', "l'", 'che', 'mi']);
const inizioFrase = f => norm(f).replace(/[^a-z0-9' ]/g, ' ').split(' ').filter(w => w && !PAROLINE.has(w)).slice(0, 2).join(' ');
let inviando = false;
function registra(frase, fatto) {
  const d = new Date(), c = leggiLS(CODA) || [];
  c.push([`${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`, `${pad(d.getHours())}:${pad(d.getMinutes())}`, frase, fatto, inizioFrase(frase)]);
  scriviLS(CODA, c);
  svuotaCoda();
}
async function g(tk, url, opz = {}) {
  const r = await fetch(url, Object.assign({}, opz, { headers: { Authorization: 'Bearer ' + tk, 'Content-Type': 'application/json' } }));
  if (r.status === 401) throw new Error('scaduto');
  if (r.status === 403 && url.startsWith(SHEETS)) throw new Error('sheets');
  if (!r.ok) throw new Error('Google ha risposto ' + r.status);
  return r.status === 204 ? null : r.json();
}
async function idRegistro(tk, agenda) {
  const s = leggiLS(ID_REG);
  if (s && s.id && s.pronto) return s.id;
  let id = s && s.id;
  if (!id) {
    const q = `name='Registro implementazione' and '${agenda}' in parents and mimeType='application/vnd.google-apps.spreadsheet' and trashed=false`;
    const e = await g(tk, DRIVE + '?' + new URLSearchParams({ q, fields: 'files(id)', pageSize: '1' }));
    if (e.files[0]) { scriviLS(ID_REG, { id: e.files[0].id, pronto: true }); return e.files[0].id; }
    id = (await g(tk, DRIVE + '?fields=id', { method: 'POST', body: JSON.stringify({ name: 'Registro implementazione', mimeType: 'application/vnd.google-apps.spreadsheet', parents: [agenda] }) })).id;
    scriviLS(ID_REG, { id, pronto: false });
  }
  /* due fogli: «Frasi» (una riga per frase) e «Statistiche» (le frasi raggruppate per inizio, dalla più usata) */
  try {
    await g(tk, SHEETS + id + ':batchUpdate', { method: 'POST', body: JSON.stringify({ requests: [
      { updateSpreadsheetProperties: { properties: { locale: 'en_US' }, fields: 'locale' } },
      { updateSheetProperties: { properties: { sheetId: 0, title: 'Frasi', gridProperties: { frozenRowCount: 1 } }, fields: 'title,gridProperties.frozenRowCount' } },
      { addSheet: { properties: { title: 'Statistiche' } } }] }) });
  } catch (e) { if (e.message === 'sheets' || e.message === 'scaduto') throw e; /* fogli già sistemati */ }
  await g(tk, SHEETS + id + '/values:batchUpdate', { method: 'POST', body: JSON.stringify({ valueInputOption: 'USER_ENTERED', data: [
    { range: 'Frasi!A1:E1', values: [['Data', 'Ora', 'Frase', 'Cosa ha fatto Nio', 'Inizio frase']] },
    { range: 'Statistiche!A1', values: [["=QUERY(Frasi!E2:E,\"select E, count(E) where E is not null group by E order by count(E) desc label E 'Inizio frase', count(E) 'Volte'\",0)"]] }] }) });
  scriviLS(ID_REG, { id, pronto: true });
  return id;
}
let statoRegistro = '';
async function svuotaCoda() {
  const c = leggiLS(CODA) || [];
  if (inviando || !c.length) return;
  const tk = token(), drv = leggiLS('agenda.drive') || {};
  if (!tk || !drv.agenda) return;
  inviando = true;
  try {
    const id = await idRegistro(tk, drv.agenda);
    await g(tk, SHEETS + id + '/values/' + encodeURIComponent('Frasi!A:E') + ':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS', { method: 'POST', body: JSON.stringify({ values: c }) });
    scriviLS(CODA, (leggiLS(CODA) || []).slice(c.length));
    statoRegistro = '';
  } catch (e) {
    statoRegistro = e.message;
    if (e.message === 'sheets') avviso('Registro implementazione: va abilitata la Google Sheets API nel progetto app-agenda. Le frasi aspettano sul telefono.', 6000);
  } finally { inviando = false; }
}

/* ---------- Eseguire: usa l'agenda come se toccassi tu ---------- */
function apriGiorno(k) {
  if (!$('#sheet').hidden) { const c = $('#sheet [data-chiudi]'); if (c) c.click(); }
  if ($('#b-week').getAttribute('aria-pressed') === 'true') $('#b-week').click();
  const d = $('#b-date');
  if (d.value !== k) { d.value = k; d.dispatchEvent(new Event('change', { bubbles: true })); }
}
function scriviVoce(a) {
  apriGiorno(a.data);
  const b = document.querySelector(`.page[data-data="${a.data}"] [data-postit]`);
  if (!b) { avviso('Non riesco ad aprire il giorno.'); return false; }
  b.click();
  const f = $('#f-voce');
  if (!f) return false;
  $('#f-testo').value = a.testo;
  if (a.categoria && $('#f-cat')) $('#f-cat').value = a.categoria;
  if (a.ambito) $('#f-amb').value = a.ambito;
  if (a.ora) { $('#f-ora').value = a.ora; $('#f-ora').dataset.mano = '1'; }
  $('#f-imp').checked = !!a.importante;
  if (f.requestSubmit) f.requestSubmit(); else f.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  setTimeout(() => { if (document.activeElement && document.activeElement.id === 'f-testo') document.activeElement.blur(); }, 150);
  return true;
}
function apriLink(url) {
  if (/^(tel|mailto):/.test(url)) { location.href = url; return; }
  const a = document.createElement('a');
  a.href = url; a.target = '_blank'; a.rel = 'noopener';
  document.body.appendChild(a); a.click(); a.remove();
}
function impegni(k) {
  const dati = leggiLS('agenda.v1'), gg = dati && dati.giorni && dati.giorni[k];
  const voci = gg ? gg.voci.filter(v => !v.fatto) : [];
  const conOra = voci.filter(v => v.ora).sort((x, y) => x.ora.localeCompare(y.ora)), senza = voci.filter(v => !v.ora);
  if (!voci.length) return `${maiusc(giornoBello(k))} non hai niente in agenda.`;
  let t = maiusc(giornoBello(k)) + ': ' + conOra.map(v => `alle ${v.ora.replace(/^0/, '')} ${v.testo}`).join('; ');
  if (senza.length) t += (conOra.length ? '. Poi ' : '') + (senza.length === 1 ? 'una voce senza orario: ' : `${senza.length} voci senza orario: `) + senza.map(v => v.testo).join('; ');
  return t + '.';
}
function parla(t) {
  try { const u = new SpeechSynthesisUtterance(t); u.lang = 'it-IT'; speechSynthesis.cancel(); speechSynthesis.speak(u); } catch (e) { /* niente voce */ }
}
/* Restituisce true se il pannello di Nio si può chiudere */
function esegui(a, frase) {
  switch (a.tipo) {
    case 'annulla': return true;
    case 'voce':
      if (!a.testo) { mostraCapito('Non ho capito cosa annotare. Riprova o scrivilo qui sopra.'); return false; }
      if (a.nuova) { registra(frase, 'nota' + (a.ora ? ' con avviso' : '')); setTimeout(() => avviso('Questa frase va nel registro implementazione (salvata anche come nota).', 4000), 3000); }
      scriviVoce(a); return true;
    case 'appunto':
      scriviVoce({ data: iso(oggi()), testo: a.testo, ambito: a.ambito, categoria: 'Nota' }); return true;
    case 'foto': {
      apriGiorno($('#b-date').value || iso(oggi()));
      if ((a.cartella || (a.tag && a.tag.length) || a.commento) && window.Agenda && window.Agenda.preparaProssime) window.Agenda.preparaProssime(a);
      $('#b-foto').click();
      const k = $('#b-date').value;
      if (a.ambito) { const b = document.querySelector(`[data-ambfoto="${k}|${a.ambito}"]`); if (b) b.click(); }
      const inp = document.querySelector('#sheet input[capture]');
      if (inp) inp.click();
      return true;
    }
    case 'cerca': {
      $('#b-cerca').click();
      const q = $('#c-q');
      if (q) { q.value = a.testo; q.dispatchEvent(new Event('input', { bubbles: true })); }
      return true;
    }
    case 'vai': apriGiorno(a.data); return true;
    case 'settimana':
      if (!$('#sheet').hidden) { const c = $('#sheet [data-chiudi]'); if (c) c.click(); }
      if ($('#b-week').getAttribute('aria-pressed') !== 'true') $('#b-week').click();
      return true;
    case 'leggi': {
      apriGiorno(a.data);
      const t = impegni(a.data);
      mostraCapito(esc(t)); parla(t); segnaFai('Chiudi', true);
      pann.azione = { tipo: 'annulla' };
      return false;
    }
    case 'whatsapp':
      apriLink(a.contatto ? `https://wa.me/${numWa(telefono(a.contatto))}?text=${encodeURIComponent(a.testo)}` : `https://wa.me/?text=${encodeURIComponent(a.testo)}`);
      return true;
    case 'mail':
      apriLink(`mailto:${a.contatto ? posta(a.contatto) : ''}?subject=${encodeURIComponent(a.oggetto || '')}&body=${encodeURIComponent(a.testo)}`);
      return true;
    case 'chiama':
      if (!a.contatto) { mostraCapito(`Non trovo «${esc(a.nome)}» tra i contatti con un numero.`); return false; }
      apriLink('tel:' + telefono(a.contatto).replace(/[^\d+]/g, ''));
      return true;
    case 'claude': apriLink('https://claude.ai/new'); return true;
    case 'daclaude': if (window.Agenda && window.Agenda.apriDaClaude) window.Agenda.apriDaClaude(); return true;
    case 'archivia': {
      if (!window.Agenda || !window.Agenda.archiviaFoto) { mostraCapito('Manca la parte dell\'agenda per archiviare le foto: ricarica la pagina.'); return false; }
      const k = a.data || $('#b-date').value || iso(oggi());
      try {
        const r = window.Agenda.archiviaFoto(k, a.tutte, a);
        if (!r.inGal) apriGiorno(k);
        avviso((r.n === 1 ? 'Foto sistemata' : r.n + ' foto sistemate') + (r.suDrive && a.cartella ? ': la sposto anche su Drive…' : '.'), 3500);
        return true;
      } catch (e) { mostraCapito(esc(e.message)); segnaFai('Chiudi', true); pann.azione = { tipo: 'annulla' }; return false; }
    }
    case 'inviafoto': {
      if (!a.pacchetto || !window.Agenda) return false;
      const ind = a.canale === 'mail' && a.contatto ? posta(a.contatto) : '';
      if (ind && navigator.clipboard) navigator.clipboard.writeText(ind).catch(() => {});
      window.Agenda.condividi(a.pacchetto, a.testo, { canale: a.canale, mail: ind });
      return true;
    }
    default: mostraCapito('Questa azione non la so ancora fare.'); return false;
  }
}

/* ---------- Cosa ha capito, in parole ---------- */
const dettArch = a => (a.cartella ? `<p>📁 Cartella: <b>${esc(a.cartella.replace(/\s*\/\s*/g, ' / '))}</b></p>` : '')
  + (a.tag && a.tag.length ? `<p>🏷 Tag: <b>${a.tag.map(esc).join(', ')}</b></p>` : '')
  + (a.commento ? `<p class="nio-t">💬 «${esc(a.commento)}»</p>` : '');
const ICONE = { Nota: '✎', 'Cosa da fare': '☐', Promemoria: '🔔' };
function descrivi(a) {
  const amb = x => x || 'Privato';
  const scelta = () => (a.cand && a.cand.length > 1 ? `<p>Ho trovato più contatti: tocca quello giusto.</p><div class="nio-cand">${a.cand.map((c, i) => `<button data-nio-cand="${i}">${esc(c.nome)}</button>`).join('')}</div>` : '');
  switch (a.tipo) {
    case 'annulla': return 'Annullo.';
    case 'voce':
      return (a.nuova ? '<p class="nio-nuova">Non conosco ancora questa frase: la salvo come nota e la metto nel registro implementazione.</p>' : '')
        + `<p><b>${ICONE[a.categoria] || '✎'} ${esc(a.categoria)}</b> · ${esc(amb(a.ambito))} · ${esc(giornoBello(a.data))}${a.ora ? ' alle ' + esc(a.ora) : ''}${a.importante ? ' · ★ importante' : ''}</p>`
        + `<p class="nio-t">«${esc(a.testo || '…')}»</p>${a.ora ? '<p class="nio-m">Con l\'avviso su Google Calendar.</p>' : ''}`;
    case 'appunto': return `<p><b>📁 Appunto di progetto</b>${a.ambito ? ' · ' + esc(a.ambito) : ''}</p><p class="nio-t">«${esc(a.testo)}»</p><p class="nio-m">Va nel documento Appunti del progetto. Se il nome non è chiaro, ti chiedo di sceglierlo.</p>`;
    case 'foto': return `<p><b>📷 Foto</b>${a.ambito ? ' · ' + esc(a.ambito) : ''}</p>${dettArch(a)}<p class="nio-m">Apro la fotocamera: lo scatto lo fai tu.${dettArch(a) ? ' Cartella, tag e commento vanno sulla foto che scatti.' : ''}</p>`;
    case 'archivia': return `<p><b>🗂 Sistemo ${a.tutte ? 'tutte le foto' : document.querySelector('.gal') && !a.data ? 'la foto aperta' : 'l\'ultima foto'}</b> di ${esc(giornoBello(a.data || $('#b-date').value || iso(oggi())))}</p>${dettArch(a)}`
      + (a.cartella ? '<p class="nio-m">Se la foto è già su Drive, la sposto nella cartella nuova.</p>' : '');
    case 'cerca': return `<p><b>🔍 Cerco</b> «${esc(a.testo)}» nell'agenda.</p>`;
    case 'vai': return `<p><b>📅 Vado a</b> ${esc(giornoBello(a.data))}.</p>`;
    case 'settimana': return '<p><b>📅 Apro la vista settimana.</b></p>';
    case 'leggi': return `<p><b>📖 Ti leggo gli impegni</b> di ${esc(giornoBello(a.data))}.</p>`;
    case 'whatsapp':
      return `<p><b>💬 WhatsApp</b> a ${a.contatto ? `${esc(a.contatto.nome)} (${esc(telefono(a.contatto))})` : `«${esc(a.nome || '')}»`}</p><p class="nio-t">«${esc(a.testo || '…')}»</p>`
        + (a.contatto ? '<p class="nio-m">Si apre WhatsApp con il messaggio pronto: lo invii tu.</p>' : a.cand && a.cand.length > 1 ? '' : `<p class="nio-m">${a.errRubrica ? esc(a.errRubrica) + ' ' : 'Non lo trovo tra i contatti con un numero. '}Si apre WhatsApp e scegli tu a chi mandarlo.</p>`) + scelta();
    case 'mail':
      return `<p><b>✉️ Mail</b> a ${a.contatto ? `${esc(a.contatto.nome)} (${esc(posta(a.contatto))})` : `«${esc(a.nome || '')}»`}</p>${a.oggetto ? `<p>Oggetto: ${esc(a.oggetto)}</p>` : ''}<p class="nio-t">«${esc(a.testo || '…')}»</p>`
        + (a.contatto ? '<p class="nio-m">Si apre la mail già pronta: la invii tu.</p>' : a.cand && a.cand.length > 1 ? '' : `<p class="nio-m">${a.errRubrica ? esc(a.errRubrica) + ' ' : 'Non trovo l\'indirizzo tra i contatti. '}Si apre la mail e scrivi tu il destinatario.</p>`) + scelta();
    case 'chiama':
      return `<p><b>📞 Chiamo</b> ${a.contatto ? `${esc(a.contatto.nome)} (${esc(telefono(a.contatto))})` : `«${esc(a.nome)}»`}</p>`
        + (a.contatto ? '<p class="nio-m">Si apre il telefono con il numero: la chiamata la fai partire tu.</p>' : a.cand && a.cand.length > 1 ? '' : `<p class="nio-m">${a.errRubrica ? esc(a.errRubrica) : 'Non lo trovo tra i contatti con un numero.'}</p>`) + scelta();
    case 'claude': return '<p><b>Apro Claude.</b></p>';
    case 'daclaude': { const n = window.Agenda && window.Agenda.nuoveDaClaude ? window.Agenda.nuoveDaClaude().length : 0; return `<p><b>✦ Da Claude</b>: ${n ? (n === 1 ? 'una voce nuova' : n + ' voci nuove') : 'niente di nuovo'}. Apro l'elenco.</p>`; }
    case 'inviafoto': {
      if (a.errFoto) return `<p><b>📤 Invio foto</b> di ${esc(giornoBello(a.data))}</p><p>${esc(a.errFoto)}</p>`;
      const n = a.pacchetto.files.length, nm = a.contatto ? a.contatto.nome : a.nome;
      const app = a.canale === 'mail' ? 'Gmail (o la tua app di posta)' : a.canale === 'whatsapp' ? 'WhatsApp' : 'l\'app (WhatsApp, Gmail…)';
      const dove = a.canale === 'mail'
        ? (a.contatto && posta(a.contatto) ? `: l'indirizzo di ${esc(nm)} (${esc(posta(a.contatto))}) è già copiato, incollalo nel campo «A»` : nm ? ` e scrivi l'indirizzo di ${esc(nm)}` : ' e scrivi il destinatario')
        : nm ? ` e poi ${esc(nm)}` : ' e poi il destinatario';
      return `<p><b>📤 ${n === 1 ? 'Foto' : n + ' foto'}</b> di ${esc(giornoBello(a.data))}${nm ? ' per ' + esc(nm) : ''}${a.canale ? ' · ' + (a.canale === 'mail' ? 'mail' : 'WhatsApp') : ''}${a.pacchetto.ridotte ? ' · leggere' : ''}</p>`
        + `<div class="nio-mini">${a.pacchetto.miniature.slice(0, 6).map(u => `<img src="${esc(u)}" alt="">`).join('')}${n > 6 ? `<span>+${n - 6}</span>` : ''}</div>`
        + (a.testo ? `<p class="nio-t">«${esc(a.testo)}»</p>` : '<p class="nio-m">Senza messaggio (la foto non ha commenti).</p>')
        + `<p class="nio-m">Tocca «Fai»: si apre il menu Condividi del telefono. Scegli ${app}${dove}. L'invio lo fai tu.</p>`
        + (a.errRubrica ? `<p class="nio-m">${esc(a.errRubrica)}</p>` : '') + scelta();
    }
    default: return '<p>Non so ancora fare questa cosa.</p>';
  }
}

/* ---------- Pulsante e pannello ---------- */
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
const pann = { aperto: false, azione: null, frase: '', rec: null, ascolta: false, giro: 0 };
const AIUTO = [
  ['Note', '«nota comprare le pile», «segna che Rosa ha chiamato», «aggiungi … per l\'associazione»'],
  ['Promemoria', '«promemoria domani alle 10 chiamare il Comune», «ricordami venerdì alle 5 di passare in farmacia, importante»'],
  ['Cose da fare', '«devo pagare la bolletta», «comprare il latte domani»'],
  ['Appunti', '«appunto per Manga due punti portare i fogli»'],
  ['Foto', '«fai una foto», «scatta una foto per l\'associazione», «fai una foto nella cartella Manga, tag festa»'],
  ['Archiviare foto', '«foto nella cartella Manga, tag festa, commento prova» (l\'ultima foto del giorno), «metti le foto di ieri nella cartella Manga barra festa», «aggiungi il tag bambini alla foto», «commenta la foto: bellissima»'],
  ['Inviare foto', '«manda la foto a Rosa su WhatsApp», «invia le foto di ieri per mail a Rosa dicendo che sono per il progetto» (senza messaggio va il commento della foto)'],
  ['Messaggi', '«invia un WhatsApp a Rosa due punti arrivo alle cinque», «manda una mail a Rosa dicendo che …», «chiama Rosa»'],
  ['Agenda', '«cosa ho domani?», «vai a lunedì», «mostra la settimana», «cerca micronizzatore», «apri Claude», «cosa ha messo Claude?»'],
  ['Ambito', 'dì «per l\'associazione», «per lavoro» o «privato»; senza, è privato. Le altre frasi diventano note e vanno nel registro.']
];
function stile() {
  const s = document.createElement('style');
  s.textContent = `
  .nio-btn{position:fixed;z-index:40;bottom:calc(4cm + env(safe-area-inset-bottom,0px));right:16px;width:56px;height:56px;border-radius:50%;border:0;
    background:#3b5b92;color:#fff;box-shadow:0 4px 14px rgba(20,40,80,.35);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:0;padding:0;cursor:pointer;-webkit-tap-highlight-color:transparent}
  .nio-btn svg{width:46%;height:46%}
  .nio-btn span{font:700 10px/1 'Libre Franklin',sans-serif;letter-spacing:.04em;margin-top:1px}
  .nio-btn.ascolta{background:#c4455b;animation:nio-pulsa 1.1s ease-in-out infinite}
  @keyframes nio-pulsa{0%,100%{box-shadow:0 0 0 0 rgba(196,69,91,.55)}50%{box-shadow:0 0 0 12px rgba(196,69,91,0)}}
  .nio-ov{position:fixed;inset:0;z-index:2000;background:rgba(20,30,50,.35);display:flex;align-items:flex-end;justify-content:center}
  .nio-p{background:#fff;color:#22324a;width:100%;max-width:560px;max-height:88vh;overflow:auto;border-radius:18px 18px 0 0;padding:14px 16px calc(16px + env(safe-area-inset-bottom,0px));font:15px/1.4 'Libre Franklin',sans-serif;box-shadow:0 -6px 24px rgba(0,0,0,.18)}
  .nio-h{display:flex;align-items:center;gap:10px;margin-bottom:8px}
  .nio-h b{font-size:18px;color:#3b5b92}
  .nio-h #nio-stato{flex:1;color:#5d6d84;font-size:14px}
  .nio-x{border:0;background:#eef3f8;color:#3b5b92;width:34px;height:34px;border-radius:50%;font-size:20px;line-height:1}
  #nio-testo{width:100%;box-sizing:border-box;border:1.5px solid #93aec4;border-radius:12px;padding:10px;font:16px/1.35 'Libre Franklin',sans-serif;resize:vertical;min-height:52px}
  .nio-c{margin:10px 0;padding:10px 12px;background:#eef3f8;border-radius:12px;min-height:22px}
  .nio-c p{margin:4px 0}
  .nio-t{font-family:Kalam,cursive;font-size:17px}
  .nio-m{color:#5d6d84;font-size:13px}
  .nio-nuova{color:#8a5a14;font-size:13px}
  .nio-mini{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0}
  .nio-mini img{width:58px;height:58px;object-fit:cover;border-radius:6px;box-shadow:0 1px 3px rgba(0,0,0,.25)}
  .nio-mini span{align-self:center;color:#5d6d84;font-weight:600}
  .nio-cand{display:flex;flex-wrap:wrap;gap:6px;margin-top:6px}
  .nio-cand button{border:1.5px solid #3b5b92;background:#fff;color:#3b5b92;border-radius:16px;padding:6px 12px;font:600 14px 'Libre Franklin',sans-serif}
  .nio-b{display:flex;gap:8px}
  .nio-b button{flex:1;border:1.5px solid #3b5b92;background:#fff;color:#3b5b92;border-radius:12px;padding:11px 8px;font:700 15px 'Libre Franklin',sans-serif}
  .nio-b button.main{background:#3b5b92;color:#fff}
  .nio-b button:disabled{opacity:.45}
  .nio-aiuto{margin-top:12px;font-size:13px;color:#5d6d84}
  .nio-aiuto summary{cursor:pointer;color:#3b5b92;font-weight:600}
  .nio-aiuto p{margin:5px 0}`;
  document.head.appendChild(s);
}
/* Stessa grandezza della fotocamera, allineato a destra con lei e con Claude */
function posiziona() {
  const b = $('#b-nio'), f = $('#b-foto'), c = $('.claude');
  if (!b) return;
  if (f && f.offsetWidth) { b.style.width = f.offsetWidth + 'px'; b.style.height = f.offsetHeight + 'px'; }
  const dx = Math.max(...[f, c].filter(Boolean).map(x => x.getBoundingClientRect().right).filter(x => x > 0), 0);
  b.style.right = (dx ? Math.max(8, window.innerWidth - dx) : 16) + 'px';
}
function segna() { const b = $('#b-nio'); if (b) b.classList.toggle('ascolta', pann.ascolta); }
function apriPannello() {
  if (pann.aperto) return;
  pann.aperto = true;
  const ov = document.createElement('div');
  ov.className = 'nio-ov'; ov.id = 'nio-ov';
  ov.innerHTML = `<div class="nio-p" role="dialog" aria-label="Nio">
    <div class="nio-h"><b>Nio</b><span id="nio-stato"></span><button class="nio-x" data-nio="chiudi" aria-label="Chiudi">×</button></div>
    <textarea id="nio-testo" rows="2" placeholder="Parla, oppure scrivi qui…" autocomplete="off"></textarea>
    <div class="nio-c" id="nio-capito"></div>
    <div class="nio-b"><button data-nio="ascolta">🎙 Riascolta</button><button data-nio="fai" class="main" id="nio-fai" disabled>Fai</button></div>
    <details class="nio-aiuto"><summary>Cosa posso dire</summary>${AIUTO.map(([t, d]) => `<p><b>${t}:</b> ${d}</p>`).join('')}</details>
  </div>`;
  document.body.appendChild(ov);
}
function chiudiPannello() {
  fermaAscolto();
  pann.aperto = false; pann.azione = null;
  const ov = $('#nio-ov'); if (ov) ov.remove();
}
const stato = t => { const s = $('#nio-stato'); if (s) s.textContent = t; };
function mostraCapito(html) { const c = $('#nio-capito'); if (c) c.innerHTML = html; }
function segnaFai(testo, attivo) { const b = $('#nio-fai'); if (b) { b.textContent = testo; b.disabled = !attivo; } }
function fermaAscolto() {
  const s = pann.sess;
  if (s) { s.fine = true; s.finito = true; clearInterval(s.timer); pann.sess = null; }
  if (pann.rec) { const r = pann.rec; pann.rec = null; try { r.abort(); } catch (e) { /* */ } }
  pann.ascolta = false; segna(); segnaAscolto(false);
}

/* Ascolto con le pause (0.12): Chrome di solito chiude il microfono appena si fa una pausa.
 Nio invece lo riapre da solo e tiene insieme i pezzi della frase: smette solo dopo PAUSA ms
 di silenzio dall'ultima parola (o se non si dice niente per ATTESA_INIZIO ms), oppure quando
 si tocca «Ho finito». In tutto ascolta al massimo MAX_ASCOLTO ms. */
const PAUSA = 4000, ATTESA_INIZIO = 8000, MAX_ASCOLTO = 60000;
const ERR_FERMI = ['not-allowed', 'service-not-allowed', 'network', 'audio-capture', 'language-not-supported'];
/* Su alcuni Android ogni risultato ripete anche le parole di prima: si tengono una volta sola */
function unisciTesto(a, b) {
  a = a.trim(); b = b.trim();
  if (!a) return b; if (!b) return a;
  const na = norm(a), nb = norm(b);
  if (nb.startsWith(na)) return b;
  if (na.endsWith(nb) && nb.length >= 6) return a;
  return a + ' ' + b;
}
function segnaAscolto(si) { const b = document.querySelector('#nio-ov [data-nio="ascolta"]'); if (b) b.textContent = si ? '⏹ Ho finito' : '🎙 Riascolta'; }
function ascolta() {
  apriPannello();
  segnaFai('Fai', false); pann.azione = null;
  if (!SR) { stato('Scrivi qui sotto'); mostraCapito('<p class="nio-m">Il riconoscimento vocale non è disponibile qui: scrivi la frase, oppure usa il microfono della tastiera.</p>'); setTimeout(() => $('#nio-testo') && $('#nio-testo').focus(), 60); return; }
  fermaAscolto();
  const sess = { base: '', corrente: '', errore: '', inizio: Date.now(), ultimo: Date.now(), parlato: false, fine: false, finito: false };
  pann.sess = sess;
  if (!avviaRec(sess)) { pann.sess = null; stato(''); mostraCapito('<p>Non riesco ad avviare il microfono. Scrivi la frase qui sopra.</p>'); return; }
  pann.ascolta = true; segna(); segnaAscolto(true);
  stato('Ti ascolto…');
  mostraCapito(`<p class="nio-m">Parla pure con calma, anche con delle pause: quando hai finito aspetto ${PAUSA / 1000} secondi, oppure tocca «Ho finito».</p>`);
  sess.timer = setInterval(() => {
    if (sess.fine) return;
    const ora = Date.now();
    if ((sess.parlato ? ora - sess.ultimo > PAUSA : ora - sess.inizio > ATTESA_INIZIO) || ora - sess.inizio > MAX_ASCOLTO) chiudiSess(sess);
  }, 250);
}
function avviaRec(sess) {
  const rec = new SR();
  rec.lang = 'it-IT'; rec.interimResults = true; rec.continuous = true; rec.maxAlternatives = 1;
  rec.onresult = e => {
    let fin = '', prov = '';
    for (let i = 0; i < e.results.length; i++) { const r = e.results[i]; if (r.isFinal) fin = unisciTesto(fin, r[0].transcript); else prov += ' ' + r[0].transcript; }
    sess.corrente = unisciTesto(fin, prov);
    sess.ultimo = Date.now(); sess.parlato = true;
    const t = $('#nio-testo'); if (t) t.value = unisciTesto(sess.base, sess.corrente).replace(/\s+/g, ' ');
  };
  rec.onerror = e => { if (e.error !== 'no-speech' && e.error !== 'aborted') sess.errore = e.error; };
  rec.onend = () => {
    if (pann.rec !== rec) return;
    pann.rec = null;
    sess.base = unisciTesto(sess.base, sess.corrente); sess.corrente = '';
    /* Chrome ha chiuso da solo per una pausa: si riapre e si continua ad ascoltare */
    if (!sess.fine && !ERR_FERMI.includes(sess.errore) && Date.now() - sess.inizio < MAX_ASCOLTO && avviaRec(sess)) return;
    termina(sess);
  };
  try { rec.start(); pann.rec = rec; return true; } catch (e) { return false; }
}
function chiudiSess(sess) {
  if (sess.fine) return;
  sess.fine = true; clearInterval(sess.timer);
  if (pann.rec) {
    try { pann.rec.stop(); } catch (e) { /* */ }
    setTimeout(() => { if (!sess.finito) { if (pann.rec) { try { pann.rec.abort(); } catch (e) { /* */ } pann.rec = null; } termina(sess); } }, 1500);
  } else termina(sess);
}
function termina(sess) {
  if (sess.finito) return;
  sess.finito = true; sess.fine = true; clearInterval(sess.timer);
  if (pann.sess === sess) pann.sess = null;
  pann.ascolta = false; segna(); segnaAscolto(false);
  const tx = $('#nio-testo');
  if (tx && sess.base) tx.value = sess.base.replace(/\s+/g, ' ');
  const t = tx ? tx.value.trim() : '';
  if (t) { prepara(t); return; }
  const errore = sess.errore;
  stato('');
  mostraCapito(errore === 'not-allowed' || errore === 'service-not-allowed'
    ? '<p>Il microfono non è consentito. Nelle impostazioni del sito (lucchetto accanto all\'indirizzo) consenti il microfono all\'agenda.</p>'
    : errore === 'network' ? '<p>Per capire la voce serve la rete. Puoi scrivere la frase qui sopra.</p>'
    : errore === 'audio-capture' ? '<p>Il microfono è occupato (per esempio da una chiamata). Riprova tra poco oppure scrivi qui sopra.</p>'
    : '<p>Non ho sentito niente. Tocca «Riascolta» oppure scrivi qui sopra.</p>');
}
async function prepara(frase) {
  const giro = ++pann.giro;
  pann.frase = frase;
  stato('Ho capito:');
  segnaFai('Fai', false);
  mostraCapito('<p class="nio-m">…</p>');
  const a = await interpreta(frase);
  if (giro !== pann.giro || !pann.aperto) return;
  pann.azione = a;
  mostraCapito(descrivi(a));
  const pronto = a.tipo === 'inviafoto' ? !!a.pacchetto : !(a.cand && a.cand.length > 1 && !a.contatto) && !(a.tipo === 'chiama' && !a.contatto);
  segnaFai(a.tipo === 'annulla' ? 'Chiudi' : 'Fai', pronto);
  if (a.tipo === 'annulla') chiudiPannello();
}

/* ---------- Avvio ---------- */
function avvio() {
  const b = $('#b-nio');
  if (!b) return;
  stile();
  posiziona();
  window.addEventListener('resize', posiziona);
  window.addEventListener('load', posiziona);
  /* quando è aperto un pannello dell'agenda, Nio si fa da parte per non coprire i pulsanti */
  const sh = $('#sheet');
  if (sh && window.MutationObserver) new MutationObserver(() => { b.hidden = !sh.hidden; }).observe(sh, { attributes: true, attributeFilter: ['hidden'] });
  b.addEventListener('click', () => { if (pann.ascolta && pann.sess) { chiudiSess(pann.sess); return; } ascolta(); });
  document.addEventListener('click', e => {
    const t = e.target;
    if (t.id === 'nio-ov') return chiudiPannello();
    const el = t.closest('[data-nio],[data-nio-cand]');
    if (!el || !t.closest('#nio-ov')) return;
    if (el.dataset.nioCand !== undefined) {
      const a = pann.azione; if (!a || !a.cand) return;
      a.contatto = a.cand[+el.dataset.nioCand]; a.cand = [a.contatto];
      mostraCapito(descrivi(a)); segnaFai('Fai', a.tipo !== 'inviafoto' || !!a.pacchetto); return;
    }
    const cosa = el.dataset.nio;
    if (cosa === 'chiudi') return chiudiPannello();
    if (cosa === 'ascolta') {
      if (pann.ascolta && pann.sess) return chiudiSess(pann.sess); /* «Ho finito» */
      const tx = $('#nio-testo'); if (tx) tx.value = ''; return ascolta();
    }
    if (cosa === 'fai' && pann.azione) {
      const frase = ($('#nio-testo') ? $('#nio-testo').value.trim() : '') || pann.frase;
      if (esegui(pann.azione, frase)) chiudiPannello();
    }
  });
  let ti;
  document.addEventListener('input', e => {
    if (e.target.id !== 'nio-testo') return;
    fermaAscolto();
    clearTimeout(ti);
    const v = e.target.value.trim();
    ti = setTimeout(() => { if (v) prepara(v); else { mostraCapito(''); segnaFai('Fai', false); } }, 500);
  });
  document.addEventListener('keydown', e => {
    if (!pann.aperto) return;
    if (e.key === 'Escape') chiudiPannello();
    if (e.key === 'Enter' && !e.shiftKey && e.target.id === 'nio-testo') { e.preventDefault(); const f = $('#nio-fai'); if (f && !f.disabled) f.click(); }
  });
  /* il registro riprova a partire quando torni sull'agenda (l'accesso a Google intanto si rinnova) */
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') setTimeout(svuotaCoda, 6000); });
  setTimeout(svuotaCoda, 6000);
}

const Nio = window.Nio = { versione: '0.14', regole, analizza, interpreta, friday: null, registra, svuotaCoda, stato: () => statoRegistro };
if (typeof document !== 'undefined' && document.readyState === 'loading') document.addEventListener('DOMContentLoaded', avvio);
else avvio();
})();
