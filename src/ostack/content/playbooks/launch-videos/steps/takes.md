---
summary: Choose the clean, sharp take of every line before anything is cut.
used_by: [irl, reel]
changed: 0.13.3
---
People say a line more than once, and the camera loses focus more often than anyone notices on set. Before the script step, choose one take for every line, and say which and why.

- **Restarts.** Speakers often start a line, stop and start it again in the same take ("Today, we're announcing the launch of the entire… today, we're announcing the launch of the Acme marketplace"). The transcript must be word for word (the transcribe step) or the restart is tidied away. `node scripts/takes.mjs restarts <shot>` prints the words with their times and every run of words said twice close together: cut in after a restart, at the second run's first word, and check the onset with `node scripts/pauses.mjs`. Read the whole transcript of every kept range yourself too: a stumble on one word does not show as a repeat. Parallel phrasing said on purpose ("They don't need an account. They don't need a key.") stays.
- **Focus.** `node scripts/takes.mjs focus <clip> --from <s> --to <s>` scores the speaker's sharpness every half second, against the background. Run it over every candidate take and the whole kept range: cameras refocus mid-take. A take whose background is sharper than the speaker was focused behind them; never use it, however good the words. Look at a full-size face crop of each candidate before choosing.
- **The best clean take wins.** When a line was said several times, keep the one that is sharp and said cleanly all the way through, even when it is not the last. When every take of a line has a flaw, say which and ask whether to use the least bad one or reshoot that line.
- **Open on the point.** A launch film opens on the speaker saying the news, not on B-roll, a walk-in or scenery, unless the user asks for that.

Record each choice in the video's brief (`o11 ostack launch-videos update <id> --notes "<line>: <clip> <from>-<to>, <why>"`), so the next version starts from the same takes.
