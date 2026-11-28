/**
 * Willbwa — garde de l'espace privé, sans Google Cloud ni OAuth.
 *
 * Étape unique : exécuter configurerAccesPrive() depuis l'éditeur Apps Script.
 * L'adresse du compte propriétaire est alors enregistrée dans les propriétés privées.
 */
function configurerAccesPrive() {
  const email = String(Session.getEffectiveUser().getEmail() || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('Impossible de lire ton adresse Google. Vérifie le compte connecté à Apps Script.');
  }
  PropertiesService.getScriptProperties().setProperty('WILLBWA_ADMIN_ALLOWED_EMAIL', email);
  Logger.log('Accès privé configuré pour le compte Google connecté à Apps Script.');
}

/** Chaque route privée vérifie le compte Google réellement connecté. */
function verifierAccesPrive_() {
  const actif = String(Session.getActiveUser().getEmail() || '').trim().toLowerCase();
  const autorise = String(
    PropertiesService.getScriptProperties().getProperty('WILLBWA_ADMIN_ALLOWED_EMAIL') || ''
  ).trim().toLowerCase();

  if (!autorise) {
    throw new Error('Accès privé non configuré. Exécute configurerAccesPrive() une fois dans Apps Script.');
  }
  if (!actif || actif !== autorise) {
    throw new Error('Accès refusé : connecte-toi avec le compte Google propriétaire du projet.');
  }
  return actif;
}

function exigerAccesPrive_() {
  return verifierAccesPrive_();
}
