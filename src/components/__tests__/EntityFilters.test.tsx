import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';

import { adminOnlyFieldEntity, filterProductEntity, statusFilterEntity } from '@dndev/test-entities';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, it, expect, vi, beforeEach } from 'vitest';

import { defineEntity, useTranslation } from '@donotdev/core';

import { callerAs } from '../../__tests__/fixtures/callers';
import { useCrudStore } from '../../CrudStore';
import { useCrudFilters } from '../../hooks/useCrudFilters';
import { EntityFilters } from '../EntityFilters';

vi.mock('@donotdev/core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@donotdev/core')>();
  const mockT = Object.assign(
    (key: string, options?: Record<string, unknown>) =>
      key === 'filters.chip' ? `${options?.label}: ${options?.value}` : key,
    { t: (key: string) => key }
  );
  return {
    ...actual,
    useTranslation: vi.fn(() => ({ t: mockT, i18n: { language: 'en' } })),
    handleError: vi.fn(),
  };
});

vi.mock('@donotdev/components', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@donotdev/components')>();
  return {
    ...actual,
    Button: ({ children, ...props }: any) => (
      <button {...props}>{children}</button>
    ),
    Grid: ({ children, cols, ...props }: any) => (
      <div data-cols={JSON.stringify(cols)} {...props}>
        {children}
      </div>
    ),
    Combobox: ({
      children,
      label,
      options,
      value,
      multiple,
      clearLabel,
      selectedLabel,
    }: any) => (
      <div
        data-testid={`combobox-${label}`}
        data-options={JSON.stringify(options)}
        data-value={JSON.stringify(value ?? null)}
        data-multiple={multiple ? 'true' : 'false'}
        data-clear-label={JSON.stringify(clearLabel ?? null)}
        data-selected-label={JSON.stringify(selectedLabel ?? null)}
      >
        {children}
      </div>
    ),
    Tag: ({ children, removeLabel }: any) => (
      <span data-testid="filter-chip" data-remove-label={removeLabel}>
        {children}
      </span>
    ),
  };
});

const FILTER_TYPES: Record<string, string> = {
  text: 'text',
  select: 'select',
  multiselect: 'multiselect',
  reference: 'reference',
  number: 'range',
  year: 'range',
  rating: 'rating',
};

vi.mock('../../fieldTypeRegistry', () => ({
  getFilterType: (type: string) => FILTER_TYPES[type],
  isFilterable: (type: string) => type in FILTER_TYPES,
}));

vi.mock('../../hooks/useReferenceResolver', () => ({
  useReferenceResolver: vi.fn(() => ({
    filter_brands: { b1: 'Brand One', b2: 'Brand Two' },
  })),
}));

vi.mock('../../hooks/useCrudFilters', () => ({
  useCrudFilters: vi.fn(() => ({
    filters: {},
    setFilter: vi.fn(),
    setFilters: vi.fn(),
    clearFilters: vi.fn(),
  })),
}));

vi.mock('../../useCrudCardList', () => ({
  useCrudCardList: vi.fn(() => ({
    data: { items: [] },
    isLoading: false,
  })),
}));

describe('EntityFilters', () => {
  const mockEntity = statusFilterEntity;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('binds entity and shared crud translations without caller wiring', () => {
    render(<EntityFilters entity={mockEntity} caller={callerAs('user')} />);
    expect(useTranslation).toHaveBeenCalledWith([mockEntity.namespace, 'crud']);
  });

  it('renders filters for entity fields: text = a "contains" input, select = a combobox', () => {
    render(<EntityFilters entity={mockEntity} caller={callerAs('user')} />);
    expect(screen.getByPlaceholderText('filter.contains')).toBeTruthy();
    expect(screen.queryByTestId('combobox-Title')).toBeNull();
    expect(screen.getAllByTestId(/^combobox-/).length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: 'filter.clearAll' })).toBeNull();
  });

  it('keeps the place of "Clear all filters" when no filter is active (no layout shift)', () => {
    const { container } = render(
      <EntityFilters entity={mockEntity} caller={callerAs('user')} />
    );
    const clear = screen.getByText('filter.clearAll');
    expect(clear.style.visibility).toBe('hidden');
    expect(container.querySelector('[data-cols]')!.contains(clear)).toBe(false);
  });

  it('renders with data prop', () => {
    const mockData = [
      { id: '1', title: 'Product 1', status: 'active' },
      { id: '2', title: 'Product 2', status: 'inactive' },
    ];

    render(<EntityFilters entity={mockEntity} caller={callerAs('user')} data={mockData} />);

    expect(screen.getByPlaceholderText('filter.contains')).toBeTruthy();
  });

  it('renders with sidebar variant', () => {
    render(<EntityFilters entity={mockEntity} caller={callerAs('user')} variant="sidebar" />);

    expect(screen.getByPlaceholderText('filter.contains')).toBeTruthy();
  });

  it('sizes inline columns by the panel width (selects never under 14rem, at most 2 below laptop)', () => {
    const { container } = render(
      <EntityFilters entity={mockEntity} caller={callerAs('user')} variant="inline" />
    );
    const grid = container.querySelector('[data-cols]');
    expect(grid).toBeTruthy();
    const upTo2 =
      'repeat(auto-fit, minmax(max(min(100%, 14rem), calc((100% - var(--gap-md)) / 2)), 1fr))';
    const all = 'repeat(auto-fit, minmax(min(100%, 14rem), 1fr))';
    expect(JSON.parse(grid!.getAttribute('data-cols')!)).toEqual([
      upTo2,
      upTo2,
      all,
      all,
    ]);
  });

  it('"Clear all filters" is a link-style button before the active-filter chips, not in the grid', () => {
    const setFilters = vi.fn();
    vi.mocked(useCrudFilters).mockReturnValueOnce({
      filters: { status: ['active'] },
      setFilters,
      showFavoritesOnly: false,
      setShowFavoritesOnly: vi.fn(),
    } as any);
    const { container } = render(
      <EntityFilters entity={mockEntity} caller={callerAs('user')} variant="inline" />
    );
    const grid = container.querySelector('[data-cols]')!;
    const clear = screen.getByRole('button', { name: 'filter.clearAll' });
    expect(clear.getAttribute('variant')).toBe('link');
    expect(grid.contains(clear)).toBe(false);
    expect(clear.parentElement).toBe(screen.getByTestId('filter-chip').parentElement);
    expect(clear.parentElement!.firstElementChild).toBe(clear);
    fireEvent.click(clear);
    expect(setFilters).toHaveBeenCalledWith({});
  });

  it('labels the rating filter and keeps ranges in one cell', () => {
    const ratedEntity = defineEntity({
      name: 'Rated',
      collection: 'filter_rated',
      fields: {
        rating: { name: 'rating', label: 'Rating', type: 'rating', visibility: 'guest', validation: {} },
        stock: { name: 'stock', label: 'Stock', type: 'number', visibility: 'guest', validation: {} },
      },
    });
    const { container } = render(
      <EntityFilters entity={ratedEntity} data={[{ id: '1', rating: 4, stock: 3 }]} hideSort />
    );
    const grid = container.querySelector('[data-cols]')!;
    expect(grid.textContent).toContain('Rating');
    const cells = Array.from(grid.children) as HTMLElement[];
    expect(cells).toHaveLength(2);
    for (const cell of cells) expect(cell.style.gridColumn).toBe('span 1');
  });

  it('ends the filters with a sort select by default, hideSort removes it', () => {
    const entity = defineEntity({
      name: 'Sorted',
      collection: 'filter_sorted',
      listCardFields: { title: ['name'] },
      fields: {
        name: { name: 'name', label: 'Name', type: 'text', visibility: 'guest', validation: {} },
        stock: { name: 'stock', label: 'Stock', type: 'number', visibility: 'guest', validation: {} },
      },
    });
    const data = [{ id: '1', name: 'a', stock: 3 }];
    const { container, unmount } = render(<EntityFilters entity={entity} data={data} />);
    const grid = container.querySelector('[data-cols]')!;
    expect(grid.textContent).toContain('filters.sort.label');
    expect(grid.textContent).toContain('filters.sort.newest');
    unmount();
    const hidden = render(<EntityFilters entity={entity} data={data} hideSort />);
    expect(hidden.container.textContent).not.toContain('filters.sort.label');
  });

  it('offers the app\'s extraSorts after the entity\'s, and shows one when chosen', () => {
    const entity = defineEntity({
      name: 'SortedExtra',
      collection: 'filter_sorted_extra',
      listCardFields: { title: ['name'] },
      fields: { name: { name: 'name', label: 'Name', type: 'text', visibility: 'guest', validation: {} } },
    });
    useCrudStore.getState().setSort('filter_sorted_extra', { field: 'offerPrice', direction: 'asc' });
    const { container } = render(
      <EntityFilters
        entity={entity}
        data={[{ id: '1', name: 'a' }]}
        extraSorts={[
          { field: 'offerPrice', direction: 'asc', label: 'Price, low to high' },
          { field: 'offerPrice', direction: 'desc', label: 'Price, high to low' },
        ]}
      />
    );
    expect(container.querySelector('[data-cols]')!.textContent).toContain('Price, low to high');
  });

  it('uses 1 col for sidebar variant', () => {
    const { container } = render(
      <EntityFilters entity={mockEntity} caller={callerAs('user')} variant="sidebar" />
    );
    const grid = container.querySelector('[data-cols]');
    expect(grid).toBeTruthy();
    expect(JSON.parse(grid!.getAttribute('data-cols')!)).toBe(1);
  });
});


describe('EntityFilters options and chips', () => {
  const skinEntity = filterProductEntity;

  const rows = [
    { id: '1', type: 'toner', skinTypes: ['dry', 'oily'], brandId: 'b1', size: '50 ml' },
    { id: '2', type: 'toner_pad', skinTypes: ['all'], brandId: 'b2', size: '100 ml' },
    { id: '3', type: 'toner', skinTypes: ['oily'], brandId: 'b1', size: '50 ml' },
  ];

  type Option = { value: string; label: string; disabled?: boolean; count?: number };

  function optionsOf(label: string): Option[] {
    return JSON.parse(
      screen.getByTestId(`combobox-${label}`).getAttribute('data-options')!
    );
  }

  function setFilters(filters: Record<string, unknown>) {
    vi.mocked(useCrudFilters).mockReturnValue({
      filters,
      setFilters: vi.fn(),
      showFavoritesOnly: false,
      setShowFavoritesOnly: vi.fn(),
    } as any);
  }

  beforeEach(() => setFilters({}));

  function renderFilters() {
    return render(
      <EntityFilters
        entity={skinEntity}
        data={rows}
        fieldsToFilter={['type', 'skinTypes', 'brandId', 'size']}
      />
    );
  }

  function attr(label: string, name: string) {
    return JSON.parse(
      screen.getByTestId(`combobox-${label}`).getAttribute(name)!
    );
  }

  it('multiselect: availability and counts are per array item', () => {
    renderFilters();
    const byValue = Object.fromEntries(
      optionsOf('Skin types').map((o) => [o.value, o])
    );
    expect(byValue.dry).toMatchObject({ disabled: false, count: 2 });
    expect(byValue.oily).toMatchObject({ disabled: false, count: 3 });
    expect(byValue.sensitive).toMatchObject({ disabled: false, count: 1 });
  });

  it('a row with no value counts for every option of a field with a wildcard, for none otherwise', () => {
    render(
      <EntityFilters
        entity={skinEntity}
        data={[rows[0]!, { id: '4', type: null, skinTypes: null, brandId: 'b1', size: '50 ml' }]}
        fieldsToFilter={['type', 'skinTypes']}
      />
    );
    const countIn = (label: string, value: string) =>
      optionsOf(label).find((o) => o.value === value)?.count;
    expect(countIn('Skin types', 'dry')).toBe(2);
    expect(countIn('Skin types', 'sensitive')).toBe(1);
    expect(countIn('Type', 'toner')).toBe(1);
    expect(countIn('Type', 'serum')).toBe(0);
  });

  it('the wildcard value is not offered as a choice', () => {
    renderFilters();
    expect(optionsOf('Skin types').map((o) => o.value)).not.toContain('all');
  });

  it('without wildcard rows, an option absent from every row is disabled', () => {
    render(
      <EntityFilters
        entity={skinEntity}
        data={[rows[0]!, rows[2]!]}
        fieldsToFilter={['skinTypes']}
      />
    );
    const sensitive = optionsOf('Skin types').find(
      (o) => o.value === 'sensitive'
    );
    expect(sensitive).toMatchObject({ disabled: true, count: 0 });
  });

  it('select: counts are exact (toner does not count toner_pad)', () => {
    renderFilters();
    const byValue = Object.fromEntries(
      optionsOf('Type').map((o) => [o.value, o])
    );
    expect(byValue.toner).toMatchObject({ count: 2, disabled: false });
    expect(byValue.toner_pad).toMatchObject({ count: 1, disabled: false });
    expect(byValue.serum).toMatchObject({ count: 0, disabled: true });
    expect(byValue.toner.label).toBe('options.type.toner');
  });

  it('counts use the other filters with exact matching', () => {
    setFilters({ type: 'toner' });
    renderFilters();
    const byValue = Object.fromEntries(
      optionsOf('Skin types').map((o) => [o.value, o])
    );
    expect(byValue.dry).toMatchObject({ count: 1 });
    expect(byValue.sensitive).toMatchObject({ count: 0, disabled: true });
  });

  it('reference: a select of the resolved labels, values are ids', () => {
    renderFilters();
    const options = optionsOf('Brand');
    expect(options).toEqual([
      { value: 'b1', label: 'Brand One', count: 2, disabled: false },
      { value: 'b2', label: 'Brand Two', count: 1, disabled: false },
    ]);
  });

  it('select, multiselect and reference filters are multi-select', () => {
    renderFilters();
    expect(attr('Type', 'data-multiple')).toBe(true);
    expect(attr('Skin types', 'data-multiple')).toBe(true);
    expect(attr('Brand', 'data-multiple')).toBe(true);
    expect(screen.queryByTestId('combobox-Size')).toBeNull();
  });

  it('multi-select value: the array state; a string state reads as one value', () => {
    setFilters({ type: ['serum', 'toner'], brandId: 'b1' });
    renderFilters();
    expect(attr('Type', 'data-value')).toEqual(['serum', 'toner']);
    expect(attr('Brand', 'data-value')).toEqual(['b1']);
  });

  it('several selected values: OR within the field for the other counts', () => {
    setFilters({ type: ['toner', 'toner_pad'] });
    renderFilters();
    const byValue = Object.fromEntries(
      optionsOf('Brand').map((o) => [o.value, o])
    );
    expect(byValue.b1).toMatchObject({ count: 2 });
    expect(byValue.b2).toMatchObject({ count: 1 });
  });

  it('text filters: a "contains" input, applied after typing stops, showing the stored text', () => {
    vi.useFakeTimers();
    try {
      const set = vi.fn();
      vi.mocked(useCrudFilters).mockReturnValue({
        filters: {},
        setFilters: set,
        showFavoritesOnly: false,
        setShowFavoritesOnly: vi.fn(),
      } as any);
      renderFilters();
      const input = screen.getByPlaceholderText('filter.contains') as HTMLInputElement;
      fireEvent.change(input, { target: { value: '50' } });
      expect(input.value).toBe('50');
      expect(set).not.toHaveBeenCalled();
      act(() => {
        vi.advanceTimersByTime(250);
      });
      expect(set).toHaveBeenCalledWith({ size: '50' });
    } finally {
      vi.useRealTimers();
    }
  });

  it('Clear all cancels a range still being typed (it does not come back after the clear)', () => {
    vi.useFakeTimers();
    try {
      const set = vi.fn();
      vi.mocked(useCrudFilters).mockReturnValue({
        filters: { stock: { min: '1', max: '' } },
        setFilters: set,
        showFavoritesOnly: false,
        setShowFavoritesOnly: vi.fn(),
      } as any);
      const stockEntity = defineEntity({
        name: 'Stocked',
        collection: 'filter_stocked',
        fields: {
          stock: { name: 'stock', label: 'Stock', type: 'number', visibility: 'guest', validation: {} },
        },
      });
      render(
        <EntityFilters
          entity={stockEntity}
          data={[{ id: '1', stock: 3 }, { id: '2', stock: 9 }]}
          variant="inline"
        />
      );
      const min = screen.getByPlaceholderText('filter.min') as HTMLInputElement;
      fireEvent.change(min, { target: { value: '5' } });
      fireEvent.click(screen.getByRole('button', { name: 'filter.clearAll' }));
      act(() => {
        vi.advanceTimersByTime(250);
      });
      expect(set.mock.calls).toEqual([[{}]]);
    } finally {
      vi.useRealTimers();
    }
  });

  describe('typed ranges', () => {
    const rangeEntity = defineEntity({
      name: 'Ranged',
      collection: 'filter_ranged',
      fields: {
        stock: { name: 'stock', label: 'Stock', type: 'number', visibility: 'guest', validation: {} },
        built: { name: 'built', label: 'Built', type: 'year', visibility: 'guest', validation: {} },
      },
    });
    const renderRange = (field: string, filters: Record<string, unknown>) => {
      const set = vi.fn();
      const state = (current: Record<string, unknown>) =>
        vi.mocked(useCrudFilters).mockReturnValue({
          filters: current,
          setFilters: set,
          showFavoritesOnly: false,
          setShowFavoritesOnly: vi.fn(),
        } as any);
      state(filters);
      const ui = () => (
        <EntityFilters
          entity={rangeEntity}
          data={[{ id: '1', stock: 3, built: 1999 }, { id: '2', stock: 9, built: 2024 }]}
          fieldsToFilter={[field]}
        />
      );
      const { rerender } = render(ui());
      return {
        set,
        follow: (current: Record<string, unknown>) => {
          state(current);
          rerender(ui());
        },
      };
    };
    const bound = (name: 'min' | 'max') =>
      screen.getByPlaceholderText(`filter.${name}`) as HTMLInputElement;

    beforeEach(() => {
      vi.useFakeTimers();
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it('shows what is typed before it applies, then follows the state', () => {
      const { set, follow } = renderRange('stock', {});
      fireEvent.change(bound('min'), { target: { value: '5' } });
      expect(bound('min').value).toBe('5');
      act(() => {
        vi.advanceTimersByTime(250);
      });
      expect(set).toHaveBeenCalledWith({ stock: { min: '5', max: '' } });
      follow({ stock: { min: '5', max: '' } });
      expect(bound('min').value).toBe('5');
      follow({});
      expect(bound('min').value).toBe('');
    });

    it('a filter set while another is typed is kept', () => {
      const { set, follow } = renderRange('stock', {});
      fireEvent.change(bound('min'), { target: { value: '5' } });
      follow({ type: ['toner'] });
      act(() => {
        vi.advanceTimersByTime(250);
      });
      expect(set).toHaveBeenCalledWith({
        type: ['toner'],
        stock: { min: '5', max: '' },
      });
    });

    it('a last year can be typed once the first one is set', () => {
      const { set } = renderRange('built', { built: { min: '2020', max: '' } });
      fireEvent.change(bound('max'), { target: { value: '2' } });
      expect(bound('max').value).toBe('2');
      fireEvent.change(bound('max'), { target: { value: '2024' } });
      act(() => {
        vi.advanceTimersByTime(250);
      });
      expect(set.mock.calls).toEqual([[{ built: { min: '2020', max: '2024' } }]]);
    });
  });

  it('text filters: show the stored text; emptied, the filter is removed', () => {
    vi.useFakeTimers();
    try {
      const set = vi.fn();
      vi.mocked(useCrudFilters).mockReturnValue({
        filters: { size: '100', type: ['toner'] },
        setFilters: set,
        showFavoritesOnly: false,
        setShowFavoritesOnly: vi.fn(),
      } as any);
      renderFilters();
      const input = screen.getByPlaceholderText('filter.contains') as HTMLInputElement;
      expect(input.value).toBe('100');
      fireEvent.change(input, { target: { value: ' ' } });
      act(() => {
        vi.advanceTimersByTime(250);
      });
      expect(set).toHaveBeenCalledWith({ type: ['toner'] });
    } finally {
      vi.useRealTimers();
    }
  });

  it('chips show the translated option label, never the raw value', () => {
    setFilters({ type: 'toner' });
    renderFilters();
    const chips = screen.getAllByTestId('filter-chip').map((c) => c.textContent);
    expect(chips).toEqual(['Type: options.type.toner']);
  });

  it('chips: one translated label per selected select value', () => {
    setFilters({ type: ['serum', 'toner'] });
    renderFilters();
    const chips = screen.getAllByTestId('filter-chip').map((c) => c.textContent);
    expect(chips).toEqual(['Type: options.type.serum', 'Type: options.type.toner']);
  });

  it('chips show one translated label per multiselect value', () => {
    setFilters({ skinTypes: ['dry', 'oily'] });
    renderFilters();
    const chips = screen.getAllByTestId('filter-chip').map((c) => c.textContent);
    expect(chips).toEqual([
      'Skin types: options.skin.dry',
      'Skin types: options.skin.oily',
    ]);
  });

  it('reference chips show the resolved label', () => {
    setFilters({ brandId: 'b2' });
    renderFilters();
    const chips = screen.getAllByTestId('filter-chip').map((c) => c.textContent);
    expect(chips).toEqual(['Brand: Brand Two']);
  });

  it('chip remove and combobox clear buttons use crud translations', () => {
    setFilters({ type: ['serum'], size: '50 ml' });
    renderFilters();
    const removeLabels = screen
      .getAllByTestId('filter-chip')
      .map((c) => c.getAttribute('data-remove-label'));
    expect(removeLabels).toEqual(['form.remove', 'form.remove']);
    expect(attr('Type', 'data-clear-label')).toBe('filter.clear');
  });

  it('multi-select summary: filters.selected with the selection count', () => {
    const original = vi.mocked(useTranslation).getMockImplementation()!;
    vi.mocked(useTranslation).mockReturnValue({
      t: Object.assign(
        (key: string, opts?: { count?: number }) =>
          opts?.count === undefined ? key : `${key}:${opts.count}`,
        { t: (key: string) => key }
      ),
      i18n: { language: 'en' },
    } as any);
    try {
      setFilters({ type: ['serum', 'toner'] });
      renderFilters();
      expect(attr('Type', 'data-selected-label')).toBe('filters.selected:2');
      expect(attr('Skin types', 'data-selected-label')).toBe(
        'filters.selected:0'
      );
    } finally {
      vi.mocked(useTranslation).mockImplementation(original);
    }
  });

  describe('matching count', () => {
    function withCountT(run: () => void) {
      const original = vi.mocked(useTranslation).getMockImplementation()!;
      vi.mocked(useTranslation).mockReturnValue({
        t: Object.assign(
          (key: string, opts?: { count?: number }) =>
            opts?.count === undefined ? key : `${key}:${opts.count}`,
          { t: (key: string) => key }
        ),
        i18n: { language: 'en' },
      } as any);
      try {
        run();
      } finally {
        vi.mocked(useTranslation).mockImplementation(original);
      }
    }

    it('shows filters.count with every item when no filter is active', () => {
      withCountT(() => {
        renderFilters();
        expect(screen.getByText('filters.count:3')).toBeTruthy();
      });
    });

    it('counts the items matching the active filters, and follows filter changes', () => {
      withCountT(() => {
        setFilters({ type: 'toner' });
        const { rerender } = renderFilters();
        expect(screen.getByText('filters.count:2')).toBeTruthy();
        setFilters({ type: 'toner_pad' });
        rerender(
          <EntityFilters
            entity={skinEntity}
            data={rows}
            fieldsToFilter={['type', 'skinTypes', 'brandId', 'size']}
          />
        );
        expect(screen.getByText('filters.count:1')).toBeTruthy();
      });
    });

    it('is rendered after the grid', () => {
      withCountT(() => {
        const { container } = renderFilters();
        const grid = container.querySelector('[data-cols]')!;
        const count = screen.getByText('filters.count:3');
        expect(
          grid.compareDocumentPosition(count) & Node.DOCUMENT_POSITION_FOLLOWING
        ).toBeTruthy();
      });
    });

    it('inline, sits in a zero-height row outside the filters stack (it adds no space)', () => {
      withCountT(() => {
        const { container } = renderFilters();
        const row = screen.getByText('filters.count:3').parentElement!;
        expect(row.style.blockSize).toMatch(/^0(px)?$/);
        expect(row.contains(container.querySelector('[data-cols]'))).toBe(false);
        expect(row.parentElement).toBe(container);
      });
    });

    it('sidebar, stays in the flow inside the panel', () => {
      withCountT(() => {
        render(
          <EntityFilters
            entity={skinEntity}
            data={rows}
            fieldsToFilter={['type']}
            variant="sidebar"
          />
        );
        const count = screen.getByText('filters.count:3');
        expect(count.parentElement!.style.blockSize).toBe('');
      });
    });

    it('is hidden with hideCount', () => {
      withCountT(() => {
        render(
          <EntityFilters
            entity={skinEntity}
            data={rows}
            fieldsToFilter={['type']}
            hideCount
          />
        );
        expect(screen.queryByText(/^filters\.count/)).toBeNull();
      });
    });
  });

  it('passes urlSync and the entity to useCrudFilters', () => {
    render(
      <EntityFilters
        entity={skinEntity}
        data={rows}
        filterKey="filter_products#picker"
        urlSync
      />
    );
    expect(useCrudFilters).toHaveBeenCalledWith({
      collection: 'filter_products#picker',
      urlSync: true,
      entity: skinEntity,
    });
  });

  it('renders nothing (no hooks-order crash) when no field is filterable', () => {
    const { container, rerender } = render(
      <EntityFilters entity={skinEntity} data={rows} fieldsToFilter={['type']} />
    );
    expect(container.childElementCount).toBeGreaterThan(0);
    const adminOnly = adminOnlyFieldEntity;
    rerender(
      <EntityFilters entity={adminOnly} data={rows} fieldsToFilter={['secret']} />
    );
    expect(container.childElementCount).toBe(0);
  });
});

describe('EntityFilters chip format is localised (crud:filters.chip)', () => {
  const dir = resolve(__dirname, '../../../../../core/i18n/locales/lazy');
  const files = readdirSync(dir).filter((f) => /^crud_[a-z]+\.json$/.test(f));

  it('every crud locale has filters.chip with both placeholders', () => {
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      const chip = JSON.parse(readFileSync(resolve(dir, file), 'utf8')).filters?.chip;
      expect(chip, file).toMatch(/\{\{label\}\}.*\{\{value\}\}/);
    }
  });

  it('French puts a no-break space before the colon', () => {
    const fr = JSON.parse(readFileSync(resolve(dir, 'crud_fr.json'), 'utf8'));
    expect(fr.filters.chip).toBe('{{label}}\u00a0: {{value}}');
  });
});

describe('EntityFilters collapseOnPhone', () => {
  beforeEach(() => {
    vi.mocked(useCrudFilters).mockReturnValue({
      filters: { type: ['toner'] },
      setFilters: vi.fn(),
      showFavoritesOnly: false,
      setShowFavoritesOnly: vi.fn(),
    } as any);
  });

  it('renders a phone-only Filters button (active count) and hides the inline fields on phone', () => {
    const { container } = render(
      <EntityFilters
        entity={filterProductEntity}
        data={[]}
        fieldsToFilter={['type', 'brandId']}
        collapseOnPhone
      />
    );
    const phone = container.querySelector('.dndev-phone-only')!;
    const inline = container.querySelector('.dndev-hide-phone')!;
    expect(phone.querySelector('button')!.textContent).toContain('filters.button');
    expect(phone.querySelector('button')!.getAttribute('aria-label')).toBe('filters.buttonActive');
    expect(inline.querySelector('[data-cols]')).toBeTruthy();
    expect(phone.querySelector('[data-cols]')).toBeNull();
    const buttons = Array.from(phone.querySelectorAll('button')).map((b) => b.textContent);
    expect(buttons.some((text) => text?.includes('filters.button'))).toBe(true);
    expect(buttons.some((text) => text?.includes('filters.sort.button'))).toBe(true);
    expect(phone.querySelector('[aria-label="filters.sort.label"]')).not.toBeNull();
  });

  it('off by default, and nothing folds with a single filter field', () => {
    const { container, unmount } = render(
      <EntityFilters entity={filterProductEntity} data={[]} fieldsToFilter={['type', 'brandId']} />
    );
    expect(container.querySelector('.dndev-phone-only')).toBeNull();
    unmount();
    const single = render(
      <EntityFilters entity={filterProductEntity} data={[]} fieldsToFilter={['type']} collapseOnPhone />
    );
    expect(single.container.querySelector('.dndev-phone-only')).toBeNull();
  });
});
