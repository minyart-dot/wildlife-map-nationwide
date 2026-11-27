import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadPins, removePin, samePlace, savePin } from "./pins";

const KEY = "wm-pins-v1";

/** Minimal in-memory Storage. */
function memoryStorage() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, String(v)),
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
    key: (i: number) => [...m.keys()][i] ?? null,
    get length() {
      return m.size;
    },
  };
}

let storage: ReturnType<typeof memoryStorage>;
beforeEach(() => {
  storage = memoryStorage();
  vi.stubGlobal("localStorage", storage);
});
afterEach(() => vi.unstubAllGlobals());

describe("pins", () => {
  it("starts empty", () => {
    expect(loadPins()).toEqual([]);
  });

  it("saves newest first and persists", () => {
    savePin(29.4, -98.5, "A");
    const list = savePin(30.2, -97.7, "B")!;
    expect(list.map((p) => p.label)).toEqual(["B", "A"]);
    expect(loadPins()).toEqual(list);
    expect(list[0]).toMatchObject({ lat: 30.2, lon: -97.7, label: "B" });
    expect(list[0].saved).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(list[0].id).not.toBe(list[1].id);
  });

  it("replaces a pin at the same place instead of duplicating it", () => {
    savePin(29.4, -98.5, "Old");
    savePin(30, -97, "Other");
    const list = savePin(29.400001, -98.500001, "New")!;
    expect(list.map((p) => p.label)).toEqual(["New", "Other"]);
    expect(samePlace({ lat: 1, lon: 1 }, { lat: 1.00002, lon: 1 })).toBe(false);
  });

  it("keeps at most 50 pins, dropping the oldest", () => {
    let list: ReturnType<typeof savePin> = null;
    for (let i = 0; i < 55; i++) list = savePin(i, i, `P${i}`);
    expect(list).toHaveLength(50);
    expect(list![0].label).toBe("P54");
    expect(list![49].label).toBe("P5");
    expect(loadPins()).toHaveLength(50);
  });

  it("removes by id", () => {
    savePin(1, 1, "A");
    const [b] = savePin(2, 2, "B")!;
    expect(removePin(b.id).map((p) => p.label)).toEqual(["A"]);
    expect(loadPins().map((p) => p.label)).toEqual(["A"]);
    expect(removePin("nope").map((p) => p.label)).toEqual(["A"]);
  });

  it("ignores corrupt or foreign data", () => {
    storage.setItem(KEY, "{not json");
    expect(loadPins()).toEqual([]);
    storage.setItem(KEY, JSON.stringify({ a: 1 }));
    expect(loadPins()).toEqual([]);
    storage.setItem(KEY, JSON.stringify([{ id: "x", lat: "1", lon: 2 }, { id: "y", lat: 1, lon: 2, label: "ok", saved: "2026-01-01" }]));
    expect(loadPins().map((p) => p.id)).toEqual(["y"]);
  });

  describe("when storage is unavailable", () => {
    it("survives getItem/setItem throwing", () => {
      const fail = () => {
        throw new DOMException("blocked", "SecurityError");
      };
      vi.stubGlobal("localStorage", { getItem: fail, setItem: fail, removeItem: fail });
      expect(loadPins()).toEqual([]);
      expect(savePin(1, 2, "A")).toBeNull();
      expect(removePin("x")).toEqual([]);
    });

    it("returns null when the quota is full but reading works", () => {
      storage.setItem(KEY, JSON.stringify([{ id: "a", lat: 1, lon: 1, label: "A", saved: "2026-01-01" }]));
      vi.spyOn(storage, "setItem").mockImplementation(() => {
        throw new DOMException("full", "QuotaExceededError");
      });
      expect(savePin(2, 2, "B")).toBeNull();
      expect(loadPins().map((p) => p.label)).toEqual(["A"]);
    });

    it("survives localStorage being missing entirely", () => {
      vi.stubGlobal("localStorage", undefined);
      expect(loadPins()).toEqual([]);
      expect(savePin(1, 2, "A")).toBeNull();
    });
  });
});
