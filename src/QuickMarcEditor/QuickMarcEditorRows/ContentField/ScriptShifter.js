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

export const getScriptShifterLanguages = (baseUrl = DEFAULT_SCRIPT_SHIFTER_URL) => {
  return request(`${normalizeBaseUrl(baseUrl)}/languages`);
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
