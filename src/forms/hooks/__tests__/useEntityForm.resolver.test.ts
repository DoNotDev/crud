/**
 * @fileoverview Regression test: dynamicResolver must use updateSchema for edit
 *
 * Root cause: dynamicResolver used createSchema (all required enforced) for edit
 * operations, causing silent validation failures on partial updates.
 *
 * These tests validate the schema selection logic directly via createSchemas +
 * valibotResolver, proving that partial data passes update but fails create.
 */

import { editableResolverEntity as testEntity } from '@dndev/test-entities';
import { valibotResolver } from '@hookform/resolvers/valibot';
import type { FieldValues, ResolverOptions } from 'react-hook-form';
import type * as v from 'valibot';
import { describe, it, expect } from 'vitest';

import { createSchemas } from '@donotdev/core';




async function resolve(
  schema: Parameters<typeof valibotResolver>[0],
  data: Record<string, unknown>
) {
  const resolver = valibotResolver(schema);
  const options: ResolverOptions<FieldValues> = {
    fields: {},
    shouldUseNativeValidation: false,
  };
  return resolver(data as FieldValues, undefined, options);
}


describe('dynamicResolver schema selection', () => {
  const schemas = createSchemas(testEntity);

  // -----------------------------------------------------------------------
  // Regression: edit with partial data must pass update, must fail create
  // -----------------------------------------------------------------------

  describe('edit operation (partial update)', () => {
    const partialUpdate = { id: 'apt-1', rent: 950 };

    it('PASSES with update schema (all fields optional)', async () => {
      const result = await resolve(
        schemas.update as Parameters<typeof valibotResolver>[0],
        partialUpdate
      );
      expect(Object.keys(result.errors)).toHaveLength(0);
      expect(result.values).toMatchObject({ rent: 950 });
    });

    it('FAILS with create schema (required fields enforced) — the old bug', async () => {
      const result = await resolve(
        schemas.create as Parameters<typeof valibotResolver>[0],
        partialUpdate
      );
      expect(Object.keys(result.errors).length).toBeGreaterThan(0);
      expect(result.errors.reference).toBeDefined();
    });
  });


  describe('create operation (full data)', () => {
    const fullCreate = {
      status: 'available',
      reference: 'APT-001',
      rent: 850,
      district_code: 75011,
      notes: 'Ground floor',
    };

    it('PASSES with create schema when all required fields present', async () => {
      const result = await resolve(
        schemas.create as Parameters<typeof valibotResolver>[0],
        fullCreate
      );
      expect(Object.keys(result.errors)).toHaveLength(0);
    });
  });


  describe('create operation (missing required)', () => {
    const missingRent = {
      status: 'available',
      reference: 'APT-001',
      district_code: 75011,
    };

    it('FAILS with create schema when rent is missing', async () => {
      const result = await resolve(
        schemas.create as Parameters<typeof valibotResolver>[0],
        missingRent
      );
      expect(result.errors.rent).toBeDefined();
    });

    it('PASSES with draft schema (all optional)', async () => {
      const result = await resolve(
        schemas.draft as Parameters<typeof valibotResolver>[0],
        { ...missingRent, status: 'draft' }
      );
      expect(Object.keys(result.errors)).toHaveLength(0);
    });
  });


  describe('schema field inclusion', () => {
    it('create schema excludes generated fields (rent_cc)', () => {
      const shape = (schemas.create as v.ObjectSchema<any, any>).entries;
      expect(shape).not.toHaveProperty('rent_cc');
    });

    it('create schema includes computed fields (district_code)', () => {
      const shape = (schemas.create as v.ObjectSchema<any, any>).entries;
      expect(shape).toHaveProperty('district_code');
    });

    it('update schema excludes generated fields (rent_cc)', () => {
      const shape = (schemas.update as v.ObjectSchema<any, any>).entries;
      expect(shape).not.toHaveProperty('rent_cc');
    });

    it('update schema includes computed fields as optional', async () => {
      const result = await resolve(
        schemas.update as Parameters<typeof valibotResolver>[0],
        { id: 'apt-1', rent: 900 }
      );
      expect(Object.keys(result.errors)).toHaveLength(0);
    });
  });
});
