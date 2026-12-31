/* Dollars per million tokens: input, output, cache read. From platform.claude.com/docs/en/about-claude/pricing, checked 2026-12-29.
   Cache writes are 1.25x input (5 minutes) or 2x (1 hour). Fast mode is 2x, US-only 1.1x, web search $0.01 each. */
export const PRICES = {
  'claude-fable-5-2': [8, 40, .2], 'claude-mythos-5-2': [8, 40, .2], 'claude-fable-5-1': [10, 50, .25], 'claude-mythos-5-1': [10, 50, .25], 'claude-fable-5': [10, 50, 1], 'claude-mythos-5': [10, 50, 1],
  'claude-opus-5-6': [4, 20, .2], 'claude-opus-5-5': [4, 20, .2], 'claude-opus-5': [5, 25, .5], 'claude-opus-4-8': [5, 25, .5], 'claude-opus-4-7': [5, 25, .5], 'claude-opus-4-6': [5, 25, .5], 'claude-opus-4-5': [5, 25, .5], 'claude-opus-4-1': [15, 75, 1.5],
  'claude-sonnet-5-6': [2, 10, .1], 'claude-sonnet-5-5': [2, 10, .1], 'claude-sonnet-5': [2, 10, .2], 'claude-sonnet-4-6': [3, 15, .3], 'claude-sonnet-4-5': [3, 15, .3],
  'claude-haiku-5-5': [.1, .5, .01], 'claude-haiku-4-5': [1, 5, .1],
};
const LONG = { 'claude-haiku-5-5': 5 }; // prompts over 100,000 tokens cost this many times more
/* A model that is not listed gets the newest price in its family, and the page says so. */
const priceOf = m => PRICES[m] ?? PRICES[Object.keys(PRICES).find(k => k.split('-')[1] === m.split('-')[1])] ?? PRICES['claude-opus-5-6'];
export function price(r) {
  const [i, o, c] = priceOf(r.model), x = (r.fast ? 2 : 1) * (r.us ? 1.1 : 1) * (r.long ? LONG[r.model] ?? 1 : 1) / 1e6;
  const p = { input: r.input * i * x, output: r.output * o * x, write: (r.write5m * 1.25 + r.write1h * 2) * i * x, read: r.read * c * x, search: r.searches * .01 };
  return { parts: p, cost: p.input + p.output + p.write + p.read + p.search, saved: (r.read * (i - c) - (r.write5m * .25 + r.write1h) * i) * x };
}
/* Prices changed on the page win over the ones above. */
const BUILT_IN = { ...PRICES }; export function usePrices(changed) { for (const k in PRICES) delete PRICES[k]; Object.assign(PRICES, BUILT_IN, changed) }
