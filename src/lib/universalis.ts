import * as cheerio from "cheerio";
import { toCompactDateKey } from "./sast";
import { decodeHtmlEntities } from "./text-formatter";
import type { ReadingItem, SaintOfDay } from "./types";

const UNIVERSALIS_BASE = "https://universalis.com/africa.safrica";
const FETCH_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
  Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
  "Accept-Language": "en-ZA,en-GB;q=0.9,en;q=0.8",
};

function cleanText(raw: string): string {
  return decodeHtmlEntities(raw)
    .replace(/\u00a0/g, " ")
    .replace(/[ \t]+/g, " ")
    .trim();
}

function slugReadingId(title: string): string {
  const lower = title.toLowerCase();
  if (lower.includes("first reading")) return "first_reading";
  if (lower.includes("second reading")) return "second_reading";
  if (lower.includes("psalm")) return "psalm";
  if (lower.includes("gospel")) return "gospel";
  return lower.replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "") || "reading";
}

/**
 * Parses Universalis Africa/Southern Africa mass.htm HTML into structured daily readings.
 * Tested directly against the real Universalis HTML structure (table.each headers + div.p/pi/v/vi blocks).
 */
export function parseUniversalisMassHtml(
  html: string,
  dateKey: string
): {
  liturgicalTitle: string;
  liturgicalMeta: string;
  readings: ReadingItem[];
} {
  const $ = cheerio.load(html);
  const liturgicalTitle =
    cleanText($("#feastname strong").first().text()) ||
    cleanText($("#feastname").first().text()) ||
    dateKey;
  const liturgicalMeta = cleanText($("#innertexst p.rubric").first().text());

  const container = $("#innertexst");
  const readings: ReadingItem[] = [];

  if (!container.length) {
    return { liturgicalTitle, liturgicalMeta, readings };
  }

  let current: {
    id: string;
    title: string;
    citation: string;
    theme: string;
    parts: string[];
    skip: boolean;
  } | null = null;

  let psalmRefrain = "";
  let stanzaLines: string[] = [];

  const flushStanza = () => {
    if (stanzaLines.length > 0 && current) {
      current.parts.push(stanzaLines.join("\n"));
      stanzaLines = [];
    }
  };

  const finalizeCurrent = () => {
    if (!current || current.skip) {
      current = null;
      stanzaLines = [];
      psalmRefrain = "";
      return;
    }
    flushStanza();
    const headerLines: string[] = [];
    if (current.citation) headerLines.push(current.citation);
    if (current.theme) headerLines.push(current.theme);
    const body = [...headerLines, ...current.parts].join("\n\n").trim();
    if (body.length > 0) {
      readings.push({
        id: current.id,
        title: current.title,
        citation: current.citation || undefined,
        theme: current.theme || undefined,
        content: body,
        isPatristic: false,
        sourceUrl: `${UNIVERSALIS_BASE}/${toCompactDateKey(dateKey)}/mass.htm`,
      });
    }
    current = null;
    stanzaLines = [];
    psalmRefrain = "";
  };

  const readingRoot =
    container.children("table.each").length > 0
      ? container
      : container.children("div.firstblock").first().length > 0
        ? container.children("div.firstblock").first()
        : container;
  const children = readingRoot.children().toArray();
  for (const el of children) {
    const node = $(el);
    const tag = (el.tagName || "").toLowerCase();

    // Stop before Universalis footer / Christian Art section
    if (tag === "h2" && /christian art/i.test(node.text())) {
      finalizeCurrent();
      break;
    }

    if (tag === "table" && node.hasClass("each")) {
      const thLeft = cleanText(node.find("th[align='left']").first().text());
      const thRight = cleanText(node.find("th[align='right']").first().text());

      // Ignore "Or:" alternate acclamation tables
      if (/^or:?$/i.test(thLeft)) {
        continue;
      }

      finalizeCurrent();

      const isAcclamation = /acclamation/i.test(thLeft);
      const normalizedTitle = /first reading/i.test(thLeft)
        ? "First Reading"
        : /second reading/i.test(thLeft)
          ? "Second Reading"
          : /psalm/i.test(thLeft)
            ? "Responsorial Psalm"
            : /gospel/i.test(thLeft)
              ? "Gospel"
              : thLeft;

      current = {
        id: slugReadingId(normalizedTitle),
        title: normalizedTitle,
        citation: thRight,
        theme: "",
        parts: [],
        skip: isAcclamation || !normalizedTitle,
      };
      continue;
    }

    if (!current || current.skip) continue;

    // Ignore embedded audio players and promo boxes
    if (node.hasClass("audioclip")) continue;
    if (tag === "div" && /universalis app|gospels in greek/i.test(node.text())) {
      continue;
    }

    if (tag === "h4") {
      current.theme = cleanText(node.text());
      continue;
    }

    if (tag === "div" && (node.hasClass("p") || node.hasClass("pi"))) {
      flushStanza();
      const text = cleanText(node.text());
      if (text) current.parts.push(text);
      continue;
    }

    if (tag === "div" && (node.hasClass("v") || node.hasClass("vi"))) {
      const isGb = node.hasClass("gb");
      const rawText = cleanText(node.text());
      const isItalicOnly =
        node.children("i").length > 0 &&
        cleanText(node.children("i").text()) === rawText;

      if (!rawText) continue;

      if (current.id === "psalm" && isItalicOnly) {
        flushStanza();
        if (!psalmRefrain) psalmRefrain = rawText;
        current.parts.push(`Response: ${rawText}`);
      } else {
        if (isGb && stanzaLines.length > 0) {
          flushStanza();
        }
        stanzaLines.push(rawText);
      }
    }
  }

  finalizeCurrent();

  return { liturgicalTitle, liturgicalMeta, readings };
}

/**
 * Parses Universalis today.htm for the Saint / Feast / Office of Readings author bio.
 */
export function parseUniversalisTodayHtml(
  html: string,
  dateKey: string
): SaintOfDay | null {
  const $ = cheerio.load(html);
  const container = $("#innertexst");
  if (!container.length) return null;

  const h4s = container.find("h4").toArray();
  const saintPattern =
    /saint|st[\s.]|blessed|feast|memorial|martyr|solemnity|virgin|bishop|pope|apostle/i;
  let primarySaintHeading: cheerio.Cheerio<any> | null = null;
  let secondarySaintHeading: cheerio.Cheerio<any> | null = null;
  let fallbackHeading: cheerio.Cheerio<any> | null = null;

  for (const el of h4s) {
    const text = cleanText($(el).text());
    if (/liturgical colou?r/i.test(text) || text.length <= 2) continue;
    const isSecondReadingAuthor = /^Second Reading:/i.test(text);
    if (saintPattern.test(text)) {
      if (!isSecondReadingAuthor && !primarySaintHeading) {
        primarySaintHeading = $(el);
        break;
      }
      if (!secondarySaintHeading) {
        secondarySaintHeading = $(el);
      }
    }
    if (!fallbackHeading) {
      fallbackHeading = $(el);
    }
  }

  const chosenHeading =
    primarySaintHeading || secondarySaintHeading || fallbackHeading;
  if (!chosenHeading) return null;

  const title = cleanText(chosenHeading.text())
    .replace(/^Second Reading:\s*/i, "")
    .trim();

  const summaryParts: string[] = [];
  let cursor = chosenHeading.next();
  while (cursor.length && !cursor.is("hr") && !cursor.is("h2") && !cursor.is("h4")) {
    const cls = cursor.attr("class") || "";
    if (cursor.is("div") && /\b(p|pi)\b/.test(cls)) {
      const txt = cleanText(cursor.text());
      if (txt) summaryParts.push(txt);
    }
    cursor = cursor.next();
  }

  const summary = summaryParts.join(" ").trim();
  if (!summary || summary.length < 25) return null;

  return {
    title,
    summary,
    sourceUrl: `${UNIVERSALIS_BASE}/${toCompactDateKey(dateKey)}/today.htm`,
  };
}

/**
 * Fetches today.htm sequentially with one short retry and returns both the parsed
 * Saint of the Day and a diagnostic string when unavailable.
 */
export async function fetchUniversalisSaintWithDiag(
  dateKey: string
): Promise<{ saint: SaintOfDay | null; diagnostic?: string }> {
  const compact = toCompactDateKey(dateKey);
  const todayUrl = `${UNIVERSALIS_BASE}/${compact}/today.htm`;
  const headers = {
    ...FETCH_HEADERS,
    Referer: `${UNIVERSALIS_BASE}/${compact}/mass.htm`,
    Cookie: "Calendar=africa.safrica",
  };

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const todayRes = await fetch(todayUrl, {
        headers,
        cache: "no-store",
      });
      if (!todayRes.ok) {
        if (attempt === 0) {
          await new Promise((resolve) => setTimeout(resolve, 600));
          continue;
        }
        const diagnostic = `HTTP ${todayRes.status}`;
        console.warn(`[universalis] today.htm failed for ${dateKey}: ${diagnostic}`);
        return { saint: null, diagnostic };
      }
      const todayHtml = await todayRes.text();
      const parsed = parseUniversalisTodayHtml(todayHtml, dateKey);
      if (!parsed) {
        const snippet = todayHtml.slice(0, 140).replace(/\s+/g, " ");
        const diagnostic = `HTTP 200 parsed null (len=${todayHtml.length}, hasInner=${todayHtml.includes(
          "innertexst"
        )}, snippet=${snippet})`;
        console.warn(`[universalis] today.htm ${diagnostic} for ${dateKey}`);
        return { saint: null, diagnostic };
      }
      return { saint: parsed };
    } catch (err) {
      if (attempt === 0) {
        await new Promise((resolve) => setTimeout(resolve, 600));
        continue;
      }
      const diagnostic = err instanceof Error ? err.message : String(err);
      console.warn(`[universalis] today.htm failed for ${dateKey}: ${diagnostic}`);
      return { saint: null, diagnostic };
    }
  }

  return { saint: null, diagnostic: "Exhausted retries" };
}

/**
 * Fetches today.htm sequentially with one short retry and parses the Saint of the Day.
 */
export async function fetchUniversalisSaint(
  dateKey: string
): Promise<SaintOfDay | null> {
  return (await fetchUniversalisSaintWithDiag(dateKey)).saint;
}

/**
 * Fetches live South African Mass readings and Saint of the Day strictly for the given SAST dateKey.
 */
export async function fetchDailyUniversalis(dateKey: string): Promise<{
  liturgicalTitle: string;
  liturgicalMeta: string;
  readings: ReadingItem[];
  saint: SaintOfDay | null;
}> {
  const compact = toCompactDateKey(dateKey);
  const massUrl = `${UNIVERSALIS_BASE}/${compact}/mass.htm`;

  const massRes = await fetch(massUrl, {
    headers: FETCH_HEADERS,
    cache: "no-store",
  });

  if (!massRes.ok) {
    throw new Error(`Universalis Mass readings returned HTTP ${massRes.status}`);
  }

  const massHtml = await massRes.text();
  const parsedMass = parseUniversalisMassHtml(massHtml, dateKey);

  if (parsedMass.readings.length === 0) {
    throw new Error("Universalis page loaded but no readings could be parsed.");
  }

  // Wait briefly before fetching today.htm so Universalis doesn't drop concurrent requests.
  await new Promise((resolve) => setTimeout(resolve, 350));
  const saint = await fetchUniversalisSaint(dateKey);

  return {
    liturgicalTitle: parsedMass.liturgicalTitle,
    liturgicalMeta: parsedMass.liturgicalMeta,
    readings: parsedMass.readings,
    saint,
  };
}
