# Mozaik API audit — 30 October 2026

Before implementation, these public APIs were inspected in the installed
`@mozaik-ai/core@4.1.0` file `node_modules/@mozaik-ai/core/dist/index.d.ts`.
The package-lock integrity matches the pre-event reference. No private deep
imports or invented runtime methods are used.

| Used API | Installed declaration lines |
| --- | --- |
| `ModelMessageItem.rehydrate`, `ModelContext.create/addContextItem/getItems`, `DeveloperMessageItem.create` | 32–108 |
| `SituationSpecification`, `SituationContext`, participant IDs, `SemanticEvent.create` | 136–180 |
| `InputTokenDetails`, `OutputTokenDetails`, `TokenUsage`, `InferenceInput`, `InferenceOutput`, `InferenceRunner` | 264–299 |
| Endpoint `endpointMapper.toRequest/toResponse`, model specifications, structured output | 301–345 |
| Agent instruction access, `createAgent`, `createHuman` | 429–467 |
| `RuntimeState`, runtime state access, `getInferenceRunner`, `defineRuntime` and its returned functions | 469–513 |
| `GeminiGenerateContent` public mapper injection | 601–620 |

The main factory uses a custom inference runner in mock mode, following the
[official example](https://github.com/jigjoy-ai/mozaik-examples/blob/8e063bdf198de830567721a12bb1581c95a5ae78/custom-inference-runner/src/runner.ts)
and the supplied [prep reference](prep/mozaik_reference.md). The mock produces
real `ModelMessageItem` instances and a terminal `inference.output` stream event.

Observed version details handled by the implementation:

- `runLoop` returns void. Completion is observed through actual loop events.
- Loop start is `message_received.started`; event payloads carry `loopId`.
- Every loop has a fresh mutable context.
- Provider exceptions are converted into a terminal loop message while a
  separate failure record makes the task fail; they are not reported as success.
- A small holder runtime exposes the standard runner with its actual validator.
- Gemini's public mapper is wrapped to forward `maxOutputTokens`, missing from
  4.1.0's default mapper. The Google field was checked in installed
  `@google/genai/dist/genai.d.ts` (`GenerateContentConfig`). Both provider mappings
  are tested offline, without calling an endpoint.
- Gemini's registered provider identifier is `google`, while the user setting
  is `FACTORY_PROVIDER=gemini`. Credential names are `GEMINI_API_KEY` and
  `ANTHROPIC_API_KEY`.

This audit and offline mapping tests establish API/type compatibility only.
They do not establish real provider availability, acceptance or output quality.
