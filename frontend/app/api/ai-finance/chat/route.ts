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

type ChatRequestPayload = {
  question?: unknown;
  conversationId?: unknown;
};

function statusForError(error: unknown) {
  const message = error instanceof Error ? error.message : "";

  if (message === "UNAUTHORIZED") return 401;
  if (message === "CONVERSATION_NOT_FOUND") return 404;
  if (isAIPrivacyBlocked(error) || isAIWorkspaceBlocked(error)) return 403;
  if (message === "SUPABASE_SERVER_CONFIG_MISSING") return 500;

  return 500;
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

export async function POST(request: Request) {
  const startedAt = Date.now();

  try {
    const { supabase, user } = await requireAIUser(request);
    await assertAIPersonalFinanceWorkspace({ userId: user.id, supabase });
    const payload = (await request.json()) as ChatRequestPayload;
    const debugEnabled = process.env.NODE_ENV === "development";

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

      return privateJson(deterministicResult);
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
        requestType: "dynamic_planner_chat",
        errorCode: privacyLocal ? AI_PRIVACY_BLOCKED : undefined,
        latencyMs: Date.now() - startedAt,
        status: "completed",
      });

      return privateJson({
        ...result,
        conversationId: activeConversationId,
        agentMode: "local",
        plan: null,
        planResults: [],
        actionForms: [],
        pendingActions: [],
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
        requestType: "dynamic_planner_chat",
        latencyMs: Date.now() - startedAt,
        status: "completed",
        errorCode: "AI_API_KEY_MISSING",
      });

      return privateJson({
        ...result,
        conversationId: activeConversationId,
        agentMode: "local",
        plan: null,
        planResults: [],
        actionForms: [],
        pendingActions: [],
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
        context: {
          intent: relevantContext.intent,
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
        requestType: "dynamic_planner_chat",
        inputTokens,
        outputTokens,
        totalTokens,
        latencyMs: result.latencyMs,
        status: "completed",
      });

      return privateJson(result);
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
          requestType: "dynamic_planner_chat",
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
        requestType: "dynamic_planner_chat",
        latencyMs: Date.now() - startedAt,
        status: "completed",
        errorCode: isAIPrivacyBlocked(error) ? AI_PRIVACY_BLOCKED : "AI_AGENT_FALLBACK",
      });

      return privateJson({
        ...result,
        conversationId: activeConversationId,
        agentMode: "local",
        plan: null,
        planResults: [],
        actionForms: [],
        pendingActions: [],
      });
    }
  } catch (error) {
    return privateJson(
      {
        error: publicAIError(error),
      },
      { status: statusForError(error) },
    );
  }
}
