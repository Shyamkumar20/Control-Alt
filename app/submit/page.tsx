import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Topbar } from "@/components/topbar";
import { SubmitToolForm } from "@/components/submit-tool-form";
import { CATEGORIES } from "@/lib/categories";
import type { SubmitCategoryOption } from "@/lib/submission";

export const metadata: Metadata = {
  title: "Submit a tool",
  description:
    "Add an open-source project to the ControlAlt directory. Submissions are verified against GitHub.",
};

const categories: SubmitCategoryOption[] = CATEGORIES.map(({ slug, name }) => ({
  slug,
  name,
}));

export default function SubmitPage() {
  return (
    <>
      <Topbar showSearch={false} />

      <main
        id="main"
        className="mx-auto w-full max-w-[720px] flex-1 px-3 pb-20 sm:px-4"
      >
        <div className="pt-5">
          <Link
            href="/directory"
            className="inline-flex items-center gap-1.5 text-xs text-ca-text-secondary transition-colors hover:text-ca-blue-light"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Directory
          </Link>
        </div>

        <header className="mt-4 border-b border-ca-border pb-5">
          <h1 className="text-2xl font-semibold tracking-tight text-ca-text">
            Submit a tool
          </h1>
          <p className="mt-2 max-w-xl text-[13px] leading-relaxed text-ca-text-secondary">
            Add an open-source project to the directory. We verify the
            repository with GitHub and read its stars, language and licence from
            the API.
          </p>
        </header>

        <SubmitToolForm categories={categories} />
      </main>
    </>
  );
}
