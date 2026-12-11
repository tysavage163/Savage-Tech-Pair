'use strict';

const { sendNativeFlow } = require('savage-btns');

const BOT_REPO_URL = 'https://github.com/tysavage163/Savage-Tech';
const BOT_ZIP_URL = 'https://github.com/tysavage163/Savage-Tech/archive/refs/heads/main.zip';

async function sendSessionCard(sock, jid, sessionId) {
    if (!sock || typeof sock.sendMessage !== 'function') {
        throw new TypeError('A connected WhatsApp socket is required.');
    }
    if (typeof jid !== 'string' || !jid) {
        throw new TypeError('A recipient JID is required.');
    }
    if (typeof sessionId !== 'string' || !sessionId) {
        throw new TypeError('A session ID is required.');
    }

    await sendNativeFlow(sock, jid, {
        body: 'SΛVΛGΞ TECH\\nSESSION READY ✓\\n\\n' + sessionId,
        footer: 'sessions by Spencer',
        buttons: [
            { type: 'cta_copy', text: 'COPY SESSION', code: sessionId },
            { type: 'cta_url', text: 'VISIT BOT REPO', url: BOT_REPO_URL },
            { type: 'cta_url', text: 'DOWNLOAD ZIP', url: BOT_ZIP_URL }
        ]
    });
}

module.exports = { sendSessionCard };
