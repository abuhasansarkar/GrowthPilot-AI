// The one OpenAI model that GrowthPilot uses. Checked on 2027-01-01:
// https://developers.openai.com/api/docs/models/gpt-6-luna
export const model = "gpt-6-luna";
// Thinking counts as output. Without it the limits on each answer stay exact.
export const reasoning = { effort: "none" } as const;
// USD for a million tokens, before any discount.
const price = { input: 0.1, output: 0.5 };
export const modelCost = (input: number, output: number) =>
  (input * price.input + output * price.output) / 1e6;
