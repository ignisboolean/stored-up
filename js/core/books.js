// The 66 books of the Protestant canon with chapter counts and common
// abbreviations. Aliases are written as lookup keys: lowercase, no spaces or
// periods, with a leading ordinal already reduced to a digit ("1cor").

export const BOOKS = [
  ['Genesis', 50, ['gen', 'ge', 'gn']],
  ['Exodus', 40, ['exod', 'exo', 'ex']],
  ['Leviticus', 27, ['lev', 'le', 'lv']],
  ['Numbers', 36, ['num', 'nu', 'nm', 'nb']],
  ['Deuteronomy', 34, ['deut', 'deu', 'de', 'dt']],
  ['Joshua', 24, ['josh', 'jos', 'jsh']],
  ['Judges', 21, ['judg', 'jdg', 'jg', 'jdgs']],
  ['Ruth', 4, ['ru', 'rth']],
  ['1 Samuel', 31, ['1sam', '1sa', '1sm', '1s']],
  ['2 Samuel', 24, ['2sam', '2sa', '2sm', '2s']],
  ['1 Kings', 22, ['1kgs', '1kg', '1ki', '1kin', '1k']],
  ['2 Kings', 25, ['2kgs', '2kg', '2ki', '2kin', '2k']],
  ['1 Chronicles', 29, ['1chr', '1ch', '1chron']],
  ['2 Chronicles', 36, ['2chr', '2ch', '2chron']],
  ['Ezra', 10, ['ezr']],
  ['Nehemiah', 13, ['neh', 'ne']],
  ['Esther', 10, ['esth', 'est', 'es']],
  ['Job', 42, ['jb']],
  ['Psalms', 150, ['ps', 'psa', 'psalm', 'pss', 'psm', 'pslm']],
  ['Proverbs', 31, ['prov', 'pro', 'prv', 'pr']],
  ['Ecclesiastes', 12, ['eccl', 'eccles', 'ecc', 'ec', 'qoh']],
  ['Song of Solomon', 8, ['song', 'songofsongs', 'sos', 'so', 'songs', 'canticles', 'cant', 'sg', 'songofsol']],
  ['Isaiah', 66, ['isa', 'is']],
  ['Jeremiah', 52, ['jer', 'je', 'jr']],
  ['Lamentations', 5, ['lam', 'la']],
  ['Ezekiel', 48, ['ezek', 'eze', 'ezk']],
  ['Daniel', 12, ['dan', 'da', 'dn']],
  ['Hosea', 14, ['hos', 'ho']],
  ['Joel', 3, ['jl']],
  ['Amos', 9, ['am']],
  ['Obadiah', 1, ['obad', 'ob']],
  ['Jonah', 4, ['jon', 'jnh']],
  ['Micah', 7, ['mic', 'mc']],
  ['Nahum', 3, ['nah', 'na']],
  ['Habakkuk', 3, ['hab', 'hb']],
  ['Zephaniah', 3, ['zeph', 'zep', 'zp']],
  ['Haggai', 2, ['hag', 'hg']],
  ['Zechariah', 14, ['zech', 'zec', 'zc']],
  ['Malachi', 4, ['mal', 'ml']],
  ['Matthew', 28, ['matt', 'mat', 'mt']],
  ['Mark', 16, ['mk', 'mrk', 'mar']],
  ['Luke', 24, ['lk', 'luk']],
  ['John', 21, ['jn', 'jhn', 'joh']],
  ['Acts', 28, ['ac', 'act', 'actsoftheapostles']],
  ['Romans', 16, ['rom', 'ro', 'rm']],
  ['1 Corinthians', 16, ['1cor', '1co']],
  ['2 Corinthians', 13, ['2cor', '2co']],
  ['Galatians', 6, ['gal', 'ga']],
  ['Ephesians', 6, ['eph', 'ephes']],
  ['Philippians', 4, ['phil', 'php', 'pp', 'philip']],
  ['Colossians', 4, ['col']],
  ['1 Thessalonians', 5, ['1thess', '1thes', '1th']],
  ['2 Thessalonians', 3, ['2thess', '2thes', '2th']],
  ['1 Timothy', 6, ['1tim', '1ti']],
  ['2 Timothy', 4, ['2tim', '2ti']],
  ['Titus', 3, ['tit', 'ti']],
  ['Philemon', 1, ['philem', 'phlm', 'phm']],
  ['Hebrews', 13, ['heb']],
  ['James', 5, ['jas', 'jam', 'jm']],
  ['1 Peter', 5, ['1pet', '1pe', '1pt', '1p']],
  ['2 Peter', 3, ['2pet', '2pe', '2pt', '2p']],
  ['1 John', 5, ['1jn', '1jhn', '1joh', '1jo', '1j']],
  ['2 John', 1, ['2jn', '2jhn', '2joh', '2jo', '2j']],
  ['3 John', 1, ['3jn', '3jhn', '3joh', '3jo', '3j']],
  ['Jude', 1, ['jd']],
  ['Revelation', 22, ['rev', 're', 'rv', 'revelations', 'apocalypse', 'therevelation']],
].map(([name, chapters, aliases], index) => ({
  name,
  chapters,
  aliases,
  index,
  testament: index < 39 ? 'OT' : 'NT',
  key: bookKeyRaw(name),
}));

function bookKeyRaw(s) {
  return s.toLowerCase().replace(/[^a-z0-9]/g, '');
}

const ORDINAL_PREFIX = [
  [/^(?:1st|first|one|1)\s*/, '1'],
  [/^(?:2nd|second|two|2)\s*/, '2'],
  [/^(?:3rd|third|three|3)\s*/, '3'],
];

/**
 * Turn a written or spoken book name into a lookup key:
 * "1st Corinthians" -> "1corinthians", "First John" -> "1john", "II Kings" -> "2kings".
 */
export function bookKey(s) {
  let t = String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\./g, ' ').trim();
  t = t.replace(/\s+/g, ' ');
  // Roman numerals first ("iii " before "ii " before "i ").
  if (/^iii\s/.test(t)) t = '3' + t.slice(4);
  else if (/^ii\s/.test(t)) t = '2' + t.slice(3);
  else if (/^i\s/.test(t)) t = '1' + t.slice(2);
  else {
    for (const [re, digit] of ORDINAL_PREFIX) {
      if (re.test(t)) {
        const rest = t.replace(re, '');
        if (rest && /^[a-z]/.test(rest)) {
          t = digit + rest;
        }
        break;
      }
    }
  }
  return t.replace(/[^a-z0-9]/g, '');
}

const EXACT = new Map();
for (const b of BOOKS) {
  EXACT.set(b.key, b);
  for (const a of b.aliases) EXACT.set(a, b);
}

/**
 * Find a book by name/abbreviation. Exact names and aliases win; otherwise a
 * unique prefix (3+ characters) of a book's full name matches ("Ephes" -> Ephesians).
 * Returns the book object or null (unknown or ambiguous).
 */
export function findBook(s) {
  const key = bookKey(s);
  if (!key || /^\d+$/.test(key)) return null;
  if (EXACT.has(key)) return EXACT.get(key);
  const letters = key.replace(/^\d/, '');
  if (letters.length < 3) return null;
  const matches = BOOKS.filter((b) => b.key.startsWith(key));
  return matches.length === 1 ? matches[0] : null;
}

export function bookByName(name) {
  return BOOKS.find((b) => b.name === name) || null;
}

/** The name used inside a reference ("Psalm 23:1", not "Psalms 23:1"). */
export function refBookName(name) {
  return name === 'Psalms' ? 'Psalm' : name;
}
