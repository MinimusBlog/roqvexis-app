const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const vm = require("node:vm");

const context = vm.createContext({ AbortSignal });
vm.runInContext(fs.readFileSync(require.resolve("./access.js"), "utf8"), context);

test("detect a repeated document even if the second selection creates another File object", async () => {
    const signal = new AbortController().signal;
    const file = value => new File([value], "contract.txt");
    const content = "A".repeat(256 * 1024);
    assert.equal(await context.sameDocument([file(content), file(content)], signal), true);
    assert.equal(await context.sameDocument([file(content + "X"), file(content + "Y")], signal), false);
    assert.equal(await context.sameDocument([file(content), file("X")], signal), false);
});

test("cancel duplicate checks when the dialog is closed", async () => {
    const files = [new File(["x"], "a.txt"), new File(["x"], "a.txt")];
    await assert.rejects(context.sameDocument(files, AbortSignal.abort()), {name: "AbortError"});
});

test("an HTML error page is never accepted as a comparison report", async () => {
    for (const type of ["Text/HTML; charset=utf-8", "application/xhtml+xml"]) {
        context.fetch = async () => new Response("<html/>", {headers: {"Content-Type":type}});
        const api = context.createApi("", new AbortController().signal);
        await assert.rejects(api.request("/process"), /Unexpected response/);
    }
});
