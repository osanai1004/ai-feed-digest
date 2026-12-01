import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ARTICLES_API_PAGE_DEFAULT, ARTICLES_API_PAGE_MAX } from "./constants";
import { parseArticlesListParams } from "./articlePage";

describe("parseArticlesListParams", () => {
  it("defaults to the first page", () => {
    assert.deepEqual(parseArticlesListParams(new URLSearchParams()), {
      page: 1,
      pageSize: ARTICLES_API_PAGE_DEFAULT,
    });
  });

  it("caps an oversized limit", () => {
    assert.deepEqual(
      parseArticlesListParams(new URLSearchParams("page=2&limit=10000")),
      { page: 2, pageSize: ARTICLES_API_PAGE_MAX },
    );
  });

  it("ignores a limit that is not a positive integer", () => {
    assert.equal(
      parseArticlesListParams(new URLSearchParams("limit=0")).pageSize,
      ARTICLES_API_PAGE_DEFAULT,
    );
    assert.equal(
      parseArticlesListParams(new URLSearchParams("limit=-4")).pageSize,
      ARTICLES_API_PAGE_DEFAULT,
    );
    assert.equal(
      parseArticlesListParams(new URLSearchParams("limit=abc")).pageSize,
      ARTICLES_API_PAGE_DEFAULT,
    );
    assert.equal(
      parseArticlesListParams(new URLSearchParams("page=0")).page,
      1,
    );
  });

  it("keeps a limit inside the cap", () => {
    assert.equal(
      parseArticlesListParams(new URLSearchParams("limit=1")).pageSize,
      1,
    );
  });
});
