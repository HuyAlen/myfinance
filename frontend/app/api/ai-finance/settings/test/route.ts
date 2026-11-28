import { NextResponse } from "next/server";
import { requireAIUser } from "@/src/services/finance/ai-agent/server/aiServerAuth";
import {
  getAISettings,
  resolveStoredAIKey,
  updateAIConnectionStatus,
} from "@/src/services/finance/ai-agent/server/aiSettingsRepository";

export const runtime = "nodejs";
import { probeOpenAIConnection } from "@/src/services/finance/ai-agent/server/aiOpenAITransport.server";

export async function POST(request: Request) {
  try {
    const { supabase, user } = await requireAIUser(request);
    const { settings } = await getAISettings(supabase, user.id);

    if (settings.provider === "local") {
      await updateAIConnectionStatus(supabase, user.id, {
        status: "connected",
        latencyMs: 0,
        error: null,
      });
      return NextResponse.json({
        success: true,
        provider: "local",
        latencyMs: 0,
      });
    }

    const apiKey = await resolveStoredAIKey(supabase, user.id);
    if (!apiKey) {
      return NextResponse.json(
        { error: "AI_API_KEY_MISSING" },
        { status: 400 },
      );
    }

    const startedAt = Date.now();
    const response = await probeOpenAIConnection(apiKey, settings.model);

    const latencyMs = Date.now() - startedAt;

    if (!response.ok) {
      const status =
        response.status === 401 || response.status === 403
          ? "invalid"
          : "error";
      await updateAIConnectionStatus(supabase, user.id, {
        status,
        latencyMs,
        error: `AI_PROVIDER_HTTP_${response.status}`,
      });
      return NextResponse.json(
        { error: `OpenAI request failed (${response.status}).` },
        { status: response.status },
      );
    }

    await updateAIConnectionStatus(supabase, user.id, {
      status: "connected",
      latencyMs,
      error: null,
    });

    return NextResponse.json({
      success: true,
      provider: "openai",
      model: settings.model,
      latencyMs,
    });
  } catch (error) {
    const status =
      error instanceof Error && error.message === "UNAUTHORIZED" ? 401 : 500;
    return NextResponse.json(
      {
        error: status === 401 ? "UNAUTHORIZED" : "AI_CONNECTION_TEST_FAILED",
      },
      { status },
    );
  }
}
