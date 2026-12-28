import { describe, expect, test } from "vitest";
import { parseFragment, type DefaultTreeAdapterTypes as Tree } from "parse5";
import {
  cleanForEditor,
  cleanForSaving,
  cleanPost,
  isOnlyWords,
  plainText,
  safeImage,
  safeLink,
} from "./html";

const PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

/** The tags and attributes this cleaner may ever put on a page. */
const TAGS =
  "p br hr h2 h3 h4 h5 h6 blockquote pre code b i strong em s u mark small del ins ul ol li a img figure figcaption table thead tbody tr th td div".split(
    " ",
  );
const ATTRIBUTES: Record<string, string[]> = {
  a: ["href", "rel"],
  img: ["src", "alt", "loading", "decoding", "referrerpolicy"],
  div: ["class", "role", "aria-label", "tabindex"],
  blockquote: ["class"],
};

/** Read as a browser does: is the page's own box, a div, still open where the page closes it? */
function expectInside(html: string) {
  const box = parseFragment(`<div>${html}<hr id="end"></div>`).childNodes;
  expect(box, html).toHaveLength(1);
  const last = (box[0] as Tree.Element).childNodes.at(-1) as Tree.Element;
  expect(last.attrs?.[0]?.value, html).toBe("end");
}

/** Reads the result strictly: anything that is not a well-formed tag from our list is a failure. */
function expectSafe(html: string) {
  const rest = html.replace(/<\/?([a-z0-9]+)((?: [a-z-]+="[^"<>]*")*)(?: \/)?>/g, (_, tag, attributes) => {
    expect(TAGS, html).toContain(tag);
    for (const [, name, value] of attributes.matchAll(/ ([a-z-]+)="([^"]*)"/g)) {
      expect(ATTRIBUTES[tag] ?? [], html).toContain(name);
      if (name === "href") expect(value).toMatch(/^(https?:\/\/|mailto:|\/(?!\/))/);
      if (name === "src") {
        expect(value).toMatch(/^(https:\/\/|\/(?!\/)|data:image\/(png|jpe?g|webp|gif);base64,)/i);
      }
    }
    return "";
  });
  expect(rest, html).not.toMatch(/[<>]/);
  expectInside(html);
}

const ATTACKS = [
  "<li><div><li>x</li></div></li>OUT",
  "<li><div><li>x</li></div></li>".repeat(4) + "OUT",
  "<table><table><tr><td>x</td></tr></table></table>OUT",
  "<table><div><table><tr><td>x</td></tr></table></div></table>OUT",
  "<a href=/x><div><a href=/y>x</a></div></a>OUT",
  "</div></section></main>OUT",
  "<script>alert(1)</script>",
  "<ScRiPt src=https://evil.example/x.js></sCrIpT>",
  "<scr<script>ipt>alert(1)</scr</script>ipt>",
  "<script>alert(1)",
  "<img src=x onerror=alert(1)>",
  "<img src=x onerror=alert(1)//",
  '<img src="https://a.example/x.png" onload="alert(1)">',
  '<img/src="x"/onerror=alert(1)>',
  '<img src="https://a.example/&quot; onerror=&quot;alert(1)">',
  '<img src=/a.png alt="&quot;><script>alert(1)</script>">',
  "<img src=`javascript:alert(1)`>",
  '<img srcset="https://evil.example/x 1x" src="/a.png">',
  '<img src="data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9YWxlcnQoMSk+">',
  '<img src="data:text/html;base64,PHNjcmlwdD4=">',
  '<p onclick="alert(1)" style="background:url(javascript:alert(1))" class="btn" id="x">x</p>',
  '<a href="javascript:alert(1)">x</a>',
  '<a href="JaVaScRiPt:alert(1)">x</a>',
  '<a href=" &#14; javascript:alert(1)">x</a>',
  '<a href="java&#10;script:alert(1)">x</a>',
  '<a href="java\tscript:alert(1)">x</a>',
  '<a href="&#106;&#97;&#118;&#97;&#115;&#99;&#114;&#105;&#112;&#116;&#58;alert(1)">x</a>',
  '<a href="&#x6A&#x61&#x76&#x61&#x73&#x63&#x72&#x69&#x70&#x74&#x3A;alert(1)">x</a>',
  '<a href="javascript&colon;alert(1)">x</a>',
  '<a href="vbscript:msgbox(1)">x</a>',
  '<a href="data:text/html,<script>alert(1)</script>">x</a>',
  '<a href="//evil.example">x</a>',
  '<a href="/\\evil.example">x</a>',
  '<a href="/&#9;/evil.example">x</a>',
  '<a href="/.//evil.example">x</a>',
  '<a href="https:evil.example">x</a>',
  '<a href="blob:https://x.example/1">x</a>',
  '<a href="/ok" target="_blank" ping="https://evil.example" onmouseover="alert(1)">x</a>',
  "<svg onload=alert(1)>",
  "<svg><script>alert(1)</script></svg>",
  '<svg><animate xlink:href="#x" attributeName="href" values="javascript:alert(1)"/><a id="x"><text>x</text></a></svg>',
  '<svg></p><style><a id="</style><img src=1 onerror=alert(1)>">',
  '<math><mtext><table><mglyph><style><!--</style><img title="--&gt;&lt;img src=1 onerror=alert(1)&gt;">',
  '<form><math><mtext></form><form><mglyph><svg><mtext><textarea><path id="</textarea><img onerror=alert(1) src=1>">',
  '<noscript><p title="</noscript><img src=x onerror=alert(1)>">',
  '<textarea><p title="</textarea><img src=x onerror=alert(1)>">',
  '<title><p title="</title><img src=x onerror=alert(1)>">',
  '<xmp><p title="</xmp><img src=x onerror=alert(1)>">',
  '<noembed><img title="</noembed><img src=x onerror=alert(1)>"></noembed>',
  '<iframe src="javascript:alert(1)"></iframe>',
  '<iframe srcdoc="<script>alert(1)</script>"></iframe>',
  "<iframe><img src=x onerror=alert(1)></iframe>",
  '<object data="javascript:alert(1)"></object><embed src="https://evil.example/x.swf">',
  "<template><img src=x onerror=alert(1)></template>",
  "<style>@import 'https://evil.example/x.css';</style>",
  '<link rel="stylesheet" href="https://evil.example/x.css"><base href="https://evil.example/">',
  '<meta http-equiv="refresh" content="0;url=https://evil.example">',
  '<form action="https://evil.example"><input name="password"><button formaction="javascript:alert(1)">x</button></form>',
  '<details open ontoggle="alert(1)">x</details><video><source onerror="alert(1)"></video>',
  "<!--><img src=x onerror=alert(1)>-->",
  "<!--[if gte IE 4]><script>alert(1)</script><![endif]-->",
  "<![CDATA[<script>alert(1)</script>]]>",
  "<?xml version='1.0'?><!DOCTYPE x [<!ENTITY a '<script>'>]>",
  "<p title='<h1>'>x</p><h1 onclick=alert(1)>y</h1>",
  '<table><blockquote><img src=/a.png alt="<table><blockquote><h1>"></blockquote></table>',
  '<div class="pull" role="alert">x</div><blockquote class="x" cite="javascript:alert(1)">x</blockquote>',
  "<a href=/x><a href=/y><b><i></a></b></i></div></section></main><p>",
  "<\u0000script>alert(1)</\u0000script>",
];

describe("attacks", () => {
  test.each(ATTACKS)("%s", (attack) => {
    const once = cleanPost(attack);
    expectSafe(once);
    // Cleaning the result again must not bring anything back to life.
    expectSafe(cleanPost(once));
  });

  test("written as entities, an attack stays text", () => {
    const html = cleanPost(
      "<p>&lt;script&gt;alert(1)&lt;/script&gt; &amp;lt;b&amp;gt; &#60;img src=x&#62;</p>",
    );
    expect(html).toBe("<p>&lt;script&gt;alert(1)&lt;/script&gt; &amp;lt;b&amp;gt; &lt;img src=x&gt;</p>");
    expectSafe(html);
  });

  test("thousands of open tags do no harm", () => {
    const html = cleanPost("<div><blockquote>".repeat(5000) + "x");
    expectSafe(html);
    expect(html.match(/<div>/g)!.length).toBeLessThan(40);
  });

  test("a large picture inside a post is not a problem", () => {
    const big = `data:image/jpeg;base64,${"QUJD".repeat(2_000_000)}`;
    expect(cleanPost(`<p>a</p><img src="${big}" alt="b">`)).toContain('QUJD" alt="b"');
  });
});

describe("what stays", () => {
  test("normal writing", () => {
    const html =
      "<p>One <strong>two</strong> <em>three</em><br>four</p><ul><li>five</li></ul><pre><code>a &lt; b</code></pre><hr>";
    expect(cleanPost(html)).toBe(html);
  });

  test("links get a fixed rel and lose everything else", () => {
    expect(cleanPost('<a href="https://a.example/b?c=1&amp;d=2" target="_blank" rel="opener">x</a>')).toBe(
      '<a href="https://a.example/b?c=1&amp;d=2" rel="nofollow ugc noopener noreferrer">x</a>',
    );
  });

  test("a bad link becomes plain text, a bad picture goes", () => {
    expect(cleanPost('<p>a <a href="javascript:x">b</a> <img src="ftp://x/y.png" alt="c">d</p>')).toBe(
      "<p>a b d</p>",
    );
  });

  test("pictures are lazy, tell nobody where they are shown, and keep their alt text", () => {
    expect(cleanPost('<img src="http://a.example/b.jpg" alt="A cat" class="x" width="9">')).toBe(
      '<img src="https://a.example/b.jpg" alt="A cat" loading="lazy" decoding="async" referrerpolicy="no-referrer">',
    );
    expect(cleanPost('<img src="/b.jpg">')).toContain('alt=""');
  });

  test.each([
    ["<h1>a</h1><h2>b</h2>", "<h2>a</h2><h3>b</h3>"],
    ["<h2>a</h2><h3>b</h3><h2>c</h2>", "<h2>a</h2><h3>b</h3><h2>c</h2>"],
    ["<h3>a</h3><h6>b</h6>", "<h2>a</h2><h3>b</h3>"],
    [
      "<h1>1</h1><h2>2</h2><h3>3</h3><h4>4</h4><h5>5</h5><h6>6</h6>",
      "<h2>1</h2><h3>2</h3><h4>3</h4><h5>4</h5><h6>5</h6><h6>6</h6>",
    ],
  ])("headings start at h2: %s", (before, after) => expect(cleanPost(before)).toBe(after));

  test("marker comments and boxes of the old site are gone", () => {
    const html = cleanPost(
      '<!-- COVER_IMAGE: https://a.example/x.png --><!-- AUTHOR_EMAIL: someone@example.com --><div data-cover-image="https://a.example/x.png"></div><p><br></p><p>Hi</p><!-- AUTHOR_EMAIL: left@example.com',
    );
    expect(html).toBe("<p>Hi</p>");
  });

  test("a short quote is set large, a long one is not, and tables can scroll", () => {
    expect(cleanPost("<blockquote><p>Short.</p></blockquote>")).toBe(
      '<blockquote class="pull"><p>Short.</p></blockquote>',
    );
    expect(cleanPost(`<blockquote>${"word ".repeat(60)}</blockquote>`)).toMatch(/^<blockquote>word/);
    expect(cleanPost("<table><tbody><tr><td>1</td></tr></tbody></table>")).toMatch(
      /^<div class="table-box"[^>]*><table>.*<\/table><\/div>$/,
    );
  });
});

test.each([
  ["Just words", true],
  ['<p>Two <b>words</b><br /><a href="/x" rel="y">link</a></p>', true],
  ["", true],
  ['<p>x</p><img src="/a" />', false],
  ["<ul><li>x</li></ul>", false],
  ["<h2>x</h2>", false],
  ["<p><code>x</code></p>", false],
  ["<pre>x</pre>", false],
  ["<div><table></table></div>", false],
  ["<blockquote>x</blockquote>", false],
])("only words? %s", (html, expected) => expect(isOnlyWords(html)).toBe(expected));

test.each([
  ["https://a.example/x y", "https://a.example/x%20y"],
  ["mailto:a@example.com", "mailto:a@example.com"],
  ["/posts/1?a=b#c", "/posts/1?a=b#c"],
  ["www.example.com", null],
  ["#part", null],
  ["https://", null],
  ["ftp://a.example", null],
  ["", null],
  [undefined, null],
])("link %s", (address, expected) => expect(safeLink(address)).toBe(expected));

test.each([
  [PNG, PNG],
  ["http://a.example/x.png", "https://a.example/x.png"],
  ["/x.png", "/x.png"],
  ["//a.example/x.png", null],
  ["data:image/svg+xml;base64,AAAA", null],
  ["data:image/png,AAAA", null],
  ['data:image/png;base64,AA"onerror="x', null],
  ["mailto:a@example.com", null],
  [null, null],
])("picture %s", (address, expected) => expect(safeImage(address)).toBe(expected));

describe("for the editor and for saving", () => {
  const posts = [
    "<h1>a</h1><h3>b</h3><p></p><div><br></div><blockquote>c</blockquote>",
    '<table><tr><td onclick="x()">1</td></tr></table><p><a href="https://a.example/">l</a></p>',
    `<p style="color:red">a<img src="${PNG}" alt="A" onerror="x()"><script>x()</script></p>`,
  ];
  test.each(posts)("readers see the same afterwards: %s", (post) => {
    expect(cleanPost(cleanForEditor(post))).toBe(cleanPost(post));
    expect(cleanPost(cleanForSaving(post))).toBe(cleanPost(post));
    expect(cleanForSaving(cleanForSaving(post))).toBe(cleanForSaving(post));
    // The page's own h1 is the title, so only cleanPost turns the others into h2.
    expectSafe(cleanForSaving(post).replaceAll("h1>", "h2>"));
    expectSafe(cleanForEditor(post));
  });

  test("a badly nested post keeps its words and stays in its box", () => {
    const post = "<table><tr><table><tr><td>x</td></tr></table></tr></table></div></div>end";
    for (const html of [cleanForSaving(post), cleanForEditor(post)]) {
      expectInside(html);
      expect(plainText(html)).toBe("x end");
    }
  });

  test("addresses that only live in one browser are never saved", () => {
    expect(cleanForSaving('<p>a<img src="blob:https://x.example/1"><img src="file:///a.png"></p>')).toBe(
      "<p>a</p>",
    );
  });

  test("counts letters like the database", () => {
    expect(plainText('<p>a <b>b</b>c</p><p>1 &lt; 2 &amp;amp;&nbsp;x</p><img src="/a>b">')).toBe(
      "a bc 1 < 2 &amp; x",
    );
  });
});
