'use client';

/**
 * @fileoverview Tiptap Editor Wrapper
 * @description WYSIWYG editor using Tiptap (optional peer dependency)
 *
 * Gracefully degrades if Tiptap is not installed.
 * To enable: npm install @tiptap/react @tiptap/pm @tiptap/starter-kit @tiptap/extension-placeholder
 *
 * Required: @tiptap/react, @tiptap/pm, @tiptap/starter-kit
 * Optional: @tiptap/extension-placeholder (for placeholder text)
 *
 * @version 0.1.0
 * @since 0.0.1
 * @author AMBROISE PARK Consulting
 */

import { useEffect, useId, useState } from 'react';
import type { ComponentType } from 'react';

import { FieldMessage, Stack } from '@donotdev/components';
import { useTranslation } from '@donotdev/core';

import TextAreaComponent from '../TextAreaComponent';
import type { RichTextComponentProps } from '../types';
import { valueEvent } from './valueEvent';

// why: @tiptap/* are optional peers and this package ships TS source; a type import would fail consumer typechecks when Tiptap is absent
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- why: see the why: comment above
type Editor = any;

/** Tiptap modules resolved after dynamic import */
interface TiptapModules {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- why: @tiptap/* are optional peers loaded dynamically; a type import would fail consumer typechecks
  useEditor: any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- why: @tiptap/* are optional peers loaded dynamically; a type import would fail consumer typechecks
  EditorContent: ComponentType<any>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- why: @tiptap/* are optional peers loaded dynamically; a type import would fail consumer typechecks
  StarterKit: any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- why: @tiptap/* are optional peers loaded dynamically; a type import would fail consumer typechecks
  Placeholder: any;
}

/** Content as stored HTML; `''` when nothing is written (Tiptap says `<p></p>`). */
function htmlOf(editor: Editor): string {
  return editor.isEmpty ? '' : editor.getHTML();
}

/**
 * Inner editor component — rendered only AFTER Tiptap is loaded.
 * This ensures useEditor (a React hook) is called at the top level of a
 * component, satisfying the Rules of Hooks.
 */
const TiptapEditorInner: ComponentType<
  RichTextComponentProps & { modules: TiptapModules }
> = ({
  label,
  value = '',
  onChange,
  error,
  helperText,
  required,
  disabled,
  placeholder,
  className,
  modules,
}) => {
  const {
    useEditor,
    EditorContent,
    StarterKit,
    Placeholder: PlaceholderExt,
  } = modules;

  const id = useId();
  const { t } = useTranslation('crud');

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: {
          levels: [1, 2, 3],
        },
      }),
      PlaceholderExt.configure({
        placeholder: placeholder || t('richtext.placeholder'),
      }),
    ],
    content: value,
    editable: !disabled,
    editorProps: { attributes: { 'aria-label': label } },
    onUpdate: ({ editor }: { editor: Editor }) => {
      onChange(valueEvent<HTMLTextAreaElement>(htmlOf(editor)));
    },
  });

  useEffect(() => {
    if (editor && value !== htmlOf(editor) && value !== editor.getHTML()) {
      editor.commands.setContent(value || '');
    }
  }, [value, editor]);

  if (!editor) return null;

  return (
    <Stack gap="tight">
      <label
        style={{
          fontSize: 'var(--font-size-sm)',
          fontWeight: 500,
          color: error ? 'var(--destructive)' : 'var(--foreground)',
        }}
      >
        {label}
        {required && <span style={{ color: 'var(--destructive)' }}> *</span>}
      </label>
      <div
        className={className}
        data-variant={error ? 'destructive' : undefined}
        style={{
          border: 'var(--border-hairline) solid',
          borderColor: error ? 'var(--destructive)' : 'var(--line-2)',
          borderRadius: 'var(--radius-interactive)',
          padding: 'var(--gap-md)',
          minHeight: '200px',
          backgroundColor: disabled ? 'var(--muted)' : 'transparent',
          opacity: disabled ? 'var(--opacity-muted)' : undefined,
        }}
      >
        <EditorContent editor={editor} />
      </div>
      <FieldMessage
        id={`${id}-message`}
        error={error}
        helperText={helperText}
      />
      <style>{`
        .ProseMirror {
          outline: none;
          min-height: 150px;
        }
        .ProseMirror p {
          margin: 0.5em 0;
        }
        .ProseMirror p.is-editor-empty:first-child::before {
          content: attr(data-placeholder);
          float: inline-start;
          color: var(--muted-foreground);
          pointer-events: none;
          height: 0;
        }
        .ProseMirror h1 {
          font-size: var(--font-size-2xl);
          font-weight: 600;
          margin: 0.5em 0;
        }
        .ProseMirror h2 {
          font-size: var(--font-size-xl);
          font-weight: 600;
          margin: 0.5em 0;
        }
        .ProseMirror h3 {
          font-size: var(--font-size-lg);
          font-weight: 600;
          margin: 0.5em 0;
        }
        .ProseMirror ul, .ProseMirror ol {
          padding-inline-start: 1.5em;
        }
        .ProseMirror strong {
          font-weight: 600;
        }
        .ProseMirror em {
          font-style: italic;
        }
        .ProseMirror code {
          background: var(--muted);
          padding: 0.2em 0.4em;
          border-radius: var(--radius-interactive);
          font-family: monospace;
        }
        .ProseMirror blockquote {
          border-inline-start: 3px solid var(--border);
          padding-inline-start: 1em;
          margin: 0.5em 0;
          color: var(--muted-foreground);
        }
      `}</style>
    </Stack>
  );
};

async function loadTiptap(): Promise<TiptapModules> {
  const [{ useEditor, EditorContent }, StarterKitModule, PlaceholderModule] =
    await Promise.all([
      import('@tiptap/react'),
      import('@tiptap/starter-kit'),
      import('@tiptap/extension-placeholder'),
    ]);
  return {
    useEditor,
    EditorContent,
    StarterKit: StarterKitModule.default,
    Placeholder: PlaceholderModule.default,
  };
}

/**
 * TiptapEditor - WYSIWYG editor component
 * Uses dynamic imports to gracefully handle missing Tiptap packages.
 * Delegates to TiptapEditorInner once modules are loaded so that
 * useEditor (a React hook) is called at the top level of a component.
 *
 * @version 0.1.0
 * @since 0.0.1
 * @author AMBROISE PARK Consulting
 */
const TiptapEditor: ComponentType<RichTextComponentProps> = (props) => {
  const [modules, setModules] = useState<TiptapModules | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadTiptap().then(
      (loaded) => {
        if (!cancelled) setModules(loaded);
      },
      (error) => {
        console.warn(
          '[RichText] Tiptap did not load, plain text shown. To enable the editor: npm install @tiptap/react @tiptap/pm @tiptap/starter-kit @tiptap/extension-placeholder',
          error
        );
      }
    );
    return () => {
      cancelled = true;
    };
  }, []);

  if (!modules) return <TextAreaComponent {...props} />;

  return <TiptapEditorInner {...props} modules={modules} />;
};

export default TiptapEditor;
