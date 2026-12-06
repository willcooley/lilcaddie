# A trial's cleanup fails when the trust record cannot be changed

## Symptom

A harness trial that cannot change `~/.lilcaddie/trusted.json` while it cleans up leaves its temporary repository behind, and when the trial had already failed for another reason, the person is shown the cleanup's error in place of that reason:

```
Another lilcaddie is changing <home>/trusted.json, so it was left as it is.
```

(code `E_CONCURRENT`), or, when the record is unreadable, `E_STORE`: "<home>/trusted.json cannot be read as the record of what you have agreed to run, so it was left as it is and nothing was changed."

## Steps to reproduce

1. Point `LILCADDIE_HOME` at an empty folder.
2. Start a harness trial (`runTrial`, which `lilcaddie trial` runs). It makes a temporary repository and records the agreement to run it in `trusted.json`.
3. While the trial is going, create an empty file `trusted.json.lock` beside `trusted.json`, as another lilcaddie that is changing the record would, and leave it there.
4. Let the trial end.
5. For the second form: do the same, and have the trial fail part-way after the lock file is there.

## Actual behaviour

In step 4 the trial throws `E_CONCURRENT` after about a second in place of giving its result, and the trial folder is still on disk. In step 5 the error that reaches the caller is the cleanup's `E_CONCURRENT`, not the error that stopped the trial, and the folder is still on disk.

## Expected behaviour

- **AC-1** WHEN a trial ends and the trust record cannot be changed THE SYSTEM SHALL still remove the trial folder and give the trial's result.
- **AC-2** WHEN a trial fails part-way and the cleanup that follows cannot change the trust record THE SYSTEM SHALL throw the error that failed the trial, not the cleanup's, and still remove the trial folder.

## Severity

low — it needs the trust record's lock to be held for about a second, left behind by a stopped process, or the record to be unreadable, at the moment a trial ends. What is lost is a temporary folder left on disk and, in the second form, the real reason a trial failed.
