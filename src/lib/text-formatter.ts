export interface FormattedBlock {
  type: "citation" | "theme" | "refrain" | "stanza" | "paragraph" | "conclusion";
  text: string;
  response?: string;
}

export function decodeHtmlEntities(input: string): string {
  if (!input) return "";
  return input
    .replace(/&nbsp;/gi, " ")
    .replace(/&#160;/g, " ")
    .replace(/&#8216;|&lsquo;/gi, "‘")
    .replace(/&#8217;|&rsquo;/gi, "’")
    .replace(/&#8220;|&ldquo;/gi, "“")
    .replace(/&#8221;|&rdquo;/gi, "”")
    .replace(/&#8211;|&ndash;/gi, "–")
    .replace(/&#8212;|&mdash;/gi, "—")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(parseInt(code, 10)));
}

/**
 * Cleans reading or commentary text for natural spoken playback:
 * - Converts verse ranges like "40:1-5" -> "chapter 40, verses 1 to 5" (never reads "minus")
 * - Removes Universalis boilerplate & acclamation duplicates
 * - Appends Catholic liturgical conclusions for Mass readings (NEVER for Saturday Patristic readings)
 */
export function sanitizeForSpeech(
  raw: string,
  readingTitle = "",
  isPatristic = false
): string {
  if (!raw) return "";
  let s = decodeHtmlEntities(raw);

  s = s.replace(/How to listen[\s\S]*$/gi, " ");
  s = s.replace(/\*\*(.*?)\*\*/g, "$1");
  s = s.replace(/\*(.*?)\*/g, "$1");
  s = s.replace(/^#+\s*/gm, "");

  // Friendly Scripture citation phrasing (eliminates "minus" on verse ranges)
  s = s.replace(
    /(\b[1-3]?\s?[A-Za-z]+)\s+(\d+)(?:\s*\(\d+\))?[:.,]\s*(\d+)\s*(?:to|[-–—])\s*(\d+)/gi,
    "$1 chapter $2, verses $3 to $4. "
  );
  s = s.replace(
    /(\b[1-3]?\s?[A-Za-z]+)\s+(\d+)(?:\s*\(\d+\))?[:.,]\s*(\d+)/gi,
    "$1 chapter $2, verse $3. "
  );
  s = s.replace(
    /\bPsalm\s+(\d+)(?:\s*\(\d+\))?[:.,]\s*(\d+)\s*(?:to|[-–—])\s*(\d+)/gi,
    "Psalm $1, verses $2 to $3. "
  );
  s = s.replace(
    /\bPsalm\s+(\d+)(?:\s*\(\d+\))?[:.,]\s*(\d+)/gi,
    "Psalm $1, verse $2. "
  );
  s = s.replace(/(\b\d+)\s*[-–—]\s*(\d+\b)/g, "$1 to $2");

  s = s.replace(/℟\.?\s*/g, "Response: ");
  s = s.replace(/\[\d+\]/g, " ");
  s = s.replace(/<[^>]+>/g, " ");
  // Convert paragraph breaks into gentle pauses
  s = s.replace(/\n\s*\n+/g, ". \n\n");
  s = s.replace(/\s+/g, " ").replace(/\.\s*\./g, ".").trim();

  if (!isPatristic && !/patristic|saturday reading/i.test(readingTitle)) {
    if (/gospel/i.test(readingTitle)) {
      s += ". The Gospel of the Lord. Praise to you, Lord Jesus Christ.";
    } else if (/first reading|second reading|^reading/i.test(readingTitle)) {
      s += ". The word of the Lord. Thanks be to God.";
    }
  }

  return s;
}

/**
 * Splits a reading into structured contemplative blocks (citations, psalm refrains,
 * stanzas, paragraphs, and liturgical conclusions).
 */
export function parseReadingBlocks(
  rawText: string,
  readingTitle = "",
  isPatristic = false
): FormattedBlock[] {
  if (!rawText) return [];
  let cleaned = decodeHtmlEntities(rawText).replace(/\r\n/g, "\n").trim();

  cleaned = cleaned.replace(/How to listen[\s\S]*?(?=\n\n|$)/gi, "");
  cleaned = cleaned.replace(/Get the official Universalis app[\s\S]*?(?=\n\n|$)/gi, "");
  cleaned = cleaned.replace(/You can read the Gospels in Greek[\s\S]*?(?=\n\n|$)/gi, "");
  cleaned = cleaned.replace(/Christian Art[\s\S]*?(?=\n\n|$)/gi, "");

  const rawParagraphs = cleaned
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);

  const blocks: FormattedBlock[] = [];
  let citationSeen = false;
  let detectedRefrain = "";
  const isPsalm = /psalm/i.test(readingTitle);

  for (let i = 0; i < rawParagraphs.length; i++) {
    const p = rawParagraphs[i];

    if (
      !citationSeen &&
      i === 0 &&
      /^([1-3]?\s?[A-Za-z]+|\bPsalm\b)\s+\d+/i.test(p) &&
      p.length < 90
    ) {
      citationSeen = true;
      blocks.push({ type: "citation", text: p });
      continue;
    }

    if (/^(Response:|R\.|℟\.)/i.test(p)) {
      const cleanRef = p.replace(/^(Response:|R\.|℟\.)\s*/i, "").trim();
      if (!detectedRefrain) detectedRefrain = cleanRef;
      blocks.push({ type: "refrain", text: cleanRef });
      continue;
    }

    if (isPsalm && detectedRefrain && p === detectedRefrain) {
      blocks.push({ type: "refrain", text: p });
      continue;
    }

    if (
      citationSeen &&
      i === 1 &&
      p.length < 110 &&
      !p.includes("\n") &&
      !/^(The Lord|In those days|Jesus|Paul|Brothers|A reading)/i.test(p)
    ) {
      blocks.push({ type: "theme", text: p });
      continue;
    }

    if (isPsalm) {
      blocks.push({ type: "stanza", text: p });
    } else {
      blocks.push({ type: "paragraph", text: p });
    }
  }

  if (!isPatristic && !/patristic|saturday reading/i.test(readingTitle)) {
    if (/gospel/i.test(readingTitle)) {
      blocks.push({
        type: "conclusion",
        text: "The Gospel of the Lord.",
        response: "Praise to you, Lord Jesus Christ.",
      });
    } else if (/first reading|second reading|^reading/i.test(readingTitle)) {
      blocks.push({
        type: "conclusion",
        text: "The word of the Lord.",
        response: "Thanks be to God.",
      });
    }
  }

  return blocks;
}

/**
 * Splits simple markdown exegesis into paragraphs/headings/bullets without raw HTML injection.
 */
export interface MarkdownBlock {
  type: "heading" | "paragraph" | "list";
  text?: string;
  items?: string[];
}

export function parseSimpleMarkdown(raw: string): MarkdownBlock[] {
  if (!raw) return [];
  const lines = decodeHtmlEntities(raw).replace(/\r\n/g, "\n").split("\n");
  const blocks: MarkdownBlock[] = [];
  let listItems: string[] = [];

  const flushList = () => {
    if (listItems.length > 0) {
      blocks.push({ type: "list", items: listItems });
      listItems = [];
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      flushList();
      continue;
    }

    if (/^#{1,3}\s+/.test(line)) {
      flushList();
      blocks.push({ type: "heading", text: line.replace(/^#{1,3}\s+/, "") });
    } else if (/^\*\*[^*]+\*\*:?$/.test(line)) {
      flushList();
      blocks.push({
        type: "heading",
        text: line.replace(/^\*\*/, "").replace(/\*\*:?$/, ""),
      });
    } else if (/^[-*•]\s+/.test(line)) {
      listItems.push(line.replace(/^[-*•]\s+/, ""));
    } else {
      flushList();
      blocks.push({ type: "paragraph", text: line });
    }
  }
  flushList();
  return blocks;
}
