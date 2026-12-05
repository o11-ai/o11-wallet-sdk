---
summary: Frameless glass components that show what is being said.
used_by: [irl, reel, product-demo]
changed: 0.13.3
---
Glass components (`edit/scenes.js`) show the idea while it is said: a price, a result, a state, a number, a real logo. One idea per scene, timed to the words, on the shot's open side. In a product demo the product itself is the picture; add glass only for what the screen does not show.

- Build them from `page/primitives.js`: rows, pills, stats, real logo tiles, checks, switches, and cropped real screenshots. Logos are real files in `media/brand/` (the wallet's brand.dev tools can fetch a company's logo: `o11 discover "brand logo"`).
- Minimal text. No sentences inside components, no mock windows or title bars, no dark panels, no drop shadows, no rainbow gradients.
- Stagger pieces of one scene by 0.06 to 0.25s. One scene at a time: a scene leaves on the word that changes the idea, and the next enters once it has lifted out (0.7s); two scenes crossing look like a pile of broken pieces. The overlap audit checks it.
- A list that fills in shows loading placeholders first, never an empty card, and each placeholder fully clears before its content appears: crossfading the two shows both at once.
- No status decorations that mean nothing: no "Live" tags, no green or pulsing dots, no window title bars or traffic-light buttons.
- Real logos wherever a company or product is meant (the agent, the seller, the tool): they read faster than a name.
- Numbers are real and add up across the video. Demo names are demo names; say so when you hand over.
- Pieces that keep animating (a counter, a switch) set `still` (when they stop, in shot seconds); one that loops on purpose sets `loop: true`.

**reel:** cards are centred above the head in the open space, big enough for a phone (`layout: "reel"` sizes them up): `y` 412 under a two-line headline, 335 under a one-line one. A card enters at least 0.3s after its headline and leaves when that headline starts to leave, so the next headline never rises through it. Nothing rests above 200px (the Reels top bar), in the bottom 350px (caption and buttons) or on the right rail. No corner mark: the mark goes in the call to action, a capsule that widens into the link (`capsule` with `widen`), with an optional `claim` under it. Time chips, counters and slots to the spoken word from `edit/speech.js`.

Never cover a speaker's face or the part of the screen being talked about. Beside a filmed speaker, glass never touches any part of them, not a shoulder, an arm or a raised hand: headlines low on the frame may cross the body, cards may not. Plan widths from where the speaker moves across the whole scene, not one still. The overlap audit checks margins, gaps and headlines, and for a reel every frame against the speaker's measured head line; `node scripts/audit/body.mjs` checks every other frame of a side layout against the speaker's whole body.
