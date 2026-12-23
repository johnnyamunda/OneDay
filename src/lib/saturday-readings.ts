import { getWeekOfYear } from "./sast";
import type { ReadingItem } from "./types";

/**
 * Curated Saturday-only "Beautiful Christian Reading" treasury.
 * Keeps St. Augustine's Confessions ("Late have I loved you") and enriches the rotation
 * with luminous, contemplative classics that read warmly at 3:00 AM.
 */
export const SATURDAY_TREASURY: ReadonlyArray<{
  author: string;
  source: string;
  content: string;
}> = [
  {
    author: "Saint Augustine of Hippo",
    source: "Confessions, Book X",
    content:
      "Late have I loved you, O Beauty ever ancient, ever new!\n\nLate have I loved you, O Beauty ever ancient, ever new, late have I loved you! You were within me, but I was in the world outside myself. I made love to the beautiful things you made, nor did I see that they were only reflections of your splendour.\n\nYou were with me, but I was not with you. The lovely things of this world kept me far from you, though they would not have existed at all had they not been in you.\n\nYou called, you shouted, you broke through my deafness. You flashed, you shone, you dispelled my darkness. You breathed your fragrance upon me; I drew in my breath and now I pant for you. I have tasted you, now I hunger and thirst for more. You touched me, and I burned for your peace.",
  },
  {
    author: "Julian of Norwich",
    source: "Revelations of Divine Love",
    content:
      "God loved us before he made us, and his love has never diminished and never shall.\n\nIn this quiet truth I saw a little thing, the size of a hazelnut, lying in the palm of my hand, round as a ball. I looked at it with the eye of my understanding and thought: What may this be? And it was answered generally thus: It is all that is made. I marvelled how it might last, for I thought it might suddenly have fallen to nothing for littleness. And I was answered in my understanding: It lasts and ever shall, for God loves it.\n\nWait gently in that stillness. He is our clothing, wrapping us for love, clasping us so tenderly that he can never leave us. All shall be well, and all shall be well, and all manner of thing shall be well.",
  },
  {
    author: "Saint John Chrysostom",
    source: "Homilies on Matthew",
    content:
      "Prayer is the light of the soul\n\nPrayer is the light of the soul, giving us true knowledge of God. It is a link mediating between God and us. By prayer the soul is borne up to heaven and in a marvelous embrace enfolds its Master. Like a child crying out with tears to its mother, the soul longs for comfort and receives gifts which outweigh all created nature.\n\nPrayer stands before God as an honored ambassador. It brings gladness to the spirit and calm to the soul. I do not mean prayer that is mere words, but prayer that comes from a genuine desire for God, an interior reverence not taught by human hands.",
  },
  {
    author: "Saint Bernard of Clairvaux",
    source: "Sermon 5 on Advent",
    content:
      "The three comings of the Lord\n\nWe know that the coming of the Lord is threefold: the third coming takes place between the other two, and it is secret, whereas the other two are open and visible.\n\nIn the first coming, Christ was seen on earth, dwelling among us; in the final coming, all flesh will see the salvation of our God. The intermediate coming is a hidden one, in which the faithful see the Lord within their own souls, and they are saved.\n\nBecause this coming lies between the other two, it is like a road on which we travel from the first coming to the last. In the first, Christ was our redemption; in the last, he will appear as our life; in this middle coming, he is our rest and consolation.",
  },
  {
    author: "Saint John Henry Newman",
    source: "Meditations and Devotions",
    content:
      "God has created me to do him some definite service\n\nGod has committed some work to me which he has not committed to another. I have my mission — I may never know it in this life, but I shall be told it in the next. Somehow I am necessary for his purposes, as necessary in my place as an Archangel in his.\n\nTherefore I will trust him. Whatever, wherever I am, I can never be thrown away. If I am in sickness, my sickness may serve him; in perplexity, my perplexity may serve him; if I am in sorrow, my sorrow may serve him. He does nothing in vain. He knows what he is about. He may take away my friends, he may throw me among strangers, he may make me feel desolate, make my spirits sink, hide my future from me — still he knows what he is about.",
  },
  {
    author: "Saint Teresa of Ávila",
    source: "The Interior Castle",
    content:
      "Nothing need disturb you\n\nLet nothing disturb you, let nothing frighten you; all things are passing away. God never changes. Patience obtains all things. Whoever has God lacks nothing: God alone suffices.\n\nDo not imagine that the King of Heaven asks you for long speeches when you come to pray. He asks only that you remain with him — turning gently away from your rushing thoughts to look upon the One who is already looking upon you with steady love.",
  },
  {
    author: "Thomas à Kempis",
    source: "The Imitation of Christ, Book II",
    content:
      "The kingdom of God is within you\n\nTurn yourself with your whole heart unto the Lord, and forsake this anxious world, and your soul shall find rest. Learn to let go of outward noise and give yourself to things that are inward, and you shall perceive the kingdom of God come into you.\n\nFor the kingdom of God is peace and joy in the Holy Spirit. Christ will come to you and show you his consolation, if you prepare for him a worthy dwelling within. All his glory and beauty are from within, and there he delights to abide. His visits to the inward soul are frequent, his conversation sweet, his comfort gentle, his peace abundant.",
  },
  {
    author: "Saint Gregory of Nyssa",
    source: "Treatise on the Beatitudes",
    content:
      "Blessed are the clean of heart\n\nHealth of body is a good thing, but the blessedness lies not in knowing what health is, but in living in good health. So too the Lord does not say that it is blessed merely to know something about God, but to possess God in oneself: 'Blessed are the clean of heart, for they shall see God.'\n\nGod does not show his face to the eye of flesh. Yet if your heart has been cleansed of earthly pride and distraction, the beauty of the divine image will shine out in you, as in a polished mirror. Looking quietly into your own conscience, you will behold the Author of light.",
  },
  {
    author: "Brother Lawrence",
    source: "The Practice of the Presence of God",
    content:
      "The time of business does not differ from the time of prayer\n\nI do not advise you to use a multitude of words in prayer; much speaking is often the occasion of wandering thoughts. Hold yourself in prayer before God like a quiet person at a rich person's gate. Fix your mind on the presence of God; if it wanders and withdraws, do not be upset — recall it softly and gently.\n\nIn the noise and clatter of my kitchen, while several persons are at the same time calling for different things, I possess God in as great tranquility as if I were upon my knees in prayer.",
  },
  {
    author: "Saint Isaac the Syrian",
    source: "Ascetical Homilies",
    content:
      "Mercy and a quiet heart\n\nDo not be depressed because of your stumbling; rise quietly, put your hand to the plough again, and trust in mercy. A single hour spent in calm stillness before God, without resentment or hurry, weighs more than many anxious efforts.\n\nWhat is a merciful heart? It is a heart on fire for the whole of creation — for humanity, for the birds, for the animals, for every living thing. It cannot bear to hear or see any harm, and so it offers a wordless prayer even for those who forget how to pray.",
  },
  {
    author: "Saint Thérèse of Lisieux",
    source: "Story of a Soul",
    content:
      "The little way of confidence\n\nFor me, prayer is an aspiration of the heart; it is a simple glance directed toward heaven; it is a cry of gratitude and love in the midst of trial as well as joy. Finally, it is something great, supernatural, which expands my soul and unites me to Jesus.\n\nI do not always succeed in saying formal prayers without distraction. When that happens, I simply say very slowly one Our Father, or simply tell God: You know that I love you, even while my mind feels tired and dry. That stillness is enough.",
  },
  {
    author: "Saint Francis de Sales",
    source: "Introduction to the Devout Life",
    content:
      "Have patience with all things, but first with yourself\n\nNever be in a hurry; do everything quietly and in a calm spirit. Do not lose your inner peace for anything whatsoever, even if your whole world seems upset. What is anything in life compared to peace of heart?\n\nIf you catch yourself drifting or growing irritable ten times in an hour, gently return ten times without scolding yourself. It is the soft, steady return that shapes a quiet soul.",
  },
];

export function getSaturdayBeautifulReading(dateKey: string): ReadingItem {
  const weekNum = Math.abs(getWeekOfYear(dateKey));
  const sel = SATURDAY_TREASURY[weekNum % SATURDAY_TREASURY.length];
  return {
    id: "patristic",
    title: "Saturday Reading",
    citation: `${sel.author} — ${sel.source}`,
    authorNote: sel.author,
    content: `From ${sel.source}, by ${sel.author}\n\n${sel.content}`,
    isPatristic: true,
    sourceUrl: "https://universalis.com/africa.safrica/readings.htm",
  };
}
