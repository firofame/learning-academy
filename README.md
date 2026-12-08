# Learning Academy

Evidence-based revision web app designed for school children preparing on exam eve.

**Live Site:** [https://learn.firofame.workers.dev/](https://learn.firofame.workers.dev/) — family sign-in via Cloudflare Access.

## Key Features

- **Evidence-Based Learning:** Active retrieval practice, immediate explanations, instant corrections, and lagged error rechecks.
- **Subjects & Grades:** Tailored curricula for Grade 2 and Grade 6, with subject availability varying by grade across Spell Bee, Robotics, Maths, Malayalam, Hindi, EVS, Biology, Chemistry, English, History, and Moral Science.
- **Dual Grading Engine:** Deterministic local checks for exact answers and server-side AI evaluation for meaning-based written answers.
- **Offline Access:** Previously accessed content can be available offline after initial online access, but AI-assisted grading requires an internet connection.
- **Multi-Device Support:** Touch-first interface optimized for phones, tablets, and laptops with native Malayalam and Hindi script input.
- **Personal Study Space:** Distinct learner themes, time-aware encouragement, and subject-colored revision cards.
- **Stars & Milestones:** Correct answers earn two stars unaided or one with help. Consecutive local calendar days with a correct answer build a streak; missed days never remove earned stars. Rewards derive from saved attempts, while celebration-seen flags are local to each browser and learner. These are digital rewards only, reset with exam-cycle progress.
- **Gentle Celebrations:** Batch stars, milestone pop-ups, reduced-motion support, and optional synthesized Spell Bee feedback tones controlled by its existing audio toggle. Mock exams hide reward counters and correctness sounds until completion.

- **Exam-Eve Bedtime:** On the night before an exam in the timetable, revision stops at each learner's bedtime (`bedtime` in [profiles.ts](src/data/profiles.ts)) and stays closed until 5 AM. A batch that runs into bedtime ends after the current question. Other nights are left alone.
- **Self-Explanation:** Biology, Chemistry and History questions can carry an optional `selfExplanation: { prompt, reference }`. After a correct answer, the learner explains the answer in her own words, then compares it with the reference. Nothing is graded or saved. Both texts must come from the teacher's notes.

## Next Exam Cycle

Replace the timetable in [timetable.ts](src/data/timetable.ts) and the lessons in `src/data/`. Bedtime and self-explanation follow automatically: the bedtime stop runs on the eve of each new timetable entry, and a self-explanation appears on any question that has one.

## Getting Started

```bash
npm ci            # Install dependencies
npm run dev       # Start local dev server
npm test          # Run test suite
npm run lint      # Type check
npm run build     # Production build
```

## Tests

The suite focuses on curriculum completeness, answer matching (including Malayalam
and Hindi), learner-facing interactions, grading failures, and learning rules.
Cross-device regressions live in [sync.test.ts](src/tests/sync.test.ts). The browser and
the Worker share one merge module ([progressMerge.ts](src/learning/progressMerge.ts)), and
client sync is exercised against the real Worker and Durable Object code using in-memory storage. These are local tests, not a
Cloudflare runtime integration test.
Reward thresholds, calendar streaks, profile isolation, live counters, milestone queues,
and mock-exam privacy are covered by [rewards.test.ts](src/tests/rewards.test.ts) and
[rewardInteractions.test.ts](src/tests/rewardInteractions.test.ts).

Reuse [helpers/storage.ts](src/tests/helpers/storage.ts) for non-DOM storage tests; component tests use
JSDOM's storage. Prefer a representative case for each distinct behavior or failure
path over lists of equivalent inputs, export-alias checks, or decorative metadata
assertions. Keep source-backed curriculum and timetable checks.

Grade 6 History is checked against the teacher's own notes in
[fixtures/social-science-revision-notes.txt](src/tests/fixtures/social-science-revision-notes.txt):
every prompt and every answer line must appear in that file, and the grading
rubric must stay identical to the teacher's answer.

Grade 2 Moral Science is checked the same way against the teacher's notebook in
[fixtures/moral-science-notes.txt](src/tests/fixtures/moral-science-notes.txt):
every question must carry the teacher's own line, and every answer must be the
teacher's own answer from that line.

Deployment to Cloudflare Workers runs automatically via GitHub Actions on push to `main`.

## Access

The whole Worker (app, `/grade`, and `/api/progress`) sits behind Cloudflare Access,
configured in the Cloudflare dashboard rather than in code: Workers → `learn` →
Settings → Domains & Routes → enable Cloudflare Access on `workers.dev`, with a policy
allowing only family emails (one-time PIN). Keep the app served from the Worker's own
origin; a separately hosted copy cannot pass Access.
