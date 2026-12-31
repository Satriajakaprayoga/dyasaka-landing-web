"use client";

import { useState } from "react";
import {
  PHONE_REGIONS,
  findPhoneRegion,
  normalizePhoneForRegion,
  splitPhoneForRegion,
} from "@/lib/phone-regions";

/**
 * Phone number input with a country/region dial-code selector (default
 * Indonesia) +62. The parent stores the international digit-only number
 * (e.g. 6281234567890), while the input shows the local part.
 */
export default function PhoneInput({
  id,
  value,
  onChange,
  required,
  placeholder,
  selectClassName,
  inputClassName,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  placeholder?: string;
  selectClassName: string;
  inputClassName: string;
}) {
  const [state, setState] = useState(() => splitPhoneForRegion(value));
  const region = findPhoneRegion(state.regionCode);

  function emit(local: string, dial: string) {
    onChange(normalizePhoneForRegion(local, dial));
  }

  return (
    <div className="flex gap-2">
      <select
        aria-label="Negara / kode telepon"
        value={state.regionCode}
        onChange={(event) => {
          const next = findPhoneRegion(event.target.value);
          setState((s) => ({ ...s, regionCode: next.code }));
          emit(state.local, next.dial);
        }}
        className={selectClassName}
      >
        {PHONE_REGIONS.map((item) => (
          <option key={item.code} value={item.code}>
            {item.flag} +{item.dial} {item.name}
          </option>
        ))}
      </select>
      <input
        id={id}
        type="tel"
        inputMode="tel"
        autoComplete="tel"
        required={required}
        value={state.local}
        onChange={(event) => {
          const next = event.target.value;
          setState((s) => ({ ...s, local: next }));
          emit(next, region.dial);
        }}
        placeholder={placeholder ?? `812xxxxxxx`}
        className={inputClassName}
      />
    </div>
  );
}
