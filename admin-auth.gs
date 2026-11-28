/**
 * Willbwa — accès à l'espace privé.
 * Seuls les trois comptes ci-dessous sont autorisés.
 */
const WILLBWA_ADMIN_EMAILS = [
  'artisan.willbwa@gmail.com',
  'william.hiernaux@providencechampion.be',
  'hiernauxwilliam13@gmail.com'
];

/** Enregistre la liste autorisée dans les propriétés privées du script. */
function configurerAccesPrive() {
  PropertiesService.getScriptProperties().setProperty(
    'WILLBWA_ADMIN_ALLOWED_EMAILS',
    WILLBWA_ADMIN_EMAILS.join(',')
  );
  Logger.log('Liste des trois comptes autorisés enregistrée.');
}

/** Chaque route privée vérifie le compte Google réellement connecté. */
function verifierAccesPrive_() {
  const actif = String(Session.getActiveUser().getEmail() || '').trim().toLowerCase();
  const autorises = String(
    PropertiesService.getScriptProperties().getProperty('WILLBWA_ADMIN_ALLOWED_EMAILS') || ''
  ).split(',').map(email => email.trim().toLowerCase()).filter(Boolean);

  if (!autorises.length) {
    throw new Error('Accès privé non configuré. Exécute configurerAccesPrive() une fois dans Apps Script.');
  }
  if (!actif || !autorises.includes(actif)) {
    throw new Error('Accès refusé : ce compte Google ne figure pas dans la liste des comptes autorisés.');
  }
  return actif;
}

function exigerAccesPrive_() {
  return verifierAccesPrive_();
}
