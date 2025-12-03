(function () {
    const emailSelectors = [
        "input[type='email']",
        "input[type='text'][autocomplete='username']",
        "input[name*='email' i]",
        "input[id*='email' i]",
        "input[name*='user' i]",
        "input[id*='user' i]",
        "input[placeholder*='email' i]",
        "input[placeholder*='user' i]",
        "input[aria-label*='email' i]",
        "input[aria-label*='user' i]",
    ];

    const passwordSelectors = [
        "input[type='password']",
        "input[autocomplete='current-password']",
        "input[name*='pass' i]",
        "input[id*='pass' i]",
        "input[placeholder*='pass' i]",
        "input[aria-label*='pass' i]",
    ];

    /** Check if the current page has any visible login-related fields. */
    function hasLoginFields() {
        const hasPassword = document.querySelector(passwordSelectors.join(', '));
        const hasEmail = document.querySelector(emailSelectors.join(', '));
        return !!(hasPassword || hasEmail);
    }

    /** Extract a base domain from a hostname. */
    function getBaseDomain(hostname) {
        const parts = hostname.split('.');
        if (parts.length > 2) {
            return parts.slice(parts.length - 2).join('.');
        }
        return hostname;
    }

    const domain = getBaseDomain(window.location.hostname);
    let hasTriggeredAuth = false;
    let hasRequestedUnlock = false;

    /** Set value of an input and trigger input/change events. */
    function setNativeValue(element, value) {
        const lastValue = element.value;
        element.value = value;
        const inputEvent = new Event('input', { bubbles: true });
        element.dispatchEvent(inputEvent);
        const changeEvent = new Event('change', { bubbles: true });
        element.dispatchEvent(changeEvent);
    }

    document.addEventListener('submit', (e) => {
        const form = e.target;
        if (!form || form.nodeName !== 'FORM') return;

        const emailField = form.querySelector(emailSelectors.join(', '));
        const passField = form.querySelector(passwordSelectors.join(', '));

        if (emailField && passField && passField.value) {
            if (emailField.value.length > 255 || passField.value.length > 1024) {
                console.warn("Input too long, skipping save prompt");
                return;
            }

            chrome.runtime.sendMessage({
                type: "promptSave",
                data: {
                    url: window.location.origin,
                    username: emailField.value,
                    password: passField.value
                }
            });
        }
    }, true);

    /** Attempt to autofill the first valid email/username + password fields found on the page. */
    function autofillCredentials(username, password) {
        const emailFields = emailSelectors
            .flatMap(sel => Array.from(document.querySelectorAll(sel)))
            .filter(e => e && e.offsetParent);

        const passFields = passwordSelectors
            .flatMap(sel => Array.from(document.querySelectorAll(sel)))
            .filter(e => e && e.offsetParent);

        let chosenEmail = null;
        let chosenPass = null;

        outerLoop:
        for (let ef of emailFields) {
            const form = ef.form || ef.closest("form");
            for (let pf of passFields) {
                if (form && (pf.form === form)) {
                    chosenEmail = ef;
                    chosenPass = pf;
                    break outerLoop;
                }
                if (!form && !pf.form && ef.parentElement === pf.parentElement) {
                    chosenEmail = ef;
                    chosenPass = pf;
                    break outerLoop;
                }
            }
        }

        if (!chosenEmail && emailFields.length) {
            chosenEmail = emailFields[0];
        }
        if (!chosenPass && passFields.length) {
            chosenPass = passFields[0];
        }

        if (chosenEmail) {
            setNativeValue(chosenEmail, username);
        }

        if (chosenPass) {
            setNativeValue(chosenPass, password);
        }
    }

    /** Observe DOM mutations for newly added forms, then re-try autofill. */
    function observeDOMForLogin(username, password) {
        let fillCount = 0;
        const observer = new MutationObserver((mutations) => {
            const formChanged = mutations.some(m => {
                const addedForms = Array.from(m.addedNodes).some(node => node.nodeName === 'FORM' || node.nodeName === 'INPUT');
                return addedForms;
            });
            if (formChanged && fillCount < 5) {
                autofillCredentials(username, password);
                fillCount++;
            }
        });

        observer.observe(document.body, { childList: true, subtree: true });
        autofillCredentials(username, password);
    }

    /** Check vault status and autofill if unlocked. */
    function checkAndAutofill() {
        if (!hasLoginFields()) {
            return;
        }

        if (hasTriggeredAuth) {
            return;
        }
        hasTriggeredAuth = true;

        chrome.runtime.sendMessage({ type: "checkVaultStatus" }, (vaultResp) => {
            if (!vaultResp?.success) {
                return;
            }
            if (vaultResp.isLocked) {
                if (!hasRequestedUnlock) {
                    hasRequestedUnlock = true;
                    chrome.runtime.sendMessage({ type: "openUnlockWindow" });
                }
                return;
            }
            chrome.runtime.sendMessage({ type: "fetchCredentials", domain }, (credResp) => {
                if (credResp?.success && credResp.data) {
                    const { username, password } = credResp.data;
                    observeDOMForLogin(username, password);
                }
            });
        });
    }

    /** Global observer to detect when login fields appear on the page. */
    function startGlobalObserver() {
        const observer = new MutationObserver((mutations) => {
            if (!hasTriggeredAuth && hasLoginFields()) {
                checkAndAutofill();
            }
        });
        observer.observe(document.body, { childList: true, subtree: true });
    }

    checkAndAutofill();
    startGlobalObserver();

    /** Show a custom in-page prompt to save or update password. */
    function showSavePrompt(type, username, password, url) {
        const existingHost = document.getElementById('pm-save-prompt-host');
        if (existingHost) existingHost.remove();

        const host = document.createElement('div');
        host.id = 'pm-save-prompt-host';
        host.style.position = 'fixed';
        host.style.top = '0';
        host.style.right = '0';
        host.style.zIndex = '2147483647';
        host.style.pointerEvents = 'none';

        const shadow = host.attachShadow({ mode: 'closed' });

        const styleLink = document.createElement('link');
        styleLink.rel = 'stylesheet';
        styleLink.href = chrome.runtime.getURL('prompt.css');
        shadow.appendChild(styleLink);

        const prompt = document.createElement('div');
        prompt.id = 'pm-save-prompt';
        prompt.style.pointerEvents = 'auto';

        const titleText = type === 'update' ? 'Update Password' : 'Password Manager';
        const msgText = type === 'update' ? 'Update saved password for this site?' : 'New password detected.';

        const h3 = document.createElement('h3');
        h3.textContent = titleText;
        prompt.appendChild(h3);

        const p = document.createElement('p');
        p.textContent = msgText;
        prompt.appendChild(p);

        const actionsDiv = document.createElement('div');
        actionsDiv.className = 'pm-prompt-actions';

        const dismissBtn = document.createElement('button');
        dismissBtn.id = 'pm-dismiss-btn';
        dismissBtn.className = 'pm-btn pm-btn-secondary';
        dismissBtn.textContent = 'Dismiss';
        actionsDiv.appendChild(dismissBtn);

        const saveBtn = document.createElement('button');
        saveBtn.id = 'pm-save-btn';
        saveBtn.className = 'pm-btn pm-btn-primary';
        saveBtn.textContent = 'Save Password';
        actionsDiv.appendChild(saveBtn);

        prompt.appendChild(actionsDiv);
        shadow.appendChild(prompt);
        document.body.appendChild(host);

        dismissBtn.addEventListener('click', () => {
            host.remove();
            chrome.runtime.sendMessage({ type: "clearPending" });
        });

        saveBtn.addEventListener('click', () => {
            chrome.runtime.sendMessage({
                type: "savePassword",
                url: url,
                username: username,
                password: password
            }, (response) => {
                if (response && response.success) {
                    host.remove();
                } else {
                    alert("Failed to save: " + (response.error || "Unknown error"));
                }
            });
        });
    }

    chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
        if (msg.type === "showPrompt") {
            if (!msg.url || !msg.username || !msg.password) {
                console.error("Invalid prompt data received");
                return;
            }
            showSavePrompt(msg.promptType, msg.username, msg.password, msg.url);
            sendResponse({ success: true });
        }

        if (msg.type === "retryAutofill") {
            hasTriggeredAuth = false;
            hasRequestedUnlock = false;
            checkAndAutofill();
            sendResponse({ success: true });
        }
    });

    /** Check if there are any pending prompts for this tab. */
    function checkPendingPrompts() {
        chrome.runtime.sendMessage({ type: "checkPending" }, (response) => {
            if (response && response.success && response.pending) {
                const p = response.pending;
                showSavePrompt(p.promptType, p.username, p.password, p.url);
            }
        });
    }

    checkAndAutofill();
    checkPendingPrompts();

    /** Handle Single Page App (SPA) scenarios. */
    if (typeof navigation !== 'undefined') {
        navigation.addEventListener('navigate', (e) => {
            hasTriggeredAuth = false;
            hasRequestedUnlock = false;
            checkAndAutofill();
            checkPendingPrompts();
        });
    } else {
        let lastUrl = location.href;
        setInterval(() => {
            if (location.href !== lastUrl) {
                lastUrl = location.href;
                hasTriggeredAuth = false;
                hasRequestedUnlock = false;
                checkAndAutofill();
                checkPendingPrompts();
            }
        }, 1000);
    }
})();
