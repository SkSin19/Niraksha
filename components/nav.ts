import { BookOpen, ClipboardCheck, FileSpreadsheet, FlaskConical, Gauge, IndianRupee, Route, Zap } from "lucide-react";

export const NAV = [
  { href: "/", label: "Command centre", icon: Gauge, hint: "AT&C at a glance", key: "1" },
  { href: "/feeders", label: "Feeder losses", icon: Zap, hint: "Loss split + remedies", key: "2" },
  { href: "/raid-planner", label: "Raid planner", icon: Route, hint: "Daily ranked packs", key: "3" },
  { href: "/field-results", label: "Field results", icon: ClipboardCheck, hint: "Close the loop", key: "4" },
  { href: "/models", label: "Model lab", icon: FlaskConical, hint: "Validation + API", key: "5" },
  { href: "/energy-audit", label: "Energy audit", icon: FileSpreadsheet, hint: "BEE quarterly", key: "6" },
  { href: "/impact", label: "Business case", icon: IndianRupee, hint: "ROI + rollout", key: "7" },
  { href: "/about", label: "How it works", icon: BookOpen, hint: "The concept", key: "8" },
] as const;

export const isActive = (href: string, path: string) => (href === "/" ? path === "/" : path.startsWith(href));
