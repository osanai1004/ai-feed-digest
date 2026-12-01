"use client";

import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";
import { ArticleCard } from "@/components/article-card";
import {
  ArticleListControls,
  FilterDisclosure,
} from "@/components/article-list-controls";
import { ArticleResultsHeader } from "@/components/article-results-header";
import { ArticlePagination } from "@/components/article-pagination";
import { EmptyArticles } from "@/components/empty-articles";
import { EmptyState } from "@/components/ui/empty-state";
import { LocalSaveNotice } from "@/components/local-save-notice";
import { WatchKeywordEditor } from "@/components/watch-keyword-editor";
import {
  articleSearchText,
  showXChannelSort,
  type ArticleListQuery,
} from "@/lib/articleFilters";
import { bundleSourceBursts, type ArticleListEntry } from "@/lib/sourceBurst";
import {
  LIBRARY_FILTER_PAGE_SIZE,
  LIBRARY_STATUS_FILTERS,
  type CategorySlug,
  type GenreSlug,
  type LibraryStatusFilterSlug,
} from "@/lib/constants";
import {
  isRead,
  isSaved,
  matchedWatchKeyword,
  type LibraryArticleRef,
} from "@/lib/library";
import { libraryActions, useLibrary } from "@/lib/libraryStore";
import { summaryHash } from "@/lib/summaryHash";
import { isMetricSort } from "@/lib/xMetrics";
import type { Article } from "@/lib/types";

type CategoryOption = {
  slug: CategorySlug;
  label: string;
  hint?: string;
};

type GenreOption = {
  slug: GenreSlug;
  label: string;
};

type Props = {
  /** ヒーローなど、絞り込みカードの前に置くもの */
  mast: ReactNode;
  /** 今のページの記事だけ */
  articles: Article[];
  query: ArticleListQuery;
  categories: CategoryOption[];
  genres: GenreOption[];
  /** 種別まで含めた全件数 */
  resultCount: number;
  /** 種別で絞る前の件数 */
  totalCount: number;
  page: number;
  totalPages: number;
};

function toRef(article: Article): LibraryArticleRef {
  return {
    id: article.id,
    url: article.url,
    title: article.title,
    source: article.source,
    publishedAt: article.publishedAt,
  };
}

const EMPTY_STATUS_MESSAGES: Record<
  Exclude<LibraryStatusFilterSlug, "all">,
  { title: string; body: string }
> = {
  unread: {
    title: "未読の記事はありません",
    body: "この条件の記事はすべて既読です。おつかれさまでした。",
  },
  saved: {
    title: "「あとで読む」に保存した記事はありません",
    body: "記事カードの「あとで読む」ボタンで、この端末に保存できます。",
  },
  watched: {
    title: "ウォッチに一致する記事はありません",
    body: "上の「ウォッチキーワード」から気になる語を登録すると、一致した記事をここで絞り込めます。",
  },
};

export function ArticleListView({
  mast,
  articles,
  query,
  categories,
  genres,
  resultCount,
  totalCount,
  page,
  totalPages,
}: Props) {
  const { ready, data } = useLibrary();
  const [status, setStatus] = useState<LibraryStatusFilterSlug>("all");
  const [visibleCount, setVisibleCount] = useState(LIBRARY_FILTER_PAGE_SIZE);
  const [noticeOpen, setNoticeOpen] = useState(false);

  const watchedKeywordByArticle = useMemo(() => {
    const map = new Map<string, string | null>();
    for (const article of articles) {
      map.set(
        article.id,
        data.watchKeywords.length > 0
          ? matchedWatchKeyword(articleSearchText(article), data.watchKeywords)
          : null,
      );
    }
    return map;
  }, [articles, data.watchKeywords]);

  const statusCounts = useMemo(() => {
    let unread = 0;
    let saved = 0;
    let watched = 0;
    for (const article of articles) {
      if (!isRead(data, article.id)) unread += 1;
      if (isSaved(data, article.id)) saved += 1;
      if (watchedKeywordByArticle.get(article.id)) watched += 1;
    }
    return { all: articles.length, unread, saved, watched };
  }, [articles, data, watchedKeywordByArticle]);

  const statusFiltered = useMemo(() => {
    switch (status) {
      case "unread":
        return articles.filter((article) => !isRead(data, article.id));
      case "saved":
        return articles.filter((article) => isSaved(data, article.id));
      case "watched":
        return articles.filter((article) =>
          Boolean(watchedKeywordByArticle.get(article.id)),
        );
      default:
        return articles;
    }
  }, [articles, data, status, watchedKeywordByArticle]);

  // 記事はサーバーが1ページ分だけ渡す。ページ番号は URL のまま。
  // 端末内の未読・保存・ウォッチは、このページの記事だけを対象にする。
  const bundled = useMemo(() => {
    const source = status === "all" ? articles : statusFiltered;
    // 数値の並び替えと古い順は、新しい順を前提にした公開時刻の束ねを外し、並びを崩さない。
    if (
      (showXChannelSort(query) && isMetricSort(query.sort)) ||
      query.order === "old"
    ) {
      return source.map((article) => ({ kind: "article" as const, article }));
    }
    return bundleSourceBursts(source);
  }, [articles, query, status, statusFiltered]);
  const visibleItems: ArticleListEntry[] =
    status === "all" ? bundled : bundled.slice(0, visibleCount);

  function changeStatus(next: LibraryStatusFilterSlug) {
    setStatus(next);
    setVisibleCount(LIBRARY_FILTER_PAGE_SIZE);
  }

  function handleToggleSaved(article: Article) {
    if (!isSaved(data, article.id) && !data.noticeAcknowledged) {
      setNoticeOpen(true);
    }
    libraryActions.toggleSaved(toRef(article), summaryHash(article.summary));
  }

  function handleToggleRead(article: Article) {
    libraryActions.setRead(toRef(article), !isRead(data, article.id));
  }

  function closeNotice() {
    libraryActions.acknowledgeNotice();
    setNoticeOpen(false);
  }

  const activeFilter = LIBRARY_STATUS_FILTERS.find((f) => f.slug === status);

  const keywordCount = data.watchKeywords.length;

  return (
    <>
      <div className="home-mast">
        {mast}
        <ArticleListControls
          q={query.q}
          channel={query.channel}
          category={query.category}
          genre={query.genre}
          window={query.window}
          order={query.order}
          sort={query.sort}
          categories={categories}
          genres={genres}
        >
          <div className="filter-panel-block is-ruled">
            <div className="filter-panel-label-row">
              <p id="filter-device-label" className="ui-section-label">
                この端末の記録
              </p>
              {ready ? (
                <p className="filter-panel-meta is-accent">
                  このページの未読 {statusCounts.unread}件
                </p>
              ) : null}
            </div>
            <div
              className="flex flex-wrap gap-2"
              role="group"
              aria-labelledby="filter-device-label"
            >
              {LIBRARY_STATUS_FILTERS.map((filter) => {
                const active = status === filter.slug;
                return (
                  <button
                    key={filter.slug}
                    type="button"
                    aria-pressed={active}
                    onClick={() => changeStatus(filter.slug)}
                    className={`ui-chip cursor-pointer transition${active ? " ui-chip-brand" : " ui-chip-soft"}`}
                  >
                    {filter.label}
                    {ready && filter.slug !== "all"
                      ? ` (${statusCounts[filter.slug]})`
                      : ""}
                  </button>
                );
              })}
            </div>

            {status !== "all" && activeFilter ? (
              <p className="filter-panel-status">
                「{activeFilter.label}」{statusFiltered.length}件を表示中
                <button
                  type="button"
                  onClick={() => changeStatus("all")}
                  className="ml-2 font-bold text-[var(--accent)] underline-offset-4 hover:underline"
                >
                  すべてに戻す
                </button>
              </p>
            ) : null}

            <p className="filter-panel-note">
              保存・既読・ウォッチはこの端末のブラウザにのみ記録されます（ログイン同期なし）。
              件数は、いま開いているページの記事だけを数えています。
              <Link
                href="/library"
                className="ml-1 font-bold text-[var(--accent)] underline-offset-4 hover:underline"
              >
                保存データの管理 →
              </Link>
            </p>
          </div>

          <FilterDisclosure
            label="ウォッチキーワード"
            hint={keywordCount > 0 ? null : "未登録"}
            value={keywordCount > 0 ? `${keywordCount}件` : null}
          >
            <WatchKeywordEditor keywords={data.watchKeywords} compact />
          </FilterDisclosure>
        </ArticleListControls>
      </div>

      <ArticleResultsHeader
        channel={query.channel}
        listWindow={query.window}
        q={query.q}
        refined={Boolean(query.category || query.genre)}
        resultCount={resultCount}
        totalCount={totalCount}
      />

      <section className="grid gap-3 sm:gap-3.5">
        {visibleItems.length === 0 ? (
          status === "all" ? (
            <EmptyArticles query={query} />
          ) : (
            <EmptyState
              title={EMPTY_STATUS_MESSAGES[status].title}
              body={EMPTY_STATUS_MESSAGES[status].body}
            >
              <button
                type="button"
                onClick={() => changeStatus("all")}
                className="ui-action-btn"
              >
                すべての記事に戻る
              </button>
            </EmptyState>
          )
        ) : (
          visibleItems.map((entry, index) => {
            if (entry.kind === "article") {
              return (
                <ArticleCard
                  key={entry.article.id}
                  article={entry.article}
                  index={index}
                  saved={isSaved(data, entry.article.id)}
                  read={isRead(data, entry.article.id)}
                  watchedKeyword={
                    watchedKeywordByArticle.get(entry.article.id) ?? null
                  }
                  onToggleSaved={() => handleToggleSaved(entry.article)}
                  onToggleRead={() => handleToggleRead(entry.article)}
                />
              );
            }

            const [primary, ...rest] = entry.articles;
            return (
              <div key={primary.id} className="grid gap-3">
                <ArticleCard
                  article={primary}
                  index={index}
                  saved={isSaved(data, primary.id)}
                  read={isRead(data, primary.id)}
                  watchedKeyword={watchedKeywordByArticle.get(primary.id) ?? null}
                  onToggleSaved={() => handleToggleSaved(primary)}
                  onToggleRead={() => handleToggleRead(primary)}
                />
                <details className="rounded-[var(--radius-card)] border border-[var(--hairline)] bg-[var(--card-soft)] px-4 py-3">
                  <summary className="cursor-pointer text-[13px] font-extrabold text-[var(--ink-soft)]">
                    {entry.source} の近い更新 あと{rest.length}件
                  </summary>
                  <div className="mt-3 grid gap-3">
                    {rest.map((article, restIndex) => (
                      <ArticleCard
                        key={article.id}
                        article={article}
                        index={restIndex}
                        saved={isSaved(data, article.id)}
                        read={isRead(data, article.id)}
                        watchedKeyword={
                          watchedKeywordByArticle.get(article.id) ?? null
                        }
                        onToggleSaved={() => handleToggleSaved(article)}
                        onToggleRead={() => handleToggleRead(article)}
                      />
                    ))}
                  </div>
                </details>
              </div>
            );
          })
        )}
      </section>

      {status === "all" && totalPages > 1 ? (
        <ArticlePagination
          q={query.q}
          channel={query.channel}
          category={query.category}
          genre={query.genre}
          window={query.window}
          order={query.order}
          sort={query.sort}
          page={page}
          totalPages={totalPages}
          total={resultCount}
        />
      ) : status !== "all" && bundled.length > visibleCount ? (
        <div className="mt-6 text-center">
          <button
            type="button"
            onClick={() =>
              setVisibleCount((count) => count + LIBRARY_FILTER_PAGE_SIZE)
            }
            className="ui-action-btn"
          >
            もっと見る（残り{bundled.length - visibleCount}件）
          </button>
        </div>
      ) : null}

      <LocalSaveNotice open={noticeOpen} onClose={closeNotice} />
    </>
  );
}
