import { ArticleListView } from "@/components/article-list-view";
import { HomeHero } from "@/components/home-hero";
import { parseArticleListQuery } from "@/lib/articleFilters";
import { countMemos, queryHomeArticles } from "@/lib/store";

export const dynamic = "force-dynamic";

type Props = {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
};

export default async function HomePage({ searchParams }: Props) {
  const query = parseArticleListQuery(await searchParams);
  // 期間・チャネル・並び・種別は SQL 側。本文は今のページだけ読む
  const home = await queryHomeArticles(query);
  const memoCount = await countMemos();

  return (
    <main className="mx-auto min-h-full w-full max-w-3xl px-4 pb-24 pt-5 sm:px-6 sm:pt-7">
      <ArticleListView
        mast={
          <HomeHero
            lastUpdatedAt={home.lastUpdatedAt}
            memoCount={memoCount}
          />
        }
        articles={home.listed}
        query={query}
        categories={home.categories}
        genres={home.genres}
        resultCount={home.total}
        totalCount={home.scopeTotal}
        page={home.page}
        totalPages={home.totalPages}
      />
    </main>
  );
}
