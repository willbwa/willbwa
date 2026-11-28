/**
 * Willbwa — accès privé par compte Google Apps Script.
 * Aucun projet Google Cloud ni identifiant OAuth à créer.
 *
 * À exécuter UNE FOIS depuis l'éditeur Apps Script :
 * sélectionner configurerAccesPrive_ puis cliquer sur Exécuter.
 * Le compte Google actuellement connecté à l'éditeur sera autorisé.
 *
 * Le suffixe "_" empêche l'appel de cette fonction depuis la page web.
 */
function configurerAccesPrive_() {
  const email = String(Session.getEffectiveUser().getEmail() || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('Impossible de lire ton adresse Google dans Apps Script.');
  }
  PropertiesService.getScriptProperties().setProperty(
    'WILLBWA_ADMIN_ALLOWED_EMAILS',
    JSON.stringify([email])
  );
  Logger.log('Accès privé configuré pour le compte Google de l’éditeur.');
}

/** Vérifie l'identité Google de la personne qui utilise l'application. */
function verifierAccesPrive_() {
  const email = String(Session.getActiveUser().getEmail() || '').trim().toLowerCase();
  if (!email) {
    throw new Error('Google ne transmet pas ton adresse. Ouvre l’espace privé avec le déploiement « utilisateur accédant ».');
  }
  const raw = PropertiesService.getScriptProperties().getProperty('WILLBWA_ADMIN_ALLOWED_EMAILS');
  if (!raw) throw new Error('Accès privé non configuré. Exécute configurerAccesPrive_ dans Apps Script.');
  let allowed;
  try { allowed = JSON.parse(raw); } catch (e) { throw new Error('Configuration privée invalide.'); }
  if (!Array.isArray(allowed) || allowed.indexOf(email) < 0) {
    throw new Error('Ce compte Google n’est pas autorisé à ouvrir l’espace privé.');
  }
  return email;
}

function exigerAccesPrive_() {
  return verifierAccesPrive_();
}
