export type ThemeMode = "auto" | "dark" | "light";
export type ExperienceRating = "Peaceful" | "Fine" | "Struggle";
export type ReviewOutcome = "Well" | "OK" | "Poorly";
export type SessionStatus = "completed" | "interrupted" | "backfilled";

export interface ReadingItem {
  id: string;
  title: string;
  citation?: string;
  theme?: string;
  content: string;
  isPatristic?: boolean;
  authorNote?: string;
  sourceUrl?: string;
}

export interface SaintOfDay {
  title: string;
  summary: string;
  sourceUrl?: string;
}

export interface EntryAngles {
  phraseToSitWith: {
    phrase: string;
    note: string;
  };
  humanTension: string;
  groundedQuestion: string;
}

export interface DailyReadingsResponse {
  dateKey: string;
  liturgicalTitle: string;
  liturgicalMeta?: string;
  isSaturday: boolean;
  isSunday: boolean;
  readings: ReadingItem[];
  saint: SaintOfDay | null;
  exegeses: Record<string, string>;
  entryAngles: Record<string, EntryAngles>;
  ttsUrls?: Record<string, string>;
  needsPreload?: boolean;
  cached: boolean;
}

export interface PocketAnchor {
  text: string;
  source: string;
  date: string;
}

export interface IntentionItem {
  id: string;
  text: string;
  sortOrder: number;
  isActive: boolean;
  countWell: number;
  countOk: number;
  countPoor: number;
}

export interface ReflectionEntry {
  id?: string;
  sessionId?: string | null;
  practiceDate: string;
  readingRef?: string;
  q1: string;
  q2: string;
  q3: string;
  selectedAngleCue?: string | null;
  updatedAt?: string;
}

export interface PracticeSessionRecord {
  id: string;
  practiceDate: string;
  startedAt: string | null;
  endedAt: string | null;
  durationMinutes: number;
  status: SessionStatus;
  experience: ExperienceRating | null;
  experienceNote: string | null;
  selectedIntentionText: string | null;
  pocketAnchorText: string | null;
}

export interface DailyReviewRecord {
  id: string;
  practiceDate: string;
  intentionId: string | null;
  intentionText: string | null;
  outcome: ReviewOutcome;
  note: string | null;
  createdAt?: string;
}

export interface UserProfileSettings {
  id?: string;
  userEmail: string;
  timezone: string;
  scriptureMin: number;
  reflectionMin: number;
  prayerMin: number;
  jesusPrayerMin: number;
  focusedMin: number;
  openMin: number;
  autoAdvance: boolean;
  bellEnabled: boolean;
  themeMode: ThemeMode;
  ttsVoice: string;
  ttsSpeed: number;
  middayNudgeTime: string;
  eveningNudgeTime: string;
  serenityPrayer: string;
  personalPrayer: string;
  jesusPrayer: string;
  universalisUrl: string;
  exegesisPrompt: string;
  legacyPractices: number;
  legacyMinutes: number;
  legacyMinutesIsEstimate: boolean;
  legacyStreak: number;
  legacyLastDate: string;
  lastIntentionId: string | null;
  lastIntentionText: string;
  widgetApiToken: string;
}

export interface DailyState {
  dateKey: string;
  pocketAnchor: PocketAnchor | null;
  dailyIntentionId: string | null;
  dailyIntentionText: string;
  todayReflection: ReflectionEntry;
  todayReview: DailyReviewRecord | null;
  practicedToday: boolean;
  currentStreak: number;
}

export interface UnifiedStats {
  currentStreak: number;
  totalPractices: number;
  loggedPracticesCount: number;
  totalMinutes: number;
  loggedMinutes: number;
  legacy: {
    practices: number;
    minutes: number;
    minutesIsEstimate: boolean;
    streak: number;
    lastDate: string;
  };
  thisWeekMinutes: number;
  lastWeekMinutes: number;
  thisMonthMinutes: number;
  lastMonthMinutes: number;
  experienceCounts: Record<ExperienceRating, number>;
  reviewOutcomeCounts: Record<ReviewOutcome, number>;
  recentSessions: PracticeSessionRecord[];
  reflections: ReflectionEntry[];
  missingDatesSinceLast: string[];
}

export interface PracticeDurations {
  scripture: number;
  reflection: number;
  prayer: number;
  jesus: number;
  focused: number;
  open: number;
}

export const DEFAULT_PRAYERS = {
  serenity:
    "God, grant me the serenity to accept the things I cannot change,\nthe courage to change the things I can,\nand the wisdom to know the difference.\n\nLiving one day at a time,\nenjoying one moment at a time,\naccepting hardship as a pathway to peace;\ntaking, as Jesus did,\nthis sinful world as it is,\nnot as I would have it;\ntrusting that You will make all things right\nif I surrender to Your will;\nso that I may be reasonably happy in this life\nand supremely happy with You forever in the next.\n\nAmen.",
  personal:
    "A quiet moment to offer personal thanksgivings, petitions, and intentions in stillness.",
  jesus: "Lord Jesus Christ, Son of God, have mercy on me, a sinner.",
};

export const DEFAULT_EXEGESIS_PROMPT =
  "You are a thoughtful biblical scholar and spiritual director writing for a personal Christian meditation practice. Provide a clear, accessible exegesis of the provided Scripture passage. Explain the literary and historical context, clarify difficult words, and highlight practical spiritual meaning. Keep readability at Grade 7-9, maintain mainstream Catholic/Christian theological continuity, refer briefly to Church Fathers only if directly helpful, and avoid eccentric or speculative claims. Length: 350-450 words.";

export const GEMINI_VOICE_OPTIONS = [
  { id: "Charon", label: "Charon", tone: "Warm, grounded, unhurried baritone" },
  { id: "Sulafat", label: "Sulafat", tone: "Gentle, contemplative, calm" },
  { id: "Gacrux", label: "Gacrux", tone: "Mature, steady, reflective" },
  { id: "Kore", label: "Kore", tone: "Clear, quiet, serene" },
  { id: "Aoede", label: "Aoede", tone: "Soft, lyrical, peaceful" },
  { id: "Achird", label: "Achird", tone: "Friendly, warm, measured" },
] as const;

export const ALLOWED_EMAIL_DEFAULT = "johnnyamunda@gmail.com";
