/**
 * Local domain taxonomy.
 *
 * Link history and off-Meta activity are the cheapest strong topical signal we
 * have: a domain tells us a lot with no model, no network and no inference.
 * Keep this list curated and boring; extend it as real exports show up.
 */

export interface DomainCategory {
  category: string;
  domains: string[];
}

export const DOMAIN_TAXONOMY: DomainCategory[] = [
  {
    category: "News",
    domains: [
      "bbc.com", "bbc.co.uk", "theguardian.com", "nytimes.com", "reuters.com", "apnews.com",
      "thehindu.com", "indianexpress.com", "timesofindia.com", "hindustantimes.com",
      "ndtv.com", "news18.com", "aljazeera.com", "washingtonpost.com", "ft.com",
      "economictimes.indiatimes.com", "livemint.com", "scroll.in", "thewire.in",
    ],
  },
  {
    category: "Technology",
    domains: [
      "github.com", "gitlab.com", "stackoverflow.com", "techcrunch.com", "theverge.com",
      "arstechnica.com", "wired.com", "hackernews.ycombinator.com", "news.ycombinator.com",
      "producthunt.com", "vercel.com", "dev.to", "medium.com", "substack.com",
    ],
  },
  {
    category: "Shopping",
    domains: [
      "amazon.com", "amazon.in", "flipkart.com", "myntra.com", "ajio.com", "nykaa.com",
      "meesho.com", "etsy.com", "ebay.com", "aliexpress.com", "shein.com", "zara.com",
      "hm.com", "uniqlo.com", "tatacliq.com",
    ],
  },
  {
    category: "Food",
    domains: [
      "zomato.com", "swiggy.com", "allrecipes.com", "bonappetit.com", "seriouseats.com",
      "food52.com", "tasty.co", "delish.com", "bbcgoodfood.com", "archanaskitchen.com",
      "hebbarskitchen.com", "vegrecipesofindia.com",
    ],
  },
  {
    category: "Travel",
    domains: [
      "booking.com", "airbnb.com", "makemytrip.com", "goibibo.com", "skyscanner.com",
      "tripadvisor.com", "lonelyplanet.com", "ixigo.com", "cleartrip.com", "agoda.com",
      "hotels.com", "expedia.com",
    ],
  },
  {
    category: "Finance",
    domains: [
      "zerodha.com", "groww.in", "moneycontrol.com", "investopedia.com", "nseindia.com",
      "bseindia.com", "sebi.gov.in", "rbi.org.in", "bankbazaar.com", "policybazaar.com",
      "creditkarma.com", "nerdwallet.com", "bloomberg.com", "morningstar.com",
    ],
  },
  {
    category: "Fitness & health",
    domains: [
      "healthline.com", "mayoclinic.org", "webmd.com", "nih.gov", "who.int", "fitbit.com",
      "strava.com", "myfitnesspal.com", "cult.fit", "practo.com", "1mg.com", "pharmeasy.in",
      "nhs.uk",
    ],
  },
  {
    category: "Learning",
    domains: [
      "coursera.org", "udemy.com", "edx.org", "khanacademy.org", "duolingo.com",
      "brilliant.org", "unacademy.com", "byjus.com", "vedantu.com", "wikipedia.org",
      "arxiv.org", "scholar.google.com", "jstor.org", "researchgate.net",
    ],
  },
  {
    category: "Entertainment",
    domains: [
      "netflix.com", "primevideo.com", "hotstar.com", "jiocinema.com", "spotify.com",
      "soundcloud.com", "imdb.com", "rottentomatoes.com", "bookmyshow.com", "youtube.com",
      "twitch.tv", "letterboxd.com",
    ],
  },
  {
    category: "Gaming",
    domains: [
      "steampowered.com", "epicgames.com", "roblox.com", "ign.com", "polygon.com",
      "gamespot.com", "twitch.tv", "nexusmods.com",
    ],
  },
  {
    category: "Design & art",
    domains: [
      "behance.net", "dribbble.com", "pinterest.com", "figma.com", "canva.com",
      "artstation.com", "deviantart.com", "adobe.com", "unsplash.com",
    ],
  },
  {
    category: "Careers",
    domains: [
      "linkedin.com", "naukri.com", "indeed.com", "glassdoor.com", "internshala.com",
      "wellfound.com", "lever.co", "greenhouse.io", "ycombinator.com",
    ],
  },
  {
    category: "Government",
    domains: [
      "gov.in", "nic.in", "india.gov.in", "usa.gov", "gov.uk", "passportindia.gov.in",
      "incometax.gov.in", "uidai.gov.in", "eci.gov.in",
    ],
  },
  {
    category: "Social",
    domains: [
      "instagram.com", "facebook.com", "x.com", "twitter.com", "reddit.com", "threads.net",
      "snapchat.com", "discord.com", "telegram.org", "whatsapp.com", "quora.com",
    ],
  },
  {
    category: "Reference",
    domains: [
      "wikipedia.org", "britannica.com", "dictionary.com", "merriam-webster.com",
      "thesaurus.com", "collinsdictionary.com",
    ],
  },
];

const DOMAIN_INDEX = new Map<string, string>();
for (const entry of DOMAIN_TAXONOMY) {
  for (const domain of entry.domains) DOMAIN_INDEX.set(domain, entry.category);
}

/** Match a hostname, including subdomains of a listed domain. */
export function categoriseDomain(hostname: string | null | undefined): string {
  if (!hostname) return "Unknown";
  const host = hostname.toLowerCase().replace(/^www\./, "");
  const direct = DOMAIN_INDEX.get(host);
  if (direct) return direct;
  for (const [domain, category] of DOMAIN_INDEX) {
    if (host.endsWith(`.${domain}`)) return category;
  }
  const tld = host.split(".").slice(-1)[0] ?? "";
  if (tld === "gov" || host.includes(".gov.")) return "Government";
  if (tld === "edu" || host.includes(".edu.") || host.includes(".ac.")) return "Learning";
  return "Other";
}

/** Instagram post URLs tell us nothing about the author; kept for completeness. */
export function isInstagramUrl(url: string): boolean {
  return /(^|\.)instagram\.com\//i.test(url);
}
