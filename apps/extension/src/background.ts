import type { StorageAdapter } from "@taxbuddy/privacy";
import { ExtensionCoordinator, type TabBridge } from "./coordinator.js";
import type { ContentScriptRequest } from "./messages.js";

class ChromeLocalStorageAdapter implements StorageAdapter {
  async getItem(key: string): Promise<string | null> {
    const out = await chrome.storage.local.get(key);
    const val = out[key];
    return typeof val === "string" ? val : null;
  }

  async setItem(key: string, value: string): Promise<void> {
    await chrome.storage.local.set({ [key]: value });
  }

  async removeItem(key: string): Promise<void> {
    await chrome.storage.local.remove(key);
  }

  async clear(): Promise<void> {
    await chrome.storage.local.clear();
  }
}

class ChromeTabBridge implements TabBridge {
  async getTabUrl(tabId: number): Promise<string | null> {
    try {
      const tab = await chrome.tabs.get(tabId);
      return tab.url ?? null;
    } catch {
      return null;
    }
  }

  async sendContentRequest(tabId: number, payload: ContentScriptRequest): Promise<unknown> {
    return chrome.tabs.sendMessage(tabId, payload);
  }
}

if (chrome.sidePanel?.setPanelBehavior) {
  void chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
}

const coordinator = new ExtensionCoordinator({
  expectedExtensionId: chrome.runtime.id,
  extensionBaseUrl: chrome.runtime.getURL(""),
  storage: new ChromeLocalStorageAdapter(),
  tabBridge: new ChromeTabBridge()
});

chrome.runtime.onMessage.addListener((rawMessage: unknown, sender, sendResponse) => {
  void coordinator
    .handleMessage(rawMessage, {
      id: sender.id,
      url: sender.url,
      tabUrl: sender.tab?.url
    })
    .then((response) => {
      sendResponse(response);
    });
  return true;
});
