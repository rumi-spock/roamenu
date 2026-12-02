import { describe, expect, it } from "vitest";
import { isMenuScanLanguage, menuScanLanguageNames } from "../src/lib/language";

describe("menu scan languages", () => {
  it("accepts every app language, including Chinese and Japanese", () => {
    for (const language of ["en", "es", "pt", "nl", "uk", "ro", "lt", "sv", "fi", "nb", "da", "tr", "sk", "hu", "de", "fr", "it", "pl", "ru", "cs", "el", "bg", "hr", "sr", "sl", "lv", "et", "ca", "ar", "zh-CN", "ja", "ko"]) {
      expect(isMenuScanLanguage(language), language).toBe(true);
    }
    expect(menuScanLanguageNames["zh-CN"]).toBe("Simplified Chinese");
    expect(isMenuScanLanguage("zh")).toBe(false);
    expect(isMenuScanLanguage("eu")).toBe(false);
  });
});
