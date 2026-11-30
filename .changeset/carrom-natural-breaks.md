---
"@seazn-club/seazn-engine": minor
---

carrom declares natural breaks: board_end (minor) when a board is banked and its game stays open, game_end (major) when a game closes and the match stays open; nothing opens on the event that ends the match. No fold, state, outcome or summary change (no FOLD_EPOCH raise).
