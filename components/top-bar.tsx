import Link from "next/link";
import { LANGUAGE_NAME, LANGUAGES, type Language } from "@/lib/languages";
import { STRINGS } from "@/lib/strings";

export function TopBar(props: { page: "talk" | "today"; language: Language; disabled?: boolean; onLanguage: (next: Language) => void }) {
  const t = STRINGS[props.language];
  return (
    <header className="stack">
      <h1>SakhiBiz</h1>
      <nav className="pages">
        <Link href="/" prefetch={false} aria-current={props.page === "talk" ? "page" : undefined}>
          {t.talk}
        </Link>
        <Link href="/today" prefetch={false} aria-current={props.page === "today" ? "page" : undefined}>
          {t.today}
        </Link>
      </nav>
      <div className="languages">
        {LANGUAGES.map((code) => (
          <button
            key={code}
            lang={code}
            aria-pressed={code === props.language}
            disabled={props.disabled}
            onClick={() => props.onLanguage(code)}
          >
            {LANGUAGE_NAME[code]}
          </button>
        ))}
      </div>
    </header>
  );
}
