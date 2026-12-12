/***** WILLBWA : SERVEUR (Sheet + Apps Script). Un seul fichier : il contient tout. *****/
const FUSEAU = 'Europe/Brussels';
const SITE_URL = 'https://willbwa.github.io/willbwa/';
const ADMIN_URL = SITE_URL + 'admin.html';
const INSTA_URL = 'https://www.instagram.com/artisan_willbwa/';
const DOSSIER_PHOTOS_SITE = 'Photo des articles';

// Colonnes nécessaires dans chaque onglet. Les colonnes qui manquent sont ajoutées à droite :
// aucune colonne existante n'est déplacée ni renommée.
const ONGLETS = {
  Catalogue: ['id', 'nom', 'categorie', 'description', 'prix', 'photo', 'disponibilite', 'visible', 'quantite', 'essence', 'dimensions', 'finition', 'ordre', 'cout_fabrication', 'pieces'],
  Marches: ['date', 'lieu', 'horaires', 'remarque', 'public', 'photos', 'date_fin', 'ref'],
  Reservations: ['date_heure', 'client', 'email', 'telephone', 'remise', 'marche', 'adresse', 'articles', 'total', 'statut', 'note', 'ids_qte', 'stock_rendu', 'ref', 'stock_pris', 'paiement', 'total_paye', 'numero'],
  Ventes: ['date', 'creation', 'quantite', 'prix_unitaire', 'lieu', 'mode_paiement', 'note', 'ref', 'id_article', 'ref_commande', 'stock_pris', 'dispo_avant', 'lot'],
  Depenses: ['date', 'description', 'montant', 'mode_paiement', 'ref'],
  Mouvements: ['date', 'type', 'montant', 'de', 'vers', 'note', 'ref'],
  Messages: ['date_heure', 'nom', 'email', 'message', 'ref'],
  Projets: ['date_heure', 'type', 'creation', 'prenom', 'email', 'projet', 'usage', 'modification', 'description', 'dimensions', 'bois', 'budget', 'photos', 'statut', 'ref'],
  Fiches: ['ref', 'nom', 'titre', 'texte', 'essence', 'format'],
  Config: ['cle', 'valeur'],
  Statistiques: ['date_heure', 'semaine', 'evenement', 'page', 'article_id', 'article_nom']
};
const LIB = { marche: 'Retrait à un marché', domicile: 'Retrait chez moi', envoi: 'Envoi par la poste' };

/* ================= À LANCER UNE FOIS après avoir collé ce fichier ================= */
function preparerNouvelleVersion() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!PropertiesService.getScriptProperties().getProperty('MDP_HASH')) {
    if (!activerMotDePasse_()) throw new Error('Ajoute d’abord la propriété MOT_DE_PASSE (Paramètres du projet > Propriétés du script).');
  } else activerMotDePasse_();
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty('SAUVEGARDE_V2')) {                       // une copie de la feuille avant toute modification
    DriveApp.getFileById(ss.getId()).makeCopy('Sauvegarde Site Willbwa ' + Utilities.formatDate(new Date(), FUSEAU, 'yyyy-MM-dd HH-mm'));
    props.setProperty('SAUVEGARDE_V2', 'oui');
  }
  Object.keys(ONGLETS).forEach(nom => assurerOnglet_(nom));
  ['Reservations', 'Projets'].forEach(nom => {                     // les anciennes listes déroulantes de statut sont retirées
    const f = ss.getSheetByName(nom), col = entetes_(f).indexOf('statut') + 1;
    try { f.getRange(2, col, Math.max(1, f.getMaxRows() - 1), 1).clearDataValidations(); } catch (e) { console.error(e.message); }
  });
  ['Reservations', 'Ventes', 'Depenses', 'Mouvements', 'Marches', 'Messages', 'Projets'].forEach(assurerRefs_);
  corrigerVente2Decembre_();
  installerDeclencheur();
  cacheVider_();
  ss.toast('Terminé. Tu peux maintenant publier la nouvelle version.', 'Willbwa', 20);
  Logger.log('Terminé.');
}

// La vente du 2 décembre avait été notée « 1 vase en cerisier à 60 € » : on la remplace par le détail de la commande.
function corrigerVente2Decembre_() {
  const fausse = lignes_('Ventes').filter(v => !v.o.ref_commande && dateIso_(v.o.date) === '2026-12-02' &&
    String(v.o.creation).trim() === 'Vase en cerisier' && Number(v.o.quantite) === 1 && Number(v.o.prix_unitaire) === 60);
  const commande = lignes_('Reservations').filter(r => dateIso_(r.o.date_heure) === '2026-12-02' && String(r.o.ids_qte) === '20:1;25:2' && Number(r.o.total) === 60);
  if (fausse.length !== 1 || commande.length !== 1) return;
  const c = commande[0], mode = fausse[0].o.mode_paiement || 'liquide';
  detail_(c.o).forEach(l => ajouter_('Ventes', { date: fausse[0].o.date, creation: l.nom, quantite: l.q, prix_unitaire: l.prix,
    lieu: 'Commande du site', mode_paiement: mode, ref: ref_(), id_article: l.id, ref_commande: c.o.ref, stock_pris: 0 }));
  ecrire_('Reservations', c.n, { statut: 'terminée', paiement: mode, total_paye: 60 });
  supprimerLigne_('Ventes', fausse[0].n);
}

/* ================= Outils ================= */
function feuille_(nom) { return SpreadsheetApp.getActiveSpreadsheet().getSheetByName(nom); }
function entetes_(f) { return f.getRange(1, 1, 1, Math.max(1, f.getLastColumn())).getValues()[0].map(String); }
function assurerOnglet_(nom) {
  MEMO_ = MEMO_ && {};
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const f = ss.getSheetByName(nom) || ss.insertSheet(nom);
  if (f.getLastRow() === 0) { f.getRange(1, 1, 1, ONGLETS[nom].length).setValues([ONGLETS[nom]]).setFontWeight('bold'); f.setFrozenRows(1); return f; }
  const h = entetes_(f);
  ONGLETS[nom].filter(k => h.indexOf(k) < 0).forEach(k => {
    const col = h.length + 1;
    if (col > f.getMaxColumns()) f.insertColumnAfter(f.getMaxColumns());
    f.getRange(1, col).setValue(k).setFontWeight('bold'); h.push(k);
  });
  return f;
}
// Lignes non vides, avec leur numéro dans la feuille
let MEMO_ = null;   // pendant la préparation de l'espace privé, chaque onglet n'est lu qu'une fois ; toute écriture vide cette mémoire
function lignes_(nom) {
  if (MEMO_ && MEMO_[nom]) return MEMO_[nom].slice();
  const f = feuille_(nom);
  if (!f || f.getLastRow() < 2) return [];
  const v = f.getDataRange().getValues(), h = v.shift();
  const res = v.map((r, i) => ({ n: i + 2, r: r })).filter(x => x.r.some(c => c !== '')).map(x => {
    const o = {}; h.forEach((k, j) => { o[k] = x.r[j]; }); return { n: x.n, o: o };
  });
  if (MEMO_) MEMO_[nom] = res;
  return res.slice();
}
function lire_(nom) { return lignes_(nom).map(x => x.o); }
function ajouter_(nom, obj) {
  MEMO_ = MEMO_ && {};
  const f = feuille_(nom) && entetes_(feuille_(nom)).some(Boolean) ? feuille_(nom) : assurerOnglet_(nom);
  f.appendRow(entetes_(f).map(k => obj[k] === undefined ? '' : obj[k]));
}
function ecrire_(nom, ligne, champs) {
  MEMO_ = MEMO_ && {};
  const f = feuille_(nom), h = entetes_(f);
  Object.keys(champs).forEach(k => {
    const i = h.indexOf(k);
    if (i < 0) throw new Error('Colonne « ' + k + ' » absente de l’onglet ' + nom + '.');
    f.getRange(ligne, i + 1).setValue(champs[k]);
  });
}
function supprimerLigne_(nom, ligne) { MEMO_ = MEMO_ && {}; feuille_(nom).deleteRow(ligne); }
function ref_() { return 'r' + Utilities.getUuid().replace(/-/g, '').slice(0, 12); }
function assurerRefs_(nom) { lignes_(nom).forEach(x => { if (!x.o.ref) ecrire_(nom, x.n, { ref: ref_() }); }); }
function trouver_(nom, ref) {
  const x = lignes_(nom).filter(l => ref && String(l.o.ref) === String(ref))[0];
  if (!x) throw new Error('Élément introuvable : actualise la page.');
  return x;
}
function net_(t, max) {
  t = String(t == null ? '' : t).trim().slice(0, max || 100);
  return t.replace(/^[=+\-@]+/, '').trim(); // empêche les formules dans le Sheet
}
function texte_(t) { return t ? "'" + t : ''; }   // force le Sheet à garder du texte
function config_() { const c = {}; lire_('Config').forEach(r => { c[r.cle] = r.valeur; }); return c; }
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
const MOIS_FR = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
// Lit une vraie date, ou un texte comme « 11/12/2026 » ou « Vendredi 11 décembre 2026 ». Renvoie '' si illisible.
function dateIso_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, FUSEAU, 'yyyy-MM-dd');
  const t = String(v || '').toLowerCase().trim();
  if (!t) return '';
  let m = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return m[0];
  m = t.match(/(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})/);
  if (m) return m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2);
  m = t.match(/(\d{1,2})\s*(?:er)?\s+([a-zéûè]+)\s+(\d{4})/);
  const i = m ? MOIS_FR.indexOf(m[2]) : -1;
  return i >= 0 ? m[3] + '-' + ('0' + (i + 1)).slice(-2) + '-' + ('0' + m[1]).slice(-2) : '';
}
function dateTxt_(d) { return dateIso_(d); }


/* ================= Lecture publique : uniquement catalogue, marchés, infos de contact ================= */
const oui_ = v => String(v).trim().toLowerCase() === 'oui';
const bas_ = v => String(v == null ? '' : v).trim().toLowerCase();
function etatCommande_(s) { s = bas_(s); return s.indexOf('annul') === 0 ? 'annulée' : s.indexOf('termin') === 0 || s.indexOf('remise') === 0 ? 'terminée' : 'en attente'; }

/* ---------- Pièces à choisir sur photo : « 18-B » = pièce B de la création n° 18 ---------- */
// Colonne « pieces » : [{ l: lettre, p: lien photo, s: '' (disponible), 'pris' ou 'retiree' }]
// Une lettre n’est jamais réutilisée : les pièces retirées restent dans la liste.
function pieces_(a) { try { const l = JSON.parse(a.pieces || '[]'); return Array.isArray(l) ? l : []; } catch (e) { return []; } }
const aPieces_ = a => pieces_(a).some(x => x.s !== 'retiree');
const libres_ = a => pieces_(a).filter(x => !x.s);
const base_ = id => String(id).split('-')[0];
const lettreId_ = id => String(id).split('-')[1] || '';
const lettre_ = i => (i < 26 ? '' : String.fromCharCode(64 + Math.floor(i / 26))) + String.fromCharCode(65 + i % 26);
const nomPiece_ = (nom, l) => nom + (l ? ' – pièce ' + l : '');
function photoPiece_(id) {   // petite photo de la pièce, pour le PDF
  try {
    const a = lire_('Catalogue').filter(x => String(x.id) === base_(id))[0], p = a && pieces_(a).filter(x => x.l === lettreId_(id))[0];
    const m = p && String(p.p).match(/[-\w]{25,}/), b = m && DriveApp.getFileById(m[0]).getThumbnail();
    return b ? '<br><img width="110" src="data:' + (b.getContentType() || 'image/png') + ';base64,' + Utilities.base64Encode(b.getBytes()) + '">' : '';
  } catch (e) { console.error(e.message); return ''; }
}

// Stock d'un article : null = illimité (sur commande, ou colonne quantite vide)
function reste_(p) {
  if (aPieces_(p) && bas_(p.disponibilite) === 'en stock') return libres_(p).length;
  if (bas_(p.disponibilite) !== 'en stock' || p.quantite === '' || p.quantite == null) return null;
  const q = Number(p.quantite);
  return isNaN(q) ? 0 : Math.max(0, q);
}
// Pièces réservées par des clients et pas encore remises
function reservesActives_() {
  const out = {};
  lire_('Reservations').forEach(r => {
    if (!r.ids_qte || etatCommande_(r.statut) !== 'en attente') return;
    paires_(r.ids_qte).forEach(p => { out[base_(p.id)] = (out[base_(p.id)] || 0) + p.q; });
  });
  return out;
}
// Photos montrées sur le site : pour une création passée en ancienne, la photo de la ou des pièces vendues (pas la photo de groupe)
function photoPublique_(r, dispo) {
  const groupe = String(r.photo || '').trim(), ps = pieces_(r).filter(x => x.s !== 'retiree' && String(x.p || '').trim());
  if (dispo === 'ancien' && ps.length) {
    const vendues = ps.filter(x => x.s === 'pris');
    return (vendues.length ? vendues : ps).map(x => x.p).join('\n');
  }
  return groupe || ps.map(x => x.p).join('\n');
}
function donneesPubliques_() {
  const cfg = config_();
  const reserves = reservesActives_();
  const catalogue = lire_('Catalogue').filter(r => oui_(r.visible)).reverse().sort((a, b) => {
    const oa = Number(a.ordre), ob = Number(b.ordre), ra = oa >= 1 && oa <= 5 ? oa : 6, rb = ob >= 1 && ob <= 5 ? ob : 6;
    return ra - rb;
  }).map(r => {
    const reste = reste_(r), res = reserves[String(r.id)] || 0;
    const dispo0 = String(r.disponibilite).trim().toLowerCase();
    let dispo = dispo0, etat = dispo0 === 'ancien' ? 'ancien' : dispo0 === 'épuisé' ? 'epuise' : dispo0 === 'sur commande' ? 'commande' : 'disponible';
    if (dispo0 === 'en stock' && reste === 0) {
      if (res > 0) etat = 'reserve';                   // réservée par un client, pas encore remise : reste dans « Créations », marquée « Réservé »
      else { dispo = 'ancien'; etat = 'vendu'; }       // vendue : passe dans « Anciennes créations »
    }
    return { id: String(r.id), nom: r.nom, categorie: r.categorie, description: r.description,
      prix: dispo === 'ancien' ? 0 : Number(r.prix) || 0,   // pas de prix pour les anciennes créations
      photo: photoPublique_(r, dispo),
      choix: aPieces_(r) && dispo !== 'ancien', pieces: dispo === 'en stock' ? libres_(r).map(x => ({ l: x.l, photo: x.p })) : [],
      reste: reste, disponibilite: dispo, etat: etat,
      essence: String(r.essence || ''), dimensions: String(r.dimensions || ''), finition: String(r.finition || ''),
      ordre: Number(r.ordre) || 0 };
  });
  const marches = lire_('Marches').filter(r => oui_(r.public)).map(r => ({
    date: dateIso_(r.date), date_fin: dateIso_(r.date_fin), lieu: r.lieu, horaires: r.horaires, remarque: r.remarque,
    photos: String(r.photos || '').split(/[\s,;]+/).filter(Boolean).slice(0, 12)
  })).filter(m => m.date).sort((a, b) => a.date < b.date ? -1 : 1);   // une date illisible = marché non affiché
  return { catalogue: catalogue, marches: marches, frais_envoi: cfg.frais_envoi,
    contact: { email: cfg.contact_public, telephone: cfg.telephone, commune: cfg.commune },
    conservation: { reservations: Number(cfg.conservation_reservations_mois) || 12, messages: Number(cfg.conservation_messages_mois) || 6, projets: Number(cfg.conservation_projets_mois) || 12 } };
}

/* ---------- Vitesse : le résultat est gardé en mémoire (cache) ---------- */
const CACHE_PARTS = 40000;   // taille d'un morceau (le cache limite chaque valeur à 100 Ko)
function cachePut_(txt) {
  const n = Math.ceil(txt.length / CACHE_PARTS), o = { dn: String(n) };
  for (let i = 0; i < n; i++) o['d' + i] = txt.slice(i * CACHE_PARTS, (i + 1) * CACHE_PARTS);
  CacheService.getScriptCache().putAll(o, 600);   // 10 minutes
}
function cacheGet_() {
  const c = CacheService.getScriptCache(), n = Number(c.get('dn'));
  if (!n) return null;
  const cles = []; for (let i = 0; i < n; i++) cles.push('d' + i);
  const p = c.getAll(cles); let t = '';
  for (let i = 0; i < n; i++) { if (p['d' + i] == null) return null; t += p['d' + i]; }
  return t;
}
function cacheVider_() {
  const c = CacheService.getScriptCache(), n = Number(c.get('dn')) || 0, cles = ['dn'];
  for (let i = 0; i < n; i++) cles.push('d' + i);
  c.removeAll(cles);
}
function doGet() {
  let txt = null;
  try { txt = cacheGet_(); } catch (e) {}
  if (!txt) {
    txt = JSON.stringify(donneesPubliques_());
    try { cachePut_(txt); } catch (e) {}
  }
  return ContentService.createTextOutput(txt).setMimeType(ContentService.MimeType.JSON);
}
// Modification à la main dans le Sheet : le site se met à jour tout de suite.
function onEdit() { try { cacheVider_(); } catch (e) {} }
function rechaufferCache() { cacheVider_(); doGet(); }      // lancé toutes les 5 minutes : le serveur reste rapide
function installerDeclencheur() {
  ScriptApp.getProjectTriggers().forEach(t => { if (['rechaufferCache', 'nettoyerDonnees', 'journalMensuel'].indexOf(t.getHandlerFunction()) >= 0) ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('rechaufferCache').timeBased().everyMinutes(5).create();
  ScriptApp.newTrigger('nettoyerDonnees').timeBased().everyDays(1).atHour(3).create();
  ScriptApp.newTrigger('journalMensuel').timeBased().everyDays(1).atHour(20).create();   // n'envoie quelque chose que le dernier jour du mois
}

/* ================= Journal de caisse envoyé chaque mois, en PDF ================= */
// Tous les soirs à 20 h : si c'est le dernier jour du mois, le journal du mois part par e-mail.
// Adresses : celle du propriétaire du script + celles de la propriété de script JOURNAL_EMAILS (séparées par des virgules).
function journalMensuel() {
  const demain = new Date(Date.now() + 24 * 3600 * 1000);
  if (Utilities.formatDate(demain, FUSEAU, 'd') !== '1') return;
  envoyerJournal_(Utilities.formatDate(new Date(), FUSEAU, 'yyyy-MM'));
}
function testerJournalMensuel() { envoyerJournal_(Utilities.formatDate(new Date(), FUSEAU, 'yyyy-MM')); }   // pour essayer tout de suite
function envoyerJournal_(mois) {
  const D = adminDonnees_(), e2 = x => Number(x).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+,)/g, ' ') + ' €';
  const esc = x => String(x == null ? '' : x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const fr = d => d.slice(8, 10) + '/' + d.slice(5, 7) + '/' + d.slice(0, 4);
  const l = [];
  D.entrees.slice().reverse().forEach(v => l.push({ date: v.date, txt: v.note || 'Argent ajouté', plus: v.montant, moins: 0, eff: v.vers ? v.montant : 0 }));
  D.ventes.slice().reverse().forEach(v => l.push({ date: v.date, txt: 'Vente : ' + v.quantite + ' × ' + v.creation + (v.lieu ? ' (' + v.lieu + ')' : ''), plus: v.quantite * v.prix, moins: 0, eff: v.mode ? v.quantite * v.prix : 0 }));
  D.depenses.slice().reverse().forEach(v => l.push({ date: v.date, txt: 'Dépense : ' + v.description, plus: 0, moins: v.montant, eff: v.mode ? -v.montant : 0 }));
  D.transferts.slice().reverse().forEach(v => l.push({ date: v.date, txt: '', plus: 0, moins: 0, eff: 0, neutre: true }));
  l.forEach((x, i) => { x.i = i; });
  l.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : a.i - b.i);
  let solde = 0, avant = 0, ventes = 0, depenses = 0; const lignes = [];
  l.forEach(x => {
    solde += x.eff;
    if (x.date.slice(0, 7) < mois) { avant = solde; return; }
    if (x.date.slice(0, 7) > mois || x.neutre) return;
    ventes += x.txt.indexOf('Vente') === 0 ? x.plus : 0; depenses += x.moins;
    lignes.push('<tr><td>' + fr(x.date) + '</td><td>' + esc(x.txt) + '</td><td class="d">' + (x.plus ? e2(x.plus) : '') + '</td><td class="d">' + (x.moins ? e2(x.moins) : '') + '</td><td class="d"><b>' + e2(solde) + '</b></td></tr>');
  });
  const noms = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
  const titre = noms[Number(mois.slice(5, 7)) - 1] + ' ' + mois.slice(0, 4);
  const a = D.argent;
  const html = '<html><head><meta charset="utf-8"><style>body{font-family:Arial,sans-serif;font-size:11pt;color:#222}table{border-collapse:collapse;width:100%}td,th{border-bottom:1px solid #ccc;padding:4px 6px;text-align:left}.d{text-align:right}</style></head><body>' +
    '<h2>Journal de caisse – ' + titre + '</h2><p>Ventes du mois : <b>' + e2(ventes) + '</b> · Dépenses du mois : <b>' + e2(depenses) + '</b> · Différence : <b>' + e2(ventes - depenses) + '</b></p>' +
    '<table><tr><th>Date</th><th>Description</th><th class="d">Entrée</th><th class="d">Sortie</th><th class="d">Solde</th></tr><tr><td></td><td><i>Solde au début du mois</i></td><td></td><td></td><td class="d"><b>' + e2(avant) + '</b></td></tr>' +
    (lignes.join('') || '<tr><td colspan="5">Aucune ligne ce mois-ci.</td></tr>') + '</table>' +
    '<p><b>Solde actuel : ' + e2(a.liquide + a.banque) + '</b> (liquide ' + e2(a.liquide) + ' · banque ' + e2(a.banque) + ')</p></body></html>';
  const pdf = Utilities.newBlob(html, 'text/html', 'journal.html').getAs('application/pdf').setName('Journal de caisse ' + titre + '.pdf');
  const dest = [Session.getEffectiveUser().getEmail()].concat(String(PropertiesService.getScriptProperties().getProperty('JOURNAL_EMAILS') || '').split(/[,;\s]+/)).filter(x => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x));
  MailApp.sendEmail({ to: dest.filter((x, i) => dest.indexOf(x) === i).join(','), subject: 'Willbwa – journal de caisse de ' + titre, body: 'Bonjour William,\n\nVoici le journal de caisse de ' + titre + ' en PDF (pièce jointe).\n\nBonne soirée !', attachments: [pdf], name: 'Willbwa' });
}

/* ================= Réception des envois du site ================= */
function doPost(e) {
  try {
    const d = JSON.parse(e.postData.contents);
    if (d.piege) return json_({ ok: true });                       // robot : on fait semblant
    if (String(d.type).indexOf('admin_') === 0) return json_(admin_(d));
    if (d.type === 'statistique') return json_(statistique_(d));
    if (['contact', 'projet', 'reservation'].indexOf(d.type) < 0) throw new Error('Demande inconnue.');
    const email = net_(d.email, 120).toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error('Adresse e-mail invalide.');
    const verrou = LockService.getScriptLock(); verrou.waitLock(20000);
    try {
      const cache = CacheService.getScriptCache(), cle = 'rl_' + email;
      if (cache.get(cle)) throw new Error('Une demande vient d’être envoyée. Réessayez dans quelques minutes.');
      const rep = d.type === 'contact' ? contact_(d, email) : d.type === 'projet' ? projet_(d, email) : reservation_(d, email);
      cache.put(cle, '1', 120);
      return json_(rep);
    } finally { verrou.releaseLock(); }
  } catch (err) {
    return json_({ ok: false, erreur: err.message });
  }
}
// Un problème d'e-mail ne doit pas faire croire au client que sa demande est perdue
function envoyerMail_(options) {
  try { MailApp.sendEmail(options); return true; }
  catch (err) { console.error('E-mail non envoyé : ' + err.message); return false; }
}

// Statistiques anonymes : aucun nom, e-mail, adresse, cookie ou identifiant visiteur n'est enregistré.
function statistique_(d) {
  const evenements = ['visite', 'article_consulte', 'ajout_selection', 'reservation_recue', 'article_reserve'];
  const pages = ['home', 'creations', 'categorie', 'anciennes', 'projet', 'marches', 'contact', 'infos'];
  const evenement = String(d.evenement || '');
  if (evenements.indexOf(evenement) < 0) return { ok: true };
  const id = ['article_consulte', 'ajout_selection', 'article_reserve'].indexOf(evenement) >= 0 ? net_(d.article_id, 60) : '';
  const date = new Date();
  ajouter_('Statistiques', { date_heure: date, semaine: Utilities.formatDate(date, FUSEAU, "YYYY-'S'ww"), evenement: evenement,
    page: pages.indexOf(d.page) >= 0 ? d.page : 'autre', article_id: id, article_nom: id ? net_(d.article_nom, 120) : '' });
  return { ok: true };
}

function contact_(d, email) {
  const nom = net_(d.nom, 80), msg = net_(d.message, 1500);
  if (!nom || !msg) throw new Error('Nom et message obligatoires.');
  ajouter_('Messages', { date_heure: new Date(), nom: nom, email: email, message: msg, ref: ref_() });
  const ok = envoyerMail_({ to: config_().email_reception, replyTo: email, subject: 'Willbwa : message de ' + nom, body: msg + '\n\n' + email });
  return { ok: true, emailsOk: ok };
}

/* ================= Commandes ================= */
function paires_(t) {   // « 20:1;25:2 »
  return String(t || '').split(';').map(p => { const a = p.split(':'); return { id: a[0], q: Number(a[1]) || 0 }; }).filter(p => p.id && p.q > 0);
}
// Détail d'une commande enregistrée : quantité, nom, prix à la pièce et précision
function detail_(r) {
  const ids = paires_(r.ids_qte);
  return String(r.articles || '').split('\n').map(t => t.match(/^\s*(\d+)\s×\s(.+?)\s\((\d+(?:[.,]\d+)?)\s€\)(?:\s—\sprécision\s:\s(.*))?/)).filter(Boolean)
    .map((m, i) => ({ id: ids[i] ? ids[i].id : '', q: Number(m[1]), nom: m[2], prix: Math.round(Number(m[3].replace(',', '.')) / Number(m[1]) * 100) / 100, com: m[4] || '' }));
}
// Retire des pièces du stock. Renvoie ce qui a réellement été retiré (pour pouvoir le remettre).
function marquerPiece_(a, lettre, avant, apres) {
  const l = pieces_(a.o), p = l.filter(x => x.l === lettre && x.s === avant)[0];
  if (!p) return 0;
  p.s = apres;
  ecrire_('Catalogue', a.n, { pieces: JSON.stringify(l), quantite: l.filter(x => !x.s).length });
  return 1;
}
function prendreStock_(id, q) {
  const a = lignes_('Catalogue').filter(x => String(x.o.id) === base_(id))[0];
  if (!a || bas_(a.o.disponibilite) !== 'en stock') return 0;
  if (lettreId_(id)) return marquerPiece_(a, lettreId_(id), '', 'pris');
  if (aPieces_(a.o) || a.o.quantite === '' || isNaN(Number(a.o.quantite))) return 0;
  const pris = Math.min(q, Math.max(0, Number(a.o.quantite)));
  if (pris) ecrire_('Catalogue', a.n, { quantite: Number(a.o.quantite) - pris });
  return pris;
}
function rendreStock_(id, q, dispoAvant) {
  const a = lignes_('Catalogue').filter(x => String(x.o.id) === base_(id))[0];
  if (!a) return;
  if (lettreId_(id)) { if (q) marquerPiece_(a, lettreId_(id), 'pris', ''); q = 0; }
  const champs = {};
  if (q && !aPieces_(a.o) && a.o.quantite !== '' && !isNaN(Number(a.o.quantite))) champs.quantite = Number(a.o.quantite) + q;
  if (dispoAvant) champs.disponibilite = dispoAvant;
  if (Object.keys(champs).length) ecrire_('Catalogue', a.n, champs);
}

/* ---------- Numéros de commande : 0001, 0002… jamais réutilisés, même après une suppression ---------- */
const numTxt_ = n => Number(n) > 0 ? ('000' + Number(n)).slice(-Math.max(4, String(Number(n)).length)) : '';
function numeroSuivant_() {
  const p = PropertiesService.getScriptProperties();
  const n = lire_('Reservations').reduce((m, r) => Math.max(m, Number(r.numero) || 0), Number(p.getProperty('DERNIER_NUMERO')) || 0) + 1;
  p.setProperty('DERNIER_NUMERO', String(n));
  return n;
}
// Les commandes reçues avant la numérotation reçoivent leur numéro, de la plus ancienne à la plus récente
function assurerNumeros_() {
  assurerOnglet_('Reservations');
  lignes_('Reservations').filter(x => !Number(x.o.numero)).forEach(x => ecrire_('Reservations', x.n, { numero: numeroSuivant_() }));
}

function reservation_(d, email) {
  const cfg = config_();
  const client = net_(d.client, 80), tel = net_(d.telephone, 30), note = net_(d.note, 500);
  const remise = ['marche', 'domicile', 'envoi'].indexOf(d.remise) >= 0 ? d.remise : '';
  if (!client || !remise) throw new Error('Prénom et mode de remise obligatoires.');
  const cat = {}; lire_('Catalogue').filter(r => oui_(r.visible)).forEach(r => { cat[String(r.id)] = r; });
  const demandes = {};
  (d.articles || []).slice(0, 40).forEach(a => {
    const id = String(a.id), q = Number(a.quantite), p = cat[base_(id)];
    if (!/^[^-:;]+(-[A-Z]{1,2})?$/.test(id) || !p || ['ancien', 'épuisé'].indexOf(bas_(p.disponibilite)) >= 0 || !Number.isInteger(q) || q < 1 || q > 99) throw new Error('Article invalide dans la sélection.');
    if (!demandes[id]) demandes[id] = { q: 0, com: net_(a.commentaire, 200).replace(/\s+/g, ' ') };
    demandes[id].q += q;
  });
  const lignes = Object.keys(demandes).map(id => {
    const p = cat[base_(id)], q = demandes[id].q, reste = reste_(p), lettre = lettreId_(id);
    if (aPieces_(p)) {
      if (!lettre) throw new Error('Choisissez votre pièce sur la photo pour « ' + p.nom + ' » (actualisez la page).');
      if (q > 1 || bas_(p.disponibilite) !== 'en stock' || !libres_(p).some(x => x.l === lettre)) throw new Error('« ' + nomPiece_(p.nom, lettre) + ' » n’est plus disponible.');
    } else if (lettre) throw new Error('Actualisez la page puis refaites votre sélection.');
    else if (reste !== null && q > reste) throw new Error(reste === 0 ? '« ' + p.nom + ' » n’est plus disponible.' : 'Il ne reste que ' + reste + ' × « ' + p.nom + ' ».');
    return { id: id, nom: nomPiece_(p.nom, lettre), q: q, prix: Number(p.prix) || 0, com: demandes[id].com };   // le prix vient du Sheet, jamais du navigateur
  });
  if (!lignes.length) throw new Error('Votre sélection est vide.');
  const marche = remise === 'marche' ? net_(d.marche, 120) : '', adresse = remise === 'envoi' ? net_(d.adresse, 250) : '';
  if (remise === 'marche' && !marche) throw new Error('Choisissez un marché.');
  if (remise === 'envoi' && !adresse) throw new Error('Indiquez votre adresse pour l’envoi.');
  const total = lignes.reduce((s, l) => s + l.q * l.prix, 0);
  const txt = lignes.map(l => l.q + ' × ' + l.nom + ' (' + (l.q * l.prix).toFixed(2) + ' €)' + (l.com ? ' — précision : ' + l.com : '')).join('\n');
  const ref = ref_();
  assurerNumeros_();
  const numero = numeroSuivant_(), num = numTxt_(numero);
  ajouter_('Reservations', { date_heure: new Date(), client: client, email: email, telephone: texte_(tel), remise: LIB[remise], marche: marche, adresse: adresse,
    articles: txt, total: total, statut: 'en attente', note: note, ids_qte: lignes.map(l => l.id + ':' + l.q + ';').join(''), ref: ref, stock_pris: '-', numero: numero });
  const pris = lignes.map(l => ({ id: l.id, q: prendreStock_(l.id, l.q) })).filter(p => p.q);   // les pièces sont mises de côté
  if (pris.length) ecrire_('Reservations', trouver_('Reservations', ref).n, { stock_pris: pris.map(p => p.id + ':' + p.q + ';').join('') });
  try {
    statistique_({ evenement: 'reservation_recue', page: 'reservation' });
    lignes.forEach(l => statistique_({ evenement: 'article_reserve', page: 'reservation', article_id: l.id, article_nom: l.nom }));
  } catch (err) { console.error('Statistiques non enregistrées : ' + err.message); }
  cacheVider_();
  const resume = txt + '\nTotal articles : ' + total.toFixed(2) + ' €';
  let pdf = null;
  try { pdf = reservationPdf_({ numero: numero, client: client, email: email, tel: tel, remise: LIB[remise], marche: marche, adresse: adresse, lignes: lignes, note: note }); } catch (err) { console.error(err); }
  const mail = { to: cfg.email_reception, replyTo: email, subject: 'Willbwa : commande n° ' + num + ' de ' + client,
    body: 'Commande n° ' + num + '\n\n' + resume + '\n\n' + LIB[remise] + (marche ? ' : ' + marche : '') + (adresse ? '\nAdresse : ' + adresse : '') + '\nE-mail : ' + email +
      (tel ? '\nTéléphone : ' + tel : '') + (note ? '\nMessage : ' + note : '') + '\n\nLe PDF joint est à imprimer.\nTon espace privé : ' + ADMIN_URL };
  if (pdf) mail.attachments = [pdf];
  const ok1 = envoyerMail_(mail);
  const ok2 = envoyerMail_({ to: email, replyTo: cfg.contact_public || cfg.email_reception, name: 'Willbwa', subject: 'Willbwa : votre demande n° ' + num,
    body: 'Bonjour ' + client + ',\n\nMerci ! Voici votre demande n° ' + num + ' :\n' + resume + '\n\nCe n’est pas encore une commande : je vous réponds rapidement pour la confirmer.\n\nWillbwa · ' + SITE_URL,
    htmlBody: mailClientHtml_(cfg, client, lignes, remise, marche, adresse, note, num) });
  return { ok: true, emailsOk: ok1 && ok2, numero: num };
}

/* ---------- Joli e-mail de confirmation pour le client ---------- */
function escH_(t) { return String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
function mailClientHtml_(cfg, client, lignes, remise, marche, adresse, note, num) {
  const e = escH_, eur = x => x.toFixed(2).replace('.', ',') + ' €';
  const F = 'font-family:Arial,Helvetica,sans-serif;';
  const total = lignes.reduce((s, l) => s + l.q * l.prix, 0);
  const lig = lignes.map(l => '<tr><td style="' + F + 'padding:10px 0;border-bottom:1px solid #e8dac2;font-size:15px;color:#3a2616">' + l.q + ' × <b>' + e(l.nom) + '</b>' +
    (l.com ? '<br><span style="font-size:13px;color:#6f5a45">Précision : ' + e(l.com) + '</span>' : '') + '</td>' +
    '<td align="right" style="' + F + 'padding:10px 0;border-bottom:1px solid #e8dac2;font-size:15px;color:#3a2616;white-space:nowrap">' + eur(l.q * l.prix) + '</td></tr>').join('');
  const suite = remise === 'marche' ? 'Je vous retrouve au marché <b>' + e(marche) + '</b>. Vous payez sur place : pensez à prendre du liquide.'
    : remise === 'domicile' ? 'Vous venez chercher votre commande chez moi : on convient ensemble d’un moment, et vous payez sur place.'
    : 'Votre commande sera envoyée par la poste. Je vous donne les frais d’envoi et mon numéro de compte pour le virement dans mon prochain message' + (adresse ? ' (adresse d’envoi : ' + e(adresse) + ')' : '') + '.';
  const ligneContact = (nom, val) => val ? '<tr><td style="' + F + 'padding:3px 14px 3px 0;font-size:14px;color:#6f5a45">' + nom + '</td><td style="' + F + 'padding:3px 0;font-size:14px;color:#3a2616">' + val + '</td></tr>' : '';
  const bouton = (url, txt, fond, texte) => '<a href="' + url + '" style="' + F + 'display:inline-block;padding:12px 22px;margin:4px 6px 4px 0;border-radius:6px;background:' + fond + ';color:' + texte + ';font-size:15px;font-weight:bold;text-decoration:none">' + txt + '</a>';
  const tel = String(cfg.telephone || '').trim();
  return '<div style="background:#f5e9d6;padding:24px 10px"><table role="presentation" align="center" width="100%" style="max-width:600px;margin:auto;border-collapse:collapse;background:#fbf5ea;border-radius:8px;overflow:hidden">' +
    '<tr><td align="center" style="background:#f5e9d6;padding:22px 20px 18px;border-bottom:4px solid #6b3d1c">' +
    '<img src="' + SITE_URL + 'logo-large.png?v=20261204" width="300" alt="Willbwa, créations artisanales en bois" style="display:block;width:300px;max-width:100%;height:auto"></td></tr>' +
    '<tr><td style="padding:26px 24px 8px"><div style="' + F + 'font-size:20px;font-weight:bold;color:#3a2616">Merci ' + e(client) + ' !</div>' +
    '<p style="' + F + 'font-size:15px;line-height:1.5;color:#3a2616;margin:10px 0 0">J’ai bien reçu votre demande de réservation' + (num ? ' <b>n° ' + num + '</b>' : '') + '. La voici :</p></td></tr>' +
    '<tr><td style="padding:6px 24px"><table role="presentation" width="100%" style="border-collapse:collapse">' + lig +
    '<tr><td style="' + F + 'padding:12px 0;font-size:16px;font-weight:bold;color:#3a2616">Total</td><td align="right" style="' + F + 'padding:12px 0;font-size:16px;font-weight:bold;color:#6b3d1c">' + eur(total) + '</td></tr></table></td></tr>' +
    '<tr><td style="padding:6px 24px"><p style="' + F + 'font-size:15px;line-height:1.5;color:#3a2616;margin:6px 0">' + suite + '</p>' +
    (note ? '<p style="' + F + 'font-size:14px;line-height:1.5;color:#6f5a45;margin:6px 0">Votre message : ' + e(note) + '</p>' : '') + '</td></tr>' +
    '<tr><td style="padding:10px 24px"><div style="' + F + 'background:#f1e3cb;border-radius:6px;padding:12px 14px;font-size:14px;line-height:1.5;color:#6b3d1c">Ce n’est pas encore une commande : je vous réponds très vite pour la confirmer. Vous pouvez répondre directement à ce message.</div></td></tr>' +
    '<tr><td style="padding:14px 24px 4px"><div style="' + F + 'font-size:15px;font-weight:bold;color:#3a2616;margin-bottom:6px">Me contacter</div><table role="presentation" style="border-collapse:collapse">' +
    ligneContact('Téléphone', tel ? '<a href="tel:' + e(tel.replace(/[^\d+]/g, '')) + '" style="color:#6b3d1c">' + e(tel) + '</a>' : '') +
    ligneContact('E-mail', cfg.contact_public ? '<a href="mailto:' + e(cfg.contact_public) + '" style="color:#6b3d1c">' + e(cfg.contact_public) + '</a>' : '') +
    ligneContact('Localisation', cfg.commune ? e(cfg.commune) : '') + '</table></td></tr>' +
    '<tr><td style="padding:12px 24px 26px">' + bouton(SITE_URL, 'Voir le site', '#b9822f', '#1b1208') + bouton(INSTA_URL, 'Instagram @artisan_willbwa', '#6b3d1c', '#ffffff') + '</td></tr>' +
    '</table><p style="' + F + 'text-align:center;font-size:12px;color:#6f5a45;margin:14px 0 0">Vous recevez ce message parce que vous avez fait une demande de réservation sur ' + SITE_URL.replace('https://', '') + '</p></div>';
}

/* ================= PDF de la commande, à imprimer ================= */
function reservationPdf_(r) {
  const e = escH_, eur = x => x.toFixed(2).replace('.', ',') + ' €';
  const total = r.lignes.reduce((s, l) => s + l.q * l.prix, 0), qte = r.lignes.reduce((s, l) => s + l.q, 0);
  const bord = 'border:1px solid #bba888;';
  const th = (t, al, w) => '<th style="' + bord + 'padding:8px;background:#efe3cf;font-size:12px;text-align:' + (al || 'left') + ';width:' + (w || 'auto') + '">' + t + '</th>';
  const td = (t, al, st) => '<td style="' + bord + 'padding:10px 8px;font-size:14px;vertical-align:top;text-align:' + (al || 'left') + ';' + (st || '') + '">' + t + '</td>';
  const lig = r.lignes.map(l => '<tr>' + td('&#9744;', 'center', 'font-size:20px;') + td('<b>' + e(l.id) + '</b>', 'center') +
    td('<b>' + e(l.nom) + '</b>' + (l.com ? '<br><span style="font-size:13px">Précision : <b>' + e(l.com) + '</b></span>' : '') + (lettreId_(l.id) ? photoPiece_(l.id) : '')) +
    td('<b>' + l.q + '</b>', 'center') + td(eur(l.prix), 'right') + td(eur(l.q * l.prix), 'right') + '</tr>').join('');
  const info = (a, b) => b ? '<tr><td style="padding:3px 12px 3px 0;font-size:13px;color:#6F5A45;vertical-align:top;white-space:nowrap">' + a + '</td><td style="padding:3px 0;font-size:14px"><b>' + e(b) + '</b></td></tr>' : '';
  const titre = t => '<div style="font-size:12px;font-weight:bold;text-transform:uppercase;color:#6B3D1C;border-bottom:2px solid #6B3D1C;padding-bottom:4px;margin:22px 0 8px">' + t + '</div>';
  const case_ = t => '<span style="font-size:18px">&#9744;</span> ' + t + '&nbsp;&nbsp;&nbsp;&nbsp; ';
  const html = '<body style="font-family:Arial,sans-serif;color:#24180d;margin:24px">' +
    '<table style="width:100%;border-collapse:collapse"><tr><td><img src="' + LOGO_PDF + '" width="230" height="100" alt="Willbwa"></td>' +
    '<td style="text-align:right;font-size:13px">' + (r.numero ? '<div style="font-size:26px;font-weight:bold;color:#6B3D1C;margin-bottom:6px">Commande n° ' + numTxt_(r.numero) + '</div>' : '') + 'Commande reçue le<br><b>' + Utilities.formatDate(r.date || new Date(), FUSEAU, 'dd/MM/yyyy à HH:mm') + '</b></td></tr></table>' +
    titre('Client') + '<table style="border-collapse:collapse">' + info('Nom', r.client) + info('Téléphone', r.tel) + info('E-mail', r.email) + '</table>' +
    titre('Remise') + '<div style="font-size:18px;font-weight:bold">' + e(r.remise) + '</div><table style="border-collapse:collapse">' + info('Marché', r.marche) + info('Adresse d’envoi', r.adresse) + '</table>' +
    (r.note ? titre('Message du client') + '<div style="font-size:14px;' + bord + 'padding:10px">' + e(r.note) + '</div>' : '') +
    titre('Articles à préparer (' + qte + ')') +
    '<table style="width:100%;border-collapse:collapse"><tr>' + th('Prêt', 'center', '36px') + th('N°', 'center', '46px') + th('Article') + th('Qté', 'center', '36px') + th('Prix', 'right', '70px') + th('Total', 'right', '80px') + '</tr>' + lig + '</table>' +
    '<div style="text-align:right;font-size:20px;font-weight:bold;margin-top:12px">Total : ' + eur(total) + '</div>' +
    titre('Suivi') + '<div style="font-size:14px;line-height:2.4">' + case_('Client contacté') + case_('Remis ou envoyé') + '<br>Payé : ' + case_('Liquide') + case_('Virement') + '<br>Remarques :</div>' +
    '<div style="border-bottom:1px solid #bba888;height:28px"></div><div style="border-bottom:1px solid #bba888;height:28px"></div></body>';
  return Utilities.newBlob(html, 'text/html', 'commande.html').getAs('application/pdf')
    .setName(('Commande ' + (r.numero ? numTxt_(r.numero) + ' ' : '') + r.client + ' ' + Utilities.formatDate(r.date || new Date(), FUSEAU, 'yyyy-MM-dd')).replace(/[\\\/:*?"<>|]/g, '-') + '.pdf');
}

/* ---------- Cadre commun des jolis e-mails ---------- */
function mailCadre_(cfg, contenu) {
  const e = escH_, F = 'font-family:Arial,Helvetica,sans-serif;';
  const ligneContact = (nom, val) => val ? '<tr><td style="' + F + 'padding:3px 14px 3px 0;font-size:14px;color:#6f5a45">' + nom + '</td><td style="' + F + 'padding:3px 0;font-size:14px;color:#3a2616">' + val + '</td></tr>' : '';
  const bouton = (url, txt, fond, texte) => '<a href="' + url + '" style="' + F + 'display:inline-block;padding:12px 22px;margin:4px 6px 4px 0;border-radius:6px;background:' + fond + ';color:' + texte + ';font-size:15px;font-weight:bold;text-decoration:none">' + txt + '</a>';
  const tel = String(cfg.telephone || '').trim();
  return '<div style="background:#f5e9d6;padding:24px 10px"><table role="presentation" align="center" width="100%" style="max-width:600px;margin:auto;border-collapse:collapse;background:#fbf5ea;border-radius:8px;overflow:hidden">' +
    '<tr><td align="center" style="background:#f5e9d6;padding:22px 20px 18px;border-bottom:4px solid #6b3d1c">' +
    '<img src="' + SITE_URL + 'logo-large.png?v=20261204" width="300" alt="Willbwa, créations artisanales en bois" style="display:block;width:300px;max-width:100%;height:auto"></td></tr>' +
    contenu +
    '<tr><td style="padding:14px 24px 4px"><div style="' + F + 'font-size:15px;font-weight:bold;color:#3a2616;margin-bottom:6px">Me contacter</div><table role="presentation" style="border-collapse:collapse">' +
    ligneContact('Téléphone', tel ? '<a href="tel:' + e(tel.replace(/[^\d+]/g, '')) + '" style="color:#6b3d1c">' + e(tel) + '</a>' : '') +
    ligneContact('E-mail', cfg.contact_public ? '<a href="mailto:' + e(cfg.contact_public) + '" style="color:#6b3d1c">' + e(cfg.contact_public) + '</a>' : '') +
    ligneContact('Localisation', cfg.commune ? e(cfg.commune) : '') + '</table></td></tr>' +
    '<tr><td style="padding:12px 24px 26px">' + bouton(SITE_URL, 'Voir le site', '#b9822f', '#1b1208') + bouton(INSTA_URL, 'Instagram @artisan_willbwa', '#6b3d1c', '#ffffff') + '</td></tr>' +
    '</table><p style="' + F + 'text-align:center;font-size:12px;color:#6f5a45;margin:14px 0 0">Vous recevez ce message parce que vous avez fait une demande sur ' + SITE_URL.replace('https://', '') + '</p></div>';
}

/* ---------- Demandes de projet : création personnalisée à partir d'une pièce, ou projet imaginé ensemble ---------- */
function projet_(d, email) {
  const cfg = config_(), creation = d.mode === 'creation';
  const LONG = { prenom: 80, creation: 120, projet: 150, usage: 400, modification: 1500, description: 2000, dimensions: 150, bois: 150, budget: 80 };
  const t = n => net_(d[n], LONG[n]);
  const prenom = t('prenom');
  if (!prenom) throw new Error('Indiquez votre prénom.');
  if (creation && !t('modification')) throw new Error('Dites-moi ce que vous aimeriez modifier.');
  if (!creation && (!t('projet') || !t('description'))) throw new Error('Indiquez votre projet et décrivez votre idée.');
  // photos : 3 maximum, images seulement, enregistrées dans ton Drive (dossier « Willbwa projets », privé)
  const blobs = [];
  (Array.isArray(d.photos) ? d.photos : []).slice(0, 3).forEach((p, i) => {
    const m = String(p).match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+\/=]+)$/);
    if (!m) return;
    const o = Utilities.base64Decode(m[2]);
    if (o.length > 2500000) throw new Error('Une photo est trop lourde.');
    const ok = (o[0] === -1 && o[1] === -40) || (o[0] === -119 && o[1] === 80) || (o[0] === 82 && o[1] === 73);   // JPEG, PNG, WEBP
    if (!ok) return;
    blobs.push(Utilities.newBlob(o, m[1], 'projet-' + prenom.replace(/[^\w]+/g, '') + '-' + (i + 1) + '.' + (m[1] === 'image/png' ? 'png' : m[1] === 'image/webp' ? 'webp' : 'jpg')));
  });
  const liens = [];
  if (blobs.length) {
    const it = DriveApp.getFoldersByName('Willbwa projets'), dossier = it.hasNext() ? it.next() : DriveApp.createFolder('Willbwa projets');
    blobs.forEach(b => liens.push(dossier.createFile(b).getUrl()));
  }
  const infos = [['Type', creation ? 'Création personnalisée à partir d’une pièce' : 'Projet à imaginer ensemble'], ['Création de départ', creation ? t('creation') : ''],
    ['Projet', t('projet')], ['À quoi servirait-il', t('usage')], ['À modifier', t('modification')], ['Description', t('description')],
    ['Dimensions', t('dimensions')], ['Bois souhaité', t('bois')], ['Budget approximatif', t('budget')], ['Photos', blobs.length ? blobs.length + ' (jointes à ce mail)' : '']].filter(x => x[1]);
  ajouter_('Projets', { date_heure: new Date(), type: creation ? 'Personnalisé' : 'Projet à imaginer', creation: creation ? t('creation') : '', prenom: prenom, email: email,
    projet: t('projet'), usage: t('usage'), modification: t('modification'), description: t('description'), dimensions: t('dimensions'),
    bois: t('bois'), budget: t('budget'), photos: liens.join('\n'), statut: 'en attente', ref: ref_() });
  let pdf = null;
  try { pdf = projetPdf_(prenom, email, infos); } catch (err) { console.error(err); }
  const pj = blobs.slice(); if (pdf) pj.unshift(pdf);
  const mail = { to: cfg.email_reception, replyTo: email, subject: 'Willbwa : demande de projet de ' + prenom,
    body: infos.map(x => x[0] + ' : ' + x[1]).join('\n') + '\n\nE-mail : ' + email + '\n\nLe PDF joint est à imprimer.' };
  if (pj.length) mail.attachments = pj;
  const ok1 = envoyerMail_(mail);
  const F = 'font-family:Arial,Helvetica,sans-serif;', e = escH_;
  const lignes = infos.map(x => '<tr><td style="' + F + 'padding:6px 12px 6px 0;font-size:13px;color:#6f5a45;vertical-align:top;white-space:nowrap">' + e(x[0]) + '</td><td style="' + F + 'padding:6px 0;font-size:14px;color:#3a2616">' + e(x[1]).replace(/\n/g, '<br>') + '</td></tr>').join('');
  const contenu = '<tr><td style="padding:26px 24px 8px"><div style="' + F + 'font-size:20px;font-weight:bold;color:#3a2616">Merci ' + e(prenom) + ' !</div>' +
    '<p style="' + F + 'font-size:15px;line-height:1.5;color:#3a2616;margin:10px 0 0">J’ai bien reçu votre demande de projet. Voici ce que vous m’avez indiqué :</p></td></tr>' +
    '<tr><td style="padding:6px 24px"><table role="presentation" style="border-collapse:collapse">' + lignes + '</table></td></tr>' +
    '<tr><td style="padding:10px 24px"><div style="' + F + 'background:#f1e3cb;border-radius:6px;padding:12px 14px;font-size:14px;line-height:1.5;color:#6b3d1c">Ceci est une <b>demande de projet</b>, pas une commande. Je regarde si c’est réalisable (et dans quel budget), puis je vous réponds par e-mail. Il se peut aussi que ce ne soit pas possible : vous ne vous engagez à rien avant que nous soyons d’accord. Vous pouvez répondre directement à ce message.</div></td></tr>';
  const ok2 = envoyerMail_({ to: email, replyTo: cfg.contact_public || cfg.email_reception, name: 'Willbwa', subject: 'Willbwa : votre demande de projet',
    body: 'Bonjour ' + prenom + ',\n\nMerci ! J’ai bien reçu votre demande de projet :\n' + infos.map(x => x[0] + ' : ' + x[1]).join('\n') +
      '\n\nCeci est une demande de projet, pas une commande : je regarde si c’est réalisable (et dans quel budget) puis je vous réponds par e-mail.\n\nWillbwa · ' + SITE_URL,
    htmlBody: mailCadre_(cfg, contenu) });
  return { ok: true, emailsOk: ok1 && ok2 };
}

function projetPdf_(prenom, email, infos) {
  const e = escH_;
  const info = (a, b) => '<tr><td style="padding:4px 14px 4px 0;font-size:13px;color:#6F5A45;vertical-align:top;white-space:nowrap">' + e(a) + '</td><td style="padding:4px 0;font-size:13px"><b>' + e(b).replace(/\n/g, '<br>') + '</b></td></tr>';
  const coche = t => '<tr><td style="width:16px;height:16px;border:1.5px solid #333"></td><td style="padding:0 0 0 10px;font-size:13px">' + t + '</td></tr><tr><td colspan="2" style="height:10px"></td></tr>';
  const html = '<body style="font-family:Arial,sans-serif;color:#3A2616;margin:28px"><img src="' + LOGO_PDF + '" width="230" height="100" alt="Willbwa" style="display:block;margin-bottom:12px"><h1 style="font-size:22px;margin:0;color:#6B3D1C">Demande de projet</h1>' +
    '<p style="margin:4px 0 20px;font-size:12px;color:#6F5A45">Reçue le ' + Utilities.formatDate(new Date(), FUSEAU, 'dd/MM/yyyy à HH:mm') + '</p>' +
    '<table style="border-collapse:collapse;margin-bottom:18px">' + info('Prénom', prenom) + info('E-mail', email) + infos.map(x => info(x[0], x[1])).join('') + '</table>' +
    '<h3 style="font-size:15px;margin:26px 0 10px">À faire</h3><table style="border-collapse:collapse">' +
    coche('Répondu au client (réalisable ou non, budget)') + coche('Devis ou prix envoyé') + coche('Accord du client') + coche('Terminé et remis') + '</table></body>';
  return Utilities.newBlob(html, 'text/html', 'projet.html').getAs('application/pdf').setName(('Projet ' + prenom + ' ' + Utilities.formatDate(new Date(), FUSEAU, 'yyyy-MM-dd')).replace(/[\\\/:*?"<>|]/g, '-') + '.pdf');
}


/* ================= ESPACE PRIVÉ : protégé par mot de passe ================= */
const DUREE_SESSION = 30 * 24 * 3600 * 1000;
function hache_(t) { return Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, t, Utilities.Charset.UTF_8)); }
// Le mot de passe écrit dans la propriété MOT_DE_PASSE est transformé en empreinte, puis effacé.
function activerMotDePasse_() {
  const p = PropertiesService.getScriptProperties(), clair = p.getProperty('MOT_DE_PASSE');
  if (!clair) return false;
  if (clair.length < 10) throw new Error('Mot de passe trop court : 10 caractères minimum.');
  const sel = Utilities.getUuid();
  p.setProperty('MDP_SEL', sel); p.setProperty('MDP_HASH', hache_(sel + clair));
  p.deleteProperty('MOT_DE_PASSE'); p.deleteProperty('SESSIONS');      // nouveau mot de passe : tous les appareils sont déconnectés
  return true;
}
function sessions_() {
  let s = {}; try { s = JSON.parse(PropertiesService.getScriptProperties().getProperty('SESSIONS') || '{}'); } catch (e) {}
  Object.keys(s).forEach(k => { if (s[k] < Date.now()) delete s[k]; });
  return s;
}
function sauverSessions_(s) {
  const cles = Object.keys(s).sort((a, b) => s[b] - s[a]).slice(0, 20), o = {};
  cles.forEach(k => { o[k] = s[k]; });
  PropertiesService.getScriptProperties().setProperty('SESSIONS', JSON.stringify(o));
}
function connexion_(mdp) {
  activerMotDePasse_();
  const p = PropertiesService.getScriptProperties(), cache = CacheService.getScriptCache(), essais = Number(cache.get('essais')) || 0;
  if (essais >= 8) throw new Error('Trop d’essais. Réessaie dans 15 minutes.');
  if (!p.getProperty('MDP_HASH')) throw new Error('Mot de passe pas encore configuré dans Google.');
  if (hache_(p.getProperty('MDP_SEL') + String(mdp || '').slice(0, 200)) !== p.getProperty('MDP_HASH')) {
    cache.put('essais', String(essais + 1), 900);
    throw new Error('Mot de passe incorrect.');
  }
  cache.remove('essais');
  const jeton = Utilities.getUuid() + Utilities.getUuid(), s = sessions_();
  s[hache_(jeton)] = Date.now() + DUREE_SESSION; sauverSessions_(s);
  return jeton;
}
function admin_(d) {
  const verrou = LockService.getScriptLock(); verrou.waitLock(20000);
  try {
    if (d.type === 'admin_connexion') { const jeton = connexion_(d.mdp); return { ok: true, jeton: jeton, donnees: adminDonnees_() }; }
    const s = sessions_(), cle = hache_(String(d.jeton || ''));
    if (!s[cle]) return { ok: false, deconnecte: true, erreur: 'Reconnecte-toi.' };
    if (d.type === 'admin_deconnexion') { delete s[cle]; sauverSessions_(s); return { ok: true }; }
    let message = '';
    if (d.type === 'admin_action') {
      if (!ACTIONS.hasOwnProperty(d.action)) throw new Error('Action inconnue.');
      message = ACTIONS[d.action](d) || 'Enregistré.';
      cacheVider_();
    } else if (d.type === 'admin_pdf') {
      const c = trouver_('Reservations', d.ref).o, b = reservationPdf_({ numero: c.numero, date: c.date_heure instanceof Date ? c.date_heure : null, client: c.client, email: c.email, tel: c.telephone,
        remise: libRemise_(c.remise), marche: c.marche, adresse: c.adresse, note: c.note, lignes: detail_(c) });
      return { ok: true, nom: b.getName(), pdf: Utilities.base64Encode(b.getBytes()) };
    } else if (d.type !== 'admin_lire') throw new Error('Demande inconnue.');
    SpreadsheetApp.flush();
    return { ok: true, message: message, donnees: adminDonnees_() };
  } finally { verrou.releaseLock(); }
}
function libRemise_(t) { return String(t).indexOf('chez') >= 0 ? LIB.domicile : String(t); }

/* ---------- Tout ce que l'espace privé affiche, en une seule lecture ---------- */
function adminDonnees_() {
  MEMO_ = {};
  try { return adminDonnees2_(); } finally { MEMO_ = null; }
}
function adminDonnees2_() {
  assurerNumeros_();
  assurerFiches_();
  ['Reservations', 'Ventes', 'Depenses', 'Mouvements', 'Marches', 'Messages', 'Projets'].forEach(assurerRefs_);
  const heure = v => v instanceof Date ? Utilities.formatDate(v, FUSEAU, 'yyyy-MM-dd HH:mm') : String(v || '');
  const t = v => String(v == null ? '' : v);
  const commandes = lire_('Reservations').map(c => ({ ref: c.ref, numero: numTxt_(c.numero), date: heure(c.date_heure), client: t(c.client), email: t(c.email), telephone: t(c.telephone),
    remise: libRemise_(c.remise), marche: t(c.marche), adresse: t(c.adresse), note: t(c.note), total: Number(c.total) || 0, etat: etatCommande_(c.statut),
    paiement: t(c.paiement), total_paye: c.total_paye === '' || c.total_paye == null ? null : Number(c.total_paye), lignes: detail_(c), texte: t(c.articles) })).reverse();
  const articles = lire_('Catalogue').filter(a => t(a.nom).trim()).map(a => {
    const o = {}; ONGLETS.Catalogue.forEach(k => { o[k] = t(a[k]); }); return o;
  });
  const ventes = lire_('Ventes').map(v => ({ ref: v.ref, date: dateIso_(v.date), creation: t(v.creation), quantite: Number(v.quantite) || 0, prix: Number(v.prix_unitaire) || 0,
    lieu: t(v.lieu), mode: portefeuille_(v.mode_paiement), commande: t(v.ref_commande) }));
  const depenses = lire_('Depenses').map(v => ({ ref: v.ref, date: dateIso_(v.date), description: t(v.description), montant: Number(v.montant) || 0, mode: portefeuille_(v.mode_paiement) }));
  const mouvements = lire_('Mouvements').map(v => ({ ref: v.ref, date: dateIso_(v.date), type: bas_(v.type), montant: Number(v.montant) || 0, de: portefeuille_(v.de), vers: portefeuille_(v.vers), note: t(v.note) }));
  const transferts = mouvements.filter(v => v.type !== 'entrée'), entrees = mouvements.filter(v => v.type === 'entrée');
  const argent = { liquide: 0, banque: 0, ventes: 0, depenses: 0, entrees: 0, inconnu: 0 };
  entrees.forEach(v => { argent.entrees += v.montant; if (v.vers) argent[v.vers] += v.montant; });
  ventes.forEach(v => { const m = v.quantite * v.prix; argent.ventes += m; if (v.mode) argent[v.mode] += m; else argent.inconnu += m; });
  depenses.forEach(v => { argent.depenses += v.montant; if (v.mode) argent[v.mode] -= v.montant; });
  transferts.forEach(v => { if (v.de && v.vers) { argent[v.de] -= v.montant; argent[v.vers] += v.montant; } });
  const stats = { visite: 0, article_consulte: 0, ajout_selection: 0, reservation_recue: 0, top: [] }, vues = {};
  lire_('Statistiques').forEach(s => {
    if (typeof stats[s.evenement] === 'number') stats[s.evenement]++;
    if (s.evenement === 'article_consulte' && s.article_nom) vues[s.article_nom] = (vues[s.article_nom] || 0) + 1;
  });
  stats.top = Object.keys(vues).sort((a, b) => vues[b] - vues[a]).slice(0, 10).map(n => [n, vues[n]]);
  const marches = lire_('Marches').map(m => ({ ref: m.ref, date: dateIso_(m.date), date_fin: dateIso_(m.date_fin), lieu: t(m.lieu), horaires: t(m.horaires), remarque: t(m.remarque), public: t(m.public), photos: t(m.photos) }));
  const messages = lire_('Messages').map(m => ({ ref: m.ref, date: heure(m.date_heure), nom: t(m.nom), email: t(m.email), message: t(m.message) })).reverse();
  const projets = lire_('Projets').map(p => {
    const o = { ref: p.ref, date: heure(p.date_heure), statut: /^(termin|accept)/.test(bas_(p.statut)) ? 'terminé' : bas_(p.statut).indexOf('refus') === 0 ? 'refusé' : 'en attente' };
    ['type', 'creation', 'prenom', 'email', 'projet', 'usage', 'modification', 'description', 'dimensions', 'bois', 'budget', 'photos'].forEach(k => { o[k] = t(p[k]); }); return o;
  }).reverse();
  return { version: 3, commandes: commandes, articles: articles, ventes: ventes.reverse(), depenses: depenses.reverse(), transferts: transferts.reverse(), entrees: entrees.reverse(), argent: argent,
    stats: stats, marches: marches, messages: messages, projets: projets,
    fiches: lire_('Fiches').map(f => ({ ref: f.ref, nom: t(f.nom), titre: t(f.titre), texte: t(f.texte), essence: t(f.essence), format: t(f.format) })),
    contact: contactFiche_() };
}
function contactFiche_() { const c = config_(); return { telephone: String(c.telephone || ''), email: String(c.contact_public || ''), instagram: '@artisan_willbwa' }; }
/* ---------- Petites fiches à glisser avec les créations ---------- */
const FICHES_DEPART = [
  ['Sous-verre', 'Merci pour votre achat !', 'Ce sous-verre en bois a été façonné à la main.\nEssuyez-le avec un chiffon sec ou à peine humide : pas de trempage ni de lave-vaisselle.\nLe bois est vivant et reste sensible aux chocs : une chute peut le fendre. Prenez-en soin !\nUne question ? Contactez-moi.', 'oui', 'moyenne'],
  ['Stylo Bic', 'Merci pour votre achat !', 'Ce stylo en bois a été tourné à la main.\nProtégez-le des chutes et de l’eau : un choc peut abîmer le bois.\nPlus d’encre ? Contactez-moi pour changer la cartouche.', 'oui', 'moyenne'],
  ['Petit merci', 'Merci !', 'Merci de soutenir mon travail artisanal.', 'non', 'petite']
];
// Les trois exemples ne sont créés qu’une fois, quand l’onglet n’existe pas encore
function assurerFiches_() {
  if (feuille_('Fiches')) return;
  assurerOnglet_('Fiches');
  FICHES_DEPART.forEach(f => ajouter_('Fiches', { ref: ref_(), nom: f[0], titre: f[1], texte: f[2], essence: f[3], format: f[4] }));
}

function portefeuille_(v) {
  const m = bas_(v);
  return ['liquide', 'espèces', 'especes', 'cash'].indexOf(m) >= 0 ? 'liquide' : ['banque', 'virement', 'qr', 'carte'].indexOf(m) >= 0 ? 'banque' : '';
}
function montant_(v, nom) {
  const n = Number(String(v).replace(',', '.'));
  if (String(v).trim() === '' || !isFinite(n) || n < 0 || n > 100000) throw new Error('Montant invalide' + (nom ? ' pour ' + nom : '') + '.');
  return Math.round(n * 100) / 100;
}
function mode_(v, prix) {
  if (!prix) return '';                                  // offert : aucun argent reçu
  if (v !== 'liquide' && v !== 'banque') throw new Error('Choisis Liquide ou Virement.');
  return v;
}
function jourDate_(v) {
  const m = String(v || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12) : new Date();
}
function retirerVentesCommande_(ref) {
  lignes_('Ventes').filter(v => String(v.o.ref_commande) === String(ref)).reverse().forEach(v => supprimerLigne_('Ventes', v.n));
}
function libererStock_(c) {   // remet en stock les pièces d'une commande, une seule fois
  if (String(c.o.stock_rendu).trim() === 'oui') return;
  const pris = String(c.o.stock_pris || '').trim();
  paires_(pris ? pris : c.o.ids_qte).forEach(p => rendreStock_(p.id, p.q));
  ecrire_('Reservations', c.n, { stock_rendu: 'oui' });
}
// Photos envoyées depuis l'espace privé : enregistrées dans le Drive et visibles par lien
function enregistrerPhotos_(photos, prefixe, max) {
  const liste = Array.isArray(photos) ? photos.slice(0, max || 6) : [];
  if (!liste.length) return [];
  const it = DriveApp.getFoldersByName(DOSSIER_PHOTOS_SITE), dossier = it.hasNext() ? it.next() : DriveApp.createFolder(DOSSIER_PHOTOS_SITE);
  return liste.map((p, i) => {
    const m = String(p).match(/^data:image\/jpeg;base64,([A-Za-z0-9+\/=]+)$/);
    if (!m || m[1].length > 3400000) throw new Error('Photo illisible ou trop lourde.');
    const f = dossier.createFile(Utilities.newBlob(Utilities.base64Decode(m[1]), 'image/jpeg', prefixe + '-' + Date.now() + '-' + (i + 1) + '.jpg'));
    f.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    return f.getUrl();
  });
}

const ACTIONS = {
  // « Terminée et payée » : la commande entre dans les ventes, une seule fois
  commande_terminer: d => {
    const c = trouver_('Reservations', d.ref), etat = etatCommande_(c.o.statut);
    if (etat === 'annulée') throw new Error('Cette commande est annulée.');
    if (lire_('Ventes').some(v => String(v.ref_commande) === String(d.ref))) return 'Cette vente était déjà comptée.';
    const lignes = detail_(c.o);
    if (!lignes.length) throw new Error('Articles illisibles pour cette commande.');
    const prix = lignes.map((l, i) => montant_((d.prix || [])[i], l.nom)), total = prix.reduce((s, p, i) => s + p * lignes[i].q, 0);
    const mode = mode_(d.paiement, total);
    lignes.forEach((l, i) => ajouter_('Ventes', { date: new Date(), creation: l.nom, quantite: l.q, prix_unitaire: prix[i], lieu: 'Commande du site',
      mode_paiement: prix[i] ? mode : '', ref: ref_(), id_article: l.id, ref_commande: d.ref, stock_pris: 0 }));
    ecrire_('Reservations', c.n, { statut: 'terminée', paiement: mode || 'offert', total_paye: total });
    return 'Commande terminée et ajoutée aux ventes.';
  },
  commande_annuler: d => {
    const c = trouver_('Reservations', d.ref);
    retirerVentesCommande_(d.ref); libererStock_(c);
    ecrire_('Reservations', c.n, { statut: 'annulée', paiement: '', total_paye: '' });
    return 'Commande annulée : les pièces sont de nouveau en stock.';
  },
  commande_supprimer: d => {
    const c = trouver_('Reservations', d.ref);
    retirerVentesCommande_(d.ref); libererStock_(c);
    supprimerLigne_('Reservations', c.n);
    return 'Commande supprimée.';
  },
  // Ventes hors site (marché, cadeau…) : plusieurs lignes d'un coup
  ventes_ajouter: d => {
    const lot = net_(d.lot, 40);
    if (!lot) throw new Error('Envoi invalide.');
    if (lire_('Ventes').some(v => String(v.lot) === lot)) return 'Ces ventes étaient déjà enregistrées.';
    const cat = {}; lire_('Catalogue').forEach(a => { if (String(a.nom).trim()) cat[String(a.id)] = a; });
    const lignes = (Array.isArray(d.lignes) ? d.lignes : []).slice(0, 150).map(l => {   // tout est vérifié avant la première écriture
      const a = cat[base_(l.id)], q = Number(l.quantite), lettre = lettreId_(l.id);
      if (!a || !/^[^-:;]+(-[A-Z]{1,2})?$/.test(String(l.id))) throw new Error('Aucun article avec le numéro ' + net_(l.id, 20) + '.');
      if (!Number.isInteger(q) || q < 1 || q > 999) throw new Error('Quantité invalide pour ' + a.nom + '.');
      if (aPieces_(a) ? !lettre || q > 1 || !libres_(a).some(x => x.l === lettre) : lettre) throw new Error('Vérifie la lettre de la pièce pour le n° ' + base_(l.id) + ' (' + a.nom + ').');
      const prix = montant_(l.prix, a.nom);
      return { id: String(l.id), nom: nomPiece_(a.nom, lettre), q: q, prix: prix, mode: mode_(l.paiement, prix) };
    });
    if (!lignes.length) throw new Error('Aucune vente à enregistrer.');
    const demande = {};
    lignes.forEach(l => { demande[l.id] = (demande[l.id] || 0) + l.q; });
    Object.keys(demande).forEach(id => {
      const a = cat[base_(id)], etat = bas_(a.disponibilite), reste = lettreId_(id) ? (etat === 'en stock' ? 1 : 0) : reste_(a);
      if (etat === 'épuisé' || etat === 'ancien' || (reste !== null && demande[id] > reste)) throw new Error('Pas assez de stock pour le n° ' + id + ' (' + a.nom + ').');
    });
    lignes.forEach(l => {
      ajouter_('Ventes', { date: jourDate_(d.date), creation: l.nom, quantite: l.q, prix_unitaire: l.prix, lieu: net_(d.lieu, 120), mode_paiement: l.mode,
        ref: ref_(), id_article: l.id, stock_pris: prendreStock_(l.id, l.q), lot: lot });
    });
    return lignes.length + ' vente(s) enregistrée(s).';
  },
  vente_supprimer: d => {
    const v = trouver_('Ventes', d.ref);
    if (v.o.ref_commande) throw new Error('Cette vente vient d’une commande : annule ou supprime la commande.');
    if (v.o.id_article !== '' && v.o.id_article != null) rendreStock_(v.o.id_article, Number(v.o.stock_pris) || 0, v.o.dispo_avant);
    supprimerLigne_('Ventes', v.n);
    return 'Vente supprimée.';
  },
  depense_ajouter: d => {
    const desc = net_(d.description, 300), m = montant_(d.montant);
    if (!desc || !m) throw new Error('Indique une description et un montant.');
    ajouter_('Depenses', { date: jourDate_(d.date), description: desc, montant: m, mode_paiement: mode_(d.paiement, m), ref: ref_() });
  },
  entree_ajouter: d => {
    const genre = ['Argent de départ', 'Don', 'Autre'].indexOf(d.genre) >= 0 ? d.genre : 'Autre', m = montant_(d.montant), detail = net_(d.description, 300);
    if (!m) throw new Error('Indique un montant.');
    ajouter_('Mouvements', { date: jourDate_(d.date), type: 'entrée', montant: m, vers: mode_(d.paiement, m), note: genre + (detail ? ' : ' + detail : ''), ref: ref_() });
    return 'Argent ajouté.';
  },
  transfert_ajouter: d => {
    const m = montant_(d.montant);
    if (!m || ['liquide', 'banque'].indexOf(d.de) < 0) throw new Error('Indique un montant.');
    ajouter_('Mouvements', { date: jourDate_(d.date), type: 'transfert', montant: m, de: d.de, vers: d.de === 'liquide' ? 'banque' : 'liquide', ref: ref_() });
  },
  depense_supprimer: d => { supprimerLigne_('Depenses', trouver_('Depenses', d.ref).n); return 'Supprimé.'; },
  transfert_supprimer: d => { supprimerLigne_('Mouvements', trouver_('Mouvements', d.ref).n); return 'Supprimé.'; },
  article_sauver: d => {
    const c = d.champs || {}, v = {};
    v.nom = net_(c.nom, 120);
    if (!v.nom) throw new Error('Le nom est obligatoire.');
    ['categorie', 'essence', 'dimensions', 'finition'].forEach(k => { v[k] = net_(c[k], 150); });
    v.description = net_(c.description, 2000);
    v.prix = montant_(c.prix || 0, 'le prix');
    v.disponibilite = ['en stock', 'sur commande', 'épuisé', 'ancien'].indexOf(c.disponibilite) >= 0 ? c.disponibilite : 'en stock';
    v.visible = c.visible === 'non' ? 'non' : 'oui';
    v.quantite = String(c.quantite).trim() === '' ? '' : Number(c.quantite);
    if (v.quantite !== '' && (!Number.isInteger(v.quantite) || v.quantite < 0)) throw new Error('La quantité doit être un nombre entier.');
    v.ordre = /^[1-5]$/.test(String(c.ordre)) ? Number(c.ordre) : '';
    v.cout_fabrication = String(c.cout_fabrication || '').trim() === '' ? '' : montant_(c.cout_fabrication, 'le coût');
    assurerOnglet_('Catalogue');
    const tous = lignes_('Catalogue');
    const x = d.id ? tous.filter(a => String(a.o.id) === String(d.id))[0] : null;
    if (d.id && !x) throw new Error('Article introuvable : actualise la page.');
    const liens = String(c.photo || '').split(/[\s,;]+/).filter(u => /^https:\/\//.test(u)).concat(enregistrerPhotos_(d.photos, 'article'));
    v.photo = liens.join('\n');
    const pieces = x ? pieces_(x.o) : [];
    (Array.isArray(d.retirer_pieces) ? d.retirer_pieces : []).forEach(l => pieces.forEach(p => { if (p.l === l && !p.s) p.s = 'retiree'; }));
    enregistrerPhotos_(d.pieces, 'piece', 12).forEach(u => pieces.push({ l: lettre_(pieces.length), p: u, s: '' }));
    v.pieces = pieces.length ? JSON.stringify(pieces) : '';
    if (pieces.some(p => p.s !== 'retiree')) {   // le stock = le nombre de pièces encore disponibles
      v.quantite = pieces.filter(p => !p.s).length;
      if (v.disponibilite === 'sur commande') v.disponibilite = 'en stock';
    }
    if (x) { ecrire_('Catalogue', x.n, v); return 'Article enregistré.'; }
    // Nouvel article : on prend le premier numéro libre déjà préparé dans la feuille, sinon le suivant
    const libre = tous.filter(a => String(a.o.id).trim() !== '' && !String(a.o.nom).trim()).sort((a, b) => Number(a.o.id) - Number(b.o.id))[0];
    if (libre) { ecrire_('Catalogue', libre.n, v); return 'Article n° ' + libre.o.id + ' créé.'; }
    v.id = tous.reduce((m, a) => Math.max(m, Number(a.o.id) || 0), 0) + 1;
    ajouter_('Catalogue', v);
    return 'Article n° ' + v.id + ' créé.';
  },
  marche_sauver: d => {
    const c = d.champs || {}, lieu = net_(c.lieu, 150);
    if (!lieu || !/^\d{4}-\d{2}-\d{2}$/.test(c.date)) throw new Error('Indique la date et le lieu.');
    const fin = /^\d{4}-\d{2}-\d{2}$/.test(c.date_fin) && c.date_fin >= c.date ? c.date_fin : c.date;
    const x = d.ref ? trouver_('Marches', d.ref) : null;
    const liens = String(c.photos || '').split(/[\s,;]+/).filter(u => /^https:\/\//.test(u)).concat(enregistrerPhotos_(d.photos, 'marche'));
    const v = { date: jourDate_(c.date), date_fin: jourDate_(fin), lieu: lieu, horaires: texte_(net_(c.horaires, 150)), remarque: net_(c.remarque, 500), public: c.public === 'non' ? 'non' : 'oui', photos: liens.join('\n') };
    if (x) ecrire_('Marches', x.n, v); else { v.ref = ref_(); ajouter_('Marches', v); }
    return 'Marché enregistré.';
  },
  fiche_sauver: d => {
    const c = d.champs || {}, nom = net_(c.nom, 80);
    if (!nom) throw new Error('Donne un nom à ta fiche.');
    const v = { nom: nom, titre: net_(c.titre, 80), texte: net_(String(c.texte || '').replace(/\r/g, ''), 600),
      essence: c.essence === 'non' ? 'non' : 'oui', format: ['petite', 'moyenne', 'grande'].indexOf(c.format) >= 0 ? c.format : 'moyenne' };
    assurerFiches_();
    if (d.ref) ecrire_('Fiches', trouver_('Fiches', d.ref).n, v); else { v.ref = ref_(); ajouter_('Fiches', v); }
    return 'Fiche enregistrée.';
  },
  article_supprimer: d => {
    const x = lignes_('Catalogue').filter(l => String(l.o.id) === String(d.id))[0];
    if (!x) throw new Error('Création introuvable : actualise la page.');
    if (lignes_('Reservations').some(r => bas_(r.o.statut) === 'en attente' && paires_(r.o.ids_qte).some(p => base_(p.id) === String(d.id)))) throw new Error('Cette création est dans une commande en attente : termine ou annule la commande d’abord.');
    supprimerLigne_('Catalogue', x.n); cacheVider_();
    return 'Création supprimée.';
  },
  fiche_supprimer: d => { supprimerLigne_('Fiches', trouver_('Fiches', d.ref).n); return 'Fiche supprimée.'; },
  marche_supprimer: d => { supprimerLigne_('Marches', trouver_('Marches', d.ref).n); return 'Marché supprimé.'; },
  message_supprimer: d => { supprimerLigne_('Messages', trouver_('Messages', d.ref).n); return 'Message supprimé.'; },
  projet_statut: d => {
    if (['en attente', 'terminé', 'refusé'].indexOf(d.statut) < 0) throw new Error('Choix invalide.');
    ecrire_('Projets', trouver_('Projets', d.ref).n, { statut: d.statut });
  },
  projet_supprimer: d => {
    const p = trouver_('Projets', d.ref);
    String(p.o.photos || '').split(/\s+/).forEach(u => { const m = u.match(/[-\w]{25,}/); if (m) { try { DriveApp.getFileById(m[0]).setTrashed(true); } catch (e) { console.error(e.message); } } });
    supprimerLigne_('Projets', p.n);
    return 'Demande supprimée.';
  }
};

/* ---------- Effacement automatique des données personnelles (lancé chaque nuit par le minuteur) ---------- */
function nettoyerDonnees() {
  const cfg = config_(), ss = SpreadsheetApp.getActiveSpreadsheet(), resume = [];
  const mois = k => Number(cfg[k]) > 0 ? Number(cfg[k]) : 0;
  const avant = n => { const d = new Date(); d.setMonth(d.getMonth() - n); return d; };
  const traiter = (nom, cle, perso, estFinal, supprimerLigne, colPhotos) => {
    const n = mois(cle), f = ss.getSheetByName(nom);
    if (!n || !f || f.getLastRow() < 2) return;
    const v = f.getDataRange().getValues(), h = v[0], di = h.indexOf('date_heure'), si = h.indexOf('statut');
    const s1 = avant(n), s2 = avant(2 * n); let c = 0;
    for (let i = v.length - 1; i >= 1; i--) {                        // de bas en haut : supprimer une ligne ne décale pas les suivantes
      const date = v[i][di];
      if (!(date instanceof Date)) continue;
      const final = si < 0 ? true : estFinal(String(v[i][si]).trim().toLowerCase());
      if (!(date < s2 || (final && date < s1))) continue;            // pas encore l'heure
      if (supprimerLigne) { f.deleteRow(i + 1); c++; continue; }
      if (String(v[i][h.indexOf(perso[0])]) === '(supprimé)') continue;   // déjà fait
      if (colPhotos) String(v[i][h.indexOf(colPhotos)]).split(/\s+/).forEach(u => { const m = u.match(/[-\w]{25,}/); if (m) { try { DriveApp.getFileById(m[0]).setTrashed(true); } catch (err) {} } });
      perso.forEach((k, j) => { const ci = h.indexOf(k); if (ci >= 0) f.getRange(i + 1, ci + 1).setValue(j === 0 ? '(supprimé)' : ''); });
      if (colPhotos) f.getRange(i + 1, h.indexOf(colPhotos) + 1).setValue('');
      c++;
    }
    if (c) resume.push(nom + ' : ' + c);
  };
  // réservations : on efface les données personnelles et on garde les articles et totaux (pour tes statistiques)
  traiter('Reservations', 'conservation_reservations_mois', ['client', 'email', 'telephone', 'adresse', 'note'], s => /^(remise|annul|termin)/.test(s), false, null);
  traiter('Projets', 'conservation_projets_mois', ['prenom', 'email', 'projet', 'usage', 'modification', 'description'], s => /^(accept|refus|termin)/.test(s), false, 'photos');
  traiter('Messages', 'conservation_messages_mois', [], () => true, true, null);
  Logger.log(resume.length ? 'Effacé : ' + resume.join(' ; ') : 'Rien à effacer.');
}

/* ================= Logo imprimé sur les PDF (ne pas modifier) ================= */
const LOGO_PDF = 'data:image/png;base64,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';
