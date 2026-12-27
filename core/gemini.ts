/*
 * ReplySuggestion, a Vencord plugin
 * Copyright (c) 2026 Lance Valoshki
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { AiRequest, ProviderConfig } from "./types";

/*
 * Google Gemini, in the cloud. Google accepts OpenAI-style requests at this address, so the
 * body and the reply have the same shape as for OpenAI.
 */
export const GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions";
const DEFAULT_GEMINI_MODEL = "gemini-3.8-flash";

/** The model box is shared by all providers, so it may still hold the name of another provider's model. */
export function geminiModel(name: string): string {
    const model = name.trim().replace(/^models\//, "");
    return /^(gemini|gemma)/i.test(model) ? model : DEFAULT_GEMINI_MODEL;
}

/** Gemini's hidden thinking counts towards the token limit, so a small limit would leave no room for the reply. */
const MIN_TOKENS = 2048;

export function buildGeminiBody(req: AiRequest, config: ProviderConfig) {
    return {
        model: config.model,
        max_tokens: Math.max(Number(config.maxTokens) || 0, MIN_TOKENS),
        reasoning_effort: "low",
        messages: [{ role: "system", content: req.system }, ...req.messages]
    };
}

export function buildGeminiHeaders(config: ProviderConfig): Record<string, string> {
    const key = config.apiKey.trim();
    if (!key) throw new Error("no API key is set in the plugin settings");
    return { "Content-Type": "application/json", Authorization: `Bearer ${key}` };
}

export function parseGeminiResponse(json: any): string {
    const choice = json?.choices?.[0];
    const content = choice?.message?.content;
    if (typeof content === "string" && content.trim()) return content.trim();
    throw new Error(choice?.finish_reason === "length"
        ? "Gemini ran out of tokens before replying. Raise the maximum tokens in the plugin settings"
        : `Gemini returned no text${choice?.finish_reason ? ` (${choice.finish_reason})` : ""}`);
}
