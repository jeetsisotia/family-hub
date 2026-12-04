// Pasted Tenor embed snippets show as a GIF, never raw HTML (owner recording, 4 Dec 2026). Same cases as
// Android tools/chat-test/SharedGifsTest.kt.
import assert from "node:assert/strict";
import test from "node:test";
import { sharedGif, gifLabel, normalizeGifText, gifPreview } from "../../web/chat-gifs.mjs";

const embed = `<div class="tenor-gif-embed" data-postid="25467289" data-share-method="host" data-aspect-ratio="1" data-width="100%"><a href="https://tenor.com/view/happy-dance-gif-25467289">Happy Dance GIF</a>from <a href="https://tenor.com/search/happy-gifs">Happy GIFs</a></div> <script type="text/javascript" async src="https://tenor.com/embed.js"></script>`;
test("a Tenor embed snippet becomes a clean GIF", () => {
  assert.deepEqual(sharedGif(embed), { url: "https://tenor.com/view/happy-dance-gif-25467289", title: "Happy Dance" });
  assert.equal(gifLabel(embed), "🎞️ GIF: Happy Dance");
  assert.equal(normalizeGifText(embed), "https://tenor.com/view/happy-dance-gif-25467289");
  assert.deepEqual(gifPreview(sharedGif(embed).url), { frame: "https://tenor.com/embed/25467289" }, "the web can preview it");
  assert.equal(sharedGif(`<div class='tenor-gif-embed' data-postid='123'></div>`).url, "https://tenor.com/view/gif-123");
  assert.equal(sharedGif(`<div class="tenor-gif-embed"></div>`), null);
  assert.equal(sharedGif(`<div class="tenor-gif-embed"><a href="javascript:alert(1)">x</a></div>`), null);
});
test("links and ordinary text", () => {
  assert.equal(gifLabel("https://tenor.com/view/cat-gif-1"), "🎞️ GIF");
  assert.ok(sharedGif("https://giphy.com/gifs/cat-abc123"));
  assert.ok(sharedGif("https://media.tenor.com/abc/cat.gif"));
  for (const t of ["http://tenor.com/view/cat-gif-1", "https://example.com/cat.gif", "look https://tenor.com/view/cat-gif-1", "https://tenor.com.evil.example/view/x", "hello"])
    assert.equal(sharedGif(t), null, t);
  assert.equal(normalizeGifText("hello <b>"), "hello <b>");
});
test("titles are decoded once", () => {
  const g = sharedGif(`<div class="tenor-gif-embed" data-postid="9"><a href="https://tenor.com/view/x-gif-9">Tom &amp;amp; Jerry &amp;lt;3</a></div>`);
  assert.equal(g.title, "Tom &amp; Jerry &lt;3");
});
