'use client';

/**
 * @fileoverview useEntityWorkflow hook
 * @description Core workflow orchestration hook. Manages step navigation, data collection,
 * condition evaluation, and persistence for multi-step entity workflows.
 *
 * @example
 * ```typescript
 * const workflow = useEntityWorkflow(onboardingConfig, {
 *   onComplete: async (data) => await api.createAccount(data),
 * });
 *
 * // Access: workflow.currentStep, workflow.goNext(), workflow.goPrevious(), etc.
 * ```
 *
 * @version 0.1.0
 * @since 0.0.1
 * @author AMBROISE PARK Consulting
 */

import { useState, useCallback, useMemo, useEffect, useRef } from 'react';

import { evaluateCondition } from '@donotdev/core';

import type { WorkflowConfig, WorkflowStep } from './defineWorkflow';
import {
  saveWorkflowState,
  loadWorkflowState,
  clearWorkflowState,
} from './WorkflowPersistence';

/** Options for useEntityWorkflow */
export interface UseEntityWorkflowOptions {
  /** Callback when all steps are completed and data is submitted */
  onComplete?: (allData: Record<string, unknown>) => void | Promise<void>;
  /** Callback when step changes */
  onStepChange?: (fromIndex: number, toIndex: number) => void;
  /** Default values to pre-fill across steps */
  defaultValues?: Record<string, unknown>;
}

/** Return type of useEntityWorkflow */
export interface EntityWorkflowReturn {
  /** Current step configuration */
  currentStep: WorkflowStep;
  /** Current step index (0-based, relative to visible steps) */
  currentStepIndex: number;
  /** Steps after condition filtering (only visible steps) */
  visibleSteps: WorkflowStep[];
  /** Data per step (keyed by step id) */
  stepData: Record<string, Record<string, unknown>>;
  /** Merged data across all steps */
  allData: Record<string, unknown>;
  /** Navigate to next step (validates current step first) */
  goNext: (currentStepData?: Record<string, unknown>) => Promise<boolean>;
  /**
   * `goNext` for a form's submit: throws why the step was refused (the text or message of
   * its `validation`, else `crud:form.saveFailed`) or what `onComplete` threw, so the form
   * shows it instead of "Saved".
   * @since 0.5.3
   */
  submitStep: (currentStepData?: Record<string, unknown>) => Promise<void>;
  /** Navigate to previous step */
  goPrevious: () => void;
  /** Skip current step (only if allowSkip is true) */
  skipStep: () => void;
  /** Jump to a specific step by index */
  goToStep: (index: number) => void;
  /** Whether current step is the first visible step */
  isFirst: boolean;
  /** Whether current step is the last visible step */
  isLast: boolean;
  /** Whether the workflow is submitting (final step) */
  isSubmitting: boolean;
  /** Whether the current step can proceed (no validation errors) */
  canGoNext: boolean;
  /** Force save current state to localStorage */
  persistNow: () => void;
  /** Clear all persisted state */
  clearPersisted: () => void;
  /** Prefill data for a specific step */
  prefillStep: (stepId: string, values: Record<string, unknown>) => void;
}

/** How a step ended: passed, or why it did not. */
type StepOutcome = { ok: true } | { ok: false; error: unknown };

/**
 * Orchestrate a multi-step entity workflow.
 *
 * @param config - Workflow configuration from defineWorkflow()
 * @param options - Workflow options (callbacks, defaults)
 * @returns Workflow state and navigation methods
 */
export function useEntityWorkflow(
  config: WorkflowConfig,
  options: UseEntityWorkflowOptions = {}
): EntityWorkflowReturn {
  const { onComplete, onStepChange, defaultValues } = options;
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const [stepData, setStepData] = useState<
    Record<string, Record<string, unknown>>
  >(() => {
    if (config.persist) {
      const persisted = loadWorkflowState(config.persistKey ?? config.id);
      if (persisted) return persisted.stepData;
    }
    if (defaultValues) {
      const distributed: Record<string, Record<string, unknown>> = {};
      for (const step of config.steps) {
        if (step.entity && step.fields) {
          const data: Record<string, unknown> = {};
          for (const field of step.fields) {
            if (field in defaultValues) {
              data[field] = defaultValues[field];
            }
          }
          if (Object.keys(data).length > 0) {
            distributed[step.id] = data;
          }
        }
      }
      return distributed;
    }
    return {};
  });

  const [currentStepIndex, setCurrentStepIndex] = useState<number>(() => {
    if (config.persist) {
      const persisted = loadWorkflowState(config.persistKey ?? config.id);
      if (persisted) return persisted.currentStepIndex;
    }
    return 0;
  });

  const [isSubmitting, setIsSubmitting] = useState(false);
  /** Set once completed: the progress just cleared is not saved again by a pending effect. */
  const completedRef = useRef(false);

  const allData = useMemo(() => {
    const merged: Record<string, unknown> = {};
    for (const [stepId, data] of Object.entries(stepData)) {
      for (const [key, value] of Object.entries(data)) {
        merged[key] = value;
        merged[`${stepId}.${key}`] = value;
      }
    }
    return merged;
  }, [stepData]);

  const visibleSteps = useMemo(() => {
    return config.steps.filter((step) => {
      if (!step.conditions?.visible) return true;
      return evaluateCondition(step.conditions.visible, allData);
    });
  }, [config.steps, allData]);

  const currentStep = (visibleSteps[currentStepIndex] ?? visibleSteps[0])!;

  const isFirst = currentStepIndex === 0;
  const isLast = currentStepIndex === visibleSteps.length - 1;

  useEffect(() => {
    if (config.persist && !completedRef.current) {
      saveWorkflowState(config.persistKey ?? config.id, {
        currentStepIndex,
        stepData,
        savedAt: Date.now(),
      });
    }
  }, [
    config.persist,
    config.persistKey,
    config.id,
    currentStepIndex,
    stepData,
  ]);

  const runStep = useCallback(
    async (currentStepData?: Record<string, unknown>): Promise<StepOutcome> => {
      const step = visibleSteps[currentStepIndex];
      if (!step) return { ok: false, error: new Error('crud:form.saveFailed') };
      completedRef.current = false;

      if (currentStepData) {
        setStepData((prev) => ({
          ...prev,
          [step.id]: { ...prev[step.id], ...currentStepData },
        }));
      }

      if (step.validation?.validate) {
        const mergedForValidation = {
          ...allData,
          ...(currentStepData ?? {}),
        };
        const result = step.validation.validate(mergedForValidation);
        if (result !== true) {
          const reason =
            typeof result === 'string' ? result : step.validation.message;
          return {
            ok: false,
            error: new Error(reason ?? 'crud:form.saveFailed'),
          };
        }
      }

      if (step.after) {
        const prefillData: Record<string, Record<string, unknown>> = {};
        await step.after({
          data: currentStepData ?? stepData[step.id] ?? {},
          allData: { ...allData, ...(currentStepData ?? {}) },
          next: {
            prefill: (values) => {
              const nextStep = visibleSteps[currentStepIndex + 1];
              if (nextStep) {
                prefillData[nextStep.id] = values;
              }
            },
          },
        });
        if (Object.keys(prefillData).length > 0) {
          setStepData((prev) => {
            const updated = { ...prev };
            for (const [id, values] of Object.entries(prefillData)) {
              updated[id] = { ...updated[id], ...values };
            }
            return updated;
          });
        }
      }

      if (isLast) {
        setIsSubmitting(true);
        try {
          const finalData = { ...allData, ...(currentStepData ?? {}) };
          const completeFn = onCompleteRef.current ?? config.onComplete;
          if (completeFn) {
            await completeFn(finalData);
          }
          completedRef.current = true;
          if (config.persist) {
            clearWorkflowState(config.persistKey ?? config.id);
          }
          return { ok: true };
        } catch (error) {
          return { ok: false, error };
        } finally {
          setIsSubmitting(false);
        }
      }

      const nextIndex = currentStepIndex + 1;
      setCurrentStepIndex(nextIndex);
      onStepChange?.(currentStepIndex, nextIndex);
      return { ok: true };
    },
    [
      visibleSteps,
      currentStepIndex,
      allData,
      stepData,
      isLast,
      config,
      onStepChange,
    ]
  );

  const goNext = useCallback(
    async (currentStepData?: Record<string, unknown>) =>
      (await runStep(currentStepData)).ok,
    [runStep]
  );

  const submitStep = useCallback(
    async (currentStepData?: Record<string, unknown>) => {
      const outcome = await runStep(currentStepData);
      if (!outcome.ok) throw outcome.error;
    },
    [runStep]
  );

  const goPrevious = useCallback(() => {
    if (isFirst) return;
    const prevIndex = currentStepIndex - 1;
    setCurrentStepIndex(prevIndex);
    onStepChange?.(currentStepIndex, prevIndex);
  }, [currentStepIndex, isFirst, onStepChange]);

  const skipStep = useCallback(() => {
    const step = visibleSteps[currentStepIndex];
    if (!step?.allowSkip || isLast) return;
    const nextIndex = currentStepIndex + 1;
    setCurrentStepIndex(nextIndex);
    onStepChange?.(currentStepIndex, nextIndex);
  }, [visibleSteps, currentStepIndex, isLast, onStepChange]);

  const goToStep = useCallback(
    (index: number) => {
      if (index >= 0 && index < visibleSteps.length) {
        onStepChange?.(currentStepIndex, index);
        setCurrentStepIndex(index);
      }
    },
    [visibleSteps.length, currentStepIndex, onStepChange]
  );

  const persistNow = useCallback(() => {
    if (config.persist) {
      saveWorkflowState(config.persistKey ?? config.id, {
        currentStepIndex,
        stepData,
        savedAt: Date.now(),
      });
    }
  }, [config, currentStepIndex, stepData]);

  const clearPersisted = useCallback(() => {
    clearWorkflowState(config.persistKey ?? config.id);
  }, [config]);

  const prefillStep = useCallback(
    (stepId: string, values: Record<string, unknown>) => {
      setStepData((prev) => ({
        ...prev,
        [stepId]: { ...prev[stepId], ...values },
      }));
    },
    []
  );

  return {
    currentStep,
    currentStepIndex,
    visibleSteps,
    stepData,
    allData,
    goNext,
    submitStep,
    goPrevious,
    skipStep,
    goToStep,
    isFirst,
    isLast,
    isSubmitting,
    canGoNext: !isSubmitting,
    persistNow,
    clearPersisted,
    prefillStep,
  };
}
