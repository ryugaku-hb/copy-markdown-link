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
