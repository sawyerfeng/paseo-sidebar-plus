import {
  useAgent,
  useAgents,
  useHosts,
  usePaseo,
  useProject,
  useProjects,
  useSettings,
  useTerminal,
  useTerminals,
  useTranslation,
  useWorkspace,
  useWorkspaces,
  type AgentRef,
  type PluginSidebarViewProps,
  type ProjectRef,
  type TerminalRef,
  type WorkspaceRef,
} from "@getpaseo/plugin/client";
import { Icon, TextInput, useToast } from "@getpaseo/plugin/client/ui";
import { Component, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import {
  DEFAULT_PREFERENCES,
  DEFAULT_SIDEBAR_LAYOUT,
  displayPreferences,
  sidebarLayoutSettings,
  type Preferences,
} from "../shared/preferences";
import { getProviderVisual, getTerminalIcon } from "./icons";
import { messages } from "./messages";
import {
  compareWorkspaceRecency,
  formatRelativeTime,
  getAgentActivityPriority,
  getAgentTone,
  getToneColor,
  getWorkspaceDotColor,
  isAgentRunningOrWaiting,
  SectionDivider,
  StatusDot,
  StatusPill,
  TONE_PRIORITY,
  useMinuteClock,
  type StatusTone,
} from "./sidebar-helpers";

const EMPTY_TERMINAL_REFS: readonly TerminalRef[] = [];

// In-memory map of workspaceKey -> activity stamp when user viewed/dismissed its
// "Finished" indicator. Zero disk I/O and instant synchronous updates.
const viewedFinishedStamps = new Map<string, string>();

// ---------------------------------------------------------------------------
// The Running section includes active turns, pending approvals, and background work
// ---------------------------------------------------------------------------

function RunningAgentWorkspaceMeta({
  workspaceRef,
  timeText,
  color,
}: {
  workspaceRef: WorkspaceRef;
  timeText: string | null;
  color: string;
}) {
  const info = useWorkspace(workspaceRef, (workspace) => ({
    projectDisplayName: workspace.projectDisplayName,
    title: workspace.title,
    name: workspace.name,
  }));

  if (!info) return null;

  const workspaceTitle = info.title?.trim() || info.name;
  const baseLabel =
    workspaceTitle && workspaceTitle !== info.projectDisplayName
      ? `${info.projectDisplayName} · ${workspaceTitle}`
      : info.projectDisplayName;

  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        marginTop: 2,
      }}
    >
      <Text
        numberOfLines={1}
        style={{
          flex: 1,
          color,
          fontSize: 12,
          lineHeight: 16,
        }}
      >
        {baseLabel}
      </Text>
      {timeText ? (
        <Text
          style={{
            color,
            fontSize: 11,
            lineHeight: 15,
            opacity: 0.85,
            flexShrink: 0,
          }}
        >
          {timeText}
        </Text>
      ) : null}
    </View>
  );
}

function RunningAgentCard({
  agentRef,
  view,
  prefs,
  nowMs,
}: {
  agentRef: AgentRef;
  view: PluginSidebarViewProps;
  prefs: Preferences;
  nowMs: number;
}) {
  const { t } = useTranslation(messages);
  const info = useAgent(agentRef, (agent) => ({
    provider: agent.provider,
    title: agent.title,
    status: agent.status,
    requiresAttention: agent.requiresAttention,
    attentionReason: agent.attentionReason,
    backgroundCount: agent.backgroundWork.count,
    lastActivityAt: agent.lastActivityAt,
    workspace: agent.workspace,
  }));

  const onPress = useCallback(() => {
    view.navigation.openAgent(agentRef);
  }, [view.navigation, agentRef]);

  if (!info) return null;

  const { colors } = view.theme;
  const visual = getProviderVisual(info.provider, prefs.colorIcons);
  const isActive = view.active.agent?.key === agentRef.key;
  const isPermission = info.requiresAttention && info.attentionReason === "permission";
  const isBackgroundOnly =
    info.status !== "running" && !isPermission && info.backgroundCount > 0;

  const badgeColor = isPermission ? colors.statusWarning : colors.accent;
  const badgeText = isPermission
    ? t("awaitingApproval")
    : isBackgroundOnly
      ? t("backgroundCount", { count: info.backgroundCount })
      : t("running");
  const displayTitle = info.title?.trim() || t("conversationTitle", { provider: visual.label });
  const timeText = prefs.showRelativeTime
    ? formatRelativeTime(info.lastActivityAt, nowMs, t("justNow"))
    : null;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t("openProviderConversation", { provider: visual.label, title: displayTitle })}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "stretch",
        marginHorizontal: 8,
        marginVertical: 3,
        borderRadius: 10,
        backgroundColor: isActive ? colors.surface2 : colors.surface1,
        borderWidth: 1,
        borderColor: isActive ? colors.accent : colors.border,
        overflow: "hidden",
        opacity: pressed ? 0.72 : 1,
      })}
    >
      <View style={{ width: 3, backgroundColor: badgeColor }} />
      <View
        style={{
          flex: 1,
          paddingHorizontal: 10,
          paddingVertical: view.layout.compact ? 9 : 8,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
          <Icon icon={visual.icon} size={16} color={badgeColor} />
          <Text
            numberOfLines={1}
            style={{
              flex: 1,
              color: colors.foreground,
              fontSize: 13.5,
              lineHeight: 19,
              fontWeight: isActive ? "600" : "500",
            }}
          >
            {displayTitle}
          </Text>
          <StatusPill
            label={badgeText}
            color={badgeColor}
            backgroundColor={isActive ? colors.surface0 : colors.surface2}
          />
        </View>
        <View style={{ marginLeft: 23 }}>
          <RunningAgentWorkspaceMeta
            workspaceRef={info.workspace}
            timeText={timeText}
            color={colors.foregroundMuted}
          />
        </View>
      </View>
    </Pressable>
  );
}

// ---------------------------------------------------------------------------
// Expanded conversation & terminal detail rows inside a WorkspaceCard
// ---------------------------------------------------------------------------

function ExpandedAgentDetailRow({
  agentRef,
  view,
  prefs,
  nowMs,
  onSelectInWorkspace,
}: {
  agentRef: AgentRef;
  view: PluginSidebarViewProps;
  prefs: Preferences;
  nowMs: number;
  onSelectInWorkspace: () => void;
}) {
  const { t } = useTranslation(messages);
  const info = useAgent(agentRef, (agent) => ({
    provider: agent.provider,
    title: agent.title,
    status: agent.status,
    requiresAttention: agent.requiresAttention,
    attentionReason: agent.attentionReason,
    backgroundWork: agent.backgroundWork,
    lastActivityAt: agent.lastActivityAt,
  }));

  const onPress = useCallback(() => {
    onSelectInWorkspace();
    view.navigation.openAgent(agentRef);
  }, [onSelectInWorkspace, agentRef, view.navigation]);

  if (!info) return null;

  const { colors } = view.theme;
  const visual = getProviderVisual(info.provider, prefs.colorIcons);
  const isActive = view.active.agent?.key === agentRef.key;
  const tone = getAgentTone(info);
  const statusColor = getToneColor(tone, colors);
  const timeText = prefs.showRelativeTime
    ? formatRelativeTime(info.lastActivityAt, nowMs, t("justNow"))
    : null;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t("openConversation", { title: info.title ?? visual.label })}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: 7,
        paddingHorizontal: 8,
        paddingVertical: view.layout.compact ? 7 : 5,
        borderRadius: 7,
        backgroundColor: isActive
          ? colors.surface0
          : pressed
            ? colors.surface1
            : "transparent",
        borderWidth: isActive ? 1 : 0,
        borderColor: isActive ? colors.accent : "transparent",
        opacity: pressed ? 0.72 : 1,
      })}
    >
      <Icon
        icon={visual.icon}
        size={15}
        color={statusColor ?? colors.foregroundMuted}
      />
      <Text
        numberOfLines={1}
        style={{
          flex: 1,
          color: colors.foreground,
          fontSize: 12.5,
          lineHeight: 17,
          fontWeight: isActive ? "600" : "400",
        }}
      >
        {info.title?.trim() || t("conversationTitle", { provider: visual.label })}
      </Text>
      {statusColor ? <StatusDot size={6} color={statusColor} /> : null}
      {timeText ? (
        <Text
          style={{
            color: colors.foregroundMuted,
            fontSize: 11,
            lineHeight: 15,
            flexShrink: 0,
          }}
        >
          {timeText}
        </Text>
      ) : null}
    </Pressable>
  );
}

function ExpandedTerminalDetailRow({
  terminalRef,
  view,
  prefs,
}: {
  terminalRef: TerminalRef;
  view: PluginSidebarViewProps;
  prefs: Preferences;
}) {
  const { t } = useTranslation(messages);
  const paseo = usePaseo();
  const toast = useToast();
  const [closing, setClosing] = useState(false);

  const info = useTerminal(terminalRef, (terminal) => ({
    title: terminal.title,
    isScript: terminal.isScript,
  }));

  const onOpen = useCallback(() => {
    view.navigation.openTerminal(terminalRef);
  }, [view.navigation, terminalRef]);

  const onKill = useCallback(async () => {
    if (closing) return;
    setClosing(true);
    try {
      await paseo.terminals.ref(terminalRef).kill();
      toast.show(t("terminalClosed"), { variant: "default" });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("closeTerminalFailed"));
      setClosing(false);
    }
  }, [closing, paseo, terminalRef, toast, t]);

  if (!info) return null;

  const { colors } = view.theme;
  const icon = getTerminalIcon(prefs.colorIcons, info.isScript);

  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 4,
        paddingLeft: 8,
        paddingRight: 4,
        paddingVertical: view.layout.compact ? 6 : 4,
        borderRadius: 7,
      }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("openTerminal", { title: info.title })}
        onPress={onOpen}
        style={({ pressed }) => ({
          flex: 1,
          flexDirection: "row",
          alignItems: "center",
          gap: 7,
          opacity: pressed ? 0.72 : 1,
        })}
      >
        <Icon icon={icon} size={15} color={colors.foregroundMuted} />
        <Text
          numberOfLines={1}
          style={{
            flex: 1,
            color: colors.foreground,
            fontSize: 12.5,
            lineHeight: 17,
          }}
        >
          {info.title || t("terminal")}
          {info.isScript ? t("scriptSuffix") : ""}
        </Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("closeTerminal", { title: info.title })}
        disabled={closing}
        onPress={() => void onKill()}
        hitSlop={6}
        style={({ pressed }) => ({
          padding: 4,
          borderRadius: 5,
          opacity: closing ? 0.4 : pressed ? 0.6 : 0.75,
        })}
      >
        <Icon name="X" size={13} color={colors.foregroundMuted} />
      </Pressable>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Compact session icon chips (Line 3)
// ---------------------------------------------------------------------------

function SingleAgentChip({
  agentRef,
  view,
  prefs,
  isWorkspaceActive,
  onSelectInWorkspace,
}: {
  agentRef: AgentRef;
  view: PluginSidebarViewProps;
  prefs: Preferences;
  isWorkspaceActive: boolean;
  onSelectInWorkspace: () => void;
}) {
  const { t } = useTranslation(messages);
  const info = useAgent(agentRef, (agent) => ({
    provider: agent.provider,
    title: agent.title,
    tone: prefs.colorByStatus ? getAgentTone(agent) : ("muted" as StatusTone),
  }));

  const onPress = useCallback(() => {
    onSelectInWorkspace();
    view.navigation.openAgent(agentRef);
  }, [onSelectInWorkspace, agentRef, view.navigation]);

  if (!info) return null;

  const { colors } = view.theme;
  const visual = getProviderVisual(info.provider, prefs.colorIcons);
  const isActive = view.active.agent?.key === agentRef.key;
  const statusColor = getToneColor(info.tone, colors);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        info.title
          ? t("openProviderConversation", { provider: visual.label, title: info.title })
          : t("openProvider", { provider: visual.label })
      }
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: 4,
        paddingHorizontal: isActive ? 6 : 4,
        paddingVertical: 3,
        borderRadius: 6,
        backgroundColor: isActive
          ? colors.surface0
          : pressed
            ? colors.surface1
            : isWorkspaceActive
              ? colors.surface1
              : "transparent",
        borderWidth: isActive ? 1 : 0,
        borderColor: isActive ? colors.accent : "transparent",
        opacity: pressed ? 0.72 : 1,
      })}
    >
      <Icon
        icon={visual.icon}
        size={view.layout.compact ? 17 : 16}
        color={statusColor ?? colors.foregroundMuted}
      />
      {statusColor ? <StatusDot size={6} color={statusColor} /> : null}
    </Pressable>
  );
}

function GroupedAgentChip({
  provider,
  refs,
  tone,
  view,
  prefs,
  isWorkspaceActive,
  onSelectInWorkspace,
}: {
  provider: string;
  refs: readonly AgentRef[];
  tone: StatusTone;
  view: PluginSidebarViewProps;
  prefs: Preferences;
  isWorkspaceActive: boolean;
  onSelectInWorkspace: () => void;
}) {
  const { t } = useTranslation(messages);
  const activeIndex = useMemo(
    () => refs.findIndex((ref) => ref.key === view.active.agent?.key),
    [refs, view.active.agent],
  );
  const isActive = activeIndex >= 0;

  const onPress = useCallback(() => {
    if (refs.length === 0) return;
    onSelectInWorkspace();
    const nextIndex = activeIndex >= 0 ? (activeIndex + 1) % refs.length : 0;
    view.navigation.openAgent(refs[nextIndex]);
  }, [refs, activeIndex, onSelectInWorkspace, view.navigation]);

  const { colors } = view.theme;
  const visual = getProviderVisual(provider, prefs.colorIcons);
  const statusColor = getToneColor(tone, colors);
  const showCount = refs.length > 1 || prefs.showSingleCount;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t("openProviderGroup", { provider: visual.label, count: refs.length })}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: 4,
        paddingHorizontal: isActive ? 6 : 4,
        paddingVertical: 3,
        borderRadius: 6,
        backgroundColor: isActive
          ? colors.surface0
          : pressed
            ? colors.surface1
            : isWorkspaceActive
              ? colors.surface1
              : "transparent",
        borderWidth: isActive ? 1 : 0,
        borderColor: isActive ? colors.accent : "transparent",
        opacity: pressed ? 0.72 : 1,
      })}
    >
      <Icon
        icon={visual.icon}
        size={view.layout.compact ? 17 : 16}
        color={statusColor ?? colors.foregroundMuted}
      />
      {showCount ? (
        <Text
          style={{
            color: statusColor ?? colors.foregroundMuted,
            fontSize: 12,
            lineHeight: 16,
            fontWeight: "600",
          }}
        >
          {refs.length}
        </Text>
      ) : null}
      {statusColor && !showCount ? <StatusDot size={6} color={statusColor} /> : null}
    </Pressable>
  );
}

function SingleTerminalChip({
  terminalRef,
  view,
  prefs,
  isWorkspaceActive,
}: {
  terminalRef: TerminalRef;
  view: PluginSidebarViewProps;
  prefs: Preferences;
  isWorkspaceActive: boolean;
}) {
  const { t } = useTranslation(messages);
  const info = useTerminal(terminalRef, (terminal) => ({
    title: terminal.title,
    isScript: terminal.isScript,
  }));

  const onPress = useCallback(() => {
    view.navigation.openTerminal(terminalRef);
  }, [view.navigation, terminalRef]);

  if (!info) return null;

  const { colors } = view.theme;
  const icon = getTerminalIcon(prefs.colorIcons, info.isScript);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t("openTerminal", { title: info.title })}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: 4,
        paddingHorizontal: 4,
        paddingVertical: 3,
        borderRadius: 6,
        backgroundColor: pressed
          ? colors.surface1
          : isWorkspaceActive
            ? colors.surface1
            : "transparent",
        opacity: pressed ? 0.72 : 1,
      })}
    >
      <Icon
        icon={icon}
        size={view.layout.compact ? 17 : 16}
        color={colors.foregroundMuted}
      />
    </Pressable>
  );
}

function GroupedTerminalChip({
  refs,
  isScript,
  view,
  prefs,
  isWorkspaceActive,
}: {
  refs: readonly TerminalRef[];
  isScript: boolean;
  view: PluginSidebarViewProps;
  prefs: Preferences;
  isWorkspaceActive: boolean;
}) {
  const { t } = useTranslation(messages);
  const onPress = useCallback(() => {
    if (refs.length === 0) return;
    view.navigation.openTerminal(refs[0]);
  }, [refs, view.navigation]);

  if (refs.length === 0) return null;

  const { colors } = view.theme;
  const icon = getTerminalIcon(prefs.colorIcons, isScript);
  const showCount = refs.length > 1 || prefs.showSingleCount;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        isScript
          ? t("openScriptTerminalGroup", { count: refs.length })
          : t("openTerminalGroup", { count: refs.length })
      }
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: 4,
        paddingHorizontal: 4,
        paddingVertical: 3,
        borderRadius: 6,
        backgroundColor: pressed
          ? colors.surface1
          : isWorkspaceActive
            ? colors.surface1
            : "transparent",
        opacity: pressed ? 0.72 : 1,
      })}
    >
      <Icon
        icon={icon}
        size={view.layout.compact ? 17 : 16}
        color={colors.foregroundMuted}
      />
      {showCount ? (
        <Text
          style={{
            color: colors.foregroundMuted,
            fontSize: 12,
            lineHeight: 16,
            fontWeight: "600",
          }}
        >
          {refs.length}
        </Text>
      ) : null}
    </Pressable>
  );
}

// ---------------------------------------------------------------------------
// Workspace Card
// Shows the "Finished" indicator on the workspace card and clears it once opened.
// ---------------------------------------------------------------------------

interface WorkspaceTerminalsEntry {
  readonly shells: readonly TerminalRef[];
  readonly scripts: readonly TerminalRef[];
}

function WorkspaceCard({
  reference,
  hostLabel,
  terminalsEntry,
  view,
  prefs,
  nowMs,
}: {
  reference: WorkspaceRef;
  hostLabel: string;
  terminalsEntry: WorkspaceTerminalsEntry | undefined;
  view: PluginSidebarViewProps;
  prefs: Preferences;
  nowMs: number;
}) {
  const { t } = useTranslation(messages);
  const paseo = usePaseo();
  const toast = useToast();
  const [expanded, setExpanded] = useState(false);
  const [pinBusy, setPinBusy] = useState(false);
  const [dismissedStamp, setDismissedStamp] = useState<string | null>(
    () => viewedFinishedStamps.get(reference.key) ?? null,
  );

  const workspace = useWorkspace(reference, (item) => ({
    title: item.title,
    name: item.name,
    branch: item.branch,
    indicator: item.indicator,
    statusEnteredAt: item.statusEnteredAt,
    diffStat: item.diffStat,
    pinnedAt: item.pinnedAt,
    lastPromptAt: item.lastPromptAt,
    createdAt: item.createdAt,
  }));

  const agentGroups = useAgents({
    hosts: [reference.hostId],
    where: (agent) =>
      agent.workspace.key === reference.key &&
      !agent.background &&
      (prefs.includeClosed ||
        agent.status !== "closed" ||
        isAgentRunningOrWaiting(agent)),
    orderBy: "createdAt",
    groupBy: (agent) => {
      const tone = getAgentTone(agent);
      const runningFlag =
        agent.status === "running" || agent.backgroundWork.count > 0 ? "1" : "0";
      return `${agent.provider}\0${tone}\0${runningFlag}`;
    },
  });

  const { merged, allRefs, runningCount, permissionCount, errorCount, finishedCount } =
    useMemo(() => {
      const byProvider = new Map<
        string,
        { provider: string; refs: AgentRef[]; tone: StatusTone }
      >();
      const refs: AgentRef[] = [];
      let running = 0;
      let permission = 0;
      let errored = 0;
      let finished = 0;

      for (const group of agentGroups) {
        const [provider = group.key, rawTone = "muted", runningFlag = "0"] =
          group.key.split("\0");
        const tone = rawTone as StatusTone;
        const displayTone: StatusTone = prefs.colorByStatus ? tone : "muted";
        const groupRunning = runningFlag === "1";

        if (tone === "warning") permission += group.items.length;
        else if (tone === "danger") errored += group.items.length;
        else if (groupRunning) running += group.items.length;
        else if (tone === "success") finished += group.items.length;

        for (const item of group.items) refs.push(item);

        if (prefs.showConversations) {
          const existing = byProvider.get(provider);
          if (existing) {
            existing.refs.push(...group.items);
            if (TONE_PRIORITY[displayTone] > TONE_PRIORITY[existing.tone]) {
              existing.tone = displayTone;
            }
          } else {
            byProvider.set(provider, {
              provider,
              refs: [...group.items],
              tone: displayTone,
            });
          }
        }
      }

      return {
        merged: Array.from(byProvider.values()),
        allRefs: refs,
        runningCount: running,
        permissionCount: permission,
        errorCount: errored,
        finishedCount: finished,
      };
    }, [agentGroups, prefs.showConversations, prefs.colorByStatus]);

  const shellRefs = prefs.showTerminals
    ? (terminalsEntry?.shells ?? EMPTY_TERMINAL_REFS)
    : EMPTY_TERMINAL_REFS;
  const scriptRefs =
    prefs.showTerminals && prefs.includeScriptTerminals
      ? (terminalsEntry?.scripts ?? EMPTY_TERMINAL_REFS)
      : EMPTY_TERMINAL_REFS;
  const allTerminalRefs = useMemo(
    () => (scriptRefs.length > 0 ? [...shellRefs, ...scriptRefs] : shellRefs),
    [shellRefs, scriptRefs],
  );

  const isActive = view.active.workspace?.key === reference.key;
  const finishedStamp =
    workspace?.statusEnteredAt ?? workspace?.lastPromptAt ?? workspace?.createdAt ?? "done";

  const hasFinishedSignal = Boolean(
    workspace && (finishedCount > 0 || workspace.indicator === "attention"),
  );

  const markFinishedViewed = useCallback(() => {
    viewedFinishedStamps.set(reference.key, finishedStamp);
    setDismissedStamp(finishedStamp);
  }, [reference.key, finishedStamp]);

  // If the user is already inside this workspace when it finishes, mark it viewed immediately.
  useEffect(() => {
    if (isActive && hasFinishedSignal && dismissedStamp !== finishedStamp) {
      viewedFinishedStamps.set(reference.key, finishedStamp);
      setDismissedStamp(finishedStamp);
    }
  }, [isActive, hasFinishedSignal, dismissedStamp, finishedStamp, reference.key]);

  const openWorkspace = useCallback(() => {
    if (hasFinishedSignal) {
      markFinishedViewed();
    }
    view.navigation.openWorkspace(reference);
  }, [hasFinishedSignal, markFinishedViewed, view.navigation, reference]);

  const togglePin = useCallback(async () => {
    if (!workspace || pinBusy) return;
    const nextPinned = !workspace.pinnedAt;
    setPinBusy(true);
    try {
      await paseo.workspaces.ref(reference).setPinned(nextPinned);
      toast.show(nextPinned ? t("workspacePinned") : t("workspaceUnpinned"));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("actionFailed"));
    } finally {
      setPinBusy(false);
    }
  }, [workspace, pinBusy, paseo, reference, toast, t]);

  if (!workspace) return null;

  const { colors } = view.theme;
  const isPinned = Boolean(workspace.pinnedAt);
  const dot = getWorkspaceDotColor(workspace.indicator, colors);
  const displayTitle = workspace.title?.trim() || workspace.name;

  const isWorkspacePermission =
    permissionCount > 0 || workspace.indicator === "needs_input";
  const isWorkspaceRunning =
    runningCount > 0 || workspace.indicator === "running";
  const isWorkspaceError = errorCount > 0 || workspace.indicator === "failed";
  const showUnreadFinished =
    !isWorkspacePermission &&
    !isWorkspaceRunning &&
    !isWorkspaceError &&
    !isActive &&
    hasFinishedSignal &&
    dismissedStamp !== finishedStamp;

  const accentBarColor = isWorkspacePermission
    ? colors.statusWarning
    : isWorkspaceRunning
      ? colors.accent
      : isWorkspaceError
        ? colors.statusDanger
        : null;

  const statusBadge = isWorkspacePermission
    ? {
        label:
          permissionCount > 1
            ? t("approvalCount", { count: permissionCount })
            : t("awaitingApproval"),
        color: colors.statusWarning,
      }
    : isWorkspaceRunning
      ? {
          label: runningCount > 1 ? t("runningCount", { count: runningCount }) : t("running"),
          color: colors.accent,
        }
      : isWorkspaceError
        ? { label: t("failed"), color: colors.statusDanger }
        : showUnreadFinished
          ? { label: t("finished"), color: colors.statusSuccess }
          : null;

  const hasDiff =
    workspace.diffStat !== null &&
    (workspace.diffStat.additions > 0 || workspace.diffStat.deletions > 0);

  const hasAgentRow = prefs.showConversations && merged.length > 0;
  const hasTerminalRow = allTerminalRefs.length > 0;
  const hasSessionRow = hasAgentRow || hasTerminalRow;
  const totalSessions =
    (prefs.showConversations ? allRefs.length : 0) + allTerminalRefs.length;

  const timeText = prefs.showRelativeTime
    ? formatRelativeTime(workspace.lastPromptAt ?? workspace.createdAt, nowMs, t("justNow"))
    : null;

  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "stretch",
        marginHorizontal: 8,
        marginVertical: 3,
        borderRadius: 10,
        backgroundColor: isActive
          ? colors.surface2
          : accentBarColor
            ? colors.surface1
            : "transparent",
        overflow: "hidden",
      }}
    >
      {accentBarColor ? (
        <View style={{ width: 3, backgroundColor: accentBarColor }} />
      ) : null}

      <View
        style={{
          flex: 1,
          paddingLeft: accentBarColor ? 9 : 12,
          paddingRight: 10,
          paddingVertical: view.layout.compact ? 11 : 9,
        }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("openWorkspace", { title: displayTitle })}
          onPress={openWorkspace}
          onLongPress={() => void togglePin()}
          style={({ pressed }) => ({ opacity: pressed ? 0.72 : 1 })}
        >
          {/* Line 1: Status dot + Title + Status badge / DiffStat */}
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <StatusDot
              size={8}
              color={
                accentBarColor ??
                (showUnreadFinished ? colors.statusSuccess : dot.color)
              }
              opacity={accentBarColor || showUnreadFinished ? 1 : dot.opacity}
            />
            <Text
              numberOfLines={1}
              style={{
                flex: 1,
                color: colors.foreground,
                fontSize: 14,
                lineHeight: 20,
                fontWeight: isActive || accentBarColor ? "600" : "500",
              }}
            >
              {displayTitle}
            </Text>
            {statusBadge ? (
              <StatusPill
                label={statusBadge.label}
                color={statusBadge.color}
                backgroundColor={isActive ? colors.surface0 : colors.surface2}
              />
            ) : hasDiff && workspace.diffStat ? (
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 4,
                  flexShrink: 0,
                }}
              >
                {workspace.diffStat.additions > 0 ? (
                  <Text
                    style={{
                      color: colors.statusSuccess,
                      fontSize: 11,
                      lineHeight: 16,
                      fontWeight: "500",
                    }}
                  >
                    +{workspace.diffStat.additions}
                  </Text>
                ) : null}
                {workspace.diffStat.deletions > 0 ? (
                  <Text
                    style={{
                      color: colors.statusDanger,
                      fontSize: 11,
                      lineHeight: 16,
                      fontWeight: "500",
                    }}
                  >
                    -{workspace.diffStat.deletions}
                  </Text>
                ) : null}
              </View>
            ) : null}
          </View>

          {/* Line 2: Hostname + Git Branch + Relative time + quick Pin button */}
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
              marginLeft: 16,
              marginTop: 4,
            }}
          >
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 4,
                flexShrink: 1,
              }}
            >
              <Icon name="Monitor" size={13} color={colors.foregroundMuted} />
              <Text
                numberOfLines={1}
                style={{
                  color: colors.foregroundMuted,
                  fontSize: 12,
                  lineHeight: 16,
                }}
              >
                {hostLabel}
              </Text>
            </View>
            {workspace.branch ? (
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 3,
                  flexShrink: 1,
                }}
              >
                <Icon name="GitBranch" size={12} color={colors.foregroundMuted} />
                <Text
                  numberOfLines={1}
                  style={{
                    color: colors.foregroundMuted,
                    fontSize: 12,
                    lineHeight: 16,
                  }}
                >
                  {workspace.branch}
                </Text>
              </View>
            ) : null}
            <View style={{ flex: 1 }} />
            {timeText ? (
              <Text
                style={{
                  color: colors.foregroundMuted,
                  fontSize: 11,
                  lineHeight: 15,
                  opacity: 0.85,
                  flexShrink: 0,
                }}
              >
                {timeText}
              </Text>
            ) : null}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={isPinned ? t("unpinWorkspace") : t("pinWorkspace")}
              disabled={pinBusy}
              onPress={() => void togglePin()}
              hitSlop={6}
              style={({ pressed }) => ({
                padding: 2,
                borderRadius: 4,
                opacity: pinBusy ? 0.35 : pressed ? 0.55 : isPinned ? 0.95 : 0.45,
              })}
            >
              <Icon
                name={isPinned ? "PinOff" : "Pin"}
                size={12}
                color={isPinned ? colors.accent : colors.foregroundMuted}
              />
            </Pressable>
          </View>
        </Pressable>

        {/* Line 3: Dedicated colorful clickable session icon row + expand toggle */}
        {hasSessionRow ? (
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              marginLeft: 14,
              marginTop: 6,
              gap: 4,
            }}
          >
            <View
              style={{
                flex: 1,
                flexDirection: "row",
                flexWrap: "wrap",
                alignItems: "center",
                gap: 6,
              }}
            >
              {hasAgentRow
                ? prefs.displayMode === "individual"
                  ? allRefs.map((agentRef) => (
                      <SingleAgentChip
                        key={agentRef.key}
                        agentRef={agentRef}
                        view={view}
                        prefs={prefs}
                        isWorkspaceActive={isActive}
                        onSelectInWorkspace={markFinishedViewed}
                      />
                    ))
                  : merged.map(({ provider, refs, tone }) => (
                      <GroupedAgentChip
                        key={provider}
                        provider={provider}
                        refs={refs}
                        tone={tone}
                        view={view}
                        prefs={prefs}
                        isWorkspaceActive={isActive}
                        onSelectInWorkspace={markFinishedViewed}
                      />
                    ))
                : null}

              {hasAgentRow && hasTerminalRow ? (
                <View
                  style={{
                    width: 1,
                    height: 12,
                    backgroundColor: colors.border,
                    marginHorizontal: 2,
                  }}
                />
              ) : null}

              {hasTerminalRow
                ? prefs.displayMode === "individual"
                  ? allTerminalRefs.map((terminalRef) => (
                      <SingleTerminalChip
                        key={terminalRef.key}
                        terminalRef={terminalRef}
                        view={view}
                        prefs={prefs}
                        isWorkspaceActive={isActive}
                      />
                    ))
                  : (
                      <>
                        {shellRefs.length > 0 ? (
                          <GroupedTerminalChip
                            refs={shellRefs}
                            isScript={false}
                            view={view}
                            prefs={prefs}
                            isWorkspaceActive={isActive}
                          />
                        ) : null}
                        {scriptRefs.length > 0 ? (
                          <GroupedTerminalChip
                            refs={scriptRefs}
                            isScript={true}
                            view={view}
                            prefs={prefs}
                            isWorkspaceActive={isActive}
                          />
                        ) : null}
                      </>
                    )
                : null}
            </View>

            {totalSessions > 0 ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={expanded ? t("collapseWorkspaceItems") : t("expandWorkspaceItems")}
                onPress={() => setExpanded((prev) => !prev)}
                hitSlop={6}
                style={({ pressed }) => ({
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 2,
                  paddingHorizontal: 5,
                  paddingVertical: 3,
                  borderRadius: 6,
                  backgroundColor: expanded
                    ? colors.surface0
                    : pressed
                      ? colors.surface1
                      : "transparent",
                })}
              >
                <Icon
                  name={expanded ? "ChevronUp" : "ChevronDown"}
                  size={13}
                  color={colors.foregroundMuted}
                />
              </Pressable>
            ) : null}
          </View>
        ) : null}

        {/* Expandable inline session drawer */}
        {expanded && hasSessionRow ? (
          <View
            style={{
              marginLeft: 14,
              marginTop: 6,
              paddingTop: 6,
              borderTopWidth: 1,
              borderTopColor: colors.border,
              gap: 2,
            }}
          >
            {prefs.showConversations
              ? allRefs.map((agentRef) => (
                  <ExpandedAgentDetailRow
                    key={agentRef.key}
                    agentRef={agentRef}
                    view={view}
                    prefs={prefs}
                    nowMs={nowMs}
                    onSelectInWorkspace={markFinishedViewed}
                  />
                ))
              : null}
            {allTerminalRefs.map((terminalRef) => (
              <ExpandedTerminalDetailRow
                key={terminalRef.key}
                terminalRef={terminalRef}
                view={view}
                prefs={prefs}
              />
            ))}
          </View>
        ) : null}
      </View>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Project Section
// ---------------------------------------------------------------------------

function ProjectSection({
  reference,
  hostLabels,
  terminalsByWorkspace,
  searchQuery,
  collapsed,
  runningWorkspaceCount,
  onToggleCollapse,
  view,
  prefs,
  nowMs,
  showDivider,
  forceShowEmpty,
}: {
  reference: ProjectRef;
  hostLabels: ReadonlyMap<string, string>;
  terminalsByWorkspace: ReadonlyMap<string, WorkspaceTerminalsEntry>;
  searchQuery: string;
  collapsed: boolean;
  runningWorkspaceCount: number;
  onToggleCollapse: (projectKey: string) => void;
  view: PluginSidebarViewProps;
  prefs: Preferences;
  nowMs: number;
  showDivider: boolean;
  forceShowEmpty: boolean;
}) {
  const { t } = useTranslation(messages);
  const [showAllInProject, setShowAllInProject] = useState(false);

  const project = useProject(reference, (item) => ({
    displayName: item.displayName,
    kind: item.kind,
  }));

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const isSearching = normalizedQuery.length > 0;

  const workspaces = useWorkspaces({
    where: (item) => {
      if (item.project.key !== reference.key || item.pinnedAt || item.background) {
        return false;
      }
      if (normalizedQuery) {
        return (
          (item.title ?? "").toLowerCase().includes(normalizedQuery) ||
          item.name.toLowerCase().includes(normalizedQuery) ||
          (item.branch ?? "").toLowerCase().includes(normalizedQuery) ||
          item.projectDisplayName.toLowerCase().includes(normalizedQuery)
        );
      }
      return true;
    },
    orderBy: compareWorkspaceRecency,
  });

  const toggle = useCallback(() => {
    onToggleCollapse(reference.key);
  }, [onToggleCollapse, reference.key]);

  const createWorkspace = useCallback(() => {
    view.navigation.openProject(reference);
  }, [view.navigation, reference]);

  if (!project) return null;

  const isEmpty = workspaces.length === 0;
  if (isEmpty && (isSearching || (prefs.hideEmptyProjects && !forceShowEmpty))) {
    return null;
  }

  const maxLimit =
    isSearching || showAllInProject || prefs.maxWorkspacesPerProject === "all"
      ? workspaces.length
      : Number(prefs.maxWorkspacesPerProject);

  const visibleWorkspaces = workspaces.slice(0, maxLimit);
  const hiddenCount = workspaces.length - visibleWorkspaces.length;
  const effectiveCollapsed = isSearching ? false : collapsed;
  const { colors } = view.theme;

  return (
    <View>
      {showDivider ? <SectionDivider color={colors.border} /> : null}
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          paddingHorizontal: 12,
          paddingVertical: 7,
          gap: 6,
        }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t(effectiveCollapsed ? "expandProject" : "collapseProject", {
            project: project.displayName,
          })}
          onPress={toggle}
          style={({ pressed }) => ({
            flex: 1,
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
            opacity: pressed ? 0.65 : isEmpty ? 0.65 : 1,
          })}
        >
          <Icon
            name={effectiveCollapsed ? "ChevronRight" : "ChevronDown"}
            size={14}
            color={colors.foregroundMuted}
          />
          <Icon
            name={project.kind === "git" ? "FolderGit2" : "Folder"}
            size={15}
            color={runningWorkspaceCount > 0 ? colors.accent : colors.foregroundMuted}
          />
          <Text
            numberOfLines={1}
            style={{
              flex: 1,
              color: colors.foreground,
              fontSize: 13.5,
              lineHeight: 18,
              fontWeight: "600",
            }}
          >
            {project.displayName}
          </Text>
          {runningWorkspaceCount > 0 ? (
            <StatusPill
              label={t("projectRunningCount", { count: runningWorkspaceCount })}
              color={colors.accent}
              backgroundColor={colors.surface2}
            />
          ) : null}
          {workspaces.length > 0 ? (
            <View
              style={{
                paddingHorizontal: 6,
                paddingVertical: 1,
                borderRadius: 10,
                backgroundColor: colors.surface2,
              }}
            >
              <Text
                style={{
                  color: colors.foregroundMuted,
                  fontSize: 11,
                  lineHeight: 15,
                  fontWeight: "600",
                }}
              >
                {workspaces.length}
              </Text>
            </View>
          ) : null}
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("newWorkspaceInProject", { project: project.displayName })}
          onPress={createWorkspace}
          hitSlop={6}
          style={({ pressed }) => ({
            padding: 4,
            borderRadius: 6,
            backgroundColor: pressed ? colors.surface2 : "transparent",
          })}
        >
          <Icon name="Plus" size={16} color={colors.foregroundMuted} />
        </Pressable>
      </View>

      {!effectiveCollapsed ? (
        <>
          {visibleWorkspaces.map((workspaceRef) => (
            <WorkspaceCard
              key={workspaceRef.key}
              reference={workspaceRef}
              hostLabel={hostLabels.get(workspaceRef.hostId) ?? workspaceRef.hostId}
              terminalsEntry={terminalsByWorkspace.get(workspaceRef.key)}
              view={view}
              prefs={prefs}
              nowMs={nowMs}
            />
          ))}
          {hiddenCount > 0 ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("expandProjectWorkspaces", { project: project.displayName })}
              onPress={() => setShowAllInProject(true)}
              style={({ pressed }) => ({
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "center",
                gap: 4,
                marginHorizontal: 14,
                marginTop: 4,
                marginBottom: 2,
                paddingVertical: 6,
                borderRadius: 8,
                backgroundColor: pressed ? colors.surface2 : colors.surface1,
              })}
            >
              <Icon name="ChevronDown" size={13} color={colors.foregroundMuted} />
              <Text
                style={{
                  color: colors.foregroundMuted,
                  fontSize: 12,
                  lineHeight: 16,
                  fontWeight: "500",
                }}
              >
                {t("showMore", { count: hiddenCount })}
              </Text>
            </Pressable>
          ) : showAllInProject &&
            prefs.maxWorkspacesPerProject !== "all" &&
            workspaces.length > Number(prefs.maxWorkspacesPerProject) ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("collapseProjectWorkspaces", { project: project.displayName })}
              onPress={() => setShowAllInProject(false)}
              style={({ pressed }) => ({
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "center",
                gap: 4,
                marginHorizontal: 14,
                marginTop: 4,
                marginBottom: 2,
                paddingVertical: 5,
                borderRadius: 8,
                opacity: pressed ? 0.65 : 0.85,
              })}
            >
              <Icon name="ChevronUp" size={13} color={colors.foregroundMuted} />
              <Text
                style={{
                  color: colors.foregroundMuted,
                  fontSize: 11.5,
                  lineHeight: 15,
                }}
              >
                {t("showFewer")}
              </Text>
            </Pressable>
          ) : null}
        </>
      ) : null}
    </View>
  );
}

// ---------------------------------------------------------------------------
// Core Sidebar View
// ---------------------------------------------------------------------------

function SidebarCore({
  view,
  terminalsByWorkspace,
}: {
  view: PluginSidebarViewProps;
  terminalsByWorkspace: ReadonlyMap<string, WorkspaceTerminalsEntry>;
}) {
  const { t } = useTranslation(messages);
  const [searchQuery, setSearchQuery] = useState("");
  const [runningCollapsed, setRunningCollapsed] = useState(false);
  const [revealEmptyProjects, setRevealEmptyProjects] = useState(false);

  const hosts = useHosts();
  const projects = useProjects({ orderBy: "displayName" });

  const prefState = useSettings(displayPreferences);
  const prefs = prefState.status === "ready" ? prefState.values : DEFAULT_PREFERENCES;

  const nowMs = useMinuteClock(prefs.showRelativeTime);

  const layoutState = useSettings(sidebarLayoutSettings);
  const collapsedList =
    layoutState.status === "ready"
      ? layoutState.values.collapsedProjects
      : DEFAULT_SIDEBAR_LAYOUT.collapsedProjects;
  const collapsedSet = useMemo(() => new Set(collapsedList), [collapsedList]);

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const isSearching = normalizedQuery.length > 0;

  // Top section: strictly running / background work / waiting-permission agents only
  const runningAgents = useAgents({
    where: (agent) => !agent.background && isAgentRunningOrWaiting(agent),
    orderBy: (left, right) => {
      const pDiff =
        getAgentActivityPriority(right) - getAgentActivityPriority(left);
      if (pDiff !== 0) return pDiff;
      return right.lastActivityAt.localeCompare(left.lastActivityAt);
    },
  });

  const allActiveWorkspaces = useWorkspaces({
    where: (item) => !item.background,
    orderBy: compareWorkspaceRecency,
    groupBy: (item) => item.project.key,
  });

  const { nonEmptyProjectKeys, projectActivityRank } = useMemo(() => {
    const set = new Set<string>();
    const rank = new Map<string, number>();
    let idx = 0;
    for (const group of allActiveWorkspaces) {
      if (group.items.length > 0) {
        set.add(group.key);
        rank.set(group.key, idx++);
      }
    }
    return { nonEmptyProjectKeys: set, projectActivityRank: rank };
  }, [allActiveWorkspaces]);

  const orderedProjects = useMemo(() => {
    if (prefs.sortOrder === "name") return projects;
    return [...projects].sort((left, right) => {
      const leftRank = projectActivityRank.get(left.key);
      const rightRank = projectActivityRank.get(right.key);
      if (leftRank !== undefined && rightRank !== undefined) {
        return leftRank - rightRank;
      }
      if (leftRank !== undefined) return -1;
      if (rightRank !== undefined) return 1;
      return 0;
    });
  }, [projects, prefs.sortOrder, projectActivityRank]);

  const emptyProjectCount = useMemo(() => {
    let count = 0;
    for (const projectRef of projects) {
      if (!nonEmptyProjectKeys.has(projectRef.key)) count++;
    }
    return count;
  }, [projects, nonEmptyProjectKeys]);

  const runningWorkspaces = useWorkspaces({
    where: (item) => !item.background && item.indicator === "running",
    groupBy: (item) => item.project.key,
  });

  const runningProjectCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const group of runningWorkspaces) {
      map.set(group.key, group.items.length);
    }
    return map;
  }, [runningWorkspaces]);

  const pinned = useWorkspaces({
    where: (item) => {
      if (!item.pinnedAt || item.background) return false;
      if (normalizedQuery) {
        return (
          (item.title ?? "").toLowerCase().includes(normalizedQuery) ||
          item.name.toLowerCase().includes(normalizedQuery) ||
          (item.branch ?? "").toLowerCase().includes(normalizedQuery) ||
          item.projectDisplayName.toLowerCase().includes(normalizedQuery)
        );
      }
      return true;
    },
    orderBy: compareWorkspaceRecency,
  });

  const searchMatches = useWorkspaces({
    where: (item) => {
      if (item.background || !normalizedQuery) return false;
      return (
        (item.title ?? "").toLowerCase().includes(normalizedQuery) ||
        item.name.toLowerCase().includes(normalizedQuery) ||
        (item.branch ?? "").toLowerCase().includes(normalizedQuery) ||
        item.projectDisplayName.toLowerCase().includes(normalizedQuery)
      );
    },
  });

  const toggleProjectCollapse = useCallback(
    (projectKey: string) => {
      if (layoutState.status !== "ready") return;
      const next = collapsedSet.has(projectKey)
        ? collapsedList.filter((key) => key !== projectKey)
        : [...collapsedList, projectKey];
      void layoutState.save({ collapsedProjects: next }, layoutState.revision);
    },
    [layoutState, collapsedList, collapsedSet],
  );

  const allProjectsCollapsed =
    projects.length > 0 && projects.every((ref) => collapsedSet.has(ref.key));

  const toggleAllProjects = useCallback(() => {
    if (layoutState.status !== "ready") return;
    const next = allProjectsCollapsed ? [] : projects.map((ref) => ref.key);
    void layoutState.save({ collapsedProjects: next }, layoutState.revision);
  }, [layoutState, allProjectsCollapsed, projects]);

  const hostLabels = useMemo(() => {
    const map = new Map<string, string>();
    for (const host of hosts) {
      map.set(host.serverId, host.label);
    }
    return map;
  }, [hosts]);

  const { colors } = view.theme;
  const showRunningSection =
    !isSearching && prefs.showRunningSection && runningAgents.length > 0;
  const showPinned = pinned.length > 0;

  if (projects.length === 0 && !showPinned && runningAgents.length === 0) {
    return (
      <View style={{ flex: 1, padding: 16 }}>
        <Text style={{ color: colors.foregroundMuted, fontSize: 13, lineHeight: 20 }}>
          {t("noWorkspaces")}
        </Text>
      </View>
    );
  }

  return (
    <View style={{ flex: 1 }}>
      {/* Single-row sticky search bar + collapse-all button */}
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 6,
          paddingHorizontal: 10,
          paddingTop: 8,
          paddingBottom: 7,
          borderBottomWidth: 1,
          borderBottomColor: colors.border,
        }}
      >
        <View
          style={{
            flex: 1,
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
            paddingHorizontal: 9,
            paddingVertical: view.layout.compact ? 7 : 5,
            borderRadius: 8,
            backgroundColor: colors.surface1,
            borderWidth: 1,
            borderColor: colors.border,
          }}
        >
          <Icon name="Search" size={14} color={colors.foregroundMuted} />
          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder={t("searchPlaceholder")}
            placeholderTextColor={colors.foregroundMuted}
            accessibilityLabel={t("searchWorkspaces")}
            style={{
              flex: 1,
              color: colors.foreground,
              fontSize: 12.5,
              lineHeight: 17,
              padding: 0,
              margin: 0,
            }}
          />
          {searchQuery.length > 0 ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("clearSearch")}
              onPress={() => setSearchQuery("")}
              hitSlop={6}
            >
              <Icon name="X" size={14} color={colors.foregroundMuted} />
            </Pressable>
          ) : null}
        </View>

        {projects.length > 1 && !isSearching ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={allProjectsCollapsed ? t("expandAllProjects") : t("collapseAllProjects")}
            onPress={toggleAllProjects}
            hitSlop={6}
            style={({ pressed }) => ({
              padding: 6,
              borderRadius: 8,
              backgroundColor: pressed ? colors.surface2 : "transparent",
            })}
          >
            <Icon
              name={allProjectsCollapsed ? "ChevronsUpDown" : "ChevronsDownUp"}
              size={15}
              color={colors.foregroundMuted}
            />
          </Pressable>
        ) : null}
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingTop: 6, paddingBottom: 28 }}
      >
        {/* Top Section: Strictly running / permission-waiting conversations */}
        {showRunningSection ? (
          <View style={{ marginBottom: 4 }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={runningCollapsed ? t("expandRunning") : t("collapseRunning")}
              onPress={() => setRunningCollapsed((prev) => !prev)}
              style={({ pressed }) => ({
                flexDirection: "row",
                alignItems: "center",
                gap: 6,
                paddingHorizontal: 12,
                paddingVertical: 6,
                opacity: pressed ? 0.7 : 1,
              })}
            >
              <Icon
                name={runningCollapsed ? "ChevronRight" : "ChevronDown"}
                size={14}
                color={colors.foregroundMuted}
              />
              <Icon name="Activity" size={14} color={colors.accent} />
              <Text
                accessibilityRole="header"
                style={{
                  flex: 1,
                  color: colors.foreground,
                  fontSize: 13.5,
                  lineHeight: 18,
                  fontWeight: "600",
                }}
              >
                {t("runningSection")}
              </Text>
              <StatusPill
                label={String(runningAgents.length)}
                color={colors.accent}
                backgroundColor={colors.surface2}
              />
            </Pressable>
            {!runningCollapsed
              ? runningAgents.map((agentRef) => (
                  <RunningAgentCard
                    key={agentRef.key}
                    agentRef={agentRef}
                    view={view}
                    prefs={prefs}
                    nowMs={nowMs}
                  />
                ))
              : null}
          </View>
        ) : null}

        {/* Pinned Workspaces */}
        {showPinned ? (
          <View>
            {showRunningSection ? <SectionDivider color={colors.border} /> : null}
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 6,
                paddingHorizontal: 14,
                paddingVertical: 6,
              }}
            >
              <Icon name="Pin" size={13} color={colors.foregroundMuted} />
              <Text
                accessibilityRole="header"
                style={{
                  color: colors.foreground,
                  fontSize: 13.5,
                  lineHeight: 18,
                  fontWeight: "600",
                }}
              >
                {t("pinned")}
              </Text>
            </View>
            {pinned.map((reference) => (
              <WorkspaceCard
                key={reference.key}
                reference={reference}
                hostLabel={hostLabels.get(reference.hostId) ?? reference.hostId}
                terminalsEntry={terminalsByWorkspace.get(reference.key)}
                view={view}
                prefs={prefs}
                nowMs={nowMs}
              />
            ))}
          </View>
        ) : null}

        {/* Projects */}
        {orderedProjects.map((reference, index) => (
          <ProjectSection
            key={reference.key}
            reference={reference}
            hostLabels={hostLabels}
            terminalsByWorkspace={terminalsByWorkspace}
            searchQuery={searchQuery}
            collapsed={collapsedSet.has(reference.key)}
            runningWorkspaceCount={runningProjectCounts.get(reference.key) ?? 0}
            onToggleCollapse={toggleProjectCollapse}
            view={view}
            prefs={prefs}
            nowMs={nowMs}
            showDivider={index > 0 || showRunningSection || showPinned}
            forceShowEmpty={revealEmptyProjects}
          />
        ))}

        {/* Empty state when search matches nothing */}
        {isSearching && searchMatches.length === 0 ? (
          <View
            style={{
              alignItems: "center",
              paddingHorizontal: 16,
              paddingVertical: 28,
              gap: 10,
            }}
          >
            <Text style={{ color: colors.foregroundMuted, fontSize: 13, lineHeight: 18 }}>
              {t("noMatches")}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("clearSearch")}
              onPress={() => setSearchQuery("")}
              style={({ pressed }) => ({
                paddingHorizontal: 12,
                paddingVertical: 6,
                borderRadius: 8,
                backgroundColor: colors.surface2,
                opacity: pressed ? 0.7 : 1,
              })}
            >
              <Text
                style={{
                  color: colors.foreground,
                  fontSize: 12,
                  lineHeight: 16,
                  fontWeight: "500",
                }}
              >
                {t("clearSearch")}
              </Text>
            </Pressable>
          </View>
        ) : null}

        {/* Footer toggle for hidden empty projects */}
        {!isSearching && prefs.hideEmptyProjects && emptyProjectCount > 0 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              revealEmptyProjects
                ? t("hideEmptyProjectsAction")
                : t("showEmptyProjects", { count: emptyProjectCount })
            }
            onPress={() => setRevealEmptyProjects((prev) => !prev)}
            style={({ pressed }) => ({
              alignItems: "center",
              marginTop: 14,
              paddingVertical: 6,
              opacity: pressed ? 0.6 : 0.75,
            })}
          >
            <Text
              style={{
                color: colors.foregroundMuted,
                fontSize: 12,
                lineHeight: 16,
              }}
            >
              {revealEmptyProjects
                ? t("hideEmptyProjectsAction")
                : t("showEmptyProjects", { count: emptyProjectCount })}
            </Text>
          </Pressable>
        ) : null}
      </ScrollView>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Single top-level terminal subscription with graceful error boundary fallback
// ---------------------------------------------------------------------------

function SidebarWithTerminals({ view }: { view: PluginSidebarViewProps }) {
  const terminalGroups = useTerminals({
    orderBy: "createdAt",
    groupBy: (terminal) => `${terminal.workspace.key}\0${terminal.isScript ? "1" : "0"}`,
  });

  const terminalsByWorkspace = useMemo(() => {
    const map = new Map<
      string,
      { shells: TerminalRef[]; scripts: TerminalRef[] }
    >();
    for (const group of terminalGroups) {
      const sep = group.key.indexOf("\0");
      const workspaceKey = sep >= 0 ? group.key.slice(0, sep) : group.key;
      const isScript = sep >= 0 && group.key.slice(sep + 1) === "1";
      let entry = map.get(workspaceKey);
      if (!entry) {
        entry = { shells: [], scripts: [] };
        map.set(workspaceKey, entry);
      }
      if (isScript) {
        entry.scripts.push(...group.items);
      } else {
        entry.shells.push(...group.items);
      }
    }
    return map;
  }, [terminalGroups]);

  return (
    <SidebarCore
      view={view}
      terminalsByWorkspace={terminalsByWorkspace}
    />
  );
}

const EMPTY_TERMINALS_MAP: ReadonlyMap<string, WorkspaceTerminalsEntry> = new Map();

class TerminalRootBoundary extends Component<
  { fallback: ReactNode; children: ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  render() {
    return this.state.hasError ? this.props.fallback : this.props.children;
  }
}

export function SessionsSidebarView(view: PluginSidebarViewProps) {
  return (
    <TerminalRootBoundary
      fallback={
        <SidebarCore
          view={view}
          terminalsByWorkspace={EMPTY_TERMINALS_MAP}
        />
      }
    >
      <SidebarWithTerminals view={view} />
    </TerminalRootBoundary>
  );
}
