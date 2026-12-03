"use client";

import Link from "next/link";
import { useActionState } from "react";
import { submitTool } from "@/app/submit/actions";
import {
  INITIAL_SUBMIT_STATE,
  type SubmitCategoryOption,
} from "@/lib/submission";

interface SubmitToolFormProps {
  categories: SubmitCategoryOption[];
}

const inputClass =
  "mt-1.5 h-9 w-full rounded-ca border border-ca-border bg-ca-surface px-3 text-xs text-ca-text placeholder:text-ca-text-dim transition-colors focus:border-ca-blue focus:outline-none";
const textareaClass =
  "mt-1.5 min-h-28 w-full resize-y rounded-ca border border-ca-border bg-ca-surface px-3 py-2 text-xs leading-relaxed text-ca-text placeholder:text-ca-text-dim transition-colors focus:border-ca-blue focus:outline-none";
const labelClass =
  "block text-[10px] font-medium uppercase tracking-[0.12em] text-ca-text-dim";
const errorClass = "mt-1.5 text-[11px] leading-snug text-ca-amber";
const secondaryButtonClass =
  "inline-flex h-8 items-center justify-center rounded-ca border border-ca-border2 px-3 text-xs text-ca-text-secondary transition-colors hover:border-ca-blue hover:text-ca-blue-light";

export function SubmitToolForm({ categories }: SubmitToolFormProps) {
  const [state, formAction, pending] = useActionState(
    submitTool,
    INITIAL_SUBMIT_STATE
  );

  if (state.status === "success" || state.status === "exists") {
    return (
      <section
        role="status"
        aria-live="polite"
        className="mt-6 rounded-card border border-ca-blue bg-ca-blue-dim px-4 py-5"
      >
        <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-ca-blue-light">
          {state.status === "exists" ? "Already listed" : "Submission received"}
        </p>
        <p className="mt-2 text-sm leading-relaxed text-ca-text">
          {state.message}
        </p>
        {state.categoryName && state.status === "success" ? (
          <p className="mt-1 text-[11px] text-ca-text-secondary">
            Filed under {state.categoryName}.
          </p>
        ) : null}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {state.toolPath ? (
            <Link
              href={state.toolPath}
              className="inline-flex h-8 items-center justify-center rounded-ca bg-ca-blue px-3 text-xs font-medium text-ca-on-accent transition-colors hover:bg-ca-blue-light"
            >
              View listing
            </Link>
          ) : null}
          <Link href="/directory" className={secondaryButtonClass}>
            Browse directory
          </Link>
          <Link href="/submit" className={secondaryButtonClass}>
            Submit another tool
          </Link>
        </div>
      </section>
    );
  }

  return (
    <form action={formAction} className="mt-6 space-y-5">
      {state.status === "error" && state.message ? (
        <div
          role="alert"
          className="rounded-ca border border-ca-amber bg-ca-amber/10 px-3 py-2 text-xs leading-relaxed text-ca-amber"
        >
          {state.message}
        </div>
      ) : null}

      <div className="hidden" aria-hidden="true">
        <label htmlFor="company">Company</label>
        <input
          id="company"
          name="company"
          type="text"
          tabIndex={-1}
          autoComplete="off"
        />
      </div>

      <div>
        <label htmlFor="name" className={labelClass}>
          Tool name <span className="text-ca-amber">*</span>
        </label>
        <input
          id="name"
          name="name"
          type="text"
          required
          minLength={2}
          maxLength={100}
          autoComplete="off"
          placeholder="e.g. Excalidraw"
          className={inputClass}
          aria-invalid={state.errors.name ? "true" : undefined}
          aria-describedby={state.errors.name ? "name-error" : undefined}
        />
        {state.errors.name ? (
          <p id="name-error" className={errorClass}>
            {state.errors.name}
          </p>
        ) : null}
      </div>

      <div>
        <label htmlFor="category" className={labelClass}>
          Category <span className="text-ca-amber">*</span>
        </label>
        <select
          id="category"
          name="category"
          required
          defaultValue=""
          className={inputClass}
          aria-invalid={state.errors.category ? "true" : undefined}
          aria-describedby={
            state.errors.category ? "category-error" : undefined
          }
        >
          <option value="" disabled>
            Choose a category
          </option>
          {categories.map((category) => (
            <option key={category.slug} value={category.slug}>
              {category.name}
            </option>
          ))}
        </select>
        {state.errors.category ? (
          <p id="category-error" className={errorClass}>
            {state.errors.category}
          </p>
        ) : null}
      </div>

      <div>
        <label htmlFor="description" className={labelClass}>
          Description <span className="text-ca-amber">*</span>
        </label>
        <textarea
          id="description"
          name="description"
          required
          minLength={10}
          maxLength={600}
          rows={4}
          placeholder="What does this tool do, and who is it for?"
          className={textareaClass}
          aria-invalid={state.errors.description ? "true" : undefined}
          aria-describedby={
            state.errors.description ? "description-error" : undefined
          }
        />
        {state.errors.description ? (
          <p id="description-error" className={errorClass}>
            {state.errors.description}
          </p>
        ) : null}
      </div>

      <div>
        <label htmlFor="githubUrl" className={labelClass}>
          GitHub repository <span className="text-ca-amber">*</span>
        </label>
        <input
          id="githubUrl"
          name="githubUrl"
          type="url"
          required
          maxLength={300}
          inputMode="url"
          autoComplete="url"
          placeholder="https://github.com/owner/repo"
          className={inputClass}
          aria-invalid={state.errors.githubUrl ? "true" : undefined}
          aria-describedby={
            state.errors.githubUrl ? "github-error" : undefined
          }
        />
        {state.errors.githubUrl ? (
          <p id="github-error" className={errorClass}>
            {state.errors.githubUrl}
          </p>
        ) : null}
      </div>

      <div>
        <label htmlFor="websiteUrl" className={labelClass}>
          Website <span className="normal-case tracking-normal">(optional)</span>
        </label>
        <input
          id="websiteUrl"
          name="websiteUrl"
          type="url"
          maxLength={300}
          inputMode="url"
          autoComplete="url"
          placeholder="https://example.com"
          className={inputClass}
          aria-invalid={state.errors.websiteUrl ? "true" : undefined}
          aria-describedby={
            state.errors.websiteUrl ? "website-error" : undefined
          }
        />
        {state.errors.websiteUrl ? (
          <p id="website-error" className={errorClass}>
            {state.errors.websiteUrl}
          </p>
        ) : null}
      </div>

      <div className="flex flex-col gap-3 border-t border-ca-border pt-5 sm:flex-row sm:items-center sm:justify-between">
        <p className="max-w-sm text-[11px] leading-relaxed text-ca-text-dim">
          Only public GitHub repositories can be added. Existing listings are
          not overwritten.
        </p>
        <button
          type="submit"
          disabled={pending}
          className="inline-flex h-9 items-center justify-center rounded-ca bg-ca-blue px-4 text-xs font-medium text-ca-on-accent transition-colors hover:bg-ca-blue-light disabled:cursor-not-allowed disabled:opacity-60"
        >
          {pending ? "Submitting..." : "Submit tool"}
        </button>
      </div>
    </form>
  );
}
