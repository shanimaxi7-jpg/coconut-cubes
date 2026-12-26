// Simple plates that are put together from what is at home: something with protein, bread or another filling food,
// and vegetables. They fill the sizes that the meal bank does not have, such as something small next to a soup.
// No page code here. The numbers are estimates for one portion, like those of the meal bank.

const part = (name, calories, protein, ingredients, step) => ({ name, calories, protein, ingredients, step });
const food = (item, amount, unit) => ({ item, amount, unit });

const BREADS = {
  pita: part(['פיתה'], 100, 4, [food('פיתה מקמח מלא', 1, 'יחידה')], 'לחמם את הפיתה.'),
  bread: part(['פרוסת לחם'], 85, 4, [food('לחם מלא', 1, 'פרוסה')], 'לקלות את הלחם.'),
  tortilla: part(['טורטייה'], 180, 5, [food('טורטייה מקמח מלא', 1, 'יחידה')], 'לחמם את הטורטייה במחבת יבשה.'),
};
const COOKED = {
  sweetPotato: part(['בטטה אפויה'], 155, 3, [food('בטטה', 180, 'גרם')], 'לאפות את הבטטה בפרוסות, 25 דקות ב-200 מעלות.'),
  potato: part(['תפוח אדמה אפוי'], 140, 4, [food('תפוח אדמה', 180, 'גרם')], 'לבשל את תפוח האדמה במיקרוגל 7 דקות, או לאפות עד שהוא רך.'),
  rice: part(['אורז'], 175, 4, [food('אורז', 50, 'גרם')], 'לבשל את האורז.'),
  quinoa: part(['קינואה'], 185, 7, [food('קינואה', 50, 'גרם')], 'לבשל את הקינואה.'),
};
const GREENS = {
  salad: part(['סלט'], 35, 2, [food('עגבנייה', 100, 'גרם'), food('מלפפון', 100, 'גרם')], 'לחתוך את הירקות לסלט.'),
  tahiniSalad: part(['סלט', 'טחינה'], 95, 4, [food('עגבנייה', 100, 'גרם'), food('מלפפון', 100, 'גרם'), food('טחינה גולמית', 10, 'גרם')], 'לחתוך את הירקות לסלט ולהוסיף את הטחינה.'),
  cucumber: part(['מלפפון חתוך'], 15, 1, [food('מלפפון', 100, 'גרם')], 'לחתוך את המלפפון.'),
  broccoli: part(['ברוקולי'], 50, 4, [food('ברוקולי', 150, 'גרם')], 'לאדות את הברוקולי 5 דקות.'),
  mushrooms: part(['פטריות', 'תרד'], 45, 5, [food('פטריות', 100, 'גרם'), food('תרד', 60, 'גרם')], 'להקפיץ את הפטריות במחבת, ובסוף להוסיף את התרד.'),
};

const { pita, bread, tortilla } = BREADS;
const { sweetPotato, potato, rice, quinoa } = COOKED;
const { salad, tahiniSalad, cucumber, broccoli, mushrooms } = GREENS;
const COLD = [salad, tahiniSalad, cucumber];
const BASES = [
  { id: 'omelette', slots: ['breakfast', 'lunch', 'dinner'], greens: [...COLD, mushrooms], with: [pita, bread, tortilla], ...part('חביתה משתי ביצים', 190, 13, [food('ביצה', 2, 'יחידה'), food('שמן זית', 1, 'כפית')], 'לטרוף שתי ביצים ולטגן בכפית שמן.') },
  { id: 'omelette3', slots: ['lunch', 'dinner'], greens: [...COLD, mushrooms], with: [pita, bread, tortilla], ...part('חביתה משלוש ביצים', 265, 19, [food('ביצה', 3, 'יחידה'), food('שמן זית', 1, 'כפית')], 'לטרוף שלוש ביצים ולטגן בכפית שמן.') },
  { id: 'tofu', slots: ['lunch', 'dinner'], greens: [salad, tahiniSalad, broccoli, mushrooms], with: [rice, quinoa, sweetPotato], ...part('טופו צרוב', 195, 22, [food('טופו קשה', 150, 'גרם'), food('רוטב סויה', 1, 'כף')], 'לפרוס את הטופו, לצרוב משני הצדדים ולהוסיף רוטב סויה.') },
  { id: 'tuna', slots: ['lunch', 'dinner'], greens: COLD, with: [pita, bread, tortilla, potato], ...part('טונה', 165, 26, [food('טונה במים, מסוננת', 110, 'גרם'), food('שמן זית', 1, 'כפית'), food('לימון', 0.25, 'יחידה')], 'לסנן את הטונה ולתבל בשמן זית ובלימון.') },
  { id: 'pastrami', slots: ['lunch', 'dinner'], greens: COLD, with: [pita, bread, tortilla], ...part('פסטרמה הודו', 105, 18, [food('פסטרמה הודו', 100, 'גרם'), food('חרדל', 1, 'כפית')], 'לסדר את הפסטרמה עם החרדל.') },
];

const joined = (names) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} ו${names.at(-1)}` : names[0]);

function plate(base, slot, filling, greens) {
  const parts = [base, filling, greens].filter(Boolean);
  const sum = (key) => parts.reduce((total, row) => total + row[key], 0);
  const names = [...(filling?.name ?? []), ...greens.name];
  return {
    id: `plate:${base.id}:${names.join('+')}`, isPlate: true, name: `${base.name} עם ${joined(names)}`, meal_type: slot, tags: [],
    calories: sum('calories'), protein: sum('protein'), ingredients: parts.flatMap(({ ingredients }) => ingredients), steps: parts.map(({ step }) => step),
  };
}

export const platesFor = (slot) => BASES.filter(({ slots }) => slots.includes(slot))
  .flatMap((base) => [null, ...base.with].flatMap((filling) => base.greens.map((greens) => plate(base, slot, filling, greens))));
