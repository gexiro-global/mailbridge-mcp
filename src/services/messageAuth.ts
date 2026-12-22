export interface MessageAuthentication {
  spf: string | null;
  dkim: string | null;
  dmarc: string | null;
  dkim_signed: boolean;
  authentication_results: string[];
  received_spf: string[];
  received_hops: number;
}

function values(headers: Record<string, string | string[]>, name: string): string[] {
  const value = headers[name];
  if (value === undefined) return [];
  return Array.isArray(value) ? value.map(String) : [String(value)];
}

const MECHANISM_PATTERNS = {
  spf: /^spf\s*=\s*([a-z]+)/i,
  dkim: /^dkim\s*=\s*([a-z]+)/i,
  dmarc: /^dmarc\s*=\s*([a-z]+)/i,
} as const;

export function stripRfc5322Comments(value: string): string {
  let out = "";
  let inQuotes = false;
  let commentDepth = 0;

  for (let i = 0; i < value.length; i++) {
    const ch = value[i];
    if (commentDepth > 0) {
      if (ch === "\\") {
        i++;
      } else if (ch === "(") {
        commentDepth++;
      } else if (ch === ")") {
        commentDepth--;
        if (commentDepth === 0) out += " ";
      }
      continue;
    }
    if (inQuotes) {
      out += ch;
      if (ch === "\\") {
        if (i + 1 < value.length) out += value[++i];
      } else if (ch === "\"") {
        inQuotes = false;
      }
      continue;
    }
    if (ch === "(") {
      commentDepth = 1;
      continue;
    }
    if (ch === "\"") {
      inQuotes = true;
      out += ch;
      continue;
    }
    if (ch === "\\" && i + 1 < value.length) {
      out += ch + value[++i];
      continue;
    }
    out += ch;
  }

  return out;
}

function splitAuthResultClauses(value: string): string[] {
  const clauses: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < value.length; i++) {
    const ch = value[i];
    if (inQuotes) {
      current += ch;
      if (ch === "\\" && i + 1 < value.length) {
        current += value[++i];
      } else if (ch === "\"") {
        inQuotes = false;
      }
      continue;
    }
    if (ch === "\"") {
      inQuotes = true;
      current += ch;
    } else if (ch === ";") {
      clauses.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  clauses.push(current.trim());
  return clauses;
}

function verdict(results: string[], mechanism: keyof typeof MECHANISM_PATTERNS): string | null {
  for (const line of results) {
    const stripped = stripRfc5322Comments(line);
    const clauses = splitAuthResultClauses(stripped).slice(1);
    for (const clause of clauses) {
      if (!clause) continue;
      const match = MECHANISM_PATTERNS[mechanism].exec(clause);
      if (match?.[1]) return match[1].toLowerCase();
    }
  }
  return null;
}

export function summarizeAuthentication(headers: Record<string, string | string[]>): MessageAuthentication {
  const normalized: Record<string, string | string[]> = {};
  for (const [key, value] of Object.entries(headers)) normalized[key.toLowerCase()] = value;
  const authResults = values(normalized, "authentication-results");
  const receivedSpf = values(normalized, "received-spf");
  return {
    spf: verdict(authResults, "spf") ?? (receivedSpf[0]?.trim().split(/\s+/)[0]?.toLowerCase() ?? null),
    dkim: verdict(authResults, "dkim"),
    dmarc: verdict(authResults, "dmarc"),
    dkim_signed: values(normalized, "dkim-signature").length > 0,
    authentication_results: authResults,
    received_spf: receivedSpf,
    received_hops: values(normalized, "received").length,
  };
}
