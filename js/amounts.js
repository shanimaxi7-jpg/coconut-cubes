// Amounts in words: from "4 כפות" to "חמש כפות" is 1.25 times as much. No page code here.

const NUMBERS = {
  חצי: 0.5, רבע: 0.25, אחד: 1, אחת: 1, שני: 2, שתי: 2, שניים: 2, שתיים: 2, שלוש: 3, שלושה: 3, ארבע: 4, ארבעה: 4, חמש: 5, חמישה: 5,
  שש: 6, שישה: 6, שבע: 7, שבעה: 7, שמונה: 8, תשע: 9, תשעה: 9, עשר: 10, עשרה: 10, '½': 0.5, '¼': 0.25, '¾': 0.75,
};
export const ADDED = { וחצי: 0.5, ורבע: 0.25 };
const FINAL_LETTERS = { ך: 'כ', ם: 'מ', ן: 'נ', ף: 'פ', ץ: 'צ' };

export function readNumber(word) {
  if (word in NUMBERS) return NUMBERS[word];
  const [, top, bottom] = word.match(/^(\d+(?:\.\d+)?)(?:\/(\d+))?$/) ?? [];
  return top ? Number(top) / Number(bottom ?? 1) : null;
}

// One spoon and five spoons are the same unit
export const stem = (word) => word.replace(/(ים|ות|ה|ת)$/, '').replace(/[ךםןףץ]$/, (letter) => FINAL_LETTERS[letter]);

function parse(text) {
  const words = text.replace(/\(.*?\)/g, ' ').replace(/(^|\s)כ-(?=\S)/g, '$1').split(/\s+/).filter(Boolean);
  const unit = [];
  let count = null;
  let added = 0;
  for (const word of words) {
    const number = readNumber(word);
    if (word in ADDED) added += ADDED[word];
    else if (number === null) unit.push(stem(word));
    else if (count === null) count = number;
    else return null;
  }
  return words.length ? { count: (count ?? 1) + added, unit: unit.join(' ') } : null;
}

// How many times more the second amount is, or null when the words cannot be compared
export function timesMore(before, after) {
  const [a, b] = [parse(before), parse(after)];
  return a && b && a.unit === b.unit && a.count > 0 && b.count > 0 ? b.count / a.count : null;
}
