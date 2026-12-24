// Which picture in images/food fits a food, by its name. No page code here.

const COOKED = {
  meatballs: ['קציצ'], soup: ['מרק'], 'tuna-salad': ['טונה'], 'cooked-chicken': ['עוף', 'פרגי'], 'tofu-stir-fry': ['טופו'],
  'cooked-vegetables': ['ירקות'], eggs: ['ביצים', 'ביצה'], bread: ['לחם'],
};
const RAW = { chicken: 'raw-chicken', ground: 'raw-ground', fish: 'raw-fish' };

// The longest words that the name begins with decide, so rice cakes are not rice
const PRODUCTS = {
  eggs: ['ביצים', 'ביצה'], yogurt: ['יוגורט'], cheese: ['גבינה צהובה'], cottage: ['קוטג׳', "קוטג'"], mozzarella: ['מוצרלה'], 'white-cheese': ['גבינה לבנה'], hummus: ['חומוס'], tofu: ['טופו'],
  'coconut-water': ['מי קוקוס'],
  milk: ['חלב', 'משקה סויה', 'משקה אורז', 'חלב סויה'], 'almond-milk': ['משקה שקדים', 'חלב שקדים'],
  'raw-chicken': ['חזה עוף', 'עוף', 'פרגית', 'פרגיות'], 'raw-ground': ['בקר טחון', 'הודו טחון', 'בשר טחון', 'עוף טחון'], 'raw-fish': ['דג'], salmon: ['סלמון'],
  bread: ['לחם'], pita: ['פיתה', 'פיתות'], tortillas: ['טורטייה', 'טורטיה', 'טורטיות'], crackers: ['קרקר', 'קרקרים'], 'rice-cakes': ['פריכיות'],
  rice: ['אורז'], oats: ['שיבולת שועל'], 'orange-lentils': ['עדשים כתומות'], chickpeas: ['גרגירי חומוס', 'גרגרי חומוס'], pasta: ['פסטה'], spaghetti: ['ספגטי'],
  quinoa: ['קינואה'], couscous: ['קוסקוס'], 'white-beans': ['שעועית לבנה'], tuna: ['טונה'], corn: ['תירס'], peas: ['אפונה'], 'red-beans': ['שעועית אדומה'], 'canned-tomatoes': ['עגבניות מרוסקות'], olives: ['זיתים'],
  oil: ['שמן'], 'soy-sauce': ['רוטב סויה'], balsamic: ['חומץ בלסמי', 'בלסמי'], tahini: ['טחינה'], 'peanut-butter': ['חמאת בוטנים'], jam: ['ריבה', 'ריבת'], honey: ['דבש'],
  nuts: ['שקדים', 'אגוזים', 'קשיו'], walnuts: ['אגוזי מלך'], flaxseed: ['זרעי פשתן', 'פשתן'], chia: ['צ׳יה', "צ'יה", 'זרעי צ׳יה', "זרעי צ'יה"],
  'sunflower-seeds': ['גרעיני חמנייה', 'גרעיני חמניה'], 'pumpkin-seeds': ['גרעיני דלעת'],
  'sweet-potatoes': ['בטטה', 'בטטות'], potatoes: ['תפוח אדמה', 'תפוחי אדמה'], carrots: ['גזר', 'גזרים'], onions: ['בצל', 'בצלים'], garlic: ['שום'],
  tomatoes: ['עגבנייה', 'עגבניה', 'עגבניות'], cucumbers: ['מלפפון', 'מלפפונים'], 'red-pepper': ['גמבה', 'גמבות', 'פלפל אדום'], lettuce: ['חסה'], broccoli: ['ברוקולי'],
  avocado: ['אבוקדו'], apples: ['תפוח', 'תפוחים', 'תפוח עץ'], bananas: ['בננה', 'בננות'], lemons: ['לימון', 'לימונים'], oranges: ['תפוז', 'תפוזים'],
  berries: ['פירות יער'], mango: ['מנגו'], spinach: ['תרד'], 'mixed-vegetables': ['ירקות'], 'green-beans': ['שעועית ירוקה'],
};
// These begin like a product above and look different
const NO_PICTURE = ['בצל ירוק', 'מלפפון חמוץ', 'מלפפונים חמוצים', 'חומוס יבש', 'תפוח עץ מיובש', 'חלב קוקוס'];

// How the meals of the menu begin. null: no picture is better than a wrong one.
const MEALS = {
  'חביתה': 'omelette', 'חביתת': 'omelette', 'סלט': 'salad', 'סלט טונה': 'tuna-salad', 'סלט פירות': null, 'גלידת בננה': 'bananas', 'שקשוקה': 'eggs', 'שיבולת שועל': 'oats', 'דייסת שיבולת שועל': 'oats', 'קערת יוגורט': 'yogurt', 'יוגורט': 'yogurt',
  'טוסט אבוקדו': 'avocado', 'טוסט עם אבוקדו': 'avocado', 'טוסט עם חמאת בוטנים': 'peanut-butter', 'טוסט עם טחינה': 'tahini',
  'טופו מקושקש': 'tofu', 'קערת קינואה': 'quinoa', 'אורז מוקפץ': 'tofu-stir-fry', 'אטריות אורז מוקפצות עם טופו': 'tofu-stir-fry',
  'חומוס': 'hummus', 'כריך': 'bread', 'טורטייה': 'tortillas', 'תפוח אדמה': 'potatoes', 'תבשיל': 'soup', 'שווארמה': 'cooked-chicken', 'שניצל': null,
};

const SHAKES = [['green-smoothie', /ירוק|תרד/], ['chocolate-smoothie', /שוקו|קקאו/], ['berry-smoothie', /תות|פירות יער|אוכמני/]];
const DRINKS = [['cappuccino', /קפה|קפוצ|לאטה/], ['coconut-water', /קוקוס/]];

const file = (name) => `images/food/${name}.webp`;

// In the cupboard: null when nothing fits
export function groceryPicture(name) {
  const starts = (start) => name === start || name.startsWith(`${start} `);
  if (NO_PICTURE.some(starts)) return null;
  let best = null;
  for (const [picture, words] of Object.entries(PRODUCTS)) {
    for (const start of words) if (starts(start) && start.length > (best?.length ?? 0)) best = { picture, length: start.length };
  }
  return best && file(best.picture);
}

// The main food is one of the first two words: rice with chicken is not a picture of chicken
function dishPicture(name) {
  for (const word of name.split(/\s+/).slice(0, 2)) {
    const found = Object.entries(COOKED).find(([, starts]) => starts.some((start) => word.startsWith(start)));
    if (found) return file(found[0]);
  }
  return null;
}

function firstMatch(list, name) {
  const found = list.find(([, words]) => words.test(name));
  return found ? file(found[0]) : null;
}

export const drinkPicture = (name) => (name.startsWith('שייק') ? firstMatch(SHAKES, name) : firstMatch(DRINKS, name));

// Beside a meal: null when nothing fits. Food on a plate is never shown raw.
export function mealPicture(name) {
  if (name.startsWith('שייק')) return firstMatch(SHAKES, name);
  const start = Object.keys(MEALS).filter((words) => name === words || (name.startsWith(words) && ' ,:'.includes(name[words.length]))).sort((a, b) => b.length - a.length)[0];
  if (start) return MEALS[start] && file(MEALS[start]);
  const picture = dishPicture(name) ?? groceryPicture(name);
  return picture?.includes('/raw-') ? null : picture;
}

// In the fridge and the freezer: a closed container when nothing fits
export function boxPicture({ name, kind }) {
  const picture = kind === 'cooked' ? dishPicture(name) : groceryPicture(name) ?? (RAW[kind] && file(RAW[kind]));
  return picture ?? file('container');
}
