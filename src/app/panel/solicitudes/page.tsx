import type { Metadata } from "next";
import { Solicitudes } from "@/components/solicitudes/solicitudes";

export const metadata: Metadata = { title: "Solicitudes" };

export default function Pagina() {
  return <Solicitudes />;
}
