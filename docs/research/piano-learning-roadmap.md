# Piano learning roadmap: what the evidence and other apps say PlayingMusic should build next

Research for the piano side, December 2026, at spec 1.25.0; what it says about the app was
checked again at 1.27.0. It covers the learning science of practising an instrument, a teardown
of the leading piano apps, and how playing can be judged over MIDI. It ends in a ranked list of
features. Nothing here is a decision: the specs (`doc/PIANO.md`, `doc/DESIGN.md`) still decide,
and each feature that goes ahead needs its own design.

Several claims on spacing, mixing, sleep, habits, streaks and quitting were corrected after the
research for [piano-practice-routine.md](piano-practice-routine.md), whose section 6 lists them. The ranking wasn't redone.

## Summary

- **PlayingMusic is already well placed.** It reads notation, never falling notes. It has a
  wait mode and an in-time mode. Its timing windows are honest but forgiving, and it marks
  bars and loops them. It schedules spaced review for Course. Reviews say most leading apps
  get several of these wrong.
- **The open ground is what MIDI already sends and the app throws away**: the sustain pedal
  (CC64), velocity and note-offs. No mainstream app was found that grades the pedal or
  dynamics; a small one, Preludia, says it scores touch strength. Piano Marvel says
  outright that it doesn't read the pedal over MIDI. Pedalling is also the clearest gap in what
  the app teaches.
- **The best-supported learning findings** are spacing (meta-analysis, but weak for complex
  skills, and no test was found of replaying pieces already learnt), learners misjudging which
  practice works (several studies), and how errors are fixed mattering more than hours (one small
  observational study, 17 pianists). Whether mixing items beats repeating one is disputed in
  music. Next best: feedback after a pass is safer than busy live displays, and sight-reading
  grows mainly with how much is read.
- **What backfires**: people keep going less after a broken streak than with one intact, and
  points or leaderboards can undermine motivation. Making feedback scarcer, or letting players
  choose when to get it, has no reliable benefit once publication bias is corrected for.
- **Top five, in order:**
  1. Spaced review of the player's own pieces.
  2. Pedalling, read and judged.
  3. A Pieces trouble-spot loop that works the way the best practisers do.
  4. A streak that survives a missed day, plus progress that means something musically.
  5. Hearing your own take played back.

## How to read the evidence labels

| Label | Meaning |
|---|---|
| **MA** | peer-reviewed meta-analysis or systematic review |
| **PR** | peer-reviewed single study (sample size given where it matters) |
| **EX** | expert or practitioner: teachers, pedagogy articles, theses |
| **TD** | technical documentation or code (specs, READMEs, help pages describing mechanics) |
| **IR** | independent review by a journalist or teacher (many carry affiliate links) |
| **V** | vendor claim |
| **U** | user reports (app stores, Trustpilot, Reddit), with how widespread |
| **A** | anecdote |
| **INF** | this report's own inference or design call, not a source's claim |

**Two cautions apply throughout.**
- Much of the classic feedback and scheduling evidence comes from simple laboratory motor
  tasks. Piano is a *complex* skill in the motor-learning sense, and rules from simple tasks
  can fail to carry over or even reverse ([Wulf & Shea 2002](https://www.doi.org/10.3758/BF03196276), MA).
- Music-specific studies are small (n = 10–60) and mostly of music students, not adult
  hobbyists. Many primary papers were read only as abstracts or secondary summaries.

The full working notes, with every source, are outside the repo in the session's notes folder
(`track1_learning_science.md`, `track2_competitors.md`, `track3_midi_assessment.md`).

## What PlayingMusic does today (the baseline)

- **Judged:** pitch, in the written octave in Reading and Pieces, by pitch class in Course. Also
  note onsets: at the player's own pulse in Reading, and within ±200 ms of the beat in Pieces in
  time, Reading's *Keep the beat* and Course. All tolerances sit in `practice/tolerances.ts` and
  `practice/course/timing.ts`.
- **Not judged:** note length, the pedal, dynamics and evenness. `midi/parseMessage.ts` drops
  every control change, CC64 included. Velocity gets as far as `midiInput.ts`, which
  only sounds the note with it; the stores see held keys alone.
- **Feedback:** a ✕ where the wrong key would be written, the right notes only after the 3rd
  slip (§6.4, §6.8), and a graded page or bar map afterwards.
- **Scheduling:**
  - Course review is due after 2, 4, 8… days, a slip brings a lesson back tomorrow, and a lesson
    is *solid* after clean plays on two different days (§6.11).
  - Chords' Daily mixes everything already passed (§5.3).
  - Pieces has no schedule: bar marks persist, but nothing brings a piece back.
- **Motivation:** one daily goal in active minutes and one streak of consecutive days
  (DESIGN.md §3, `src/shared/days.ts`). There are no points or badges.

---

## Track 1: Learning science

### 1.1 Feedback

- **Cutting how often feedback is given has little reliable benefit.**
  - The old "guidance hypothesis" said frequent feedback helps during practice but hurts
    retention.
  - A 2022 meta-analysis found no significant effect of reduced feedback frequency at any time
    point, in an underpowered literature. A preregistered one found only a small,
    non-significant edge at delayed retention, g ≈ .21 ([McKay et al. 2022 and related, read as
    a summary](https://www.aminer.org/pub/623008115aee126c0fa6459b/meta-analysis-of-the-reduced-relative-feedback-frequency-effect-on-motor-learning); MA).
- **Letting learners choose when to get feedback is worth about nothing for learning.** The
  effect fell from g ≈ .44 to ≈ .11 after correcting for publication bias
  ([McKay et al. 2022, Meta-Psychology](https://raw.github.com/cartermaclab/carterlab-papers/main/2022_mckay-etal_meta-analytic-findings-of-the-self-controlled-motor-learning-literature-underpowered-biased-and-lacking-evidential-value.pdf), MA).
- **Real-time visual displays carry the biggest risk of dependence.**
  - Concurrent feedback tends to hurt learning of simple tasks but can help complex ones
    ([Sigrist et al. 2013](https://www.doi.org/10.3758/S13423-012-0333-8), MA).
  - In their rowing-type task, feedback given *after* the trial beat real-time visual, audio and
    haptic feedback ([Sigrist et al. 2013, JMB](https://typeset.io/pdf/terminal-feedback-outperforms-concurrent-visual-auditory-and-2azidldbq5.pdf), PR).
  - A two-hand skill learned with a visual display came to depend on it; one learned with
    rhythmic sound held up without it ([Ronsse et al. 2011](https://doi.org/10.1093/cercor/bhq209), PR, lab task).
    Tapping learned with a tone on each key also stayed even once the sound was gone
    ([van Vugt & Tillmann 2015](https://pubmed.ncbi.nlm.nih.gov/25721795/), PR, n = 36).
  - Percussion students given real-time visual feedback made no fewer timing or dynamics
    errors. Feedback on overall style helped them copy the style, at a possible cost to timing
    ([Brandmeyer et al.](https://link.springer.com/article/10.1007/s00426-010-0291-6), PR).
- **A display only helps if it says right or wrong.** A real-time pitch display without
  right/wrong information did not help children's pitch matching, and with it, it did. Beginners
  did better with detailed displays, advanced players with simple ones
  ([review in Frontiers 2021](https://www.frontiersin.org/journals/psychology/articles/10.3389/fpsyg.2021.684693/pdf), PR, small and old).
- **Over a third of feedback interventions lower performance**, mostly when the feedback points
  at the person rather than the task ([Kluger & DeNisi 1996](https://scholars.huji.ac.il/node/1802), MA, 607 effects, not music).
- **Feedback on the result vs feedback on the movement.** "Wrong note" or "late" is about the
  result. Feedback on how the movement was made ("thumb under too late") is the kind thought to
  matter more as skills get complex. No music study compares the two head to head (EX). Over
  MIDI the app can give the first and a little timing detail (rushing, dragging), never
  technique.

**What this means for the app**
- Keep the current ✕ now, right notes after the 3rd slip; there is no case for making it
  stingier.
- Put detail into a short summary *after* a pass or page, not into the live display.
- Keep the music itself as the main channel.
- Phrase feedback about bars and beats, never about the player (INF from the above).

### 1.2 Spacing and interleaving

- **Spacing is one of the most robust findings in learning, mostly for simple tasks and facts**:
  spaced practice beat massed practice with d ≈ .46 overall, but only .07–.11 for complex tasks,
  and .16 where the gap was over a day ([Donovan & Radosevich 1999](https://www.gwern.net/docs/spaced-repetition/1999-donovan.pdf), MA).
- **For music the evidence is thin and mixed.**
  - A piano study found no spacing effect, though its gaps were 15 minutes at most and its test
    came 5 minutes later ([Wiseheart et al. 2017](https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0182986), PR, n = 100, mostly non-pianists).
  - 87 students learned a song until they knew 95% of the words, then reviewed it once. Three weeks
    later the *words* were remembered better when that review had been spaced. For the *melody*
    only one of four comparisons favoured spacing. Gaps of two days and of a week did equally well
    ([Katz et al. 2021](https://doi.org/10.1186/s41235-021-00345-7), PR).
  - No study was found of reviewing instrumental pieces already learnt.
- **The best gap grows with how long something must be remembered**: about 20–40% of the
  retention interval for a one-week test, 5–10% for a year ([Cepeda et al. 2008](https://pubmed.ncbi.nlm.nih.gov/19076480/), PR, n > 1,350, verbal).
- **Whether sleep helps on keyboard is disputed.**
  - While learning a 9-note sequence, only the group with 24 hours between sessions gained
    accuracy by the second one, but speed rose with every gap, and a day's gap mixes sleep with time
    ([Simmons 2011](https://www.bohrium.com/paper-details/distributed-practice-and-procedural-memory-consolidation-in-musicians-skill-learning/813362932149649409-5172), PR, n = 29, musicians but not pianists).
  - In a version with the tempo fixed, from the same author's thesis, gaps of 5 minutes and 6 hours
    helped accuracy and a day's gap didn't ([Simmons 2007](http://hdl.handle.net/2152/3497), EX, abstract only).
  - Pooled lab studies give no convincing evidence that sleep adds to a new movement skill
    ([Rickard & Pan 2017](https://sc-pan.github.io/pdf/RP_PB_2017.pdf), PR, a reply to critics of their 2015 analysis).
  - The UT Austin lab has a series of such studies on overnight gains with keyboard melodies
    ([CML](https://cml.music.utexas.edu/research/skill-learning-and-procedural-memory), PR).
- **Interleaving helps in the lab; in music the studies conflict.**
  - Motor learning: random practice beat blocked practice on transfer, SMD ≈ .55, mostly from the
    lab. In real-world tasks it was .37 and not significant, or .11 without two outlying studies
    ([Czyż et al. 2024](https://pmc.ncbi.nlm.nih.gov/articles/PMC11349744), MA). For keeping a skill, the real-world gain was almost nil
    ([their companion paper](https://doi.org/10.1038/s41598-024-65753-3), MA, abstract only). An older analysis found d ≈ .19 in applied
    settings (Brady 2004, MA).
  - 25 trained pianists who practised melodies in random order were *faster* two days later, yet
    predicted the opposite ([Abushanab & Bishara 2013](https://pubmed.ncbi.nlm.nih.gov/23508339/), PR, abstract only).
  - **20 advanced violinists did best after 24 hours when they had repeated one thing**
    ([Mathias & Goldman 2024](https://doi.org/10.1177/00224294231222801), PR, abstract only).
  - 19 school wind players showed no main difference
    ([Stambaugh & Demorest 2010](https://doi.org/10.1177/8755123310361768), PR, abstract only).
  - In 10 advanced clarinettists the result leaned toward random order but was mostly not
    significant
    ([Carter & Grahn 2016](https://www.frontiersin.org/journals/psychology/articles/10.3389/fpsyg.2016.01251/full), PR).
  - 41 beginner clarinet pupils played 7-note exercises faster 24 hours after random-order
    practice. No difference was reported in accuracy or evenness
    ([Stambaugh 2011](https://digitalcommons.georgiasouthern.edu/music-facpubs/13), PR, abstract only).
- **Mixing works for the ear as well**: interleaved training improved interval identification and
  composer-style recognition in novices, who still rated blocked training as better
  ([intervals](https://ink.library.smu.edu.sg/soss_research/4316); [styles, JRME 2020](https://journals.sagepub.com/doi/abs/10.1177/0022429420908312), PR).
- **One missed day doesn't derail a habit.** The habits were simple ones, such as a drink or a
  walk, and took a median of about 66 days to form, with a range of 18 to 254. The curve fitted
  well for only 39 of the 82 people, and longer gaps weren't tested
  ([Lally et al. 2010](https://doi.org/10.1002/ejsp.674), PR, abstract only).

**What this means for the app**
- The app may offer mixing once an item goes right, but shouldn't insist on it (INF). How practice
  feels is a poor guide to what works.
- A new item gets a few blocked repetitions, then may join mixed review.
- Review gaps should keep growing past 8 days, as Course's already do (16, 32… up to 128).
- Pieces is the one place with no spacing at all.

### 1.3 Deliberate practice: how beats how much

- **Practice explains less than the "10,000 hours" story says.** Deliberate practice explained
  about 21% of the variance in music ([Macnamara et al. 2014](https://pubmed.ncbi.nlm.nih.gov/24986855/), MA).
  A music-only meta-analysis found larger correlations, r ≈ .61 ([Platz et al. 2014](https://dx.doi.org/10.3389/fpsyg.2014.00646), MA).
- **Duke, Simmons & Cash 2009** studied 17 advanced piano students
  ([paper](https://doi.org/10.1177/0022429408328851), PR, correlational, abstract only; what the best players did is from a
  [briefing](https://www.structural-learning.com/research-briefings/practise-the-hard-bit)).
  - Total practice time, repetitions and run-throughs did not predict next-day performance; the
    share of *correct* trials did.
  - The best players made errors early on too, but more wrong tries overall went with a worse
    result (r = .48). The difference was in how they handled them. They:
    - found exactly where each error was;
    - isolated it;
    - slowed down just before the trouble spot;
    - repeated it until clean several times before playing it in context again.
- **Strategies predict more than hours.** Children's use of practice strategies, and how long
  they expected to keep playing, predicted achievement beyond hours practised
  ([McPherson longitudinal study](https://www.bps.org.uk/psychologist/motivating-musical-learning), PR, n = 157).

**What this means for the app**
- Count clean passes, not just minutes.
- Build the "find it, isolate it, slow before it, clean several times, widen back" loop into
  Pieces.
- After two misses in a row on one spot, steer toward a smaller or slower loop.

### 1.4 Slow practice, tempo ramps, chunking, mental practice

- **Gradual tempo ramps have thin evidence.**
  - An old study found alternating slow and goal tempo beat a stepwise ramp.
  - A 2001 study of woodwind players found no differences
    ([summary](https://scholarlycommons.pacific.edu/researchday/2018/events/27); PR, old and small).
  - Researchers caution that slow practice can change the movement itself (EX).
- **Chunking helps beginners and hard passages.** A concert pianist practised in sections bounded
  by the music's structure ([Chaffin & Imreh 2002](https://musiclab.uconn.edu/wp-content/uploads/sites/290/2013/10/Practicing-Perfection-Chaffin-2002.pdf), PR, case study).
- **Mental practice helps, but less than physical.** The effect is r ≈ .13 in the latest
  meta-analysis ([Toth et al.](https://pure.ul.ie/en/publications/does-mental-practice-still-enhance-performance-a-24-year-follow-u/), MA).
  In pianists, mental plus physical practice approaches extended physical practice (PR).
- **Practise near 85% right.** A model puts the best training accuracy at about 85%
  ([Wilson et al. 2019](https://news.arizona.edu/news/learning-optimized-when-we-fail-15-time),
  PR, theoretical), which fits the challenge-point framework (MA, theory).

**What this means for the app**
- Keep Pieces' *Speed climbs*, but now and then add a pass at the goal tempo.
- Start a loop a beat before the trouble.
- Aim for an error rate that is low but not zero.

### 1.5 Sight-reading

- **Reading volume matters most.** Practice explained about 45% of sight-reading variance, and
  working memory about 7% more ([Meinz & Hambrick 2010](https://www.psychologicalscience.org/news/releases/musical-skill-reflects-working-memory-capacity-in-addition-to-practice-time.html), PR, 57 pianists).
- **Other predictors**: psychomotor speed, inner hearing, and sight-reading experience built up
  early ([Kopiez & Lee](https://edisciplinas.usp.br/pluginfile.php/5556036/mod_resource/content/0/Artigo-KopiezLee-DynamicModelSightReading-2006.pdf), PR, 52 pianists).
- **Training adds little over simply reading more.** Across 92 studies, training beat controls
  by only |d| ≈ .18, because the controls improved too
  ([Mishra 2014](https://profiles.umsl.edu/en/publications/improving-sightreading-accuracy-a-meta-analysis/), MA).
- **The programme that worked for pianists combined rhythm, accompanying and style** and did
  better than any one of them alone ([Zhukov et al. 2016](https://figshare.utas.edu.au/articles/journal_contribution/Improving_sight-reading_skills_in_advanced_pianists_a_hybrid_approach/22913330), PR, abstract only; the earlier
  [2013 study](https://doi.org/10.1080/14613808.2013.819845) of the single programmes had 100 advanced pianists).
- **Read-ahead is a strategy, not a trainable trait.** How far the eyes run ahead grows with
  skill but shrinks on hard music ([Perra et al. 2021](https://bop.unibe.ch/JEMR/article/view/7845), MA;
  [Lim et al. 2019](https://www.nature.com/articles/s41598-019-54364-y), PR, 30 pianists).
  **No study trains read-ahead by hiding notes.**
- **Adult novices learn to read slowly**, still decoding note by note at leaps after nine months
  ([Penttinen & Huovinen 2011](https://research.utu.fi/converis/portal/detail/Publication/1528890?lang=en_US), PR, n = 15).

**What this means for the app**
- Endless fresh pages at the right level is the right core.
- Add a play-along where the app keeps going (the accompanying condition), plus rhythm-led pages.
- Keep *Bars vanish* as an optional challenge, not a trainer.

### 1.6 Memorisation

- **Experts memorise with planned landmarks.** They build "performance cues" at structural and
  expressive points and practise recalling from them ([Chaffin & Imreh 2002](https://musiclab.uconn.edu/wp-content/uploads/sites/290/2013/10/Practicing-Perfection-Chaffin-2002.pdf), PR, case studies).
- **Using several kinds of memory helps.** Players who combine aural, visual, kinaesthetic and
  analytical memory feel more secure, analytical memory especially
  ([Ginsborg 2024](https://books.openbookpublishers.com/10.11647/obp.0389/ch11.xhtml), EX/review).
- **Retrieval practice is unproven for playing.** Recalling beats re-reading for verbal material
  (MA). For piano melodies the tests exist, but their results weren't available
  ([College Music Symposium 2025](https://symposium.music.org/volume-61-no-2/articles-1752877062/does-retrieval-practice-enhance-memorization-of-piano-melodies)).

**What this means for the app**
- A "from memory" pass in Pieces is plausible but not proven.
- Player-marked landmarks with drills that start from any of them follow the expert method.

### 1.7 Motivation and gamification

- **Why people quit.** Young people who quit music felt less competent, less in control and less
  connected at the time ([Evans, McPherson & Davidson 2013](https://research-repository.uwa.edu.au/en/publications/the-role-of-psychological-needs-in-ceasing-music-and-music-learni/), PR).
  Self-determination theory is the usual frame for this ([Evans 2015](https://selfdeterminationtheory.org/wp-content/uploads/2021/05/2015_Evans_SDT_MusicEdu.pdf), MA, conceptual).
- **Rewards can undermine motivation.** Expected rewards tied to doing or performing a task
  lowered intrinsic motivation ([Deci, Koestner & Ryan 1999](https://pubmed.ncbi.nlm.nih.gov/10589297/), MA).
- **Gamification gives small, fragile gains.** Average effects are g ≈ .25–.49, and only the
  learning effect held up in rigorous studies ([Sailer & Homner 2020](https://link.springer.com/article/10.1007/s10648-019-09498-w), MA).
  Badges and a leaderboard lowered motivation and exam scores in one class
  ([Hanus & Fox 2015](https://doi.org/10.1016/j.compedu.2014.08.019), PR, 71 students).
  In two online courses they changed scores neither way ([Balci et al. 2022](https://pmc.ncbi.nlm.nih.gov/articles/PMC8916940), PR).
- **Streaks cut both ways.**
  - People went on more often with an intact streak than with a broken one, and being able to
    *repair* a broken one made that difference smaller. Against showing no streak at all, a broken
    one came out lower in two studies (48% against 55%, 68% against 78%), but not significantly
    ([Silverman & Barasch 2023](https://doi.org/10.1093/jcr/ucac029), PR; [author copy](https://udspace.udel.edu/bitstreams/7e3e3b64-8bf2-4527-ac93-94a160358165/download)).
  - **A daily goal with a few skips built in beat a strict one.** Over four weeks, 273 people met
    a step target on 4.0 days a week with "seven days, two skips allowed", 2.8 with a strict seven
    and 3.1 with five ([Sharif & Shu 2019](https://anderson-review.ucla.edu/wp-content/uploads/2021/03/Sharif-Shu_EmergencyReserveFailure_OBHDP2019.pdf), PR, step counts, not music).
  - Highlighting streaks raised platform use, and maths scores by about 0.13–0.17 SD among the
    2.3% who took the final test, which the authors say to read with caution
    ([Aulagnon et al.](https://publications.iadb.org/en/streaking-success-effects-highlighting-streaks-student-effort-and-achievement), PR, randomised, ~60,000 pupils).
  - Duolingo's streak figures are V.
- **Why adults quit isn't well known.** In a survey of one university's alumni, 564 people
  answered, but 58% had had lessons only as children and 3% only as adults ([Cooper 2001](https://doi.org/10.2307/3345867),
  PR, abstract only). Other activities came first among the reasons for stopping, though boring
  lessons, dislike of practising and lack of skill were often named too. These reasons were seen only
  in a search extract ([dissertation record](https://www.proquest.com/docview/304275764/abstract/C0ADB5D630894C75PQ/1)), so treat them as uncertain.

**What this means for the app**
- Forgive a missed day.
- Show competence that means something musically, not points.
- Keep the goal small and the player's own.
- A ten-minute sitting should be complete on its own.

### 1.8 Do piano apps work?

- **There are no randomised trials of consumer piano apps.** The nearest is a weak comparison in
  which Skoove and Simply Piano groups scored about 8% above a no-app control
  ([Lei 2022](https://informahealthcare.com/doi/epub/10.1080/10494820.2022.2073373), PR, randomisation unclear).
- **Projected notes don't show transfer to reading.** Notes projected on the keys cut errors
  against sheet music, but transfer to reading notation was never tested
  ([Gugenheimer et al. 2014](https://www.uni-ulm.de/fileadmin/website_uni_ulm/iui.inst.100/1-hci/hci-paper/2014/2014-gugenheimer-piano.pdf), PR, n = 18).
  Nothing shows that falling notes teach reading, which supports keeping the staff central.

---

## Track 2: Competitor teardown

| App | Input | Timing | Dynamics | Pedal | Pacing | Top complaint |
|---|---|---|---|---|---|---|
| Simply Piano | mic + MIDI | weak: early or late notes still go green ([Pianist's Compass](https://pianistscompass.org/?p=9588), IR) | no ([MusicRadar](https://www.musicradar.com/reviews/simply-piano-review), IR) | no | linear path, star gates | mic, billing, plateau |
| Flowkey | mic + MIDI | none found; Wait Mode checks pitch only ([MusicRadar](https://www.musicradar.com/reviews/flowkey-review), IR) | no | no, and no pedal marks shown | song library, 4 levels, short courses | gaps between levels (~7 of 24 recent Trustpilot reviews, U) |
| Skoove | mic + MIDI | graded only when asked; a whole note let go early still scores perfect ([Pianist's Compass](https://pianistscompass.org/?p=5737), IR) | no | no | 500+ lessons, open structure | mislabelled levels |
| Synthesia | MIDI | three modes: melody (pitch + duration), rhythm, recital ([Yamaha Hub](https://hub.yamaha.com/?p=44644), IR) | no | no | none: bring a file | falling notes don't teach reading |
| Yousician | mic + MIDI | perfect/good/bad, early/late, live | no | no | path to level 9 | own notation, difficulty spikes, paywall |
| Playground Sessions | MIDI | strict: ~90% timing + every note to pass, "no human variance" ([Trustpilot](https://nl-be.trustpilot.com/review/playgroundsessions.com), U) | ignored | no | bootcamp levels | too strict; Windows latency (2026) |
| Piano Marvel | MIDI + mic | early/late *by how much* after the run; note release and rests graded ([help](https://support.pianomarvel.com/portal/en/kb/articles/scoring), V) | heard, not graded | **not read over MIDI** (V) | method + SASR placement test | "too professional" |
| Melodics | MIDI | closeness to the beat scales the score; streak multiplier; stars at 50/75/90% ([help](https://support.melodics.com/en/articles/15092017-lesson-scoring), V) | not documented | no | lessons kept apart from 15 Stages (tests) | not a piano course |
| ROLI Learn + Airwave | MIDI + IR camera | not documented | not documented | no | note by note → slow → medium → full | cost, own hardware |
| PianoVision (MR) | MIDI | timing, accuracy, which hand | not documented | no | Learning Engine loops weak bars; Memory Engine fades help | no reading |
| Harmono (2025–26) | mic | claims tempo, dynamics, pedal, voicing ([App Store](https://apps.apple.com/us/app/harmono/id6751014282), V, unverified) | claimed | claimed | suggests bar ranges to work on | too new |

### Mechanics worth knowing

- **Piano Marvel's sight-reading test (SASR)** is the only adaptive level test found
  ([SASR](https://pianomarvel.com/feature/sasr), V). Its scoring formula and outcome data are
  unpublished.
  - Each excerpt gets 20 seconds to look it over, then a count-in, then it is played in time.
  - 80% or better steps up; under 80% is a strike, and three strikes end the test.
  - Scores run 100–1900 over 90 sublevels, calibrated on real players.
- **Melodics' practice tools** ([practice mode](https://support.melodics.com/en/articles/6777027-practice-mode);
  [progress](https://support.melodics.com/en/articles/15091765-understanding-your-progress-in-melodics), V):
  - *Auto BPM*: +10 BPM after each good play.
  - *Memory Mode* (notes hidden) unlocks after an all-green run.
  - *Review & Repeat* replays your last performance.
  - Its XP is openly a measure of dedication, not skill.
  - The default daily goal is 5 minutes.
- **ROLI Learn's Guided Practice** goes note by note → slow → medium → full speed, and its key
  lights fade as skill grows ([ROLI blog](https://roli.com/blog/new-in-roli-learn-guided-practice-and-new-two-handed-lessons), V).
  Its posture and finger feedback needs a camera.

### Patterns across apps

- **What everyone has**: per-note green and red; a wait mode (the most praised feature, U
  widespread); slow, loop and hands separately; an accuracy gate to move on; a streak or daily
  goal.
- **What nobody does well**:
  - **Timing graded honestly but with forgiveness.** Simply and Flowkey barely grade it;
    Playground is too strict.
  - **Note release.** Of the apps above, only Piano Marvel and Synthesia grade it.
  - **Dynamics.** None of the big apps. [Preludia](https://apps.apple.com/app/id6747937187), a small MIDI app, says it scores attack
    and release timing, touch strength and the balance of the sound (V).
  - **The pedal.** Not one mainstream app grades it.
  - **Spaced review of past pieces.** None of the apps above. Small practice trackers do it:
    [Arietta](https://apps.apple.com/app/id6760299792) and [iRepertoire](https://apps.apple.com/us/app/irepertoire/id6593709480) (V). Their listings mention no listening to the
    playing: Arietta goes by the player's own rating, iRepertoire by logged practice.
  - **Fading visual aids.** Only three apps do it.
  - **A useful breakdown after a run**, which reviewers ask for repeatedly (IR).
- **Plateau after beginner** is a common complaint: about 17% of 1–3★ reviews across five apps,
  in a Skoove-sponsored analysis ([Unstar](https://unstar.app/blog/yousician-simply-piano-flowkey-fender-play-music-learning-apps-ranked-2026), U aggregated).
- **The biggest complaint categories don't apply here.** Mic mis-hearing (28%) and billing (~40%)
  don't touch a free, MIDI-only app (same source).

---

## Track 3: Assessing playing over MIDI

### Alignment and score following

- **The field has two families of method**: hidden Markov models (Nakamura's two-hand model;
  Cont's Antescofo) and online time warping ([Dixon 2005](https://webspace.eecs.qmul.ac.uk/s.e.dixon/pub/2005/ijcai05.pdf), PR).
- **Alignment errors sit next to playing errors.** Over 90% of alignment errors fall within
  ±0.1 s of a detected wrong note, so only those small regions need realigning
  ([Nakamura et al. 2017](https://archives.ismir.net/ismir2017/paper/000035.pdf), PR).
  - Notes within 35 ms are grouped as one chord.
  - Normal onset scatter is σ ≈ 100 ms.
  - A "pairing step" turns a missing note plus an extra note of the same pitch into one timing
    slip.
- **Repeats and restarts can be followed in real time.** Jumps outside a local band of 3–10
  positions are treated as equally likely. A repeat takes about 7–12 notes to notice
  ([Nakamura et al. 2014](https://eita-nakamura.github.io/articles/Nakamura_etal_MergedOutputHiddenMarkovModelForScoreFollowing_2014.pdf), PR).
- **Nothing mature runs in the browser.** Partitura, parangonar and Matchmaker are Python
  (Apache-2.0); Nakamura's tool is C++ ([Matchmaker](https://github.com/pymatchmaker/matchmaker),
  [parangonar](https://github.com/sildater/parangonar), TD).
- **Verdict:** keep the in-house follower (`practice/follow.ts`, `practice/pieces/inTime.ts`). It
  is already a constrained left-to-right aligner. Port ideas, not code (INF).

### Timing

- **Listeners hear far finer timing than the app's windows.**
  - One tone displaced by about 6 ms in an even run is detectable, or 2.5% of the interval
    above ~240 ms ([Friberg & Sundberg 1995](https://typeset.io/pdf/time-discrimination-in-a-monotonic-isochronous-sequence-ynslrz5yhj.pdf), PR).
  - Two piano tones about 30 ms apart can be put in order
    ([D'Amario et al. 2019](https://eprints.whiterose.ac.uk/148848/1/journal.pone.0218162.pdf), PR review).
  - So ±200 ms is forgiveness, not perception.
- **Skilled players are not together on purpose.**
  - The melody sounds about 30 ms early, mostly because it is played louder.
  - Between hands the gap is usually over 50 ms, and the bass may lead by up to 180 ms
    ([Goebl 2001](https://iwk.mdw.ac.at/goebl/papers/Goebl_JASA2001_melodyLead.pdf), PR, 22 pianists).
- **Rhythm games bracket the app's windows.** Their windows (TD/V):
  - osu!mania: ±16 ms for a perfect, a miss beyond about ±158–188 ms
    ([osu! wiki](https://osu.ppy.sh/wiki/en/Gameplay/Judgement/osu%21mania)).
  - Rock Band: ±100 ms, and an uncalibrated 30 ms delay was enough to hurt scores
    ([Harmonix](https://www.harmonixmusic.com/blog/rock-band-10th-anniversary-blogs-james-fleming)).

  The app's ±200 ms with early/late from 60 ms is generous but sane for learners. Calibrate input
  delay before tightening below about 50 ms (INF).
- **Judging rhythm at the player's own pulse has research behind it.** Listeners sort played
  rhythms into categories ([Desain & Honing 2003](https://www.mcg.uva.nl/mmm-2003/papers/mmm-28.pdf), PR).
  Lengthening is hard to hear where music expects it, at phrase ends
  ([Repp 1998](https://continuum-hypothesis.com/music/Repp-DetectabilityLocalDeviations-1998.pdf), PR).
  Reading's 2/3–1.5× band ends exactly at a dotted note's ratio, so a check on the ratio between
  neighbouring notes would make that line firmer (INF).
- **Evenness** is usually measured as the spread of the gaps between onsets. At 125 ms per note,
  about 9 ms of jitter matched healthy professionals
  ([van Vugt et al. 2012](https://www.frontiersin.org/journals/psychology/articles/10.3389/fpsyg.2012.00495/full), PR).
- **Note length from note-offs.** Staccato sounds about 40% of the gap to the next note and
  repeated notes about 60%; legato overlap scales with the gap
  ([Bresin & Battel 2000](https://informahealthcare.com/doi/abs/10.1076/jnmr.29.3.211.3092), PR).
  Length means nothing to the ear while the pedal is down (INF).

### Velocity and dynamics

- **Velocity is not a calibrated loudness.** The MIDI spec leaves its meaning open and keyboards
  differ ([Dannenberg 2006](https://researchr.org/publication/Dannenberg06-0/bibtex), PR;
  [Sound On Sound](https://www.soundonsound.com/sound-advice/q-which-midi-velocity-curve-should-use-my-controller-keyboard), EX).
- **Listeners notice small velocity differences**: about 2.7–4.5 units on a Disklavier
  ([Slade et al. 2022](https://journals.sagepub.com/doi/10.1177/03057356221126203), PR).
- **Experts separate the hands' dynamics more than amateurs do**
  ([Kim et al. 2022 review](https://www.scitepress.org/Papers/2022/111376/111376.pdf), PR).
- **So judge relative to the player's own range.** Melody over accompaniment, an accent over its
  neighbours, and the slope of a hairpin; a gap of about 10 units is a reasonable start (INF).

### Pedalling (CC64)

- **The pedal is officially a switch, but many pianos send in-between values.** Values 0–63 mean
  up and 64–127 down; many digital pianos send values in between for half-pedal
  ([CMtext](https://cmtext.indiana.edu/MIDI/chapter3_controller_change.php), TD).
- **Detecting pedalling is studied; grading it against a score is not.** Research detects
  pedalling and its depth ([Liang et al. 2017](https://homes.create.aau.dk/dano/nime17/papers/0062/paper0062.pdf), PR),
  but **no research or app was found that grades pedal timing against a score.**
- **The technique to teach** is legato (syncopated) pedalling. Lift and press again just after
  the new notes sound, fingers still holding them
  ([Yamaha Hub](https://hub.yamaha.com/music-educators/instruments/piano/piano-pedagogy-pedaling), EX).
- **MusicXML marks where the pedal goes down, comes up or changes**
  (`<pedal type="start|stop|change|continue">`, [W3C](https://www.w3.org/2021/06/musicxml40/musicxml-reference/elements/pedal), TD).
  MuseScore reportedly exports a change as stop + start (A).
- **Proposed rules, to be tuned by playing** (INF):
  - *Blur*: the pedal never comes up from about 100 ms before to about 400 ms after a written
    change.
  - *Dry*: the pedal comes up before the new notes while the old keys are already up.
  - *Good legato pedal*: up 0–300 ms after the new spot, down again before the fingers let go.

### Hands and chords

- **The score gives the hand for free.** A matched note can take its hand from its written staff
  (`WrittenNote.staff` in `practice/pieces/written.ts`). Guessing from pitch alone is wrong about
  10% of the time with a keyboard split and 7% with the best model
  ([Nakamura et al. 2014](https://archives.ismir.net/ismir2014/paper/000251.pdf), PR). So
  guessing is only needed for extra notes.
- **Not every mistake stands out.**
  - Only 59% of score deviations were judged conspicuous
    ([Morsi et al. 2023](https://archives.ismir.net/ismir2023/paper/000041.pdf), PR).
  - The commonest beginner slip is a soft extra key a semitone or tone from the right one,
    struck with it. Restarting a few seconds back is a category of its own
    ([Morsi et al. 2024](https://smcnetwork.org/smc2024/papers/SMC2024_paper_id171.pdf), PR).

### Libraries

| Library | Use here |
|---|---|
| OSMD (already used by Pieces), @tonejs/midi (MIT) | usable in the browser |
| parangonar, Partitura, Matchmaker (Python, Apache-2.0) | dev-time only: check the follower's matches on recorded takes, read their reference code |
| piano-synmist (Python) | its taxonomy of beginner mistakes, for writing follower test fixtures in TS |

---

## Ranked features

**How they are ranked:**
- the strength of the evidence;
- how big the gap is: what the app doesn't teach, and what no competitor does;
- how much it builds on what exists;
- its size.

**Sizes** are rough: **S** is about a day of work, **M** a few days, **L** a week or more.

**Every feature changes behaviour**, so each needs a spec section, a MINOR version and, where
saved data changes, a migration (CLAUDE.md).

### 1. Spaced review of the player's own pieces — M

- **What:** Pieces gets the schedule Course has.
  - A piece, or a loop of it, that has been played clean becomes due after growing gaps (2, 4, 8,
    16… days).
  - A slip brings it back sooner.
  - Due pieces show on Home, and possibly as a leg of Daily.
  - A review opens on its marked bars first, then the whole.
- **Evidence:**
  - Spacing (Donovan & Radosevich, MA; Cepeda, PR). It doesn't test pieces already learnt: Cepeda
    is about facts, and the effect is small for complex tasks. The nearest test is of a song, where
    the clear gain was in the words, not the melody (Katz, PR). That it holds for replaying pieces,
    and these gaps in days, are INF. The two keyboard tests of gaps are mixed (Wiseheart, PR;
    Simmons, PR).
  - The app picking what comes back, since players misjudge what works (Abushanab & Bishara, PR).
  - No app was found that schedules review of pieces from how they were *played*; small
    trackers schedule it from ratings or logged practice (track 2).
- **Where:**
  - The scheduling rules exist in `practice/course/reviews.ts`. Reuse their shape, not their
    file: piano code shares by meaning, not look.
  - Bar marks already persist (`practice/pieces/marks.ts`).
  - New state lives in Pieces' own storage (`storage/pieces.ts`), whose version moves with any
    added field (DESIGN.md §4), and Home shows what is due (`components/PiecesHome.tsx`).
  - The spec is PIANO.md §6.9, which says today that a piece keeps only which bars go wrong.

### 2. Pedalling, read and judged — M/L

- **What:**
  - Read CC64 as a continuous value.
  - In Pieces, judge the pedal only where the score marks it: blur across a change, a dry gap,
    a late press.
  - Show it as a mark under the bar, like *Early and late*: an option that informs and never
    marks the bar.
  - A short pedalling drill in Course or Chords: a slow progression, pedal changed on each
    chord (the Yamaha drill).
- **Evidence:**
  - The biggest teaching gap the coverage notes found: pedalling is never taught or judged.
  - The technique is EX.
  - No research or app grades it (track 3; Piano Marvel, V). That makes it new ground, so the
    rules are INF and must be tuned by playing.
- **Where:**
  - `midi/parseMessage.ts` and `midi/types.ts` gain a pedal event; it is dropped today. It also
    has to get through `midiInput.ts`, which passes the stores only the held keys.
  - `midi/simulatedMidiSource.ts` and `e2e/fakeMidi.ts` need a way to press the pedal.
  - `<pedal>` marks are read off the score into `practice/pieces/written.ts`, where
    `components/engrave.ts` fills it in.
  - A pure `practice/pedal.ts` judge sits beside `inTime.ts`, with its tolerances in
    `practice/tolerances.ts`.
- **Spec conflict:** PIANO.md §6.9 and §6.11 say the pedal isn't judged; that sentence would
  change.

### 3. A Pieces trouble-spot loop that works like the best practisers' — S/M

- **What:**
  - When the bar map suggests a loop, start it a beat before the first marked note.
  - After two missed passes in a row, offer to shrink it or slow it.
  - Once it is clean, widen it by a bar each side, "back into context", before handing back to
    the whole piece.
  - Show the clean-pass ratio ("5 of 8 clean").
  - In *Speed climbs*, play every third climb at the goal tempo once.
- **Evidence:** Duke, Simmons & Cash 2009 (PR, 17 pianists); tempo alternation (PR, weak);
  error rate near 85% (PR, theoretical).
- **Where:**
  - The suggestion is in `practice/pieces/marks.ts` (`SUGGESTED_BARS`).
  - The loop and speed logic is in `store/piecesStore.ts` and `practice/pieces/inTime.ts`.
  - The map is in `components/PieceMap.tsx` and `BarMap.tsx`.
  - Spec: PIANO.md §6.9 *Speed climbs* and *The bar map*.

### 4. A streak that survives a missed day, and progress that means something — S

- **What:**
  - The streak forgives missed days, with no paid repair and no freeze to buy. How many is a
    design call: the amount tested was two in seven, with step counts.
  - Home shows days played in the last 30 (14 today) and the longest streak beside the current
    one (on Progress today).
  - The goal line names one musical gain from the sitting: "bars 9–12 clean", "Reading level 5,
    4 pages B or better", "C maj7 now solid".
- **Evidence:**
  - A daily goal with skips built in beat a strict one (Sharif & Shu, PR, step counts).
  - People go on less with a broken streak than an intact one, and being able to repair it softens
    that (Silverman & Barasch, PR). That a broken one is worse than none isn't shown.
  - One missed day doesn't hurt a simple habit (Lally, PR).
  - Competence information supports motivation where rewards undermine it (Deci et al., MA;
    Evans, PR).
  - Count quality, not just minutes (Duke, PR).
- **Where:**
  - The streak arithmetic is in `src/shared/days.ts`.
  - The goal line is in `components/goalLine.ts`.
  - DESIGN.md §3 defines the streak as consecutive days that met the goal, so the rule change
    lands there, shared by both sides.
  - It is pure, so the work is mostly tests.

### 5. Hear your own take — S/M

- **What:** after a page in Reading, a pass in Pieces or a Course play, *Listen to yours* plays
  back what was actually played: keys, timing and, once read, velocity and pedal. *Listen*
  already plays the piece as written.
- **Evidence:**
  - Feedback after the pass is safer than live displays, and sound-based feedback holds up when
    it is removed (Sigrist, MA; Ronsse, PR; van Vugt & Tillmann, PR).
  - Teachers recommend recording yourself (EX).
  - Melodics' *Review & Repeat* (V) and reviewers' requests for breakdowns after a run (IR).
  - It also makes items 2, 7 and 8 audible.
- **Where:**
  - Record held-key events in the stores (`store/readingStore.ts`, `piecesStore.ts`,
    `courseStore.ts`), with a time limit on what is kept.
  - Play them through `shared/audio/playNotes.ts`, as *Listen* does. Its notes have no velocity
    yet, and `audio/piano.ts` sounds only live keys.
  - Nothing is saved between sittings.

### 6. Reading: a play-along that won't wait, and time to look the page over — M

- **What:**
  - A *Play along* switch beside *Keep the beat*: the app plays a simple part (the bass of the
    page's progression) in time and never waits, as an accompanist would.
  - Optionally, a set few seconds to look the page over, as SASR does. *Keep the beat* already
    stands still until a key is pressed, so there is time to look (§6.8).
  - Pages that lean on rhythm, from the existing *Hard to read* skills.
- **Evidence:**
  - Reading volume is the main lever (Meinz & Hambrick, PR; Mishra, MA).
  - The programme that worked for pianists combined accompanying, rhythm and style
    (Zhukov, PR).
  - SASR's look-over time (V).
- **Where:**
  - Pages come from `practice/reading/page.ts`, which already has a progression under every
    page.
  - The beat is `practice/beat.ts` and `store/readingStore.ts`.
  - Sound goes through `audio/`.
  - Spec: PIANO.md §6.8. It says *Keep the beat* "doesn't wait"; play-along is the same clock
    with a part on it.

### 7. Note length and release — M

- **What:** read note-offs, and in Pieces in time judge a note let go far too soon, or a rest
  played through. It is an option like *Early and late*, off whenever the pedal is down.
- **Evidence:**
  - Bresin & Battel (PR) give the articulation norms.
  - Few apps grade release: Piano Marvel, Synthesia and Preludia (V/IR). Skoove's "perfect" for
    a note let go early is a documented complaint (IR).
- **Where:**
  - `practice/follow.ts` notes that "only a key going down counts" today.
  - Releases would come from the held-key stream in `midiInput.ts`.
  - `WrittenNote.length` already exists in `practice/pieces/written.ts`.
  - Spec: PIANO.md §6.9, which says note lengths aren't judged.
- **Pairs with item 2:** build that one first.

### 8. Dynamics from velocity — L

- **What:**
  - A one-time "play soft, medium, loud" check per keyboard.
  - In Pieces, as an option, judge three things against the player's own range: the melody
    above the accompaniment, accents, and the direction of written hairpins and p/f changes.
  - Course could add "melody out" for a tune played over chords.
- **Evidence:**
  - Velocity just-noticeable differences (Slade et al., PR).
  - Melody lead and dynamics differences between the hands (Goebl, PR; Kim et al., PR review).
  - No mainstream app grades dynamics; MusicRadar called the gap real (IR).
  - The thresholds are INF.
- **Where:**
  - Velocity is already in `midi/types.ts`, but stops at `midiInput.ts`.
  - Dynamics marks are read into `written.ts` through `engrave.ts`.
  - A pure `practice/dynamics.ts`; calibration in `PianoSettings.tsx`, saved per device.
  - Spec: a new part of §6.9.
- **Why it is last of the big items:** it is the largest, and its thresholds have the least
  evidence. Items 2 and 7 come first because they share the plumbing.

### 9. From memory, and landmarks — M

- **What:**
  - In Pieces, a *From memory* pass over a loop: the bars fade once the loop has been clean, and
    come back on a slip.
  - The player can mark landmarks on the bar map, and *Start anywhere* begins a pass at a random
    landmark.
- **Evidence:**
  - Performance cues (Chaffin & Imreh, PR case studies).
  - Random order: pianists were faster after it, but violinists did better without
    (Abushanab & Bishara; Mathias & Goldman, PR).
  - The testing effect (MA, verbal; unproven for playing).
  - Melodics' *Memory Mode* and PianoVision's *Memory Engine* (V).
- **Where:**
  - Reading's *Bars vanish* already hides bars, but on another renderer; the Pieces one would go
    in `components/PieceSheet.tsx`.
  - Landmarks would join the piece's saved choices (`practice/pieces/choices.ts`).

### 10. Fade the on-screen help as a lesson gets solid — S

- **What:** Course's keyboard shows every key of the bar with its hand, in New and in the loop of
  a change that held you back. Review and Play already go without it. Once a lesson is solid,
  it starts with the keyboard hidden or dimmed, back on two slipped bars, just as the beat grid
  comes back in Review today.
- **Evidence:**
  - Visual dependence (Sigrist, MA; Ronsse, PR).
  - Fading aids is rare and praised: ROLI's fading lights, Melodics, PianoVision (V/IR).
- **Where:** `components/CourseStage.tsx`, keyed off `practice/course/progress.ts`; spec §6.11.

### 11. Follower refinements — M

- **What:**
  - *Pairing*: a missing note plus the same pitch played as an extra is one timing slip. Pieces
    in time already does this, up to a second off (`practice/beat.ts`, `OUT_OF_TIME_MS`).
  - *Restart detection* in Pieces in time: several notes that match nothing nearby are read as
    the player going back. Re-find the place, and count one restart, not a burst of wrong notes.
  - *Hands from the staff*: give matched notes their hand, so the bar map can say which hand
    slips.
  - A soft extra key beside a right one is a brush, not a slip.
- **Evidence:** Nakamura et al. 2014 and 2017 (PR); Morsi et al. 2023 and 2024 (PR).
- **Where:**
  - `practice/follow.ts`, `practice/pieces/inTime.ts`, `marks.ts`.
  - PIANO.md §6.9 says "a wrong key can't be tied to a hand". That stays true for wrong keys,
    but missed and late notes could carry one.

### 12. An input-delay check — S

- **What:** tap along to clicks once, and store the mean offset. It matters only for Bluetooth
  MIDI or before any window is tightened.
- **Evidence:** Rock Band's 30 ms lesson (V); Playground's latency complaints (U).
- **Where:**
  - Output latency is already handled (`audio/playClock.ts`, PIANO.md §6.11).
  - This would be the input side, in settings.

## Kept as is, or left out

- **Keep as is:**
  - *Bars vanish* stays optional; no evidence says hiding notes trains read-ahead.
  - The 3rd-slip reveal stays.
  - The ±200 ms windows stay.
  - The notation-only display stays.
- **Decided against already:** grading evenness in Scales (`doc/IDEA.md`). The research gives a
  ready measure (the spread of the gaps between onsets), so it would be cheap if ever
  reconsidered. It isn't ranked here.
- **Left out:**
  - Points, coins, leagues and leaderboards, which have small or negative effects (Sailer &
    Homner, MA; Hanus & Fox, PR).
  - A paid or earned streak repair.
  - Technique and posture feedback, which needs a camera.
  - Machine-learned grading, which needs data and a server.
- **Belongs to the planned Course sections 6–8:** improvising over a loop. The research here adds
  nothing specific to it.

## Gaps in this research

- No study tests real-time vs after-the-pass feedback for piano notes and rhythm, or a fading
  answer reveal.
- No research gives beginner timing windows. No vendor publishes theirs.
- Nothing was found that grades pedalling against a score, so every pedal threshold above is a
  starting guess.
- There is no public dataset of beginner MIDI aligned to scores with labelled mistakes.
- There are no randomised trials of any consumer piano app, and no study of streaks in music
  practice.
- Several help centres (Yousician, parts of Simply and Melodics) blocked fetching, so some of
  their mechanics come from search snippets.
- Several papers were read only as abstracts; the working notes flag each one.
