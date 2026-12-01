import type { AutomationPlan } from "@taxbuddy/automation-contracts";
import type { FilingPlan } from "@taxbuddy/filing-plan";
import { MockMobileAutomationDriver } from "@taxbuddy/mobile-driver";
import type { Clock, Result } from "@taxbuddy/shared";

export interface MobileConnectorStatus {
  readonly mode: "in_process_mock_only";
  readonly networkListenerActive: false;
  readonly realDeviceAccessActive: false;
}

/**
 * P0 local companion skeleton: strictly in-process mock dry-run only.
 * Does NOT open any TCP/WebSocket listener or touch ADB/Appium/XCUITest.
 */
export class InProcessMobileConnectorMock {
  private readonly driver: MockMobileAutomationDriver;

  constructor(clock?: Clock) {
    this.driver = new MockMobileAutomationDriver({ clock });
  }

  getStatus(): MobileConnectorStatus {
    return {
      mode: "in_process_mock_only",
      networkListenerActive: false,
      realDeviceAccessActive: false
    };
  }

  async dryRunFilingPlan(
    plan: FilingPlan,
    resolvedValuesByFieldId: Readonly<Record<string, string>>
  ): Promise<Result<AutomationPlan>> {
    const conn = await this.driver.connect();
    if (!conn.ok) {
      return conn;
    }
    return this.driver.plan(plan, resolvedValuesByFieldId);
  }
}
