export type UiTone = "success" | "warning" | "error";
export type UiViewport = "mobile" | "wide";

export declare const designTokens: {
  colors: Record<string, string>;
  radius: Record<string, string>;
  spacing: Record<string, string>;
};

export declare function renderPageShell(input: {
  eyebrow?: string;
  title: string;
  intro?: string;
  sections?: string[];
  viewport?: UiViewport;
}): string;

export declare function renderNoticeBanner(input: {
  kind?: UiTone;
  eyebrow?: string;
  title: string;
  message: string;
  nextStep?: string | null;
}): string;

export declare function renderPromptCard(input: {
  eyebrow?: string;
  title: string;
  prompt: string;
  primaryAction: string;
  secondaryAction?: string | null;
  primaryHref?: string | null;
  secondaryHref?: string | null;
}): string;

export declare function renderListRow(input: {
  label: string;
  supportingText: string;
  badge?: string | null;
  meta?: string | null;
  href?: string | null;
}): string;

export declare function renderList(input: {
  rows: string[];
}): string;

export declare function renderSessionCard(input: {
  title: string;
  message: string;
  status: string;
  nextAction?: string | null;
}): string;

export declare function renderDisclosure(input: {
  eyebrow?: string;
  title?: string;
  summary?: string | null;
  details?: Array<string | null | undefined>;
}): string;

export declare function renderMetricGrid(input: {
  items: Array<{
    label: string;
    value: string;
    supportingText?: string | null;
  }>;
}): string;
