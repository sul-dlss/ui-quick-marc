import {
  DEFAULT_SCRIPT_SHIFTER_URL,
  getScriptShifterLanguages,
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
