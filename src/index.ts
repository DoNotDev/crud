/**
 * @fileoverview CRUD package
 * @description CRUD operations and form components for DoNotDev framework
 *
 * @version 0.1.0
 * @since 0.0.1
 * @author AMBROISE PARK Consulting
 */

export * from './useCrud';
export * from './useCrudList';
export * from './useCrudDoc';
export * from './useCrudCardList';

export * from './components';

export * from './stores';

export { FunctionsAdapter } from './adapters/FunctionsAdapter';
export type { FunctionsQueryOptions } from './adapters/FunctionsAdapter';

export { getCrudService } from './CrudService';

export { useCrudStore } from './CrudStore';

export type {
  CrudServiceInterface,
  CrudReportQuery,
  CrudState,
  CrudActions,
  OptimisticStatus,
  OptimisticMeta,
  CrudOperation,
  CrudStoreApi,
  CacheOptions,
  MutationOptions,
  FilterState,
  CollectionUIState,
  CrudSortChoice,
  CrudExtraSort,
} from './types';
export { OPTIMISTIC_STATUSES, CRUD_OPERATION } from './types';

export {
  loadDeterministicRange,
  upsertDeterministic,
  appendToCollection,
} from './utils/collections';

export {
  getFieldRegistry,
  registerFieldType,
  isFieldTypeRegistered,
  type FieldTypeRegistration,
  type ControlledFieldProps,
  type UncontrolledFieldProps,
} from './FieldRegistry';

export {
  registerBuiltinFieldType,
  getFieldTypeMetadata,
  getFilterType,
  getDisplayFormatter,
  isFilterable,
  clearFieldTypeRegistry,
  type FieldTypeMetadata,
  type FilterType,
  type DisplayFormatter,
  type ComponentRegistration,
} from './fieldTypeRegistry';

export {
  preloadFieldEditors,
  preloadFieldEditorsOnIntent,
  useIdleAppFieldEditors,
} from './lazyFieldEditors';

export {
  useEntityForm,
  useEntityField,
  useController,
  FormNavigationProvider,
  useFormNavigation,
  useFormDraftState,
  EMPTY_VALUE,
  fromInputValue,
  isFieldEditable,
  getFieldsForOperation,
  validateEntity,
  translateFieldLabel,
  translateLabel,
} from './forms';

export type {
  RenderableField,
  GetFieldsForOperationOptions,
  EntityFieldsInput,
  SchemaOperation,
  ValidationIssue,
  ValidationResult,
  InferEntityData,
  InferEntityCreate,
  InferEntityInput,
  InferEntityOutput,
  UseEntityFormOptions,
  EntityFormReturn,
  EntityFieldReturn,
  FormNavigation,
  FormDraftSlot,
  FormDraftStateRegistry,
  UseFormDraftStateOptions,
  EntityFormHandleSubmit,
  EntityFormWriteResult,
  EntityFormState,
  EntityFormSubmitOptions,
  UseControllerProps,
  UseControllerReturn,
  ControllerRenderProps,
  ControllerFieldState,
} from './forms';

export {
  UploadProvider,
  useUploadContext,
  useUploadFolder,
} from './contexts';
export type { UploadProviderProps } from './contexts';
export {
  useFileUpload,
  useEntityFavorites,
  useRelatedItems,
  useCrudFilters,
  useCrudSort,
  useCrudPageSize,
  useFieldConditions,
  useReferenceResolver,
  useChildRows,
  useJoinedForm,
  useReport,
} from './hooks';
export type {
  FileMetadata,
  FileEntry,
  UseFileUploadOptions,
  UseEntityFavoritesOptions,
  UseEntityFavoritesReturn,
  UseRelatedItemsOptions,
  UseRelatedItemsReturn,
  UseCrudFiltersOptions,
  UseCrudFiltersReturn,
  UseCrudSortOptions,
  UseCrudSortReturn,
  UseCrudPageSizeOptions,
  UseCrudPageSizeReturn,
  ReferenceData,
  ChildRowsParent,
  ChildRowsSaveResult,
  UseChildRowsOptions,
  UseChildRowsReturn,
  UseReportOptions,
  UseReportReturn,
} from './hooks';
export type { ChildRowsAccess } from './forms/childRows';

export {
  isStorageUrl,
  validatePicture,
  checkForBlobUrls,
  hasBlobUrls,
} from './utils/uploadValidation';

export {
  defineWorkflow,
  useEntityWorkflow,
  saveWorkflowState,
  loadWorkflowState,
  clearWorkflowState,
} from './workflows';
export type {
  WorkflowConfig,
  WorkflowStep,
  WorkflowStepContext,
  UseEntityWorkflowOptions,
  EntityWorkflowReturn,
  PersistedWorkflowState,
} from './workflows';

export { formatValue } from './components/DisplayFieldRenderer';

export { buildReferenceLabel } from './utils/referenceLabel';

export { matchesFilter } from './utils/matchesFilter';

export { callerMay } from './utils/callerMay';

export {
  DEFAULT_CRUD_SORT,
  getDefaultSort,
  getSortOptions,
} from './utils/entitySortOptions';
export type { EntitySortOption } from './utils/entitySortOptions';

export {
  applyFilters,
  applySearch,
  applySort,
  getSearchableFields,
} from './utils/clientListProcessing';
export type {
  ClientSort,
  ClientSortConfig,
} from './utils/clientListProcessing';
