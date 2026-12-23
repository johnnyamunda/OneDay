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

  const children = container.children().toArray();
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
  let chosenHeading: cheerio.Cheerio<any> | null = null;

  // Prefer Saint / author heading, else first devotional reflection heading (skipping liturgical colour).
  for (const el of h4s) {
    const text = cleanText($(el).text());
    if (/liturgical colou?r/i.test(text)) continue;
    if (/saint|st\s|blessed|feast|memorial/i.test(text)) {
      chosenHeading = $(el);
      break;
    }
    if (!chosenHeading && text.length > 2) {
      chosenHeading = $(el);
    }
  }

  if (!chosenHeading) return null;

  const title = cleanText(chosenHeading.text())
    .replace(/^Second Reading:\s*/i, "")
    .trim();

  const summaryParts: string[] = [];
  let cursor = chosenHeading.next();
  while (cursor.length && !cursor.is("hr") && !cursor.is("h2")) {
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
  const todayUrl = `${UNIVERSALIS_BASE}/${compact}/today.htm`;

  const [massRes, todayRes] = await Promise.all([
    fetch(massUrl, { headers: FETCH_HEADERS, cache: "no-store" }),
    fetch(todayUrl, { headers: FETCH_HEADERS, cache: "no-store" }).catch(() => null),
  ]);

  if (!massRes.ok) {
    throw new Error(`Universalis Mass readings returned HTTP ${massRes.status}`);
  }

  const massHtml = await massRes.text();
  const parsedMass = parseUniversalisMassHtml(massHtml, dateKey);

  if (parsedMass.readings.length === 0) {
    throw new Error("Universalis page loaded but no readings could be parsed.");
  }

  let saint: SaintOfDay | null = null;
  if (todayRes && todayRes.ok) {
    try {
      const todayHtml = await todayRes.text();
      saint = parseUniversalisTodayHtml(todayHtml, dateKey);
    } catch {
      saint = null;
    }
  }

  return {
    liturgicalTitle: parsedMass.liturgicalTitle,
    liturgicalMeta: parsedMass.liturgicalMeta,
    readings: parsedMass.readings,
    saint,
  };
}
