// How much is left of a dish whose portions are not counted, about. No page code here.
// The whole dish is measured in calories, by what went into it, because meals are logged in spoons, grams or
// pieces and always in calories. It is worked out again every time from the log, so correcting a meal corrects it.
//
// item.rest: { level: 'little' | 'much', calories, eaten }, what was answered when it was asked. calories is about how
// much was left then, and eaten is how much of the dish had been eaten by then.
import { productIn } from './groceries.js';
import { isDish } from './day-plan.js';
import { isFrozen } from './kitchen.js';
import { gramsIn, usesOfRecipe } from './stock.js';

// Calories in 100 grams, by the weight that is bought: raw meat, dry rice. What is not here has almost none.
const CALORIES = {
  ביצים: 145, בננות: 90, תפוחים: 52, 'תפוחי אדמה': 77, בטטות: 86, עגבניות: 18, מלפפונים: 15, גזרים: 41, גמבות: 30, בצלים: 40, קישואים: 17, אבוקדו: 160,
  לימונים: 29, מנגו: 60, חסה: 15, כרוב: 25, ברוקולי: 34, 'לחם מלא': 240, 'טונה במים': 110, 'עגבניות מרוסקות': 32, 'עגבניות שרי': 18, 'חזה עוף': 115, פרגית: 150,
  'הודו טחון': 150, 'בקר טחון': 180, 'פסטרמה הודו': 100, טופו: 125, תרד: 23, פטריות: 22, תותים: 32, אוכמניות: 57, 'פירות יער קפואים': 45, 'ירקות מוקפצים קפואים': 40,
  'משקה סויה': 34, 'יוגורט סויה': 45, 'יוגורט טבעי': 60, 'גבינה לבנה': 95, 'שמן זית': 880, 'שמן שומשום': 880, 'טחינה גולמית': 620, 'חמאת בוטנים': 600, 'חומוס מוכן': 230,
  מייפל: 260, סילאן: 280, דבש: 300, 'שוקולד מריר': 570, שקדים: 600, 'אגוזי מלך': 650, 'שיבולת שועל': 370, אורז: 350, 'אטריות אורז': 350, 'קוסקוס מלא': 350, קינואה: 370,
  'עדשים ירוקות': 340, 'עדשים כתומות': 345, 'פריכיות אורז': 380, 'טורטיות מקמח מלא': 300, 'פיתות מקמח מלא': 250, 'מלפפון חמוץ': 12,
};
// What goes into a pot and is not a product of the shopping list
const OTHERS = { products: [
  { match: ['מיונז'], calories: 680 }, { match: ['שמן'], calories: 880 }, { match: ['סוכר'], calories: 400 }, { match: ['קמח', 'פירורי לחם'], calories: 350 },
  { match: ['פסטה', 'ספגטי', 'פתיתים', 'קוסקוס', 'בורגול'], calories: 350 }, { match: ['אסאדו', 'צלי', 'בשר'], calories: 250 }, { match: ['עוף', 'כרעיים', 'שוקיים'], calories: 170 },
  { match: ['שעועית', 'גרגירי חומוס', 'אפונה', 'תירס'], calories: 100 }, { match: ['קרם קוקוס', 'חלב קוקוס'], calories: 190 },
] };
// "Some mayonnaise" is about a spoon
const SOME = 15;

// About how many calories are in the whole pot, or null when nothing in the text is known
export function caloriesOfRecipe(shop, text) {
  const total = text.split(/[,\n;+]|\.(?!\d)/).reduce((sum, part) => {
    const [use] = usesOfRecipe(shop, part);
    if (use) return sum + (use.grams * (CALORIES[use.name] ?? 0)) / 100;
    const other = productIn(OTHERS, part);
    return sum + (other ? ((gramsIn(part, other) ?? SOME) * other.calories) / 100 : 0);
  }, 0);
  return total > 0 ? total : null;
}

// Without a recipe a dish is taken as three portions like the first one, and a piece of meat as two
const PORTIONS = { cooked: 3, other: 2 };
const NEARLY = 0.25;

const isUncounted = (shop, item) => !(item.portions > 0) && !isFrozen(item) && isDish(shop, { ...item, kind: 'cooked' });

// The meals that were eaten from it, the last one first. In the same minute it is the one that was written last.
const mealsFrom = (item, history) => history.flatMap(({ food_log: log }) => [...log].reverse())
  .map((entry) => ({ id: entry.id, time: entry.time, calories: (entry.box?.id === item.id ? entry.items : entry.items.filter(({ box }) => box?.id === item.id)).reduce((sum, food) => sum + (food.calories ?? 0), 0) }))
  .filter(({ calories }) => calories > 0).sort((a, b) => b.time.localeCompare(a.time));

const sumOf = (list) => list.reduce((sum, { calories }) => sum + calories, 0);

// The meal after which it is time to ask if something is left, or null when there is no reason to ask:
// a quarter of the dish is left, or not more than the last portion.
export function mealToAskAfter(shop, item, history) {
  if (!isUncounted(shop, item)) return null;
  const meals = mealsFrom(item, history);
  if (!meals.length) return null;
  const eaten = sumOf(meals) - (item.rest?.eaten ?? 0);
  if (eaten <= 0) return null;
  const whole = item.rest?.calories ?? (item.recipe ? caloriesOfRecipe(shop, item.recipe) : null) ?? meals.at(-1).calories * (PORTIONS[item.kind] ?? PORTIONS.other);
  return whole - eaten <= Math.max(whole * NEARLY, meals[0].calories) ? meals[0].id : null;
}

export const isLittle = (item) => item.rest?.level === 'little';

// level: 'none', 'little' or 'much'
export function setLeft(kitchen, id, level, history) {
  const item = kitchen.items.find((other) => other.id === id);
  if (!item) return;
  if (level === 'none') { kitchen.items = kitchen.items.filter((other) => other !== item); return; }
  const meals = mealsFrom(item, history);
  // A little is asked about again after the next time, and a lot after two or three times
  item.rest = { level, calories: Math.round((meals[0]?.calories ?? 0) * (level === 'little' ? 0.5 : PORTIONS.cooked)), eaten: sumOf(meals) };
}
