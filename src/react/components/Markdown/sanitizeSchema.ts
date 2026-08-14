import { defaultSchema } from 'hast-util-sanitize';
import type { Schema } from 'hast-util-sanitize';

export const sanitizeSchema: Schema = {
  tagNames: [
    ...defaultSchema.tagNames!,
    'abbr',
    'figure',
    'figcaption',
    'mark',
    'time',
    'wbr',
  ],
  attributes: {
    ...defaultSchema.attributes,
    '*': [
      ...defaultSchema.attributes!['*'],
      'className',
      // M-32: 'style' removed — hast-util-sanitize does not parse CSS, so an
      // allowlisted style attribute let LLM-supplied raw HTML inject arbitrary
      // inline styles (overlay phishing / UI spoofing via the rehype-raw
      // channel). Our own components set styles via className, not inline.
      'dataItemId',
      'dataSessionId',
      'dataTimestamp',
      'dataAuthor',
      'dataYear',
      'dataPageLabel',
      'dataAnnotationKey',
    ],
    a: [
      ...defaultSchema.attributes!.a,
      'target',
      'rel',
    ],
    img: [
      ...defaultSchema.attributes!.img,
      'alt',
      'width',
      'height',
    ],
    td: [
      ...defaultSchema.attributes!['*'],
      'align',
      'colSpan',
      'rowSpan',
    ],
    th: [
      ...defaultSchema.attributes!['*'],
      'align',
      'colSpan',
      'rowSpan',
    ],
  },
  ancestors: {
    ...defaultSchema.ancestors,
  },
  protocols: {
    ...defaultSchema.protocols,
    src: ['http', 'https', 'data'],
    href: ['http', 'https', 'irc', 'ircs', 'mailto', 'xmpp'],
  },
  required: {
    ...defaultSchema.required,
  },
  clobber: defaultSchema.clobber,
  clobberPrefix: defaultSchema.clobberPrefix,
  strip: [
    'script',
    'iframe',
    'object',
    'embed',
    'form',
    'input',
    'textarea',
    'select',
    'button',
    'link',
    'meta',
    'base',
    'applet',
    'frame',
    'frameset',
    'noframes',
    'noscript',
  ],
};
