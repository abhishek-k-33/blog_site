import { describe, expect, test } from "vitest";
import { keepsEverything } from "./compare";

describe("what the editor may change", () => {
  test.each([
    ["<b>a</b> <i>b</i> <del>c</del> <ins>d</ins>", "<p><strong>a</strong> <em>b</em> <s>c</s> <u>d</u></p>"],
    ["<div>one</div><div>two</div>", "<p>one</p><p>two</p>"],
    ["one<br>two", "<p>one<br>two</p>"],
    ["<p>one<br></p>", "<p>one</p>"],
    ["<ul>\n  <li>one</li>\n  <li>two</li>\n</ul>", "<ul><li><p>one</p></li><li><p>two</p></li></ul>"],
    ["<pre>a\n  b</pre>", "<pre><code>a\n  b</code></pre>"],
    ["<pre>a<br>b</pre>", "<pre><code>a\nb</code></pre>"],
    ["<p>a<b> b</b></p>", "<p>a <strong>b</strong></p>"],
    ["<b><i>a</i></b>", "<p><em><strong>a</strong></em></p>"],
    [
      "<table><thead><tr><th>a</th></tr></thead><tbody><tr><td>b</td></tr></tbody></table>",
      "<table><tbody><tr><th><p>a</p></th></tr><tr><td><p>b</p></td></tr></tbody></table>",
    ],
    [
      '<figure><img src="/a.png" alt="A" loading="lazy"><figcaption>b</figcaption></figure>',
      '<figure><p><img src="/a.png" alt="A"></p><figcaption><p>b</p></figcaption></figure>',
    ],
    ['<a href="/x" rel="nofollow">y</a>', '<p><a href="/x">y</a></p>'],
  ])("%s", (before, after) => expect(keepsEverything(before, after)).toBe(true));
});

describe("what counts as a loss", () => {
  test.each([
    ["<p>one two</p>", "<p>one</p>"],
    ["<p>one two</p>", "<p>onetwo</p>"],
    ["<p>one</p><p>two</p>", "<p>one two</p>"],
    ["<p>a <mark>b</mark></p>", "<p>a b</p>"],
    ["<p><small>a</small></p>", "<p>a</p>"],
    ['<p><a href="/x">y</a></p>', '<p><a href="/z">y</a></p>'],
    ["<h2>a</h2>", "<p>a</p>"],
    ["<h2>a</h2>", "<h3>a</h3>"],
    ["<ol><li>a</li></ol>", "<ul><li>a</li></ul>"],
    ["<ul><li>a</li><li>b</li></ul>", "<ul><li><p>a</p><p>b</p></li></ul>"],
    ["<table><tr><td>a</td><td>b</td></tr></table>", "<p>a</p><p>b</p>"],
    ["<table><tr><td>a</td><td></td></tr></table>", "<table><tr><td>a</td></tr></table>"],
    ["<p>a</p><hr><p>b</p>", "<p>a</p><p>b</p>"],
    ['<p><img src="/a.png" alt="A"></p>', "<p></p>"],
    ['<p><img src="/a.png" alt="A"></p>', '<p><img src="/a.png" alt=""></p>'],
    ["<pre>a  b</pre>", "<pre>a b</pre>"],
    ["<pre>a\nb</pre>", "<pre>a b</pre>"],
    ["<figure><p>a</p><figcaption>b</figcaption></figure>", "<p>a</p><p>b</p>"],
    ["<blockquote>a</blockquote>", "<p>a</p>"],
    ["<p>a <code>b</code></p>", "<p>a b</p>"],
  ])("%s becomes %s", (before, after) => expect(keepsEverything(before, after)).toBe(false));
});
