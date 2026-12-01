import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { articleMatchesGenre } from "./articleFilters";
import { ARTICLE_GENRES } from "./constants";
import { haystackMatchesGenre } from "./genreMatch";
import { SEED_ARTICLES } from "./seed";
import type { Article } from "./types";

function article(source: string, title: string): Article {
  return {
    id: `${source}-${title}`,
    source,
    title,
    url: "https://example.com/post",
    publishedAt: "2026-10-01T00:00:00.000Z",
    createdAt: "2026-10-01T00:00:00.000Z",
    summary: {
      general: { conclusion: "a", detail: "", situations: [], terms: [] },
      engineer: { conclusion: "a", detail: "", situations: [], terms: [] },
    },
  };
}

function agrees(item: Article) {
  const haystack = `${item.source}\n${item.title}`;
  for (const genre of ARTICLE_GENRES) {
    assert.equal(
      haystackMatchesGenre(haystack, genre.slug),
      articleMatchesGenre(item, genre.slug),
      `${item.source} / ${item.title} / ${genre.slug}`,
    );
  }
}

describe("genre match used by SQL", () => {
  it("matches the screen rules on every sample article", () => {
    for (const item of SEED_ARTICLES) agrees(item);
  });

  it("lets the longer keyword win, and keeps unrelated genres", () => {
    for (const item of [
      article("Claude Code", "Changelog"),
      article("Claude", "New model"),
      article("GitHub", "GitHub Copilot agent mode"),
      article("GitHub Changelog", "Actions"),
      article("Cloudflare", "Security update for a CVE"),
      article("OpenAI", "API update"),
      article("GitHub", "Copilot とは別の更新"),
    ]) {
      agrees(item);
    }
  });
});
