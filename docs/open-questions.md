# Open questions for the project owner

Big questions that came up while building, newest first. Each one says what was done in the meantime, so nothing is blocked. Delete an entry once it is decided, and record the decision in `AGENTS.md` or `docs/experience.md`.

## From the one-person story (2026-11-13)

1. **Is one person right?** The story now follows one person, chosen by how much happens between you, with family and any other partner underneath. In 8 of 20 lives that person is the partner and in 12 a friend. *In the meantime:* nothing forces a mix; say if you want a friend preferred.

2. **Invented detail.** The small moments (the fort, the hoodie, who did the dishes) are written in the telling, not simulated. The event under each is real. Is that honest enough, or should the page mark what is invented?

3. **Engine work this points to.** Done: close people now come after a death or a breakup, and it deepens the friendship. Next, in the order I would do it: more kinds of hard stretch (a lost job, an illness, a bad year); fallings-out with a reason between people who matter; a place and a habit for a pair; childhood, so the early moments are real. Agree with the order?

5. **Being there raises the inner circle** (2.0 to 2.6 on average, and twice as many people ever reach it). I think that is right, since the inner circle was under target, but it is a visible change to every life. Keep the strength, or halve it?

4. **The library is small.** About 100 lines, so two lives can share a moment. More lines are cheap to add; they could also be written by hand for the handful of lives the site ships.

## From the story editor (2026-11-12)

1. **(Superseded on 2026-11-13: the story is now about one person.)** It followed the longest partner and two friends, picked so one friendship lasts and one does not. Family are the anchor (the table) and are not leads. You said it need not be the three most important people; say if a parent or sibling should be able to be a lead.

2. **The table as the anchor.** The story opens and closes on the family table and returns to it in the Decembers when it changed. It works when a family is nearby and thin when everyone has scattered ("You spend it without them"). Keep it as the spine, or let the anchor vary by life (a standing night out, a city)?

3. **Which missing specifics first?** Reading the captions gave a list (in `docs/history.md`): reasons for moves, a place for couples, children and weddings, younger parents, real holidays. My order would be reasons for moves, then a place for couples, then children.

4. **Naming a real friend.** The title screen could rename one friend until 2026-12-12, when the field was removed. That friend may fade, fall out with you or die. *In the meantime:* nothing is softened.

5. **Foreshadowing gives things away.** "You don't know it yet, but in 16 years you two will be together." It adds pull and removes surprise. Keep?

6. **Auto-advance.** Captions move on by themselves after a reading pause; space or click goes sooner. Or should it wait for you every time?

## From the page work (2026-11-12)

1. **Renaming people.** One friend in the opening story could be renamed on the title screen until 2026-12-12; the field was never built out and was removed (the console's `--name` still works). Doing it everywhere, and for family, still means storing lines with name slots. Wait for the setup screen?

2. **Opening credits.** The title screen now shows only the two or three leads of the story, not the whole cast. It still tells you who to watch for. Keep, or show nobody?

## From starting at 18 (2026-11-12)

1. **How long should a story be?** It still runs 40 years, which is now ages 18 to 58. That drops the years in which parents and older friends die and retirement begins. Running to 65 or 70 means 47 to 52 years, about a quarter more simulation time per life. *In the meantime:* 40 years.

2. **What 18 to 22 looks like.** There is no college; an 18-year-old gets a job like everyone else. College as a path (dense new friendships, then everyone scatters) would make those years much richer. It is on the engine list under background and archetypes.

## From the endings work (2026-11-12)

1. **Circles are now clearly too small.** Once friendships can actually end, the average person has about 26 friends and 58 acquaintances (targets 50 and 150; before endings it was 34 and 71). The fix is probably on the making side: people meet and keep too few casual friends. *In the meantime:* left alone, as the brief says not to tune until the structure settles. Is roughly-human circle size important enough to do a calibration pass soon?

2. **The world empties out.** Deaths follow real mortality, and nobody is born or arrives, so 59% of the 2,000 people die over 40 years. The protagonist's world ages with them, which is true to life, but there are no young colleagues or new neighbours late in life. *In the meantime:* nothing added. Options: young adults arrive each year; or children (which also adds a whole kind of relationship).

3. **The protagonist cannot die.** Everyone else can. A story that always runs 40 years is simpler to show, but it is the one rule that does not apply to everyone. *In the meantime:* exempt.

4. **How death is shown.** The wording is plain ("Your mom, Mei, died, aged 70."), a person's lane ends with a small open circle, and they leave the map and the walk. There is no scene for it. Is that the right tone, or should a death (at least of family or a partner) get a quiet moment of its own in the Walk?

5. **Family never fall out.** Only friends do. Estrangement from a parent or sibling is a real ending, and easy to add with the same rule. Wanted?

6. **What a falling-out is about.** It is a dice roll weighted by fit and by how long two people have known each other; the story says "you fell out" with no reason. Reasons would make it more human (money, a partner, a slight, politics) but need either invented flavour text or more modelled state. Flavour text is cheap; is invented detail acceptable, given "never rig, only curate"?

## From the people and what-if work (2026-11-12)

7. **One alternative life or many, for "what if".** One rerun is a vivid story but chaotic: a meeting delayed by a week can change who is close decades later, so it cannot honestly say "because of Axel". Many reruns give odds ("in 31 of 100 lives you still end up with Dmitri") but cost a lot of simulation.

8. **Lives start settled.** Addressed by starting at 18; kept here in case the older start is wanted back for some lives.
