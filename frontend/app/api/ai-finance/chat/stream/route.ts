import { sealExternalFinanceTurn } from "@/src/services/finance/ai-agent/server/aiPrivacyHistory.server";
import { AI_PRIVACY_BLOCKED, AI_PRIVACY_LOCAL_REASON, assertFinanceEgress, financeConsentRevision, isAIPrivacyBlocked, publicAIError } from "@/src/services/finance/ai-agent/server/aiPrivacyPolicy.server";
import { NextResponse } from "next/server";

import { assertAIPersonalFinanceWorkspace, isAIWorkspaceBlocked } from "@/src/services/finance/ai-agent/server/aiWorkspacePolicy.server";
import { requireAIUser } from "@/src/services/finance/ai-agent/server/aiServerAuth";
import {
  getAISettings,
  resolveStoredAIKey,
} from "@/src/services/finance/ai-agent/server/aiSettingsRepository";
import { buildServerFinanceContext } from "@/src/services/finance/ai-agent/server/aiFinanceContext.server";
import {
  buildLocalFinanceAnswer,
  type ConversationMessage,
} from "@/src/services/finance/ai-agent/server/aiProviderRuntime.server";
import {
  buildConversationTitle,
  createAIConversation,
  saveAIMessage,
  listExternalAIHistory,
} from "@/src/services/finance/ai-agent/server/aiConversationRepository";
import { recordAIUsage } from "@/src/services/finance/ai-agent/server/aiUsageRepository";
import { runAIFinanceDynamicPlanner } from "@/src/services/finance/ai-agent/planner/aiDynamicPlanner.server";
import { toAIFinancePlannerResponse } from "@/src/services/finance/ai-agent/planner/aiPlannerResponse.server";
import { buildAIFinanceRelevantContext } from "@/src/services/finance/ai-agent/context/aiRelevantContext.server";
import { buildContextAwarePlannerQuestion } from "@/src/services/finance/ai-agent/context/aiContextPrompt.server";
import {
  buildPendingActionContinuationContext,
  pendingActionContinuationAnswer,
  resolveAIPendingActionContinuation,
} from "@/src/services/finance/ai-agent/pending-action";

export const runtime = "nodejs";

function privateJson(body: unknown, init?: ResponseInit) {
  const headers = new Headers(init?.headers);
  headers.set("Cache-Control", "private, no-store");
  return NextResponse.json(body, { ...init, headers });
}

type StreamRequestPayload = {
  question?: unknown;
  conversationId?: unknown;
  debug?: unknown;
};

function encodeSse(payload: unknown) {
  return `data: ${JSON.stringify(payload)}\n\n`;
}

function buildAgentQuestion(
  question: string,
  conversation: ConversationMessage[],
) {
  if (conversation.length === 0) return question;

  const history = conversation
    .map((item) => `${item.role.toUpperCase()}: ${item.content}`)
    .join("\n");

  return [
    "RECENT_CONVERSATION:",
    history,
    "",
    "CURRENT_USER_QUESTION:",
    question,
  ].join("\n");
}

function splitAnswer(answer: string) {
  return answer.match(/.{1,12}(?:\s|$)|\n/g) ?? [answer];
}

function sleep(ms: number) {
  return new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });
}

async function ensureConversation(input: {
  supabase: Awaited<ReturnType<typeof requireAIUser>>["supabase"];
  userId: string;
  conversationId?: string;
  question: string;
}) {
  if (input.conversationId) {
    return input.conversationId;
  }

  const created = await createAIConversation(
    input.supabase,
    input.userId,
    buildConversationTitle(input.question),
  );

  return created.id;
}

function streamCompletedResult(result: Record<string, unknown>) {
  const encoder = new TextEncoder();
  const answer = typeof result.answer === "string" ? result.answer : "";

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      if (result.plannerDebug) {
        controller.enqueue(
          encoder.encode(
            encodeSse({
              type: "planner_meta",
              debug: result.plannerDebug,
            }),
          ),
        );
      }

      for (const chunk of splitAnswer(answer)) {
        controller.enqueue(
          encoder.encode(
            encodeSse({
              type: "delta",
              content: chunk,
            }),
          ),
        );

        await sleep(32);
      }

      controller.enqueue(
        encoder.encode(
          encodeSse({
            type: "meta",
            response: result,
          }),
        ),
      );

      controller.close();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "private, no-store, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}

export async function POST(request: Request) {
  const startedAt = Date.now();

  try {
    const { supabase, user } = await requireAIUser(request);
    await assertAIPersonalFinanceWorkspace({ userId: user.id, supabase });
    const payload = (await request.json()) as StreamRequestPayload;
    const debugEnabled = process.env.NODE_ENV === "development" && payload.debug === true;

    const question =
      typeof payload.question === "string" ? payload.question.trim() : "";

    if (!question) {
      return privateJson(
        { error: "Question is required." },
        { status: 400 },
      );
    }

    if (question.length > 6000) {
      return privateJson(
        { error: "Question is too long." },
        { status: 400 },
      );
    }

    const conversationId =
      typeof payload.conversationId === "string" &&
      payload.conversationId.trim()
        ? payload.conversationId.trim()
        : undefined;

    const { row, settings } = await getAISettings(supabase, user.id);
    const consentRevision = financeConsentRevision(row);
    const privacyLocal = settings.provider === "openai" && !consentRevision;
    if (privacyLocal && !settings.fallbackLocal) {
      return privateJson({ error: AI_PRIVACY_BLOCKED }, { status: 403 });
    }
    // Ignore any conversation supplied by legacy clients. Only trusted,
    // previously successful turns from the current consent revision can leave.
    const conversation = consentRevision && conversationId
      ? await listExternalAIHistory(supabase, user.id, conversationId, consentRevision)
      : [];

    const activeConversationId = await ensureConversation({
      supabase,
      userId: user.id,
      conversationId,
      question,
    });

    const storedQuestion = await saveAIMessage({
      supabase,
      userId: user.id,
      conversationId: activeConversationId,
      role: "user",
      content: question,
      status: "completed",
      metadata: consentRevision ? { privacyHistoryRevision: consentRevision } : null,
    });

    const continuation = await resolveAIPendingActionContinuation({
      context: { userId: user.id, supabase },
      conversationId: activeConversationId,
      question,
      conversation,
    });

    const continuationAnswer = pendingActionContinuationAnswer(continuation);

    if (continuationAnswer && continuation.activeAction) {
      const pendingActions = [
        {
          id: continuation.activeAction.id,
          toolName: continuation.activeAction.tool_name,
          preview: continuation.activeAction.preview,
          status: continuation.activeAction.status,
          expiresAt: continuation.activeAction.expires_at,
        },
      ];

      const deterministicResult = {
        answer: continuationAnswer,
        source: "local" as const,
        model: "pending-action-policy",
        fallbackUsed: false,
        generatedAt: new Date().toISOString(),
        latencyMs: Date.now() - startedAt,
        usage: { promptTokens: 0, completionTokens: 0, totalTokens: 0 },
        conversationId: activeConversationId,
        agentMode: "dynamic_planner" as const,
        plan: null,
        planResults: [],
        pendingActions,
        plannerDebug: debugEnabled
          ? {
              enabled: true as const,
              plannerStatus: "recovered" as const,
              model: "pending-action-policy",
              plannerAttempt: 0,
              selectedTools: [],
              timing: { totalMs: Date.now() - startedAt },
              validationErrors: [],
              retryErrors: [],
              continuation: {
                matched: continuation.matched,
                mode: continuation.mode,
                source: continuation.source,
                actionId: continuation.actionId,
                toolName: continuation.toolName,
                lockTool: continuation.lockTool,
                reason: continuation.reason,
              },
            }
          : undefined,
      };

      await assertAIPersonalFinanceWorkspace({ userId: user.id, supabase });
      await saveAIMessage({
        supabase,
        userId: user.id,
        conversationId: activeConversationId,
        role: "assistant",
        content: continuationAnswer,
        provider: "local",
        model: "pending-action-policy",
        status: "completed",
        metadata: {
          pendingActions,
          continuation: deterministicResult.plannerDebug?.continuation,
        },
      });

      await recordAIUsage({
        supabase,
        userId: user.id,
        conversationId: activeConversationId,
        provider: "local",
        model: "pending-action-policy",
        requestType: "pending_action_continuation",
        latencyMs: deterministicResult.latencyMs,
        status: "completed",
      });

      return streamCompletedResult(deterministicResult);
    }

    const continuationQuestion = buildPendingActionContinuationContext({
      question: buildAgentQuestion(question, conversation),
      directive: continuation,
    });

    if (settings.provider === "local" || !consentRevision) {
      const context = await buildServerFinanceContext(supabase, user.id);
      const result = buildLocalFinanceAnswer(question, context, privacyLocal ? AI_PRIVACY_LOCAL_REASON : undefined);

      await assertAIPersonalFinanceWorkspace({ userId: user.id, supabase });
      await saveAIMessage({
        supabase,
        userId: user.id,
        conversationId: activeConversationId,
        role: "assistant",
        content: result.answer,
        provider: privacyLocal ? "fallback" : "local",
        model: result.model,
        status: "completed",
      });

      await recordAIUsage({
        supabase,
        userId: user.id,
        conversationId: activeConversationId,
        provider: privacyLocal ? "fallback" : "local",
        model: result.model,
        requestType: "dynamic_planner_stream",
        errorCode: privacyLocal ? AI_PRIVACY_BLOCKED : undefined,
        latencyMs: Date.now() - startedAt,
        status: "completed",
      });

      return streamCompletedResult({
        ...result,
        conversationId: activeConversationId,
        agentMode: "local",
        plan: null,
        planResults: [],
        actionForms: [],
        pendingActions: [],
        plannerDebug: debugEnabled
          ? {
              enabled: true,
              plannerStatus: "fallback",
              model: result.model,
              plannerAttempt: 0,
              selectedTools: [],
              timing: { totalMs: Date.now() - startedAt },
              validationErrors: [],
              retryErrors: [],
              fallbackReason: privacyLocal ? AI_PRIVACY_BLOCKED : "Local provider is active.",
            }
          : undefined,
      });
    }

    const apiKey = await resolveStoredAIKey(supabase, user.id);

    if (!apiKey) {
      if (!settings.fallbackLocal) return privateJson({ error: "AI_API_KEY_MISSING" }, { status: 400 });
      const context = await buildServerFinanceContext(supabase, user.id);
      const result = buildLocalFinanceAnswer(
        question,
        context,
        "Chưa cấu hình OpenAI API Key; đã dùng Local AI.",
      );

      await assertAIPersonalFinanceWorkspace({ userId: user.id, supabase });
      await saveAIMessage({
        supabase,
        userId: user.id,
        conversationId: activeConversationId,
        role: "assistant",
        content: result.answer,
        provider: "fallback",
        model: result.model,
        status: "completed",
        metadata: {
          fallbackReason: result.fallbackReason,
        },
      });

      await recordAIUsage({
        supabase,
        userId: user.id,
        conversationId: activeConversationId,
        provider: "fallback",
        model: result.model,
        requestType: "dynamic_planner_stream",
        latencyMs: Date.now() - startedAt,
        status: "completed",
        errorCode: "AI_API_KEY_MISSING",
      });

      return streamCompletedResult({
        ...result,
        conversationId: activeConversationId,
        agentMode: "local",
        plan: null,
        planResults: [],
        actionForms: [],
        pendingActions: [],
        plannerDebug: debugEnabled
          ? {
              enabled: true,
              plannerStatus: "fallback",
              model: result.model,
              plannerAttempt: 0,
              selectedTools: [],
              timing: { totalMs: Date.now() - startedAt },
              validationErrors: [],
              retryErrors: [],
              fallbackReason: "OpenAI API key is not configured.",
            }
          : undefined,
      });
    }

    try {
      await assertFinanceEgress({ userId: user.id, supabase, consentRevision });
      const relevantContext = await buildAIFinanceRelevantContext({
        context: {
          userId: user.id,
          supabase,
        },
        question: continuationQuestion,
      });

      const planningContext = buildContextAwarePlannerQuestion({
        question: continuationQuestion,
        context: relevantContext,
      });

      const plannerResult = await runAIFinanceDynamicPlanner({
        apiKey,
        consentRevision,
        model: settings.model,
        question: continuationQuestion,
        planningContext,
        context: {
          userId: user.id,
          supabase,
        },
        conversationId: activeConversationId,
        temperature: settings.temperature,
        maxOutputTokens: settings.maxTokens,
        debug: debugEnabled,
        debugIntent: [
          relevantContext.intent.action,
          relevantContext.capabilityResolution.primary,
          ...relevantContext.dataRequirement.capabilities,
        ].join(":"),
        reasoningCapabilities: relevantContext.dataRequirement.capabilities,
        reasoningOperations: relevantContext.dataRequirement.operations,
        continuation,
      });

      const plannerResponse = toAIFinancePlannerResponse(plannerResult);

      const plannerInputTokens = plannerResult.plannerUsage?.inputTokens ?? 0;
      const plannerOutputTokens = plannerResult.plannerUsage?.outputTokens ?? 0;
      const synthesisInputTokens =
        plannerResult.synthesisUsage?.inputTokens ?? 0;
      const synthesisOutputTokens =
        plannerResult.synthesisUsage?.outputTokens ?? 0;

      const inputTokens = plannerInputTokens + synthesisInputTokens;
      const outputTokens = plannerOutputTokens + synthesisOutputTokens;
      const totalTokens = inputTokens + outputTokens;

      const result = {
        answer: plannerResponse.answer,
        source: "openai" as const,
        model: settings.model,
        fallbackUsed: false,
        generatedAt: new Date().toISOString(),
        latencyMs: Date.now() - startedAt,
        usage: {
          promptTokens: inputTokens,
          completionTokens: outputTokens,
          totalTokens,
        },
        conversationId: activeConversationId,
        agentMode: plannerResponse.agentMode,
        plan: plannerResponse.plan,
        planResults: plannerResponse.planResults,
        actionForms: plannerResponse.actionForms,
        pendingActions: plannerResponse.pendingActions,
        reasoning: plannerResponse.reasoning,
        plannerDebug: plannerResponse.plannerDebug,
        context: {
          intent: relevantContext.intent,
          capabilityResolution: relevantContext.capabilityResolution,
          dataRequirement: relevantContext.dataRequirement,
          diagnostics: relevantContext.diagnostics,
        },
      };

      await assertAIPersonalFinanceWorkspace({ userId: user.id, supabase });
      await saveAIMessage({
        supabase,
        userId: user.id,
        conversationId: activeConversationId,
        role: "assistant",
        content: result.answer,
        provider: "openai",
        model: settings.model,
        status: "completed",
        metadata: {
          privacyHistoryRevision: consentRevision,
          privacyUserMessageId: storedQuestion.id,
          privacyHistorySeal: sealExternalFinanceTurn({
            userId: user.id, conversationId: activeConversationId,
            consentRevision, userMessageId: storedQuestion.id,
            question, answer: result.answer,
          }),
          agentMode: result.agentMode,
          actionForms: result.actionForms,
          pendingActions: result.pendingActions,
          usage: result.usage,
        },
      });

      await recordAIUsage({
        supabase,
        userId: user.id,
        conversationId: activeConversationId,
        provider: "openai",
        model: settings.model,
        requestType: "dynamic_planner_stream",
        inputTokens,
        outputTokens,
        totalTokens,
        latencyMs: result.latencyMs,
        status: "completed",
      });

      return streamCompletedResult(result);
    } catch (error) {
      if (isAIWorkspaceBlocked(error)) throw error;
      await assertAIPersonalFinanceWorkspace({ userId: user.id, supabase });
      if (!settings.fallbackLocal) {
        await recordAIUsage({
          supabase,
          userId: user.id,
          conversationId: activeConversationId,
          provider: "openai",
          model: settings.model,
          requestType: "dynamic_planner_stream",
          latencyMs: Date.now() - startedAt,
          status: "error",
          errorCode: isAIPrivacyBlocked(error) ? AI_PRIVACY_BLOCKED : "AI_AGENT_FAILED",
        });

        throw error;
      }

      const reason = isAIPrivacyBlocked(error)
        ? AI_PRIVACY_LOCAL_REASON
        : "OpenAI không phản hồi; đã dùng AI cục bộ.";

      const context = await buildServerFinanceContext(supabase, user.id);
      const result = buildLocalFinanceAnswer(question, context, reason);

      await assertAIPersonalFinanceWorkspace({ userId: user.id, supabase });
      await saveAIMessage({
        supabase,
        userId: user.id,
        conversationId: activeConversationId,
        role: "assistant",
        content: result.answer,
        provider: "fallback",
        model: result.model,
        status: "completed",
        metadata: {
          fallbackReason: reason,
        },
      });

      await recordAIUsage({
        supabase,
        userId: user.id,
        conversationId: activeConversationId,
        provider: "fallback",
        model: result.model,
        requestType: "dynamic_planner_stream",
        latencyMs: Date.now() - startedAt,
        status: "completed",
        errorCode: isAIPrivacyBlocked(error) ? AI_PRIVACY_BLOCKED : "AI_AGENT_FALLBACK",
      });

      return streamCompletedResult({
        ...result,
        conversationId: activeConversationId,
        agentMode: "local",
        plan: null,
        planResults: [],
        actionForms: [],
        pendingActions: [],
        plannerDebug: debugEnabled
          ? {
              enabled: true,
              plannerStatus: "fallback",
              model: result.model,
              plannerAttempt:
                typeof (
                  error as { plannerDebugFailure?: { plannerAttempt?: number } }
                ).plannerDebugFailure?.plannerAttempt === "number"
                  ? (
                      error as {
                        plannerDebugFailure: { plannerAttempt: number };
                      }
                    ).plannerDebugFailure.plannerAttempt
                  : 0,
              selectedTools: [],
              timing: {
                totalMs: Date.now() - startedAt,
                planningMs: (
                  error as { plannerDebugFailure?: { planningMs?: number } }
                ).plannerDebugFailure?.planningMs,
              },
              validationErrors:
                (
                  error as {
                    plannerDebugFailure?: { validationErrors?: string[] };
                  }
                ).plannerDebugFailure?.validationErrors ?? [],
              retryErrors:
                (error as { plannerDebugFailure?: { retryErrors?: string[] } })
                  .plannerDebugFailure?.retryErrors ?? [],
              fallbackReason: reason.slice(0, 300),
            }
          : undefined,
      });
    }
  } catch (error) {
    const status =
      error instanceof Error && error.message === "UNAUTHORIZED" ? 401 :
        error instanceof Error && error.message === "CONVERSATION_NOT_FOUND" ? 404 :
        isAIPrivacyBlocked(error) || isAIWorkspaceBlocked(error) ? 403 : 500;

    return privateJson(
      {
        error: publicAIError(error),
      },
      { status },
    );
  }
}
