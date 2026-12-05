import type { Metadata } from "next";
import { PantallaPlan } from "@/components/plan/pantalla-plan";

export const metadata: Metadata = { title: "Plan" };

export default function Pagina() {
  return <PantallaPlan />;
}
