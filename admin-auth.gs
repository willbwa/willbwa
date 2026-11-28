/**
 * Willbwa — garde de l'espace privé.
 *
 * La vraie protection est assurée par le déploiement Apps Script :
 * « Qui a accès : Moi uniquement » ET « Exécuter en tant que : utilisateur accédant ».
 * Cela évite tout identifiant OAuth ou configuration Google Cloud.
 *
 * Sur le déploiement public (qui s'exécute en tant que propriétaire),
 * l'adresse active est masquée : l'accès privé est donc refusé.
 */
function verifierAccesPrive_() {
  const actif = String(Session.getActiveUser().getEmail() || '').trim().toLowerCase();
  const effectif = String(Session.getEffectiveUser().getEmail() || '').trim().toLowerCase();
  if (!actif || !effectif || actif !== effectif) {
    throw new Error('Accès privé refusé. Utilise le déploiement « Moi uniquement » qui s’exécute en tant qu’utilisateur accédant.');
  }
  return actif;
}

function exigerAccesPrive_() {
  return verifierAccesPrive_();
}
