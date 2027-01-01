"use client";

import Link from "next/link";
import type { WordKey } from "@/lib/words";
import { Icon, type IconName } from "./icons";
import { useLanguage } from "./language";
import { Shell } from "./shell";
import { TourStarter } from "./tour";
import { useVisitor } from "./visitor";

const TILES: { href: string; icon: IconName; name: WordKey; help: WordKey }[] = [
  { href: "/", icon: "mic", name: "way_voice", help: "wayHelp_voice" },
  { href: "/products", icon: "tag", name: "products", help: "m_products" },
  { href: "/reports", icon: "chart", name: "tabBusiness", help: "overview" },
  { href: "/bill", icon: "camera", name: "billTitle", help: "m_bill" },
  { href: "/share", icon: "share", name: "shareReviewer", help: "m_share" },
  { href: "/passport", icon: "passport", name: "passport", help: "m_passport" },
  { href: "/activity", icon: "clock", name: "activity", help: "m_activity" },
  { href: "/settings", icon: "gear", name: "settings", help: "m_settings" },
];

export function More() {
  const { say } = useLanguage();
  const visitor = useVisitor();
  return (
    <Shell page="more" title={say("navBusiness")}>
      <TourStarter />
      <ul className="menu">
        {TILES.map((tile) => (
          <li key={tile.href}>
            <Link href={visitor && tile.href === "/" ? "/?talk=1" : tile.href} prefetch={false}>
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
