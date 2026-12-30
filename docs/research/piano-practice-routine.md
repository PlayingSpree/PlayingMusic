# Piano practice routine: how to fill 10 to 45 minutes a day, and what that means for the app

Research for the piano side, December 2026, at spec 1.29.0. It asks how an adult hobbyist who mostly
teaches themselves (chords, reading, their own pieces, ear, often beside a video course) should lay
out a day and a week. It builds on [piano-learning-roadmap.md](piano-learning-roadmap.md) and corrected it in places (section 6).
Nothing here is a decision: the specs (`doc/PIANO.md`, `doc/DESIGN.md`) still decide.

## Summary

**The routine in three lines, 10 minutes on most days:**

1. Something easy you already play well.
2. One hard spot, slowly, until most tries are clean.
3. Something you like.

Stop if it hurts. With more time, add a pause, some reading or ear work, and a second piece. It
works by hand with the app as it is (section 1).

- **Nobody has tested a whole routine like this**, at any length, on adult hobby pianists. It is put
  together from parts. **Every minute count below is a design choice, not a finding.**
- **What has some evidence:** many days instead of one long sitting (from typing and lab tasks; the
  few keyboard tests are mixed); not learning two look-alike things together; a goal with a few
  skips built in (from step counting).
- **What is teachers' tradition:** the warm-up, starting at the hard spot, the fun ending, the share
  for each activity, and how many pieces to keep going. For aiming at mostly clean tries and for not
  playing from the top, one study each points the same way without proving it.
- **For your hands:** the clearest warning sign is a sudden jump in playing time. Build up in steps
  and pause after 20 to 25 minutes.
- **For the app:** a ready plan with one Start, sized to the time available, that can be changed at
  every step, looks best supported. A locked path, a clock that runs by itself and an endless "due"
  list look worst. No piano app was found that clearly joins its own modes into one sitting.

A fresh AI agent checked a draft of this report against its sources and the app, and its corrections
are worked in. No teacher or researcher has reviewed it.

## How to read the evidence labels

They are the roadmap's: **MA** pooled or review studies, **PR** one peer-reviewed study, **EX**
teachers, health advice for performers and theses, **TD** documentation, **IR** independent press,
**V** a vendor's claim, **U** user reports, **A** anecdote, **INF** our own inference or design
call.

How much was read comes after the label: *text* (the paper, or the parts that matter here),
*summary* (the full page, through a tool that condenses it), *abstract* (nothing more), or *extract*
(a search result or second-hand account, the weakest).

## 1. The routine, usable today

### Set up once

- **Leave the daily goal at 10 minutes.** It is the small bar that keeps the habit; anything beyond
  it is extra. Course makes its sitting as long as the goal, so this keeps Course at 10 as well.
- **Set Daily to 5 minutes** in Settings (it starts at 10). It then makes a good easy start. It
  needs some chords or scales already passed; until then, use Learn.
- **Tie practice to something you already do**: "after my coffee, I sit at the piano". Add a second
  chance for the days it fails: "or before bed".
- **Watching a video isn't practice.** Keep it outside these minutes.

### 10 minutes

| Min | What | Where in the app |
|---|---|---|
| 2 | Something you already play well, slow and quiet | Pieces, or just play |
| 5 | **One hard spot**: a few bars or one chord change | Pieces, a loop |
| 3 | The spot once in its place, then something you like | Pieces, Song mode, or just play |

**On a Course day**, play something easy for a minute, then press Course's own Start. It is the
whole sitting: New gets half, then Review and Play.

### 20 minutes

| Min | What | Where in the app |
|---|---|---|
| 5 | Easy start: known chords and scales; on other days, easy reading or ear | Daily; or Reading, set to 3 pages; or Songs by ear |
| 10 | **The main item**: a new lesson or a hard spot | Course, or Pieces in a loop |
| 5 | Something you like | Pieces, Song mode, or just play |

### 30 to 45 minutes

| 30 | 45 | What | Where in the app |
|---|---|---|---|
| 5 | 5 | Easy start | Daily |
| 10 | 15 | **The main item** | Course, or Pieces in a loop |
| 4 | 5 | Reading or ear, whichever you didn't do last time | Reading, set to 3 pages; Songs by ear or Melodies |
| 3 | 4 | Pause, away from the keys | none |
| 5 | 10 | A second item, already in progress | Pieces, or a Course lesson |
| 3 | 6 | The main item once more, then something you like | Pieces, Song mode, or just play |

- At 45, spend the main item's extra 5 minutes on whatever slipped.
- **A single Course lesson** (*Practice this*) has no time limit. Press End when its minutes are up.
  That is also the way to play a lesson once more at the end.
- Playing the main item once more is only worth it when something else came in between (3.3).

### A week

Any day can be the 10, 20 or 30–45 minute version. Only the main item changes.

| Days | Main item |
|---|---|
| Two in a row | A new lesson, the same one both days |
| The next two | The hardest bars of your piece, then joined to their neighbours |
| The fifth | The lesson again, and older ones |
| The weekend | One day whole pieces, start to end, with one take recorded on your phone; one light day of old pieces or making something up |

- **Any two days may be skipped.** Use the skips when a day goes wrong; don't plan them in.
- **Course will show lessons as due on the other days**, since one that isn't solid is due every day.
  That can be ignored.
- **No course?** Use a new piece, or a preset in Learn, where the table says lesson.
- **No piano nearby?** Melodies and Theory work on a phone. They count toward the goal of the
  browser they are played in, not the piano computer's (DESIGN.md §1).

### Which lines are what

| Some evidence, thin or borrowed | Teachers' tradition | Our own choice |
|---|---|---|
| Many days beat one long sitting | An easy start | Every number of minutes |
| No two look-alike new things together | Start at the hard spot, not the top | What is dropped on a short day |
| Replaying the first of two look-alikes | Hard things early | Which mode fills which slot |
| A goal with skips built in | Aim for mostly clean tries | The days of the week |
| | Ending on something you like | 10 minutes as the small bar |
| | A slot for reading or ear; about two pieces in progress | |

## 2. Rules for using it

- **Under 10 minutes: do one thing**, one hard spot or one page. It counts for the habit. Whether so
  short a sitting teaches much is unknown (3.1). Dead tired? Play something easy, or skip. *(EX,
  INF)*
- **A missed day is covered, not owed.** Don't double up the next day. The app's streak still breaks
  (DESIGN.md §3), so by hand, count "five of the last seven". *(PR, step counting; INF)*
- **Pause 3 to 5 minutes after 20 to 25 minutes of playing.** A shorter sitting needs none. Never go
  past an hour without one. Change passage or hand before one spot gets tired. *(EX; PR for the
  hour)*
- **If it hurts, stop.** Don't play through pain. If pain, numbness or weakness stays, see a health
  professional. This is general information, not medical advice. *(EX)*
- **Build up in steps**: 10 minutes a day, then 20, then 30, then 45, with at least 3 to 7 days on
  each, and only without pain or other symptoms. Slower is fine (section 4). The guide this comes
  from splits each step into short blocks with rests between; we don't. **Coming back from an injury,
  follow [the guide itself](https://www.bapam.org.uk/return-to-play/), not this.** After a week or
  more away, start lower and climb again. *(EX, adapted by us)*
- **On a hard spot**, aim for mostly clean tries: slower or smaller until it is right, then a few
  times clean. Between tries, stop for a moment and decide what to change. *(EX; one correlational
  study points the same way)*
- **Swap an item** when it has been clean on a few days, or when you dread it. When the same mistake
  has come three days running, make it smaller or slower. *(V, INF)*
- **Keep about two things in progress**, plus a short list of old pieces that come back every week
  to every month *(EX)*, their trouble bars first *(INF)*.
- **One line before, one after, if it helps**: "bars 9 to 12, left hand clean", then where to start
  tomorrow. Drop it if it feels like homework. *(PR, small and mixed)*
- **Give it two to five months** to feel automatic. People differ hugely. *(MA, health habits)*

## 3. The evidence, by topic

### 3.1 How often and how long

- **Spreading practice over days is better supported than cramming, but thinly for music.**
  - 72 postal workers learned to type. One hour a day took 34.9 hours in all to learn the keyboard;
    two sessions of two hours a day took 49.7. Even one hour is more than this routine asks. The most
    efficient group liked its schedule least ([Baddeley & Longman 1978](https://gwern.net/doc/psychology/spaced-repetition/1978-baddeley.pdf), PR, text).
  - Over many studies the gain from spacing is real, but very small for complex tasks ([Donovan &
    Radosevich 1999](https://gwern.net/doc/psychology/spaced-repetition/1999-donovan.pdf), MA, text).
  - **The few keyboard tests are mixed.** 100 adults, mostly new to piano, showed no gain from
    spacing, but the gaps were 15 minutes at most ([Wiseheart et al. 2017](https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0182986), PR, summary). In a thesis,
    with the tempo fixed, gaps of 5 minutes and 6 hours made a short sequence more accurate and a
    day's gap didn't ([Simmons 2007](http://hdl.handle.net/2152/3497), EX, abstract). A few minutes on most days still makes sense for
    the habit and for the hands.
- **About 30 minutes, five days a week is the one dose tried with adult beginners.** 156 people,
  average age 69.5, were split between piano lessons and classes about music. The piano group was
  *asked* to do that much for a year. Ratings rose a little for articulation and dynamics, not for
  rhythm or pitch, and tended to fall for fluency. No link was found between reported homework time
  and progress ([Losch et al. 2024](https://doi.org/10.1186/s12877-024-05600-2), PR, text).
- **A smallest useful amount? Only hints.** Very short daily sessions did nothing in a study of
  *seeing* ([Åberg et al. 2008](https://doi.org/10.1167/8.6.1130), PR, abstract). 32 musicians who practised a short tune under a tight
  limit got worse overnight, but no group went without the limit ([Allen & Duke 2013](https://doi.org/10.1177/8755123313502350), PR, abstract).
- **Not found:** one sitting against two at hobby lengths; daily against weekend-only practice with
  the same weekly minutes; a point where more minutes stop helping. So 2 × 15 is as good a guess as
  1 × 30.

### 3.2 Breaks inside a sitting

- **Pauses of a few seconds make you play better at once, not learn more.** In two experiments, one
  in the lab and one online, the group with pauses was no better at the test, five minutes later at
  most ([Das et al. 2025](https://doi.org/10.1073/pnas.2509233122), PR, text, finger tapping).
- **One 5-minute break early on helped** with a five-key sequence, in 36 non-musicians ([Cash 2009](https://doi.org/10.1177/0022429409343470),
  PR, abstract). Similar results all come from one group of researchers.
- **Not found:** any test of break length with real pieces, or of 25/5 timer methods in music.

### 3.3 Order, warm-up and sleep

- **No study was found that tests the order of a sitting**, or whether a warm-up makes piano
  practice better. Both are habit and opinion.
- **Look-alikes get in each other's way.** 60 musicians learned a 13-note tune in the evening. A
  second, similar tune straight after held back the overnight gain ([Allen 2012/2013](https://doi.org/10.1177/0305735612463947), PR, abstract).
  Briefly replaying the first tune at the end brought the gain back ([Allen's thesis](https://repositories.lib.utexas.edu/bitstreams/02a2ce8c-7503-41bc-9aa3-f7376de560a2/download), EX, abstract).
- **Sleep is disputed.** Pooling lab studies, one group finds no convincing evidence that sleep adds
  to a new movement skill or protects it ([Rickard & Pan 2017](https://sc-pan.github.io/pdf/RP_PB_2017.pdf), PR, a reply to critics of their 2015
  analysis, text). So there is no reason to practise at bedtime.

### 3.4 Repeat one thing, or mix?

**The studies conflict.** Mixing means switching between items instead of finishing one first.

| Study | Who | Result |
|---|---|---|
| [Abushanab & Bishara 2013](https://doi.org/10.3758/s13421-013-0311-z) (PR, abstract) | 25 trained pianists | mixed was *faster* two days later; the players expected the opposite |
| [Mathias & Goldman 2024](https://doi.org/10.1177/00224294231222801) (PR, abstract) | 20 advanced violinists | **repeating one thing was best** after 24 hours |
| [Carter & Grahn 2016](https://www.frontiersin.org/journals/psychology/articles/10.3389/fpsyg.2016.01251/full) (PR, summary) | 10 advanced clarinettists | leaned to mixed, mostly not significant |
| [Stambaugh & Demorest 2010](https://doi.org/10.1177/8755123310361768) (PR, abstract) | 19 school wind players | no main difference |
| [Stambaugh 2011](https://doi.org/10.1177/0022429410385945) (PR, abstract) | 41 beginner clarinet pupils | mixed was faster; no difference reported in accuracy |
| [Veniel-Martí et al. 2026](https://doi.org/10.1177/87551233261474481) (PR, text) | 60 pupils on recorder | mixed was better at 4 weeks, but each tune also came in more lessons |

- Over all movement skills, mixing helps in the lab. In real-world settings the gain is not
  significant for new versions of a task ([Czyż et al. 2024b](https://doi.org/10.3389/fpsyg.2024.1377122), MA, text), and almost nil for keeping a
  skill ([Czyż et al. 2024a](https://doi.org/10.1038/s41598-024-65753-3), MA, abstract).
- **Our compromise:** get it right first, then come back to it later (INF).
- **Not found:** any such study with adult beginners on piano, or of how long a turn should be.

### 3.5 How many things, and when to bring them back

- **The nearest study is of a song.** 87 students reviewed it after 10 minutes, 2 days or a week.
  Three weeks later both spaced groups remembered the *words* better. For the *melody* only one of
  four comparisons favoured spacing. Two days and a week did equally well ([Katz et al. 2021](https://doi.org/10.1186/s41235-021-00345-7), PR,
  text).
- **Clean tries go with better results; many tries don't.** For 17 advanced pianists, the share of correct tries predicted
  the next day's playing; time and number of tries didn't. They chose for themselves when to stop, so
  better players may simply play cleaner ([Duke, Simmons & Cash 2009](https://doi.org/10.1177/0022429408328851), PR, abstract,
  correlational).
- **Teachers:** usually two active pieces ([Cleary](https://www.clearypianolessons.com/post/how-to-practice-the-piano-effectively), EX, summary). Known pieces come back from weekly
  to monthly, and there is no fixed formula ([Klickstein](https://www.musiciansway.com/blog/2010/11/maintaining-repertoire/), EX, summary).
- **Not found:** any study of how many pieces to keep going, or of reviewing pieces already learnt;
  any teacher's rule for dropping a piece for good.

### 3.6 What teachers put in a sitting

27 timed plans from 19 publishers were compared, mostly blogs and companies that sell lessons. None
was seen to back its split with a study. Agreement shows custom, not proof.

- **The common shape at 30 minutes:** about 5 of warm-up, 15 to 20 on one or two hard targets, 5 of
  reading or ear, 5 of something known or free. The plan with the strongest credentials gives 5,
  then 20 on *one* piece, then 5 on another ([Spanswick 2025](https://melaniespanswick.com/2025/01/01/a-new-practice-plan-for-the-new-year/), EX, summary).
- **Shares, in classical plans:** pieces about 40–67%, technique 15–25%, reading 10–20%, ear 0–10%.
  Jazz and chord plans give half or more to chords, scales, ear and improvising. Percentages are our
  arithmetic.
- **The one fault nearly all name** is playing from the start and through, so the easy bars get the
  practice. Among 3,325 UK learners aged 6 to 19, that habit faded as level rose, while starting
  with scales, one of four habits counted together, showed no steady rise with level ([Hallam et al.](https://discovery.ucl.ac.uk/10094194/3/Hallam_POM%20Practice%20time%20and%20strategies%20by%20instrument%20group_IP_MV%20ARC.pdf), PR, text; children, self-reported).
- **With a video course:** practise each lesson for the next two to three days ([a lesson company's
  advice](https://www.hoffmanacademy.com/blog/how-to-teach-yourself-piano), V, summary). No independent source was found.
- **Not found:** a timed adult plan from an exam board or teachers' association (one conference
  handout wouldn't open); one for blues; how adult amateurs really split their time.

### 3.7 Planning, noting and listening back

- **Lessons in planning helped in one trial** of 28 college wind players, over five days ([Miksza
  2015](https://doi.org/10.1177/0305735613500832), PR, abstract).
- **A checklist alone is mixed.** It helped partly in a 7-week flute class ([Bae et al. 2024](https://doi.org/10.1177/02557614241307346), PR, n =
  96, abstract), but not the grades of 41 students in beginner piano ([Cremaschi 2012](https://doi.org/10.1177/1321103x12464743), PR, abstract).
  In a study of 22 adult string beginners many objected to the worksheet ([Ritchie & Kearney 2018](https://eprints.chi.ac.uk/3927/1/2978-15275-1-PB%20%283%29.pdf),
  PR, text).
- **How it felt may be a poor guide.** Of 25 advanced piano students, the 17 who listened back to
  themselves felt they improved more than the 8 who read a book. Expert listeners heard no
  difference ([Nusseck et al. 2025](https://www.frontiersin.org/articles/10.3389/fpsyg.2025.1568021/full), PR, summary).
- **Not found:** a test of a *short* plan or note by itself, or with adult hobbyists alone.

### 3.8 Making it stick

No trial was found of any of this on adults practising an instrument. It is borrowed.

- **A goal with skips beat a strict goal and an easier one.** 273 people had a daily step target for
  four weeks. "Seven days" was met on 2.83 days a week, "five days" on 3.11, and "seven days with
  two skips" on 4.00, though the last two ask for the same ([Sharif & Shu 2019](https://anderson-review.ucla.edu/wp-content/uploads/2021/03/Sharif-Shu_EmergencyReserveFailure_OBHDP2019.pdf), PR, text).
- **Habits take longer than 21 days.** Four studies gave middle or average values of 59 to 154 days,
  with people ranging from 4 to 335 ([Singh et al. 2024](https://pmc.ncbi.nlm.nih.gov/articles/PMC11641623/), MA, summary and parts, health habits).
- **An "after X, I do Y" plan gives a small gain**: d = .15 to .35, depending on how publication
  bias is corrected for
  ([Sheeran et al. 2024](https://doi.org/10.1080/10463283.2024.2334563), MA, text).
- **A fixed time can backfire.** Among 2,508 employees, paying only for gym visits in a chosen
  two-hour window led to slightly fewer visits than paying for any time ([Beshears et al. 2021](https://pmc.ncbi.nlm.nih.gov/articles/PMC8734590), PR,
  summary). Hence the second chance above.
- **A pleasant ending is remembered better; that it brings people back is unproven.** 46 adults
  liked cycling more when it got easier toward the end ([Zenko et al. 2016](https://doi.org/10.1123/jsep.2015-0286), PR, abstract). A smaller
  study found nothing ([Alves et al. 2021](https://doi.org/10.1177/00315125211010047), PR, abstract). The average of a session counts about as
  much as its peak and end together ([Alaybek et al. 2022](https://doi.org/10.1016/j.obhdp.2022.104149), MA, abstract and extract).
- **Most keen hobbyists don't play daily.** In a lesson company's survey about a third did, and about
  half sat for 15 to 45 minutes ([survey of 1,159](https://www.pianote.com/blog/?p=14874), V, summary; self-selected, recalled).

### 3.9 Keeping the hands safe

- **No study was found of injury in hobby pianists playing 10 to 45 minutes a day.** The risk is
  probably low, but that is a reading, not a measurement. Amateurs in student orchestras, at about 5
  hours a week, did have complaints: 67.8% within a year, mostly mild, mostly on other instruments
  ([Kok et al. 2018](https://pmc.ncbi.nlm.nih.gov/articles/PMC5812604/), PR, n = 357, text).
- **Sudden jumps are the clearest signal.** 50 amateurs went into nine-hour rehearsal days, and
  complaints rose from 28% to 80% in a week. There was no comparison group, no pianists were listed,
  one of its tables doesn't fit those figures, and nine hours is far above this dose ([Kok et al.
  2016](https://pmc.ncbi.nlm.nih.gov/articles/PMC5033332/), PR, text).
- **Other reported risks for keyboard players**, each from single studies: over 20 hours a week,
  over 60 minutes without a break, and playing on through pain ([Amaral Corrêa et al. 2018](https://doi.org/10.1016/j.pmrj.2018.04.001), MA,
  abstract).
- **Expert advice** from the British performing-arts medicine body: start easy, not with the hardest
  passage, avoid sudden increases, and count typing as load on the same hands ([factsheet 2016](https://crosseyedpianist.com/wp-content/uploads/2016/08/thehealthypianist_bapamfactsheet.pdf), EX,
  text). Its newer guide has a 3–5 minute break every 20–25 minutes, and a ladder whose first steps
  come to about 10, 20, 35 and 50 minutes a day, each split into short blocks with 30 to 60
  minutes between ([return to play 2024](https://www.bapam.org.uk/return-to-play/), EX, summary). It is written
  for people coming *back* after a gap or injury. Using it for hobbyists is our stretch.
- **Warm-ups and breaks: two studies disagree.** Among 281 Canadian classical musicians, both went
  with fewer disorders ([Zaza & Farewell 1997](https://pubmed.ncbi.nlm.nih.gov/9219660/), PR, abstract). In the student-orchestra study above, warming
  up made no difference, nor did weekly hours.
- **Not proven:** that warm-ups, any break schedule, posture or stretching prevent injury.

## 4. Where the experts disagree

| Question | One side | The other | What we did |
|---|---|---|---|
| A short day | One narrow task ([Fitch](https://practisingthepiano.com/20-minute-practice-session/)) | A tiny full routine ([Arca](https://www.musespeak.com/blog/2005/10/too-busy-to-practice-try-the-10-minute-practice-session.html)) | One task under 10 minutes; at 10, three parts around one hard spot |
| Breadth | A little of everything daily ([Klickstein](https://www.musiciansway.com/?p=1978)'s preference) | One piece a sitting, rotated ([Spanswick 2025](https://melaniespanswick.com/2025/01/01/a-new-practice-plan-for-the-new-year/)) | Rotate; add breadth with time |
| Reading | Early, while fresh ([Spanswick 2017](https://melaniespanswick.com/2017/08/26/5-tips-for-the-perfect-practice-schedule/)) | Late, as lighter work ([Corinne](https://corinneplayspiano.com/the-complete-guide-to-piano-practice-for-adult-learners/)) | Either |
| Warm-up | Slow scales (most) | An easy piece, not scales ([Rizzo](https://www.nodeadguys.com/a-piano-blog/how-to-organize-your-practice-time)) | Anything easy |
| Old pieces | A third of the sitting ([Drotos](https://keyboardimprov.com/piano-practice-routines-different-strokes-for-different-folks/)) | A few minutes at the end, or no mention (most) | Easy start, ending, and Sunday |
| Hands separately | By default (Spanswick, Corinne) | By default it can slow learning ([DiPaolo](https://tonebase.co/piano-blog-posts/piano-practice)) | Left open |
| Building up | At most 10–20% more a week ([Klickstein](https://www.musiciansway.com/blog/2014/02/scheduling-practice-sessions/)) | Steps of 3–7 days (British guide above) | Steps, with 3–7 days as the *least* |
| Breaks | 10 minutes after 20 (2016 factsheet) | 3–5 after 20–25 (2024 guide) | The newer one |
| Goals | Daily beats weekly: less putting off ([Koch & Nafziger](https://econpapers.repec.org/RePEc:iza:izadps:dp10955), working paper, abstract) | A weekly goal and a two-weekly one did equally well ([Rai et al. 2023](https://faculty.wharton.upenn.edu/wp-content/uploads/2018/07/2022_subgoals-granularity-and-flexibility_JAP.pdf), PR, text) | Daily, with skips |

All teachers here are EX, read as summaries. The two build-up rules are far apart: from 10 to about
45 minutes takes 9 to 21 days by the ladder, but 8 to 16 weeks at 10–20% a week (our arithmetic).
Neither has been tested on musicians at this level.

## 5. What it means for the app

These are inputs to a design, not decisions.

### What is there today

- **Daily** is a chord leg, then a scale leg, over items already passed; 10 minutes by default,
  split in half. The first leg's Report has the button that starts the second (PIANO.md §5.3). In
  routine terms it is the easy start and the review.
- **Course** plans New, Review and Play, as long as the daily goal, and moves on by itself. New gets
  half and stops at a bar line (§6.11). It is already a full small routine for one subject.
- **Pieces** suggests a loop of the worst bars after a pass, and any key starts it (§6.9). That is
  "start at the hard spot". Nothing brings an old piece back.
- **Reading** runs by pages and **Theory** by questions, not minutes (§6.8, §6.12).
- **Each is a tab of its own on Home** (DESIGN.md §2). Only Daily joins two kinds, and Daily and
  Course can each fill the default goal alone. The streak is days in a row that met the goal, with
  no slack (DESIGN.md §3).

### Patterns that look supported

None has been tested in a piano app. No piano app was found that joins its own modes into one
sitting; Yousician has a Daily Session, but nothing found says what is in it (V, extract).

1. **A ready plan with one Start**, two to four items, minutes shown. Choosing is hardest for people
   who are unsure and want little effort ([Chernev et al. 2015](https://www.kellogg.northwestern.edu/academics-research/research/detail/2015/when-product-assortment-leads-to-choice-overload-a-conceptual/), MA, abstract; shopping, not
   learning).
2. **Fit the plan to the time by dropping items, not shrinking them all** (INF). One open-source
   planner does the opposite: four blocks with fixed shares of any length, at least 5 minutes each
   ([rules](https://dsebastien.github.io/obsidian-music-practice/rules.html), V, summary). Neither has outcome data.
3. **Swap, skip or "something easier" on every item.** Small choices helped motivation at least as
   much as big ones, though the sizes are probably overstated ([Patall et al. 2008](https://selfdeterminationtheory.org/wp-content/uploads/2019/10/2008_PatallCooperRobinson_PsychBulletin.pdf), MA, parts of the
   text).
4. **Between items, say what is next and wait for a key** (INF, from a few user posts). Daily waits
   for its button; Course counts itself in after a few seconds, or at once on a key.
5. **Nothing owed after a missed day**, and some slack in the goal (3.8).
6. **Every mode still opens alone**, and what is played there counts (U, a few forum threads,
   extract).

### Patterns to avoid

- **One locked path.** Duolingo's single path drew loud protest, one user missing the easier lesson
  for tired days. The company said use didn't drop ([NBC News](https://www.nbcnews.com/tech/tech-news/duolingos-update-redesign-luis-von-ahn-interview-rcna44655), IR, summary).
- **A due list with no cap.** One pianist using flashcard software for music reported a backlog
  every day for six months ([account](https://medium.com/@tomargames/anki-for-music-after-2-years-99a3a6c36aa4), U, extract).
- **A clock that starts when a screen opens**, a complaint about one practice app ([review](https://justuseapp.com/en/app/1351617981/modacity-pro-music-practice/reviews), U,
  extract). The app's active minutes already avoid it.
- **Rewards for finishing the plan**, which cancelled the gain from choice (Patall, MA), and set-up
  or forms to fill in before or between items (INF).

An app's plan shouldn't be expected to teach *more* than the player's own. Studies of who controls
the lesson find no real difference in learning ([Education Week](https://edweek.org/leadership/review-casts-doubt-on-importance-of-learner-control-in-computerized-instruction/2014/05), IR of an MA, summary). The case for
a plan is less deciding, and old things coming back.

### Questions a design must settle

1. **Is a feature needed?** Following the routine by hand for some weeks would show what is
   annoying.
2. **One budget or several?** Daily has its own length and Course takes the whole goal. A joined
   plan needs one amount of time that they share. Does it replace the Daily card, or contain it?
3. **Is the goal the floor or the target?** It is one number, and raising it makes Course longer.
4. **Who picks the piece and the bars**, while Pieces has no schedule?
5. **How does an item end** when it runs by pages or bars, or is free playing? Free playing counts
   toward the goal but has no mode, so nothing says when it is over.
6. **Wait for a key, or go on by itself?** No evidence either way, and the app does both today.
7. **Does the streak get slack?** The tested amount was two in seven. The streak is shared with
   Melodies and Theory.
8. **Should the app mention pauses and pain**, and how, without sounding like a doctor?
9. **Phone and piano are two browsers.** A plan can't see what was done on the other one.

## 6. Corrections made to the earlier roadmap

The roadmap has these worked in since 2026-12-29. They are kept here with their sources.

| Where | It said | Correction | Source | Sure? |
|---|---|---|---|---|
| 1.7 | Adults mainly quit because life crowds practice out, *not* because the material bores them; "survey of 747", linked to ShareOK | The link is wrong: that page is a [1997 study of one adult piano club](https://shareok.org/handle/11244/5440). The survey is Cooper's. 564 people answered; 58% had lessons only as children, 3% only as adults | [Cooper 2001](https://doi.org/10.2307/3345867), abstract | Link and figures yes; that this is the survey meant rests on an extract |
| 1.7, same line | Boredom wasn't the reason | Other activities came first, but boring lessons, dislike of practising and lack of skill were often named too. 747 is how many were *sent* the survey | [Cooper's dissertation record](https://www.proquest.com/docview/304275764/abstract/C0ADB5D630894C75PQ/1) | **Uncertain**: extract only |
| 1.2 | Interleaving helps modestly, SMD ≈ .55 | That is mostly the lab. In real-world tasks it is 0.37 and not significant, 0.11 without two outlying studies. Add the violin study that found the opposite, and one that found nothing | [Czyż 2024b](https://doi.org/10.3389/fpsyg.2024.1377122), text; [Mathias & Goldman](https://doi.org/10.1177/00224294231222801) and [Stambaugh & Demorest](https://doi.org/10.1177/8755123310361768), abstracts | Yes |
| 1.2 | Beginners benefit too | 41 school pupils on 7-note exercises were *faster*. No difference was reported in accuracy or evenness | [Stambaugh 2011](https://doi.org/10.1177/0022429410385945), abstract | Mostly |
| 1.2 | Pianists did better with random order | They were *faster*; 25 people | [Abushanab & Bishara](https://doi.org/10.3758/s13421-013-0311-z), abstract | Mostly |
| 1.2, for the app; Summary | The app should do the mixing | The app *may offer* mixing once an item is right. That players misjudge what works still stands | the rows above | Our inference |
| 1.2; feature 1 | A song was sung better three weeks later when spaced | The clear gain was in the *words*. For the melody the evidence was mixed. This is the roadmap's nearest support for reviewing pieces, so that support is weaker | [Katz et al. 2021](https://doi.org/10.1186/s41235-021-00345-7), text | Yes |
| 1.2; feature 1 | On keyboard, sleep seems to matter | Right for accuracy in that study, but speed rose with every gap, and a day's gap mixes sleep with time. In the same author's thesis a version with fixed tempo gained no accuracy after 24 hours. Pooled lab studies find no true gain from sleep | [Simmons 2007](http://hdl.handle.net/2152/3497), abstract; [Rickard & Pan 2017](https://sc-pan.github.io/pdf/RP_PB_2017.pdf), text | Mostly |
| 1.2; feature 4 | A missed day doesn't derail a habit; about 66 days; n = 82 | Right in direction. It is about *one* missed chance, for simple habits. The curve fitted well for only 39 people; the range was 18–254 days | [Lally et al.](https://doi.org/10.1002/ejsp.674), abstract | Yes |
| Summary; 1.7; feature 4 | A broken streak makes people drop off | Broken streaks did worse than *intact* ones. Against showing no streak they were lower in two studies (48% against 55%, 68% against 78%), but not significantly | [Silverman & Barasch](https://doi.org/10.1093/jcr/ucac029), [author copy](https://udspace.udel.edu/bitstreams/7e3e3b64-8bf2-4527-ac93-94a160358165/download), text | Yes |
| Feature 4 | Forgive one missed day in seven | The direction is right. The amount tested was two in seven, with step counts | [Sharif & Shu](https://anderson-review.ucla.edu/wp-content/uploads/2021/03/Sharif-Shu_EmergencyReserveFailure_OBHDP2019.pdf), text | Yes; the number is a design call |
| 1.3 | Duke, Simmons & Cash, linked to a blog briefing | Link the paper | [the paper](https://doi.org/10.1177/0022429408328851), abstract | Yes |

- **Checked and right:** the spacing figures (.46, .07–.11, .16), and that time and number of tries
  didn't predict the result in Duke's study.
- **The advice from the quitting line still stands** (a small goal, and ten minutes complete on its
  own), but on the evidence in 3.8 instead.
- **Not re-checked:** the roadmap's claims on feedback, total hours, sight-reading, rewards and
  gamification.

## 7. Limits

- **No study covers the whole routine, or this kind of player.** Nearly all music studies are of
  students, children or trained players, mostly 10 to 100 people. The one large trial with
  adult beginners had an average age of 69.5, and only half of its 156 people played.
- **Many music papers were read only as abstracts**, so sizes of effects are often missing: breaks
  (Cash), look-alike tunes (Allen), clean tries (Duke), planning (Miksza) and most mixing studies.
- **Reading more goes with reading better**, which is why it has a slot. That is a link, not a proven
  cause ([roadmap](piano-learning-roadmap.md) 1.5, not re-checked here).
- **Read through a condensing tool:** every teacher's page, the 2024 return-to-play guide, the gym
  study and most of the habit review.
- **Known only second-hand:** forum posts and some app reviews (search extracts; Reddit was closed),
  the learner-control finding (press) and the reasons in Cooper's survey (extract).
- **Injury evidence is mostly surveys at one moment.** They show what goes together, not what causes
  what. The motivation evidence is from steps, gyms and lab tasks. The skip study ran four weeks,
  and its authors say the effect may fade.
- **Most teachers' pages sell something**, and few show credentials.
- **The working notes**, with every source and how it was read, are kept outside the repo.
