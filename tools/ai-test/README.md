# Assistant question tests

These check which answer the assistant gives to a question (`ui/ai/MoneyAnswers.kt`). Each test is a question and the answer it should get, for example "How much EMI is pending?" gets the EMI answer. A request to add or log something must go to the assistant, not to a money answer.

## Running them

```
python3 extract.py
kotlinc Regexes.kt AiTest.kt -include-runtime -d a.jar && java -jar a.jar
```

`extract.py` copies the question patterns from `MoneyAnswers.kt` into `Regexes.kt`, so the tests always use the app's current patterns. The last line printed is `ALL PASSED` or the number of failures.

## Native free-tier account eligibility

From the repository root:

```bash
bash tools/ai-test/run-free-tier.sh
```

The script uses `kotlinc` and its bundled coroutines library. Set `KOTLINC` or `KOTLIN_COROUTINES_JAR` to override their paths.

This compiles the real `ProviderKeys`, `AiSession`, Gemini, OpenRouter, Groq and router implementations. Android preferences, the encrypted-vault boundary, Firebase identity, rate metering and JSON fixtures use small test adapters. Every HTTP(S) connection is intercepted; all keys and responses are synthetic. It makes no live AI calls.

The cases cover saved legacy keys without confirmation, saving without networking, provider/account/key binding, replacement/removal, direct inference, streaming, saved-key testing, model listing, confirmed free fallback, paid-provider exclusion, OpenRouter zero-price options, account changes while IO is queued, replacement immediately before send, and same-key revoke/reconfirm or resave during a response. Failed durable confirmation saves, revocations and key changes must stay blocked across A → B → A account switches, including storage exceptions; a successful retry must recover. The production clients must refuse an old operation after its session generation changes.

These tests verify routing and the user's explicit account-configuration gate. They do not verify a provider account's actual billing settings or guarantee a zero bill. See [Android free-tier AI](../../docs/ANDROID_FREE_TIER_AI.md).
