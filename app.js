const palette = getComputedStyle(root);
const chartBlue = palette.getPropertyValue("--chart-blue").trim();
const chartLightBlue = palette.getPropertyValue("--chart-light-blue").trim();
const graphEdge = palette.getPropertyValue("--graph-edge").trim();
const graphHighlight = palette.getPropertyValue("--graph-document").trim();
const graphConflict = palette.getPropertyValue("--graph-conflict").trim();

const dialog = document.querySelector(".workspace");
const title = document.querySelector("#workspace-title");
const statusLine = document.querySelector("#workspace-status");
const content = document.querySelector("#workspace-content");
const actions = document.querySelector(".workspace__actions");
const dropZone = document.querySelector(".upload__zone");
// Pages and the standalone preview have no first-party session or API.
const publicLanding = location.protocol === "file:" || location.hostname.endsWith(".github.io");
const workspaceUrl = "https://roqvexis.ru/";
let operation;

function closeWorkspace() {
    operation?.abort();
    dialog.close();
    content.replaceChildren();
    actions.replaceChildren();
    statusLine.textContent = "";
}

dialog.querySelector(".workspace__close").addEventListener("click", closeWorkspace);
dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    closeWorkspace();
});
window.addEventListener("pagehide", closeWorkspace);

function panel(heading, message) {
    title.textContent = heading;
    statusLine.textContent = message;
    content.replaceChildren();
    actions.replaceChildren();
    if (!dialog.open) dialog.showModal();
    title.focus();
}

function action(label, callback, primary = false, parent = actions) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = primary ? "button button--primary" : "text-action";
    button.textContent = label;
    button.addEventListener("click", callback);
    parent.append(button);
    return button;
}

function openWorkspace(heading, message) {
    panel(heading, message);
    action("Остаться на сайте", closeWorkspace);
    const link = document.createElement("a");
    link.className = "button button--primary";
    // Let the server route the existing session. Visiting /login directly clears it.
    link.href = workspaceUrl;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = "Перейти на roqvexis.ru ↗";
    actions.append(link);
}

function redirectPrompt(guest, signal) {
    const target = guest ? "/login" : "/payment";
    panel(guest ? "Войдите в Roqvexis" : "Нужна подписка", guest
        ? "Вы не авторизованы или сессия истекла. Через несколько секунд откроется страница входа и регистрации."
        : "У вас нет действующей подписки. Через несколько секунд откроется страница оплаты.");
    action("Остаться на сайте", closeWorkspace);
    const go = () => {
        clearTimeout(timer);
        location.assign(target);
    };
    action(guest ? "Войти или зарегистрироваться" : "Перейти к оплате", go, true);
    const timer = setTimeout(go, 3000);
    signal.addEventListener("abort", () => clearTimeout(timer), { once: true });
}

// Recheck before each protected operation, including after a file picker or confirmation.
async function withAccess(task, owner, processing = false) {
    operation?.abort();
    operation = new AbortController();
    const { signal } = operation;
    const api = createApi("", signal);
    let checking = true;
    panel("Проверяем доступ", "Проверяем сессию и подписку…");
    try {
        const user = await api.authorize(owner);
        signal.throwIfAborted();
        checking = false;
        await task(api, user, signal);
    } catch (error) {
        if (signal.aborted) return;
        if (error instanceof AccessError) {
            if (error.message === "changed") {
                panel("Аккаунт изменился", "Вернитесь на главную и начните заново.");
                action("Закрыть", closeWorkspace);
            } else {
                redirectPrompt(error.message === "guest", signal);
            }
            return;
        }
        panel(checking ? "Не удалось проверить доступ" : "Не удалось выполнить запрос",
            processing && !checking ? "Проверьте историю анализов перед повторной отправкой документов."
                : "Сервис сейчас недоступен. Проверьте соединение и попробуйте ещё раз.");
        action("Закрыть", closeWorkspace);
        if (checking) action("Повторить", () => withAccess(task, owner, processing), true);
        else action("Открыть историю", () => withAccess(historyPanel), true);
    }
}

function row(label) {
    const item = document.createElement("div");
    item.className = "workspace__row";
    const text = document.createElement("span");
    text.textContent = label;
    item.append(text);
    content.append(item);
    return item;
}

async function filePanel(owner, selected = [], signal = operation.signal) {
    if (signal.aborted) return;
    const invalid = checkFiles(selected);
    let files = invalid ? [] : selected;
    let warning = invalid;
    if (files.length === 2) {
        panel("Новый анализ", "Проверяем документы…");
        try {
            if (await sameDocument(files, signal)) {
                warning = "Этот документ уже выбран. Добавьте другой файл.";
                files = files.slice(0, 1);
            }
        } catch {
            warning = "Не удалось прочитать документы. Выберите их ещё раз.";
            files = [];
        }
        if (signal.aborted) return;
    }
    panel("Новый анализ", warning || (files.length === 2
        ? "Проверьте выбранные файлы. Они будут отправлены на сервер после нажатия «Сравнить»."
        : "Выберите два документа в формате PDF, DOC, DOCX или TXT до 50 МБ каждый."));
    files.forEach((file, i) => {
        const item = row(file.name);
        action("Убрать", () => filePanel(owner, files.filter((_, n) => n !== i), signal), false, item)
            .setAttribute("aria-label", "Убрать " + file.name);
    });
    if (files.length === 2) {
        action("Отмена", closeWorkspace);
        const submit = (api, user, signal) => processFiles(api, files, signal);
        action("Сравнить", () => withAccess(submit, owner, true), true);
        return;
    }

    const input = document.createElement("input");
    input.type = "file";
    input.hidden = true;
    input.multiple = !files.length;
    input.accept = ".pdf,.doc,.docx,.txt";
    input.addEventListener("change", () => {
        if (signal.aborted || !input.isConnected || !input.files.length) return;
        const next = files.concat(Array.from(input.files));
        const error = checkFiles(next);
        input.value = "";
        if (error) statusLine.textContent = error;
        else filePanel(owner, next, signal);
    });
    content.append(input);
    action(files.length ? "Добавить второй файл" : "Выбрать файлы", () => input.click(), true);
}

async function processFiles(api, files, signal) {
    panel("Сравниваем документы", "Это может занять несколько минут. Оставьте окно открытым.");
    const body = new FormData();
    files.forEach((file, i) => body.append("file" + (i + 1), file));
    const response = await api.request("/process", { method: "POST", body });
    const blob = await response.blob();
    signal.throwIfAborted();
    if (!blob.size) throw new Error("Missing report");
    const extension = { "application/json": "json", "application/pdf": "pdf",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
        "text/plain": "txt", "application/zip": "zip" }[blob.type.split(";")[0]] || "bin";
    panel("Отчёт готов", "Скачайте результат сравнения документов.");
    const download = document.createElement("a");
    download.className = "button button--primary";
    download.href = URL.createObjectURL(blob);
    download.download = "Roqvexis." + extension;
    download.textContent = "Скачать отчёт";
    signal.addEventListener("abort", () => URL.revokeObjectURL(download.href), { once: true });
    actions.append(download);
}

// The schema for history entries isn't specified. Never use a row index as a request ID.
async function historyPanel(api, user, signal) {
    panel("История анализов", "Загружаем историю…");
    const result = await (await api.request("/requests_history")).json();
    signal.throwIfAborted();
    const records = Array.isArray(result) ? result : result?.history ?? result?.requests;
    if (!Array.isArray(records)) throw new Error("Unknown history format");
    panel("Личный кабинет", records.length ? "История анализов" : "У вас пока нет анализов.");
    for (const record of records) {
        const id = record?.request_id ?? record?.id;
        const valid = (Number.isSafeInteger(id) && id >= 0) || (typeof id === "string" && /^\d+$/.test(id));
        const name = record?.title || [record?.file1, record?.file2].filter(Boolean).join(" и ");
        const label = name || (valid ? "Анализ №" + id : "Анализ");
        const item = row(label);
        if (!valid) continue;
        action("Удалить", () => {
            panel("Удалить анализ?", "«" + label + "» будет удалён из истории. Отменить это действие нельзя.");
            action("Отмена", () => withAccess(historyPanel, user.id));
            action("Удалить", () => withAccess(async (client, account, current) => {
                panel("История анализов", "Удаляем запись…");
                await client.request("/delete/" + id, { method: "DELETE" });
                current.throwIfAborted();
                await withAccess(historyPanel, account.id);
            }, user.id), true);
        }, false, item);
    }
    action("Новый анализ", () => startAnalysis(), true);
}

function startAnalysis(files = []) {
    if (publicLanding) {
        openWorkspace("Сравнение документов", files.length
            ? "Файлы остались на устройстве. Откройте личный кабинет и выберите их там ещё раз."
            : "Откройте личный кабинет на roqvexis.ru и выберите два документа. Для анализа нужна действующая подписка.");
        return;
    }
    withAccess((api, user, signal) => filePanel(user.id, files, signal));
}

if (publicLanding) {
    document.querySelector(".upload__prompt").textContent = "Сравните два файла в личном кабинете";
    document.querySelector(".upload__hint").textContent = "Выберите их на roqvexis.ru, до 50 МБ каждый";
    dropZone.querySelector("[data-pick-file]").textContent = "К сравнению ↗";
}

document.querySelectorAll("[data-account]").forEach((button) => {
    button.addEventListener("click", () => {
        if (publicLanding) {
            openWorkspace("Личный кабинет", "Вход, регистрация и история анализов доступны на основном сайте Roqvexis.");
        } else {
            withAccess(historyPanel);
        }
    });
});
document.querySelectorAll("[data-pick-file]").forEach((button) => {
    button.addEventListener("click", () => startAnalysis());
});
document.querySelector("#open-graph").addEventListener("click", () => {
    if (publicLanding) {
        openWorkspace("Граф документа", "На этой странице показан пример. Чтобы открыть граф своего документа, перейдите в личный кабинет.");
    } else {
        withAccess(() => location.assign("/graphs"));
    }
});

// Dropping outside the target must not navigate away and discard an open analysis.
for (const type of ["dragover", "drop"]) {
    window.addEventListener(type, event => {
        if (!event.dataTransfer?.types.includes("Files")) return;
        event.preventDefault();
        if (!dropZone.contains(event.target)) {
            event.dataTransfer.dropEffect = "none";
            dropZone.classList.remove("upload__zone--dragover");
        }
    });
}
dropZone.addEventListener("dragover", (event) => {
    if (!event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    dropZone.classList.add("upload__zone--dragover");
});
dropZone.addEventListener("dragleave", ({ relatedTarget }) => {
    if (!dropZone.contains(relatedTarget)) dropZone.classList.remove("upload__zone--dragover");
});
dropZone.addEventListener("drop", (event) => {
    event.preventDefault();
    dropZone.classList.remove("upload__zone--dragover");
    const files = Array.from(event.dataTransfer.files);
    if (files.length && !dialog.open) startAnalysis(files);
});

const graphCanvas = document.querySelector(".graph__lines");
const graphContext = graphCanvas.getContext("2d");
const graphHint = document.querySelector(".graph__hint");
const graphButtons = Array.from(document.querySelectorAll(".graph__node"));
const graphPoints = Object.fromEntries(graphButtons.map((button) => [
    button.dataset.node,
    [
        parseFloat(button.style.getPropertyValue("--x")) * graphCanvas.width / 100,
        parseFloat(button.style.getPropertyValue("--y")) * graphCanvas.height / 100,
    ],
]));
const graphEdges = [
    ["contract", "civil"],
    ["contract", "law"],
    ["contract", "clause"],
    ["contract", "conflict"],
    ["civil", "clause"],
    ["law", "conflict"],
];
const graphNotes = {
    civil: "Статья 421 связана с договором и пунктом 3.1.",
    law: "Статья 450 регулирует изменение и расторжение договора. Сверьте с ней пункт 6.4.",
    contract: "Договор связан с двумя статьями ГК РФ и двумя пунктами.",
    clause: "Пункт 3.1 связан с договором и статьёй 421.",
    conflict: "Возможное противоречие между пунктом 6.4 и статьёй 450 ГК РФ. Проверьте условия расторжения.",
};
let selectedNode = null;

function drawGraph(activeNode) {
    graphContext.clearRect(0, 0, graphCanvas.width, graphCanvas.height);
    const connected = new Set();
    for (const [from, to] of graphEdges) {
        const related = activeNode === from || activeNode === to;
        if (related) {
            connected.add(from);
            connected.add(to);
        }
        const conflict = from === "law" && to === "conflict";
        const edgeColor = conflict ? graphConflict : graphEdge;
        graphContext.strokeStyle = related && !conflict ? graphHighlight : edgeColor;
        graphContext.globalAlpha = activeNode && !related ? 0.32 : 1;
        graphContext.lineWidth = related ? 2.5 : 1.35;
        graphContext.setLineDash(conflict ? [2, 4] : []);
        graphContext.beginPath();
        graphContext.moveTo(...graphPoints[from]);
        graphContext.lineTo(...graphPoints[to]);
        graphContext.stroke();
    }
    for (const button of graphButtons) {
        button.classList.toggle("graph__node--muted", Boolean(activeNode) && !connected.has(button.dataset.node));
    }
    graphHint.textContent = graphNotes[activeNode] ?? "Выберите узел, чтобы увидеть связи";
}

graphButtons.forEach((button) => {
    const node = button.dataset.node;
    button.addEventListener("pointerenter", () => drawGraph(node));
    button.addEventListener("pointerleave", () => drawGraph(selectedNode));
    button.addEventListener("focus", () => drawGraph(node));
    button.addEventListener("blur", () => drawGraph(selectedNode));
    button.addEventListener("keydown", event => {
        if (event.key !== "Escape") return;
        selectedNode = null;
        graphButtons.forEach(other => other.setAttribute("aria-pressed", "false"));
        drawGraph(null);
    });
    button.addEventListener("click", () => {
        selectedNode = selectedNode === node ? null : node;
        graphButtons.forEach((other) => {
            other.setAttribute("aria-pressed", String(other.dataset.node === selectedNode));
        });
        drawGraph(selectedNode);
    });
});
drawGraph(null);

function drawArea(canvas, values, color) {
    const context = canvas.getContext("2d");
    const inset = 64;
    const baseline = canvas.height - 24;
    const step = (canvas.width - inset) / (values.length - 1);
    context.fillStyle = color;
    context.beginPath();
    context.moveTo(inset, baseline);
    values.forEach((value, index) => context.lineTo(inset + index * step, baseline * (1 - value)));
    context.lineTo(canvas.width, baseline);
    context.closePath();
    context.fill();
}

function drawBars(canvas, values) {
    const context = canvas.getContext("2d");
    const inset = 72;
    const baseline = canvas.height - 24;
    const step = (canvas.width - inset - 8) / values.length;
    values.forEach((value, index) => {
        context.fillStyle = index % 2 === 0 ? chartBlue : chartLightBlue;
        context.fillRect(inset + index * step, baseline * (1 - value), step * .73, baseline * value);
    });
}

const documentsChart = document.querySelector('[data-chart="documents"]');
const confidenceChart = document.querySelector('[data-chart="confidence"]');
drawArea(documentsChart, [.54, .69, .88, .66, .66, .40, .49, .70, .91, .71, .53, .68, .70, .44, .22, .24, .26, .49, 1], chartLightBlue);
drawArea(documentsChart, [0, .56, .8, .66, .66, .38, .23, .15, .04, .05, .52, .67, .69, .67, .27, .08, .08, .24, 1], chartBlue);
drawArea(confidenceChart, [.52, .69, .87, .66, .67, .52, .33, .49, .64, .89, .64, .51, .70, .70, .55, .28, .23, .3, .50, 1], chartLightBlue);
drawArea(confidenceChart, [0, .49, .8, .65, .66, .49, .24, .18, .16, .08, .02, .38, .67, .68, .69, .34, .10, .12, .26, 1], chartBlue);
drawBars(document.querySelector('[data-chart="conflicts"]'), [
    .94, .72, .68, .3, .37, .17, .3, .49, .79, .12, .98, .15, .7, .28, .54, .23, .42, .14, .3, .32, .78,
]);

const headerForm = document.querySelector(".search-form--header");
const headerQuery = document.querySelector("#header-query");
const knowledge = document.querySelector("#knowledge");
const knowledgeForm = document.querySelector(".search-form--knowledge");
const knowledgeQuery = document.querySelector("#knowledge-query");
const searchStatus = document.querySelector(".knowledge__status");
const actList = document.querySelector(".knowledge__list");
const resetSearch = document.querySelector("#reset-search");
const acts = Array.from(document.querySelectorAll("[data-act]"));
const filters = Array.from(document.querySelectorAll("[data-category]"));
let activeCategory = "all";

function normalize(text) {
    return text.toLocaleLowerCase("ru").replaceAll("ё", "е").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

function filterActs() {
    const tokens = normalize(knowledgeQuery.value).split(" ").filter(Boolean);
    let count = 0;
    for (const act of acts) {
        const matchesCategory = activeCategory === "all" || act.dataset.act === activeCategory;
        const text = normalize(act.textContent + " " + act.dataset.keywords);
        const visible = matchesCategory && tokens.every((token) => text.includes(token));
        act.hidden = !visible;
        count += Number(visible);
    }
    actList.hidden = !count;
    const showAllExamples = activeCategory === "all" && !tokens.length;
    resetSearch.hidden = activeCategory === "all" && !knowledgeQuery.value;
    if (showAllExamples) searchStatus.textContent = "Документов в подборке — " + count;
    else if (count) searchStatus.textContent = `Найдено документов — ${count}`;
    else searchStatus.textContent = "Ничего не найдено. Проверьте запрос или выберите другую категорию.";
}

function selectCategory(category) {
    activeCategory = category;
    filters.forEach((filter) => {
        filter.setAttribute("aria-pressed", String(filter.dataset.category === category));
    });
    filterActs();
}

filters.forEach((filter) => filter.addEventListener("click", () => selectCategory(filter.dataset.category)));
knowledgeQuery.addEventListener("input", () => {
    headerQuery.value = knowledgeQuery.value;
    filterActs();
});
resetSearch.addEventListener("click", () => {
    knowledgeQuery.value = headerQuery.value = "";
    selectCategory("all");
    knowledgeQuery.focus();
});
function focusKnowledgeSearch() {
    // Native fragment navigation would move focus back to the section.
    if (location.hash !== "#knowledge") {
        history.pushState(null, "", "#knowledge");
        syncNavigation();
    }
    knowledgeQuery.focus({ preventScroll: true });
    knowledge.scrollIntoView({ block: "start" });
}
document.querySelector(".search-shortcut").addEventListener("click", (event) => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    focusKnowledgeSearch();
});
filterActs();
knowledgeForm.addEventListener("submit", (event) => event.preventDefault());
headerForm.addEventListener("submit", (event) => {
    event.preventDefault();
    knowledgeQuery.value = headerQuery.value;
    selectCategory("all");
    focusKnowledgeSearch();
});

const pageLinks = document.querySelectorAll(".header .nav__link[href^='#']");
function syncNavigation() {
    const section = ["#knowledge", "#about"].includes(location.hash) ? location.hash : "#top";
    for (const link of pageLinks) {
        const active = link.hash === section;
        link.classList.toggle("nav__link--active", active);
        if (active) link.setAttribute("aria-current", "location");
        else link.removeAttribute("aria-current");
    }
}
addEventListener("hashchange", syncNavigation);
syncNavigation();
