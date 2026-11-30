import { describe, expect, it } from "vitest";
import { cleanText, fixMojibake, guessLanguage, repairDeep, scriptStats } from "../src/text.ts";

const mojibake = (s: string) => {
  // Simulate Meta: text -> UTF-8 bytes -> read as Latin-1 -> \u00XX escapes.
  const bytes = new TextEncoder().encode(s);
  let out = "";
  for (const b of bytes) out += String.fromCharCode(b);
  return out;
};

describe("fixMojibake", () => {
  it("repairs Devanagari", () => {
    const original = "नमस्ते दुनिया";
    expect(fixMojibake(mojibake(original))).toBe(original);
  });

  it("repairs emoji", () => {
    const original = "hello 🌅 world";
    expect(fixMojibake(mojibake(original))).toBe(original);
  });

  it("repairs Tamil and Arabic", () => {
    expect(fixMojibake(mojibake("வணக்கம்"))).toBe("வணக்கம்");
    expect(fixMojibake(mojibake("مرحبا"))).toBe("مرحبا");
  });

  it("leaves ASCII alone", () => {
    expect(fixMojibake("plain text, 100% fine")).toBe("plain text, 100% fine");
  });

  it("leaves already-correct Unicode alone", () => {
    expect(fixMojibake("नमस्ते")).toBe("नमस्ते");
    expect(fixMojibake("café")).toBe("café");
  });

  it("leaves invalid byte sequences alone", () => {
    expect(fixMojibake("Â£")).toBe("£");
    expect(fixMojibake("\u00ff\u00ff")).toBe("\u00ff\u00ff");
  });
});

describe("repairDeep", () => {
  it("walks nested structures and shares a cache", () => {
    const raw = {
      name: mojibake("अनन्या"),
      nested: [{ caption: mojibake("आज का दिन") }],
      untouched: 42,
    };
    const fixed = repairDeep(raw);
    expect(fixed.name).toBe("अनन्या");
    expect(fixed.nested[0]?.caption).toBe("आज का दिन");
    expect(fixed.untouched).toBe(42);
  });
});

describe("scriptStats", () => {
  it("identifies Devanagari", () => {
    expect(scriptStats("यह हिंदी है").script).toBe("devanagari");
  });
  it("treats English as Latin", () => {
    expect(scriptStats("hello there").script).toBe("latin");
  });
});

describe("guessLanguage", () => {
  it("flags Hinglish", () => {
    const g = guessLanguage("yaar kya kar raha hai, bata na");
    expect(g.hinglish).toBe(true);
    expect(g.lang).toBe("hi-Latn");
  });
  it("does not flag plain English", () => {
    expect(guessLanguage("i am going to the market").hinglish).toBe(false);
  });
  it("recognises Devanagari as Hindi", () => {
    expect(guessLanguage("मैं ठीक हूँ").lang).toBe("hi");
  });
});

describe("cleanText", () => {
  it("strips control characters but keeps newlines", () => {
    expect(cleanText("a\u0000b\nc")).toBe("ab\nc");
  });
});
