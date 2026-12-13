// Événements récurrents de la Semaine. Logique pure, vérifiée par npm run check:recurring.
//
// Modifier une série « à partir de cette date » la coupe en deux. La partie d'avant
// devient une série terminée, avec un nouvel id. La partie d'après garde l'id d'origine,
// auquel les plans (natation, quêtes) rattachent leurs séances à venir.
// Les deux parties partagent les clés d'occurrence (coches, suppressions, modifications
// ponctuelles) : keyId renvoie à l'id d'origine, il n'y a donc rien à recopier.

export const occurrenceId = (r) => r.keyId ?? r.id;
export const occurrenceKey = (r, weekKey, dayIndex) => `${occurrenceId(r)}|${weekKey}|${dayIndex}`;

// Champs d'une série que le formulaire peut modifier
const SERIES_FIELDS = ['title', 'time', 'endTime', 'color', 'category', 'allDay', 'questIds', 'days'];

const norm = (field, v) => {
  if (field === 'days' || field === 'questIds') return Array.isArray(v) ? [...v].sort() : [];
  return v === '' || v === undefined || v === false ? null : v;
};
const same = (field, a, b) => JSON.stringify(norm(field, a)) === JSON.stringify(norm(field, b));

// Champs changés par rapport à l'occurrence affichée (la série et sa modification
// ponctuelle mêlées) : seuls ceux-là passent à la série. Sinon le titre d'une séance
// (« 🏊 P1 · … ») deviendrait celui de toute la série.
export const seriesChanges = (shown, updated) => {
  const patch = {};
  SERIES_FIELDS.forEach((f) => {
    if (!(f in updated)) return;
    // Aucun jour coché : on garde les jours de la série
    if (f === 'days' && !updated.days?.length) return;
    if (!same(f, shown[f], updated[f])) patch[f] = updated[f];
  });
  return patch;
};

// Veille d'une clé de jour AAAA-MM-JJ
export const dayBefore = (key) => {
  const d = new Date(`${key}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
};

// Toute la série prend `patch`
export const editSeries = (recurring, id, patch) =>
  recurring.map((r) => (r.id === id ? { ...r, ...patch } : r));

// La série `id` prend `patch` à partir du jour `from` (clé de jour de la Semaine, la même
// que startDate et endDate). La partie d'avant reçoit l'id `pastId` et passe en fin de
// liste, pour que les recherches par quête trouvent d'abord la série en cours.
export function editSeriesFrom(recurring, id, from, patch, pastId) {
  const r = recurring.find((x) => x.id === id);
  if (!r || !Object.keys(patch).length) return recurring;
  // Rien avant ce jour : c'est toute la série
  if (r.startDate && from <= r.startDate) return editSeries(recurring, id, patch);
  const past = { ...r, id: pastId, keyId: occurrenceId(r), endDate: dayBefore(from) };
  return [...recurring.map((x) => (x.id === id ? { ...x, ...patch, startDate: from } : x)), past];
}

// L'occurrence qu'on vient de modifier doit montrer les nouvelles valeurs : sa
// modification ponctuelle perd les champs passés à la série, et garde les autres
// (le titre d'une séance de natation, par exemple)
export const clearOverrideFields = (overrides, key, patch) => {
  const ov = overrides?.[key];
  if (!ov) return overrides;
  const rest = Object.fromEntries(Object.entries(ov).filter(([f]) => !(f in patch)));
  if (Object.keys(rest).length === Object.keys(ov).length) return overrides;
  const next = { ...overrides };
  if (Object.keys(rest).length) next[key] = rest;
  else delete next[key];
  return next;
};

// Recherche par titre : une série coupée n'apparaît qu'une fois, par sa partie en cours
export const isPastPart = (r, recurring) =>
  Boolean(r.keyId && r.keyId !== r.id && recurring.some((x) => x.id === r.keyId));
