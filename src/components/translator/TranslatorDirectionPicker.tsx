// Translator: which way to translate, English -> Arabic or Arabic -> English.
// Two radio cards. They are real radio inputs (one group), so arrow keys,
// Tab and screen readers work as for any radio group; the card only shows the
// state. The user always picks: nothing is chosen for them.

import type { TranslatorLanguage } from "@/types/translator";

interface DirectionOption {
  /** The language translated INTO. */
  target: TranslatorLanguage;
  title: string;
  hint: string;
  fromMark: string;
  toMark: string;
}

const OPTIONS: DirectionOption[] = [
  { target: "ar", title: "English → Arabic", hint: "Right-to-left Word file", fromMark: "EN", toMark: "ع" },
  { target: "en", title: "Arabic → English", hint: "Left-to-right Word file", fromMark: "ع", toMark: "EN" },
];

/** The short mark for a language: "ع" gets the Arabic font. */
function Mark({ text, isTarget }: { text: string; isTarget: boolean }) {
  const classes = ["tr-dir-chip", text === "ع" && "tr-arabic", isTarget && "is-to"].filter(Boolean).join(" ");
  return <span className={classes}>{text}</span>;
}

export function TranslatorDirectionPicker({
  value,
  onChange,
  disabled = false,
  name = "translator-direction",
}: {
  value: TranslatorLanguage;
  onChange: (target: TranslatorLanguage) => void;
  disabled?: boolean;
  /** The radio group's name; give each picker on one page its own. */
  name?: string;
}) {
  return (
    <fieldset className="tr-dir" disabled={disabled}>
      <legend className="tr-dir-legend">Translate</legend>
      <div className="tr-dir-options">
        {OPTIONS.map((option) => {
          const checked = value === option.target;
          const classes = ["tr-dir-option", checked && "is-on", disabled && "is-off"].filter(Boolean).join(" ");
          return (
            <label key={option.target} className={classes}>
              <input
                type="radio"
                name={name}
                value={option.target}
                checked={checked}
                onChange={() => onChange(option.target)}
              />
              <span className="tr-dir-pair" aria-hidden="true">
                <Mark text={option.fromMark} isTarget={false} />
                <span className="tr-dir-arrow">→</span>
                <Mark text={option.toMark} isTarget={true} />
              </span>
              <span className="tr-dir-words">
                <b>{option.title}</b>
                <span>{option.hint}</span>
              </span>
              <span className="tr-dir-radio" aria-hidden="true" />
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
