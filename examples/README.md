# Examples

`sample-log.jsonl` is a tiny hand-written log. Run:

```bash
npm run build
node dist/cli.js analyze examples/sample-log.jsonl --min-prefix 8 --block-size 4
```

For a realistic volume, `npm run demo` and `npm run benchmark` generate a
seeded synthetic log with three route shapes (stable prefix, buried shared
block, below-minimum prompts).
