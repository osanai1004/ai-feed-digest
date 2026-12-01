import {
  ARTICLE_CATEGORIES,
  ARTICLE_CHANNELS,
  ARTICLE_GENRES,
  ARTICLES_PER_PAGE,
  DEFAULT_ARTICLE_CHANNEL,
  DEFAULT_LIST_ORDER,
  DEFAULT_LIST_WINDOW,
  DEFAULT_X_LIST_SORT,
  LIST_ORDERS,
  LIST_WINDOWS,
  type ArticleChannel,
  type CategorySlug,
  type GenreSlug,
  type ListOrder,
  type ListWindow,
  type XListSort,
} from "./constants";
import { parseXListSort } from "./xMetrics";
import { isInListWindow, parseListWindow } from "./listWindow";
import type { Article } from "./types";

export type ArticleListQuery = {
  q: string;
  channel: ArticleChannel;
  category: CategorySlug | "";
  genre: GenreSlug | "";
  page: number;
  window: ListWindow;
  /** 期間側の並び順。並び替えが latest のときはこれだけで並べる */
  order: ListOrder;
  /** Xチャネル以外は常に latest */
  sort: XListSort;
};

function firstParam(
  value: string | string[] | undefined,
): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}

export function parseArticleListQuery(searchParams: {
  [key: string]: string | string[] | undefined;
}): ArticleListQuery {
  const q = (firstParam(searchParams.q) ?? "").trim();
  const categoryRaw = (firstParam(searchParams.category) ?? "")
    .trim()
    .toLowerCase();
  const category =
    ARTICLE_CATEGORIES.find((c) => c.slug === categoryRaw)?.slug ?? "";
  const genreRaw = (firstParam(searchParams.genre) ?? "").trim().toLowerCase();
  const genreMatch = ARTICLE_GENRES.find((g) => g.slug === genreRaw);
  // 大分類と矛盾するジャンルは無視する
  const genre =
    genreMatch && (!category || genreMatch.category === category)
      ? genreMatch.slug
      : "";
  const channelRaw = (firstParam(searchParams.channel) ?? "")
    .trim()
    .toLowerCase();
  const channel =
    ARTICLE_CHANNELS.find((item) => item.slug === channelRaw)?.slug ??
    DEFAULT_ARTICLE_CHANNEL;
  const pageRaw = Number.parseInt(firstParam(searchParams.page) ?? "1", 10);
  const page = Number.isFinite(pageRaw) && pageRaw > 0 ? pageRaw : 1;
  const window = parseListWindow(firstParam(searchParams.window));
  const order = parseListOrder(firstParam(searchParams.order));
  const sort =
    channel === "x"
      ? parseXListSort(firstParam(searchParams.sort))
      : DEFAULT_X_LIST_SORT;

  return { q, channel, category, genre, page, window, order, sort };
}

export function parseListOrder(value: string | undefined): ListOrder {
  const raw = (value ?? "").trim().toLowerCase();
  return LIST_ORDERS.find((item) => item.slug === raw)?.slug ?? DEFAULT_LIST_ORDER;
}

/** 件数見出し用。初期チャネル（X）のときは期間名だけにする */
export function listScopeLabel(
  channel: ArticleChannel,
  window: ListWindow,
): string {
  const windowLabel =
    LIST_WINDOWS.find((item) => item.slug === window)?.label ?? "直近3日";
  const channelLabel =
    ARTICLE_CHANNELS.find((item) => item.slug === channel)?.label ?? "All";
  if (channel === DEFAULT_ARTICLE_CHANNEL) return windowLabel;
  if (window === "all") return channelLabel;
  return `${channelLabel}・${windowLabel}`;
}

/** 一覧結果の見出し。検索条件ではなく、今見ている範囲の発見サマリ */
export function discoveryHeading(
  channel: ArticleChannel,
  window: ListWindow,
): string {
  return `${listScopeLabel(channel, window)}の発見`;
}

/** 検索語がある。前後の空白は検索に使わない */
export function isSearchQuery(query: Pick<ArticleListQuery, "q">): boolean {
  return query.q.trim().length > 0;
}

/**
 * 一覧の母集団。
 * 検索語があるときはチャネルと期間を外し、全記事から探す。
 * 検索語が空のときは、これまでどおりチャネルと期間で絞る。
 */
export function articlesInBrowseScope(
  articles: Article[],
  query: Pick<ArticleListQuery, "q" | "channel" | "window">,
  now: Date = new Date(),
): Article[] {
  if (isSearchQuery(query)) return articles;
  return filterByChannel(
    filterByListWindow(articles, query.window, now),
    query.channel,
  );
}

/**
 * Xのインプレッション・リポスト・いいね順を出してよいか。
 * 検索中は公式サイトも混ざるので、新しい順に固定して並びの操作は隠す。
 */
export function showXChannelSort(
  query: Pick<ArticleListQuery, "q" | "channel">,
): boolean {
  return query.channel === "x" && !isSearchQuery(query);
}

/** 検索中は発見見出しと取り違えない */
export function resultsHeading(
  query: Pick<ArticleListQuery, "q" | "channel" | "window">,
): string {
  if (isSearchQuery(query)) return "検索結果";
  return discoveryHeading(query.channel, query.window);
}

/** 入手元。未設定の origin は公式RSSとして扱う */
export function filterByChannel(
  articles: Article[],
  channel: ArticleChannel,
): Article[] {
  if (channel === "all") return articles;
  if (channel === "x") {
    return articles.filter((article) => article.origin === "x");
  }
  return articles.filter((article) => article.origin !== "x");
}

export function filterByListWindow(
  articles: Article[],
  window: ListWindow,
  now: Date = new Date(),
): Article[] {
  return articles.filter((article) =>
    isInListWindow(article.publishedAt, window, now),
  );
}

/** 検索・ウォッチキーワード照合に使う記事の全文テキスト */
export function articleSearchText(article: Article): string {
  const voices = [article.summary.general, article.summary.engineer];
  return [
    article.title,
    article.source,
    ...voices.flatMap((voice) => [
      voice.conclusion,
      voice.detail,
      ...voice.situations,
      ...voice.terms.flatMap((term) => [term.term, term.plain]),
    ]),
  ]
    .join("\n")
    .toLowerCase();
}

function genreHaystack(article: Article): string {
  return `${article.source}\n${article.title}`.toLowerCase();
}

/**
 * ソース名とタイトルが一致したジャンル。
 * 「claude code」のように長い語が短い語（claude）を含むときは、長い語のジャンルだけ残す。
 * 互いを含まない語（Cloudflare と security など）は両方残る。
 */
function genresMatchingArticle(article: Article) {
  const haystack = genreHaystack(article);
  const hits = ARTICLE_GENRES.map((genre) => ({
    genre,
    keywords: genre.keywords.filter((keyword) => haystack.includes(keyword)),
  })).filter((hit) => hit.keywords.length > 0);

  return hits
    .filter((hit) =>
      hit.keywords.some(
        (keyword) =>
          !hits.some(
            (other) =>
              other.genre.slug !== hit.genre.slug &&
              other.keywords.some(
                (otherKeyword) =>
                  otherKeyword.length > keyword.length &&
                  otherKeyword.includes(keyword),
              ),
          ),
      ),
    )
    .map((hit) => hit.genre);
}

export function articleMatchesGenre(
  article: Article,
  genreSlug: GenreSlug,
): boolean {
  return genresMatchingArticle(article).some((genre) => genre.slug === genreSlug);
}

export function articleMatchesCategory(
  article: Article,
  categorySlug: CategorySlug,
): boolean {
  return genresMatchingArticle(article).some(
    (genre) => genre.category === categorySlug,
  );
}

export function filterArticles(
  articles: Article[],
  query: Pick<ArticleListQuery, "q" | "category" | "genre">,
): Article[] {
  const needle = query.q.toLowerCase();

  return articles.filter((article) => {
    if (
      query.category &&
      !articleMatchesCategory(article, query.category)
    ) {
      return false;
    }
    if (query.genre && !articleMatchesGenre(article, query.genre)) {
      return false;
    }
    if (!needle) return true;
    return articleSearchText(article).includes(needle);
  });
}

/** 件数と要求ページから、はみ出したページ番号を端に寄せた位置を返す */
export function articlePageMeta(
  total: number,
  page: number,
  pageSize: number = ARTICLES_PER_PAGE,
): {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  offset: number;
} {
  const safeTotal = Math.max(0, total);
  const totalPages = Math.max(1, Math.ceil(safeTotal / pageSize));
  const safePage = Math.min(Math.max(page, 1), totalPages);
  return {
    page: safePage,
    pageSize,
    total: safeTotal,
    totalPages,
    offset: (safePage - 1) * pageSize,
  };
}

export function paginateArticles<T>(
  items: T[],
  page: number,
  pageSize: number = ARTICLES_PER_PAGE,
): {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  items: T[];
} {
  const meta = articlePageMeta(items.length, page, pageSize);
  return {
    page: meta.page,
    pageSize: meta.pageSize,
    total: meta.total,
    totalPages: meta.totalPages,
    items: items.slice(meta.offset, meta.offset + meta.pageSize),
  };
}

/** 記事本文を持たず、当たっているジャンルのスラッグだけから種別チップを作る */
export function categoriesFromPresence(present: ReadonlySet<string>) {
  return ARTICLE_CATEGORIES.filter((category) =>
    ARTICLE_GENRES.some(
      (genre) => genre.category === category.slug && present.has(genre.slug),
    ),
  );
}

/** 記事本文を持たず、当たっているジャンルのスラッグだけからソースチップを作る */
export function genresFromPresence(
  present: ReadonlySet<string>,
  category: CategorySlug | "" = "",
) {
  return ARTICLE_GENRES.filter((genre) => {
    if (category && genre.category !== category) return false;
    return present.has(genre.slug);
  });
}

/** 母集団に1件以上あるジャンル */
export function presentGenreSlugs(articles: Article[]): Set<GenreSlug> {
  const present = new Set<GenreSlug>();
  for (const genre of ARTICLE_GENRES) {
    if (articles.some((article) => articleMatchesGenre(article, genre.slug))) {
      present.add(genre.slug);
    }
  }
  return present;
}

/** 記事が1件以上あるジャンルだけ返す（大分類指定時はその系統のみ） */
export function availableGenres(
  articles: Article[],
  category: CategorySlug | "" = "",
) {
  return ARTICLE_GENRES.filter((genre) => {
    if (category && genre.category !== category) return false;
    return articles.some((article) => articleMatchesGenre(article, genre.slug));
  });
}

/** 記事が1件以上ある大分類だけ返す */
export function availableCategories(articles: Article[]) {
  return ARTICLE_CATEGORIES.filter((category) =>
    articles.some((article) => articleMatchesCategory(article, category.slug)),
  );
}

export function buildListHref(params: {
  q?: string;
  channel?: ArticleChannel;
  category?: string;
  genre?: string;
  page?: number;
  window?: ListWindow;
  order?: ListOrder;
  sort?: XListSort;
}): string {
  const sp = new URLSearchParams();
  const q = params.q?.trim();
  if (q) sp.set("q", q);
  if (params.channel && params.channel !== DEFAULT_ARTICLE_CHANNEL) {
    sp.set("channel", params.channel);
  }
  if (params.category) sp.set("category", params.category);
  if (params.genre) sp.set("genre", params.genre);
  if (params.window && params.window !== DEFAULT_LIST_WINDOW) {
    sp.set("window", params.window);
  }
  if (params.order && params.order !== DEFAULT_LIST_ORDER) {
    sp.set("order", params.order);
  }
  if (
    params.channel === "x" &&
    params.sort &&
    params.sort !== DEFAULT_X_LIST_SORT
  ) {
    sp.set("sort", params.sort);
  }
  if (params.page && params.page > 1) sp.set("page", String(params.page));
  const qs = sp.toString();
  return qs ? `/?${qs}` : "/";
}
