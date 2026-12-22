# Wave Cut Pro

A desktop video editor: Electron and plain JavaScript, with a Rust engine.

Read [docs/code-guide.md](docs/code-guide.md) before changing code. It has the map of the folders and the rules. In short:

- One job per file, at most 300 lines a file and 60 a function. Split; never raise a lint limit or exempt a file.
- Keep what the app works out in files without page elements, with a test. Drawing and mouse handling go elsewhere.
- Tidying never changes behaviour. New behaviour gets its own commit and a step in `test/app/steps/`.
- New window scripts go in `src/index.html`, in load order.

Before every push, all of these must pass:

```
npm run format
npm run check
npm run lint
npm run lint:engine
npm test
npm run test:engine
xvfb-run -a -s "-screen 0 1600x1000x24" npm run test:app
```
