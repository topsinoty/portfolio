import assert from "node:assert/strict";
import { test } from "node:test";
import { createRenderer, markdown, siteUrl } from "@packages/site-build";

function render(source: string) {
  const renderer = createRenderer(
    new Map([
      ["index.liquid", source],
      ["item.liquid", "<strong>{{ title }}</strong>"],
    ]),
    "/private/",
  );

  return renderer("index.liquid", {
    title: '<b>" & test',
    body: "[Next](/page/)",
  });
}

void test("Liquid reads only named snapshot partials and escapes output by context", () => {
  const html = render(
    '{% include "item.liquid" %} <a href="{{ "/project/" | url }}">Open</a> {{ body | markdown }}',
  );

  assert.ok(html.includes("<strong>&lt;b&gt;&#34; &amp; test</strong>"));
  assert.ok(html.includes('href="/private/project/"'));
  assert.ok(html.includes('href="/private/page/"'));
  const json = render("{{ title | canonical_json }}");

  assert.equal(JSON.parse(json), '<b>" & test');
  assert.ok(!json.includes("<"));
});

void test("unknown variables, clocks, raw output, dynamic includes and host files are inaccessible", () => {
  for (const source of [
    "{{ unknown }}",
    '{{ "now" | date }}',
    "{{ title | raw }}",
    '{% layout "other" %}',
    "{% include title %}",
    '{% include "../../../README.md" %}',
    '{% include "/etc/passwd" %}',
    '{% render "item.liquid" %}',
  ]) {
    assert.throws(() => render(source), source);
  }
});

void test("render limits stop empty loops, explosive output and include recursion", () => {
  for (const source of [
    '{% include "index.liquid" %}',
    "{% for n in (1..100001) %}{% endfor %}",
    `{% for n in (1..10000) %}${"a".repeat(3000)}{% endfor %}`,
  ]) {
    assert.throws(
      () => render(source),
      (error) => error instanceof Error && error.message.includes("limit"),
    );
  }
});

void test("Markdown refuses HTML and non-site protocols including reference-style links", () => {
  for (const source of [
    "<IMG src=x>",
    "<!-- test -->",
    "[x](javascript:alert(1))",
    "[link][ref]\n\n[ref]: data:text/html,x",
    "[x](//example.com)",
    "![img](file:///a)",
  ]) {
    assert.throws(() => markdown(source, "/"), source);
  }

  assert.equal(markdown("Use `<b>` here.", "/"), "<p>Use <code>&lt;b&gt;</code> here.</p>\n");
  assert.equal(siteUrl("/project/#info", "/session/"), "/session/project/#info");

  for (const url of [
    "//example.com",
    "/../outside",
    "/a/%2e%2e/escape",
    "/\\example.com",
    "javascript:alert(1)",
  ]) {
    assert.throws(() => siteUrl(url, "/session/"));
  }
});
