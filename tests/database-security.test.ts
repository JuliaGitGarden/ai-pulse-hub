import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";

const db = new PGlite();
const users = Array.from({ length: 4 }, (_, i) => `00000000-0000-4000-8000-00000000000${i + 1}`);
const expired = "10000000-0000-4000-8000-000000000001";
const current = "10000000-0000-4000-8000-000000000002";
const unsaved = "10000000-0000-4000-8000-000000000003";

async function asRole(role: "anon" | "authenticated" | "service_role", user = "") {
  await db.exec(`RESET ROLE; SET ROLE ${role}`);
  await db.query("SELECT set_config('request.jwt.claim.sub', $1, false)", [user]);
}

beforeAll(async () => {
  await db.exec(`
    CREATE ROLE anon;
    CREATE ROLE authenticated;
    CREATE ROLE service_role BYPASSRLS;
    CREATE SCHEMA auth;
    CREATE TABLE auth.users(id uuid PRIMARY KEY);
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
      $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    GRANT USAGE ON SCHEMA auth TO anon, authenticated;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO anon, authenticated;
  `);
  for (const migration of ["0001_initial_schema", "0002_prelaunch_security"]) {
    await db.exec(readFileSync(`supabase/migrations/${migration}.sql`, "utf8"));
  }
}, 30000);

beforeEach(async () => {
  await db.exec("RESET ROLE; TRUNCATE auth.users, tag_catalog, pulse_items, user_bookmarks, pipeline_runs, manual_sync_cooldown");
  for (const user of users) await db.query("INSERT INTO auth.users VALUES ($1)", [user]);
  await db.exec("INSERT INTO tag_catalog (slug,label,tag_group) VALUES ('mcp','MCP','domain')");
  for (const [id, age] of [[expired, 65], [current, 0], [unsaved, 65]]) {
    await db.query(`INSERT INTO pulse_items(id, title, source_url, canonical_url, source_name,
      summary_bullets, category, published_at, ingested_at)
      VALUES ($1, 'Example', $2, $2, 'Feed', '{Summary}', 'social_buzz',
      now() - make_interval(days => $3), now() - make_interval(days => $3))`,
      [id, "https://example.org/" + id, age]);
  }
  await db.query("INSERT INTO user_bookmarks(user_id,item_id) VALUES ($1,$2)", [users[0], expired]);
}, 30000);

afterAll(() => db.close());

it("denies anonymous bookmark access, old items, TRUNCATE, and the cleanup RPC", async () => {
  await asRole("anon");
  expect((await db.query("SELECT id FROM pulse_items")).rows).toEqual([{ id: current }]);
  for (const sql of ["SELECT * FROM user_bookmarks", "TRUNCATE user_bookmarks",
    "SELECT * FROM existing_ingestion_urls(ARRAY[\x27https://example.org\x27])", "SELECT * FROM pipeline_runs", "SELECT purge_expired_pulse_items()"]) {
    await expect(db.exec(sql)).rejects.toMatchObject({ code: "42501" });
  }
});

it("isolates four identities on SELECT, INSERT and DELETE, including previously public UUIDs", async () => {
  for (const user of users) {
    await asRole("authenticated", user);
    await db.query("INSERT INTO user_bookmarks(user_id,item_id) VALUES ($1,$2)", [user, current]);
  }
  for (const user of users) {
    await asRole("authenticated", user);
    const bookmarks = await db.query<{ user_id: string }>("SELECT user_id,item_id FROM user_bookmarks");
    expect(bookmarks.rows.every(row => row.user_id === user)).toBe(true);
    expect(bookmarks.rows.length).toBe(user === users[0] ? 2 : 1);
    expect((await db.query("SELECT id FROM pulse_items WHERE id=$1", [expired])).rows.length)
      .toBe(user === users[0] ? 1 : 0);
    if (user !== users[0]) {
      await expect(db.query("INSERT INTO user_bookmarks(user_id,item_id) VALUES ($1,$2)", [user, expired]))
        .rejects.toMatchObject({ code: "42501" });
      expect((await db.query("DELETE FROM user_bookmarks WHERE user_id=$1 RETURNING item_id", [users[0]])).rows).toEqual([]);
    }
    const other = users.find(id => id !== user);
    await expect(db.query("INSERT INTO user_bookmarks(user_id,item_id) VALUES ($1,$2)", [other, current]))
      .rejects.toMatchObject({ code: "42501" });
    expect((await db.query("DELETE FROM user_bookmarks WHERE item_id=$1 RETURNING user_id", [current])).rows)
      .toEqual([{ user_id: user }]);
  }
});

it("permits normal Quick-Add, enforces tags and URL schemes, and denies privileged columns", async () => {
  await asRole("authenticated", users[0]);
  const insert = `INSERT INTO pulse_items(title,source_name,summary_bullets,category,
    tags,source_url,canonical_url,submitted_by)
    VALUES ('Item','Manual','{Summary}','social_buzz',$1,$2,$2,auth.uid()) RETURNING tags`;
  expect((await db.query(insert, [["mcp","mcp"], "https://example.org/new"])).rows).toEqual([{ tags: ["mcp"] }]);
  for (const tags of [["missing"], [null]]) {
    await expect(db.query(insert, [tags, "https://example.org/invalid"])).rejects.toMatchObject({ code: "23503" });
  }
  for (const link of ["javascript:alert(1)", "data:text/html,test"]) {
    await expect(db.query(insert, [[], link])).rejects.toMatchObject({ code: "23514" });
  }
  for (const sql of ["TRUNCATE tag_catalog", "UPDATE pulse_items SET title='bad'",
    "INSERT INTO pulse_items (published_at) VALUES ('infinity')", "SELECT error_summary FROM pipeline_runs",
    "SELECT purge_expired_pulse_items()"]) {
    await expect(db.exec(sql)).rejects.toMatchObject({ code: "42501" });
  }
});

it("runs cleanup with service privileges and retains the other user's saved item", async () => {
  await asRole("service_role");
  const config = await db.query<{ prosecdef: boolean; proconfig: string[] }>(`SELECT proname, prosecdef, proconfig FROM pg_proc WHERE oid IN (
    'public.purge_expired_pulse_items()'::regprocedure, 'public.enforce_pulse_item_tags_exist()'::regprocedure)`);
  expect(config.rows).toHaveLength(2);
  for (const fn of config.rows) {
    expect(fn.prosecdef).toBe(false);
    expect(fn.proconfig).toContain('search_path=""');
  }
  expect((await db.query("SELECT purge_expired_pulse_items() AS count")).rows).toEqual([{ count: 1 }]);
  expect((await db.query("SELECT id FROM pulse_items WHERE id=$1", [expired])).rows).toEqual([{ id: expired }]);
  expect((await db.query("SELECT id FROM pulse_items WHERE id=$1", [unsaved])).rows).toEqual([]);
  const urls = [current, expired, unsaved].map(id => "https://example.org/" + id);
  expect((await db.query("SELECT * FROM existing_ingestion_urls($1)", [urls])).rows)
    .toEqual([{ canonical_url: urls[0] }]);
});

it("cannot use a duplicate URL after cleanup to distinguish another user's retained item", async () => {
  await asRole("service_role");
  await db.exec("SELECT purge_expired_pulse_items()");
  await asRole("authenticated", users[2]);
  for (const id of [expired, unsaved]) {
    const url = "https://example.org/" + id;
    const insert = `INSERT INTO pulse_items(title,source_name,summary_bullets,category,
      source_url,canonical_url,submitted_by) VALUES ('Resubmission','Manual','{Summary}',
      'social_buzz',$1,$1,auth.uid()) RETURNING id`;
    const result = await db.query<{ id: string }>(insert, [url]);
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]?.id).not.toBe(id);
    await expect(db.query(insert, [url])).rejects.toMatchObject({ code: "23505" });
  }
  await asRole("authenticated", users[0]);
  expect((await db.query("SELECT item_id FROM user_bookmarks")).rows).toEqual([{ item_id: expired }]);
});

it("limits manual sync claims to the service role and reserves the cooldown before completion", async () => {
  await asRole("authenticated", users[0]);
  await expect(db.exec("SELECT claim_manual_sync()")).rejects.toMatchObject({ code: "42501" });
  await asRole("service_role");
  const claim = async () => (await db.query<{ ok: boolean }>("SELECT claim_manual_sync() AS ok")).rows[0]?.ok;
  expect(await claim()).toBe(true);
  expect(await claim()).toBe(false);
  await db.exec("UPDATE manual_sync_cooldown SET claimed_at=now()-interval '3 minutes'");
  await db.exec("INSERT INTO pipeline_runs(job_type,status) VALUES ('ingest','success')");
  expect(await claim()).toBe(false);
  await db.exec("UPDATE pipeline_runs SET ran_at=now()-interval '3 minutes'");
  expect(await claim()).toBe(true);
});

it("runs the seed twice and blocks renaming or deleting an in-use tag", async () => {
  await asRole("service_role");
  const seed = readFileSync("supabase/seed.sql", "utf8");
  await db.exec(seed);
  const before = await db.query("SELECT count(*) FROM pulse_items");
  await db.exec(seed);
  expect((await db.query("SELECT count(*) FROM pulse_items")).rows).toEqual(before.rows);
  await expect(db.exec("DELETE FROM tag_catalog WHERE slug='mcp'")).rejects.toMatchObject({ code: "23503" });
  await expect(db.exec("UPDATE tag_catalog SET slug='renamed' WHERE slug='mcp'"))
    .rejects.toMatchObject({ code: "23503" });
  await db.exec("INSERT INTO tag_catalog(slug,label,tag_group) VALUES ('unused','Unused','domain')");
  await db.exec("UPDATE tag_catalog SET slug='renamed' WHERE slug='unused'");
  await db.exec("DELETE FROM tag_catalog WHERE slug='renamed'");
});
