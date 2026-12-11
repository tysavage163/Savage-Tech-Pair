'use strict';

const { sendNativeFlow } = require('savage-btns');
const { recordDiagnostic } = require('./diagnostics');

const BOT_REPO_URL = 'https://github.com/tysavage163/Savage-Tech';
const BOT_ZIP_URL = 'https://github.com/tysavage163/Savage-Tech/archive/refs/heads/main.zip';
const WHATSAPP_CHANNEL_URL = 'https://whatsapp.com/channel/0029VbCuEBJEAKWOWVH3G21e';

async function sendSessionCard(sock, jid, sessionId, options = {}) {
    if (!sock || typeof sock.sendMessage !== 'function') {
        throw new TypeError('A connected WhatsApp socket is required.');
    }
    if (typeof jid !== 'string' || !jid) {
        throw new TypeError('A recipient JID is required.');
    }
    if (typeof sessionId !== 'string' || !sessionId) {
        throw new TypeError('A session ID is required.');
    }

    const backupNote = options.tokenSaved
        ? ''
        : '\n\n⚠️ Backup storage was unavailable. Keep this full session ID safe.';

    const route = options.route === 'qr' ? 'qr' : 'pair';
    recordDiagnostic('session_delivery_started', 'info', { route });

    const body =
        'SAVAGE TECH\n\n' +
        'SESSION READY\n' +
        'Your WhatsApp connection session has been generated successfully.\n\n' +
        'SESSION ID\n' +
        sessionId + '\n\n' +
        'SESSIONS BY SPENCER\n\n' +
        'STATUS: Active and Working ✅\n' +
        'USES: Unlimited\n' +
        'EXPIRES: 31 days (inactivity)\n\n' +
        '⚠️ Do NOT share this Session ID.' +
        backupNote;

    // Native-flow CTA messages support up to three actions per message.
    try {
    await sendNativeFlow(sock, jid, {
        body,
        footer: 'SAVAGE TECH NETWORK',
        buttons: [
            { type: 'cta_copy', text: 'COPY SESSION', code: sessionId },
            { type: 'cta_url', text: 'VISIT BOT REPO', url: BOT_REPO_URL },
            { type: 'cta_url', text: 'DOWNLOAD BOT ZIP', url: BOT_ZIP_URL }
        ]
    });

    recordDiagnostic('session_card_sent', 'success', { route, format: 'native_flow' });

    // Keep the fourth action as a native URL button in its own compact message.
    await sendNativeFlow(sock, jid, {
        body: 'Stay connected with Savage Tech. Follow the official channel for updates.',
        footer: 'SESSIONS BY SPENCER',
        buttons: [
            { type: 'cta_url', text: 'JOIN WHATSAPP CHANNEL', url: WHATSAPP_CHANNEL_URL }
        ]
    });
    recordDiagnostic('channel_action_sent', 'success', { route, format: 'native_flow' });
    } catch (error) {
        recordDiagnostic('session_card_failed', 'error', {
            route,
            error: String(error?.message || error).slice(0, 240)
        });
        throw error;
    }
}

module.exports = { sendSessionCard };
