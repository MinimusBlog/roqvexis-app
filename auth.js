const form = document.querySelector("form");
const fields = form.querySelector("fieldset");
const signIn = document.querySelector("#sign-in");
const signUp = document.querySelector("#sign-up");
const submit = form.querySelector("[type=submit]");
const feedback = document.querySelector("#auth-error");
const recovery = document.querySelector("#recovery");
const fullName = document.querySelector("#full-name");
const email = document.querySelector("#email");
const password = document.querySelector("#password");
const repeat = document.querySelector("#repeat");
const remember = document.querySelector("#remember");
const toggles = form.querySelectorAll(".secret button");
const local = ["127.0.0.1", "localhost", "[::1]"].includes(location.hostname);
const enabled = location.origin === "https://roqvexis.ru" || (local && /^https?:$/.test(location.protocol));
let register = false;
let pending;

function fieldError(input, message = "") {
    document.getElementById(input.getAttribute("aria-describedby")).textContent = message;
    input.setAttribute("aria-invalid", String(Boolean(message)));
}

function reveal(button, visible) {
    const input = document.getElementById(button.getAttribute("aria-controls"));
    input.type = visible ? "text" : "password";
    button.textContent = visible ? "Скрыть" : "Показать";
    button.setAttribute("aria-label", button.textContent + (input === repeat ? " повтор пароля" : " пароль"));
}

function clearPasswords() {
    password.value = repeat.value = "";
    toggles.forEach(button => reveal(button, false));
}

function switchMode(next) {
    if (pending) return;
    register = next;
    signIn.setAttribute("aria-pressed", String(!next));
    signUp.setAttribute("aria-pressed", String(next));
    document.title = next ? "Регистрация в Roqvexis" : "Вход в Roqvexis";
    fullName.disabled = repeat.disabled = !next;
    document.querySelector("#name-row").hidden = document.querySelector("#repeat-row").hidden = !next;
    recovery.hidden = next;
    password.autocomplete = next ? "new-password" : "current-password";
    password.placeholder = next ? "Не менее 6 символов" : "";
    submit.textContent = next ? "Зарегистрироваться" : "Войти";
    clearPasswords();
    feedback.textContent = "";
    [fullName, email, password, repeat].forEach(input => fieldError(input));
}

function validate() {
    if (register) fieldError(fullName, fullName.value.trim() ? "" : "Введите имя.");
    email.value = email.value.trim();
    const validEmail = email.validity.valid && email.value.length >= 5 &&
        /^[^@\s.]+(?:\.[^@\s.]+)*@[^@\s.]+(?:\.[^@\s.]+)+$/.test(email.value);
    fieldError(email, validEmail ? "" : "Введите адрес в формате name@example.com.");
    fieldError(password, !password.value.trim() ? "Введите пароль." :
        Array.from(password.value).length < 6 ? "Пароль должен содержать не менее 6 символов." : "");
    if (register) fieldError(repeat, !repeat.value ? "Повторите пароль." :
        password.value !== repeat.value ? "Пароли не совпадают." : "");
    const first = form.querySelector('[aria-invalid="true"]');
    first?.focus();
    return !first;
}

function requestError(status) {
    if (status === 429) return "Слишком много попыток. Попробуйте позже.";
    if (status === 422) return "Проверьте заполненные поля и повторите попытку.";
    if (status >= 500) return "Сервис временно недоступен. Попробуйте позже.";
    return register ? "Не удалось создать аккаунт. Проверьте данные или попробуйте войти."
        : "Не удалось войти. Проверьте почту и пароль.";
}

function setBusy(busy) {
    fields.disabled = !enabled || busy;
    signIn.disabled = signUp.disabled = busy;
    form.setAttribute("aria-busy", String(busy));
    submit.textContent = busy ? "Проверяем…" : register ? "Зарегистрироваться" : "Войти";
}

async function submitForm(event) {
    event.preventDefault();
    if (!enabled || pending || !validate()) return;
    feedback.textContent = "";
    const data = { email: email.value, password: password.value };
    if (register) data.name = fullName.value.trim();
    pending = new AbortController();
    const { signal } = pending;
    const options = { credentials: "same-origin", cache: "no-store", redirect: "error",
        signal: AbortSignal.any([signal, AbortSignal.timeout(20000)]) };
    setBusy(true);
    let submitted = false;
    try {
        const response = await fetch(register ? "/reg" : "/auth", {
            ...options, method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data),
        });
        if (!response.ok) {
            feedback.textContent = requestError(response.status);
            return;
        }
        submitted = true;
        const result = await response.json();
        signal.throwIfAborted();
        if (result?.requires_2fa === true || result?.redirect === "/2fa-auth") {
            clearPasswords();
            location.replace("/2fa-auth");
            return;
        }
        if (result?.success === false) {
            feedback.textContent = requestError(400);
            return;
        }
        const check = await fetch("/check-auth", options);
        const session = check.ok && await check.json();
        signal.throwIfAborted();
        if (session?.authenticated !== true || session.user?.id == null ||
            session.user.email?.toLowerCase() !== data.email.toLowerCase()) {
            feedback.textContent = "Сессия не подтверждена. Проверьте почту и разрешите cookie для сайта.";
            return;
        }
        try {
            if (remember.checked) localStorage.setItem("roqvexis-email", data.email);
            else localStorage.removeItem("roqvexis-email");
        } catch { /* Storage is optional. */ }
        clearPasswords();
        location.replace("./");
    } catch {
        if (!signal.aborted) feedback.textContent = submitted
            ? "Не удалось подтвердить сессию. Обновите главную страницу перед повторной попыткой."
            : "Нет ответа от сервера. Проверьте соединение и попробуйте снова.";
    } finally {
        if (!signal.aborted) {
            pending = null;
            setBusy(false);
        }
    }
}

signIn.addEventListener("click", () => { if (register) switchMode(false); });
signUp.addEventListener("click", () => { if (!register) switchMode(true); });
switchMode(location.hash === "#register");
if (enabled) {
    recovery.href = "/password_recovery";
    document.querySelector("#preview").hidden = true;
    try {
        email.value = localStorage.getItem("roqvexis-email") || "";
        remember.checked = Boolean(email.value);
    } catch { /* Browser storage disabled. */ }
    remember.addEventListener("change", () => {
        if (!remember.checked) {
            try { localStorage.removeItem("roqvexis-email"); } catch { /* No storage. */ }
        }
    });
    toggles.forEach(button => button.addEventListener("click", () =>
        reveal(button, document.getElementById(button.getAttribute("aria-controls")).type === "password")));
    form.addEventListener("input", ({ target }) => {
        feedback.textContent = "";
        if (target.hasAttribute("aria-describedby")) fieldError(target);
        if (target === password) fieldError(repeat);
    });
    form.addEventListener("submit", submitForm);
    window.addEventListener("pagehide", () => {
        pending?.abort();
        pending = null;
        clearPasswords();
        setBusy(false);
    });
    setBusy(false);
}
