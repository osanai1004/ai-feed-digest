import assert from "node:assert/strict";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { GET } from "../app/api/articles/route";
import { ARTICLES_API_PAGE_DEFAULT, ARTICLES_API_PAGE_MAX } from "./constants";
import type { Article } from "./types";

const SECRET = "test-ingest-secret";
const DATA_FILE = path.join(process.cwd(), "data", "articles.json");

const savedDatabaseUrl = process.env.DATABASE_URL;
const savedSecret = process.env.INGEST_SECRET;

function authRequest(pathAndQuery: string, secret = SECRET) {
  return new Request(`http://localhost${pathAndQuery}`, {
    headers: { Authorization: `Bearer ${secret}` },
  });
}

function fakeArticle(index: number): Article {
  const publishedAt = new Date(Date.UTC(2026, 0, 1) + index * 60_000).toISOString();
  return {
    id: `cap-${String(index).padStart(3, "0")}`,
    source: "OpenAI",
    title: `cap ${index}`,
    url: `https://example.com/cap/${index}`,
    publishedAt,
    createdAt: publishedAt,
    summary: {
      general: { conclusion: "c", detail: "", situations: [], terms: [] },
      engineer: { conclusion: "c", detail: "", situations: [], terms: [] },
    },
  };
}

describe("GET /api/articles", { concurrency: 1 }, () => {
  before(() => {
    delete process.env.DATABASE_URL;
    process.env.INGEST_SECRET = SECRET;
    if (existsSync(DATA_FILE)) rmSync(DATA_FILE);
  });

  after(() => {
    if (existsSync(DATA_FILE)) rmSync(DATA_FILE);
    if (savedDatabaseUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = savedDatabaseUrl;
    if (savedSecret === undefined) delete process.env.INGEST_SECRET;
    else process.env.INGEST_SECRET = savedSecret;
  });

  it("未認証の全件一覧は 401", async () => {
    const response = await GET(new Request("http://localhost/api/articles"));
    assert.equal(response.status, 401);
    const body = await response.json();
    assert.equal(body.error, "Unauthorized");
    assert.equal(body.articles, undefined);
  });

  it("違う合言葉の全件一覧は 401", async () => {
    const response = await GET(authRequest("/api/articles", "wrong-secret"));
    assert.equal(response.status, 401);
  });

  it("合言葉つきの全件一覧は 200 で、1ページだけ返す", async () => {
    const response = await GET(authRequest("/api/articles"));
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.page, 1);
    assert.equal(body.pageSize, ARTICLES_API_PAGE_DEFAULT);
    assert.equal(body.articles.length, ARTICLES_API_PAGE_DEFAULT);
    assert.ok(body.count > body.articles.length);
    assert.ok(body.totalPages > 1);
    const pageTwo = await GET(authRequest("/api/articles?page=2"));
    const second = await pageTwo.json();
    assert.equal(pageTwo.status, 200);
    assert.equal(second.page, 2);
    assert.ok(second.articles.length > 0);
    assert.equal(second.articles[0].id === body.articles[0].id, false);
  });

  it("id 指定は合言葉なしで 200", async () => {
    const response = await GET(
      new Request("http://localhost/api/articles?id=seed-openai-news"),
    );
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.count, 1);
    assert.equal(body.articles.length, 1);
    assert.equal(body.articles[0].id, "seed-openai-news");
  });

  it("limit が大きくてもページサイズの上限で切る", async () => {
    mkdirSync(path.dirname(DATA_FILE), { recursive: true });
    const articles = Array.from({ length: 80 }, (_, index) => fakeArticle(index));
    writeFileSync(DATA_FILE, JSON.stringify(articles));
    try {
      const response = await GET(authRequest("/api/articles?limit=10000"));
      assert.equal(response.status, 200);
      const body = await response.json();
      assert.equal(body.pageSize, ARTICLES_API_PAGE_MAX);
      assert.equal(body.articles.length, ARTICLES_API_PAGE_MAX);
      assert.equal(body.count, 80);
      assert.ok(body.articles.length < body.count);
      const newest = body.articles[0].id;
      assert.equal(newest, "cap-079");
    } finally {
      rmSync(DATA_FILE);
    }
  });
});
