# The main SCOS video

The two-minute film at the top of `/demo`, made with [Remotion](https://remotion.dev). It has its own `package.json`, so the website doesn't carry any of it.

- `src/script.json` holds every word, how long it stays, and what is on screen. The captions, the chapters and "Read it instead" on the page come from the same file.
- `npm run capture` takes the stills, with SCOS running on the example data at localhost:3177.
- `npm run sounds` makes the four sounds.
- `npm run render` makes the film and puts it on the site. `node scripts/publish.mjs --words` updates only the words.
- To add a nasheed later, put it at `public/nasheed.mp3` and pass `nasheed: true` in `src/index.ts`. Use only a recording you have written permission for.

Check every line against the working screen before changing it. The film must not claim anything SCOS doesn't do, or that a committee uses it.

Remotion is free for individuals and small teams. A larger organisation needs a licence.
