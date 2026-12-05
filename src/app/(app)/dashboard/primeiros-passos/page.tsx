import { redirect } from "next/navigation";

// Os primeiros passos viraram a implantação em 5 etapas, na ivva Implantação. Links antigos (e-mails, vídeos) continuam funcionando.
export default function PrimeirosPassosPage() {
  redirect("/dashboard/boas-vindas#caminho");
}
