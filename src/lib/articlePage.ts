import {
  ARTICLES_API_PAGE_DEFAULT,
  ARTICLES_API_PAGE_MAX,
} from "./constants";

/**
 * GET /api/articles の一覧（id なし）の page / limit。
 * limit が上限を超えても、その上限で切る。全件は返さない。
 */
export function parseArticlesListParams(searchParams: URLSearchParams): {
  page: number;
  pageSize: number;
} {
  const pageRaw = Number.parseInt(searchParams.get("page") ?? "", 10);
  const page = Number.isFinite(pageRaw) && pageRaw > 0 ? pageRaw : 1;

  const limitRaw = searchParams.get("limit");
  let pageSize = ARTICLES_API_PAGE_DEFAULT;
  if (limitRaw !== null && limitRaw.trim() !== "") {
    const parsed = Number.parseInt(limitRaw, 10);
    if (Number.isFinite(parsed) && parsed > 0) pageSize = parsed;
  }
  if (pageSize > ARTICLES_API_PAGE_MAX) pageSize = ARTICLES_API_PAGE_MAX;
  return { page, pageSize };
}
