// Optional. Uses the person's own free Gemini key, straight from their browser to Google.
const API = 'https://generativelanguage.googleapis.com/v1beta';
const KEY = 'rc.geminiKey';
export const getKey = () => { try { return localStorage.getItem(KEY) ?? ''; } catch { return ''; } };
export const setKey = k => { try { k ? localStorage.setItem(KEY, k.trim()) : localStorage.removeItem(KEY); } catch { /* private window: the key lasts for this page only */ } };
let model = null;

async function call(path, key, body) {
  const res = await fetch(`${API}/${path}`, { method: body ? 'POST' : 'GET', headers: { 'x-goog-api-key': key, ...(body && { 'content-type': 'application/json' }) }, body: body && JSON.stringify(body) }).catch(() => { throw new Error('Could not reach Google. Check your internet connection.'); });
  if (res.ok) return res.json();
  if (res.status === 429) throw new Error('The free limit is used up for now. Wait a minute and try again.');
  if (res.status === 400 || res.status === 401 || res.status === 403) throw new Error('Google did not accept this key. Check it in the AI settings.');
  throw new Error(`Google returned an error (${res.status}). Try again.`);
}
/** Picks the newest stable Flash model this key can use, so the app does not go stale. */
export function pickModel(list) {
  const ver = n => parseFloat(n.match(/gemini-(\d+(?:\.\d+)?)/)?.[1] ?? 0);
  const ok = list.filter(m => m.supportedGenerationMethods?.includes('generateContent') && /gemini-[\d.]+-flash/.test(m.name) && !/image|tts|audio|live|embed|thinking|computer/i.test(m.name));
  const score = m => ver(m.name) * 10 - (/preview|exp/i.test(m.name) ? 5 : 0) - (/lite/.test(m.name) ? 2 : 0);
  return ok.sort((a, b) => score(b) - score(a))[0]?.name ?? null;
}
const numbers = t => (t.replace(/\[[^\]]*\]/g, '').match(/\d[\d,.]*/g) ?? []).map(n => n.replace(/[,.]+$/, '').replace(/,/g, ''));
/** Figures the AI added that the person never wrote. */
export const inventedNumbers = (before, after) => numbers(after).filter(n => !numbers(before).includes(n));

export async function rewriteBullet(bullet, jobTitle) {
  const key = getKey();
  if (!key) throw new Error('Add your Gemini key first.');
  model ??= pickModel((await call('models?pageSize=200', key)).models ?? []);
  if (!model) throw new Error('This key has no text model available.');
  const prompt = `Rewrite this resume bullet so it is clearer and starts with a strong, accurate verb. Rules: keep every fact as it is. Do not add any number, tool, company, result or responsibility that is not in the text. Do not overstate: if the person helped, do not say they led. If a figure would help, put a short question in square brackets where it should go, for example [how many users?]. At most 30 words each. Give 2 versions.${jobTitle ? ` The person is applying for: ${jobTitle}.` : ''}\n\nBullet: """${bullet}"""`;
  const data = await call(`${model}:generateContent`, key, { contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { temperature: 0.3, responseMimeType: 'application/json', responseSchema: { type: 'ARRAY', items: { type: 'STRING' } } } });
  const raw = data.candidates?.[0]?.content?.parts?.map(p => p.text ?? '').join('') ?? '';
  let list;
  try { list = JSON.parse(raw); } catch { throw new Error('The answer could not be read. Try again.'); }
  const clean = list.filter(s => typeof s === 'string' && s.trim()).map(s => s.trim().replace(/^[•\-*]\s*/, ''));
  const safe = clean.filter(s => !inventedNumbers(bullet, s).length);
  return { versions: safe, blocked: clean.length - safe.length };
}
