'use strict';

const events = [];
const MAX_EVENTS = 30;

function recordDiagnostic(event, status = 'info', details = {}) {
    const safe = {
        time: new Date().toISOString(),
        event: String(event).slice(0, 80),
        status: ['success', 'error', 'warning', 'info'].includes(status) ? status : 'info'
    };
    if (details.route) safe.route = details.route;
    if (details.format) safe.format = details.format;
    if (details.error) safe.error = String(details.error).slice(0, 240);
    events.unshift(safe);
    if (events.length > MAX_EVENTS) events.length = MAX_EVENTS;
}

function readPackageVersion(name) {
    try { return require(name + '/package.json').version || 'unknown'; }
    catch (_) {
        try {
            const fs = require('fs');
            const path = require('path');
            const entry = require.resolve(name);
            const candidates = [
                path.join(path.dirname(entry), '..', 'package.json'),
                path.join(path.dirname(entry), '..', '..', 'package.json')
            ];
            for (const file of candidates) {
                try { return JSON.parse(fs.readFileSync(file, 'utf8')).version || 'unknown'; }
                catch (_) {}
            }
        } catch (_) {}
    }
    return 'not installed / not resolvable';
}

function getDiagnostics() {
    let sendNativeFlowAvailable = false;
    try {
        sendNativeFlowAvailable = typeof require('savage-btns').sendNativeFlow === 'function';
    } catch (_) {}

    return {
        service: 'Savage Tech Session Generator',
        buildMarker: 'SAVAGE-SESSION-CARD-V2-DEBUG',
        renderCommit: process.env.RENDER_GIT_COMMIT || process.env.SOURCE_VERSION || 'not provided by host',
        node: process.version,
        environment: process.env.NODE_ENV || 'not set',
        dependencies: {
            savageBaileys: readPackageVersion('savage-baileys'),
            savageBtns: readPackageVersion('savage-btns')
        },
        sessionDelivery: {
            helperLoaded: true,
            nativeFlowAvailable: sendNativeFlowAvailable,
            routes: ['pair', 'qr']
        },
        lastEvents: events
    };
}

module.exports = { recordDiagnostic, getDiagnostics };
