# Spec: ScriptShifter → 880 field linking

Status: implemented
Scope: fork-local (`scriptshifter-10.0.4` branch of `ui-quick-marc`)
Supersedes: the "duplicate the row" behavior added in `d1dbd95`
(`duplicateRowForScriptShifter` in `QuickMarcEditorRows.js`)

## 1. Summary

Today, transliterating a field with the ScriptShifter button inserts a **copy of the
same field** directly below it and writes the transliterated text into the copy. The
result is two `245`s (or two of whatever tag), which is invalid MARC.

Instead, a transliteration must produce a **linked `880` field** per the MARC 21
"Alternate Graphic Representation" model:

* the transliterated output goes into a new `880` field that carries the **same
  indicators and the same subfield structure** as the source field;
* the source field gains a `$6` linking subfield whose value is `880-nn`;
* the new `880` carries a `$6` whose value is `<source tag>-nn`, with the **same**
  occurrence number `nn`;
* `nn` is a two-digit occurrence number, unique per source field within the record,
  allocated by incrementing the highest occurrence number already present;
* the new `880` row is inserted directly below the row the icon was clicked on.

### Worked example

Before (a `245` with romanized text):

```
245 10 $a Polnoe sobranie sochinenii
```

After Roman → script (`r2s`) into Cyrillic — the `880` is inserted directly below the
row that was clicked:

```
245 10 $6 880-01 $a Polnoe sobranie sochinenii
880 10 $6 245-01 $a Полное собрание сочинений
```

A second field transliterated afterwards takes the next occurrence number, and its
`880` likewise lands directly below it:

```
100 1  $6 880-02 $a Tolstoy, Leo
880 1  $6 100-02 $a Толстой, Лев
245 10 $6 880-01 $a Polnoe sobranie sochinenii
880 10 $6 245-01 $a Полное собрание сочинений
```

Row order is cosmetic — the `$6` pairs are what define the links. A cataloger who
prefers the `880`s grouped at the end of the record can move them there with the
existing move-row controls.

## 2. Decisions

These were confirmed with the requester and are **not** open for re-derivation
during implementation.

| # | Decision | Value |
|---|---|---|
| D1 | Transliteration output always lands in the new `880`, in **both** directions (`r2s` and `s2r`). The source field's content is never rewritten except for prepending `$6`. | No swap |
| D2 | Running ScriptShifter again on a field that already has a `$6 880-nn` **reuses** the existing occurrence number and adds another `880` with that same number. Explicitly sanctioned by MARC: "A regular (non-880) field may be linked to one or more 880 fields that all contain different script representations of the same data." | Reuse number |
| D3 | The new `880` row is inserted **directly below the source row** — the row whose ScriptShifter icon was clicked. Catalogers can reorder rows freely, and MARC states the occurrence number's function is "to permit the matching of the associated fields (not to sequence the fields within the record)", so field order carries no meaning for the link. | Directly below source |
| D4 | Eligible source tags are all data fields `010`–`899`, excluding `880` itself. | All data fields |

### D1 note

D1 means a `script → Roman` transliteration leaves the vernacular in the regular field
and puts the romanized text in the `880` — the inverse of the common
romanized-field/vernacular-880 arrangement. **This is valid MARC, not a deviation.**
Appendix A gives it as an explicit example:

```
100 1# $6880-01$a[Name in Chinese script] .
880 1# $6100-01/(B$aShen, Wei-pin.
[Primary script is Chinese; alternate script is Latin]
```

The regular field holds the record's *primary* script, whichever that is, and the `880`
holds the *alternate*. Under D1 the primary script is simply whatever the cataloger
typed. Implementation must not "helpfully" swap the two contents in either direction.

The one consequence worth noting: which field is primary is then determined by the
cataloger's input, not by a policy the editor enforces, so a record can end up with some
fields romanized-primary and others vernacular-primary. Enforcing consistency across a
record is out of scope (§3.6).

## 3. Behavioral requirements

### 3.1 Button eligibility

The ScriptShifter button renders for a row when **all** of the following hold. The
first three are already true in the current code; R4 and R5 are new.

* R1 — the row renders a `ContentField` (i.e. it is a content/variable field, not
  the Leader, not `006`/`007`/`008` fixed fields, not a location field, not a
  `_isLinked` authority-controlled row rendered as `SplitField`).
* R2 — the row is not read-only (`isReadOnly(recordRow, action, marcType)` is
  `false`), which already excludes `001`, `005`, `004` (holdings) and `999 ff`.
* R3 — the row has non-blank content.
* R4 — **new:** the row's tag is an eligible source tag per D4:
  three digits, `010` ≤ tag ≤ `899`, and tag ≠ `880`.
* R5 — **new:** a row whose tag is empty or partially typed (`24`, ``) is not
  eligible. Eligibility is re-evaluated as the tag input changes.

`880` rows themselves are ineligible as *sources* (R4) but remain fully editable —
a cataloger can hand-edit the generated `880` like any other row.

### 3.2 Occurrence number allocation

* Format: two digits, `01`–`99`. Per MARC: "This part is followed immediately by a
  hyphen and the two-digit occurrence number part... An occurrence number of less than
  two digits is right justified and the unused position contains a zero."
* `00` is **reserved** and is never allocated. MARC: "When there is no associated field
  to which a field 880 is linked, the occurrence number in subfield $6 is 00... The
  linking tag part of subfield $6 will contain the tag that the associated regular field
  would have had if it had existed in the record." Records may legitimately contain
  `880 $6 530-00/(2/r` rows; those must parse (§5.1) but never influence allocation
  beyond contributing `0` to the maximum.
* Allocation: MARC only requires that "a different occurrence number is assigned to each
  set of associated fields within a single record" and notes the number "may be assigned
  at random" — its function is "to permit the matching of the associated fields (not to
  sequence the fields within the record)". Monotonic `max + 1` therefore satisfies the
  standard and is more predictable for a cataloger than random assignment. Scan **all**
  rows in the current form state (including `880` rows and
  rows flagged `_isDeleted`; excluding nothing), parse each row's `$6`, take the
  maximum numeric occurrence found, and allocate `max + 1`. If no `$6` exists
  anywhere, allocate `01`.
  * Deleted rows are included so that a delete-then-add sequence cannot re-issue a
    number that a still-live `880` on the other side of the link points at.
* Reuse (D2): if the **source row already has** a `$6` whose linked tag is `880`,
  reuse that row's occurrence number and do **not** modify the source row's content.
* Exhaustion: if the maximum found is `99`, no new number can be allocated. Abort
  before creating any row and show an error callout
  (`ui-quick-marc.record.scriptShifter.occurrenceLimit`). This is unreachable in
  realistic records and needs no nicer handling.
* Malformed `$6` values (e.g. `$6 880-`, `$6 abc`) are ignored for the purpose of
  finding the maximum. They are never rewritten or repaired.

### 3.3 `$6` on the source field

* Prepended as the **first** subfield of the field. MARC is unconditional here:
  "Subfield $6 is always the first subfield in the field."
* The source field's `$6` carries the **bare** `880-nn` form, with no script
  identification code and no orientation code. This is not a shortcut — it is what MARC
  prescribes: "the script identification code is used in field 880, subfield $6, but this
  data element is not generally used for subfield $6 of the associated regular field. In
  the associated field, the data is assumed to be the primary script(s) for the record."
  The same applies to the orientation code.
* Written as a **string prefix** (`$6 880-01 ` + existing content), *not* by
  round-tripping through `MarcFieldContent.prepend(...).toContentString()`, because
  `toContentString` re-normalizes whitespace across the whole field and would create
  spurious diffs in content the cataloger did not touch.
* Only added when the source row has no `$6` at all. If the source row has a `$6`
  linking to something other than `880` (e.g. `$6 700-03` on an `880` row — not
  reachable given R4, but defensively), the row is left alone and the operation is
  aborted with the generic translate-error callout.
* Adding `$6` marks the form dirty, exactly as any other content edit does.

### 3.4 The generated `880` row

| Property | Value |
|---|---|
| `tag` | `880` |
| `indicators` | copied verbatim from the source row (array identity not shared — copy the array) |
| `content` | `$6 <source tag>-<nn> ` + transliterated output |
| `id` | a fresh `uuidv4`, as produced by the existing `addRecord` mutator |
| `_isAdded` | `true` |
| `_isLinked` | never set; the generated row is never authority-linked |
| `linkDetails` | never copied from the source row |

The `880`'s `$6` is emitted in the bare `<source tag>-<nn>` form. Strictly, the *880*
side of the link is where MARC expects a script identification code (and, for RTL
scripts, an orientation code) — `$6 245-01/(N` rather than `$6 245-01`. Emitting the
bare form is widely tolerated by MARC processors and keeps this spec free of a
language → script-code mapping, but it is the one place where the output is knowingly
incomplete. See §3.6 and open question 1.

The `880`'s subfield structure comes from the transliteration output, which the
existing `translateContent` helper already builds by splitting the source content on
subfield delimiters and transliterating each value independently — so subfield codes
and order match the source field by construction.

### 3.5 Interaction / lifecycle

1. Cataloger clicks the ScriptShifter button on an eligible row and picks a language
   and direction.
2. Occurrence number is allocated (§3.2). On exhaustion, stop here with a callout.
3. `$6` is prepended to the source row if needed (§3.3).
4. A placeholder `880` row is inserted **directly below the source row** with
   `tag: '880'`, copied indicators, and content `$6 <tag>-<nn> ` — i.e. the link is
   visible immediately, in place, before the network round-trip resolves.
5. The transliteration request is issued. The dropdown's per-language buttons stay
   disabled while it is in flight (existing `translatingKey` behavior).
6. On success: the `880` row's content becomes `$6 <tag>-<nn> ` + output, the dropdown
   closes.
7. On failure: **roll back** — remove the placeholder `880` row, and remove the `$6`
   from the source row *if and only if* this operation added it. Then show the
   existing `ui-quick-marc.record.scriptShifter.translateError` callout. (Current code
   leaves an orphaned duplicate row behind on failure; that is a bug this spec fixes.)

No scroll-into-view and no success callout are needed: the new row appears immediately
adjacent to the icon the cataloger just clicked, within the same viewport, and its
placeholder `$6` makes the result visible before the request resolves. Whether the
`880` ends up grouped with other `880`s is left entirely to the cataloger, who can move
rows with the existing move-row controls.

Rows can be added, deleted, or moved while a request is in flight. All post-request
writes therefore look the row up **by `id`**, not by index, and no-op if the row is
gone — the existing `duplicateRowForScriptShifter` already does this and the pattern
is retained.

### 3.6 Non-goals

Explicitly out of scope for this spec. Each is a candidate follow-up.

* **Script identification and orientation codes on the generated `880`.** Full MARC
  `$6` syntax is `<linking tag>-<occurrence>/<script code>/<orientation code>`. The
  MARC-8-derived script codes are `(3` Arabic, `(B` Latin, `$1` Chinese/Japanese/Korean,
  `(N` Cyrillic, `(S` Greek, `(2` Hebrew; the only orientation code is `r`, included
  only for right-to-left fields. ScriptShifter's per-language metadata could be mapped to
  these, plus an RTL language list. Two things make this worth deferring rather than
  guessing at:
  * In a Unicode environment — which FOLIO is — MARC permits ISO 15924 codes instead:
    "Either the alphabetic values (consisting of four letters) or the numerical values
    (consisting of three digits) may be used," e.g. `$6 100-01/Cyrl` or
    `$6 100-01/220`. Which flavor this fork should emit is a cataloging-policy call, not
    an implementation detail.
  * The MARC-8 CJK code is the literal string `$1`, which collides with the subfield
    delimiter syntax the editor parses (`$6 245-03/$1$a[title]`). Emitting it would
    require the content parsers to special-case it — see the parsing note in §4.2.
  This spec emits the bare `<tag>-<nn>` form only.
* **Keeping `$6` in sync when the source tag changes.** If a cataloger retags a linked
  `245` to `246`, the `880`'s `$6 245-01` becomes stale. Not detected, not fixed, not
  warned about.
* **Cascading delete / orphan detection.** Deleting a linked source field leaves its
  `880` in place with a dangling `$6`, and vice versa. No validation rule is added.
* **Renumbering.** Occurrence numbers are never compacted or reassigned.
* **Reordering existing `880`s** already in the record on load.
* **Transliterating a whole record** (all eligible fields at once).

## 4. Implementation plan

### 4.1 Guiding constraint: keep the fork's diff narrow

This is a fork that will have to absorb upstream `ui-quick-marc` releases. New logic
goes into **new files** under
[src/QuickMarcEditor/QuickMarcEditorRows/ContentField/](src/QuickMarcEditor/QuickMarcEditorRows/ContentField/)
alongside the existing `ScriptShifter*` files. Edits to shared upstream files
(`QuickMarcEditorRows.js`, `utils.js`, `en.json`) stay as small as possible — ideally
one import plus one call site each.

### 4.2 New module: `marc880.js`

`src/QuickMarcEditor/QuickMarcEditorRows/ContentField/marc880.js` — pure functions,
no React, unit-testable in isolation.

```js
export const LINKED_TAG_880 = '880';
export const LINKING_SUBFIELD = '$6';
export const MAX_OCCURRENCE = 99;

// '$6 880-01/(3/r $a foo' -> { tag: '880', occurrence: 1, raw: '880-01/(3/r' }
// returns null when there is no parsable $6
export const parseLinkingSubfield = (content) => { /* ... */ };

// 1 -> '01'   (throws/returns null above MAX_OCCURRENCE)
export const formatOccurrence = (n) => { /* ... */ };

// max occurrence across every row's $6, + 1; null when exhausted
export const getNextOccurrence = (records) => { /* ... */ };

// '$6 880-01 ' + content, string-level prepend, whitespace preserved (§3.3)
export const prependLinkingSubfield = (content, tag, occurrence) => { /* ... */ };

// inverse of the above, used by the failure rollback in §3.5 step 7
export const stripLinkingSubfield = (content) => { /* ... */ };

// R4: /^\d{3}$/ && '010' <= tag <= '899' && tag !== '880'
export const isEligible880SourceTag = (tag) => { /* ... */ };
```

As built, `parseLinkingSubfield` also returns `length` (the number of characters the
`$6` occupies, used by `stripLinkingSubfield` and by the CJK-script-code test) and
`scriptAndOrientation`. `MIN_OCCURRENCE` is exported alongside `MAX_OCCURRENCE`.

`parseLinkingSubfield` must tolerate every `$6` form that can legitimately appear in a
record it did not generate, since records loaded for editing may already contain
multiscript data:

* both `$6 880-01` and `$6880-01` (the existing `SUBFIELD_CODE_RE` in
  `ScriptShifterButton.js` already handles the no-space form);
* a trailing script code in any permitted flavor — `/(N`, `/Cyrl`, `/220`;
* a trailing orientation code — `/(2/r`;
* occurrence `00`.

Everything after the occurrence number is captured as opaque `raw` and otherwise
ignored — never rewritten, never validated.

**Parsing hazard:** the MARC-8 script code for CJK is `$1`, so a valid `$6` can read
`$6 245-03/$1$a[Title in Japanese]`. A naive scan for `$<char>` sees a `$1` subfield
delimiter where there is none. `parseLinkingSubfield` must consume the whole `$6` value
(up to the next delimiter that is *not* part of the script code) before subfield
splitting begins, and `splitIntoSubfields` in `ScriptShifterButton.js` must be given the
content with the `$6` already removed rather than being asked to skip it in place.

### 4.3 Insertion point (D3)

The new row goes at `sourceIndex + 1`, which is exactly what the existing `addRecord`
mutator already does: `addNewRecord(index, state)` in
[src/QuickMarcEditor/utils.js:541](src/QuickMarcEditor/utils.js#L541) splices the new row
at `index + 1`. So `addRecord({ index })` is called with the **same** `index` the
ScriptShifter callback received — no anchor calculation, no helper, and no special
handling for `999 ff`, `_isDeleted` rows, or the create/derive actions. This is the one
piece of the superseded `duplicateRowForScriptShifter` behavior that carries over
unchanged.

### 4.4 `QuickMarcEditorRows.js` changes

Replace the `duplicateRowForScriptShifter` callback (lines ~140–187) with
`createLinked880ForScriptShifter(index)`, same shape: called on click, returns either
`null` (could not proceed) or a `(output) => void` setter that the button invokes when
the transliteration resolves. Keeping the same contract means
`ScriptShifterButton.js`'s `applyOutput` logic barely changes.

```js
const createLinked880ForScriptShifter = useCallback((index) => {
  const { records } = form.getState().values;
  const sourceRow = records[index];
  if (!sourceRow || !isEligible880SourceTag(sourceRow.tag)) return null;

  const existing = parseLinkingSubfield(sourceRow.content);
  // D2: reuse the source field's occurrence if it is already linked to an 880
  const reuse = existing?.tag === LINKED_TAG_880;
  const occurrence = reuse ? existing.occurrence : getNextOccurrence(records);
  if (occurrence === null) return { error: 'occurrenceLimit' };   // §3.2 exhaustion

  // 1. $6 on the source field
  if (!reuse) {
    updateRecord({ index, field: {
      ...sourceRow,
      content: prependLinkingSubfield(sourceRow.content, LINKED_TAG_880, occurrence),
    }});
  }

  // 2. placeholder 880 directly below the source row
  addRecord({ index });
  const newRow = form.getState().values.records[index + 1];
  if (!newRow) return null;                       // + revert step 1 if !reuse

  const link = `${LINKING_SUBFIELD} ${sourceRow.tag}-${formatOccurrence(occurrence)} `;
  updateRecord({ index: index + 1, field: {
    ...newRow,
    tag: LINKED_TAG_880,
    indicators: [...sourceRow.indicators],
    content: link,
    _isAdded: true,
  }});

  // 3. by-id setter + rollback, both resilient to concurrent edits
  return { setContent: (output) => { /* find by newRow.id, write link + output */ },
           rollback: () => { /* delete row by id; strip $6 from source if !reuse */ } };
}, [form, addRecord, updateRecord, deleteRecord]);
```

`deleteRecord` must be pulled from the `mutators` prop for the rollback path — it is
already destructured in the component (line ~87), so no new prop is needed.

Note the existing call site's condition is correct as written and should be preserved:
`withAddRowAction = hasAddException(...)` is true when the row **cannot** add rows, so
`onScriptShifterAddRow={withAddRowAction ? undefined : ...}` is right despite the
name reading backwards.

### 4.5 `ScriptShifterButton.js` changes

* Accept an `onCreateLinked880` prop (replacing `onAddRow`) returning the object above.
* `handleTranslate`:
  * call it before issuing the request;
  * `null` → fall back to `onTranslate` (overwrite in place), preserving today's
    graceful degradation;
  * `{ error: 'occurrenceLimit' }` → callout, no request;
  * otherwise → request, then `setContent(output)` on success or `rollback()` +
    callout on failure.
* The `$6` the source field now carries must **not** be transliterated. `splitIntoSubfields`
  currently transliterates every subfield value; `$6` (and, defensively, `$1`, `$2`,
  `$4`, `$5`, `$w`, and numeric-only values) must be passed through untouched. This
  matters for the reuse path (D2), where the source content already begins with
  `$6 880-01`.
* The R4/R5 tag check is applied one level up, in `QuickMarcEditorRows.js`, via
  `withScriptShifter={!isDisabled && isEligible880SourceTag(recordRow.tag)}` - so the
  button is not rendered at all for an ineligible tag rather than rendered disabled,
  which is what §3.1 requires. `ScriptShifterButton` keeps its existing `disabled` state
  for blank content (R3).

### 4.6 New translation keys

`translations/ui-quick-marc/en.json`:

```
"record.scriptShifter.occurrenceLimit": "Cannot create another 880 field: the maximum linking number (99) is already in use."
```

Only this one key is needed. An `ineligibleTag` message would be unreachable: the button
is not rendered for ineligible tags in the first place.

## 5. Test plan

### 5.1 `marc880.test.js` (unit, pure)

* `parseLinkingSubfield`: `$6 880-01 $a x` → `{tag:'880',occurrence:1}`; `$6880-01`
  (no space); `$6 880-01/(3/r` → occurrence `1`, extra data as opaque `raw`;
  `$6 100-01/Cyrl`; `$6 100-01/220`; `$6 530-00/(2/r` → occurrence `0`;
  `$6 245-03/$1$a[Title]` → occurrence `3`, script code `$1` **not** mistaken for a
  subfield delimiter, and `$a` correctly identified as the first real subfield;
  `$6 245-12`; no `$6`; `$6` appearing mid-field rather than first; malformed `$6 880-`
  and `$6 abc` → `null`.
* `getNextOccurrence`: empty record → `01`; existing `01` → `02`; existing `01` and
  `07` → `08`; occurrence on a `_isDeleted` row still counts; `99` present →
  exhausted; malformed `$6`s ignored; a record containing only an unlinked
  `880 $6 530-00` → `01` (i.e. `00` never blocks and is never re-issued).
* `formatOccurrence`: `1` → `'01'`, `9` → `'09'`, `10` → `'10'`, `99` → `'99'`,
  `100` → null. Never emits `00` (right-justified, zero-filled per MARC).
* `prependLinkingSubfield`: preserves interior whitespace and the no-space subfield
  style exactly; idempotence is *not* required (callers guard).
* `stripLinkingSubfield`: exact inverse of prepend for every prepend case; leaves
  content without `$6` unchanged.
* `isEligible880SourceTag`: `245`/`010`/`899` true; `009`/`001`/`900`/`999`/`880`
  false; `''`/`'24'`/`'24a'` false.

### 5.2 `ScriptShifterButton.test.js` (component, mocked fetch)

* `r2s` on a `245` → source gains `$6 880-01` as its first subfield; one new row with
  `tag 880`, indicators copied, content `$6 245-01 <output>`.
* `s2r` on a `245` → **same** placement as `r2s` (D1: no swap); source content
  otherwise untouched.
* Second run on the already-linked `245` → `$6 880-01` on the source is unchanged,
  a **second** `880 $6 245-01` row appears (D2).
* A different field transliterated after the first → occurrence `02`.
* Request failure → placeholder `880` row removed, `$6` removed from the source, error
  callout shown, form returns to its pre-click content.
* Request failure on the **reuse** path → placeholder removed but the source's
  pre-existing `$6` is **kept**.
* `$6` is not sent to the transliteration endpoint (assert the request bodies).
* Occurrence `99` already present → no request issued, `occurrenceLimit` callout.
* `onCreateLinked880` returning `null` → falls back to in-place overwrite.
* Button hidden/disabled for: `880` rows, `001`/`005`, `999 ff`, empty tag, blank
  content, `_isLinked` rows, read-only (derive/holdings) rows.

### 5.3 Editor-level

Built as a separate `QuickMarcEditorRows.scriptShifter.test.js` rather than added to the
large upstream `QuickMarcEditorRows.test.js`, both to keep the fork's diff narrow and
because the upstream harness stubs the form mutators - these tests wire the real
`addRecord`/`updateRecord`/`deleteRecord` mutators to a `react-final-form` instance so
clicking through the component exercises the same state transitions as the running app.


* New `880` row is inserted directly below the source row, wherever that row sits —
  including when the source row is the first data field, the row immediately above
  `999 ff`, or already followed by another `880`.
* New `880` survives a save round-trip: `hydrateMarcRecord` emits it with
  `tag: '880'`, copied indicators, and `$6`-prefixed content
  ([src/QuickMarcEditor/utils.js:525](src/QuickMarcEditor/utils.js#L525)).
* Existing validation does not reject the added `$6` or the `880` row. Covered in
  `src/hooks/useValidation/marc880Linking.validation.test.js`, which runs the real bib
  EDIT rule set over a record whose `100` (linkable) and `245` have gained a `$6` and
  two `880`s, and asserts both that no errors are produced and that the fields reach the
  back-end validator unmodified.
* Deleting the source row and saving does not throw (dangling `$6` accepted per §3.6).
* Row moved while a request is in flight → output still lands on the correct row.

## 6. Open questions

1. **Script identification / orientation codes on the generated `880`** (§3.6) — should
   the `880`'s `$6` carry them, and in which flavor: MARC-8 (`/(N`, `/(3/r`) or ISO 15924
   (`/Cyrl`, `/220`), which MARC permits in a Unicode environment? This needs a
   cataloging-policy answer plus a ScriptShifter-language → script-code mapping and an
   RTL language list. Note the source (non-880) field correctly omits both codes either
   way.
2. **`880` for authority-linked fields** — a `700` controlled by an authority record
   renders as `SplitField`, not `ContentField`, so it gets no ScriptShifter button at
   all today. Is transliterating linked headings a requirement?
3. **Holdings and authority MARC types** — D4 says `010`–`899` generally; is the
   feature wanted for `marcType` `holdings`/`authority`, or bib only?
4. **Should the generated `880`'s `tag` input be locked** to `880`, or freely editable
   like any other row (current spec: freely editable)?

## 7. References

* [MARC 21 Bibliographic, Appendix A — Control Subfields, `$6` Linkage](https://www.loc.gov/marc/bibliographic/ecbdcntf.html)
  — the normative source for `$6` structure, occurrence numbers, the reserved `00`,
  script identification codes and the orientation code. All MARC quotations in this spec
  are from this page (November 2018 revision).
* [MARC 21 Bibliographic — field 880, Alternate Graphic Representation](https://www.loc.gov/marc/bibliographic/bd880.html)
* [MARC 21 — Multiscript Records](https://www.loc.gov/marc/bibliographic/ecbdmulti.html)
  — the two record models (whether alternate-script data is kept in `880`s or inline)
  and worked examples.
