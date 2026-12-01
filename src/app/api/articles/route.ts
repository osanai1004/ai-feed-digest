import { NextResponse } from "next/server";
import { parseArticlesListParams } from "@/lib/articlePage";
import { assertIngestAuthorized } from "@/lib/auth";
import { readErrorMessage, readErrorStatus } from "@/lib/http";
import { getArticle, listArticlesPage } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * ?id= は1件だけ返す。秘密は要らない（画面の詳細と同じ）。
 * id なしの一覧は GAS の手動メンテ用。/api/ingest と同じ INGEST_SECRET が要る。
 * 一覧はページに分かれ、1回で全件は返さない。
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const id = url.searchParams.get("id")?.trim() ?? "";

  try {
    if (id) {
      const article = await getArticle(id);
      return NextResponse.json({
        count: article ? 1 : 0,
        articles: article ? [article] : [],
      });
    }

    assertIngestAuthorized(request);
    const { page, pageSize } = parseArticlesListParams(url.searchParams);
    const result = await listArticlesPage(page, pageSize);
    return NextResponse.json(result, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    const status = readErrorStatus(error);
    if (status >= 500) console.error("articles fetch failed:", error);
    return NextResponse.json(
      { error: readErrorMessage(error, status) },
      { status },
    );
  }
}
