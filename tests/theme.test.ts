import { describe, expect, it } from "vitest";

import { DEFAULT_THEME, isTheme, THEME_IDS } from "@/domain/theme";

describe("主题清单", () => {
  it("共六款：默认、像素、小票、孟菲斯、包豪斯、手册", () => {
    expect(THEME_IDS).toEqual([
      "default",
      "pixel",
      "receipt",
      "memphis",
      "bauhaus",
      "manual",
    ]);
  });

  it("默认主题是浅色，且属于清单本身", () => {
    expect(DEFAULT_THEME).toBe("default");
    expect(THEME_IDS).toContain(DEFAULT_THEME);
  });

  it("清单里没有重复项", () => {
    expect(THEME_IDS).toEqual([...new Set(THEME_IDS)]);
  });
});

describe("isTheme", () => {
  it("接受清单内的六个标识", () => {
    for (const id of THEME_IDS) {
      expect(isTheme(id)).toBe(true);
    }
  });

  it("拒绝未知主题、空串与非法类型", () => {
    expect(isTheme("neon")).toBe(false);
    expect(isTheme("")).toBe(false);
    expect(isTheme("Default")).toBe(false);
    expect(isTheme(undefined)).toBe(false);
    expect(isTheme(null)).toBe(false);
    expect(isTheme(1)).toBe(false);
    expect(isTheme("urban")).toBe(false);
    expect(isTheme({ theme: "pixel" })).toBe(false);
  });

  it("拒绝原型链上的键，避免 toString 这类值蒙混过关", () => {
    expect(isTheme("toString")).toBe(false);
    expect(isTheme("constructor")).toBe(false);
  });
});
