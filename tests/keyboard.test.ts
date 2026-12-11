/**
 * @fileoverview 回车归属规则的测试。
 *
 * 规则只有一句「哪些控件自己会吃回车」，但它决定了弹窗里最常用的操作：
 * 焦点不在按钮上时按回车能不能复制。曾经「点过主题后回车失灵」就栽在这条链上，
 * 所以这里把每种容器都钉一遍。
 */

import { describe, expect, it } from "vitest";

import { isEnterHandledByControl } from "@/domain/keyboard";

describe("isEnterHandledByControl 让出回车", () => {
  it("下拉框：回车是展开选项", () => {
    expect(isEnterHandledByControl("SELECT")).toBe(true);
  });

  it("多行输入框：回车是换行", () => {
    expect(isEnterHandledByControl("TEXTAREA")).toBe(true);
  });

  it("按钮：回车是原生激活", () => {
    expect(isEnterHandledByControl("BUTTON")).toBe(true);
  });

  it("标签名大小写都能识别", () => {
    expect(isEnterHandledByControl("button")).toBe(true);
    expect(isEnterHandledByControl("Select")).toBe(true);
  });

  it("语言菜单里的任何元素都让出回车", () => {
    expect(isEnterHandledByControl("DIV", true)).toBe(true);
    expect(isEnterHandledByControl("INPUT", true)).toBe(true);
  });
});

describe("isEnterHandledByControl 接住回车", () => {
  it("单行输入框：回车不换行，应该拿去复制", () => {
    expect(isEnterHandledByControl("INPUT")).toBe(false);
  });

  it("普通容器：没有任何原生行为", () => {
    expect(isEnterHandledByControl("DIV")).toBe(false);
    expect(isEnterHandledByControl("BODY")).toBe(false);
  });

  it("拿不到标签名时按容器处理，回车仍然可以复制", () => {
    expect(isEnterHandledByControl("")).toBe(false);
  });

  it("不在语言菜单里时，布尔参数不会误伤", () => {
    expect(isEnterHandledByControl("INPUT", false)).toBe(false);
  });
});
