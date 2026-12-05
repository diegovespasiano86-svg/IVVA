import { redirect } from "next/navigation";

// Os primeiros passos viraram a implantação em 4 etapas, na ivva Boas-vindas. Links antigos (e-mails, vídeos) continuam funcionando.
export default function PrimeirosPassosPage() {
  redirect("/dashboard/boas-vindas#caminho");
}
