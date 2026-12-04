# RepoMind Backend

Repository-Level Autonomous Software Engineering Intelligence Platform backend service.


### Repository analysis inputs and sandbox

The analysis pages load current checkout files from the selected registered repository.
Diff pages support unstaged plus untracked changes, or staged changes. Select a file
to narrow the input; use Refresh from disk after editing. Repository selection does
not pull remote changes or modify source files. Non-Git directories support source
browsing only; an enclosing parent Git repository is never used as their history.

Build the verification image once from the project root:

```powershell
docker build -t repomind-sandbox:latest backend/sandbox
```

Generated Python suites perform syntax and symbol checks against the current source
file in the container. Behavioral templates are explicitly skipped until fixtures
and expected outputs are supplied. A passing check is not proof of application
correctness or measured model accuracy. Docker executions keep networking disabled.


### Model improvements and behavioral contracts

`training/train_patch_baseline.py` trains a reproducible TF-IDF/logistic classifier
with exact-patch deduplication and commit-separated training, validation and test
partitions. Conflicting labels are excluded. `artifacts/patch_model/evaluation_v2.json`
records measured metrics and dataset limitations; the API returns this report.
Repository identifiers and incident outcomes are unavailable, so unseen-repository
performance and incident-risk calibration are not claimed.

Test generation now accepts `behavior_cases`: each case supplies `function`, optional
`args`/`kwargs`, and exactly one of `expected` or a built-in exception name in `raises`.
Methods can supply `constructor_args`/`constructor_kwargs`. Async results are awaited.
Docstring examples become executable contracts automatically. Literal-return
functions receive explicitly labelled characterization tests. Unknown behavior
remains a skipped template instead of receiving invented expected outputs. All
repository execution happens in the verification sandbox, not during generation.
The sandbox image includes pytest; projects with external dependencies need those
dependencies baked into a suitable image before verification.

Code review checks Python ASTs for aliases, multiline calls, disabled JWT validation,
unsafe deserialization, shell execution and dynamic SQL. Bug investigation follows
uniquely resolved same-file calls; it does not yet resolve arbitrary cross-file calls.
Impact analysis refreshes Python import edges from indexed checkout files, including
relative imports. Dynamic imports and languages other than Python retain the indexed
graph's limitations. Risk scores remain explainable heuristics with a security floor.
