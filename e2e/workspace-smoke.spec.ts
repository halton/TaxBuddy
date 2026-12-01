import { expect, test } from "@playwright/test";
import { fenToYuanString, yuanToFen } from "../packages/shared/src/index.js";

test("workspace e2e harness runs deterministic currency primitives", async () => {
  expect(fenToYuanString(yuanToFen("36000.01"))).toBe("36000.01");
});
