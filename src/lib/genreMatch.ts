import {
  ARTICLE_GENRES,
  type CategorySlug,
  type GenreSlug,
} from "./constants";

/** 画面の genreHaystack（source と title を改行でつなぎ、小文字化）と同じ式 */
const HAYSTACK_SQL = `lower(source || E'\\n' || title)`;

const GENRE_SLUG_PATTERN = /^[a-z0-9-]+$/;

function genreBySlug(slug: GenreSlug) {
  const genre = ARTICLE_GENRES.find((item) => item.slug === slug);
  if (!genre) throw new Error(`unknown genre: ${slug}`);
  return genre;
}

/**
 * 他ジャンルの、この語を含むより長い語。
 * その長い語自体が source / title に含まれるときだけ、この語は負ける
 * （articleMatchesGenre と同じ。「copilot」だけでは「github」を消さない）。
 */
function shadowingKeywords(slug: GenreSlug, keyword: string): string[] {
  return ARTICLE_GENRES.filter((other) => other.slug !== slug).flatMap((other) =>
    other.keywords.filter(
      (otherKeyword) =>
        otherKeyword.length > keyword.length && otherKeyword.includes(keyword),
    ),
  );
}

/**
 * source と title をつないだ文字列が、そのジャンルに当たるか。
 * articleMatchesGenre と同じ規則。大文字小文字はこちらで揃える。
 */
export function haystackMatchesGenre(haystack: string, slug: GenreSlug): boolean {
  const lowered = haystack.toLowerCase();
  const genre = genreBySlug(slug);
  return genre.keywords.some((keyword) => {
    if (!lowered.includes(keyword)) return false;
    return !shadowingKeywords(slug, keyword).some((otherKeyword) =>
      lowered.includes(otherKeyword),
    );
  });
}

function keywordHitSql(keyword: string, params: unknown[]): string {
  params.push(keyword);
  return `strpos(${HAYSTACK_SQL}, $${params.length}) > 0`;
}

/** 1ジャンルに一致する条件。語はパラメータで渡す */
export function genreMatchSql(slug: GenreSlug, params: unknown[]): string {
  const clauses = genreBySlug(slug).keywords.map((keyword) => {
    const hit = keywordHitSql(keyword, params);
    const blockers = shadowingKeywords(slug, keyword).map((otherKeyword) =>
      keywordHitSql(otherKeyword, params),
    );
    if (blockers.length === 0) return hit;
    return `(${hit} AND NOT (${blockers.join(" OR ")}))`;
  });
  return `(${clauses.join(" OR ")})`;
}

/** 大分類に属するジャンルのどれかに一致する */
export function categoryMatchSql(category: CategorySlug, params: unknown[]): string {
  const genres = ARTICLE_GENRES.filter((genre) => genre.category === category);
  if (genres.length === 0) return "FALSE";
  return `(${genres.map((genre) => genreMatchSql(genre.slug, params)).join(" OR ")})`;
}

/**
 * 母集団の中に、そのジャンルの記事が1件でもあるか。
 * 本文は返さず、ジャンルごとの真偽だけを1行で返す。
 */
export function genreFlagSelect(params: unknown[]): string {
  return ARTICLE_GENRES.map((genre) => {
    if (!GENRE_SLUG_PATTERN.test(genre.slug)) {
      throw new Error(`unsafe genre slug: ${genre.slug}`);
    }
    return `bool_or(${genreMatchSql(genre.slug, params)}) AS "${genre.slug}"`;
  }).join(",\n  ");
}

export function genreSlugsFromFlags(
  row: Record<string, unknown> | undefined,
): Set<GenreSlug> {
  const present = new Set<GenreSlug>();
  if (!row) return present;
  for (const genre of ARTICLE_GENRES) {
    const value = row[genre.slug];
    if (value === true || value === "t" || value === "true") present.add(genre.slug);
  }
  return present;
}
