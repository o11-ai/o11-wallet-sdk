---
summary: Converting log footage to a natural Rec.709 picture, with every take matched.
used_by: [irl, reel]
changed: 0.13.3
---
Footage shot in a camera's log profile (Sony S-Log3, Panasonic V-Log) looks grey and flat until it is converted; a phone's normal video is already Rec.709. Grade before the timeline step, so every later step sees the final picture. `node scripts/prepare.mjs` applies `edit/grade.json` to every take, and the render refuses frames made with an older grade.

1. **Convert properly.** Set `"from"` to the camera's profile. The conversion goes through scene linear and the camera's gamut to Rec.709 with soft highlights, as a colour-managed grading tool does: never a generic "log to 709" filter or a curves guess.
2. **Balance every take from what is really white or grey in it**: a shirt collar, a wall, paper. `node scripts/grade.mjs balance <clip> --at <s> --box x,y,w,h` gives the gains that make it neutral. To make takes filmed in different light match, balance each against the same thing in a reference take (`--match <clip> --match-at <s> --match-box ...`). Clothes and skin must look the same in every take.
3. **Expose for the face**: `node scripts/grade.mjs exposure <clip> --at <s> --box <face>` gives the stops that put it at the target level; faces should match across takes.
4. **Backlit takes look milky**: light around the speaker greys the blacks. `node scripts/grade.mjs flare <clip> --at <s>` measures the veil after exposure and suggests a `flare` value that removes it.
5. **A look is optional and kept light.** A film print look (`look.lut`, a print emulation .cube that takes Cineon log in, such as DaVinci Resolve's "Rec709 Kodak 2383 D65") goes over a plain Rec.709 base at `look.strength` (0.4 reads as natural; 1 is the full print and looks heavy on most footage), with `look.saturation` eased (0.8 to 0.9). Never ship a look file: the user points to one they have. Which look and how strong is the team's choice (`launch-videos/grade.md`).
6. **Show the grade.** `node scripts/grade.mjs compare <clip>@<s> <clip>@<s> <clip>@<s>` writes one row per sample: the raw log, the Rec.709 conversion and the final grade. Use three different setups, label the stages and clips when you show it, and show it with the first cut and with the delivery.

Check every graded take at full size on a face and on the brightest sky: skin natural, whites white, no clipped highlights, no colour shift between takes.
