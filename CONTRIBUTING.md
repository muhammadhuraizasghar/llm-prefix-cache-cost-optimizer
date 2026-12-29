# Contributing

Thanks for helping improve prefix-cache cost analysis for LLM prompt logs.

## Setup and checks

```bash
npm install
npm run check
npm run benchmark
```

`npm run check` runs the TypeScript compiler, the Vitest suite, and the demo.
Include the demo hit rate and projected saving before and after your change
whenever simulation or recommendation logic changes.

## Changing the cache model

Provider caching rules differ and change over time, so model changes need
evidence, not intuition:

1. Name the provider behaviour being modelled (minimum credited prefix,
   block alignment, TTL, or eviction) and link its public documentation in
   the pull request.
2. Add a focused test in `tests/` that fails under the old model and passes
   under the new one, including the miss classification where relevant.
3. Keep pricing and provider knobs configurable. Do not hard-code one
   provider's current prices into the simulation defaults without updating
   the README example at the same time.

## Prompt-log fixtures

Never commit real prompt logs. Fixtures must be synthetic, with invented
system prompts and user text, because production logs can contain personal
data and proprietary instructions. Keep token counts small enough that a
reviewer can verify the expected hit rate by hand.
