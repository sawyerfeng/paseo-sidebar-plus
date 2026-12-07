import type { PluginClientContext } from "@getpaseo/plugin/client";
import { messages } from "./client/messages";
import { DisplaySettingsScreen } from "./client/settings";
import { SessionsSidebarView } from "./client/sidebar-view";

export default function contribute(client: PluginClientContext) {
  const cleanups: Array<() => void | Promise<void>> = [];

  if (client.addSidebarView) {
    cleanups.push(
      client.addSidebarView({
        id: "sessions",
        title: messages.message("viewTitle"),
        description: messages.message("viewDescription"),
        Component: SessionsSidebarView,
      }),
    );
  }

  if (client.addSettingsScreen) {
    cleanups.push(
      client.addSettingsScreen({
        id: "display",
        title: messages.message("displayTitle"),
        icon: "SlidersHorizontal",
        Component: DisplaySettingsScreen,
      }),
    );
  }

  return async () => {
    for (const cleanup of cleanups) {
      await cleanup();
    }
  };
}
