/**
 * Helpers for the MARC 21 "Alternate Graphic Representation" (field 880) linking
 * model used by the ScriptShifter integration.
 *
 * A transliterated field is not duplicated. Instead the source field gains a `$6`
 * linking subfield pointing at a new 880 field, and the 880 carries a `$6` pointing
 * back at the source tag with the same two-digit occurrence number:
 *
 *   245 10 $6 880-01 $a Polnoe sobranie sochinenii
 *   880 10 $6 245-01 $a Полное собрание сочинений
 *
 * See docs/scriptshifter-880-linking.md and
 * https://www.loc.gov/marc/bibliographic/ecbdcntf.html
 */

export const LINKED_TAG_880 = '880';
export const LINKING_SUBFIELD = '$6';

// "An occurrence number of less than two digits is right justified and the unused
// position contains a zero." 00 is reserved for 880 fields that have no associated
// regular field, so it is never allocated.
export const MIN_OCCURRENCE = 1;
export const MAX_OCCURRENCE = 99;

const ELIGIBLE_SOURCE_TAG_RE = /^\d{3}$/;

// $6 is structured as [linking tag]-[occurrence number]/[script identification
// code]/[field orientation code]. Both the script and orientation parts are optional
// and are treated as opaque here. The script code for Chinese/Japanese/Korean is the
// literal string "$1", which is why the alternation below has to match it before the
// generic run of alphanumerics - otherwise the following "$a" would be read as the
// start of the script code instead of the first real subfield.
const SCRIPT_OR_ORIENTATION_PART = /\/(?:\$1|\([A-Za-z0-9]|[A-Za-z0-9]{1,4})/;
const LINKING_SUBFIELD_RE = new RegExp(
  `^\\s*\\$6\\s*(\\d{3})-(\\d{2})(?!\\d)((?:${SCRIPT_OR_ORIENTATION_PART.source})*)`,
);

/**
 * Parses the `$6` linking subfield at the start of a field's content.
 *
 * Returns `null` when there is no parsable `$6` - including when a `$6` appears
 * somewhere other than the first subfield, which is invalid MARC ("Subfield $6 is
 * always the first subfield in the field") and is left untouched rather than repaired.
 */
export const parseLinkingSubfield = (content) => {
  if (typeof content !== 'string') {
    return null;
  }

  const match = content.match(LINKING_SUBFIELD_RE);

  if (!match) {
    return null;
  }

  const [matched, tag, occurrenceString, scriptAndOrientation] = match;

  return {
    tag,
    occurrence: parseInt(occurrenceString, 10),
    occurrenceString,
    // everything after the occurrence number, kept opaque: never rewritten, never validated
    raw: `${tag}-${occurrenceString}${scriptAndOrientation}`,
    scriptAndOrientation,
    length: matched.length,
  };
};

/**
 * Formats an occurrence number as two right-justified, zero-filled digits.
 * Returns `null` for values outside the allocatable range (including 0).
 */
export const formatOccurrence = (occurrence) => {
  if (!Number.isInteger(occurrence) || occurrence < MIN_OCCURRENCE || occurrence > MAX_OCCURRENCE) {
    return null;
  }

  return String(occurrence).padStart(2, '0');
};

/**
 * Allocates the next occurrence number for a record: the highest one already present,
 * plus one. Returns `null` when the record has exhausted the two-digit range.
 *
 * MARC only requires that occurrence numbers distinguish sets of associated fields
 * ("An occurrence number may be assigned at random"), but incrementing is more
 * predictable for a cataloger. Soft-deleted rows are included so that a
 * delete-then-add sequence cannot re-issue a number a surviving 880 still points at.
 */
export const getNextOccurrence = (records = []) => {
  const highest = records.reduce((max, record) => {
    const parsed = parseLinkingSubfield(record?.content);

    return parsed && parsed.occurrence > max ? parsed.occurrence : max;
  }, 0);

  const next = highest + 1;

  return next > MAX_OCCURRENCE ? null : next;
};

/**
 * Prepends `$6 <tag>-<nn>` as the first subfield of `content`.
 *
 * Done as a string prefix rather than through `MarcFieldContent`, whose
 * `toContentString` re-normalizes whitespace across the whole field and would create
 * spurious diffs in content the cataloger never touched.
 */
export const prependLinkingSubfield = (content, linkingTag, occurrence) => {
  const occurrenceString = formatOccurrence(occurrence);

  if (!occurrenceString) {
    return content;
  }

  const linkage = `${LINKING_SUBFIELD} ${linkingTag}-${occurrenceString}`;
  const rest = (content || '').replace(/^\s+/, '');

  return rest ? `${linkage} ${rest}` : `${linkage} `;
};

/**
 * Removes a leading `$6` linking subfield, the inverse of `prependLinkingSubfield`.
 * Content without a parsable `$6` is returned unchanged.
 */
export const stripLinkingSubfield = (content) => {
  const parsed = parseLinkingSubfield(content);

  if (!parsed) {
    return content;
  }

  return content.slice(parsed.length).replace(/^\s+/, '');
};

/**
 * Eligible ScriptShifter source tags: data fields 010-899, excluding 880 itself.
 * Control fields (00X) cannot carry subfields, and an 880 is never the source of
 * another 880.
 */
export const isEligible880SourceTag = (tag) => {
  if (typeof tag !== 'string' || !ELIGIBLE_SOURCE_TAG_RE.test(tag)) {
    return false;
  }

  if (tag === LINKED_TAG_880) {
    return false;
  }

  const numericTag = parseInt(tag, 10);

  return numericTag >= 10 && numericTag <= 899;
};
