// packages/features/crud/src/utils/renderRichText.ts

/**
 * @fileoverview Rich-text rendering for CRUD fields
 * @description Tiptap-tag allowlist over the shared `renderSafeHtml` from
 * `@donotdev/components`: the stored HTML is parsed, sanitized on the tree and
 * rendered as React elements, with the same result on the server and in the browser.
 *
 * @version 0.2.1
 * @since 0.0.1
 * @author AMBROISE PARK Consulting
 */

import type { ReactNode } from 'react';

import { renderSafeHtml } from '@donotdev/components';

/**
 * Allowlisted tags for CRUD rich text fields.
 * Rich text editors (Tiptap/ProseMirror) produce these tags; the other table parts are
 * kept so imported tables keep a structure the browser parses back the same.
 * Everything else is unwrapped (content kept) or, for the sanitizer's strip list
 * (script, style, iframe, object, button, select...), removed with its content.
 */
const ALLOWED_TAGS = [
  // Block
  'p',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'blockquote',
  'pre',
  'hr',
  // List
  'ul',
  'ol',
  'li',
  // Inline
  'a',
  'strong',
  'b',
  'em',
  'i',
  'u',
  's',
  'code',
  'br',
  'span',
  'sub',
  'sup',
  'mark',
  // Table (caption, colgroup, col, tfoot: unwrapped, their content would sit directly
  // in the table, which the browser re-parses into another tree)
  'table',
  'caption',
  'colgroup',
  'col',
  'thead',
  'tbody',
  'tfoot',
  'tr',
  'th',
  'td',
  // Media (src limited to http(s) URLs; lazy loading)
  'img',
  // Structure
  'div',
  'figure',
  'figcaption',
  'details',
  'summary',
];

/**
 * Allowlisted attributes (HTML names), on every allowed tag: only these survive.
 * No `id` / `name` (DOM clobbering), no `style`.
 */
const ALLOWED_ATTRIBUTES = [
  'href',
  'target',
  'rel', // links
  'src',
  'alt',
  'width',
  'height', // images
  'class', // marks / styling
  'colspan',
  'rowspan', // tables
];

/**
 * Render CRUD rich text (Tiptap HTML) as sanitized React elements, restricted to the
 * rich-text allowlist.
 *
 * @param html - Stored rich-text HTML (untrusted)
 * @returns React elements
 */
export function renderRichText(html: string): ReactNode {
  return renderSafeHtml(html, {
    allowedTags: ALLOWED_TAGS,
    allowedAttributes: ALLOWED_ATTRIBUTES,
  });
}
