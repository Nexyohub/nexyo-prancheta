import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const PLIST = fileURLToPath(new URL("../launchd/br.com.nexyohub.aprendizado.plist", import.meta.url));

test("o plist do aprendizado passa no plutil", { skip: !existsSync("/usr/bin/plutil") }, () => {
  const r = spawnSync("plutil", ["-lint", PLIST]);
  assert.equal(r.status, 0, r.stdout.toString() + r.stderr.toString());
});

test("a agenda do aprendizado roda todo dia às 8, 11, 14, 17 e 20, minuto 0, sem Weekday", () => {
  const xml = readFileSync(PLIST, "utf8").replace(/<!--[\s\S]*?-->/g, "");
  const bloco = xml.match(/<key>StartCalendarInterval<\/key>\s*<array>([\s\S]*?)<\/array>/);
  assert.ok(bloco, "StartCalendarInterval tem de ser uma lista");
  const entradas = [...bloco[1].matchAll(/<dict>([\s\S]*?)<\/dict>/g)].map(([, d]) =>
    Object.fromEntries([...d.matchAll(/<key>(\w+)<\/key>\s*<integer>(\d+)<\/integer>/g)].map(([, k, v]) => [k, Number(v)])),
  );
  assert.deepEqual(entradas, [8, 11, 14, 17, 20].map((Hour) => ({ Hour, Minute: 0 })));
});
