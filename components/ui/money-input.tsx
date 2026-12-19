"use client";

import * as React from "react";
import { Input } from "@/components/ui/input";

type MoneyInputProps = Omit<
  React.ComponentProps<typeof Input>,
  | "type"
  | "value"
  | "defaultValue"
  | "onChange"
  | "min"
  | "max"
  | "step"
  | "inputMode"
> & {
  /** Raw numeric value, e.g. "1000000" or "1500.5". */
  value?: string;
  defaultValue?: string | number | null;
  onValueChange?: (raw: string) => void;
  allowDecimal?: boolean;
  allowNegative?: boolean;
  min?: number;
  max?: number;
};

function onlyDigits(value: string) {
  return value.replace(/\D/g, "");
}

/** Normalises any numeric string to our canonical raw form ("1500" / "1500.5"). */
function canonicalFromValue(
  input: string,
  allowDecimal: boolean,
  allowNegative: boolean,
): string {
  const trimmed = input.trim();
  if (!trimmed) return "";

  const negative = allowNegative && trimmed.startsWith("-");
  const body = negative ? trimmed.slice(1) : trimmed;
  const withoutCommas = body.replace(/,/g, "");

  const [intRaw = "", decRaw = ""] = allowDecimal
    ? withoutCommas.split(".")
    : [withoutCommas.split(".")[0] ?? "", ""];

  const int = onlyDigits(intRaw).replace(/^0+(?=\d)/, "");
  const dec = allowDecimal
    ? onlyDigits(decRaw).slice(0, 2).replace(/0+$/, "")
    : "";

  if (!int && !dec) return "";

  const isZero = !dec && (int === "" || int === "0");
  return `${negative && !isZero ? "-" : ""}${int || "0"}${dec ? `.${dec}` : ""}`;
}

/** Turns raw value into display text: "1000000" → "1.000.000". */
function displayFromRaw(
  input: string,
  allowDecimal: boolean,
  allowNegative: boolean,
): string {
  const canonical = canonicalFromValue(input, allowDecimal, allowNegative);
  if (!canonical) return "";

  const negative = canonical.startsWith("-");
  const body = negative ? canonical.slice(1) : canonical;
  const [int = "0", dec = ""] = body.split(".");
  const formattedInt = int.replace(/\B(?=(\d{3})+(?!\d))/g, ".");

  return `${negative ? "-" : ""}${formattedInt}${dec ? `,${dec}` : ""}`;
}

/** Reads the raw value back from the displayed text. */
function rawFromDisplay(
  display: string,
  allowDecimal: boolean,
  allowNegative: boolean,
): string {
  if (!display) return "";
  const negative = allowNegative && display.startsWith("-");
  const body = negative ? display.slice(1) : display;
  const normalized = body.replace(/\./g, "").replace(",", ".");
  return canonicalFromValue(
    `${negative ? "-" : ""}${normalized}`,
    allowDecimal,
    allowNegative,
  );
}

function parseTyped(
  input: string,
  allowDecimal: boolean,
  allowNegative: boolean,
): { display: string; raw: string } {
  const negative = allowNegative && /^\s*-/.test(input);
  // Dots are thousands separators typed by the user — drop them first.
  let s = input.replace(/\./g, "");

  let intRaw = "";
  let decRaw = "";
  let hasComma = false;

  if (allowDecimal) {
    s = s.replace(/[^\d,]/g, "");
    const commaIndex = s.indexOf(",");
    if (commaIndex >= 0) {
      hasComma = true;
      intRaw = s.slice(0, commaIndex);
      decRaw = s.slice(commaIndex + 1).replace(/,/g, "").slice(0, 2);
    } else {
      intRaw = s;
    }
  } else {
    intRaw = s.replace(/\D/g, "");
  }

  const int = intRaw.replace(/^0+(?=\d)/, "");
  const hasDigits = Boolean(int || decRaw);
  const raw = hasDigits
    ? canonicalFromValue(
        `${negative ? "-" : ""}${int || "0"}${decRaw ? `.${decRaw}` : ""}`,
        allowDecimal,
        allowNegative,
      )
    : "";

  const formattedInt = int.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  let display = "";
  if (hasDigits || hasComma) {
    display = `${negative ? "-" : ""}${formattedInt || (hasComma ? "0" : "")}${
      hasComma ? `,${decRaw}` : ""
    }`;
  } else if (negative) {
    display = "-";
  }

  return { display, raw };
}

function caretPosition(
  display: string,
  digitsBefore: number,
  commaBefore: boolean,
): number {
  if (!display) return 0;
  const hasMinus = display.startsWith("-");
  let pos = hasMinus ? 1 : 0;
  let digits = 0;

  for (let i = hasMinus ? 1 : 0; i < display.length; i++) {
    const ch = display[i];
    if (ch === ",") {
      if (commaBefore) return i + 1;
      if (digits >= digitsBefore) return i;
      continue;
    }
    if (/\d/.test(ch)) {
      if (digits === digitsBefore) return i;
      digits++;
      pos = i + 1;
    }
  }
  return pos;
}

export function MoneyInput({
  value,
  defaultValue,
  onValueChange,
  allowDecimal = false,
  allowNegative = false,
  min,
  max,
  required,
  onBlur,
  name,
  ...props
}: MoneyInputProps) {
  const normalizedValue =
    value !== undefined
      ? canonicalFromValue(value, allowDecimal, allowNegative)
      : undefined;
  const initialDefaultRaw = canonicalFromValue(
    String(defaultValue ?? ""),
    allowDecimal,
    allowNegative,
  );

  const defaultRawRef = React.useRef(initialDefaultRaw);
  React.useEffect(() => {
    defaultRawRef.current = canonicalFromValue(
      String(defaultValue ?? ""),
      allowDecimal,
      allowNegative,
    );
  }, [defaultValue, allowDecimal, allowNegative]);

  const [display, setDisplay] = React.useState(() =>
    displayFromRaw(
      normalizedValue ?? initialDefaultRaw,
      allowDecimal,
      allowNegative,
    ),
  );
  const [prevValue, setPrevValue] = React.useState(normalizedValue);

  // Keep the shown text in sync when the parent changes the value
  // externally (e.g. "Bayar lunas" filling the balance).
  if (normalizedValue !== prevValue) {
    setPrevValue(normalizedValue);
    if (
      normalizedValue !== undefined &&
      rawFromDisplay(display, allowDecimal, allowNegative) !== normalizedValue
    ) {
      setDisplay(displayFromRaw(normalizedValue, allowDecimal, allowNegative));
    }
  }

  const inputRef = React.useRef<HTMLInputElement>(null);
  const caretRef = React.useRef<number | null>(null);

  const raw = rawFromDisplay(display, allowDecimal, allowNegative);

  // Uncontrolled forms call form.reset(); clear the formatted text too.
  React.useEffect(() => {
    if (value !== undefined) return;
    const form = inputRef.current?.form;
    if (!form) return;
    const handleReset = () => {
      setDisplay(
        displayFromRaw(defaultRawRef.current, allowDecimal, allowNegative),
      );
    };
    form.addEventListener("reset", handleReset);
    return () => form.removeEventListener("reset", handleReset);
  }, [value, allowDecimal, allowNegative]);

  // Keep native min/max validation working on the visible text input.
  React.useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    if (raw === "" || (min === undefined && max === undefined)) {
      el.setCustomValidity("");
      return;
    }
    const amount = Number(raw);
    if (min !== undefined && amount < min) {
      el.setCustomValidity(
        `Nominal minimal ${displayFromRaw(String(min), allowDecimal, true)}`,
      );
    } else if (max !== undefined && amount > max) {
      el.setCustomValidity(
        `Nominal maksimal ${displayFromRaw(String(max), allowDecimal, true)}`,
      );
    } else {
      el.setCustomValidity("");
    }
  }, [raw, min, max, allowDecimal]);

  React.useLayoutEffect(() => {
    if (caretRef.current === null) return;
    const el = inputRef.current;
    const pos = caretRef.current;
    caretRef.current = null;
    if (el && document.activeElement === el) {
      el.setSelectionRange(pos, pos);
    }
  });

  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const el = e.target;
    const selectionStart = el.selectionStart ?? el.value.length;
    const before = el.value.slice(0, selectionStart);
    const digitsBefore = (before.match(/\d/g) ?? []).length;
    const commaBefore = allowDecimal && before.includes(",");

    const next = parseTyped(el.value, allowDecimal, allowNegative);
    if (el.value !== next.display) el.value = next.display;
    setDisplay(next.display);
    onValueChange?.(next.raw);
    caretRef.current = caretPosition(next.display, digitsBefore, commaBefore);
  }

  function handleBlur(e: React.FocusEvent<HTMLInputElement>) {
    setDisplay(displayFromRaw(raw, allowDecimal, allowNegative));
    onBlur?.(e);
  }

  return (
    <>
      <Input
        {...props}
        ref={inputRef}
        type="text"
        inputMode={allowDecimal ? "decimal" : "numeric"}
        autoComplete="off"
        required={required}
        value={display}
        onChange={handleChange}
        onBlur={handleBlur}
      />
      {name ? (
        <input type="hidden" name={name} value={raw} readOnly />
      ) : null}
    </>
  );
}
