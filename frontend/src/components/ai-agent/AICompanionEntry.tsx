import type { Ref } from "react";
import { ArrowRight } from "lucide-react";
import { AICompanionOrb } from "./AICompanionVisual";

export default function AICompanionEntry({ buttonRef, open, disabled, onOpen }: {
  buttonRef: Ref<HTMLButtonElement>;
  open: boolean;
  disabled: boolean;
  onOpen: () => void;
}) {
  return (
    <section data-ai-companion-entry="true" className="mb-4 min-w-0 rounded-3xl border border-[var(--finance-border)] bg-[var(--finance-surface)] p-3.5 sm:mb-6 sm:p-5" aria-label="Trợ lý tài chính cá nhân">
      <div className="flex flex-wrap items-center gap-3">
        <AICompanionOrb size="lg" />
        <div className="min-w-0 flex-1 basis-[12rem]">
          <h2 className="text-base font-black leading-tight text-[var(--finance-text)] sm:text-lg">MyFinance AI</h2>
          <p className="mt-1 text-xs leading-5 text-[var(--finance-text-secondary)]">Trò chuyện về chi tiêu, ngân sách và mục tiêu. Bạn chủ động gửi câu hỏi.</p>
        </div>
        <button ref={buttonRef} type="button" aria-haspopup="dialog" aria-expanded={open} disabled={disabled} onClick={onOpen} className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-bold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--finance-primary)] disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto">
          {open ? "Trợ lý đang mở" : "Mở trợ lý AI"} <ArrowRight size={16} aria-hidden="true" />
        </button>
      </div>
    </section>
  );
}
