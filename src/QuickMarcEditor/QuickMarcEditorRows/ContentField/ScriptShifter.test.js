import {
  DEFAULT_SCRIPT_SHIFTER_URL,
  getScriptShifterLanguages,
  resolveLanguageAliases,
  translateWithScriptShifter,
} from './ScriptShifter';

describe('ScriptShifter', () => {
  beforeEach(() => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: jest.fn().mockResolvedValue({ output: 'output' }),
    });
  });

  afterEach(() => {
    delete global.fetch;
  });

  const requestedUrl = () => global.fetch.mock.calls[0][0];

  describe('getScriptShifterLanguages', () => {
    it('should request the languages endpoint of the given base url', async () => {
      await getScriptShifterLanguages('https://scriptshifter.example.edu');

      expect(requestedUrl()).toBe('https://scriptshifter.example.edu/languages');
    });

    it('should fall back to the default base url', async () => {
      await getScriptShifterLanguages();

      expect(requestedUrl()).toBe(`${DEFAULT_SCRIPT_SHIFTER_URL}/languages`);
    });

    it.each([
      'https://scriptshifter.example.edu/',
      'https://scriptshifter.example.edu///',
    ])('should not double the path separator for %s', async (baseUrl) => {
      await getScriptShifterLanguages(baseUrl);

      expect(requestedUrl()).toBe('https://scriptshifter.example.edu/languages');
    });

    it('should fall back to the default base url when configured as an empty string', async () => {
      await getScriptShifterLanguages('');

      expect(requestedUrl()).toBe(`${DEFAULT_SCRIPT_SHIFTER_URL}/languages`);
    });

    it('should throw when the response is not ok', async () => {
      global.fetch.mockResolvedValue({ ok: false, status: 502 });

      await expect(getScriptShifterLanguages()).rejects.toThrow('failed with status 502');
    });

    it('should resolve the supported directions of aliased languages', async () => {
      global.fetch.mockResolvedValue({
        ok: true,
        json: jest.fn().mockResolvedValue({
          ethiopic_generic: { label: 'Ethiopic (Generic)', has_r2s: true, has_s2r: true },
          tigrinya_ethiopic: { label: 'Tigrinya (Ethiopic)', alias_of: 'ethiopic_generic' },
        }),
      });

      const languages = await getScriptShifterLanguages();

      expect(languages.tigrinya_ethiopic).toEqual({
        label: 'Tigrinya (Ethiopic)',
        alias_of: 'ethiopic_generic',
        has_r2s: true,
        has_s2r: true,
      });
    });
  });

  describe('resolveLanguageAliases', () => {
    it('should leave languages that declare their own directions untouched', () => {
      const languages = {
        hebrew: { label: 'Hebrew', has_r2s: false, has_s2r: true },
        russian: { label: 'Russian', has_r2s: true, has_s2r: true },
      };

      expect(resolveLanguageAliases(languages)).toEqual(languages);
    });

    it('should only inherit the directions the aliased table actually supports', () => {
      const languages = {
        chinese_hanzi: { label: 'Chinese (Hanzi)', has_r2s: false, has_s2r: true },
        cantonese: { label: 'Cantonese', alias_of: 'chinese_hanzi' },
      };

      expect(resolveLanguageAliases(languages).cantonese).toMatchObject({
        has_r2s: false,
        has_s2r: true,
      });
    });

    it('should follow a chain of aliases', () => {
      const languages = {
        devanagari_generic: { label: 'Devanagari (Generic)', has_r2s: true, has_s2r: true },
        hindi: { label: 'Hindi', alias_of: 'devanagari_generic' },
        awadhi: { label: 'Awadhi', alias_of: 'hindi' },
      };

      expect(resolveLanguageAliases(languages).awadhi).toMatchObject({
        has_r2s: true,
        has_s2r: true,
      });
    });

    it('should not loop forever on a circular or dangling alias', () => {
      const languages = {
        a: { label: 'A', alias_of: 'b' },
        b: { label: 'B', alias_of: 'a' },
        c: { label: 'C', alias_of: 'missing' },
      };

      const resolved = resolveLanguageAliases(languages);

      expect(resolved.a).toEqual({ label: 'A', alias_of: 'b' });
      expect(resolved.c).toEqual({ label: 'C', alias_of: 'missing' });
    });
  });

  describe('translateWithScriptShifter', () => {
    it('should post to the trans endpoint of the given base url', async () => {
      await translateWithScriptShifter('https://scriptshifter.example.edu/', {
        text: 'Polnoe sobranie',
        lang: 'russian',
      });

      const [url, options] = global.fetch.mock.calls[0];

      expect(url).toBe('https://scriptshifter.example.edu/trans');
      expect(options.method).toBe('POST');
      expect(JSON.parse(options.body)).toEqual({
        text: 'Polnoe sobranie',
        lang: 'russian',
        t_dir: 'r2s',
        capitalize: 'no_change',
        options: {},
      });
    });

    it('should pass through the transliteration direction and capitalization', async () => {
      await translateWithScriptShifter(undefined, {
        text: 'Полное собрание',
        lang: 'russian',
        tDir: 's2r',
        capitalize: 'first_word',
      });

      const [url, options] = global.fetch.mock.calls[0];

      expect(url).toBe(`${DEFAULT_SCRIPT_SHIFTER_URL}/trans`);
      expect(JSON.parse(options.body)).toMatchObject({
        t_dir: 's2r',
        capitalize: 'first_word',
      });
    });
  });
});
