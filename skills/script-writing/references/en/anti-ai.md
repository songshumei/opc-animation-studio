# No AI flavour (English)

AI-sounding narration has three tells: abstract words where a fact should be, stock phrases, and an even, droning rhythm. The checker (`studio/tools/script_check.py`, word lists in `checklist.toml`) finds the phrases; the rest you read for.

## 1. Make it concrete

| Abstract | Concrete |
|---|---|
| Wei rose to great power | Wei took five cities from Qin in a single campaign |
| He was a ruthless general | He sucked the pus from a soldier's wound, and the soldier's mother wept |
| The reform had a profound impact | In Qin, rank now came from battle record, not birth |
| A pivotal moment in history | In 403 BCE the Zhou king made the three families lords |

Rule: every claim names a person, an action, a number or a place.

## 2. Banned words

- **Cliches**: *testament to, tapestry, delve, in the annals of history, stood the test of time, shaped the course of history, little did they know, rich history…*
- **Hedges**: *reportedly, allegedly, legend has it, some say, perhaps, may have…* Verify the core fact and state it; tell dramatized parts straight. When sources disagree and it matters, name them: "Sima Qian says… the Bamboo Annals say…".
- **Sermons**: *this teaches us, history reminds us, a lesson for us all*. End by answering the opening question.
- **Engagement bait**: *like and subscribe, comment below, next episode*. Each episode stands alone.
- **Generic openers**: *have you ever wondered, did you know, today we're going to*. The first line is a fact.

The full lists are in `checklist.toml`; add to them as you meet new ones.

## 3. Sentence patterns

- One sentence, one piece of information; ≤16 words, so a subtitle stays on one row.
- Active voice, short words, contractions (*didn't, it's*).
- No three sentences in a row starting the same way (the checker flags this).
- No chains of questions: ask one, answer it in the next line.
- *Not X, but Y* at most twice an episode.
- Vary length: a long setup line, then a short punch.

## 4. Read it yourself

The checker cannot hear. Read the draft aloud and ask:

- [ ] Would a person say this sentence out loud?
- [ ] Does each line add a fact, a reason or a consequence?
- [ ] Does each fact say what it means for someone who knows no Chinese history?
- [ ] Are there names the viewer must remember that could be a role instead (*the old minister*)?
