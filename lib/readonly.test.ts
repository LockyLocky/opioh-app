import { test } from "node:test";
import assert from "node:assert/strict";
import { readOnlyRepo, REPO_READS, REPO_WRITES } from "./db/readonly.ts";
import { createDemoRepo } from "./db/demo.ts";

class Blocked extends Error {}
const block = (): never => { throw new Blocked("blocked"); };

test("every repo call is classed as a read or a write", () => {
  const known = new Set<string>([...REPO_READS, ...REPO_WRITES]);
  const missing = Object.keys(createDemoRepo()).filter((k) => !known.has(k));
  assert.deepEqual(missing, [], `classify these in lib/db/readonly.ts: ${missing.join(", ")}`);
});

test("reads work and every write is blocked in the sample company", async () => {
  const repo = readOnlyRepo(createDemoRepo(), block);
  const before = await repo.listTickets();
  assert.ok(before.length > 0);
  assert.throws(() => repo.assertWritable(), Blocked);
  await assert.rejects(async () => repo.createTicket({ project_id: "", work_date: "2026-11-30", title: "x", description: "", gc_reference: "", labor: [], materials: [], equipment: [] }), Blocked);
  await assert.rejects(async () => repo.setStatus(before[0].id, "billed"), Blocked);
  await assert.rejects(async () => repo.insert("daily_reports", [{}]), Blocked);
  await assert.rejects(async () => repo.updateCompany({ name: "Hacked" }), Blocked);
  assert.equal((await repo.listTickets()).length, before.length);
  assert.notEqual((await repo.getCompany()).name, "Hacked");
});
