import assert from "node:assert/strict";
import { safeChatVideoMime, chatFileProblem } from "../../web/chat-media.mjs";
const max = 4_500_000;
assert.equal(safeChatVideoMime({kind:"file",mime:"video/mp4"}),"video/mp4");
assert.equal(safeChatVideoMime({kind:"file",mime:"video/webm"}),"video/webm");
for (const mime of ["text/html","image/svg+xml","video/quicktime","application/javascript","video/mp4;codecs=foo"]) {
  assert.equal(safeChatVideoMime({kind:"file",mime}),null,"not an approved inline video type");
}
assert.equal(safeChatVideoMime({kind:"photo",mime:"video/mp4"}),null);
assert.equal(chatFileProblem({size:max,type:"video/mp4"},max),"");
assert.match(chatFileProblem({size:max+1,type:"video/mp4"},max),/too large/);
assert.match(chatFileProblem({size:0,type:"video/mp4"},max),/non-empty/);
assert.match(chatFileProblem({size:20,type:"image/svg+xml"},max),/not supported/);
console.log("ALL PASSED: opt-in inline video allowlist and file-size preflight.");
