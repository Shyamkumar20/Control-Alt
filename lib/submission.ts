export type SubmitToolStatus = "idle" | "success" | "exists" | "error";

export interface SubmitToolErrors {
  name?: string;
  category?: string;
  description?: string;
  githubUrl?: string;
  websiteUrl?: string;
  form?: string;
}

export interface SubmitToolState {
  status: SubmitToolStatus;
  message: string;
  errors: SubmitToolErrors;
  toolPath?: string;
  categoryName?: string;
}

export interface SubmitCategoryOption {
  slug: string;
  name: string;
}

export const INITIAL_SUBMIT_STATE: SubmitToolState = {
  status: "idle",
  message: "",
  errors: {},
};
