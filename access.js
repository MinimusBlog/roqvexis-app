// FastAPI uses a session cookie. Never infer access from local storage or a URL parameter.
class AccessError extends Error {
    constructor(reason) {
        super(reason);
        this.name = "AccessError";
    }
}

function createApi(base, signal) {
    async function request(path, options = {}) {
        const timeout = AbortSignal.timeout(path === "/process" ? 180000 : 10000);
        const response = await fetch(base + path, {
            ...options,
            signal: AbortSignal.any([signal, timeout]),
            credentials: "include",
            cache: "no-store",
            redirect: "error",
        });
        if (response.status === 401 || (response.status === 400 && path.startsWith("/payment/"))) {
            throw new AccessError("guest");
        }
        if (response.status === 402) throw new AccessError("unpaid");
        if (!response.ok || /(?:text\/html|application\/xhtml\+xml)/i.test(response.headers.get("content-type"))) {
            throw new Error("Unexpected response from " + path);
        }
        return response;
    }

    async function authorize(previousId) {
        const auth = await (await request("/check-auth")).json();
        if (auth.authenticated === false) throw new AccessError("guest");
        const id = auth.user?.id;
        if (auth.authenticated !== true || !(Number.isSafeInteger(id) || (typeof id === "string" && id.trim()))) {
            throw new Error("Invalid session");
        }
        if (previousId != null && previousId !== auth.user.id) throw new AccessError("changed");
        const payment = await (await request("/payment/check")).json();
        if (payment.status === false) throw new AccessError("unpaid");
        if (payment.status !== true) throw new Error("Invalid payment status");
        const plan = await (await request("/payment/check/level")).json();
        // The API specifies a subscription ID, not an ordered tier or a minimum plan.
        if (!Number.isInteger(plan.level)) throw new Error("Invalid subscription ID");
        return auth.user;
    }

    return { authorize, request };
}

function checkFiles(files) {
    if (files.length > 2) return "Для сравнения нужны только два файла.";
    for (const file of files) {
        if (!/\.(pdf|docx?|txt)$/i.test(file.name)) return "Выберите PDF, DOC, DOCX или TXT.";
        if (!file.size) return "Пустой файл нельзя сравнить. Выберите другой документ.";
        if (file.size > 50_000_000) return "Размер каждого файла не должен превышать 50 МБ.";
    }
    return "";
}

// Two files from different folders can have the same name and timestamp.
// Compare bytes in bounded chunks only when both files look like duplicates.
async function sameDocument([first, second], signal) {
    if (!second || first.name !== second.name || first.size !== second.size) return false;
    if (first === second) return true;
    const chunk = 256 * 1024;
    for (let offset = 0; offset < first.size; offset += chunk) {
        signal.throwIfAborted();
        const [left, right] = await Promise.all([first, second].map(async file =>
            new Uint8Array(await file.slice(offset, offset + chunk).arrayBuffer())));
        if (left.some((byte, i) => byte !== right[i])) return false;
    }
    return true;
}
