import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ARTICLES_API_PAGE_MAX, ARTICLES_PER_PAGE } from "./constants";
import {
  buildHomeSummaryQuery,
  buildListCountQuery,
  buildListQuery,
} from "./articleQueries";
import { articlePageMeta } from "./articleFilters";

const now = new Date("2026-12-01T00:00:00.000Z");

describe("article page bounds", () => {
  it("clamps the page and keeps a zero-result list on page 1", () => {
    assert.deepEqual(articlePageMeta(0, 4, 20), {
      page: 1,
      pageSize: 20,
      total: 0,
      totalPages: 1,
      offset: 0,
    });
    assert.equal(articlePageMeta(1037, 999, 20).page, 52);
    assert.equal(articlePageMeta(1037, 999, 20).offset, 51 * 20);
    assert.equal(articlePageMeta(45, 2, ARTICLES_PER_PAGE).offset, 20);
  });
});

describe("buildListQuery", () => {
  it("caps 「すべて」 to one page and keeps newest-first order", () => {
    const query = buildListQuery({
      q: "",
      channel: "all",
      window: "all",
      order: "new",
      sort: "latest",
      now,
      limit: ARTICLES_PER_PAGE,
      offset: 0,
    });
    assert.match(query.text, /ORDER BY COALESCE\(published_at, created_at\) DESC, id DESC/);
    assert.match(query.text, /LIMIT \$1 OFFSET \$2/);
    assert.deepEqual(query.params, [ARTICLES_PER_PAGE, 0]);
    assert.equal(query.text.includes("interval '72 hours'"), false);
    assert.equal(query.text.includes("origin ="), false);
  });

  it("keeps the 3-day window, X channel, and metric sort with NULLS LAST", () => {
    const query = buildListQuery({
      q: "",
      channel: "x",
      window: "3d",
      order: "old",
      sort: "reposts",
      now,
      limit: 20,
      offset: 20,
    });
    assert.match(query.text, /origin = 'x'/);
    assert.match(query.text, /interval '72 hours'/);
    assert.match(
      query.text,
      /ORDER BY reposts DESC NULLS LAST, COALESCE\(published_at, created_at\) ASC, id ASC/,
    );
    assert.equal(query.params.at(-2), 20);
    assert.equal(query.params.at(-1), 20);
  });

  it("filters official articles without treating them as X", () => {
    const query = buildListQuery({
      q: "",
      channel: "official",
      window: "all",
      order: "new",
      sort: "latest",
      now,
      limit: 20,
    });
    assert.match(query.text, /origin IS DISTINCT FROM 'x'/);
  });

  it("refuses a limit above the cap", () => {
    assert.throws(
      () =>
        buildListQuery({
          q: "",
          channel: "all",
          window: "all",
          order: "new",
          sort: "latest",
          now,
          limit: ARTICLES_API_PAGE_MAX + 1,
        }),
      /limit must be an integer/,
    );
  });

  it("puts genre keywords in parameters, including the longer keyword that wins", () => {
    const query = buildListQuery({
      q: "",
      channel: "all",
      window: "all",
      order: "new",
      sort: "latest",
      now,
      genre: "github",
      limit: 20,
    });
    assert.equal(query.params.includes("github"), true);
    assert.equal(query.params.includes("github copilot"), true);
    assert.match(query.text, /LIMIT /);
  });

  it("counts the home scope without returning article bodies", () => {
    const summary = buildHomeSummaryQuery({
      q: "",
      channel: "x",
      window: "all",
      now,
      category: "ai-models",
    });
    assert.match(summary.text, /scope_count/);
    assert.match(summary.text, /filtered_count/);
    assert.match(summary.text, /bool_or\(/);
    assert.equal(summary.text.includes("summary_json"), false);
    assert.equal(summary.params.includes("openai"), true);
    const count = buildListCountQuery({
      q: "",
      channel: "all",
      window: "all",
      now,
    });
    assert.match(count.text, /SELECT COUNT\(\*\)::int AS count FROM articles$/);
    assert.deepEqual(count.params, []);
  });
});
