# Frequently asked questions

## Why is my cache hit rate low?

Prefix caching only reuses the longest identical prefix. Timestamps, request IDs, randomized examples, or per-user data placed near the start of the prompt invalidate everything after them. Keep stable instructions and shared context first, and put variable content as late as possible.

## Does a higher hit rate always mean lower cost?

Not by itself. Compare cost per successful request, including output tokens and retries. A prompt restructured for caching that makes the model produce longer or worse answers can raise total cost while improving the hit-rate metric.

## How should I compare two prompt layouts?

Hold the model, task set, and decoding settings constant; report cached versus uncached input tokens, output tokens, latency, and task quality together. Changing the layout and the model at the same time makes the savings impossible to attribute.

## What breaks a cached prefix silently?

Whitespace or ordering changes in serialized tool definitions, reordered few-shot examples, and regenerated system prompts. Treat the stable prefix as versioned code: review changes to it like changes to pricing, because that is what they are.
