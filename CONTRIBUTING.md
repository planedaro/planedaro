# Contributing

## Branches

- `main`: released code only.
- `dev`: integration branch.
- Work happens on short-lived branches from `dev`, named `feat/…`, `fix/…`, `docs/…`, `chore/…`, `refactor/…`, `test/…` in kebab-case.
- Open a pull request into `dev` and squash-merge it. To release, open a pull request from `dev` into `main` and use a merge commit.

## Commits

Use [Conventional Commits](https://www.conventionalcommits.org): `feat(kit): add lathe shape`, `fix(lab): correct shadow bias`.

## Before you push

```bash
pnpm check
pnpm e2e
```

If you change `@planedaro/kit` in a way users will notice, run `pnpm changeset` and describe the change in one sentence.

## Rules for the library

- Code, comments (JSDoc), docs and messages are in English. User-facing texts live in `locales/`.
- Use the seeded RNG for all randomness. `Math.random` is a lint error, because the same recipe must always give the same planet.
- Never inject HTML: use `textContent`. No `eval`, no network requests from the library.
- Recipes are untrusted input. The validator clamps values and never throws.
- `core/`, `mixer/` and `card/` do not import three.js. `packages/kit` never imports from `apps/`. Run `pnpm check:boundaries` to verify.
- Write custom materials in TSL, because `ShaderMaterial` and `onBeforeCompile` do not work with `WebGPURenderer`. Anything that must survive GLB export goes into painted textures.
- When you fix a bug, add a test that would have caught it.
- When a change affects how things look, update the visual tests on purpose and say so in the pull request.

## Documentation

- Every public name of `@planedaro/kit` has a JSDoc comment. `pnpm check:docs` fails otherwise, and so does the docs build.
- The API reference is generated from the kit's declaration files (`scripts/api-docs.mjs`); never edit `apps/docs/src/content/docs/reference/`.
- Guides live in `apps/docs/src/content/docs/` (English) with a Turkish translation under `tr/`. Change both in the same pull request.
- Code examples in the guides must compile against the current API.

## Documentation site

The site in `apps/docs` is published at <https://planedaro.github.io/planedaro/> by
`.github/workflows/docs.yml`, after every push to `main` (so it always shows the released code).
It can also be started by hand from the Actions tab. To try the published shape locally:

```bash
DOCS_BASE=/planedaro/ pnpm --filter "@planedaro/docs..." build
DOCS_BASE=/planedaro/ pnpm --filter @planedaro/docs preview   # http://localhost:4321/planedaro/
```

A custom domain later only changes the two values in the workflow: `DOCS_SITE` (the domain)
and `DOCS_BASE` (`/`).
