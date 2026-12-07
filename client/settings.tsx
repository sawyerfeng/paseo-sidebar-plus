import { useSettings, useTranslation, type PluginSurfaceProps } from "@getpaseo/plugin/client";
import {
  Icon,
  Loading,
  SettingsAction,
  SettingsCard,
  SettingsRow,
  SettingsSection,
  SettingsSelect,
  SettingsSwitch,
} from "@getpaseo/plugin/client/ui";
import { Text, View } from "react-native";
import {
  displayPreferences,
  type DisplayMode,
  type MaxPerProject,
  type Preferences,
  type SortOrder,
} from "../shared/preferences";
import { getProviderVisual, getTerminalIcon, PREVIEW_PROVIDERS } from "./icons";
import { messages } from "./messages";

export function DisplaySettingsScreen({ theme }: PluginSurfaceProps) {
  const { t } = useTranslation(messages);
  const settings = useSettings(displayPreferences);

  const sortOrderOptions: readonly { label: string; value: SortOrder }[] = [
    { label: t("sortActivity"), value: "activity" },
    { label: t("sortName"), value: "name" },
  ];

  const displayModeOptions: readonly { label: string; value: DisplayMode }[] = [
    { label: t("groupedIcons"), value: "grouped" },
    { label: t("individualIcons"), value: "individual" },
  ];

  const maxPerProjectOptions: readonly { label: string; value: MaxPerProject }[] = [
    { label: t("showFive"), value: "5" },
    { label: t("showTen"), value: "10" },
    { label: t("showAll"), value: "all" },
  ];

  if (settings.status === "loading") {
    return <Loading />;
  }

  if (settings.status === "invalid" || settings.status === "error") {
    return (
      <SettingsSection title={t("displaySettings")}>
        <SettingsCard>
          <SettingsAction
            label={t("loadSettingsFailed")}
            hint={settings.error}
            actionLabel={settings.status === "invalid" ? t("resetDefaults") : t("retry")}
            onPress={() => {
              if (settings.status === "invalid") {
                void settings.reset();
              } else {
                void settings.reload();
              }
            }}
          />
        </SettingsCard>
      </SettingsSection>
    );
  }

  const update = (patch: Partial<Preferences>) => {
    void settings.save({ ...settings.values, ...patch }, settings.revision);
  };

  return (
    <>
      <SettingsSection title={t("sidebarView")}>
        <SettingsCard>
          <SettingsSelect
            label={t("sortOrder")}
            hint={t("sortOrderHint")}
            value={settings.values.sortOrder}
            options={sortOrderOptions}
            disabled={settings.saving}
            onValueChange={(sortOrder) => update({ sortOrder })}
          />
          <SettingsSwitch
            label={t("showRunning")}
            hint={t("showRunningHint")}
            value={settings.values.showRunningSection}
            disabled={settings.saving}
            onValueChange={(showRunningSection) => update({ showRunningSection })}
          />
          <SettingsSelect
            label={t("workspaceLimit")}
            hint={t("workspaceLimitHint")}
            value={settings.values.maxWorkspacesPerProject}
            options={maxPerProjectOptions}
            disabled={settings.saving}
            onValueChange={(maxWorkspacesPerProject) =>
              update({ maxWorkspacesPerProject })
            }
          />
          <SettingsSwitch
            label={t("hideEmptyProjects")}
            hint={t("hideEmptyProjectsHint")}
            value={settings.values.hideEmptyProjects}
            disabled={settings.saving}
            onValueChange={(hideEmptyProjects) => update({ hideEmptyProjects })}
          />
          <SettingsSwitch
            label={t("showRelativeTime")}
            hint={t("showRelativeTimeHint")}
            value={settings.values.showRelativeTime}
            disabled={settings.saving}
            onValueChange={(showRelativeTime) => update({ showRelativeTime })}
          />
        </SettingsCard>
      </SettingsSection>

      <SettingsSection title={t("iconAppearance")}>
        <SettingsCard>
          <SettingsSwitch
            label={t("colorIcons")}
            hint={t("colorIconsHint")}
            value={settings.values.colorIcons}
            disabled={settings.saving}
            onValueChange={(colorIcons) => update({ colorIcons })}
          />
          <SettingsSelect
            label={t("iconLayout")}
            hint={t("iconLayoutHint")}
            value={settings.values.displayMode}
            options={displayModeOptions}
            disabled={settings.saving}
            onValueChange={(displayMode) => update({ displayMode })}
          />
          <SettingsSwitch
            label={t("showSingleCount")}
            hint={t("showSingleCountHint")}
            value={settings.values.showSingleCount}
            disabled={settings.saving || settings.values.displayMode !== "grouped"}
            onValueChange={(showSingleCount) => update({ showSingleCount })}
          />
          <SettingsSwitch
            label={t("colorByStatus")}
            hint={t("colorByStatusHint")}
            value={settings.values.colorByStatus}
            disabled={settings.saving}
            onValueChange={(colorByStatus) => update({ colorByStatus })}
          />
        </SettingsCard>
      </SettingsSection>

      <SettingsSection title={t("visibleItems")}>
        <SettingsCard>
          <SettingsSwitch
            label={t("showConversations")}
            hint={t("showConversationsHint")}
            value={settings.values.showConversations}
            disabled={settings.saving}
            onValueChange={(showConversations) => update({ showConversations })}
          />
          <SettingsSwitch
            label={t("showTerminals")}
            hint={t("showTerminalsHint")}
            value={settings.values.showTerminals}
            disabled={settings.saving}
            onValueChange={(showTerminals) => update({ showTerminals })}
          />
          <SettingsSwitch
            label={t("includeClosed")}
            hint={t("includeClosedHint")}
            value={settings.values.includeClosed}
            disabled={settings.saving || !settings.values.showConversations}
            onValueChange={(includeClosed) => update({ includeClosed })}
          />
          <SettingsSwitch
            label={t("includeScriptTerminals")}
            hint={t("includeScriptTerminalsHint")}
            value={settings.values.includeScriptTerminals}
            disabled={settings.saving || !settings.values.showTerminals}
            onValueChange={(includeScriptTerminals) =>
              update({ includeScriptTerminals })
            }
          />
        </SettingsCard>
      </SettingsSection>

      <SettingsSection title={t("iconPreview")}>
        <SettingsCard>
          <SettingsRow
            label={t("providerAndTerminalIcons")}
            hint={t("iconPreviewHint")}
          >
            <View
              style={{
                flexDirection: "row",
                flexWrap: "wrap",
                gap: 8,
                marginTop: 6,
              }}
            >
              {PREVIEW_PROVIDERS.map((providerId) => {
                const visual = getProviderVisual(providerId, settings.values.colorIcons);
                return (
                  <View
                    key={providerId}
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 5,
                      paddingHorizontal: 8,
                      paddingVertical: 4,
                      borderRadius: 6,
                      backgroundColor: theme.colors.surface2,
                    }}
                  >
                    <Icon icon={visual.icon} size={15} color={theme.colors.foreground} />
                    <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12 }}>
                      {visual.label}
                    </Text>
                  </View>
                );
              })}
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 5,
                  paddingHorizontal: 8,
                  paddingVertical: 4,
                  borderRadius: 6,
                  backgroundColor: theme.colors.surface2,
                }}
              >
                <Icon
                  icon={getTerminalIcon(settings.values.colorIcons, false)}
                  size={15}
                  color={theme.colors.foreground}
                />
                <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12 }}>
                  {t("terminal")}
                </Text>
              </View>
            </View>
          </SettingsRow>
        </SettingsCard>
      </SettingsSection>

      {settings.saveError ? (
        <SettingsSection title={t("error")}>
          <SettingsCard>
            <SettingsRow label={t("saveFailed")} error={settings.saveError} />
          </SettingsCard>
        </SettingsSection>
      ) : null}
    </>
  );
}
