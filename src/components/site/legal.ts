import { promises as fs } from "fs";
import path from "path";
import { contactEmail, type CP } from "./site-data";

export type LegalKind = "privacy" | "terms" | "consent" | "cookies";

const PLACEHOLDER = "[указывается после регистрации]";

function fileFor(kind: LegalKind, country: CP): string[] {
  switch (kind) {
    case "privacy":
      return [`privacy-${country}.md`];
    case "terms":
      return [`terms-${country}.md`];
    case "consent":
      return [`consent-${country}.md`, "consent-ru.md"];
    case "cookies":
      return ["cookies.md"];
  }
}

function fillPlaceholders(md: string): string {
  const env: Record<string, string | undefined> = {
    OWNER_NAME: process.env.OWNER_NAME,
    OWNER_TAX_ID: process.env.OWNER_TAX_ID,
    OWNER_ADDRESS: process.env.OWNER_ADDRESS,
    OWNER_PHONE: process.env.OWNER_PHONE,
    OWNER_REG_NUMBER: process.env.OWNER_REG_NUMBER,
    OWNER_EMAIL: process.env.OWNER_EMAIL || contactEmail(),
    CONTACT_EMAIL: contactEmail(),
    PRIVACY_EMAIL: process.env.PRIVACY_EMAIL || contactEmail(),
    SITE_URL: process.env.APP_URL,
    SITE_NAME: "QRonus",
  };
  return md.replace(/\{\{\s*([A-Z0-9_]+)\s*\}\}/g, (_, key: string) => env[key] || PLACEHOLDER);
}

/** Legal markdown links use short /legal/<doc> aliases; map them to real country routes. */
function resolveLegalLinks(md: string, country: CP): string {
  const target: Record<string, string> = {
    privacy: "/ru/politika-konfidencialnosti",
    "privacy-by": "/by/politika-konfidencialnosti",
    terms: `/${country}/usloviya`,
    consent: `/${country}/soglasie`,
    cookies: `/${country}/cookies`,
  };
  return md.replace(/\]\(\/legal\/([a-z-]+)\)/g, (m, k: string) => (target[k] ? `](${target[k]})` : m));
}

/** Reads a legal document at build time; returns null when missing. */
export async function loadLegal(kind: LegalKind, country: CP): Promise<string | null> {
  for (const name of fileFor(kind, country)) {
    try {
      const raw = await fs.readFile(path.join(process.cwd(), "src", "content", "legal", name), "utf8");
      if (raw.trim()) {
        const original = raw.replace(/^\s*#\s+[^\n]*\n/, "");
        if (kind === "privacy" || kind === "terms") {
          const template = await fs.readFile(path.join(process.cwd(), "src", "content", "legal", `platega-${kind}.md`), "utf8");
          const body = template.replace(/^\s*#\s+[^\n]*\n/, "");
          const notice = kind === "terms"
            ? "Обязательные права по применимому законодательству, ранее опубликованные условия возврата и условия действующих договоров сохраняются. Реальные платежи на проверочном стенде не принимаются."
            : "Ниже приведены дополнительные сведения о фактической обработке данных, правах субъектов и действующих ограничениях проверочного стенда. Они применяются вместе с шаблоном выше; обязательные требования законодательства имеют приоритет.";
          return resolveLegalLinks(fillPlaceholders(body + "\n\n---\n\n## Дополнительные условия QRonus\n\n" + notice + "\n\n" + original), country);
        }
        return resolveLegalLinks(fillPlaceholders(original), country);
      }
    } catch {
      /* try next */
    }
  }
  return null;
}
