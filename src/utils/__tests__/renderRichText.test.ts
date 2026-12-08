// packages/features/crud/src/utils/__tests__/renderRichText.test.ts

/**
 * @fileoverview Tests for renderRichText
 * @description CRUD rich text renders as sanitized React elements: the Tiptap
 * allowlist keeps editor markup, everything else is removed.
 *
 * @version 0.2.1
 * @since 0.0.1
 * @author AMBROISE PARK Consulting
 */

import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect } from 'vitest';

import { renderRichText } from '../renderRichText';

/** Server HTML of the rendered rich text. */
const render = (html: string) => renderToStaticMarkup(renderRichText(html));

describe('renderRichText', () => {
  // ─── Basic behavior ──────────────────────────────────────────────────────

  it('preserves plain text content', () => {
    expect(render('Hello, world!')).toBe('Hello, world!');
  });

  it('renders nothing for empty input', () => {
    expect(render('')).toBe('');
  });

  it('preserves safe HTML tags', () => {
    const input = '<p>Hello <strong>world</strong></p>';
    expect(render(input)).toBe(input);
  });

  it('preserves links with safe href, target and rel', () => {
    const input =
      '<a href="https://example.com" target="_blank" rel="noopener">Link</a>';
    expect(render(input)).toBe(input);
  });

  it('keeps class and table spans, drops attributes outside the allowlist', () => {
    expect(
      render(
        '<table><tbody><tr><td colspan="2" class="c" title="t" id="x">c</td></tr></tbody></table>'
      )
    ).toBe(
      '<table><tbody><tr><td colSpan="2" class="c">c</td></tr></tbody></table>'
    );
  });

  it('keeps table captions, column groups and footers (the browser parses them back the same)', () => {
    const input =
      '<table><caption>c</caption><colgroup><col></colgroup><tbody><tr><td>d</td></tr></tbody><tfoot><tr><td>f</td></tr></tfoot></table>';
    expect(render(input)).toBe(
      '<table><caption>c</caption><colgroup><col/></colgroup><tbody><tr><td>d</td></tr></tbody><tfoot><tr><td>f</td></tr></tfoot></table>'
    );
  });

  it('keeps tel: links and mixed-case schemes', () => {
    expect(
      render('<a href="tel:+33123456789">t</a><a href="Https://example.com">h</a>')
    ).toBe('<a href="tel:+33123456789">t</a><a href="https://example.com">h</a>');
  });

  it('renders images lazily', () => {
    expect(render('<img src="https://ok.example/a.png" alt="a">')).toBe(
      '<img src="https://ok.example/a.png" alt="a" loading="lazy" decoding="async"/>'
    );
  });

  // ─── Script tag stripping ────────────────────────────────────────────────

  it('strips script tags', () => {
    expect(render('<p>Hello</p><script>alert("xss")</script>')).toBe(
      '<p>Hello</p>'
    );
  });

  it('strips script tags with attributes', () => {
    expect(
      render('<script type="text/javascript" src="evil.js"></script>text')
    ).toBe('text');
  });

  // ─── Event handler stripping ─────────────────────────────────────────────

  it('strips onclick handlers', () => {
    expect(render('<div onclick="alert(1)">Click</div>')).toBe(
      '<div>Click</div>'
    );
  });

  it('strips onerror handlers', () => {
    expect(render('<img src="x" onerror="alert(1)">')).not.toContain(
      'onerror'
    );
  });

  it('strips onload handlers', () => {
    expect(render('<body onload="alert(1)">content</body>')).toBe('content');
  });

  it('strips onmouseover handlers', () => {
    expect(render('<div onmouseover="alert(1)">hover</div>')).toBe(
      '<div>hover</div>'
    );
  });

  // ─── Style tag stripping ─────────────────────────────────────────────────
  // CRUD rich text fields never produce <style> tags: removed with their content.

  it('strips style tags', () => {
    expect(
      render('<style>body { background: url("evil") }</style><p>Safe</p>')
    ).toBe('<p>Safe</p>');
  });

  it('strips style tags with expressions', () => {
    expect(
      render('<style>div { width: expression(alert(1)) }</style><p>content</p>')
    ).toBe('<p>content</p>');
  });

  it('strips style attributes', () => {
    expect(
      render('<p style="background:url(javascript:alert(1))">x</p>')
    ).toBe('<p>x</p>');
  });

  // ─── XSS vectors ────────────────────────────────────────────────────────

  it('strips svg onload XSS', () => {
    const result = render('<svg onload="alert(1)"><circle r="10"/></svg>');
    expect(result).not.toContain('onload');
    expect(result).not.toContain('svg');
  });

  it('strips javascript: URLs in href', () => {
    expect(render('<a href="javascript:alert(1)">click</a>')).toBe(
      '<a>click</a>'
    );
  });

  it('strips javascript: URLs in img src', () => {
    expect(render('<img src="javascript:alert(1)">')).not.toContain(
      'javascript:'
    );
  });

  it('strips data: URIs in href and src', () => {
    const result = render(
      '<a href="data:text/html,<script>alert(1)</script>">click</a><img src="data:image/svg+xml;base64,PHN2Zz4=">'
    );
    expect(result).not.toContain('data:');
  });

  // ─── Nested malicious content ────────────────────────────────────────────

  it('strips nested script in div', () => {
    expect(render('<div><div><script>alert(1)</script></div></div>')).toBe(
      '<div><div></div></div>'
    );
  });

  it('strips deeply nested event handlers', () => {
    expect(
      render(
        '<div><p><span><a href="#" onclick="alert(1)">deep</a></span></p></div>'
      )
    ).toBe('<div><p><span><a href="#">deep</a></span></p></div>');
  });

  // ─── Encoded entities ────────────────────────────────────────────────────

  it('preserves safe HTML entities', () => {
    const input = '<p>5 &gt; 3 &amp; 2 &lt; 4</p>';
    expect(render(input)).toBe(input);
  });

  it('handles mixed content with entities', () => {
    expect(render('<p>&amp;</p><script>alert(1)</script>')).toBe(
      '<p>&amp;</p>'
    );
  });

  // ─── Dangerous tags ──────────────────────────────────────────────────────

  it('strips iframe tags with their content', () => {
    expect(render('<iframe src="https://evil.com"></iframe>safe')).toBe(
      'safe'
    );
  });

  it('strips object/embed tags', () => {
    expect(
      render('<object data="evil.swf"></object><embed src="evil.swf">text')
    ).toBe('text');
  });

  it('strips form tags and inputs', () => {
    expect(
      render('<form action="https://evil.com"><input type="text"></form>safe')
    ).toBe('safe');
  });
});
