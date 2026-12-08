import { RateLimited, type Llm, type LlmUsage, type Tier } from "./llm.js";
import { SYSTEM } from "../tailor/prompts.js";

/** Free Groq key, simple tasks only (question matching, mail sorting). Never used for resumes (design 5). */
export class Groq implements Llm {
  readonly name = "groq";
  usage: LlmUsage = { calls: 0, inputTokens: 0, outputTokens: 0 };

  constructor(private model = "openai/gpt-oss-20b") {}

  async text(prompt: string, _tier: Tier): Promise<string> {
    const key = process.env.GROQ_API_KEY;
    if (!key) throw new Error("GROQ_API_KEY is not set");
    const r = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
      body: JSON.stringify({ model: this.model, temperature: 0, max_tokens: 800, messages: [{ role: "system", content: SYSTEM }, { role: "user", content: prompt }] }),
    });
    if (r.status === 429) throw new RateLimited("groq 429");
    if (!r.ok) throw new Error(`groq HTTP ${r.status}`);
    const j = (await r.json()) as { choices: { message: { content: string } }[]; usage?: { prompt_tokens?: number; completion_tokens?: number } };
    this.usage.calls++;
    this.usage.inputTokens += j.usage?.prompt_tokens ?? 0;
    this.usage.outputTokens += j.usage?.completion_tokens ?? 0;
    return j.choices[0]?.message.content ?? "";
  }
}
