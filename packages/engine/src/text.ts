/**
 * Tokenisation for local text analysis.
 *
 * Kept multilingual: Devanagari, Tamil and other scripts are tokenised as
 * letters rather than stripped to ASCII, so Hindi text is not silently emptied
 * before it reaches a statistic.
 */

const STOPWORDS = new Set(
  `a about above after again against all am an and any are aren't as at be because been before being below
  between both but by can cannot could couldn't did didn't do does doesn't doing don't down during each few for
  from further had hadn't has hasn't have haven't having he her here hers herself him himself his how i i'm if in
  into is isn't it it's its itself just let's me more most mustn't my myself no nor not of off on once only or
  other ought our ours ourselves out over own same shan't she should shouldn't so some such than that the their
  theirs them themselves then there these they this those through to too under until up very was wasn't we were
  weren't what when where which while who whom why with won't would wouldn't you your yours yourself yourselves
  hi hey hello ok okay yeah yep lol lmao haha hahaha hmm hmmm oh ah uh um like just really also got get go going
  gone good great thanks thank please pls plz bro dude man guys bhai yaar kya hai hain nahi na toh bhi aur ek
  ka ki ke ko se me mein par kuch koi sab log baat kar karo raha rahi the tha thi hoga hui hua matlab acha
  achha abhi kal aaj wala wali yeh ye wo woh kyun kyunki lekin phir toh hi best make plan today
  tomorrow weekend need want new day time good cold warm little bit lot thing things people way
  है हैं का की के को में से पर और भी तो यह वह मैं तुम आप हम क्या कैसे क्यों नहीं हाँ एक था थी थे
  हो हूँ कर रहा रही लिए बहुत कुछ सब कोई ये वो जो कि भी अब यहाँ वहाँ`.split(/\s+/),
);

const WORD_RE = /[\p{L}\p{N}\p{M}]+/gu;
const HASHTAG_RE = /#([\p{L}\p{N}_]+)/gu;
const EMOJI_RE = /[\p{Extended_Pictographic}\u200d\ufe0f]/gu;

export function tokenize(text: string): string[] {
  const words = text.normalize("NFKC").toLowerCase().match(WORD_RE) ?? [];
  const out: string[] = [];
  for (const word of words) {
    if (word.length < 3 && !/[\u0900-\u0dff]/.test(word)) continue;
    if (STOPWORDS.has(word)) continue;
    out.push(word);
  }
  return out;
}

export function termCounts(texts: string[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const text of texts) {
    for (const token of tokenize(text)) counts.set(token, (counts.get(token) ?? 0) + 1);
  }
  return counts;
}

export function hashtags(text: string): string[] {
  return [...text.matchAll(HASHTAG_RE)].map((m) => (m[1] ?? "").toLowerCase()).filter(Boolean);
}

export function emojiCount(text: string): number {
  return (text.match(EMOJI_RE) ?? []).length;
}

export function isQuestion(text: string): boolean {
  return text.includes("?") || /(^|\s)(kya|kaise|kyun|when|where|why|how|what|who)(\s|$)/i.test(text);
}

export function capsRatio(text: string): number {
  const letters = text.match(/\p{L}/gu) ?? [];
  if (letters.length === 0) return 0;
  const caps = letters.filter((c) => c === c.toUpperCase() && c !== c.toLowerCase()).length;
  return caps / letters.length;
}

export function typeTokenRatio(tokens: string[]): number | null {
  if (tokens.length === 0) return null;
  return new Set(tokens).size / tokens.length;
}

export function normaliseQuery(query: string): string {
  return query
    .normalize("NFKC")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/^#/, "")
    .trim();
}

const STOPWORD_SET = STOPWORDS;
export function isStopword(word: string): boolean {
  return STOPWORD_SET.has(word.toLowerCase());
}
