const root = document.documentElement;
const themeButton = document.querySelector(".theme-toggle");
let theme = "light";

try {
    if (localStorage.getItem("roqvexis-theme") === "dark") theme = "dark";
} catch {
    // The preference applies to this page when browser storage is disabled.
}

function applyTheme() {
    root.dataset.theme = theme;
    themeButton.setAttribute("aria-pressed", String(theme === "dark"));
}

themeButton.addEventListener("click", () => {
    theme = theme === "dark" ? "light" : "dark";
    applyTheme();

    try {
        localStorage.setItem("roqvexis-theme", theme);
    } catch {
        // This browser does not allow access to local storage.
    }
});

applyTheme();

const palette = getComputedStyle(root);
const chartBlue = palette.getPropertyValue("--chart-blue").trim();
const chartLightBlue = palette.getPropertyValue("--chart-light-blue").trim();
const graphEdge = palette.getPropertyValue("--graph-edge").trim();
const graphHighlight = palette.getPropertyValue("--graph-document").trim();
const graphConflict = palette.getPropertyValue("--graph-conflict").trim();

const fileInput = document.querySelector("#file-input");
const dropZone = document.querySelector(".upload__zone");
const fileMessage = document.querySelector(".upload__message");
const clearFile = document.querySelector(".upload__clear");
const allowedExtension = /\.(pdf|docx?|txt)$/i;
const maxFileSize = 50_000_000;

function showFileMessage(message, isError = false) {
    fileMessage.hidden = !message;
    fileMessage.textContent = message;
    fileMessage.classList.toggle("upload__message--error", isError);
    clearFile.hidden = !message || isError;
}

function selectFile(files) {
    if (!files.length) return;

    const file = files[0];
    if (files.length > 1) {
        showFileMessage("Выберите один документ.", true);
    } else if (!allowedExtension.test(file.name)) {
        showFileMessage("Выберите файл PDF, DOC, DOCX или TXT.", true);
    } else if (file.size > maxFileSize || file.size === 0) {
        showFileMessage(file.size === 0 ? "Файл пуст." : "Размер файла превышает 50 МБ.", true);
    } else {
        const size = new Intl.NumberFormat("ru", { maximumFractionDigits: 1 }).format(file.size / 1000);
        const sizeLabel = file.size < 1000 ? `${file.size} Б` : `${size} КБ`;
        showFileMessage(`Выбран файл «${file.name}» (${sizeLabel}). В демоверсии файл остаётся на устройстве.`);
    }
    fileInput.value = "";
}

document.querySelectorAll("[data-pick-file]").forEach((button) => {
    button.addEventListener("click", () => fileInput.click());
});
fileInput.addEventListener("change", () => selectFile(fileInput.files));
clearFile.addEventListener("click", () => {
    showFileMessage("");
    dropZone.querySelector("button").focus();
});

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
    selectFile(event.dataTransfer.files);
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
    law: "Статья 450 связана с договором и пунктом 6.4.",
    contract: "Договор связан с двумя статьями ГК РФ и двумя пунктами.",
    clause: "Пункт 3.1 связан с договором и статьёй 421.",
    conflict: "Пункт 6.4 связан с договором и статьёй 450.",
};
let selectedNode = null;

function drawGraph(activeNode) {
    graphContext.clearRect(0, 0, graphCanvas.width, graphCanvas.height);
    for (const [from, to] of graphEdges) {
        const related = activeNode === from || activeNode === to;
        const conflict = from === "law" && to === "conflict";
        const edgeColor = conflict ? graphConflict : graphEdge;
        graphContext.strokeStyle = related ? graphHighlight : edgeColor;
        graphContext.globalAlpha = activeNode && !related ? 0.32 : 1;
        graphContext.lineWidth = related ? 2.5 : 1.35;
        graphContext.setLineDash(conflict ? [2, 4] : []);
        graphContext.beginPath();
        graphContext.moveTo(...graphPoints[from]);
        graphContext.lineTo(...graphPoints[to]);
        graphContext.stroke();
    }
    graphHint.textContent = graphNotes[activeNode] ?? "Наведите на узел, чтобы увидеть связи";
}

graphButtons.forEach((button) => {
    const node = button.dataset.node;
    button.addEventListener("pointerenter", () => drawGraph(node));
    button.addEventListener("pointerleave", () => drawGraph(selectedNode));
    button.addEventListener("focus", () => drawGraph(node));
    button.addEventListener("blur", () => drawGraph(selectedNode));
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
        const text = normalize(act.textContent);
        const visible = matchesCategory && tokens.every((token) => text.includes(token));
        act.hidden = !visible;
        count += Number(visible);
    }
    searchStatus.hidden = false;
    actList.hidden = false;
    const showAllExamples = activeCategory === "all" && !tokens.length;
    if (showAllExamples) searchStatus.textContent = "Примеры нормативных актов";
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
knowledgeQuery.addEventListener("input", filterActs);
knowledgeForm.addEventListener("submit", (event) => event.preventDefault());
headerForm.addEventListener("submit", (event) => {
    event.preventDefault();
    knowledgeQuery.value = headerQuery.value;
    selectCategory("all");
    if (location.hash !== "#knowledge") location.hash = "knowledge";
    else knowledge.scrollIntoView();
    knowledgeQuery.focus({ preventScroll: true });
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
