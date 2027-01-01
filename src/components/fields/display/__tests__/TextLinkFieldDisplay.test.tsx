import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import type { EntityField } from '@donotdev/core';

import LinkFieldDisplay from '../LinkFieldDisplay';
import TextFieldDisplay from '../TextFieldDisplay';

afterEach(cleanup);

const t = (key: string) => key;
const field = <T extends 'text' | 'email' | 'week' | 'time' | 'url'>(type: T) =>
  ({ name: 'field', type, visibility: 'guest' }) as EntityField<T>;

describe('TextFieldDisplay', () => {
  it('shows an email as a link with its address', () => {
    render(<TextFieldDisplay config={field('email')} value="a@b.co" t={t} />);
    const link = screen.getByRole('link', { name: 'a@b.co' });
    expect(link.getAttribute('href')).toBe('mailto:a@b.co');
  });

  it('shows a stored week (YYYY-Www) without throwing', () => {
    render(<TextFieldDisplay config={field('week')} value="2025-W03" t={t} />);
    expect(screen.getByText('2025-W03')).toBeTruthy();
  });
});

describe('LinkFieldDisplay', () => {
  it('links a web address and never a script', () => {
    render(
      <LinkFieldDisplay config={field('url')} value="https://a.test/" t={t} />
    );
    expect(screen.getByRole('link').getAttribute('href')).toBe(
      'https://a.test/'
    );
    cleanup();
    render(
      <LinkFieldDisplay
        config={field('url')}
        value="javascript:alert(1)"
        t={t}
      />
    );
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.getByText('javascript:alert(1)')).toBeTruthy();
  });
});
