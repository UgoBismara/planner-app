// Le retour de la page d'autorisation de Strava, lu dans l'adresse.
//
// Strava revient sur la racine du planner (redirect_uri sans paramètre : passé par l'appli
// Strava de l'iPhone, il perd les siens) en ajoutant state, code et scope, ou error. Le
// retour se reconnaît au state signé par /api/strava (« horodatage.signature »), que le
// serveur vérifie à l'échange. ?strava=1 reste lu pour les retours envoyés par le serveur
// lui-même (clés manquantes).
const STATE = /^[0-9a-z]{6,12}\.[A-Za-z0-9_-]{43}$/;

export function readStravaReturn(search) {
  const p = new URLSearchParams(search);
  const ours = p.get('strava') === '1' || STATE.test(p.get('state') ?? '');
  if (!ours || (!p.get('code') && !p.get('error'))) return null;
  return { code: p.get('code'), state: p.get('state'), scope: p.get('scope') ?? '', error: p.get('error') };
}
