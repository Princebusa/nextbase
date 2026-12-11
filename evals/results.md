# Eval results

The 14 questions in `questions.json` have an expected status and stop reason. `bun evals/run-evals.ts` checks those against a running API.

Harness unit tests cover the paths that do not need the model or the database: documented Telegram answer, billing escalation, prompt-injection refusal, ambiguous channel, missing uptime number, follow-up rewrite, and a quote that fails verification.

| Run through the UI | Not yet. The React chat is not wired to this API. |
| API runner | Not run in this environment. Start Postgres, ingest, and the API, then run `bun evals/run-evals.ts`. |

Questions 9, 11, 12, and 13 should show no `retrieve` step. Question 14 should show `rewrite` with outcome `rewritten`.
