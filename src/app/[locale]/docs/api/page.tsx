import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { getCatalog } from "@/lib/call-types";
import { alternates, siteUrl } from "@/lib/site";

export async function generateMetadata({ params }: { params: Promise<{ locale: Locale }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "ApiDocs" });
  return { title: t("title"), description: t("intro"), alternates: alternates("/docs/api", locale) };
}

function Code({ children }: { children: string }) {
  return (
    <pre className="overflow-x-auto rounded-lg border bg-code p-4 font-mono text-[0.8125rem] leading-relaxed text-code-foreground">
      <code>{children}</code>
    </pre>
  );
}

function Endpoint({ method, path }: { method: string; path: string }) {
  return (
    <p className="flex items-center gap-2 font-mono text-sm">
      <span className="rounded-md bg-muted px-1.5 py-0.5 text-xs font-semibold">{method}</span>
      <span>{path}</span>
    </p>
  );
}

export default async function ApiDocsPage({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("ApiDocs");
  const catalog = await getCatalog();
  const base = siteUrl("/api/v1");
  const phone = "02020909801";
  const getExample = `curl ${base}/phones/${phone} \\
  -H "Authorization: Bearer spc_..."`;
  const getResponse = `{
  "data": {
    "phone": {
      "e164": "+842020909801",
      "national": "02020909801",
      "display": "0202 090 9801",
      "country": "VN",
      "carrier": null,
      "status": "active",
      "url": "${siteUrl(`/${phone}`)}",
      "report_count": 12,
      "comment_count": 12,
      "risk_score": 86,
      "top_category": "scam",
      "category_counts": { "scam": 9, "loan": 3 },
      "first_reported_at": 1765000000,
      "last_reported_at": 1765400000
    },
    "comments": [
      {
        "id": 42,
        "username": "Minh",
        "category": "scam",
        "category_detail": null,
        "content": "...",
        "helpful_count": 5,
        "unhelpful_count": 0,
        "created_at": 1765400000
      }
    ],
    "page": 1,
    "has_next": false
  }
}`;
  const postExample = `curl -X POST ${base}/phones/${phone}/comments \\
  -H "Authorization: Bearer spc_..." \\
  -H "Content-Type: application/json" \\
  -d '{"category": "scam", "content": "..."}'`;
  const postResponse = `{
  "data": { "id": 43, "url": "${siteUrl(`/${phone}`)}" }
}`;
  const errorShape = `{ "error": { "code": "invalid_api_key", "message": "Invalid or revoked API key" } }`;
  const errors: [string, string][] = [
    ["400", t("err400")],
    ["401", t("err401")],
    ["403", t("err403")],
    ["410", t("err410")],
    ["429", t("err429")],
  ];
  return (
    <article className="mx-auto flex max-w-3xl flex-col gap-10 px-4 py-12 sm:px-6 sm:py-16">
      <header className="flex flex-col gap-3">
        <h1 className="text-3xl font-semibold tracking-tight">{t("title")}</h1>
        <p className="text-muted-foreground">{t("intro")}</p>
        <Code>{base}</Code>
      </header>

      <section className="flex flex-col gap-3">
        <h2 className="text-xl font-semibold tracking-tight">{t("authTitle")}</h2>
        <p className="text-muted-foreground">
          {t("authBody")}{" "}
          <Link href="/tai-khoan/api" className="font-medium text-foreground underline underline-offset-4">
            {t("manageKeys")}
          </Link>
        </p>
        <Code>Authorization: Bearer spc_...</Code>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-xl font-semibold tracking-tight">{t("getPhoneTitle")}</h2>
        <Endpoint method="GET" path="/api/v1/phones/{phone}?sort=helpful|new&page=1" />
        <p className="text-muted-foreground">{t("getPhoneBody")}</p>
        <Code>{getExample}</Code>
        <h3 className="text-sm font-medium">{t("response")}</h3>
        <Code>{getResponse}</Code>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-xl font-semibold tracking-tight">{t("postCommentTitle")}</h2>
        <Endpoint method="POST" path="/api/v1/phones/{phone}/comments" />
        <p className="text-muted-foreground">{t("postCommentBody", { categories: catalog.types.filter((c) => c.active).map((c) => c.key).join(", "), detail: catalog.types.filter((c) => c.active && c.needs_detail).map((c) => c.key).join(", ") || "-" })}</p>
        <Code>{postExample}</Code>
        <h3 className="text-sm font-medium">{t("response")} (201)</h3>
        <Code>{postResponse}</Code>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-xl font-semibold tracking-tight">{t("limitsTitle")}</h2>
        <p className="text-muted-foreground">{t("limitsBody")}</p>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-xl font-semibold tracking-tight">{t("errorsTitle")}</h2>
        <p className="text-muted-foreground">{t("errorsBody")}</p>
        <Code>{errorShape}</Code>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-28">{t("errorStatus")}</TableHead>
              <TableHead>{t("errorMeaning")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {errors.map(([status, meaning]) => (
              <TableRow key={status}>
                <TableCell className="font-mono">{status}</TableCell>
                <TableCell className="whitespace-normal text-muted-foreground">{meaning}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </section>
    </article>
  );
}
