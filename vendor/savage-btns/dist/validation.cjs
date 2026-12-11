const BUTTON_TYPES = new Set(['quick_reply', 'cta_url', 'cta_call', 'cta_copy', 'single_select', 'send_location']);

function assertNonEmptyString(value, label) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new TypeError(label + ' must be a non-empty string');
  }
  return value;
}

function validateUrl(value, label) {
  assertNonEmptyString(value, label);
  let parsed;
  try { parsed = new URL(value); }
  catch { throw new TypeError(label + ' must be a valid absolute URL'); }
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new TypeError(label + ' must use http or https');
  }
}

function validateButton(button, index) {
  const label = 'buttons[' + index + ']';
  if (!button || typeof button !== 'object' || Array.isArray(button)) {
    throw new TypeError(label + ' must be an object');
  }
  if (!BUTTON_TYPES.has(button.type)) {
    throw new TypeError(label + '.type is not a supported Savage Btns action');
  }
  if (button.type !== 'single_select' && button.type !== 'send_location') {
    assertNonEmptyString(button.text, label + '.text');
  }

  switch (button.type) {
    case 'quick_reply':
      assertNonEmptyString(button.id, label + '.id');
      break;
    case 'cta_url':
      validateUrl(button.url, label + '.url');
      if (button.merchantUrl !== undefined) validateUrl(button.merchantUrl, label + '.merchantUrl');
      break;
    case 'cta_call':
      assertNonEmptyString(button.phoneNumber, label + '.phoneNumber');
      break;
    case 'cta_copy':
      assertNonEmptyString(button.code, label + '.code');
      break;
    case 'single_select': {
      assertNonEmptyString(button.title, label + '.title');
      if (!Array.isArray(button.sections) || button.sections.length === 0) {
        throw new TypeError(label + '.sections must be a non-empty array');
      }
      for (const [sectionIndex, section] of button.sections.entries()) {
        const sectionLabel = label + '.sections[' + sectionIndex + ']';
        if (!section || typeof section !== 'object' || Array.isArray(section) || !Array.isArray(section.rows) || section.rows.length === 0) {
          throw new TypeError(sectionLabel + '.rows must be a non-empty array');
        }
        if (section.title !== undefined) assertNonEmptyString(section.title, sectionLabel + '.title');
        for (const [rowIndex, row] of section.rows.entries()) {
          const rowLabel = sectionLabel + '.rows[' + rowIndex + ']';
          if (!row || typeof row !== 'object' || Array.isArray(row)) {
            throw new TypeError(rowLabel + ' must be an object');
          }
          assertNonEmptyString(row.id, rowLabel + '.id');
          assertNonEmptyString(row.title, rowLabel + '.title');
          if (row.description !== undefined) assertNonEmptyString(row.description, rowLabel + '.description');
          if (row.header !== undefined) assertNonEmptyString(row.header, rowLabel + '.header');
        }
      }
      break;
    }
    case 'send_location':
      if (button.text !== undefined) assertNonEmptyString(button.text, label + '.text');
      break;
  }
}

function validateNativeButtons(buttons, label = 'buttons') {
  if (!Array.isArray(buttons) || buttons.length === 0) {
    throw new TypeError(label + ' must be a non-empty array');
  }
  buttons.forEach((button, index) => validateButton(button, index));

  const quickReplies = buttons.filter(button => button.type === 'quick_reply').length;
  const hasQuickReplies = quickReplies > 0;
  if (hasQuickReplies && quickReplies !== buttons.length) {
    throw new TypeError(label + ' cannot mix quick_reply buttons with CTA/selection actions');
  }
  if (hasQuickReplies && buttons.length > 10) {
    throw new RangeError(label + ' supports at most 10 quick_reply buttons');
  }
  if (!hasQuickReplies && buttons.length > 3) {
    throw new RangeError(label + ' supports at most 3 CTA/selection actions');
  }
  return buttons;
}

function validateInteractiveHeader(header, options = {}) {
  const carousel = options.carousel === true;
  if (header === undefined) {
    if (carousel) throw new TypeError('each carousel card header must contain an image or video');
    return;
  }
  if (!header || typeof header !== 'object' || Array.isArray(header)) {
    throw new TypeError('header must be an object');
  }
  if (header.title !== undefined) assertNonEmptyString(header.title, 'header.title');
  if (header.subtitle !== undefined) assertNonEmptyString(header.subtitle, 'header.subtitle');

  const mediaKeys = ['image', 'video', 'document', 'location'].filter(key => header[key] !== undefined);
  if (mediaKeys.length > 1) throw new TypeError('header can contain only one media type');
  for (const key of mediaKeys) {
    if (header[key] === null || header[key] === '') {
      throw new TypeError('header.' + key + ' must contain a media value');
    }
  }
  if (carousel && !['image', 'video'].some(key => header[key] !== undefined)) {
    throw new TypeError('each carousel card header must contain an image or video');
  }
  if (carousel && mediaKeys.some(key => !['image', 'video'].includes(key))) {
    throw new TypeError('carousel card headers support image or video media only');
  }
  if (header.document !== undefined) {
    assertNonEmptyString(header.mimetype, 'header.mimetype is required for document headers');
  }
  if (header.location !== undefined) {
    const location = header.location;
    if (!location || typeof location !== 'object' || !Number.isFinite(location.degreesLatitude) || !Number.isFinite(location.degreesLongitude)) {
      throw new TypeError('header.location must include finite degreesLatitude and degreesLongitude');
    }
  }
}

function validateCarouselCards(cards) {
  if (!Array.isArray(cards) || cards.length < 2 || cards.length > 10) {
    throw new RangeError('carousel.cards must contain between 2 and 10 cards');
  }
  cards.forEach((card, index) => {
    const label = 'carousel.cards[' + index + ']';
    if (!card || typeof card !== 'object' || Array.isArray(card)) {
      throw new TypeError(label + ' must be an object');
    }
    validateInteractiveHeader(card.header, { carousel: true });
    validateNativeButtons(card.buttons, label + '.buttons');
    if (card.body !== undefined) assertNonEmptyString(card.body, label + '.body');
    if (card.footer !== undefined) assertNonEmptyString(card.footer, label + '.footer');
  });
  return cards;
}


module.exports = {
  assertNonEmptyString,
  validateNativeButtons,
  validateInteractiveHeader,
  validateCarouselCards
};
