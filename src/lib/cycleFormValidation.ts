import { getYearRange, isYearInRange } from '@/lib/yearRange';

/** The Create Reporting Cycle fields that can be wrong, in on-screen order. */
export type CycleField = 'name' | 'fiscalYear' | 'projectManager' | 'deadline';
export type CycleFormErrors = Partial<Record<CycleField, string>>;

/**
 * Checks every field of the Create Reporting Cycle form at once.
 * Returns one plain-words message per wrong field; an empty object means
 * the form is ready to send. `today` is YYYY-MM-DD in local time.
 */
export function validateCycleForm(
  values: { name: string; fiscalYear: number | null; projectManagerId: string; submissionDeadline: string },
  today: string,
): CycleFormErrors {
  const errors: CycleFormErrors = {};

  const nameLength = values.name.trim().length;
  if (nameLength === 0) {
    errors.name = 'Give the cycle a name, e.g. FY2025 Annual Report.';
  } else if (nameLength < 3) {
    errors.name = `Use at least 3 characters (you have ${nameLength}).`;
  }

  if (values.fiscalYear === null) {
    errors.fiscalYear = 'Pick the year this report covers.';
  } else if (!isYearInRange(values.fiscalYear)) {
    // The picker only offers this year ± 10, so this is a safety net only.
    const years = getYearRange();
    errors.fiscalYear = `Pick a year between ${years[0]} and ${years[years.length - 1]}.`;
  }

  if (values.projectManagerId === '') {
    errors.projectManager = 'Choose who will run this cycle.';
  }

  if (values.submissionDeadline === '') {
    errors.deadline = 'Pick the date departments must submit by.';
  } else if (values.submissionDeadline < today) {
    errors.deadline = 'Pick today or a later date.';
  }

  return errors;
}
