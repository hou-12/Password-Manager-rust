// test-ipc-suite.js
import net from 'net';
import keytar from 'keytar';
import fs from 'fs';
import path from 'path';

const socketPath = '/tmp/password_manager.sock';
const HEADER_SIZE = 4;
const tests = [];

const logFile = path.join(process.cwd(), 'ipc_test_log_' + new Date().toISOString().replace(/[:.]/g, '-') + '.log');

function logToFile(message) {
    fs.appendFileSync(logFile, `[${new Date().toISOString()}] ${message}\n`);
}

function buildMessage(obj) {
    const payload = Buffer.from(JSON.stringify(obj));
    const header = Buffer.alloc(HEADER_SIZE);
    header.writeUInt32LE(payload.length, 0);
    return Buffer.concat([header, payload]);
}

function sendPayload(name, buffer) {
    return new Promise((resolve) => {
        const start = Date.now();
        const client = net.createConnection(socketPath);
        let responseBuffer = Buffer.alloc(0);
        let expectedLength = null;

        client.on('connect', () => {
            console.log(`\n[${name}] Connected`);
            logToFile(`${name}: Connected`);
            client.write(buffer);
        });

        client.on('data', (chunk) => {
            responseBuffer = Buffer.concat([responseBuffer, chunk]);
            if (expectedLength === null && responseBuffer.length >= HEADER_SIZE) {
                expectedLength = responseBuffer.readUInt32LE(0);
            }
            if (expectedLength && responseBuffer.length >= expectedLength + HEADER_SIZE) {
                const body = responseBuffer.slice(HEADER_SIZE, HEADER_SIZE + expectedLength);
                try {
                    const json = JSON.parse(body.toString());
                    const duration = Date.now() - start;
                    console.log(`[${name}] Response:`, json);
                    logToFile(`${name}: Success in ${duration}ms → ${JSON.stringify(json)}`);
                } catch (err) {
                    logToFile(`${name}: ❌ Failed to parse response - ${err.message}`);
                }
                client.end();
                resolve();
            }
        });

        client.on('error', (err) => {
            logToFile(`${name}: ❌ Socket error - ${err.message}`);
            resolve();
        });

        client.on('end', () => {
            console.log(`[${name}] Disconnected`);
            logToFile(`${name}: Disconnected`);
        });
    });
}

async function setupTests() {
    const token = await keytar.getPassword('PasswordManagerApp', 'ipc_secret_token');
    if (!token) {
        console.error('❌ Failed to retrieve token from keytar');
        process.exit(1);
    }

    // ✅ Valid request
    tests.push(() =>
        sendPayload('VALID TOKEN', buildMessage({ token, action: 'isLocked' }))
    );

    // ❌ Invalid token
    tests.push(() =>
        sendPayload('INVALID TOKEN', buildMessage({ token: 'TEST_TOKEN_PLACEHOLDER', action: 'isLocked' }))
    );

    // 💉 Invalid schema
    tests.push(() =>
        sendPayload('INVALID SCHEMA', buildMessage({ token, action: 'deleteAllUsers' }))
    );

    // 🧨 Malformed JSON
    tests.push(() =>
        sendPayload('MALFORMED JSON', Buffer.concat([
            Buffer.from([0x10, 0x00, 0x00, 0x00]),
            Buffer.from('{bad_json')
        ]))
    );

    // 📦 Oversized buffer
    tests.push(() =>
        sendPayload('BUFFER OVERFLOW', buildMessage({
            token,
            action: 'isLocked',
            junk: 'A'.repeat(150 * 1024)
        }))
    );

    // 🔁 Rate-limit spam
    tests.push(async () => {
        console.log('\n[RATE LIMIT] Spamming...');
        logToFile('RATE LIMIT TEST STARTED');
        for (let i = 0; i < 101; i++) {
            await sendPayload(`RATE-LIMIT ${i + 1}`, buildMessage({ token, action: 'isLocked' }));
        }
        logToFile('RATE LIMIT TEST COMPLETED');
    });
}

async function runAllTests() {
    console.log(`📄 Logging to: ${logFile}`);
    logToFile('--- IPC Test Suite Started ---');
    await setupTests();
    for (const test of tests) {
        await test();
    }
    logToFile('--- IPC Test Suite Complete ---');
    console.log('✅ All tests complete.');
}

runAllTests();
