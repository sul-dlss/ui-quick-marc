export const DEFAULT_SCRIPT_SHIFTER_URL = 'https://bibframe.org/scriptshifter';

// The base url comes from `stripes.config.scriptShifterUrl`, where a trailing slash is
// easy to leave in place. Strip it so the endpoint paths below cannot end up doubled.
const normalizeBaseUrl = (baseUrl) => (baseUrl || DEFAULT_SCRIPT_SHIFTER_URL).replace(/\/+$/, '');

const request = async (url, options) => {
  const response = await fetch(url, options);

  if (!response.ok) {
    throw new Error(`ScriptShifter request to ${url} failed with status ${response.status}`);
  }

  return response.json();
};

// Some languages are declared as an alias of another transliteration table, e.g.
// `{ "tigrinya_ethiopic": { "alias_of": "ethiopic_generic" } }`. Those entries carry
// no `has_r2s`/`has_s2r` of their own, so the supported directions have to be read off
// the table they point at, or the language looks like it supports neither direction.
// The alias id itself stays usable as the `lang` of a /trans request.
const resolveDirections = (languages, langId, seen = new Set()) => {
  const lang = languages[langId];

  if (!lang || seen.has(langId)) {
    return {};
  }

  if (lang.alias_of) {
    seen.add(langId);

    return resolveDirections(languages, lang.alias_of, seen);
  }

  return {
    has_r2s: Boolean(lang.has_r2s),
    has_s2r: Boolean(lang.has_s2r),
  };
};

export const resolveLanguageAliases = (languages) => Object.fromEntries(
  Object.keys(languages).map(langId => [
    langId,
    {
      ...languages[langId],
      ...resolveDirections(languages, langId),
    },
  ]),
);

export const getScriptShifterLanguages = async (baseUrl = DEFAULT_SCRIPT_SHIFTER_URL) => {
  return resolveLanguageAliases(await request(`${normalizeBaseUrl(baseUrl)}/languages`));
};

export const translateWithScriptShifter = (baseUrl = DEFAULT_SCRIPT_SHIFTER_URL, {
  text,
  lang,
  tDir = 'r2s',
  capitalize = 'no_change',
  options = {},
}) => {
  return request(`${normalizeBaseUrl(baseUrl)}/trans`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      text,
      lang,
      t_dir: tDir,
      capitalize,
      options,
    }),
  });
};
