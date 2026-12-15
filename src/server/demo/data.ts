/**
 * Demo workspace content. Pure and deterministic (seeded PRNG): the same `now` always
 * produces the same data, so tests can pin it, and every nightly reset looks the same
 * relative to the current date (the "last 7 days" stats never go stale).
 */

export const DEMO_EMAIL = "demo@reviewdesk.app";
export const DEMO_TEAMMATE_EMAIL = "priya.demo@reviewdesk.app";
export const DEMO_OWNER_NAME = "Alex Morgan";
export const DEMO_TEAMMATE_NAME = "Priya Shah";
export const DEMO_WORKSPACE = { name: "Harbor & Co. Hospitality", slug: "demo" } as const;
export const DEMO_DAYS = 90;

export const isDemoEmail = (email: string | null | undefined) =>
  !!email && [DEMO_EMAIL, DEMO_TEAMMATE_EMAIL].includes(email.trim().toLowerCase());

type Author = "owner" | "teammate";

export type DemoReview = {
  businessKey: BusinessKey;
  rating: 1 | 2 | 3 | 4 | 5;
  comment: string | null;
  customerName: string | null;
  customerEmail: string | null;
  status: "new" | "replied" | "flagged";
  createdAt: Date;
  notes: { author: Author; body: string; createdAt: Date }[];
};

type BusinessKey = "coffee" | "bistro" | "bikes";

export const DEMO_BUSINESSES: { key: BusinessKey; name: string; slug: string; count: number }[] = [
  { key: "coffee", name: "Harbor Coffee Roasters", slug: "demo-harbor-coffee", count: 38 },
  { key: "bistro", name: "The Lantern Bistro", slug: "demo-lantern-bistro", count: 30 },
  { key: "bikes", name: "Northside Bike Repair", slug: "demo-northside-bikes", count: 16 },
];

const COMMENTS: Record<BusinessKey, Record<"great" | "ok" | "bad", string[]>> = {
  coffee: {
    great: [
      "Best flat white in the neighborhood. The oat milk is properly steamed, not scalded.",
      "Friendly staff and they remembered my order on the second visit.",
      "The single-origin pour-over was bright and fruity. Worth the wait.",
      "Cozy spot to work for an hour. Good Wi-Fi and plenty of outlets.",
      "Picked up a bag of the house espresso blend. Great at home too.",
      "Cardamom bun is unreal. I come in just for those now.",
      "Quick service even with a line out the door.",
    ],
    ok: [
      "Coffee is good but it gets really loud around 9am.",
      "Nice drinks, a bit pricey for the size.",
      "Pastries were sold out by 11. Coffee itself was solid.",
    ],
    bad: [
      "Waited 20 minutes for a cortado and it came out lukewarm.",
      "Mobile order was not ready when I arrived and nobody could find it.",
      "Tables were sticky and the trash was overflowing.",
    ],
  },
  bistro: {
    great: [
      "Anniversary dinner was perfect. The short rib melted, and service was warm without hovering.",
      "Great wine list and our server gave spot-on pairings.",
      "The seasonal risotto was the best thing I've eaten this year.",
      "They handled my nut allergy carefully and the kitchen came out to confirm.",
      "Lovely patio, candles everywhere. Ideal date night.",
    ],
    ok: [
      "Food was tasty but the mains took almost an hour.",
      "Good meal, though the music was too loud to talk.",
      "Dessert was the highlight. The steak was a little overdone.",
    ],
    bad: [
      "We had a reservation and still waited 35 minutes for a table.",
      "Charged for a bottle of wine we sent back. Sorted out eventually, but awkward.",
      "Fish tasted off. Told the server and got a shrug.",
    ],
  },
  bikes: {
    great: [
      "Fixed my derailleur same day and explained what went wrong. Honest pricing.",
      "They trued my wheel while I waited and didn't charge for the quick brake adjustment.",
      "Took the time to fit my new bike properly. Knees have never been happier.",
      "Fair quote, done on time, bike rides like new.",
    ],
    ok: [
      "Good work but it took four days instead of the two they quoted.",
      "Repair was fine, shop hours are a bit limited.",
    ],
    bad: [
      "Squeak came back the day after the service.",
      "Quoted one price and charged more without calling first.",
    ],
  },
};

const NAMES = [
  "Jordan Lee", "Sam Okafor", "Maria Lopez", "Chen Wei", "Fatima Bello", "Liam O'Brien",
  "Aisha Khan", "Noah Fischer", "Grace Kim", "Tomás Silva", "Hannah Weber", "Ade Johnson",
  "Elena Rossi", "Kwame Mensah", "Sofia Novak", "Ben Carter", "Yuki Tanaka", "Ruth Adeyemi",
];

const OWNER_NOTES = [
  "Called the customer, apologized and offered a credit on the next visit.",
  "Shared with the shift lead. Adding this to Monday's team huddle.",
  "Refund issued through the card terminal.",
];
const TEAMMATE_NOTES = [
  "This was during the Saturday rush when we were two people short.",
  "Checked the logs: the order came in at 8:52, so the delay is on us.",
  "Looks like a duplicate of last week's complaint. Same customer?",
  "Replied by email. They said they'll give us another try.",
];

/** Small, fast, deterministic PRNG (mulberry32). */
export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const DAY = 86_400_000;

export function buildDemoReviews(now: Date, seed = 20261215): DemoReview[] {
  const rand = mulberry32(seed);
  const pick = <T,>(xs: readonly T[]) => xs[Math.floor(rand() * xs.length)];
  // Walk each comment pool in order from a random start, so neighbours rarely repeat.
  const cursors = new Map<string[], number>();
  const nextComment = (pool: string[]) => {
    const i = cursors.get(pool) ?? Math.floor(rand() * pool.length);
    cursors.set(pool, i + 1);
    return pool[i % pool.length];
  };
  const reviews: DemoReview[] = [];

  for (const business of DEMO_BUSINESSES) {
    for (let i = 0; i < business.count; i++) {
      // Squared → more recent reviews than old ones, like a business that's growing.
      const ageDays = Math.pow(rand(), 1.6) * DEMO_DAYS;
      const createdAt = new Date(now.getTime() - ageDays * DAY - Math.floor(rand() * 3_600_000));

      const r = rand();
      const rating = (r < 0.47 ? 5 : r < 0.72 ? 4 : r < 0.83 ? 3 : r < 0.91 ? 2 : 1) as DemoReview["rating"];
      const tone = rating >= 4 ? "great" : rating === 3 ? "ok" : "bad";
      const anonymous = rand() < 0.15;
      const name = anonymous ? null : pick(NAMES);
      const email =
        name && rand() < 0.4 ? `${name.toLowerCase().replace(/[^a-z]+/g, ".")}@example.com` : null;

      // Older reviews have been handled; recent low ratings are the team's to-do list.
      let status: DemoReview["status"] = "new";
      if (ageDays > 10) status = rating <= 3 ? (rand() < 0.85 ? "replied" : "new") : rand() < 0.6 ? "replied" : "new";
      else if (ageDays > 2 && rating <= 2 && rand() < 0.4) status = "replied";

      const notes: DemoReview["notes"] = [];
      if (rating <= 2 && rand() < 0.7) {
        notes.push({
          author: "teammate",
          body: pick(TEAMMATE_NOTES),
          createdAt: new Date(createdAt.getTime() + 3 * 3_600_000),
        });
        if (status === "replied") {
          notes.push({
            author: "owner",
            body: pick(OWNER_NOTES),
            createdAt: new Date(createdAt.getTime() + 26 * 3_600_000),
          });
        }
      }

      reviews.push({
        businessKey: business.key,
        rating,
        comment: rand() < 0.1 && rating >= 4 ? null : nextComment(COMMENTS[business.key][tone]),
        customerName: name,
        customerEmail: email,
        status,
        createdAt,
        // Notes can't be in the future relative to the reset.
        notes: notes.filter((n) => n.createdAt.getTime() <= now.getTime()),
      });
    }
  }

  // Fixed, recent, unanswered complaints so the "Needs reply" queue always has real work in it.
  reviews.push(
    {
      businessKey: "bistro",
      rating: 2,
      comment: COMMENTS.bistro.bad[0],
      customerName: "Dana Whitfield",
      customerEmail: "dana.whitfield@example.com",
      status: "new",
      createdAt: new Date(now.getTime() - 0.4 * DAY),
      notes: [],
    },
    {
      businessKey: "bikes",
      rating: 1,
      comment: COMMENTS.bikes.bad[1],
      customerName: "Marco Bianchi",
      customerEmail: null,
      status: "new",
      createdAt: new Date(now.getTime() - 1.7 * DAY),
      notes: [{ author: "teammate", body: TEAMMATE_NOTES[1], createdAt: new Date(now.getTime() - 1.5 * DAY) }],
    },
  );

  // One obvious spam review, flagged, to show off the status.
  reviews.push({
    businessKey: "coffee",
    rating: 1,
    comment: "Cheap followers and likes!!! Visit my profile for a discount code",
    customerName: null,
    customerEmail: null,
    status: "flagged",
    createdAt: new Date(now.getTime() - 4 * DAY),
    notes: [{ author: "teammate", body: "Spam. Flagging so it stays out of the stats discussion.", createdAt: new Date(now.getTime() - 4 * DAY + 600_000) }],
  });

  return reviews.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
}
