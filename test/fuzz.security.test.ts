import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { boundedText, sanitizeEmailHtml } from "../src/security/content.js";
import { stripRfc5322Comments, summarizeAuthentication } from "../src/services/messageAuth.js";

const rfc5322Noise = fc.array(
  fc.oneof(
    fc.string({ maxLength: 24 }),
    fc.constantFrom("(", ")", "\\(", "\\)", '\\"', '"', ";", "spf=pass", "dkim=fail", "dmarc=none", " ", "\n\t"),
  ),
  { maxLength: 18 },
).map((parts) => parts.join(""));

describe("security parser and sanitizer property fuzzing", () => {
  it("stripRfc5322Comments never throws on arbitrary or nested comment syntax", () => {
    fc.assert(
      fc.property(rfc5322Noise, (raw) => {
        const stripped = stripRfc5322Comments(raw);
        expect(typeof stripped).toBe("string");
      }),
      { numRuns: 150 },
    );
  });

  it("summarizeAuthentication handles arbitrary auth header shapes without throwing", () => {
    const headerVal = fc.oneof(rfc5322Noise, fc.array(rfc5322Noise, { maxLength: 5 }));
    fc.assert(
      fc.property(rfc5322Noise, headerVal, headerVal, (authRes, recvSpf, dkimSig) => {
        const summary = summarizeAuthentication({
          "Authentication-Results": authRes,
          "Received-SPF": recvSpf,
          "DKIM-Signature": dkimSig,
        });
        for (const field of [summary.spf, summary.dkim, summary.dmarc]) {
          expect(field === null || field === field.toLowerCase()).toBe(true);
        }
        expect(summary.received_hops).toBe(0);
      }),
      { numRuns: 150 },
    );
  });

  it("sanitizeEmailHtml enforces length, strips NULs, and removes unsafe tags/handlers", () => {
    const htmlInputs = fc.array(
      fc.oneof(
        fc.string({ maxLength: 32 }),
        fc.constantFrom(
          "<script>alert(1)</script>",
          "<img src=x onerror=alert(1)>",
          '<a href="javascript:alert(1)">click</a>',
          "<p onclick='evil()'>",
          "<iframe src='https://evil.invalid'></iframe>",
          "</p>",
          "\u0000",
        ),
      ),
      { maxLength: 12 },
    ).map((parts) => parts.join(""));

    fc.assert(
      fc.property(htmlInputs, fc.integer({ min: 1, max: 512 }), (html, maxChars) => {
        const out = sanitizeEmailHtml(html, maxChars);
        expect(out.length).toBeLessThanOrEqual(maxChars);
        expect(out).not.toContain("\u0000");
        expect(out).not.toMatch(/<(?:script|iframe|img|svg|object|embed|a)\b/i);
        expect(out).not.toMatch(/<[^>]+\s+on[a-z]+\s*=/i);
      }),
      { numRuns: 150 },
    );
  });

  it("boundedText removes NUL bytes and enforces upper bound", () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 256 }), fc.integer({ min: 1, max: 128 }), (raw, maxChars) => {
        const out = boundedText(raw, maxChars);
        expect(out.length).toBeLessThanOrEqual(maxChars);
        expect(out).not.toContain("\u0000");
      }),
      { numRuns: 150 },
    );
  });
});
