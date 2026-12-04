import { describe, expect, it } from "vitest";
import type { MenuScanResult } from "@roamenu/contracts";
import { hasForeignScript, headingRepairPrompt, normaliseHeadingRepairPayload, repairSectionHeadings, untranslatedSectionIndexes } from "../src/services/menu-heading-repair";

const scan = (sections: string[]): MenuScanResult => ({ sourceLanguage: "Chinese", currency: null, currencyEvidence: null, sections, items: [] });

describe("untranslated section headings", () => {
  it("finds headings in a script the target language doesn't use", () => {
    expect(untranslatedSectionIndexes(["Specialities", "凉菜篇", "热菜篇 2", "Bánh mì"], "en")).toEqual([1, 2]);
    expect(untranslatedSectionIndexes(["Закуски", "Starters"], "ru")).toEqual([1]);
    expect(untranslatedSectionIndexes(["前菜", "ドリンク", "Drinks"], "ja")).toEqual([2]);
    expect(untranslatedSectionIndexes(["热菜", "음료"], "zh-CN")).toEqual([1]);
    expect(untranslatedSectionIndexes(["المقبلات", "Starters"], "ar")).toEqual([1]);
  });

  it("ignores digits, punctuation and shared marks", () => {
    expect(hasForeignScript("Pizzas (30 cm) – 2/3 €", "en")).toBe(false);
    expect(hasForeignScript("ラーメン", "ja")).toBe(false);
    expect(hasForeignScript("", "en")).toBe(false);
  });
});

describe("repairing headings", () => {
  it("translates only the untranslated headings, in one request", async () => {
    const calls: string[][] = [];
    const { result, repaired } = await repairSectionHeadings(scan(["Specialities", "凉菜篇", "热菜篇"]), "en", async (headings) => {
      calls.push(headings);
      return ["Cold dishes", "Hot dishes"];
    });
    expect(calls).toEqual([["凉菜篇", "热菜篇"]]);
    expect(result.sections).toEqual(["Specialities", "Cold dishes", "Hot dishes"]);
    expect(repaired).toBe(2);
  });

  it("asks nothing when every heading is translated", async () => {
    const original = scan(["Cold dishes"]);
    const { result, repaired } = await repairSectionHeadings(original, "en", async () => { throw new Error("should not be called"); });
    expect(result).toBe(original);
    expect(repaired).toBe(0);
  });

  it("keeps the scanned heading when the translation is missing or still untranslated", async () => {
    const { result, repaired } = await repairSectionHeadings(scan(["凉菜篇", "热菜篇", "特色篇"]), "en", async () => [null, "热菜", " Specialities "]);
    expect(result.sections).toEqual(["凉菜篇", "热菜篇", "Specialities"]);
    expect(repaired).toBe(1);
  });

  it("reads the AI's answer by index and ignores bad entries", () => {
    const answer = { headings: [{ index: 1, name: " Hot dishes " }, { index: 0, name: "Cold dishes" }, { index: 0, name: "Again" }, { index: 5, name: "Out of range" }, { index: 2, name: "" }] };
    expect(normaliseHeadingRepairPayload(answer, 3)).toEqual(["Cold dishes", "Hot dishes", null]);
    expect(normaliseHeadingRepairPayload("nonsense", 2)).toEqual([null, null]);
  });

  it("names the target language and includes every heading", () => {
    const prompt = headingRepairPrompt(["凉菜篇", "热菜篇"], "es");
    expect(prompt).toContain("into Spanish");
    expect(prompt).toContain('{"index":1,"name":"热菜篇"}');
  });
});
