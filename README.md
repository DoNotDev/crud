# DoNotDev CRUD

Complete CRUD operations and form components for DoNotDev framework.

## Quick Start

```typescript
import {
  useCrud,
  useCrudDoc,
  useCrudList,
  EntityFormRenderer,
} from '@donotdev/crud';

// Data operations (requires configureProviders({ crud: adapter }) at app startup)
function UserList() {
  const { items, loading } = useCrudList(UserEntity);
  return <div>{/* Render users */}</div>;
}

// One document, reactive to every edit/delete
function UserDetail({ id }: { id: string }) {
  const { data: user, loading, notFound } = useCrudDoc(UserEntity, id);
  return <div>{/* Render user */}</div>;
}

// Form rendering
function UserForm() {
  const { add } = useCrud('users', { schema: UserSchema });

  return (
    <EntityFormRenderer
      entity={UserEntity}
      onSubmit={async (data) => {
        await add(data);
      }}
    />
  );
}
```

## Architecture

### 4-Layer Architecture

```
useCrud (React entry point)
    ↓
CrudService (Complete orchestrator)
    ↓
Backend Adapter (FunctionsAdapter | FirestoreAdapter)
    ↓
Backend SDK (Firebase Functions | Firestore SDK)
```

### Package Structure

- **Form Components** (`@donotdev/components/form/fields`) - Pure UI components without react-hook-form
- **Controlled Components** (`@donotdev/core/crud`) - React Hook Form wrappers
- **Form Renderers** (`@donotdev/crud`) - High-level form components (EntityFormRenderer, FormFieldRenderer)
- **Data Layer** (`@donotdev/crud`) - read hooks (`useCrudDoc`, `useCrudList`, `useCrudCardList`), `useCrud` (actions), CrudService, CrudStore

## Usage

### Hooks: show with a read hook, act with `useCrud`

| To | Hook |
|----|------|
| Show one record | `useCrudDoc(entity, id)` |
| Show a list | `useCrudList(entity, options)` |
| Show a public list (cards) | `useCrudCardList(entity, options)` |
| Do something (add, update, delete, export) | `useCrud(entity)` |

```tsx
// Show: loads by itself, cached, up to date after every edit, server-rendered on Next
const { data: user, loading, notFound } = useCrudDoc(userEntity, id);
const { items } = useCrudList(userEntity);

// Act: loads nothing, call it from a handler
const { add, update, delete: remove, query } = useCrud(userEntity);
await add({ name: 'John', email: 'john@example.com' });
await update('user123', { name: 'Jane' });
await remove('user123');
const rows = await query({ limit: 10 }); // a one-off read on click, e.g. an export
```

Never `get` / `query` in a `useEffect` to show data: see [CRUD.md](./guidelines/CRUD.md#reading-data-to-render-csr--ssr).

### EntityFormRenderer

```typescript
const UserEntity = {
  name: {
    name: 'name',
    type: 'text',
    label: 'Name',
    required: true
  },
  email: {
    name: 'email',
    type: 'email',
    label: 'Email',
    required: true
  }
};

<EntityFormRenderer
  entity={UserEntity}
  onSubmit={async (data) => {
    await add(data);
  }}
/>
```

## Dependencies

- `@donotdev/core` - Core utilities and types
- `@donotdev/components` - UI components
- `@donotdev/firebase` - Firebase provider
- `react-hook-form` - Form state management

## Backend Adapters

### FirestoreAdapter (`@donotdev/firebase`)

Direct Firestore SDK operations with real-time subscriptions.

```typescript
import { FirestoreAdapter } from '@donotdev/firebase';
configureProviders({ crud: new FirestoreAdapter() });
```

**When to use:** User preferences, settings, prototyping without functions.
**When NOT to use:** Production data requiring server-side security — use `FunctionsAdapter` instead.

### FunctionsAdapter (`@donotdev/crud`)

Callable functions adapter (Firebase Cloud Functions or Supabase Edge Functions).

```typescript
import { FunctionsAdapter } from '@donotdev/crud';
configureProviders({ crud: new FunctionsAdapter() });
```

Server generates technical fields and enforces security rules. Use for production data requiring validation, auth checks, and audit logs.

### SupabaseCrudAdapter (`@donotdev/supabase`)

Direct PostgREST access with RLS-based security.

```typescript
import { SupabaseCrudAdapter } from '@donotdev/supabase';
configureProviders({ crud: new SupabaseCrudAdapter(supabaseClient) });
```

DB-level security via Row Level Security and column grants. Field name mapping (camelCase ↔ snake_case) handled at adapter boundary.
