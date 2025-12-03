function debugLog(...args) {
    // No-op in production
}

chrome.runtime.onInstalled.addListener(() => { });

const pendingCredentials = {};

class NativeHostClient {
    constructor() {
        this.port = null;
        this.sessionKey = null;
        this.pendingRequests = new Map();
        this.requestId = 0;
        this.isReady = false;
        this.connect();
    }

    connect() {
        try {
            this.port = chrome.runtime.connectNative("com.hou12.passwordmanager");
            this.port.onMessage.addListener(this.onMessage.bind(this));
            this.port.onDisconnect.addListener(this.onDisconnect.bind(this));
        } catch (e) {
            console.error("Failed to connect to native host:", e);
        }
    }

    onMessage(msg) {
        if (msg.type === 'handshake') {
            this.sessionKey = msg.key;
            this.isReady = true;
            return;
        }

        if (msg.id !== undefined) {
            const req = this.pendingRequests.get(msg.id);
            if (req) {
                this.pendingRequests.delete(msg.id);
                if (msg.success) {
                    req.resolve(msg);
                } else {
                    req.reject(msg.error || "Unknown error");
                }
            }
        }
    }

    onDisconnect() {
        const err = chrome.runtime.lastError ? chrome.runtime.lastError.message : "Disconnected";
        console.error("Native Host disconnected:", err);
        this.port = null;
        this.isReady = false;
        this.sessionKey = null;

        for (const [id, req] of this.pendingRequests) {
            req.reject("Native Host disconnected");
        }
        this.pendingRequests.clear();

        // Attempt reconnect after delay
        setTimeout(() => this.connect(), 2000);
    }

    async send(action, data = {}) {
        if (!this.port) {
            this.connect();
        }

        // Wait for handshake (max 5 seconds)
        if (!this.isReady) {
            let attempts = 0;
            while (!this.isReady && attempts < 50) {
                await new Promise(r => setTimeout(r, 100));
                attempts++;
            }
            if (!this.isReady) {
                throw new Error("Native Host not ready (handshake timeout)");
            }
        }

        const id = ++this.requestId;
        const payload = {
            id,
            action,
            key: this.sessionKey,
            ...data,
            timestamp: Date.now()
        };

        return new Promise((resolve, reject) => {
            this.pendingRequests.set(id, { resolve, reject });
            try {
                this.port.postMessage(payload);
            } catch (e) {
                this.pendingRequests.delete(id);
                reject(e);
            }
        });
    }
}

const nativeClient = new NativeHostClient();

async function sendToNativeHost(action, data = {}) {
    return nativeClient.send(action, data);
}

function getCredentials(domain) {
    return sendToNativeHost("getCredentials", { domain });
}

function checkVaultStatus() {
    return sendToNativeHost("isLocked");
}

function openUnlockWindow() {
    return sendToNativeHost("openUnlockWindow", { origin: "extension" });
}

function openVaultMinimizer() {
    return sendToNativeHost("minimizeWindow");
}

/** Extract a base domain from a hostname. */
function getBaseDomain(hostname) {
    const parts = hostname.split('.');
    if (parts.length > 2) {
        return parts.slice(parts.length - 2).join('.');
    }
    return hostname;
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (sender.origin === "null") {
        console.error("Security: Rejected message from null origin");
        sendResponse({ success: false, error: "Access denied" });
        return true;
    }

    if (msg.type === "test") {
        sendResponse({ success: true, message: "Test acknowledged" });
        return true;
    }

    if (msg.type === "storePendingCredentials") {
        if (msg.domain) {
            pendingCredentials[msg.domain] = {
                username: msg.username,
                password: msg.password
            };
        }
        sendResponse({ success: true, message: "Pending credentials stored" });
        return true;
    }

    if (msg.type === "promptSave") {
        if (!sender.tab || !sender.tab.id) {
            console.error("Security: promptSave request without valid tab");
            sendResponse({ success: false, error: "Invalid context" });
            return true;
        }

        const { url, username, password } = msg.data;
        const tabId = sender.tab.id;
        getCredentials(url)
            .then((response) => {
                let shouldPrompt = true;
                let promptType = 'save';

                if (response.success && response.data) {
                    const existing = response.data;
                    if (existing.password === password) {
                        shouldPrompt = false;
                    } else {
                        promptType = 'update';
                    }
                }

                if (shouldPrompt) {
                    pendingCredentials[tabId] = {
                        url,
                        username,
                        password,
                        promptType,
                        timestamp: Date.now()
                    };

                    chrome.tabs.sendMessage(tabId, {
                        type: "showPrompt",
                        promptType: promptType,
                        url: url,
                        username: username,
                        password: password
                    });
                }

                sendResponse({ success: true, message: shouldPrompt ? "Prompt requested" : "Prompt skipped" });
            })
            .catch((err) => {
                console.error("Error checking credentials for prompt:", err);
                pendingCredentials[tabId] = {
                    url,
                    username,
                    password,
                    promptType: 'save',
                    timestamp: Date.now()
                };
                chrome.tabs.sendMessage(tabId, {
                    type: "showPrompt",
                    promptType: 'save',
                    url: url,
                    username: username,
                    password: password
                });
                sendResponse({ success: true, message: "Prompt requested (fallback)" });
            });

        return true;
    }

    if (msg.type === "checkPending") {
        const tabId = sender.tab ? sender.tab.id : 'unknown';
        if (tabId !== 'unknown' && pendingCredentials[tabId]) {
            const pending = pendingCredentials[tabId];
            if (Date.now() - pending.timestamp < 5 * 60 * 1000) {
                sendResponse({ success: true, pending: pending });
            } else {
                delete pendingCredentials[tabId];
                sendResponse({ success: false });
            }
        } else {
            sendResponse({ success: false });
        }
        return true;
    }

    if (msg.type === "clearPending") {
        const tabId = sender.tab ? sender.tab.id : 'unknown';
        if (tabId !== 'unknown') {
            delete pendingCredentials[tabId];
        }
        sendResponse({ success: true });
        return true;
    }

    if (msg.type === "savePassword") {
        const tabId = sender.tab ? sender.tab.id : 'unknown';
        const senderUrl = sender.tab ? sender.tab.url : null;

        if (senderUrl) {
            try {
                const senderOrigin = new URL(senderUrl).origin;
                const targetOrigin = new URL(msg.url).origin;
                if (senderOrigin !== targetOrigin) {
                    console.error(`Origin mismatch: Sender ${senderOrigin} tried to save for ${targetOrigin}`);
                    sendResponse({ success: false, error: "Origin mismatch" });
                    return true;
                }
            } catch (e) {
                console.error("Invalid URL in origin check:", e);
                sendResponse({ success: false, error: "Invalid URL" });
                return true;
            }
        }

        sendToNativeHost("savePassword", {
            url: msg.url,
            username: msg.username,
            password: msg.password
        })
            .then((response) => {
                if (response.success && tabId !== 'unknown') {
                    delete pendingCredentials[tabId];
                }
                sendResponse(response);
            })
            .catch((error) => {
                console.error("Failed to save password:", error);
                sendResponse({ success: false, error });
            });
        return true;
    }

    if (msg.type === "fetchCredentials") {
        const senderUrl = sender.tab ? sender.tab.url : null;

        if (senderUrl) {
            try {
                const senderHostname = new URL(senderUrl).hostname;
                const senderDomain = getBaseDomain(senderHostname);
                const requestedDomain = getBaseDomain(msg.domain);

                if (senderDomain !== requestedDomain) {
                    console.error(`Origin mismatch: Sender ${senderDomain} tried to fetch for ${requestedDomain}`);
                    sendResponse({ success: false, error: "Origin mismatch" });
                    return true;
                }
            } catch (e) {
                console.error("Invalid URL in origin check:", e);
                sendResponse({ success: false, error: "Invalid URL" });
                return true;
            }
        }

        getCredentials(msg.domain)
            .then((response) => {
                sendResponse(response);
            })
            .catch((error) => {
                console.error("Failed to get credentials:", error);
                sendResponse({ success: false, error });
            });
        return true;
    }

    if (msg.type === "checkVaultStatus") {
        checkVaultStatus()
            .then((response) => {
                sendResponse(response);
            })
            .catch((error) => {
                sendResponse({ success: false, error });
            });
        return true;
    }

    if (msg.type === "openUnlockWindow") {
        openUnlockWindow()
            .then((response) => {
                sendResponse(response);

                const tabId = sender.tab ? sender.tab.id : null;
                if (tabId) {
                    debugLog("Starting unlock polling for tab:", tabId);
                    const pollInterval = setInterval(() => {
                        checkVaultStatus()
                            .then((statusResp) => {
                                if (statusResp && statusResp.success && !statusResp.isLocked) {
                                    debugLog("Vault unlocked detected via polling!");
                                    clearInterval(pollInterval);
                                    chrome.tabs.sendMessage(tabId, { type: "retryAutofill" });
                                }
                            })
                            .catch((err) => {
                                console.error("Polling error:", err);
                            });
                    }, 1000);

                    setTimeout(() => {
                        clearInterval(pollInterval);
                    }, 60000);
                }
            })
            .catch((error) => {
                sendResponse({ success: false, error });
            });
        return true;
    }

    if (msg.type === "minimizeWindow") {
        openVaultMinimizer()
            .then((response) => {
                sendResponse(response);
            })
            .catch((error) => {
                sendResponse({ success: false, error });
            });
        return true;
    }

    return false;
});
