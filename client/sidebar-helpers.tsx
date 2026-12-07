import type { PluginSidebarViewProps } from "@getpaseo/plugin/client";
import { useEffect, useState } from "react";
import { Text, View } from "react-native";

export type StatusTone = "danger" | "warning" | "info" | "success" | "muted";

export const TONE_PRIORITY: Readonly<Record<StatusTone, number>> = {
  danger: 5,
  warning: 4,
  info: 3,
  success: 2,
  muted: 1,
};

export interface AgentToneInput {
  readonly status: "initializing" | "idle" | "running" | "error" | "closed";
  readonly requiresAttention: boolean;
  readonly attentionReason: "finished" | "error" | "permission" | null;
  readonly backgroundWork: { readonly count: number };
}

/**
 * True only when an agent is genuinely executing a turn, running background work,
 * or blocked on user permission. Deliberately excludes `initializing` so persisted
 * agents resuming in the background do not flash as "running".
 */
export function isAgentRunningOrWaiting(agent: AgentToneInput): boolean {
  return (
    agent.status === "running" ||
    agent.backgroundWork.count > 0 ||
    (agent.requiresAttention && agent.attentionReason === "permission")
  );
}

export function getAgentTone(agent: AgentToneInput): StatusTone {
  if (agent.status === "error" || agent.attentionReason === "error") {
    return "danger";
  }
  if (agent.requiresAttention && agent.attentionReason === "permission") {
    return "warning";
  }
  if (agent.status === "running" || agent.backgroundWork.count > 0) {
    return "info";
  }
  if (agent.requiresAttention && agent.attentionReason === "finished") {
    return "success";
  }
  return "muted";
}

export function getAgentActivityPriority(agent: AgentToneInput): number {
  if (agent.requiresAttention && agent.attentionReason === "permission") return 3;
  if (agent.status === "running") return 2;
  if (agent.backgroundWork.count > 0) return 1;
  return 0;
}

export function getToneColor(
  tone: StatusTone,
  colors: PluginSidebarViewProps["theme"]["colors"],
): string | null {
  switch (tone) {
    case "danger":
      return colors.statusDanger;
    case "warning":
      return colors.statusWarning;
    case "info":
      return colors.accent;
    case "success":
      return colors.statusSuccess;
    case "muted":
      return null;
  }
}

export function getWorkspaceDotColor(
  indicator: "needs_input" | "failed" | "running" | "attention" | "done",
  colors: PluginSidebarViewProps["theme"]["colors"],
): { color: string; opacity: number } {
  switch (indicator) {
    case "failed":
      return { color: colors.statusDanger, opacity: 1 };
    case "needs_input":
      return { color: colors.statusWarning, opacity: 1 };
    case "running":
      return { color: colors.accent, opacity: 1 };
    case "attention":
      return { color: colors.statusSuccess, opacity: 1 };
    case "done":
      return { color: colors.foregroundMuted, opacity: 0.35 };
  }
}

function getWorkspaceActiveBoost(
  indicator?: "needs_input" | "failed" | "running" | "attention" | "done",
): number {
  if (indicator === "needs_input") return 2;
  if (indicator === "running") return 1;
  return 0;
}

export function compareWorkspaceRecency(
  left: {
    readonly indicator?: "needs_input" | "failed" | "running" | "attention" | "done";
    readonly lastPromptAt: string | null;
    readonly createdAt: string | null;
    readonly name: string;
  },
  right: {
    readonly indicator?: "needs_input" | "failed" | "running" | "attention" | "done";
    readonly lastPromptAt: string | null;
    readonly createdAt: string | null;
    readonly name: string;
  },
): number {
  const boostDiff =
    getWorkspaceActiveBoost(right.indicator) - getWorkspaceActiveBoost(left.indicator);
  if (boostDiff !== 0) return boostDiff;

  const leftTime = left.lastPromptAt ?? left.createdAt ?? "";
  const rightTime = right.lastPromptAt ?? right.createdAt ?? "";
  if (leftTime !== rightTime) {
    return rightTime.localeCompare(leftTime);
  }
  return left.name.localeCompare(right.name);
}

export function formatRelativeTime(iso: string | null | undefined, nowMs: number, justNow: string): string | null {
  if (!iso) return null;
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return null;
  const diffSec = Math.max(0, Math.floor((nowMs - parsed) / 1000));
  if (diffSec < 60) return justNow;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour}h`;
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay < 30) return `${diffDay}d`;
  const diffMonth = Math.floor(diffDay / 30);
  if (diffMonth < 12) return `${diffMonth}mo`;
  return `${Math.floor(diffMonth / 12)}y`;
}

export function useMinuteClock(enabled: boolean): number {
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    if (!enabled) return;
    setNowMs(Date.now());
    const id = setInterval(() => {
      setNowMs(Date.now());
    }, 60_000);
    return () => clearInterval(id);
  }, [enabled]);
  return nowMs;
}

/** Lightweight zero-CPU static status dot (avoids 60fps JS animation loops). */
export function StatusDot({
  size,
  color,
  opacity = 1,
}: {
  size: number;
  color: string;
  opacity?: number;
}) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: color,
        opacity,
        flexShrink: 0,
      }}
    />
  );
}

export function SectionDivider({ color }: { color: string }) {
  return (
    <View
      style={{
        height: 1,
        backgroundColor: color,
        marginHorizontal: 12,
        marginTop: 10,
        marginBottom: 6,
      }}
    />
  );
}

export function StatusPill({
  label,
  color,
  backgroundColor,
}: {
  label: string;
  color: string;
  backgroundColor: string;
}) {
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 4,
        paddingHorizontal: 6,
        paddingVertical: 2,
        borderRadius: 999,
        backgroundColor,
        flexShrink: 0,
      }}
    >
      <StatusDot size={6} color={color} />
      <Text
        numberOfLines={1}
        style={{
          color,
          fontSize: 11,
          lineHeight: 14,
          fontWeight: "600",
        }}
      >
        {label}
      </Text>
    </View>
  );
}
