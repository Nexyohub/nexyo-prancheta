import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { CONCEITOS, validarLeitura } from "../producao-sites/referencias/validar-leituras.mjs";
import { montarLotes } from "../producao-sites/referencias/lotes.mjs";

const REF = fileURLToPath(new URL("../producao-sites/referencias/", import.meta.url));

const leitura = (extra = {}) => ({
  dominio: "exemplo.com",
  resumo: "Site de um estúdio de arquitetura com portfólio em grade e tipografia grande, fundo claro.",
  tipo_de_site: "portfólio de estúdio",
  secoes: [{ nome: "Hero", funcao: "apresenta o estúdio" }],
  sistema: { cores: "off-white e preto", tipografia: "grotesca grande", forma: "retas, sem raio" },
  movimento: ["entrada com ease cubic-bezier(0.22,1,0.36,1) em 600ms"],
  tecnica: ["CSS grid"],
  aprender: ["Hierarquia só por tamanho", "Respiro generoso entre blocos"],
  nichos: ["arquitetura"],
  conceitos: ["minimal-suico"],
  evitar: null,
  base: "ficha",
  ...extra,
});

test("CONCEITOS tem 18 slugs", () => assert.equal(CONCEITOS.length, 18));

test("leitura válida passa", () => {
  const r = validarLeitura(leitura(), "exemplo.com");
  assert.equal(r.ok, true);
});

test("conceito fora da lista falha citando conceitos", () => {
  const r = validarLeitura(leitura({ conceitos: ["neon"] }), "exemplo.com");
  assert.equal(r.ok, false);
  assert.ok(r.motivos.some((m) => m.includes("conceitos")));
});

test("nichos vazio falha", () => {
  assert.equal(validarLeitura(leitura({ nichos: [] }), "exemplo.com").ok, false);
});

test("domínio diferente falha", () => {
  assert.equal(validarLeitura(leitura(), "outro.com").ok, false);
});

test("campo a mais é removido sem falhar", () => {
  const r = validarLeitura(leitura({ lixo: 1 }), "exemplo.com");
  assert.equal(r.ok, true);
  assert.ok(!("lixo" in r.leitura));
});

test("limites: resumo curto, aprender com 1 item e base inválida falham", () => {
  assert.equal(validarLeitura(leitura({ resumo: "curto" }), "exemplo.com").ok, false);
  assert.equal(validarLeitura(leitura({ aprender: ["um"] }), "exemplo.com").ok, false);
  assert.equal(validarLeitura(leitura({ base: "print" }), "exemplo.com").ok, false);
  assert.equal(validarLeitura(null, "exemplo.com").ok, false);
});

test("montarLotes mantém a ordem e o último pode ser menor", () => {
  assert.deepEqual(montarLotes(["a", "b", "c"], 2), [["a", "b"], ["c"]]);
});

test("lotes.mjs e validar-leituras.mjs rodam sobre uma pasta temporária", () => {
  const d = mkdtempSync(join(tmpdir(), "leituras-"));
  const site = (nome, man, extras = {}) => {
    const p = join(d, "sites", nome);
    mkdirSync(p, { recursive: true });
    writeFileSync(join(p, "manifesto.json"), JSON.stringify(man));
    for (const [arq, c] of Object.entries(extras)) writeFileSync(join(p, arq), c);
  };
  site("a.com", { estado: "ok" }, { "ficha.md": "x" });
  site("b.com", { estado: "ok" }, { "ficha.md": "x", "leitura.json": "{}" });
  site("c.com", { estado: "erro" }, { "ficha.md": "x" });
  site("d.com", { estado: "ok" });
  site("e.com", { estado: "ok" }, { "ficha.md": "x" });
  const l = spawnSync("node", [join(REF, "lotes.mjs"), d, "--tamanho", "1"]);
  assert.equal(l.status, 0, l.stderr.toString());
  assert.equal(readFileSync(join(d, "lotes", "001.txt"), "utf8").trim(), "a.com");
  assert.equal(readFileSync(join(d, "lotes", "002.txt"), "utf8").trim(), "e.com");
  assert.ok(!existsSync(join(d, "lotes", "003.txt")));

  writeFileSync(join(d, "sites", "a.com", "leitura.json"), JSON.stringify(leitura({ dominio: "a.com" })));
  const v = spawnSync("node", [join(REF, "validar-leituras.mjs"), d]);
  assert.equal(v.status, 0, v.stderr.toString());
  assert.deepEqual(JSON.parse(v.stdout.toString()), { validas: 1, invalidas: 1 });
  assert.equal(readFileSync(join(d, "leituras.jsonl"), "utf8").trim().split("\n").length, 1);
  assert.match(readFileSync(join(d, "leituras-invalidas.jsonl"), "utf8"), /b\.com/);
});
