import { enterDemoAction } from "@/app/actions/demo";
import { SubmitButton } from "@/components/forms/SubmitButton";

/** Starts a guest session. A form post, so it works before any script loads. */
export function DemoButton({ className = "btn btn-primary", children = "Enter demo" }: { className?: string; children?: React.ReactNode }) {
  return (
    <form action={enterDemoAction} className="demo-form">
      <SubmitButton className={className} pendingLabel="Opening demo…">
        {children}
      </SubmitButton>
    </form>
  );
}
