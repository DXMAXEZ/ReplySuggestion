/*
 * Vencord, a Discord client mod
 * Copyright (c) 2025 Vendicated and contributors
 * Based on AIAutoReply by Nitro70 (https://github.com/Nitro70/AIAutoReply)
 * Modified by Lance Valoshki, 2026
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { anthropicUrl, buildAnthropicBody, buildAnthropicHeaders, parseAnthropicResponse } from "./anthropic";
import { buildGeminiBody, buildGeminiHeaders, GEMINI_URL, parseGeminiResponse } from "./gemini";
import { buildOpenAIBody, buildOpenAIHeaders, openAIUrl, parseOpenAIResponse } from "./openai";
import { stripReasoning, stripWrappingQuotes } from "./sanitize";
import { AiRequest, ProviderConfig } from "./types";

export interface PostResult {
    ok: boolean;
    status: number;
    text: string;
}

/** Transport function — injected so dispatch logic stays testable. */
export type PostFn = (url: string, headers: Record<string, string>, body: string) => Promise<PostResult>;

/** The provider's own explanation, without the JSON around it. Google wraps it in a list. */
function providerError(text: string): string {
    try {
        const json = JSON.parse(text);
        const message = (Array.isArray(json) ? json[0] : json)?.error?.message;
        if (typeof message === "string") return message.slice(0, 200);
    } catch { /* not JSON */ }
    return text.slice(0, 200);
}

/** Build the request for the configured provider, send it, and parse the reply. */
export async function chat(req: AiRequest, config: ProviderConfig, post: PostFn): Promise<string> {
    let url: string;
    let headers: Record<string, string>;
    let body: unknown;
    let parse: (json: any) => string;

    if (config.provider === "anthropic") {
        url = anthropicUrl(config);
        headers = buildAnthropicHeaders(config);
        body = buildAnthropicBody(req, config);
        parse = parseAnthropicResponse;
    } else if (config.provider === "gemini") {
        url = GEMINI_URL;
        headers = buildGeminiHeaders(config);
        body = buildGeminiBody(req, config);
        parse = parseGeminiResponse;
    } else {
        url = openAIUrl(config);
        headers = buildOpenAIHeaders(config);
        body = buildOpenAIBody(req, config);
        parse = parseOpenAIResponse;
    }

    const res = await post(url, headers, JSON.stringify(body));
    if (!res.ok) throw new Error(`AI request failed: ${res.status} ${providerError(res.text)}`);
    // Strip chain-of-thought a reasoning model emits, then any quotes wrapping the reply.
    return stripWrappingQuotes(stripReasoning(parse(JSON.parse(res.text))));
}
