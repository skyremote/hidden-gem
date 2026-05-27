import { describe, expect, it } from "vitest";
import { productCopy } from "./product-copy";

describe("product copy", () => {
  it("names the chat surface Trendbot Chat instead of Copilot", () => {
    expect(productCopy.chatName).toBe("Trendbot Chat");
    expect(productCopy.navigation.map((item) => item.label)).toContain("Trendbot Chat");
    expect(JSON.stringify(productCopy)).not.toContain("Copilot");
  });

  it("maps every navigation item to a dashboard section", () => {
    expect(productCopy.navigation.map((item) => item.target)).toEqual([
      "command",
      "sources",
      "gem-lab",
      "trendbot-chat",
      "monitor",
      "settings",
    ]);
  });
});
