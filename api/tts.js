// Voix du blind test : transforme une courte phrase en fichier son (MP3).
//
// GET /api/tts?t=<texte>
//
// Sur l'iPhone, la synthèse vocale du navigateur coupe Spotify (qui ne repart plus de
// l'arrière-plan), alors qu'un son ordinaire, réglé pour se mêler aux autres applis, ne le
// coupe pas : le planner joue donc ce fichier (voir src/data/blindVoice.js).
//
// La voix vient de Google Traduction (service non officiel, gratuit). Les voix d'Edge ne sont
// plus utilisables par une autre appli depuis fin 2025. Vercel garde le résultat en cache :
// une même phrase n'est fabriquée qu'une fois.

export const MAX_TEXT = 200; // au-delà, Google refuse

export async function googleTts(text, { timeoutMs = 8000 } = {}) {
  const url = `https://translate.google.com/translate_tts?ie=UTF-8&tl=fr&client=tw-ob&q=${encodeURIComponent(text)}`;
  const res = await fetch(url, {
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36',
    },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`Google : refus ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (!buf.length) throw new Error('Google : aucun son reçu');
  return buf;
}

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).send('GET seulement');
  // Réservé au planner lui-même (le navigateur dit d'où vient la demande)
  const site = req.headers['sec-fetch-site'];
  if (site && !['same-origin', 'none'].includes(site)) return res.status(403).send('Non autorisé');
  const query = req.query ?? Object.fromEntries(new URL(req.url, 'http://x').searchParams);
  const text = String(query.t ?? '').trim().slice(0, MAX_TEXT);
  if (!text) return res.status(400).send('texte manquant');

  let audio;
  try {
    audio = await googleTts(text);
  } catch (e) {
    console.error('tts', e?.message ?? e);
    return res.status(502).send('Voix indisponible');
  }
  res.setHeader('Content-Type', 'audio/mpeg');
  res.setHeader('Cache-Control', 'public, max-age=604800, s-maxage=31536000, immutable');
  return res.status(200).send(audio);
}
