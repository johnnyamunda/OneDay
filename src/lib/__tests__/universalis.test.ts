import { describe, expect, it } from "vitest";
import { parseUniversalisMassHtml } from "../universalis";
import { getSaturdayBeautifulReading } from "../saturday-readings";
import { parseReadingBlocks, sanitizeForSpeech } from "../text-formatter";

const SAMPLE_HTML = `
<html><body>
  <div id="dateblock"><span id="feastname"><strong>22 December</strong></span></div>
  <div id="innertexst">
    <p class="rubric"><i>Liturgical Colour: Violet. Year: B(I).</i></p>
    <hr class="shortrule"/>
    <table class="each"><tr><th align="left">First reading</th></tr><tr><th align="right">1 Samuel 1:24-28</th></tr></table>
    <h4>This is the child I prayed for.</h4>
    <div class="p">When Hannah had weaned the infant Samuel, she brought him to the temple.</div>
    <div class="audioclip"><audio src="clip.mp3"></audio>How to listen</div>
    <hr class="shortrule"/>
    <table class="each"><tr><th align="left">Responsorial Psalm</th></tr><tr><th align="right">1 Samuel 2:1,4-8</th></tr></table>
    <div class="v"><i>My heart exults in the Lord my Saviour.</i></div>
    <div class="v gb">My heart exults in the Lord.</div>
    <div class="vi">I find my strength in my God.</div>
    <hr class="shortrule"/>
    <table class="each"><tr><th align="left">Gospel Acclamation</th></tr></table>
    <div class="v">Alleluia, alleluia!</div>
    <hr class="shortrule"/>
    <table class="each"><tr><th align="left">Gospel</th><th align="right">Luke 1:46-56</th></tr></table>
    <h4>The Almighty has done great things for me</h4>
    <div class="p">Mary said: My soul proclaims the greatness of the Lord.</div>
    <h2>Christian Art</h2>
  </div>
</body></html>
`;

describe("Universalis parser & formatter", () => {
  it("parses First Reading, Responsorial Psalm refrain, and Gospel cleanly without acclamation or promos", () => {
    const res = parseUniversalisMassHtml(SAMPLE_HTML, "2026-12-22");
    expect(res.liturgicalTitle).toBe("22 December");
    expect(res.readings.map((r) => r.id)).toEqual(["first_reading", "psalm", "gospel"]);
    expect(res.readings[0].content).not.toContain("How to listen");
    expect(res.readings[1].content).toContain("Response: My heart exults in the Lord my Saviour.");
    expect(res.readings[2].citation).toBe("Luke 1:46-56");
  });

  it("sanitizes verse ranges without saying 'minus' and adds Catholic conclusions only for Mass readings", () => {
    const gospelSpeech = sanitizeForSpeech("Luke 1:46-56. Mary said: My soul proclaims.", "Gospel", false);
    expect(gospelSpeech).toContain("chapter 1, verses 46 to 56");
    expect(gospelSpeech).toContain("The Gospel of the Lord.");

    const sat = getSaturdayBeautifulReading("2026-12-26");
    const satSpeech = sanitizeForSpeech(sat.content, sat.title, sat.isPatristic);
    expect(satSpeech).not.toContain("The word of the Lord");
    expect(satSpeech).not.toContain("The Gospel of the Lord");

    const satBlocks = parseReadingBlocks(sat.content, sat.title, true);
    expect(satBlocks.some((b) => b.type === "conclusion")).toBe(false);
  });
});
