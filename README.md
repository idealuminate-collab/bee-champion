# BeeChamp 2027 — Kid's Spelling Bee Quiz Studio

A playful, kid-friendly Spelling Bee web app built for **2026–2027 Spelling Bee practice** across Scripps-style tiers (**One Bee**, **Two Bee**, **Three Bee**, and **Championship Vault**).

## Features

- **325 Built-in 2027 Prep Words** across 4 tiers (`one-bee`, `two-bee`, `three-bee`, `championship`), including 33 verified sample words from the 2026–2027 Scripps study list plus curated phonics, Greek/Latin roots, and international loanword classics.
- **Official Bee Stage Controls**: Pronouncer audio via Web Speech API (with voice selector & slow mode), plus **Definition**, **Example Sentence** (with the target word masked), **Language of Origin & Part of Speech**, and **Spelling Tip** buttons.
- **3 Practice Modes**:
  - **Bee Stage**: Classic 10 / 15 / 25 / All-word rounds.
  - **60s Lightning**: Fast-paced 1-minute sprint.
  - **Tricky Words Jar**: Automatically saves missed words for focused review.
- **Letter-by-Letter Diff Feedback**: Shows exact letter comparisons when a word is missed so kids learn from every attempt.
- **Import Your School's 2027 List**: Paste or upload `.txt`/`.csv` files (such as words from your school's 450-word *2026–2027 School Spelling Bee Study List* or *Words of the Champions*) to practice them immediately inside the app.
- **Study Deck & Gamification**: Searchable flashcards, "Mastered" tracking, XP, Ranks, Streaks, Trophy Badges, and synthesized Web Audio sound effects.

## Running Locally

```powershell
python start_app.py
```

Then open `http://127.0.0.1:8000/` in your browser.
