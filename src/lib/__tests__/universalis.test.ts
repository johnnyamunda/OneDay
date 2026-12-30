import { describe, expect, it } from "vitest";
import {
  parseUniversalisMassHtml,
  parseUniversalisTodayHtml,
} from "../universalis";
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

  it("parses only firstblock readings on optional memorial days without duplicating lastblock", () => {
    const memorialHtml = `
    <html><body>
      <div id="dateblock"><span id="feastname"><strong>2 January</strong></span></div>
      <div id="innertexst">
        <p class="rubric"><i>Liturgical Colour: White. Year: B(I).</i></p>
        <div class="firstblock">
          <p class="rubric"><i>These are the readings for the feria</i></p>
          <table class="each"><tr><th align="left">First reading</th><th align="right">1 John 2:22-28</th></tr></table>
          <div class="p">Let what you heard from the beginning remain in you.</div>
          <table class="each"><tr><th align="left">Responsorial Psalm</th><th align="right">Psalm 97(98):1-4</th></tr></table>
          <div class="v"><i>All the ends of the earth have seen the salvation of our God.</i></div>
          <div class="v gb">Sing a new song to the Lord.</div>
          <table class="each"><tr><th align="left">Gospel</th><th align="right">John 1:19-28</th></tr></table>
          <div class="p">This is how John appeared as a witness.</div>
        </div>
        <div class="lastblock">
          <p class="rubric"><i>These are the readings for the memorial</i></p>
          <table class="each"><tr><th align="left">First reading</th><th align="right">Ephesians 4:1-7</th></tr></table>
          <div class="p">I implore you to lead a life worthy of your vocation.</div>
          <table class="each"><tr><th align="left">Gospel</th><th align="right">Matthew 23:8-12</th></tr></table>
          <div class="p">You have only one Teacher.</div>
        </div>
        <h2>Christian Art</h2>
      </div>
    </body></html>
    `;
    const res = parseUniversalisMassHtml(memorialHtml, "2027-01-02");
    expect(res.readings.map((r) => r.id)).toEqual(["first_reading", "psalm", "gospel"]);
    expect(res.readings[0].citation).toBe("1 John 2:22-28");
    expect(res.readings[2].citation).toBe("John 1:19-28");
  });

  it("prefers primary feast/martyr headings over Second Reading authors and stops at next h4", () => {
    const innocentsHtml = `
    <html><body>
      <div id="innertexst">
        <h4>Liturgical colour: red</h4>
        <div class="p">Red is the colour of blood and of the martyrs.</div>
        <h4>The Holy Innocents, Martyrs</h4>
        <div class="p">The Holy Innocents are the children who were slaughtered at the orders of King Herod in Bethlehem.</div>
        <h4>Second Reading: Saint Quodvultdeus (-454)</h4>
        <div class="p">Quodvultdeus was bishop of Carthage and wrote sermons on the Creed and Christmas.</div>
      </div>
    </body></html>
    `;
    const saint = parseUniversalisTodayHtml(innocentsHtml, "2026-12-28");
    expect(saint?.title).toBe("The Holy Innocents, Martyrs");
    expect(saint?.summary).toContain("slaughtered at the orders of King Herod");
    expect(saint?.summary).not.toContain("Quodvultdeus");
  });

  it("uses Second Reading author heading when no primary feast heading exists and strips prefix", () => {
    const hippolytusHtml = `
    <html><body>
      <div id="innertexst">
        <p class="rubric"><i>About the author of the Second Reading in today's Office of Readings:</i></p>
        <h4>Second Reading: Saint Hippolytus ( - 235)</h4>
        <div class="p">Hippolytus was a priest and learned writer of the Church at Rome in the early third century.</div>
        <h4>Liturgical colour: white</h4>
        <div class="p">White is the colour of heaven and Christmas feasts.</div>
      </div>
    </body></html>
    `;
    const saint = parseUniversalisTodayHtml(hippolytusHtml, "2026-12-30");
    expect(saint?.title).toBe("Saint Hippolytus ( - 235)");
    expect(saint?.summary).toContain("Church at Rome");
    expect(saint?.summary).not.toContain("colour of heaven");
  });
});
