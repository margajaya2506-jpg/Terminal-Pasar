import { describe, expect, it } from "vitest";
import { cleanText, decodeEntities, parseFeed, safeLink } from "../rss";

const RSS = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:dc="http://purl.org/dc/elements/1.1/"><channel><title>Market</title>
<item>
  <title><![CDATA[Laba BBCA Naik 12% &amp; Dividen Jumbo]]></title>
  <link>https://www.example.co.id/market/20261222/laba-bbca</link>
  <pubDate>Mon, 22 Dec 2026 03:15:00 GMT</pubDate>
  <description><![CDATA[<p>PT Bank Central Asia Tbk (<b>BBCA</b>) mencatat laba&nbsp;bersih&hellip;</p><script>alert(1)</script>]]></description>
</item>
<item>
  <title>Saham &#8220;GOTO&#8221; &#x2014; turun lagi</title>
  <link>javascript:alert(1)</link>
  <pubDate>Mon, 22 Dec 2026 02:00:00 GMT</pubDate>
</item>
<item>
  <title>IHSG ditutup menguat</title>
  <guid>https://www.example.co.id/market/ihsg-menguat</guid>
  <dc:date>2026-12-22T09:05:00+07:00</dc:date>
  <description>&lt;p&gt;IHSG &lt;b&gt;naik&lt;/b&gt; 0,8%&lt;/p&gt;</description>
</item>
<item><title></title><link>https://x.test/kosong</link></item>
</channel></rss>`;

const ATOM = `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom"><title>Yahoo</title>
<entry>
  <title type="html">Apple shares surge after record quarter</title>
  <link rel="alternate" type="text/html" href="https://finance.example.com/news/apple-surge"/>
  <link rel="enclosure" href="https://finance.example.com/img.jpg"/>
  <updated>2026-12-21T21:30:00Z</updated>
  <summary>AAPL beats estimates.</summary>
</entry>
<entry>
  <title>Bad link</title>
  <link href="ftp://example.com/file"/>
</entry>
</feed>`;

describe("decodeEntities / cleanText / safeLink", () => {
  it("decode entitas bernama & numerik", () => {
    expect(decodeEntities("A &amp; B &lt;c&gt; &quot;d&quot; &#39;e&#39; &#8220;f&#8221; &#x2014; &nbsp;|")).toBe(`A & B <c> "d" 'e' “f” —  |`);
    expect(decodeEntities("&unknown; &#0;")).toBe("&unknown; &#0;");
  });
  it("buang CDATA, tag HTML, script/style, dan tag yang di-escape", () => {
    expect(cleanText("<![CDATA[<p>Halo <b>dunia</b></p><script>x()</script>]]>")).toBe("Halo dunia");
    expect(cleanText("&lt;p&gt;IHSG &lt;b&gt;naik&lt;/b&gt;&lt;/p&gt;")).toBe("IHSG naik");
    expect(cleanText(null)).toBe("");
  });
  it("hanya link http/https", () => {
    expect(safeLink("https://a.test/x?y=1")).toBe("https://a.test/x?y=1");
    expect(safeLink(" http://a.test ")).toBe("http://a.test/");
    expect(safeLink("javascript:alert(1)")).toBe("");
    expect(safeLink("data:text/html,hi")).toBe("");
    expect(safeLink("/relative/path")).toBe("");
    expect(safeLink("<![CDATA[https://a.test/c]]>")).toBe("https://a.test/c");
  });
});

describe("parseFeed", () => {
  it("RSS 2.0: judul bersih, link aman, tanggal ISO, ringkasan tanpa HTML; item tak valid dibuang", () => {
    const items = parseFeed(RSS, "Contoh");
    expect(items).toHaveLength(2);
    expect(items[0]).toEqual({
      title: "Laba BBCA Naik 12% & Dividen Jumbo",
      link: "https://www.example.co.id/market/20261222/laba-bbca",
      publishedAt: "2026-12-22T03:15:00.000Z",
      summary: "PT Bank Central Asia Tbk ( BBCA ) mencatat laba bersih…",
      source: "Contoh",
    });
    // guid sebagai link cadangan, dc:date sebagai tanggal
    expect(items[1]).toMatchObject({ title: "IHSG ditutup menguat", link: "https://www.example.co.id/market/ihsg-menguat", publishedAt: "2026-12-22T02:05:00.000Z", summary: "IHSG naik 0,8%" });
  });

  it("Atom: link rel=alternate, updated, summary; link non-http dibuang", () => {
    const items = parseFeed(ATOM, "Yahoo");
    expect(items).toEqual([{ title: "Apple shares surge after record quarter", link: "https://finance.example.com/news/apple-surge", publishedAt: "2026-12-21T21:30:00.000Z", summary: "AAPL beats estimates.", source: "Yahoo" }]);
  });

  it("input kosong / bukan feed → []; batas jumlah item", () => {
    expect(parseFeed("", "x")).toEqual([]);
    expect(parseFeed("<html><body>404</body></html>", "x")).toEqual([]);
    const many = `<rss><channel>${Array.from({ length: 10 }, (_, i) => `<item><title>T${i}</title><link>https://a.test/${i}</link></item>`).join("")}</channel></rss>`;
    expect(parseFeed(many, "x", 3).map((i) => i.title)).toEqual(["T0", "T1", "T2"]);
    expect(parseFeed(many, "x")[0].publishedAt).toBeNull();
  });
});
