## Test kit — e2e (`{{kit.uiDir}}/tests/kit/e2e.ts`)

- `captureErrors(page)` collects `pageerror` and `console.error`; end a test with `errors.assertNone()`.
- `stubApi(page, { 'GET /api/v1/items': list([...]) })` answers `/api/**` from the test in the standard envelopes
  (`one`, `list`, `failure`); a call without a stub gets a 501, so a test never reaches a real backend by accident.

Layout (`tests/kit/layout-*.ts`; each file's header lists its rules and opt-outs):

- `expectNoLayoutShift(page, trigger, { anchors: { header: 'header' } })`: what the trigger shows, hides or changes moved nothing else.
  The trigger waits for it: `async () => { await btn.click(); await expect(notice).toBeVisible() }`; a later one is not measured.
- `settledLayoutLint(page)`: control heights and centres in a row, paddings, text out of its box. Expect `violations` to equal `[]`.
- `settledSweep(page, { coarse })`: sideways scroll, cut text, overlapping controls, touch targets (`coarse: true` on a phone
  profile). Expect `hits` to equal `[]` and look at `coverage`: a page that measured nothing proves nothing.
