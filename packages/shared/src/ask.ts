import type { ProjectCategory } from "./catalog";
import { CITY_ROWS } from "./cities.generated";
import type { City } from "./cities";

// Turns a plain sentence such as "I'm a developer in Los Angeles looking for
// work" into search filters. It is a small set of rules, not a language
// model: predictable, explainable, and nothing typed here leaves the server.

export type AskIntent = "work" | "hire";
export type ParsedAsk = {
  intent: AskIntent;
  city: City | null;
  category: ProjectCategory | null;
  skills: string[];
  /** Left-over words worth searching for when nothing else was understood. */
  keywords: string[];
};

const fold = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/ı/g, "i")
    .toLowerCase();

// First entry per folded name wins; rows are ordered by population.
const CITY_BY_NAME = new Map<string, City>();
for (const row of CITY_ROWS) {
  const key = fold(row[1]);
  if (!CITY_BY_NAME.has(key)) CITY_BY_NAME.set(key, { id: row[0], name: row[1], country: row[2], lat: row[3], lng: row[4] });
}

const CITY_ALIASES: Record<string, string> = {
  la: "los angeles",
  "l.a.": "los angeles",
  nyc: "new york city",
  "new york": "new york city",
  ny: "new york city",
  sf: "san francisco",
  bangalore: "bengaluru",
  bombay: "mumbai",
  saigon: "ho chi minh city",
  dc: "washington",
  "washington dc": "washington",
};

// City names that are also everyday English words. They only count after "in", "near" and the like.
const AMBIGUOUS = new Set([
  "nice", "reading", "bath", "mobile", "split", "male", "van", "most", "best", "tours", "orange", "work", "of",
  "bar", "pop", "deal", "sale", "union", "enterprise", "independence", "surprise", "young", "normal", "bari", "ica", "ny", "la", "dc", "sf",
]);
const PLACE_WORDS = new Set(["in", "near", "at", "around", "from", "to", "within", "based"]);

// Turkish place suffixes: "Adana'da", "İzmir'de", "Ankara'daki", "istanbulda".
const TR_SUFFIX = /(?:['’](?:d[ae]ki|t[ae]ki|d[ae]n|t[ae]n|d[ae]|t[ae]|[yn]?[ae]|[yn]?[ıiuü]n?))$/;
const TR_BARE_SUFFIX = /(?:d[ae]ki|t[ae]ki|d[ae]n|t[ae]n|d[ae]|t[ae])$/;

// Everyday Turkish words mapped to the English used in briefs, so a Turkish sentence can still match.
const TR_TERMS: Record<string, string> = {
  pasta: "pastry", pastaci: "pastry", firin: "bakery", firinci: "baker", asci: "chef", ascilik: "chef", sef: "chef",
  garson: "waiter", barista: "barista", fotografci: "photographer", fotograf: "photo", video: "video",
  muhasebe: "bookkeeping", muhasebeci: "bookkeeping", ogretmen: "tutor", egitmen: "tutor", ders: "lesson",
  kurye: "delivery", sofor: "driver", elektrikci: "electrician", tesisatci: "plumber", marangoz: "carpenter",
  terzi: "tailor", kuafor: "hair", berber: "barber", temizlik: "cleaning", rehber: "guide", tur: "tour",
  seramik: "ceramics", muzik: "music", ses: "audio", web: "web", site: "website", logo: "logo",
};

const CATEGORY_WORDS: [ProjectCategory, RegExp][] = [
  ["development", /\b(develop\w*|engineer\w*|programm\w*|coder?s?|coding|software|web ?dev\w*|front ?end|back ?end|full ?stack|devops|ios|android|yazilim\w*|gelistirici\w*|programci\w*|muhendis\w*)\b/],
  ["design", /\b(design\w*|ux|ui|illustrat\w*|brand\w*|logo|graphic\w*|tasarim\w*|grafik\w*|illustrator\w*)\b/],
  ["translation", /\b(translat\w*|locali[sz]\w*|interpret\w*|subtitl\w*|cevir\w*|tercum\w*|altyazi\w*)\b/],
  ["marketing", /\b(market\w*|seo|social media|growth|campaign\w*|ads?|advertis\w*|pazarlama\w*|reklam\w*|sosyal medya)\b/],
  ["writing", /\b(writ\w*|copywrit\w*|editor|editing|content|blog\w*|journalis\w*|yazar\w*|metin yaz\w*|icerik\w*)\b/],
  ["research", /\b(research\w*|analyst|analysis|survey\w*|interview\w*|arastirma\w*|analist\w*|anket\w*)\b/],
];

const SKILLS = [
  "React Native", "React", "Next.js", "Node.js", "TypeScript", "JavaScript", "Python", "PostgreSQL", "SQL", "Swift", "Kotlin",
  "Android", "iOS", "Flutter", "PHP", "WordPress", "WooCommerce", "Shopify", "Webflow", "Figma", "Photoshop", "Illustrator",
  "C++", "Rust", "Go", "Java", "Django", "Vue", "Angular", "CSS", "Branding", "Copywriting", "SEO", "Pixel art",
];

const STOP = new Set([
  "i", "im", "i'm", "am", "a", "an", "the", "and", "or", "for", "to", "of", "in", "at", "on", "near", "around", "from", "with",
  "looking", "look", "find", "finding", "search", "searching", "want", "wants", "need", "needs", "seeking", "seek", "me", "my",
  "job", "jobs", "work", "works", "working", "gig", "gigs", "project", "projects", "hire", "hiring", "some", "someone", "who",
  "can", "is", "are", "that", "this", "please", "show", "any", "there", "based", "freelance", "freelancer", "remote", "new", "within",
  // Turkish
  "ve", "veya", "bir", "ben", "bana", "icin", "ile", "is", "isi", "isler", "ariyorum", "ariyoruz", "ariyor", "bul", "bulmak", "istiyorum",
  "lazim", "var", "ihtiyacim", "calismak", "calisiyorum", "ustasi", "ustasiyim", "usta", "ustayim", "yakin", "yakininda", "civari", "bolgesinde",
]);

function findCityIn(original: string): { city: City; words: number; start: number } | null {
  const rawWords = original.split(/[\s,;!?]+/).filter(Boolean);
  const words = rawWords.map((word) => fold(word.replace(TR_SUFFIX, "").replace(/[.'’]+$/g, "").replace(/^['’]+/, "")));
  // A suffix after an apostrophe ("Adana'da") marks a place as surely as "in" does.
  const marked = rawWords.map((word) => TR_SUFFIX.test(word));
  let best: { city: City; words: number; start: number; score: number } | null = null;
  for (let start = 0; start < words.length; start++) {
    for (let length = Math.min(4, words.length - start); length >= 1; length--) {
      let name = words.slice(start, start + length).join(" ");
      name = CITY_ALIASES[name] ?? name;
      let city = CITY_BY_NAME.get(name);
      let bare = false;
      // "istanbulda", written without the apostrophe.
      if (!city && length === 1 && name.length > 5 && TR_BARE_SUFFIX.test(name)) {
        city = CITY_BY_NAME.get(name.replace(TR_BARE_SUFFIX, ""));
        bare = Boolean(city);
      }
      if (!city) continue;
      const original1 = rawWords[start] ?? "";
      const afterPlaceWord = (start > 0 && PLACE_WORDS.has(words[start - 1] ?? "")) || Boolean(marked[start + length - 1]) || bare;
      const capitalised = /^\p{Lu}/u.test(original1);
      const raw = words.slice(start, start + length).join(" ");
      if (!afterPlaceWord && (AMBIGUOUS.has(raw) || (length === 1 && raw.length < 4 && !capitalised))) continue;
      const score = length * 10 + (afterPlaceWord ? 8 : 0) + (capitalised ? 3 : 0);
      if (!best || score > best.score) best = { city, words: length, start, score };
      break;
    }
  }
  return best;
}

export function parseAsk(input: string): ParsedAsk {
  const original = input.trim().slice(0, 200);
  const text = fold(original);
  const found = findCityIn(original);

  const wantsWork =
    /\b(looking for|find|need|want|seeking|search\w* for)\s+(a |some |any |new |remote |freelance )*(job|jobs|work|gig|gigs|project|projects|client|clients)\b/.test(text) ||
    /\b(i am|i'm|im|as)\s+an?\b/.test(text) ||
    /\b(jobs?|gigs?|open work|find work)\b/.test(text) ||
    // Turkish: "iş arıyorum", "çalışmak istiyorum", "…ustasıyım", "…geliştiriciyim".
    /\bis (ariyorum|bakiyorum|bulmak)\b/.test(text) ||
    /\bcalismak ist/.test(text) ||
    /\w+(yim|yum|iyim|uyum|ciyim|cuyum)\b/.test(text);
  const wantsHire =
    /\b(hire|hiring|recruit\w*)\b/.test(text) ||
    /\b(lazim|ihtiyacim var|ise almak|tutmak istiyorum)\b/.test(text) ||
    /\b\w+ (ariyorum|ariyoruz)\b/.test(text) ||
    /\b(looking for|find|need|want|seeking)\s+(me )?(a|an|some|someone)\b/.test(text);
  const intent: AskIntent = wantsWork ? "work" : wantsHire ? "hire" : "work";

  let category: ProjectCategory | null = null;
  for (const [candidate, pattern] of CATEGORY_WORDS) {
    if (pattern.test(text)) {
      category = candidate;
      break;
    }
  }

  const skills = SKILLS.filter((skill) => {
    const needle = fold(skill).replace(/[.+]/g, "\\$&");
    return new RegExp(`(^|[^a-z0-9])${needle}([^a-z0-9+]|$)`).test(text);
  });
  // "React Native" also matches "React"; keep the more specific one.
  const specific = skills.filter((skill) => !skills.some((other) => other !== skill && other.startsWith(`${skill} `)));

  const cityWords = new Set<string>();
  if (found) {
    const rawWords = original.split(/[\s,;!?]+/).filter(Boolean);
    for (const word of rawWords.slice(found.start, found.start + found.words)) {
      const folded = fold(word.replace(TR_SUFFIX, "").replace(/[.'’]+$/g, ""));
      cityWords.add(folded);
      cityWords.add(folded.replace(TR_BARE_SUFFIX, ""));
    }
  }
  const keywords =
    category || specific.length > 0
      ? []
      : text
          .split(/[^a-z0-9+#.]+/)
          // Keep dots inside words such as "node.js", but not at the end of a sentence.
          .map((word) => word.replace(/^\.+|\.+$/g, ""))
          .map((word) => word.replace(TR_BARE_SUFFIX, (suffix) => (word.length - suffix.length > 4 ? "" : suffix)))
          .filter((word) => word.length > 2 && !STOP.has(word) && !cityWords.has(word))
          .map((word) => TR_TERMS[word] ?? word)
          .slice(0, 4);

  return { intent, city: found?.city ?? null, category, skills: specific, keywords };
}
