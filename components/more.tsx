"use client";

import Link from "next/link";
import type { WordKey } from "@/lib/words";
import { Icon, type IconName } from "./icons";
import { useLanguage } from "./language";
import { Shell } from "./shell";

const TILES: { href: string; icon: IconName; name: WordKey; help: WordKey }[] = [
  { href: "/products", icon: "tag", name: "products", help: "m_products" },
  { href: "/customers", icon: "people", name: "customers", help: "m_customers" },
  { href: "/history", icon: "book", name: "history", help: "m_history" },
  { href: "/bill", icon: "camera", name: "billTitle", help: "m_bill" },
  { href: "/share", icon: "share", name: "shareReviewer", help: "m_share" },
  { href: "/passport", icon: "passport", name: "passport", help: "m_passport" },
  { href: "/activity", icon: "clock", name: "activity", help: "m_activity" },
  { href: "/settings", icon: "gear", name: "settings", help: "m_settings" },
];

export function More() {
  const { say } = useLanguage();
  return (
    <Shell page="more" title={say("tabMore")}>
      <ul className="menu">
        {TILES.map((tile) => (
          <li key={tile.href}>
            <Link href={tile.href} prefetch={false}>
              <Icon name={tile.icon} />
              <span>
                <strong>{say(tile.name)}</strong>
                <span className="small line">{say(tile.help)}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </Shell>
  );
}
