import {
  BrowserDocumentDomSurface,
  DEMO_FIXTURE_FIELD_MAPPINGS,
  DemoBrowserAutomationDriver
} from "@taxbuddy/browser-driver";
import { ContentScriptRequestSchema, type ContentScriptResponse } from "./messages.js";

chrome.runtime.onMessage.addListener((rawMessage: unknown, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id) {
    return false;
  }

  const parsed = ContentScriptRequestSchema.safeParse(rawMessage);
  if (!parsed.success) {
    const invalidRes: ContentScriptResponse = {
      ok: false,
      errorCode: "SCHEMA_VALIDATION_FAILED",
      messageZh: "扩展内部页面消息格式校验失败"
    };
    sendResponse(invalidRes);
    return false;
  }

  const request = parsed.data;
  const surface = new BrowserDocumentDomSurface(document, window);
  const driver = new DemoBrowserAutomationDriver({
    surface,
    allowedOrigins: request.allowedOrigins
  });

  void (async () => {
    if (request.type === "CONTENT_INSPECT_DEMO_FORM") {
      const snapRes = await driver.inspect();
      if (!snapRes.ok) {
        sendResponse({
          ok: false,
          errorCode: snapRes.error.code,
          messageZh: snapRes.error.userMessageZh
        } satisfies ContentScriptResponse);
        return;
      }
      sendResponse({
        ok: true,
        snapshot: snapRes.value
      } satisfies ContentScriptResponse);
      return;
    }

    if (request.type === "CONTENT_WRITE_DEMO_FIELDS") {
      const compat = driver.checkPageCompatibility();
      if (!compat.compatible) {
        sendResponse({
          ok: false,
          errorCode: "PAGE_INCOMPATIBLE",
          messageZh: compat.messageZh
        } satisfies ContentScriptResponse);
        return;
      }
      if (compat.pageFingerprint !== request.expectedFingerprint) {
        sendResponse({
          ok: false,
          errorCode: "PAGE_INCOMPATIBLE",
          messageZh: "页面布局指纹已发生变化，已拒绝写入。"
        } satisfies ContentScriptResponse);
        return;
      }

      const allowedKeys = new Set(DEMO_FIXTURE_FIELD_MAPPINGS.map((m) => m.domFieldKey));
      for (const [domKey, proposedVal] of Object.entries(request.valuesByDomKey)) {
        if (!allowedKeys.has(domKey)) {
          sendResponse({
            ok: false,
            errorCode: "UNSUPPORTED_CAPABILITY",
            messageZh: `不允许写入未注册控件：${domKey}`
          } satisfies ContentScriptResponse);
          return;
        }
        const snap = surface.readMappedControl(domKey);
        if (!snap || snap.readonly) {
          sendResponse({
            ok: false,
            errorCode: "PAGE_INCOMPATIBLE",
            messageZh: `页面缺少可写控件：${domKey}`
          } satisfies ContentScriptResponse);
          return;
        }
        if (snap.currentValue !== "" && snap.currentValue !== proposedVal) {
          sendResponse({
            ok: false,
            errorCode: "FIELD_CONFLICT",
            messageZh: `控件 ${snap.labelText} 存在冲突现值，已拒绝覆盖。`
          } satisfies ContentScriptResponse);
          return;
        }
      }

      const writtenDomKeys: string[] = [];
      for (const [domKey, proposedVal] of Object.entries(request.valuesByDomKey)) {
        const okWrite = surface.writeMappedControl(domKey, proposedVal);
        if (!okWrite) {
          sendResponse({
            ok: false,
            errorCode: "EXECUTION_INTERRUPTED",
            messageZh: `写入控件 ${domKey} 时发生中断，已停止后续字段。`
          } satisfies ContentScriptResponse);
          return;
        }
        writtenDomKeys.push(domKey);
      }

      // Read-back verification across all written fields
      for (const [domKey, proposedVal] of Object.entries(request.valuesByDomKey)) {
        const readback = surface.readMappedControl(domKey);
        if (!readback || readback.currentValue !== proposedVal) {
          sendResponse({
            ok: false,
            errorCode: "READBACK_MISMATCH",
            messageZh: `控件 ${domKey} 写入后回读校验不一致，已报告异常。`
          } satisfies ContentScriptResponse);
          return;
        }
      }

      sendResponse({
        ok: true,
        writtenDomKeys,
        verifiedReadback: true
      } satisfies ContentScriptResponse);
    }
  })();

  return true;
});
