document.addEventListener('DOMContentLoaded', function () {
    const statusDisplay = document.getElementById('status-display');
    const unlockBtn = document.getElementById('unlock-btn');
    const minimizeBtn = document.getElementById('minimize-btn');
    const pendingSection = document.getElementById('pending-section');
    const saveBtn = document.getElementById('save-btn');
    const dismissBtn = document.getElementById('dismiss-btn');
    const pendingUrl = document.getElementById('pending-url');
    const pendingUsername = document.getElementById('pending-username');

    let pendingCredentials = null;

    // Check vault status when popup opens
    checkVaultStatus();
    checkPendingCredentials();

    // Set up button listeners
    unlockBtn.addEventListener('click', function () {
        unlockBtn.disabled = true;
        statusDisplay.textContent = 'Opening vault...';
        statusDisplay.className = 'status loading';

        chrome.runtime.sendMessage({ type: 'openUnlockWindow' }, function (response) {
            if (response && response.success) {
                // Start polling for status changes
                startStatusPolling();
            } else {
                unlockBtn.disabled = false;
                statusDisplay.textContent = 'Failed to open vault';
                statusDisplay.className = 'status error';
            }
        });
    });

    minimizeBtn.addEventListener('click', function () {
        minimizeBtn.disabled = true;
        statusDisplay.textContent = 'Minimizing vault...';
        statusDisplay.className = 'status loading';

        chrome.runtime.sendMessage({ type: 'minimizeVaultWindow' }, function (response) {
            if (response && response.success) {
                statusDisplay.textContent = 'Vault minimized';
                statusDisplay.className = 'status minimized';
            } else {
                minimizeBtn.disabled = false;
                statusDisplay.textContent = 'Failed to minimize vault';
                statusDisplay.className = 'status error';
            }
        });
    });

    saveBtn.addEventListener('click', function () {
        if (!pendingCredentials) return;

        saveBtn.disabled = true;
        dismissBtn.disabled = true;

        // Check if vault is unlocked before saving
        chrome.runtime.sendMessage({ type: 'checkVaultStatus' }, function (vaultResp) {
            if (!vaultResp?.success || vaultResp.isLocked) {
                alert('Vault is locked. Please unlock it first.');
                saveBtn.disabled = false;
                dismissBtn.disabled = false;
                return;
            }

            // Save the password
            chrome.runtime.sendMessage({
                type: 'savePassword',
                url: pendingCredentials.url,
                username: pendingCredentials.username,
                password: pendingCredentials.password
            }, function (response) {
                if (response && response.success) {
                    statusDisplay.textContent = '✅ Password saved!';
                    statusDisplay.className = 'status unlocked';
                    pendingSection.style.display = 'none';
                    pendingCredentials = null;
                } else {
                    alert('Failed to save password: ' + (response?.error || 'Unknown error'));
                    saveBtn.disabled = false;
                    dismissBtn.disabled = false;
                }
            });
        });
    });

    dismissBtn.addEventListener('click', function () {
        if (!pendingCredentials) return;

        // Clear pending credentials from memory
        pendingCredentials = null;
        pendingSection.style.display = 'none';
        statusDisplay.textContent = 'Password dismissed';
        statusDisplay.className = 'status';
    });

    // Listen for responses from background script
    chrome.runtime.onMessage.addListener(function (message) {
        if (message.type === 'nativeResponse') {
            const response = message.payload;

            if (response.type === 'vaultStatus') {
                updateStatusDisplay(response.isLocked);
                updateButtonStates(response.isLocked);
            }
        }
    });

    function checkVaultStatus() {
        chrome.runtime.sendMessage({ type: 'checkVaultStatus' }, function (response) {
            if (response && response.success !== undefined) {
                updateStatusDisplay(response.isLocked);
                updateButtonStates(response.isLocked);
            }
        });
    }

    function updateStatusDisplay(isLocked) {
        if (isLocked) {
            statusDisplay.textContent = 'Vault status: Locked';
            statusDisplay.className = 'status locked';
        } else {
            statusDisplay.textContent = 'Vault status: Unlocked';
            statusDisplay.className = 'status unlocked';
        }
    }

    function updateButtonStates(isLocked) {
        unlockBtn.disabled = !isLocked;
        minimizeBtn.disabled = isLocked;
    }

    function checkPendingCredentials() {
        // Query background script for any pending credentials
        chrome.runtime.sendMessage({
            type: 'retrievePendingCredentials'
        }, function (response) {
            if (response && response.success && response.data) {
                pendingCredentials = {
                    url: response.data.url,
                    username: response.data.username,
                    password: response.data.password
                };

                // Display pending credentials UI
                pendingUrl.textContent = response.data.url;
                pendingUsername.textContent = response.data.username;
                pendingSection.style.display = 'block';
            }
        });
    }

    let statusPollingInterval;
    function startStatusPolling() {
        // Clear any existing interval
        if (statusPollingInterval) {
            clearInterval(statusPollingInterval);
        }

        // Poll every 500ms
        statusPollingInterval = setInterval(() => {
            checkVaultStatus();
        }, 500);

        // Stop polling after 30 seconds
        setTimeout(() => {
            if (statusPollingInterval) {
                clearInterval(statusPollingInterval);
                statusPollingInterval = null;
            }
        }, 30000);
    }
});