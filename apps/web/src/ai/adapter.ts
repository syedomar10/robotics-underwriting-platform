/**
 * Model-agnostic JSON completion. Swap the model with AI_MODEL, or the provider by
 * implementing LlmAdapter. The model only proposes; deterministic code decides.
 */
import { z } from "zod";

export interface JsonTask<T> {
  name: string;
  system: string;
  user: string;
  schema: z.ZodType<T>;
}

export interface LlmAdapter {
  model: string;
  completeJson<T>(task: JsonTask<T>): Promise<{ data: T; model: string }>;
}

export class AiError extends Error {}

export const DEFAULT_MODEL = "deepseek/deepseek-v4.1-flash";
export const DEFAULT_FALLBACKS = ["z-ai/glm-5.3-flash", "qwen/qwen3.8-flash"];

export function openRouterAdapter(options: { apiKey: string; model: string; fallbacks?: string[]; fetchImpl?: typeof fetch; timeoutMs?: number }): LlmAdapter {
  const { apiKey, model, fallbacks = [], fetchImpl = fetch, timeoutMs = 20_000 } = options;

  async function once<T>(task: JsonTask<T>, useModel: string, reasoning: object = { enabled: false }): Promise<{ data: T; model: string }> {
    const response = await fetchImpl("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json", "x-title": "Automation Advisor" },
      signal: AbortSignal.timeout(timeoutMs),
      body: JSON.stringify({
        model: useModel,
        temperature: 0,
        max_tokens: 4000,
        reasoning,
        messages: [
          { role: "system", content: task.system },
          { role: "user", content: task.user },
        ],
        response_format: { type: "json_schema", json_schema: { name: task.name, strict: true, schema: z.toJSONSchema(task.schema) } },
        // Customer data: only providers that support the schema and do not retain prompts for training.
        provider: { require_parameters: true, data_collection: "deny" },
      }),
    });
    if (!response.ok) {
      const detail = (await response.text()).slice(0, 300);
      // Some models cannot switch reasoning off: ask them for as little as possible instead.
      if (response.status === 400 && /reasoning/i.test(detail) && "enabled" in reasoning) return once(task, useModel, { effort: "low" });
      throw new AiError(`${useModel}: HTTP ${response.status} ${detail}`);
    }
    const body = (await response.json()) as { model?: string; choices?: { message?: { content?: string } }[] };
    const content = body.choices?.[0]?.message?.content;
    if (!content) throw new AiError(`${useModel}: empty answer`);
    const text = content.replace(/^\s*```(?:json)?/i, "").replace(/```\s*$/, "");
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      throw new AiError(`${useModel}: answer was not JSON`);
    }
    const parsed = task.schema.safeParse(json);
    if (!parsed.success) throw new AiError(`${useModel}: answer did not match the schema`);
    return { data: parsed.data, model: body.model ?? useModel };
  }

  return {
    model,
    async completeJson(task) {
      const errors: string[] = [];
      for (const candidate of [model, ...fallbacks]) {
        try {
          return await once(task, candidate);
        } catch (error) {
          errors.push(error instanceof Error ? error.message : String(error));
          // A rejected key or empty balance will not improve with another model.
          if (/HTTP (401|402)/.test(errors.at(-1)!)) break;
        }
      }
      throw new AiError(errors.join(" | "));
    },
  };
}

export function getAdapter(): LlmAdapter | undefined {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) return undefined;
  const fallbacks = process.env.AI_FALLBACK_MODELS?.split(",").map((s) => s.trim()).filter(Boolean);
  return openRouterAdapter({ apiKey, model: process.env.AI_MODEL || DEFAULT_MODEL, fallbacks: fallbacks?.length ? fallbacks : DEFAULT_FALLBACKS });
}
