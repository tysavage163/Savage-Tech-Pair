const {  assertNonEmptyString  } = require('./validation.cjs');

const FLOW_CATEGORIES = new Set([
  'SIGN_UP', 'SIGN_IN', 'APPOINTMENT_BOOKING', 'LEAD_GENERATION',
  'CONTACT_US', 'CUSTOMER_SUPPORT', 'SURVEY', 'OTHER'
]);

function validateGraphCredentials(accessToken, graphApiVersion) {
  assertNonEmptyString(accessToken, 'accessToken');
  assertNonEmptyString(graphApiVersion, 'graphApiVersion (for example vXX.X)');
  if (!/^v\d+\.\d+$/.test(graphApiVersion)) throw new TypeError('graphApiVersion must look like vXX.X');
}

async function graphRequest(url, accessToken, body, fetchImpl = globalThis.fetch) {
  if (typeof fetchImpl !== 'function') throw new TypeError('fetch is not available; provide fetchImpl');
  const response = await fetchImpl(url, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + accessToken, 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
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

/** Create a Flow under a WhatsApp Business Account using Meta's Flows API. */
async function createWhatsAppFlow({
  accessToken, graphApiVersion, wabaId, name, categories, flowJson,
  publish = false, endpointUri, fetchImpl = globalThis.fetch
}) {
  validateGraphCredentials(accessToken, graphApiVersion);
  assertNonEmptyString(wabaId, 'wabaId');
  assertNonEmptyString(name, 'name');
  if (!Array.isArray(categories) || categories.length === 0) throw new TypeError('categories must be a non-empty array');
  for (const category of categories) {
    if (!FLOW_CATEGORIES.has(category)) throw new TypeError('Unsupported Flow category: ' + category);
  }
  if (typeof publish !== 'boolean') throw new TypeError('publish must be a boolean');
  if (publish && flowJson === undefined) throw new TypeError('flowJson is required when publish is true');

  const payload = { name, categories };
  if (flowJson !== undefined) {
    let parsed = flowJson;
    if (typeof flowJson === 'string') {
      try { parsed = JSON.parse(flowJson); }
      catch { throw new TypeError('flowJson must be valid JSON'); }
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || typeof parsed.version !== 'string' || !Array.isArray(parsed.screens)) {
      throw new TypeError('flowJson must be a Flow JSON object with a version and screens array');
    }
    payload.flow_json = JSON.stringify(parsed);
  }
  if (publish) payload.publish = true;
  if (endpointUri !== undefined) {
    assertNonEmptyString(endpointUri, 'endpointUri');
    const endpoint = new URL(endpointUri);
    if (endpoint.protocol !== 'https:') throw new TypeError('endpointUri must use https');
    payload.endpoint_uri = endpointUri;
  }

  const url = 'https://graph.facebook.com/' + graphApiVersion + '/' + wabaId + '/flows';
  return graphRequest(url, accessToken, payload, fetchImpl);
}

/** Publish an existing draft Flow after Meta validation and publishing checks pass. */
async function publishWhatsAppFlow({ accessToken, graphApiVersion, flowId, fetchImpl = globalThis.fetch }) {
  validateGraphCredentials(accessToken, graphApiVersion);
  assertNonEmptyString(flowId, 'flowId');
  const url = 'https://graph.facebook.com/' + graphApiVersion + '/' + flowId + '/publish';
  return graphRequest(url, accessToken, undefined, fetchImpl);
}


module.exports = {
  createWhatsAppFlow,
  publishWhatsAppFlow
};
