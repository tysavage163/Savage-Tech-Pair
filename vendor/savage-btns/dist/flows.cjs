const {  assertNonEmptyString  } = require('./validation.cjs');

function normalizeActionPayload(payload) {
  if (payload === undefined) return undefined;
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new TypeError('flowActionPayload must be an object');
  }
  const normalized = { ...payload };
  if (normalized.data !== undefined) {
    if (!normalized.data || typeof normalized.data !== 'object' || Array.isArray(normalized.data) || Object.keys(normalized.data).length === 0) {
      throw new TypeError('flowActionPayload.data must be a non-empty object');
    }
    normalized.data = JSON.stringify(normalized.data);
  }
  return normalized;
}

/** Send an existing WhatsApp Flow through Meta's official Cloud API (not through Baileys). */
async function sendWhatsAppFlow({
  accessToken,
  phoneNumberId,
  graphApiVersion,
  to,
  body,
  flowId,
  flowName,
  flowCta,
  flowToken = 'unused',
  flowAction = 'navigate',
  flowActionPayload,
  mode = 'published',
  header,
  footer,
  fetchImpl = globalThis.fetch
}) {
  assertNonEmptyString(accessToken, 'accessToken');
  assertNonEmptyString(phoneNumberId, 'phoneNumberId');
  assertNonEmptyString(graphApiVersion, 'graphApiVersion (for example vXX.X)');
  if (!/^v\d+\.\d+$/.test(graphApiVersion)) throw new TypeError('graphApiVersion must look like vXX.X');
  assertNonEmptyString(to, 'to');
  assertNonEmptyString(body, 'body');
  assertNonEmptyString(flowCta, 'flowCta');
  if (Boolean(flowId) === Boolean(flowName)) throw new TypeError('Provide exactly one of flowId or flowName');
  if (flowId !== undefined) assertNonEmptyString(flowId, 'flowId');
  if (flowName !== undefined) assertNonEmptyString(flowName, 'flowName');
  if (!['navigate', 'data_exchange'].includes(flowAction)) throw new TypeError('flowAction must be navigate or data_exchange');
  if (!['published', 'draft'].includes(mode)) throw new TypeError('mode must be published or draft');
  if (flowAction !== 'navigate' && flowActionPayload !== undefined) {
    throw new TypeError('flowActionPayload is only valid when flowAction is navigate');
  }
  if (typeof fetchImpl !== 'function') throw new TypeError('fetch is not available; provide fetchImpl');

  const parameters = {
    flow_message_version: '3',
    ...(flowId ? { flow_id: flowId } : { flow_name: flowName }),
    flow_cta: flowCta,
    flow_token: flowToken,
    flow_action: flowAction,
    mode
  };
  const payload = normalizeActionPayload(flowActionPayload);
  if (payload !== undefined) parameters.flow_action_payload = payload;

  const interactive = {
    type: 'flow',
    body: { text: body },
    action: { name: 'flow', parameters }
  };
  if (header !== undefined) {
    assertNonEmptyString(header, 'header');
    interactive.header = { type: 'text', text: header };
  }
  if (footer !== undefined) {
    assertNonEmptyString(footer, 'footer');
    interactive.footer = { text: footer };
  }

  const url = 'https://graph.facebook.com/' + graphApiVersion + '/' + phoneNumberId + '/messages';
  const response = await fetchImpl(url, {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + accessToken,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to,
      type: 'interactive',
      interactive
    })
  });

  let result;
  try { result = await response.json(); } catch { result = null; }
  if (!response.ok) {
    const error = new Error((result && result.error && result.error.message) || ('WhatsApp Cloud API request failed (' + response.status + ')'));
    error.status = response.status;
    error.response = result;
    throw error;
  }
  return result;
}

/** Extract completed Flow replies from Meta Cloud API webhook payloads. */
function extractWhatsAppFlowResponses(payload) {
  const output = [];
  for (const entry of payload?.entry ?? []) {
    for (const change of entry?.changes ?? []) {
      const value = change?.value;
      for (const message of value?.messages ?? []) {
        const reply = message?.interactive?.nfm_reply;
        if (message?.type !== 'interactive' || !reply) continue;
        let response;
        try { response = reply.response_json ? JSON.parse(reply.response_json) : undefined; }
        catch { response = undefined; }
        output.push({
          from: message.from,
          messageId: message.id,
          timestamp: message.timestamp,
          name: reply.name,
          body: reply.body,
          responseJson: reply.response_json,
          response
        });
      }
    }
  }
  return output;
}


module.exports = {
  sendWhatsAppFlow,
  extractWhatsAppFlowResponses
};
