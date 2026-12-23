// Which picture in images/food fits a food, by its name. No page code here.

const COOKED = {
  meatballs: ['קציצ'], soup: ['מרק'], 'tuna-salad': ['טונה'], 'cooked-chicken': ['עוף', 'פרגי'], 'tofu-stir-fry': ['טופו'],
  'cooked-vegetables': ['ירקות'], eggs: ['ביצים', 'ביצה'], bread: ['לחם'],
};
const RAW = { chicken: 'raw-chicken', ground: 'raw-ground', fish: 'raw-fish' };

// The longest words that the name begins with decide, so rice cakes are not rice
const PRODUCTS = {
  eggs: ['ביצים', 'ביצה'], yogurt: ['יוגורט'], cheese: ['גבינה צהובה'], cottage: ['קוטג׳', "קוטג'"], hummus: ['חומוס'], tofu: ['טופו'],
  milk: ['חלב', 'משקה סויה', 'משקה אורז', 'חלב סויה'], 'almond-milk': ['משקה שקדים', 'חלב שקדים'],
  'raw-chicken': ['חזה עוף', 'עוף', 'פרגית', 'פרגיות'], 'raw-ground': ['בקר טחון', 'הודו טחון', 'בשר טחון', 'עוף טחון'], 'raw-fish': ['דג'], salmon: ['סלמון'],
  bread: ['לחם'], pita: ['פיתה', 'פיתות'], tortillas: ['טורטייה', 'טורטיה', 'טורטיות'], crackers: ['קרקר', 'קרקרים'], 'rice-cakes': ['פריכיות'],
  rice: ['אורז'], oats: ['שיבולת שועל'], 'orange-lentils': ['עדשים כתומות'], chickpeas: ['גרגירי חומוס', 'גרגרי חומוס'], pasta: ['פסטה'], spaghetti: ['ספגטי'],
  tuna: ['טונה'], corn: ['תירס'], peas: ['אפונה'], 'red-beans': ['שעועית אדומה'], 'canned-tomatoes': ['עגבניות מרוסקות'], olives: ['זיתים'],
  oil: ['שמן'], 'soy-sauce': ['רוטב סויה'], 'peanut-butter': ['חמאת בוטנים'], jam: ['ריבה', 'ריבת'], honey: ['דבש'],
  nuts: ['שקדים', 'אגוזים', 'קשיו'], walnuts: ['אגוזי מלך'], chia: ['צ׳יה', "צ'יה", 'זרעי צ׳יה', "זרעי צ'יה"],
  'sunflower-seeds': ['גרעיני חמנייה', 'גרעיני חמניה'], 'pumpkin-seeds': ['גרעיני דלעת'],
  'sweet-potatoes': ['בטטה', 'בטטות'], potatoes: ['תפוח אדמה', 'תפוחי אדמה'], carrots: ['גזר', 'גזרים'], onions: ['בצל', 'בצלים'], garlic: ['שום'],
  tomatoes: ['עגבנייה', 'עגבניה', 'עגבניות'], cucumbers: ['מלפפון', 'מלפפונים'], 'red-pepper': ['גמבה', 'גמבות', 'פלפל אדום'], lettuce: ['חסה'], broccoli: ['ברוקולי'],
  avocado: ['אבוקדו'], apples: ['תפוח', 'תפוחים', 'תפוח עץ'], bananas: ['בננה', 'בננות'], lemons: ['לימון', 'לימונים'], oranges: ['תפוז', 'תפוזים'],
  berries: ['פירות יער'], mango: ['מנגו'], spinach: ['תרד'], 'mixed-vegetables': ['ירקות'], 'green-beans': ['שעועית ירוקה'],
};
// These begin like a product above and look different
const NO_PICTURE = ['בצל ירוק', 'מלפפון חמוץ', 'מלפפונים חמוצים', 'חומוס יבש', 'תפוח עץ מיובש', 'חלב קוקוס'];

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

// In the fridge and the freezer: a closed container when nothing fits
export function boxPicture({ name, kind }) {
  const picture = kind === 'cooked' ? dishPicture(name) : groceryPicture(name) ?? (RAW[kind] && file(RAW[kind]));
  return picture ?? file('container');
}
