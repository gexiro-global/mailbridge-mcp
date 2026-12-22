import { describe, expect, it } from "vitest";
import { stripRfc5322Comments, summarizeAuthentication } from "../src/services/messageAuth.js";

describe("summarizeAuthentication", () => {
  it("parses standard Authentication-Results verdicts", () => {
    const auth = summarizeAuthentication({
      "Authentication-Results": "mx.example.com; spf=pass smtp.mailfrom=a@example.com; dkim=pass; dmarc=pass",
    });
    expect(auth.spf).toBe("pass");
    expect(auth.dkim).toBe("pass");
    expect(auth.dmarc).toBe("pass");
  });

  it("ignores ARC parenthetical comments that would otherwise shadow real fail verdicts", () => {
    const auth = summarizeAuthentication({
      "Authentication-Results":
        "mx.google.com; arc=pass (i=1 spf=pass dkim=pass dmarc=pass); spf=fail (sender denied); dkim=fail; dmarc=fail",
    });
    expect(auth.spf).toBe("fail");
    expect(auth.dkim).toBe("fail");
    expect(auth.dmarc).toBe("fail");
  });

  it("handles nested comments, authserv-id tokens, quoted semicolons, and Received-SPF fallback", () => {
    expect(stripRfc5322Comments("mx; arc=none (outer (inner \\) spf=pass) end); spf=softfail")).toBe(
      "mx; arc=none  ; spf=softfail",
    );

    const auth = summarizeAuthentication({
      "Authentication-Results":
        'spf=pass.attacker.example; arc=none (nested (spf=pass) comment); dkim=temperror reason="a; dmarc=pass"; dmarc=none',
      "Received-SPF": "fail (example.org: domain does not designate host)",
    });
    expect(auth.spf).toBe("fail");
    expect(auth.dkim).toBe("temperror");
    expect(auth.dmarc).toBe("none");
  });

  it("handles folded multi-line headers and fails closed on unterminated quotes", () => {
    const folded = summarizeAuthentication({
      "Authentication-Results": "mx.example.com;\n  spf=fail smtp.mailfrom=bad@example.com;\n\tdkim=pass",
    });
    expect(folded.spf).toBe("fail");
    expect(folded.dkim).toBe("pass");

    const unterminated = summarizeAuthentication({
      "Authentication-Results": 'mx.example.com "unterminated; spf=pass',
    });
    expect(unterminated.spf).toBeNull();
  });
});
