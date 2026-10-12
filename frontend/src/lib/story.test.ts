import { describe, expect, it } from "vitest";
import { bezier, chapterAt, chapterWindow, N, scrollForChapter, span, track } from "./story";

const isSorted = (a: number[]) => a.every((v, i) => i === 0 || v >= a[i - 1]);

describe("story geometry", () => {
  it("maps scroll to the nearest chapter and clamps", () => {
    expect(chapterAt(-1)).toBe(0);
    expect(chapterAt(2.4)).toBe(2);
    expect(chapterAt(2.6)).toBe(3);
    expect(chapterAt(99)).toBe(N - 1);
  });
  it("puts each chapter at an even share of the scroll range", () => {
    expect(scrollForChapter(0, 100, 700)).toBe(100);
    expect(scrollForChapter(N - 1, 100, 700)).toBe(800);
    expect(scrollForChapter(99, 100, 700)).toBe(800);
  });
  it("builds monotonic opacity windows for every chapter", () => {
    for (let k = 0; k < N; k++) expect(isSorted(chapterWindow(k).input)).toBe(true);
    for (let k = 0; k < N - 1; k++) expect(chapterWindow(k).input.at(-1)!).toBeLessThan(chapterWindow(k + 1).input[0]);
    expect(chapterWindow(0).output[0]).toBe(1);
    expect(chapterWindow(N - 1).output.at(-1)).toBe(1);
  });
  it("refuses keyframes out of order", () => {
    expect(() => track([{ c: 1, x: 0, y: 0, s: 1 }, { c: 0, x: 0, y: 0, s: 1 }])).toThrow();
  });
  it("clamps span progress and hits bezier end points", () => {
    expect(span(-1, 0, 1)).toBe(0);
    expect(span(0.5, 0, 1)).toBe(0.5);
    expect(span(9, 0, 1)).toBe(1);
    expect(bezier(0, [0, 0], [1, 5], [2, 5], [3, 0])).toEqual([0, 0]);
    expect(bezier(1, [0, 0], [1, 5], [2, 5], [3, 0])).toEqual([3, 0]);
    expect(bezier(0.5, [0, 0], [1, 4], [2, 4], [3, 0])).toEqual([1.5, 3]);
  });
});
