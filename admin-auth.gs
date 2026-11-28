/**
 * Willbwa — accès privé par compte Google Apps Script.
 * Aucun projet Google Cloud ni identifiant OAuth à créer.
 *
 * À exécuter une seule fois depuis Apps Script :
 * configurerAccesPrive('adresse@gmail.com')
 */
function configurerAccesPrive(comptesAutorises) {
  const liste = Array.isArray(comptesAutorises) ? comptesAutorises : [comptesAutorises];
  const comptes = liste.map(function (e) {
    return String(e || '').trim().toLowerCase();
  }).filter(Boolean);
  if (!comptes.length || comptes.some(function (e) {
    return !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
  })) {
    throw new Error('Indique une adresse e-mail Google valide.');
  }
  PropertiesService.getScriptProperties().setProperty(
    'WILLBWA_ADMIN_ALLOWED_EMAILS',
    JSON.stringify(Array.from(new Set(comptes)))
  );
  return 'Accès privé configuré.';
}

/** Vérifie l'identité Google de la personne qui utilise l'application. */
function verifierAccesPrive_() {
  const email = String(Session.getActiveUser().getEmail() || '').trim().toLowerCase();
  if (!email) {
    throw new Error('Google ne transmet pas ton adresse. Ouvre l’espace privé avec le déploiement « utilisateur accédant ».');
  }
  const raw = PropertiesService.getScriptProperties().getProperty('WILLBWA_ADMIN_ALLOWED_EMAILS');
  if (!raw) throw new Error('Accès privé non configuré. Exécute configurerAccesPrive avec ton adresse Google.');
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
