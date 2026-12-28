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
