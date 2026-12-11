const {
  assertNonEmptyString,
  validateCarouselCards,
  validateInteractiveHeader,
  validateNativeButtons
 } = require('./validation.cjs');

function assertSocket(sock) {
  if (!sock || typeof sock.sendMessage !== 'function') {
    throw new TypeError('sock must be a connected Baileys-compatible socket with sendMessage()');
  }
}

function log(logger, level, fields, message) {
  const method = logger && logger[level];
  if (typeof method === 'function') method.call(logger, fields, message);
}

async function sendLogged(sock, jid, content, sendOptions, logger, kind, details) {
  const startedAt = Date.now();
  log(logger, 'debug', { jid, kind, ...details }, '[SAVAGE-BTNS] Preparing interactive message');
  try {
    const result = await sock.sendMessage(jid, content, sendOptions);
    log(logger, 'info', {
      jid,
      kind,
      messageId: result?.key?.id,
      durationMs: Date.now() - startedAt,
      ...details
    }, '[SAVAGE-BTNS] Interactive message relayed');
    return result;
  } catch (error) {
    log(logger, 'error', {
      jid,
      kind,
      durationMs: Date.now() - startedAt,
      error: error?.message || String(error),
      ...details
    }, '[SAVAGE-BTNS] Interactive message send failed');
    throw error;
  }
}

/** Send a Baileys native-flow interactive message. */
async function sendNativeFlow(sock, jid, options, sendOptions) {
  assertSocket(sock);
  assertNonEmptyString(jid, 'jid');
  if (!options || typeof options !== 'object' || Array.isArray(options)) {
    throw new TypeError('options must be an object');
  }
  if (options.carousel !== undefined) {
    throw new TypeError('Use sendCarousel() for carousel messages');
  }

  validateInteractiveHeader(options.header);
  validateNativeButtons(options.buttons);
  if (options.body !== undefined) assertNonEmptyString(options.body, 'body');
  if (options.footer !== undefined) assertNonEmptyString(options.footer, 'footer');

  const messageVersion = options.messageVersion ?? 1;
  if (!Number.isInteger(messageVersion) || messageVersion < 1) {
    throw new TypeError('messageVersion must be a positive integer');
  }

  const interactive = {
    nativeFlow: {
      buttons: options.buttons,
      messageVersion
    }
  };
  if (options.body !== undefined) interactive.body = options.body;
  if (options.footer !== undefined) interactive.footer = options.footer;
  if (options.header !== undefined) interactive.header = options.header;

  return sendLogged(
    sock,
    jid,
    { interactive },
    sendOptions,
    options.logger,
    'native_flow',
    { buttonCount: options.buttons.length }
  );
}

/** Send a native carousel. Each card requires an image or video header. */
async function sendCarousel(sock, jid, options, sendOptions) {
  assertSocket(sock);
  assertNonEmptyString(jid, 'jid');
  if (!options || typeof options !== 'object' || Array.isArray(options)) {
    throw new TypeError('options must be an object');
  }

  validateCarouselCards(options.cards);
  if (options.body !== undefined) assertNonEmptyString(options.body, 'body');
  if (options.footer !== undefined) assertNonEmptyString(options.footer, 'footer');

  const messageVersion = options.messageVersion ?? 1;
  if (!Number.isInteger(messageVersion) || messageVersion < 1) {
    throw new TypeError('messageVersion must be a positive integer');
  }

  const interactive = {
    carousel: {
      cards: options.cards,
      messageVersion
    }
  };
  if (options.body !== undefined) interactive.body = options.body;
  if (options.footer !== undefined) interactive.footer = options.footer;

  const buttonCount = options.cards.reduce(
    (total, card) => total + card.buttons.length,
    0
  );

  return sendLogged(
    sock,
    jid,
    { interactive },
    sendOptions,
    options.logger,
    'carousel',
    { cardCount: options.cards.length, buttonCount }
  );
}

function unwrapMessage(input) {
  const isEnvelope = Boolean(
    input &&
    typeof input === 'object' &&
    input.message &&
    typeof input.message === 'object'
  );

  let content = isEnvelope ? input.message : input;
  const wrappers = [
    'ephemeralMessage',
    'viewOnceMessage',
    'viewOnceMessageV2',
    'viewOnceMessageV2Extension',
    'documentWithCaptionMessage',
    'editedMessage',
    'groupMentionedMessage'
  ];

  for (let depth = 0; depth < 10 && content; depth += 1) {
    let next;
    for (const wrapper of wrappers) {
      if (content[wrapper]?.message) {
        next = content[wrapper].message;
        break;
      }
    }
    if (!next) break;
    content = next;
  }

  return { content, envelope: isEnvelope ? input : undefined };
}

/**
 * Extract an interactive response from a Baileys message.
 * This only decodes the user's selection; it never executes the selected action.
 */
function extractInteractiveResponse(input) {
  const { content } = unwrapMessage(input);
  if (!content || typeof content !== 'object') return null;

  const interactive = content.interactiveResponseMessage;
  const native = interactive?.nativeFlowResponseMessage;
  if (native) {
    let params;
    let parseError = false;

    if (native.paramsJson) {
      try {
        params = JSON.parse(native.paramsJson);
      } catch {
        parseError = true;
      }
    }

    const id = params && typeof params === 'object'
      ? (params.id ?? params.selected_row_id ?? params.selectedRowId)
      : undefined;

    return {
      type: 'native_flow',
      name: native.name,
      version: native.version,
      text: interactive.body?.text,
      paramsJson: native.paramsJson,
      params,
      id,
      parseError
    };
  }

  const template = content.templateButtonReplyMessage;
  if (template) {
    return {
      type: 'quick_reply',
      id: template.selectedId,
      text: template.selectedDisplayText,
      index: template.selectedIndex,
      carouselCardIndex: template.selectedCarouselCardIndex
    };
  }

  const button = content.buttonsResponseMessage;
  if (button) {
    return {
      type: 'button_reply',
      id: button.selectedButtonId,
      text: button.selectedDisplayText
    };
  }

  const list = content.listResponseMessage;
  if (list) {
    return {
      type: 'list_reply',
      id: list.singleSelectReply?.selectedRowId,
      title: list.title,
      description: list.description
    };
  }

  return null;
}

/**
 * Subscribe to messages.upsert and pass decoded interactions to handler.
 * Returns an unsubscribe function. No command is executed automatically.
 */
function watchInteractiveResponses(sock, handler, options = {}) {
  if (!sock?.ev || typeof sock.ev.on !== 'function') {
    throw new TypeError('sock.ev must provide on() to watch incoming messages');
  }
  if (typeof handler !== 'function') {
    throw new TypeError('handler must be a function');
  }

  const logger = options.logger;
  const includeFromMe = options.includeFromMe === true;

  const onUpsert = update => {
    for (const message of update?.messages ?? []) {
      if (!includeFromMe && message?.key?.fromMe) continue;

      const decoded = extractInteractiveResponse(message);
      if (!decoded) continue;

      const response = {
        ...decoded,
        chatJid: message?.key?.remoteJid,
        senderJid: message?.key?.participant || message?.key?.remoteJid,
        messageId: message?.key?.id,
        fromMe: Boolean(message?.key?.fromMe)
      };

      log(logger, 'info', {
        chatJid: response.chatJid,
        messageId: response.messageId,
        type: response.type,
        name: response.name,
        id: response.id
      }, '[SAVAGE-BTNS] Interactive response received');

      try {
        const result = handler(response, message, update);
        if (result && typeof result.then === 'function') {
          result.catch(error => {
            log(logger, 'error', {
              chatJid: response.chatJid,
              messageId: response.messageId,
              error: error?.message || String(error)
            }, '[SAVAGE-BTNS] Interactive response handler failed');
            if (typeof options.onError === 'function') options.onError(error, response, message);
          });
        }
      } catch (error) {
        log(logger, 'error', {
          chatJid: response.chatJid,
          messageId: response.messageId,
          error: error?.message || String(error)
        }, '[SAVAGE-BTNS] Interactive response handler failed');
        if (typeof options.onError === 'function') options.onError(error, response, message);
      }
    }
  };

  sock.ev.on('messages.upsert', onUpsert);

  let stopped = false;
  return function stopWatchingInteractiveResponses() {
    if (stopped) return;
    stopped = true;
    if (typeof sock.ev.off === 'function') {
      sock.ev.off('messages.upsert', onUpsert);
    } else if (typeof sock.ev.removeListener === 'function') {
      sock.ev.removeListener('messages.upsert', onUpsert);
    }
  };
}


module.exports = {
  sendNativeFlow,
  sendCarousel,
  extractInteractiveResponse,
  watchInteractiveResponses
};
