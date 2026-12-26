// Which kind of food something is, by its name, so the same kind is not suggested twice in one day. No page code here.

const KINDS = [
  { id: 'shake', name: 'שייק', words: /שייק|סמודי/ },
  { id: 'tuna', name: 'טונה', words: /טונה/ },
  { id: 'tofu', name: 'טופו', words: /^(?!.*(שייק|סמודי)).*טופו/ },
  { id: 'eggs', name: 'ביצים', words: /חבית|שקשוק|אומלט|ביצת עין|ביצים מקושקשות/ },
  { id: 'sandwich', name: 'כריך', words: /טוסט|כריך|סנדווי|סנדביץ/ },
  { id: 'wrap', name: 'טורטייה', words: /טורטי/ },
  { id: 'yogurt', name: 'יוגורט', words: /יוגורט/ },
  { id: 'oats', name: 'שיבולת שועל', words: /^(דייסת )?שיבולת שועל|^דייס/ },
  { id: 'soup', name: 'מרק', words: /^מרק/ },
  { id: 'pasta', name: 'פסטה', words: /פסטה|ספגטי/ },
  { id: 'chicken', name: 'עוף', words: /שניצל|שווארמה|פרגי|(^|\s)עוף/ },
  { id: 'meat', name: 'בשר', words: /אסאדו|בקר|קציצות|המבורגר|סטייק/ },
];

export const kindsOf = (name) => KINDS.filter(({ words }) => words.test(name)).map(({ id }) => id);
export const kindName = (id) => KINDS.find((kind) => kind.id === id).name;

// "A shake with banana and strawberries" can come back from the estimate as three foods. This keeps what it was.
// Returns the words of the shake, or null when a food already says it.
export function shakeIn(text, items) {
  const isShake = (words) => KINDS[0].words.test(words);
  return items.some(({ name }) => isShake(name)) ? null : text.match(/(שייק|סמודי)[^\n,.]*/)?.[0].trim().slice(0, 80) ?? null;
}

// The names of what was logged, the shake before its ingredients
export const namesOf = (entries) => entries.flatMap(({ dish, items }) => [...(dish ? [dish] : []), ...items.map(({ name }) => name)]);
