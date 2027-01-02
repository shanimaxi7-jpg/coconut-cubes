// Which picture in images/food fits a food, by its name. No page code here.

const COOKED = {
  schnitzel: ['שניצל'], majadra: ["מג'דרה", 'מג׳דרה'], meatballs: ['קציצ'], soup: ['מרק'], 'tuna-salad': ['טונה'], 'cooked-chicken': ['עוף', 'פרגי'], 'tofu-stir-fry': ['טופו'],
  'cooked-vegetables': ['ירקות'], eggs: ['ביצים', 'ביצה'], bread: ['לחם'],
  asado: ['אסאדו', 'שפונדרה'],
};
// Rice with meat and carrots: a dish with many spellings
const OSHPLAV = /(^|\s)(או?ש[ -]?פל(או|ואו|אב|וב|ו)|פלאו|פלוב|(חמין|אורז) בוכרי)(\s|,|$)/;
const RAW = { chicken: 'raw-chicken', ground: 'raw-ground', fish: 'raw-fish' };

// The longest words that the name begins with decide, so rice cakes are not rice
const PRODUCTS = {
  eggs: ['ביצים', 'ביצה'], yogurt: ['יוגורט'], cheese: ['גבינה צהובה'], cottage: ['קוטג׳', "קוטג'"], mozzarella: ['מוצרלה'], 'white-cheese': ['גבינה לבנה'], hummus: ['חומוס'], tofu: ['טופו'],
  'coconut-water': ['מי קוקוס'],
  milk: ['חלב', 'משקה סויה', 'משקה אורז', 'חלב סויה'], 'almond-milk': ['משקה שקדים', 'חלב שקדים'],
  'raw-chicken': ['חזה עוף', 'עוף', 'פרגית', 'פרגיות'], 'raw-ground': ['בקר טחון', 'הודו טחון', 'בשר טחון', 'עוף טחון'], 'raw-fish': ['דג'], salmon: ['סלמון'],
  bread: ['לחם'], pita: ['פיתה', 'פיתות'], tortillas: ['טורטייה', 'טורטיה', 'טורטיות'], crackers: ['קרקר', 'קרקרים'], 'rice-cakes': ['פריכיות', 'פריכית'],
  rice: ['אורז'], 'brown-rice': ['אורז מלא', 'אורז חום'], noodles: ['נודלס', 'אטריות'], ptitim: ['פתיתים'], 'pearl-barley': ['גריסי פנינה', 'גריסים'], 'black-lentils': ['עדשים שחורות'], 'soup-croutons': ['שקדי מרק'], 'fabric-softener': ['מרכך כביסה', 'מרכך'],
  oats: ['שיבולת שועל'], 'orange-lentils': ['עדשים כתומות'], chickpeas: ['חומוס משומר', 'גרגירי חומוס', 'גרגרי חומוס'], pasta: ['פסטה'], spaghetti: ['ספגטי'],
  quinoa: ['קינואה'], couscous: ['קוסקוס'], 'white-beans': ['שעועית לבנה'], tuna: ['טונה'], corn: ['תירס'], peas: ['אפונה'], 'red-beans': ['שעועית אדומה'], 'canned-tomatoes': ['עגבניות מרוסקות'], olives: ['זיתים'],
  mustard: ['חרדל'], 'date-syrup': ['סילאן'], salt: ['מלח'], spirulina: ['ספירולינה'], cocoa: ['קקאו'], 'dark-chocolate': ['שוקולד', 'שוקולד מריר'], mayonnaise: ['מיונז'],
  teriyaki: ['רוטב טריאקי', 'טריאקי'], 'chili-sauce': ['רוטב צ׳ילי', "רוטב צ'ילי", 'צ׳ילי מתוק', "צ'ילי מתוק"], 'soup-powder': ['אבקת מרק'], pickles: ['מלפפון חמוץ', 'מלפפונים חמוצים'],
  'green-lentils': ['עדשים ירוקות'], 'soy-pudding': ['מעדן'], pastrami: ['פסטרמה'], maple: ['מייפל', 'סירופ מייפל'], 'rice-noodles': ['אטריות אורז'],
  spices: ['תבלין', 'תבלינים', 'פלפל שחור', 'פפריקה', 'כמון', 'כורכום', 'קינמון'],
  oil: ['שמן'], 'sesame-oil': ['שמן שומשום'], 'soy-sauce': ['רוטב סויה'], balsamic: ['חומץ בלסמי', 'בלסמי'], tahini: ['טחינה'], 'peanut-butter': ['חמאת בוטנים'], jam: ['ריבה', 'ריבת'], honey: ['דבש'],
  nuts: ['אגוזים', 'קשיו'], almonds: ['שקדים'], walnuts: ['אגוזי מלך'], flaxseed: ['זרעי פשתן', 'פשתן'], chia: ['צ׳יה', "צ'יה", 'זרעי צ׳יה', "זרעי צ'יה"],
  'sunflower-seeds': ['גרעיני חמנייה', 'גרעיני חמניה'], 'pumpkin-seeds': ['גרעיני דלעת'],
  'sweet-potatoes': ['בטטה', 'בטטות'], potatoes: ['תפוח אדמה', 'תפוחי אדמה'], carrots: ['גזר', 'גזרים'], 'carrot-sticks': ['גזר חתוך', 'גזרים חתוכים', 'גזר לרצועות'], onions: ['בצל', 'בצלים'], garlic: ['שום'],
  tomatoes: ['עגבנייה', 'עגבניה', 'עגבניות'], cucumbers: ['מלפפון', 'מלפפונים'], 'red-pepper': ['גמבה', 'גמבות', 'פלפל אדום'], lettuce: ['חסה'], broccoli: ['ברוקולי'],
  zucchini: ['קישוא', 'קישואים'], mushrooms: ['פטריות', 'שמפיניון'], cabbage: ['כרוב'], 'green-onions': ['בצל ירוק'], 'cherry-tomatoes': ['עגבניות שרי'],
  strawberries: ['תות', 'תותים', 'תות שדה'], blueberries: ['אוכמניות'], 'half-lemon': ['חצי לימון'],
  avocado: ['אבוקדו'], apples: ['תפוח', 'תפוחים', 'תפוח עץ'], bananas: ['בננה', 'בננות'], lemons: ['לימון', 'לימונים'], oranges: ['תפוז', 'תפוזים'],
  berries: ['פירות יער'], mango: ['מנגו'], spinach: ['תרד'], 'mixed-vegetables': ['ירקות'], 'green-beans': ['שעועית ירוקה'],
};
// These begin like a product above and look different
const NO_PICTURE = ['חומוס יבש', 'תפוח עץ מיובש', 'חלב קוקוס'];

// How the meals of the menu begin. null: no picture is better than a wrong one.
const MEALS = {
  // No picture that fits these two, and the cucumber next to them would be the wrong one
  'סטייק': 'container', 'צלי': 'container',
  'שקדי מרק': 'soup-croutons',
  'חביתה': 'omelette', 'חביתת': 'omelette', 'סלט': 'salad', 'סלט טונה': 'tuna-salad', 'סלט פירות': null, 'גלידת בננה': 'bananas', 'שקשוקה': 'eggs', 'שיבולת שועל': 'oats', 'דייסת שיבולת שועל': 'oats', 'קערת יוגורט': 'yogurt', 'יוגורט': 'yogurt',
  'טוסט אבוקדו': 'avocado', 'טוסט עם אבוקדו': 'avocado', 'טוסט עם חמאת בוטנים': 'peanut-butter', 'טוסט עם טחינה': 'tahini',
  'טופו מקושקש': 'tofu', 'קערת קינואה': 'quinoa', 'אורז מוקפץ': 'tofu-stir-fry', 'אטריות אורז מוקפצות עם טופו': 'tofu-stir-fry',
  'חומוס': 'hummus', 'כריך': 'bread', 'טוסט': 'bread', 'סנדוויץ': 'bread', 'סנדוויץ׳': 'bread', "סנדוויץ'": 'bread', 'סנדוויצ׳': 'bread', "סנדוויצ'": 'bread', 'סנדביץ': 'bread', 'טורטייה': 'tortillas', 'תפוח אדמה': 'potatoes', 'תבשיל': 'soup', 'שווארמה': 'cooked-chicken', 'שניצל': 'schnitzel', "מג'דרה": 'majadra', 'מג׳דרה': 'majadra', 'עוגיות בננה': 'banana-cookies', 'טופו צרוב': 'tofu', 'ירקות חתוכים': 'salad', 'גזר ומלפפון': 'carrots',
};

const SHAKES = [['green-smoothie', /ירוק|תרד/], ['chocolate-smoothie', /שוקו|קקאו/], ['berry-smoothie', /תות|פירות יער|אוכמני/]];
const DRINKS = [['cappuccino', /קפה|קפוצ|לאטה/], ['coconut-water', /קוקוס/]];

const file = (name) => `images/food/${name}.webp`;

// How much or what it came in, before the food itself: 2 onions, a bag of carrots
const PACKAGE = /^((\d+|שקית|שקיות|קופסת|קופסאת|קופסה|קופסאות|חבילת|חבילות|צנצנת|בקבוק) +(של +)?)+/;

// In the cupboard: null when nothing fits
export function groceryPicture(fullName) {
  const name = fullName.replace(PACKAGE, '');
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
  if (OSHPLAV.test(name)) return file('oshplav');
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
  if (/שייק|סמודי/.test(name)) return firstMatch(SHAKES, name) ?? file('berry-smoothie');
  const start = Object.keys(MEALS).filter((words) => name === words || (name.startsWith(words) && ' ,:'.includes(name[words.length]))).sort((a, b) => b.length - a.length)[0];
  if (start) return MEALS[start] && file(MEALS[start]);
  const picture = dishPicture(name) ?? groceryPicture(name);
  return picture?.includes('/raw-') ? null : picture;
}

// Beside what was really eaten: a shake first, and otherwise the first food that has a picture
export function eatenPicture(names) {
  const clean = names.map((name) => name.replace(/[\u200e\u200f]/g, '').trim());
  const shake = clean.find((name) => /שייק|סמודי/.test(name));
  return shake ? mealPicture(shake) : clean.map(mealPicture).find(Boolean) ?? null;
}

// In the fridge and the freezer: a closed container when nothing fits
export function boxPicture({ name, kind }) {
  const picture = kind === 'cooked' ? dishPicture(name) ?? (/^(חצי לימון|מלפפון חמוץ|מלפפונים חמוצים)/.test(name) ? groceryPicture(name) : null) : groceryPicture(name) ?? (RAW[kind] && file(RAW[kind]));
  return picture ?? file('container');
}
