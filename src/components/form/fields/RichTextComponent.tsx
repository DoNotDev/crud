'use client';

/**
 * @fileoverview Rich Text Field Component
 * @description WYSIWYG editor component for rich text/HTML content using Tiptap
 * CSR-safe: Lazy loads editor only on client side
 *
 * @version 0.1.0
 * @since 0.0.1
 * @author AMBROISE PARK Consulting
 */

import { lazy, Suspense, useState, useEffect } from 'react';
import type { ComponentType } from 'react';

import TextAreaComponent from './TextAreaComponent';
import type { RichTextComponentProps } from './types';

const TiptapEditor = lazy(() =>
  import('./internal/TiptapEditor').catch((error) => {
    console.warn('[RichText] Editor did not load, plain text shown:', error);
    return { default: TextAreaComponent };
  })
);

/**
 * RichTextComponent - WYSIWYG editor with Tiptap
 * Falls back to textarea if Tiptap is not available
 *
 * @version 0.1.0
 * @since 0.0.1
 * @author AMBROISE PARK Consulting
 */
const RichTextComponent: ComponentType<RichTextComponentProps> = (props) => {
  const [isClient, setIsClient] = useState(false);

  useEffect(() => {
    setIsClient(true);
  }, []);

  const textArea = <TextAreaComponent {...props} />;
  if (!isClient) return textArea;

  return (
    <Suspense fallback={textArea}>
      <TiptapEditor {...props} />
    </Suspense>
  );
};

export default RichTextComponent;
