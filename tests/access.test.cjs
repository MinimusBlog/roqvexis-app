const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const vm = require("node:vm");
const code = fs.readFileSync(require.resolve("../access.js"), "utf8");

const session = { authenticated: true, user: { id: 8 } };
const paid = { status: true };
const level = { level: 2 };

function fixture(...responses) {
    const calls = [];
    async function fetch(path, options) {
        calls.push(path);
        assert.equal(options.credentials, "include");
        assert.equal(options.cache, "no-store");
        assert.equal(options.redirect, "error");
        assert.equal(options.body, undefined);
        const value = responses.shift();
        if (typeof value === "number") return new Response(null, { status: value });
        return Response.json(value);
    }
    const context = vm.createContext({ fetch, AbortSignal });
    vm.runInContext(code, context);
    const api = context.createApi("", new AbortController().signal);
    return { api, calls, checkFiles: context.checkFiles };
}

test("access is checked in order and rechecked for each operation", async () => {
    const {api, calls} = fixture(session, paid, level, 401);
    assert.equal((await api.authorize()).id, 8);
    await assert.rejects(api.authorize(8), { name: "AccessError", message: "guest" });
    assert.deepEqual(calls, ["/check-auth", "/payment/check", "/payment/check/level", "/check-auth"]);
});

for (const [reason, replies] of [
    ["guest", [401]], ["guest", [{ authenticated: false }]],
    ["guest", [session, 400]], ["guest", [session, paid, 400]],
    ["unpaid", [session, 402]], ["unpaid", [session, {status:false}]],
    ["unpaid", [session, paid, 402]], ["changed", [session]],
]) {
    test(reason + " blocks access at step " + replies.length + " " + JSON.stringify(replies.at(-1)), async () => {
        const {api, calls} = fixture(...replies);
        await assert.rejects(api.authorize(reason === "changed" ? 9 : 8),
            { name: "AccessError", message: reason });
        assert.equal(calls.length, replies.length);
    });
}

test("malformed replies and outages do not authorize or send the user to login", async () => {
    for (const replies of [[503], [{}], [session, {}], [session, paid, {}], [session, paid, {level:"2"}]]) {
        const {api} = fixture(...replies);
        await assert.rejects(api.authorize(), { name: "Error" });
    }
});

test("validate size, extensions and number of documents", () => {
    const {checkFiles} = fixture();
    const file = { name: "a.DOCX", size: 50000000 };
    assert.equal(checkFiles([file, {name:"b.txt", size:1}]), "");
    for (const files of [[file, file, file], [{...file, size:0}], [{...file, size:50000001}],
        [{...file, name:"a.doc.exe"}]]) {
        assert.ok(checkFiles(files));
    }
});
