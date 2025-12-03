# IPC API Documentation

This document describes the Inter-Process Communication (IPC) protocol used between the **Browser Extension** and the **Electron Desktop App**.

## Overview

*   **Transport**: TCP Socket (Localhost) or Unix Domain Socket (in `os.tmpdir()`) / Named Pipe.
*   **Format**: JSON messages prefixed with a 4-byte little-endian length header.
*   **Authentication**: All requests must include a valid `token`.

## Message Format

Each message sent to the server must be structured as follows:

1.  **Length Header**: 4 bytes (UInt32LE) representing the length of the JSON payload.
2.  **Payload**: JSON string.

### Request Schema

```json
{
  "token": "YOUR_SECURE_TOKEN",
  "action": "ACTION_NAME",
  "domain": "optional_domain.com",
  "origin": "optional_origin_url"
}
```

### Response Schema

```json
{
  "success": true,
  "data": { ... },
  "message": "Optional message",
  "error": "Optional error string",
  "type": "responseType",
  "timestamp": 1234567890
}
```

## Available Actions

### 1. `isLocked`

Checks if the password vault is currently locked.

*   **Request**:
    ```json
    {
      "token": "...",
      "action": "isLocked"
    }
    ```
*   **Response**:
    ```json
    {
      "success": true,
      "isLocked": true,
      "type": "vaultStatusChanged"
    }
    ```

### 2. `getCredentials`

Retrieves credentials for a specific domain.

*   **Request**:
    ```json
    {
      "token": "...",
      "action": "getCredentials",
      "domain": "example.com"
    }
    ```
*   **Response**:
    ```json
    {
      "success": true,
      "data": {
        "username": "user@example.com",
        "password": "secret_password"
      },
      "type": "credentialsRetrieved"
    }
    ```

### 3. `openUnlockWindow`

Requests the desktop app to open the unlock screen (if locked).

*   **Request**:
    ```json
    {
      "token": "...",
      "action": "openUnlockWindow",
      "origin": "chrome-extension://..."
    }
    ```

### 4. `minimizeWindow`

Requests the desktop app to minimize itself.

*   **Request**:
    ```json
    {
      "token": "...",
      "action": "minimizeWindow"
    }
    ```

## Error Handling

If an error occurs (e.g., invalid token, malformed JSON, internal error), the server will respond with:

```json
{
  "success": false,
  "error": "Error description"
}
```
