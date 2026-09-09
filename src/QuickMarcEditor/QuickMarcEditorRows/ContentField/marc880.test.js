import {
  formatOccurrence,
  getNextOccurrence,
  isEligible880SourceTag,
  parseLinkingSubfield,
  prependLinkingSubfield,
  stripLinkingSubfield,
} from './marc880';

describe('marc880', () => {
  describe('parseLinkingSubfield', () => {
    it('should parse a bare linking subfield', () => {
      expect(parseLinkingSubfield('$6 880-01 $a x')).toMatchObject({
        tag: '880',
        occurrence: 1,
        occurrenceString: '01',
        raw: '880-01',
      });
    });

    it('should parse a linking subfield without a space after the code', () => {
      expect(parseLinkingSubfield('$6880-01')).toMatchObject({
        tag: '880',
        occurrence: 1,
      });
    });

    it('should keep a script identification code as opaque data', () => {
      expect(parseLinkingSubfield('$6 880-01/(3/r $a x')).toMatchObject({
        tag: '880',
        occurrence: 1,
        raw: '880-01/(3/r',
      });
    });

    it('should parse ISO 15924 alphabetic script codes', () => {
      expect(parseLinkingSubfield('$6 100-01/Cyrl$a x')).toMatchObject({
        tag: '100',
        occurrence: 1,
        raw: '100-01/Cyrl',
      });
    });

    it('should parse ISO 15924 numeric script codes', () => {
      expect(parseLinkingSubfield('$6 100-01/220$a x')).toMatchObject({
        tag: '100',
        occurrence: 1,
        raw: '100-01/220',
      });
    });

    it('should parse the reserved 00 occurrence of an unlinked 880', () => {
      expect(parseLinkingSubfield('$6 530-00/(2/r$a x')).toMatchObject({
        tag: '530',
        occurrence: 0,
        occurrenceString: '00',
      });
    });

    // The MARC-8 script code for Chinese/Japanese/Korean is the literal string "$1",
    // which must not be mistaken for a subfield delimiter.
    it('should not mistake the CJK script code for a subfield delimiter', () => {
      const parsed = parseLinkingSubfield('$6 245-03/$1$a[Title in Japanese]');

      expect(parsed).toMatchObject({
        tag: '245',
        occurrence: 3,
        raw: '245-03/$1',
      });
      expect('$6 245-03/$1$a[Title in Japanese]'.slice(parsed.length)).toBe('$a[Title in Japanese]');
    });

    it('should parse a link to a regular field', () => {
      expect(parseLinkingSubfield('$6 245-12 $a x')).toMatchObject({
        tag: '245',
        occurrence: 12,
      });
    });

    it.each([
      ['content without a linking subfield', '$a Polnoe sobranie'],
      ['a linking subfield that is not the first subfield', '$a foo $6 880-01'],
      ['a linking subfield without an occurrence number', '$6 880-'],
      ['a malformed linking subfield', '$6 abc'],
      ['an out of range occurrence number', '$6 880-123'],
      ['a non-string content', { Category: 'a' }],
      ['an undefined content', undefined],
    ])('should return null for %s', (_, content) => {
      expect(parseLinkingSubfield(content)).toBeNull();
    });
  });

  describe('formatOccurrence', () => {
    it.each([
      [1, '01'],
      [9, '09'],
      [10, '10'],
      [99, '99'],
    ])('should right justify and zero fill %s', (occurrence, expected) => {
      expect(formatOccurrence(occurrence)).toBe(expected);
    });

    it.each([0, 100, -1, 1.5, undefined, null, '1'])('should return null for %s', (occurrence) => {
      expect(formatOccurrence(occurrence)).toBeNull();
    });
  });

  describe('getNextOccurrence', () => {
    it('should allocate 01 for a record without linking subfields', () => {
      expect(getNextOccurrence([{ content: '$a foo' }, { content: { Category: 'a' } }])).toBe(1);
    });

    it('should allocate 01 for an empty record', () => {
      expect(getNextOccurrence()).toBe(1);
    });

    it('should increment the existing occurrence number', () => {
      expect(getNextOccurrence([{ content: '$6 880-01 $a foo' }])).toBe(2);
    });

    it('should increment the highest occurrence number', () => {
      const records = [
        { content: '$6 880-01 $a foo' },
        { content: '$6 245-01 $a foo' },
        { content: '$6 880-07 $a bar' },
        { content: '$6 100-07 $a bar' },
      ];

      expect(getNextOccurrence(records)).toBe(8);
    });

    it('should count occurrence numbers on soft deleted rows', () => {
      const records = [
        { content: '$6 880-04 $a foo', _isDeleted: true },
        { content: '$a bar' },
      ];

      expect(getNextOccurrence(records)).toBe(5);
    });

    it('should not be blocked by the reserved 00 occurrence', () => {
      expect(getNextOccurrence([{ content: '$6 530-00/(2/r$a foo' }])).toBe(1);
    });

    it('should ignore malformed linking subfields', () => {
      expect(getNextOccurrence([{ content: '$6 880-' }, { content: '$6 abc' }])).toBe(1);
    });

    it('should return null when the two digit range is exhausted', () => {
      expect(getNextOccurrence([{ content: '$6 880-99 $a foo' }])).toBeNull();
    });
  });

  describe('prependLinkingSubfield', () => {
    it('should prepend the linking subfield as the first subfield', () => {
      expect(prependLinkingSubfield('$a Polnoe sobranie', '880', 1)).toBe('$6 880-01 $a Polnoe sobranie');
    });

    it('should preserve interior whitespace', () => {
      expect(prependLinkingSubfield('$a Foo  $b  Bar ', '880', 12)).toBe('$6 880-12 $a Foo  $b  Bar ');
    });

    it('should preserve content written without spaces after subfield codes', () => {
      expect(prependLinkingSubfield('$aFoo$bBar', '245', 3)).toBe('$6 245-03 $aFoo$bBar');
    });

    it('should not double the separating space', () => {
      expect(prependLinkingSubfield('  $a Foo', '880', 1)).toBe('$6 880-01 $a Foo');
    });

    it('should return the content unchanged for an unallocatable occurrence', () => {
      expect(prependLinkingSubfield('$a Foo', '880', 0)).toBe('$a Foo');
    });
  });

  describe('stripLinkingSubfield', () => {
    it.each([
      '$a Foo',
      '$a Foo  $b  Bar ',
      '$aFoo$bBar',
    ])('should invert prependLinkingSubfield for %s', (content) => {
      expect(stripLinkingSubfield(prependLinkingSubfield(content, '880', 7))).toBe(content.trimStart());
    });

    it('should return content without a linking subfield unchanged', () => {
      expect(stripLinkingSubfield('$a Foo')).toBe('$a Foo');
    });

    it('should leave a linking subfield that is not the first subfield alone', () => {
      expect(stripLinkingSubfield('$a foo $6 880-01')).toBe('$a foo $6 880-01');
    });

    it('should strip a linking subfield with a script code', () => {
      expect(stripLinkingSubfield('$6 245-03/$1$a[Title]')).toBe('$a[Title]');
    });
  });

  describe('isEligible880SourceTag', () => {
    it.each(['010', '100', '245', '650', '899'])('should accept data field %s', (tag) => {
      expect(isEligible880SourceTag(tag)).toBe(true);
    });

    it.each(['001', '005', '008', '009', '880', '900', '999', '', '24', '24a', '2450', undefined])(
      'should reject %s',
      (tag) => {
        expect(isEligible880SourceTag(tag)).toBe(false);
      },
    );
  });
});
