export type ConsultationSummary = {
  symptoms: string | null;
  diagnosis: string;
  treatmentNotes: string | null;
  prescription: string | null;
  followUpInstructions: string | null;
  followUpDate: string | null;
};

export type SummaryForm = {
  symptoms: string;
  diagnosis: string;
  treatmentNotes: string;
  prescription: string;
  followUpInstructions: string;
  followUpDate: string;
};

export const EMPTY_SUMMARY_FORM: SummaryForm = {
  symptoms: "",
  diagnosis: "",
  treatmentNotes: "",
  prescription: "",
  followUpInstructions: "",
  followUpDate: "",
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function optionalString(value: unknown) {
  return typeof value === "string" && value.length > 0 ? value : null;
}

export function parseConsultationSummary(value: unknown): ConsultationSummary {
  if (!isRecord(value) || typeof value.diagnosis !== "string") {
    throw new Error("The backend returned an invalid consultation summary.");
  }
  return {
    symptoms: optionalString(value.symptoms),
    diagnosis: value.diagnosis,
    treatmentNotes: optionalString(value.treatmentNotes),
    prescription: optionalString(value.prescription),
    followUpInstructions: optionalString(value.followUpInstructions),
    followUpDate: optionalString(value.followUpDate),
  };
}

export function summaryFormFrom(
  summary: ConsultationSummary | null
): SummaryForm {
  return summary
    ? {
        symptoms: summary.symptoms ?? "",
        diagnosis: summary.diagnosis,
        treatmentNotes: summary.treatmentNotes ?? "",
        prescription: summary.prescription ?? "",
        followUpInstructions: summary.followUpInstructions ?? "",
        followUpDate: summary.followUpDate ?? "",
      }
    : EMPTY_SUMMARY_FORM;
}
